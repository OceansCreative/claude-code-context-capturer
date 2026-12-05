/**
 * Agent Skill output (v1.9.0+) — pure helpers.
 *
 * Agent Skills (`SKILL.md`) are the cross-tool convention for on-demand
 * context: at session start an agent sees only each skill's `name` and
 * `description`; the body and its `references/` files are read only when the
 * task calls for them. Captured web pages are exactly that kind of material, so
 * in `skill` output mode each capture becomes `references/<slug>.md` inside a
 * skill folder, and `SKILL.md` keeps an index of them.
 *
 *   <project>/.claude/skills/<name>/SKILL.md
 *   <project>/.claude/skills/<name>/references/<slug>.md
 *
 * Everything here is pure (no file system access) so it unit-tests cleanly; the
 * file I/O lives in `skill-writer.ts`.
 */

export const DEFAULT_SKILL_NAME = 'web-references';

/** Skill directories we write into, relative to the linked project folder. */
export const CLAUDE_SKILLS_DIR = ['.claude', 'skills'] as const;
/** Cross-tool location read by Codex and other Agent Skills–aware tools. */
export const AGENTS_SKILLS_DIR = ['.agents', 'skills'] as const;

export const REFERENCES_DIR = 'references';
export const SKILL_FILE = 'SKILL.md';

/**
 * Generated descriptions start with this, so a later capture knows it may
 * rewrite the description. If the user edits it to anything else, we leave
 * their wording alone.
 */
export const GENERATED_DESCRIPTION_PREFIX = 'Web reference material captured with Context Capturer';

const INDEX_START = '<!-- ccc:index:start -->';
const INDEX_END = '<!-- ccc:index:end -->';

/** Spec limits for the `name` / `description` frontmatter fields. */
const NAME_MAX = 64;
const DESCRIPTION_MAX = 1024;
/** How many titles the generated description quotes. */
const DESCRIPTION_TITLES = 6;

/**
 * Normalize a user-entered skill name to the Agent Skills rules: lowercase
 * letters, digits and hyphens, at most 64 characters, and none of the reserved
 * words ("anthropic", "claude"). Falls back to the default when nothing usable
 * remains.
 */
export function sanitizeSkillName(input: string): string {
  let cleaned = (input ?? '').normalize('NFKD').toLowerCase();
  // Repeat until stable so "clclaudeaude" can't reassemble a reserved word.
  for (let prev = ''; prev !== cleaned; ) {
    prev = cleaned;
    cleaned = cleaned.replace(/anthropic|claude/g, '');
  }
  cleaned = cleaned
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, NAME_MAX)
    .replace(/-+$/g, '');
  return cleaned || DEFAULT_SKILL_NAME;
}

/** What the index needs to know about one reference file. */
export interface ReferenceMeta {
  fileName: string;
  title: string;
  url: string;
  /** ISO 8601, or '' when unknown. */
  capturedAt: string;
}

/** Read the title / url / captured_at of a reference file from its frontmatter. */
export function parseReferenceMeta(fileName: string, content: string): ReferenceMeta {
  const fm = splitFrontmatter(content);
  const fields = fm ? parseSimpleYaml(fm.yaml) : {};
  let title = fields.title ?? '';
  if (!title) {
    const h1 = /^#\s+(.+)$/m.exec(fm ? fm.body : content);
    title = h1 ? h1[1].trim() : '';
  }
  return {
    fileName,
    title: title || fileName.replace(/\.md$/i, ''),
    url: fields.url ?? '',
    capturedAt: fields.captured_at ?? '',
  };
}

/**
 * Build the next `SKILL.md`. With no existing file, a fresh one is generated.
 * With an existing file, the user's own text is kept: only the index block
 * between the `ccc:index` markers is replaced, and the description is updated
 * only while it is still the generated one.
 */
export function buildSkillMd(
  existing: string | null,
  skillName: string,
  refs: ReferenceMeta[]
): string {
  const sorted = sortReferences(refs);
  const description = generateDescription(sorted);
  const index = renderIndex(sorted);

  if (!existing || !existing.trim()) {
    return [
      '---',
      `name: ${skillName}`,
      `description: ${yamlString(description)}`,
      '---',
      '',
      '# Web references',
      '',
      'Reference material captured from the web. Each file in `references/` is one page, with its source URL and capture date in the frontmatter.',
      '',
      'Read only the files that match the current task. Prefer the newest capture when two files cover the same topic, and check the source URL when exact, current details matter.',
      '',
      index,
      '',
    ].join('\n');
  }

  let next = existing.replace(/\r\n/g, '\n');
  next = replaceGeneratedDescription(next, description);
  // Replace a properly paired index block: the first end marker and the start
  // marker closest before it. An unpaired marker (the user deleted its partner)
  // is dropped and a fresh index appended, so we never cut across user text.
  const end = next.indexOf(INDEX_END);
  const start = end === -1 ? -1 : next.lastIndexOf(INDEX_START, end);
  if (start !== -1) {
    const before = stripMarkers(next.slice(0, start));
    const after = stripMarkers(next.slice(end + INDEX_END.length));
    return before + index + after;
  }
  return `${stripMarkers(next).replace(/\s*$/, '')}\n\n${index}\n`;
}

function stripMarkers(text: string): string {
  return text
    .split('\n')
    .filter((line) => line.trim() !== INDEX_START && line.trim() !== INDEX_END)
    .join('\n');
}

function sortReferences(refs: ReferenceMeta[]): ReferenceMeta[] {
  // Newest first; files without a date sink to the bottom, then by name.
  return [...refs].sort((a, b) => {
    if (a.capturedAt !== b.capturedAt) {
      if (!a.capturedAt) return 1;
      if (!b.capturedAt) return -1;
      return b.capturedAt.localeCompare(a.capturedAt);
    }
    return a.fileName.localeCompare(b.fileName);
  });
}

/** The generated `description`: what's inside, and when to use it. */
export function generateDescription(sortedRefs: ReferenceMeta[]): string {
  const n = sortedRefs.length;
  const when =
    ' Use when the task involves these topics, libraries or sources; open only the matching file under references/.';
  if (n === 0) return `${GENERATED_DESCRIPTION_PREFIX}.${when}`;
  const titles = sortedRefs.slice(0, DESCRIPTION_TITLES).map((r) => {
    const clean = r.title.replace(/["\n\r]/g, ' ').replace(/\s+/g, ' ').trim();
    return `"${clean.length > 80 ? `${clean.slice(0, 79)}…` : clean}"`;
  });
  // Quote as many titles as fit within the spec's 1024-character limit.
  for (let k = titles.length; k >= 0; k--) {
    const more = n > k ? (k > 0 ? ', and more' : '') : '';
    const list = k > 0 ? `, including ${titles.slice(0, k).join(', ')}${more}` : '';
    const text = `${GENERATED_DESCRIPTION_PREFIX}: ${n} page${n === 1 ? '' : 's'}${list}.${when}`;
    if (text.length <= DESCRIPTION_MAX) return text;
  }
  return `${GENERATED_DESCRIPTION_PREFIX}.${when}`;
}

function renderIndex(sortedRefs: ReferenceMeta[]): string {
  const lines = [INDEX_START, '## Index', ''];
  if (sortedRefs.length === 0) {
    lines.push('_No references yet._');
  }
  for (const r of sortedRefs) {
    const meta = [hostOf(r.url), r.capturedAt.slice(0, 10)].filter(Boolean).join(', ');
    const title = r.title.replace(/[[\]]/g, (m) => `\\${m}`).replace(/\s+/g, ' ').trim();
    lines.push(`- [${title}](${REFERENCES_DIR}/${encodeURI(r.fileName)})${meta ? ` — ${meta}` : ''}`);
  }
  lines.push(INDEX_END);
  return lines.join('\n');
}

function replaceGeneratedDescription(text: string, description: string): string {
  const fm = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  if (!fm) return text;
  const lines = fm[1].split('\n');
  const i = lines.findIndex((l) => /^description:/.test(l));
  if (i === -1) return text;
  const current = unquoteYaml(lines[i].replace(/^description:\s*/, ''));
  if (!current.startsWith(GENERATED_DESCRIPTION_PREFIX)) return text;
  lines[i] = `description: ${yamlString(description)}`;
  const tail = fm[0].endsWith('\n') ? '\n' : '';
  return `---\n${lines.join('\n')}\n---${tail}${text.slice(fm[0].length)}`;
}

// ---------------------------------------------------------------------------
// Tiny YAML helpers (only the flat `key: value` shape our frontmatter uses)
// ---------------------------------------------------------------------------

export function splitFrontmatter(
  content: string
): { yaml: string; body: string } | null {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
  if (!m) return null;
  return { yaml: m[1], body: content.slice(m[0].length) };
}

function parseSimpleYaml(yaml: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of yaml.split(/\r?\n/)) {
    const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (m) out[m[1]] = unquoteYaml(m[2]);
  }
  return out;
}

function unquoteYaml(value: string): string {
  const v = value.trim();
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
    try {
      return JSON.parse(v) as string;
    } catch {
      return v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) {
    return v.slice(1, -1).replace(/''/g, "'");
  }
  return v;
}

/** A JSON string literal is a valid YAML double-quoted scalar. */
function yamlString(value: string): string {
  return JSON.stringify(value);
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
