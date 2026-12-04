/**
 * "AI-ready Markdown source" discovery (v1.7.0+) — pure helpers.
 *
 * A growing number of documentation sites publish a clean Markdown twin of
 * each page for LLMs: the llms.txt proposal (llmstxt.org) says pages should
 * offer it at the same URL with `.md` appended (`index.html.md` for URLs
 * without a file name), docs platforms like Mintlify serve `/page.md`, and
 * some sites advertise it with `<link rel="alternate" type="text/markdown">`.
 *
 * When such a source exists it is strictly better than Readability +
 * Turndown — it's what the site authors wrote, with code fences, tables and
 * admonitions intact — so the generic capture path tries it first.
 *
 * Everything here is pure (no fetch, no DOM globals) so it's unit-testable;
 * the network side lives in `content/parsers/markdown-source.ts`.
 */

const MARKDOWN_MIME = ['text/markdown', 'text/x-markdown'];

/** Drop query + hash and the trailing slash for URL equality checks. */
export function normalizePageUrl(raw: string): string {
  try {
    const u = new URL(raw);
    let path = u.pathname;
    if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
    return `${u.origin}${path}`;
  } catch {
    return raw;
  }
}

/**
 * Same-origin URLs where the page's Markdown twin may live, most likely first.
 *
 *   /docs/intro      → /docs/intro.md
 *   /docs/intro/     → /docs/intro/index.html.md, /docs/intro.md
 *   /docs/intro.html → /docs/intro.html.md, /docs/intro.md
 *   /                → /index.html.md
 *
 * Returns [] for pages that are already raw text (`.md`, `.txt`) or that
 * aren't http(s).
 */
export function markdownUrlCandidates(pageUrl: string): string[] {
  let u: URL;
  try {
    u = new URL(pageUrl);
  } catch {
    return [];
  }
  if (!isProbeablePage(u)) return [];
  const path = u.pathname;
  if (/\.(md|markdown|txt)$/i.test(path)) return [];

  const out: string[] = [];
  if (path === '/' || path === '') {
    out.push('/index.html.md');
  } else if (path.endsWith('/')) {
    out.push(`${path}index.html.md`, `${path.slice(0, -1)}.md`);
  } else if (/\.html?$/i.test(path)) {
    out.push(`${path}.md`, path.replace(/\.html?$/i, '.md'));
  } else {
    out.push(`${path}.md`);
  }
  return out.map((p) => `${u.origin}${p}`);
}

/**
 * Whether a page URL is safe to map onto a Markdown twin. Pages whose content
 * is selected by the query string (`/view?doc=5`) or by a client-side hash
 * route (`/#/docs/foo`, `#!/…`) can't be mapped from the path alone — probing
 * would fetch a different page's Markdown and label it with this URL.
 */
export function isProbeablePage(u: URL): boolean {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  if (u.search && u.search !== '?') return false;
  if (/^#!?\//.test(u.hash)) return false;
  return true;
}

/** Minimal shape of a `<link>` element we need — keeps this DOM-free. */
export interface LinkLike {
  rel: string;
  type: string;
  href: string;
}

/**
 * The page's advertised Markdown alternate, if any
 * (`<link rel="alternate" type="text/markdown" href="…">`), resolved against
 * the page URL.
 */
export function findAlternateMarkdownHref(
  links: LinkLike[],
  pageUrl: string
): string | null {
  for (const l of links) {
    const rels = l.rel.toLowerCase().split(/\s+/);
    if (!rels.includes('alternate')) continue;
    if (!MARKDOWN_MIME.includes(l.type.toLowerCase().trim())) continue;
    if (!l.href) continue;
    try {
      // Same-origin only: content from another origin would otherwise be
      // stored under this page's URL with no trace of where it came from.
      const abs = new URL(l.href, pageUrl);
      if (abs.origin !== new URL(pageUrl).origin) continue;
      return abs.toString();
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * Look the page up in a site's `/llms.txt` index and return the Markdown URL
 * it lists for this page, or null. llms.txt entries are Markdown links
 * (`- [Title](https://site/docs/page.md): notes`). An entry matches when it is
 * a same-origin `.md` file whose URL, minus `.md` / `index.html.md`, is:
 *
 *   1. exactly this page (`/docs/intro` ↔ `/docs/intro.md`), or else
 *   2. this page under a prefix (`/docs/intro` ↔ `/md/docs/intro.md`) — sites
 *      that serve their Markdown from a separate tree. Only used when exactly
 *      one entry matches that way, so we never guess between candidates.
 */
export function findInLlmsTxt(llmsTxt: string, pageUrl: string): string | null {
  let page: URL;
  try {
    page = new URL(pageUrl);
  } catch {
    return null;
  }
  if (!isProbeablePage(page)) return null;
  const target = normalizePageUrl(pageUrl);
  const pagePath = new URL(target).pathname;
  const linkRe = /\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
  const suffixHits = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(llmsTxt)) !== null) {
    let abs: URL;
    try {
      abs = new URL(m[1], pageUrl);
    } catch {
      continue;
    }
    if (abs.origin !== page.origin) continue;
    if (!/\.md$/i.test(abs.pathname)) continue;
    abs.hash = '';
    const stripped = abs.pathname
      .replace(/\/index\.html?\.md$/i, '/')
      .replace(/\.html?\.md$/i, '')
      .replace(/\.md$/i, '');
    const entry = normalizePageUrl(`${abs.origin}${stripped}`);
    if (entry === target) return abs.toString();
    const entryPath = new URL(entry).pathname;
    // Suffix matching only for pages at least two segments deep, so a page at
    // `/intro` can't be mistaken for an unrelated `/docs/intro.md`.
    const depth = pagePath.split('/').filter(Boolean).length;
    if (depth >= 2 && entryPath.endsWith(pagePath)) {
      suffixHits.add(abs.toString());
    }
  }
  return suffixHits.size === 1 ? [...suffixHits][0] : null;
}

/** Minimum body size for a fetched Markdown twin to be trusted. */
export const MIN_MARKDOWN_CHARS = 80;

/**
 * Whether a fetched response really is a Markdown document and not, say, an
 * SPA's catch-all HTML shell served with 200 for every path.
 */
export function looksLikeMarkdownResponse(
  contentType: string | null,
  text: string
): boolean {
  const ct = (contentType ?? '').toLowerCase();
  if (ct.includes('html') || ct.includes('json') || ct.includes('xml')) return false;
  const trimmed = text.trimStart();
  if (trimmed.length < MIN_MARKDOWN_CHARS) return false;
  // Any HTML document, however it was labelled.
  if (/^<(!doctype|html|head|body|\?xml)/i.test(trimmed)) return false;
  return true;
}

/**
 * Remove a leading YAML frontmatter block. Captures get their own frontmatter
 * from the extension, so keeping the site's would produce two stacked blocks.
 */
export function stripFrontmatter(md: string): string {
  const m = /^\ufeff?---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(md);
  return m ? md.slice(m[0].length).replace(/^\s*\n/, '') : md;
}

/** Normalize CRLF / CR line endings to LF (captures are always LF). */
export function normalizeNewlines(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

/** Title from the first ATX `# ` heading, if the document has one. */
export function titleFromMarkdown(md: string): string | null {
  let inFence = false;
  for (const line of md.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const h = /^#\s+(.+?)\s*#*\s*$/.exec(line);
    if (h) return h[1].trim();
  }
  return null;
}
