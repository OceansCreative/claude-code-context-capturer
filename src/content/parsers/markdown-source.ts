import {
  findAlternateMarkdownHref,
  findInLlmsTxt,
  isProbeablePage,
  looksLikeMarkdownResponse,
  markdownUrlCandidates,
  normalizeNewlines,
  stripFrontmatter,
  titleFromMarkdown,
  type LinkLike,
} from '@/shared/markdown-source';
import type { CapturedContext } from '@/shared/types';

/**
 * Generic-path upgrade (v1.7.0+): before falling back to Readability, look
 * for a Markdown twin of the page that the site publishes for LLMs, and
 * capture that verbatim. Tried in order of cost:
 *
 *   1. `<link rel="alternate" type="text/markdown">` — free, explicit.
 *   2. The llms.txt convention: `<page>.md` / `<page>/index.html.md`.
 *   3. The site's `/llms.txt` index, for sites whose Markdown URLs differ.
 *
 * Every request is a same-origin (or advertised) GET with a short timeout, so
 * a site without Markdown sources costs at most a few quick 404s. Returns null
 * when nothing usable is found and the caller continues with Readability.
 */

/** Per-request timeout. Captures are interactive; don't stall on slow 404s. */
const FETCH_TIMEOUT_MS = 1500;
/** Overall deadline for the whole discovery step, across all requests. */
const DISCOVERY_DEADLINE_MS = 3000;
/** Upper bound on the size of a Markdown twin / llms.txt we'll read (5 MB). */
const MAX_BYTES = 5 * 1024 * 1024;

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

interface SourceHit {
  markdown: string;
  sourceUrl: string;
}

async function fetchText(
  fetchFn: FetchLike,
  url: string
): Promise<{ contentType: string | null; text: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetchFn(url, {
      signal: controller.signal,
      credentials: 'same-origin',
      headers: { Accept: 'text/markdown, text/plain;q=0.9, */*;q=0.1' },
      redirect: 'follow',
    });
    if (!res.ok) return null;
    const len = Number(res.headers.get('content-length') ?? '0');
    if (len > MAX_BYTES) return null;
    const text = await res.text();
    if (text.length > MAX_BYTES) return null;
    return { contentType: res.headers.get('content-type'), text };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function tryMarkdownUrl(fetchFn: FetchLike, url: string): Promise<SourceHit | null> {
  const got = await fetchText(fetchFn, url);
  if (!got || !looksLikeMarkdownResponse(got.contentType, got.text)) return null;
  return { markdown: got.text, sourceUrl: url };
}

/** Find the page's Markdown twin, or null. Exported for tests. */
export async function findMarkdownSource(
  pageUrl: string,
  links: LinkLike[],
  fetchFn: FetchLike,
  now: () => number = Date.now
): Promise<SourceHit | null> {
  try {
    if (!isProbeablePage(new URL(pageUrl))) return null;
  } catch {
    return null;
  }
  const deadline = now() + DISCOVERY_DEADLINE_MS;
  const tried = new Set<string>();
  const attempt = async (url: string | null): Promise<SourceHit | null> => {
    if (!url || tried.has(url) || now() >= deadline) return null;
    tried.add(url);
    return tryMarkdownUrl(fetchFn, url);
  };

  const alternate = findAlternateMarkdownHref(links, pageUrl);
  const viaAlternate = await attempt(alternate);
  if (viaAlternate) return viaAlternate;

  for (const candidate of markdownUrlCandidates(pageUrl)) {
    const hit = await attempt(candidate);
    if (hit) return hit;
  }

  // Last resort: the site's llms.txt may list this page under a different
  // Markdown URL (e.g. a /raw/ or /md/ prefix).
  let origin: string;
  try {
    const u = new URL(pageUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    origin = u.origin;
  } catch {
    return null;
  }
  if (now() >= deadline) return null;
  const llms = await fetchText(fetchFn, `${origin}/llms.txt`);
  if (!llms || /html/i.test(llms.contentType ?? '')) return null;
  return attempt(findInLlmsTxt(llms.text, pageUrl));
}

/**
 * Capture the current page from its Markdown twin, or return null so the
 * caller can fall back to Readability.
 */
export async function parseMarkdownSource(
  fetchFn: FetchLike = (url, init) => fetch(url, init)
): Promise<CapturedContext | null> {
  const pageUrl = window.location.href;
  const links: LinkLike[] = Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel~="alternate"][type]')
  ).map((l) => ({
    rel: l.getAttribute('rel') ?? '',
    type: l.getAttribute('type') ?? '',
    href: l.getAttribute('href') ?? '',
  }));

  const hit = await findMarkdownSource(pageUrl, links, fetchFn);
  if (!hit) return null;

  const body = stripFrontmatter(normalizeNewlines(hit.markdown)).trim();
  if (!body) return null;

  const title = titleFromMarkdown(body) ?? (document.title || pageUrl);
  return {
    url: pageUrl,
    title,
    body,
    capturedAt: new Date().toISOString(),
    parser: 'markdown-source',
    fromSelection: false,
  };
}
