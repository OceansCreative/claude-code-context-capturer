/**
 * On-device summarization (v1.9.0+) with Chrome's built-in Summarizer API.
 *
 * The preview window offers "Summarize on-device" for long captures: the body
 * is condensed to key points by the model that ships with Chrome, so nothing
 * leaves the machine and the capture costs far fewer tokens in the agent's
 * context. The frontmatter and source footer are kept as they are.
 *
 * The Summarizer API needs Chrome 138+ and capable hardware, so callers must
 * check `summarizerAvailability()` and hide the feature when it's unavailable.
 */

import { estimateTokens } from './context-budget';

export type SummarizerAvailability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

/** The slice of the Summarizer API we use (kept minimal for testing). */
export interface SummarizerLike {
  summarize(input: string, options?: { context?: string }): Promise<string>;
  inputQuota?: number;
  destroy?(): void;
}

interface SummarizerCreateOptions {
  type: 'key-points' | 'tldr' | 'teaser' | 'headline';
  format: 'markdown' | 'plain-text';
  length: 'short' | 'medium' | 'long';
  sharedContext?: string;
  expectedInputLanguages?: string[];
  outputLanguage?: string;
  monitor?: (m: EventTarget) => void;
}

interface SummarizerStatic {
  availability(options?: Partial<SummarizerCreateOptions>): Promise<SummarizerAvailability>;
  create(options: SummarizerCreateOptions): Promise<SummarizerLike>;
}

const INPUT_LANGUAGES = ['en', 'ja', 'es'];

function summarizerApi(): SummarizerStatic | null {
  const api = (globalThis as { Summarizer?: SummarizerStatic }).Summarizer;
  return api && typeof api.availability === 'function' ? api : null;
}

/** Whether on-device summarization can run here (never throws). */
export async function summarizerAvailability(
  locale: 'en' | 'ja'
): Promise<SummarizerAvailability> {
  const api = summarizerApi();
  if (!api) return 'unavailable';
  try {
    return await api.availability({
      type: 'key-points',
      format: 'markdown',
      length: 'long',
      expectedInputLanguages: INPUT_LANGUAGES,
      outputLanguage: locale,
    });
  } catch {
    return 'unavailable';
  }
}

/**
 * Create the summarizer. Must be called from a user gesture when the model
 * still needs downloading; `onProgress` receives 0–1 while it downloads.
 */
export async function createSummarizer(
  locale: 'en' | 'ja',
  onProgress?: (fraction: number) => void
): Promise<SummarizerLike> {
  const api = summarizerApi();
  if (!api) throw new Error('The Summarizer API is not available in this browser.');
  return api.create({
    type: 'key-points',
    format: 'markdown',
    length: 'long',
    sharedContext: 'A web page a developer is saving as reference material for an AI coding agent. Keep concrete facts, API names, commands, versions and caveats.',
    expectedInputLanguages: INPUT_LANGUAGES,
    outputLanguage: locale,
    monitor(m) {
      m.addEventListener('downloadprogress', (e) => {
        const loaded = (e as Event & { loaded?: number }).loaded;
        if (typeof loaded === 'number') onProgress?.(loaded);
      });
    },
  });
}

/** A capture split into the parts we keep and the body we summarize. */
export interface CaptureParts {
  /** Leading YAML frontmatter block (with its trailing newline), or ''. */
  head: string;
  body: string;
  /** Trailing source footer ("---" + "*Source: …*"), or ''. */
  foot: string;
}

export function splitCaptureMarkdown(markdown: string): CaptureParts {
  const text = markdown.replace(/\r\n/g, '\n');
  const fm = /^---\n[\s\S]*?\n---\n/.exec(text);
  const head = fm ? fm[0] : '';
  let rest = text.slice(head.length);
  const footer = /\n+---\n+\*(?:Source|出典): \[[^\n]*\]\([^\n]*\)\*\s*$/.exec(rest);
  // Normalize to exactly one blank line before the footer's rule.
  const foot = footer ? `\n\n${footer[0].replace(/^\n+/, '')}` : '';
  if (footer) rest = rest.slice(0, footer.index);
  return { head, body: rest.trim(), foot };
}

/**
 * Split text into chunks of at most `maxTokens` (estimated), on paragraph
 * boundaries where possible. A single paragraph larger than the limit is cut
 * by characters.
 */
export function chunkByTokens(text: string, maxTokens: number): string[] {
  const chunks: string[] = [];
  let current = '';
  const push = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };
  for (const para of text.split(/\n{2,}/)) {
    if (estimateTokens(para) > maxTokens) {
      push();
      // Cut an oversized paragraph into slices that fit.
      let rest = para;
      while (rest) {
        let size = rest.length;
        while (size > 1 && estimateTokens(rest.slice(0, size)) > maxTokens) size = Math.floor(size / 2);
        chunks.push(rest.slice(0, size));
        rest = rest.slice(size);
      }
      continue;
    }
    const candidate = current ? `${current}\n\n${para}` : para;
    if (estimateTokens(candidate) > maxTokens) {
      push();
      current = para;
    } else {
      current = candidate;
    }
  }
  push();
  return chunks;
}

/** Most chunks we summarize; longer pages are summarized from their start. */
export const MAX_CHUNKS = 12;

export interface SummaryResult {
  markdown: string;
  /** True when the page was longer than MAX_CHUNKS chunks and was cut. */
  truncated: boolean;
}

/**
 * Summarize a capture's body, keeping its frontmatter and footer. Each chunk is
 * summarized separately (the model's input is limited) and the key points are
 * concatenated in page order.
 */
export async function summarizeCapture(
  markdown: string,
  summarizer: SummarizerLike,
  opts: { title: string; url: string; locale: 'en' | 'ja'; onChunk?: (done: number, total: number) => void }
): Promise<SummaryResult> {
  const { head, body, foot } = splitCaptureMarkdown(markdown);
  const quota = summarizer.inputQuota && summarizer.inputQuota > 0 ? summarizer.inputQuota : 4000;
  const all = chunkByTokens(body, Math.max(500, Math.floor(quota * 0.6)));
  const chunks = all.slice(0, MAX_CHUNKS);
  const parts: string[] = [];
  for (let i = 0; i < chunks.length; i++) {
    opts.onChunk?.(i, chunks.length);
    const out = await summarizer.summarize(chunks[i], {
      context: `From "${opts.title}"${chunks.length > 1 ? ` (part ${i + 1} of ${chunks.length})` : ''}.`,
    });
    if (out.trim()) parts.push(out.trim());
  }
  opts.onChunk?.(chunks.length, chunks.length);

  const ja = opts.locale === 'ja';
  const note = ja
    ? `> Chrome の端末内 AI で要約しました。全文: ${opts.url}`
    : `> Summarized on-device with Chrome's built-in AI. Full page: ${opts.url}`;
  const truncated = all.length > chunks.length;
  const cut = truncated
    ? [ja ? '_（ページが長いため、前半のみ要約しています）_' : '_(Long page: only the first part was summarized.)_']
    : [];
  const heading = ja ? '## 要点' : '## Key points';
  const summaryBody = [note, '', heading, '', parts.join('\n\n'), ...(cut.length ? ['', ...cut] : [])].join('\n');
  const markdownOut = `${head}${head ? '\n' : ''}${summaryBody}${foot || '\n'}`;
  return { markdown: markdownOut.endsWith('\n') ? markdownOut : `${markdownOut}\n`, truncated };
}
