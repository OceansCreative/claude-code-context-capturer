/**
 * Context-file inventory (v1.9.0+) — pure helpers.
 *
 * Captures are appended to CLAUDE.md / AGENTS.md / … as blocks shaped like:
 *
 *   ## 2026-12-05 14:03 — <title>
 *
 *   ---                      ← optional frontmatter
 *   url: https://…
 *   …
 *   ---
 *
 *   <body>
 *
 *   ---
 *
 *   *Source: [title](https://…)*   ← optional footer ("*出典: …*" in Japanese)
 *
 * This module finds those blocks again so the options page can list them with
 * their size and remove them (or move them into a skill). Only blocks we wrote
 * are touched: anything the user wrote by hand before, between or after them
 * is kept byte-for-byte.
 */

import { estimateTokens } from './context-budget';

/** One capture block found in a context file. */
export interface CapturedEntry {
  /** Stable within one parse: the heading's character offset. */
  id: string;
  /** `YYYY-MM-DD HH:MM` from the heading. */
  stamp: string;
  title: string;
  /** Source URL from the frontmatter or footer, '' if neither is present. */
  url: string;
  /** Character range [start, end) of the block, heading line included. */
  start: number;
  end: number;
  /** Estimated tokens of the block. */
  tokens: number;
  /** The block without its heading line (frontmatter + body + footer). */
  content: string;
  /**
   * True when the block ends at its source footer, so we know exactly where it
   * stops. Without a footer (the user turned it off) the end can't be told
   * apart from hand-written text that follows, so such entries are listed but
   * never removed or moved.
   */
  boundaryKnown: boolean;
}

const HEADING_RE = /^## (\d{4}-\d{2}-\d{2} \d{2}:\d{2}) — (.+)$/;
const FOOTER_RE = /^\*(?:Source|出典): \[.*\]\((\S+)\)\*\s*$/;
const FENCE_RE = /^\s{0,3}(`{3,}|~{3,})(.*)$/;

interface Line {
  text: string;
  start: number;
  /** Offset just past the line's newline (or end of text). */
  next: number;
}

function splitLines(text: string): Line[] {
  const lines: Line[] = [];
  let pos = 0;
  while (pos < text.length) {
    const nl = text.indexOf('\n', pos);
    const end = nl === -1 ? text.length : nl;
    lines.push({ text: text.slice(pos, end).replace(/\r$/, ''), start: pos, next: nl === -1 ? end : nl + 1 });
    pos = nl === -1 ? text.length : nl + 1;
  }
  return lines;
}

/** Find every capture block in a context file, in file order. */
export function parseCapturedEntries(text: string): CapturedEntry[] {
  const lines = splitLines(text);

  // Which lines sit inside a fenced code block (CommonMark rules: a fence is
  // closed only by the same character, at least as long, with no info string).
  const inFence: boolean[] = [];
  let fence: { char: string; len: number } | null = null;
  for (const line of lines) {
    const f = FENCE_RE.exec(line.text);
    if (fence === null) {
      if (f) {
        fence = { char: f[1][0], len: f[1].length };
        inFence.push(true);
        continue;
      }
      inFence.push(false);
    } else {
      inFence.push(true);
      if (f && f[1][0] === fence.char && f[1].length >= fence.len && f[2].trim() === '') {
        fence = null;
      }
    }
  }

  const headings: number[] = [];
  lines.forEach((line, i) => {
    if (!inFence[i] && HEADING_RE.test(line.text)) headings.push(i);
  });

  const entries: CapturedEntry[] = [];
  headings.forEach((h, k) => {
    const limit = k + 1 < headings.length ? headings[k + 1] : lines.length;
    const [, stamp, rawTitle] = HEADING_RE.exec(lines[h].text)!;

    // The block ends at its source footer when it has one, so hand-written
    // text after the last capture isn't swallowed. Without a footer it runs
    // to the next capture heading (or the end of the file).
    let last = limit - 1;
    let footerUrl = '';
    let boundaryKnown = false;
    for (let i = limit - 1; i > h; i--) {
      if (inFence[i]) continue;
      const m = FOOTER_RE.exec(lines[i].text);
      if (m) {
        last = i;
        footerUrl = m[1];
        boundaryKnown = true;
        break;
      }
    }
    // Don't count trailing blank lines as part of the block.
    while (last > h && lines[last].text.trim() === '') last--;

    const start = lines[h].start;
    const end = lines[last].next;
    const block = text.slice(start, end);
    const content = text.slice(lines[h].next, end).replace(/^\s*\n/, '');
    entries.push({
      id: String(start),
      stamp,
      title: rawTitle.trim(),
      url: frontmatterUrl(content) || footerUrl,
      start,
      end,
      tokens: estimateTokens(block),
      content,
      boundaryKnown,
    });
  });
  return entries;
}

function frontmatterUrl(content: string): string {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content);
  if (!m) return '';
  const u = /^url:\s*(.+)$/m.exec(m[1]);
  if (!u) return '';
  const v = u[1].trim();
  if (v.startsWith('"') && v.endsWith('"')) {
    try {
      return JSON.parse(v) as string;
    } catch {
      return v.slice(1, -1);
    }
  }
  return v;
}

/**
 * Remove the given entries (by id) from the file text. The blank lines that
 * separated each removed block from the text before it go too, so no gaps
 * pile up; everything else is untouched.
 */
export function removeEntries(text: string, ids: readonly string[]): string {
  const wanted = new Set(ids);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const targets = parseCapturedEntries(text)
    .filter((e) => e.boundaryKnown && wanted.has(e.id))
    .sort((a, b) => b.start - a.start);
  let out = text;
  for (const e of targets) {
    // Extend the start back over the blank lines that preceded the heading.
    let start = e.start;
    while (start > 0 && /[\r\n]/.test(out[start - 1])) start--;
    const before = out.slice(0, start);
    const after = out.slice(e.end).replace(/^[\r\n]+/, '');
    if (!before) out = after;
    // Keep one newline ending the preceding text, plus a blank line before
    // whatever follows.
    else out = after ? `${before}${eol}${eol}${after}` : `${before}${eol}`;
  }
  return out;
}

/** What identifies an entry across re-reads of the file (offsets can shift). */
export type EntryKey = Pick<CapturedEntry, 'stamp' | 'title' | 'content'>;

/**
 * Re-locate previously listed entries in the file's CURRENT text. The ids from
 * the listing are character offsets, which go stale if the file changed in the
 * meantime (another capture landed, the user edited it); matching on the
 * entry's own text means a stale listing can never remove the wrong block.
 */
export function matchEntryIds(text: string, picked: readonly EntryKey[]): string[] {
  const keyOf = (e: EntryKey) => `${e.stamp}\u0000${e.title}\u0000${e.content}`;
  const wanted = new Map<string, number>();
  for (const p of picked) wanted.set(keyOf(p), (wanted.get(keyOf(p)) ?? 0) + 1);
  const ids: string[] = [];
  for (const e of parseCapturedEntries(text)) {
    if (!e.boundaryKnown) continue;
    const k = keyOf(e);
    const left = wanted.get(k) ?? 0;
    if (left > 0) {
      ids.push(e.id);
      wanted.set(k, left - 1);
    }
  }
  return ids;
}

/**
 * Turn an entry into a skill reference file ("move to skill"). Entries written
 * with frontmatter keep it as-is; entries without one get a minimal header so
 * the skill index can show their title, source and date.
 */
export function entryToReferenceFile(
  entry: Pick<CapturedEntry, 'stamp' | 'title' | 'url' | 'content'>,
  slugify: (title: string, url: string, capturedAt: string) => string
): { fileName: string; content: string } {
  const capturedAt =
    /^captured_at:\s*(\S+)/m.exec(entry.content.split(/\n---/)[0] ?? '')?.[1] ??
    `${entry.stamp.replace(' ', 'T')}:00`;
  const body = entry.content.replace(/\r\n/g, '\n');
  const hasFrontmatter = /^---\n[\s\S]*?\n---/.test(body);
  const content = hasFrontmatter
    ? body
    : `---\nurl: ${JSON.stringify(entry.url)}\ntitle: ${JSON.stringify(entry.title)}\ncaptured_at: ${capturedAt}\n---\n\n${body}`;
  return {
    fileName: `${slugify(entry.title, entry.url, capturedAt)}.md`,
    content: content.endsWith('\n') ? content : `${content}\n`,
  };
}
