/**
 * Agent Skill output (v1.9.0+) — File System Access writes.
 *
 * Given the linked project folder, writes captures into
 * `.claude/skills/<name>/references/` (and optionally the cross-tool
 * `.agents/skills/<name>/references/`), then rebuilds that skill's SKILL.md
 * index from the reference files on disk. Used by the offscreen document (for
 * captures) and the options page (for "move to skill").
 */

import { slugFileNamesToRemove } from './artifact-file';
import { estimateTokens } from './context-budget';
import {
  AGENTS_SKILLS_DIR,
  CLAUDE_SKILLS_DIR,
  REFERENCES_DIR,
  SKILL_FILE,
  buildSkillMd,
  parseReferenceMeta,
  type ReferenceMeta,
} from './skill-store';

export interface SkillWriteRequest {
  /** Already sanitized skill name (see sanitizeSkillName). */
  skillName: string;
  /** Stable prefix of a previous version to replace, or null. */
  cleanupPrefix: string | null;
  /** Reference files to write (file name + full content). */
  files: Array<{ fileName: string; content: string }>;
  /** Also write the same skill under `.agents/skills/`. */
  mirrorAgents: boolean;
  /**
   * Never overwrite an existing reference: give clashing names a `-2`, `-3`…
   * suffix instead ("move to skill"; captures replace by cleanupPrefix).
   */
  keepExisting?: boolean;
}

export interface SkillWriteResult {
  /** Paths written, relative to the project folder (for messages). */
  skillPaths: string[];
  /** Number of reference files in the (first) skill after the write. */
  referenceCount: number;
  /** Estimated tokens of SKILL.md — what an agent reads when it opens the skill. */
  skillMdTokens: number;
}

type DirEntries = AsyncIterable<[string, FileSystemHandle]>;

async function dirAt(
  root: FileSystemDirectoryHandle,
  parts: readonly string[]
): Promise<FileSystemDirectoryHandle> {
  let dir = root;
  for (const part of parts) {
    dir = await dir.getDirectoryHandle(part, { create: true });
  }
  return dir;
}

async function readTextIfExists(
  dir: FileSystemDirectoryHandle,
  name: string
): Promise<string | null> {
  try {
    const handle = await dir.getFileHandle(name);
    return await (await handle.getFile()).text();
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotFoundError') return null;
    throw err;
  }
}

async function writeText(
  dir: FileSystemDirectoryHandle,
  name: string,
  content: string
): Promise<void> {
  const handle = await dir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable({ keepExistingData: false });
  await writable.write(content);
  await writable.close();
}

async function markdownFileNames(dir: FileSystemDirectoryHandle): Promise<string[]> {
  const names: string[] = [];
  for await (const [name, handle] of dir as unknown as DirEntries) {
    if (handle.kind === 'file' && /\.(md|markdown)$/i.test(name)) names.push(name);
  }
  return names;
}

/** `name.md` → `name-2.md`, `name-3.md`… until it isn't in `taken`. */
export function uniqueName(fileName: string, taken: ReadonlySet<string>): string {
  if (!taken.has(fileName)) return fileName;
  const m = /^(.*?)(\.[^.]+)?$/.exec(fileName)!;
  for (let i = 2; ; i++) {
    const candidate = `${m[1]}-${i}${m[2] ?? ''}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Write the reference files and refresh SKILL.md in one skill folder. */
async function writeOneSkill(
  skillsRoot: FileSystemDirectoryHandle,
  req: SkillWriteRequest
): Promise<{ referenceCount: number; skillMdTokens: number }> {
  const skillDir = await skillsRoot.getDirectoryHandle(req.skillName, { create: true });
  const refsDir = await skillDir.getDirectoryHandle(REFERENCES_DIR, { create: true });

  if (req.cleanupPrefix) {
    const existing = await markdownFileNames(refsDir);
    for (const name of slugFileNamesToRemove(existing, req.cleanupPrefix)) {
      try {
        await refsDir.removeEntry(name);
      } catch {
        // Best-effort: it will be overwritten or left behind.
      }
    }
  }
  const taken = new Set(req.keepExisting ? await markdownFileNames(refsDir) : []);
  for (const f of req.files) {
    const name = req.keepExisting ? uniqueName(f.fileName, taken) : f.fileName;
    taken.add(name);
    await writeText(refsDir, name, f.content);
  }

  const refs: ReferenceMeta[] = [];
  for (const name of await markdownFileNames(refsDir)) {
    const text = await readTextIfExists(refsDir, name);
    if (text !== null) refs.push(parseReferenceMeta(name, text));
  }
  const existingSkill = await readTextIfExists(skillDir, SKILL_FILE);
  const skillMd = buildSkillMd(existingSkill, req.skillName, refs);
  await writeText(skillDir, SKILL_FILE, skillMd);
  return { referenceCount: refs.length, skillMdTokens: estimateTokens(skillMd) };
}

/** Write a capture (or moved entries) into the project's skill folder(s). */
export async function writeSkillFileset(
  projectDir: FileSystemDirectoryHandle,
  req: SkillWriteRequest
): Promise<SkillWriteResult> {
  const roots = req.mirrorAgents ? [CLAUDE_SKILLS_DIR, AGENTS_SKILLS_DIR] : [CLAUDE_SKILLS_DIR];
  const skillPaths: string[] = [];
  let first: { referenceCount: number; skillMdTokens: number } | null = null;
  for (const parts of roots) {
    const result = await writeOneSkill(await dirAt(projectDir, parts), req);
    first ??= result;
    skillPaths.push(`${parts.join('/')}/${req.skillName}/`);
  }
  return { skillPaths, referenceCount: first!.referenceCount, skillMdTokens: first!.skillMdTokens };
}
