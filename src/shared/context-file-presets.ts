/**
 * Agent context-file presets (v1.7.0+).
 *
 * `AGENTS.md` has become the cross-tool convention for agent instructions
 * (Codex and a growing list of other agents read it), alongside each tool's
 * own file. These presets drive the options page's "Create new file" flow so
 * a user can start a fresh context file with the right name — and, for
 * Cursor's `.mdc` rule format, the header Cursor needs — without hand-typing.
 */

export type ContextFilePresetId = 'claude' | 'agents' | 'gemini' | 'copilot' | 'cursor-mdc';

export interface ContextFilePreset {
  id: ContextFilePresetId;
  /** Default file name offered in the save dialog. */
  suggestedName: string;
  /** Which agent(s) read this file — shown next to the name in the UI. */
  agents: string;
  /**
   * Where the file should live relative to the project root, when it isn't
   * the root itself. Shown as a hint; the save dialog can't pre-select a
   * project-relative directory.
   */
  placementHint?: string;
}

export const CONTEXT_FILE_PRESETS: readonly ContextFilePreset[] = [
  { id: 'claude', suggestedName: 'CLAUDE.md', agents: 'Claude Code' },
  { id: 'agents', suggestedName: 'AGENTS.md', agents: 'Codex, Cursor, Copilot, …' },
  { id: 'gemini', suggestedName: 'GEMINI.md', agents: 'Gemini CLI' },
  {
    id: 'copilot',
    suggestedName: 'copilot-instructions.md',
    agents: 'GitHub Copilot',
    placementHint: '.github/',
  },
  {
    id: 'cursor-mdc',
    suggestedName: 'captured-context.mdc',
    agents: 'Cursor (Project Rules)',
    placementHint: '.cursor/rules/',
  },
];

export function getPreset(id: ContextFilePresetId): ContextFilePreset {
  const preset = CONTEXT_FILE_PRESETS.find((p) => p.id === id);
  if (!preset) throw new Error(`Unknown context-file preset: ${id}`);
  return preset;
}

/**
 * Content to seed a NEW, EMPTY file with, chosen by the name the user actually
 * saved under (they may have renamed it in the dialog). Returns '' when no
 * seed is needed.
 *
 * Cursor's `.mdc` project rules must open with a frontmatter block. We seed an
 * "agent requested" rule (`alwaysApply: false` + a description): Cursor pulls
 * it in only when the description looks relevant, which is exactly the
 * on-demand behaviour captured reference material wants — it doesn't tax
 * every request the way an always-applied rule would.
 */
export function initialContentFor(fileName: string): string {
  if (fileName.toLowerCase().endsWith('.mdc')) {
    return [
      '---',
      'description: Reference material captured from the web (docs, issues, discussions). Use when the task touches these sources.',
      'alwaysApply: false',
      '---',
      '',
      '# Captured web context',
      '',
    ].join('\n');
  }
  return '';
}

/**
 * Types for the "create new file" save dialog. Restricted to the preset's own
 * extension so the OS dialog can't default to `.md` and save a Cursor rule as
 * `captured-context.mdc.md` (possible with multi-extension type lists).
 */
export function savePickerTypesFor(suggestedName: string): FilePickerAcceptType[] {
  if (suggestedName.toLowerCase().endsWith('.mdc')) {
    return [{ description: 'Cursor rule', accept: { 'text/markdown': ['.mdc'] } }];
  }
  return [{ description: 'Markdown', accept: { 'text/markdown': ['.md'] } }];
}

/**
 * File types accepted by the "link existing file" picker. Markdown files plus
 * the extension-less / non-Markdown rule files agents use. (The picker still
 * offers "All files" for anything else.)
 */
export const CONTEXT_FILE_PICKER_TYPES: FilePickerAcceptType[] = [
  {
    description: 'Agent context files',
    accept: {
      'text/markdown': ['.md', '.markdown', '.mdc'],
      'text/plain': ['.cursorrules', '.windsurfrules', '.clinerules', '.txt'],
    },
  },
];
