/**
 * Quick project setup (v1.10.0+).
 *
 * First-run users had to link each context file separately and then change
 * the output mode by hand; until they did, captures only went to the
 * clipboard. Quick setup asks for the project folder once, finds the agent
 * context files already in it, links them as the default route, and uses the
 * same folder for Agent Skill output.
 */

import type { OutputMode } from './types';

/** Context files we look for, as paths relative to the project root. */
export const KNOWN_CONTEXT_FILES: readonly (readonly string[])[] = [
  ['CLAUDE.md'],
  ['AGENTS.md'],
  ['GEMINI.md'],
  ['.cursorrules'],
  ['.windsurfrules'],
  ['.clinerules'],
  ['.github', 'copilot-instructions.md'],
];

/** Files offered for creation when the folder has none of the above. */
export const CREATABLE_CONTEXT_FILES = ['CLAUDE.md', 'AGENTS.md'] as const;
export type CreatableContextFile = (typeof CREATABLE_CONTEXT_FILES)[number];

/** The slice of FileSystemDirectoryHandle we use (kept minimal for testing). */
export interface DirLike {
  getDirectoryHandle(name: string): Promise<DirLike>;
  getFileHandle(name: string): Promise<FileSystemFileHandle>;
}

export interface FoundContextFile {
  /** Path relative to the project root, e.g. ".github/copilot-instructions.md". */
  path: string;
  handle: FileSystemFileHandle;
}

/**
 * Find the known context files in a project folder, in the order of
 * KNOWN_CONTEXT_FILES. Missing files and entries that are not files (for
 * example a `.clinerules/` directory) are skipped.
 */
export async function findContextFiles(dir: DirLike): Promise<FoundContextFile[]> {
  const found: FoundContextFile[] = [];
  for (const parts of KNOWN_CONTEXT_FILES) {
    try {
      let cur = dir;
      for (const part of parts.slice(0, -1)) cur = await cur.getDirectoryHandle(part);
      const handle = await cur.getFileHandle(parts[parts.length - 1]);
      found.push({ path: parts.join('/'), handle });
    } catch {
      // NotFoundError / TypeMismatchError: not present as a file.
    }
  }
  return found;
}

/**
 * The output mode to switch to once a write target is linked. Only the
 * untouched default (clipboard) is changed, so a mode the user picked on
 * purpose is kept.
 */
export function modeAfterLinking(
  current: OutputMode,
  linked: 'context-file' | 'skill'
): OutputMode | null {
  if (current !== 'clipboard') return null;
  return linked === 'context-file' ? 'claude-md' : 'skill';
}

/**
 * Whether the popup should point out that captures are not reaching the
 * linked files: a context file or skill folder is linked, but the output mode
 * still sends captures only to the clipboard or the buffer.
 */
export function shouldSuggestFileMode(input: {
  mode: OutputMode;
  hasLinkedRoute: boolean;
  hasSkillDir: boolean;
}): boolean {
  const reachesFiles = input.mode === 'claude-md' || input.mode === 'skill' || input.mode === 'mcp-store';
  return !reachesFiles && (input.hasLinkedRoute || input.hasSkillDir);
}
