import { useEffect, useState } from 'react';
import {
  loadOptions,
  saveOptions,
  resetOptions,
  loadOnboardingState,
  saveOnboardingState,
} from '@/shared/options-storage';
import OnboardingChecklist from './OnboardingChecklist';
import { deriveOnboardingSteps } from './onboarding';
import {
  readBuffer,
  removeFromBuffer,
  clearBuffer,
  exportBufferAsMarkdown,
  type BufferEntry,
} from '@/shared/buffer-storage';
import {
  listRoutes,
  saveRoute,
  deleteRoute,
  saveMcpDir,
  getMcpDir,
  clearMcpDir,
  saveSkillProjectDir,
  getSkillProjectDir,
  clearSkillProjectDir,
} from '@/shared/handle-store';
import ContextInventory from './ContextInventory';
import { sanitizeSkillName } from '@/shared/skill-store';
import {
  DEFAULT_OPTIONS,
  type ClaudeMdRoute,
  type OutputMode,
  type UserOptions,
} from '@/shared/types';
import { t } from '@/shared/i18n';
import {
  CONTEXT_FILE_PICKER_TYPES,
  CONTEXT_FILE_PRESETS,
  getPreset,
  initialContentFor,
  savePickerTypesFor,
  type ContextFilePresetId,
} from '@/shared/context-file-presets';
import { assessBudget, estimateTokens, formatTokens } from '@/shared/context-budget';
import {
  defaultSelection,
  findContextFiles,
  modeAfterLinking,
  type CreatableContextFile,
  type FoundContextFile,
} from '@/shared/project-setup';

interface RouteRow extends ClaudeMdRoute {
  /** Aggregate permission: 'granted' iff every handle is granted. */
  permission: PermissionState;
  /** Per-handle perm state for the per-file UI badges. */
  perHandle: { name: string; permission: PermissionState; tokens?: number }[];
}

/** Pick an existing agent context file (CLAUDE.md, AGENTS.md, .cursorrules …). */
async function pickExistingContextFile(): Promise<FileSystemFileHandle | null> {
  if (!('showOpenFilePicker' in window)) {
    alert(t('errNoFsaApi'));
    return null;
  }
  try {
    const [handle] = await window.showOpenFilePicker({
      types: CONTEXT_FILE_PICKER_TYPES,
      multiple: false,
    });
    return handle;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return null;
    alert(`${t('errCouldNotPickFile')} ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

/**
 * v1.7.0+: create a NEW context file from a preset (CLAUDE.md, AGENTS.md,
 * GEMINI.md, Copilot instructions, Cursor `.mdc` rule).
 *
 * Caution: Chrome's showSaveFilePicker creates-or-TRUNCATES the chosen file
 * once the user confirms the OS "Replace?" prompt — before we ever get the
 * handle. So choosing an existing file here empties it. We warn up front and
 * steer users with an existing file to "Link existing file" instead. An empty
 * result gets the preset's seed (e.g. the frontmatter Cursor requires at the
 * top of an `.mdc` rule).
 */
async function createContextFile(
  presetId: ContextFilePresetId
): Promise<FileSystemFileHandle | null> {
  if (!('showSaveFilePicker' in window)) {
    alert(t('errNoSavePicker'));
    return null;
  }
  const preset = getPreset(presetId);
  if (!confirm(t('confirmCreateNewFile', [preset.suggestedName]))) return null;
  let handle: FileSystemFileHandle;
  try {
    handle = await window.showSaveFilePicker({
      suggestedName: preset.suggestedName,
      types: savePickerTypesFor(preset.suggestedName),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return null;
    alert(`${t('errCouldNotPickFile')} ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
  try {
    const file = await handle.getFile();
    const seed = initialContentFor(handle.name);
    if (file.size === 0 && seed) {
      const writable = await handle.createWritable({ keepExistingData: false });
      await writable.write(seed);
      await writable.close();
    }
  } catch (err) {
    alert(`${t('errCouldNotPickFile')} ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
  if (preset.placementHint) {
    alert(t('newFilePlacementHint', [handle.name, preset.placementHint, preset.agents]));
  }
  return handle;
}

export default function App() {
  const [options, setOptions] = useState<UserOptions>(DEFAULT_OPTIONS);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [buffer, setBuffer] = useState<BufferEntry[]>([]);
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [mcpDirName, setMcpDirName] = useState<string | null>(null);
  const [mcpDirPermission, setMcpDirPermission] = useState<PermissionState | null>(null);
  // v1.9.0+: skill output mode — the linked project folder.
  const [skillDirName, setSkillDirName] = useState<string | null>(null);
  const [skillDirPermission, setSkillDirPermission] = useState<PermissionState | null>(null);
  // v1.9.0+: which linked file's capture inventory is open (route id + handle index).
  const [inventoryOpen, setInventoryOpen] = useState<{ routeId: string; idx: number } | null>(null);
  // v1.7.0+: which preset the "Create new file" buttons use.
  const [newFilePreset, setNewFilePreset] = useState<ContextFilePresetId>('claude');

  // First-run onboarding. `onboardingReady` gates the initial render so the
  // checklist never flashes for users who already dismissed it. It's visible
  // when opened via ?welcome=1 OR while it hasn't been dismissed yet.
  const [onboardingReady, setOnboardingReady] = useState(false);
  const [onboardingVisible, setOnboardingVisible] = useState(false);
  const [everCaptured, setEverCaptured] = useState(false);
  // v1.10.0+: quick setup. A picked project folder with no context file yet
  // waits here until the user chooses which file to create.
  const [setupDir, setSetupDir] = useState<FileSystemDirectoryHandle | null>(null);
  const [setupNotice, setSetupNotice] = useState<string | null>(null);
  const [setupFound, setSetupFound] = useState<FoundContextFile[] | null>(null);
  const [setupPicked, setSetupPicked] = useState<Set<string>>(new Set());
  const [setupBusy, setSetupBusy] = useState(false);
  const [shortcuts, setShortcuts] = useState<{ page: string; selection: string }>({
    page: '',
    selection: '',
  });

  useEffect(() => {
    void loadOptions().then(setOptions);
    void readBuffer().then(setBuffer);
    void refreshRoutes();
    void refreshMcpDir();
    void refreshSkillDir();
    void chrome.commands?.getAll?.().then((commands) => {
      const keyOf = (name: string) => commands.find((c) => c.name === name)?.shortcut ?? '';
      setShortcuts({ page: keyOf('capture-page'), selection: keyOf('capture-selection') });
    });

    const welcome =
      new URLSearchParams(window.location.search).get('welcome') === '1';
    // Strip ?welcome=1 so a manual reload (or "Got it") doesn't force it back.
    if (welcome) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    void loadOnboardingState().then((state) => {
      setEverCaptured(state.everCaptured);
      setOnboardingVisible(welcome || !state.dismissed);
      setOnboardingReady(true);
    });
  }, []);

  async function refreshMcpDir() {
    const dir = await getMcpDir();
    if (!dir) {
      setMcpDirName(null);
      setMcpDirPermission(null);
      return;
    }
    setMcpDirName(dir.name);
    setMcpDirPermission(await dir.queryPermission({ mode: 'readwrite' }));
  }

  async function handleLinkMcpDir() {
    if (!('showDirectoryPicker' in window)) {
      alert(t('errNoDirPicker'));
      return;
    }
    let dir: FileSystemDirectoryHandle;
    try {
      // @ts-expect-error showDirectoryPicker is not in older lib.dom typings
      dir = await window.showDirectoryPicker({ mode: 'readwrite' });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      alert(`${t('errCouldNotPickDir')} ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    const perm = await dir.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') {
      alert(t('errWritePermNotGranted'));
      return;
    }
    await saveMcpDir(dir);
    await refreshMcpDir();
  }

  async function handleRegrantMcpDir() {
    const dir = await getMcpDir();
    if (!dir) return;
    try {
      await dir.requestPermission({ mode: 'readwrite' });
      await refreshMcpDir();
    } catch (err) {
      alert(`${t('errCouldNotRegrant')} ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleUnlinkMcpDir() {
    if (!confirm(t('confirmUnlinkMcpDir'))) {
      return;
    }
    await clearMcpDir();
    await refreshMcpDir();
  }

  async function refreshSkillDir() {
    const dir = await getSkillProjectDir();
    setSkillDirName(dir?.name ?? null);
    setSkillDirPermission(dir ? await dir.queryPermission({ mode: 'readwrite' }) : null);
  }

  async function handleLinkSkillDir() {
    if (!('showDirectoryPicker' in window)) {
      alert(t('errNoDirPicker'));
      return;
    }
    let dir: FileSystemDirectoryHandle;
    try {
      // @ts-expect-error showDirectoryPicker is not in older lib.dom typings
      dir = await window.showDirectoryPicker({ mode: 'readwrite', id: 'ccc-skill-project' });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      alert(`${t('errCouldNotPickDir')} ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    if ((await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') {
      alert(t('errWritePermNotGranted'));
      return;
    }
    await saveSkillProjectDir(dir);
    await refreshSkillDir();
    await switchModeAfterLinking('skill');
  }

  /**
   * v1.10.0+: once a write target is linked, move the output mode off the
   * clipboard default so captures actually reach it. Saved right away, like
   * the link itself. Returns the output mode now in effect. Skipped when the
   * mode drop-down holds an unsaved change, so that choice isn't overwritten.
   */
  async function switchModeAfterLinking(kind: 'context-file' | 'skill'): Promise<OutputMode> {
    const stored = await loadOptions();
    if (options.defaultMode !== stored.defaultMode) return stored.defaultMode;
    const next = modeAfterLinking(stored.defaultMode, kind);
    if (!next) return stored.defaultMode;
    await saveOptions({ ...stored, defaultMode: next });
    setOptions((cur) => ({ ...cur, defaultMode: next }));
    return next;
  }

  /**
   * Save a new default route for the given files (demoting any old default)
   * and return the output mode now in effect.
   */
  async function addDefaultRoute(
    dir: FileSystemDirectoryHandle,
    handles: FileSystemFileHandle[]
  ): Promise<OutputMode> {
    for (const r of routes.filter((x) => x.isDefault)) {
      await saveRoute({ ...r, isDefault: false });
    }
    await saveRoute({
      id: crypto.randomUUID(),
      label: dir.name,
      pattern: '',
      isDefault: true,
      createdAt: new Date().toISOString(),
      handles,
    });
    await refreshRoutes();
    // The same folder serves Agent Skill output, unless one is linked already.
    if (!(await getSkillProjectDir())) {
      await saveSkillProjectDir(dir);
      await refreshSkillDir();
    }
    return switchModeAfterLinking('context-file');
  }

  /** Tell the user what quick setup linked, and whether captures now go there. */
  function linkedNotice(files: string, folder: string, mode: OutputMode): string {
    return mode === 'claude-md'
      ? t('quickSetupLinked', [files, folder])
      : t('quickSetupLinkedModeKept', [files, folder]);
  }

  /** Run one quick-setup step at a time (guards against double clicks). */
  async function runSetupStep(step: () => Promise<void>) {
    if (setupBusy) return;
    setSetupBusy(true);
    try {
      await step();
    } catch (err) {
      alert(`${t('errCouldNotPickFile')} ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSetupBusy(false);
    }
  }

  /**
   * v1.10.0+ quick setup: pick the project folder once and list the context
   * files already in it, with one of them selected. The folder is also used
   * for Agent Skill output unless another folder is linked for that.
   */
  async function handleQuickSetup() {
    if (!('showDirectoryPicker' in window)) {
      alert(t('errNoDirPicker'));
      return;
    }
    let dir: FileSystemDirectoryHandle;
    try {
      // @ts-expect-error showDirectoryPicker is not in older lib.dom typings
      dir = await window.showDirectoryPicker({ mode: 'readwrite', id: 'ccc-skill-project' });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      alert(`${t('errCouldNotPickDir')} ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    if ((await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') {
      alert(t('errWritePermNotGranted'));
      return;
    }
    const found = await findContextFiles(dir);
    setSetupDir(dir);
    setSetupFound(found);
    const first = defaultSelection(found);
    setSetupPicked(new Set(first ? [first] : []));
    setSetupNotice(
      found.length ? t('quickSetupFound', [dir.name]) : t('quickSetupNoneFound', [dir.name])
    );
  }

  /** Quick setup, second step: link the selected files. */
  function handleQuickSetupLink() {
    void runSetupStep(async () => {
      const dir = setupDir;
      const picked = (setupFound ?? []).filter((f) => setupPicked.has(f.path));
      if (!dir || picked.length === 0) return;
      setSetupDir(null);
      setSetupFound(null);
      const mode = await addDefaultRoute(dir, picked.map((f) => f.handle));
      setSetupNotice(linkedNotice(picked.map((f) => f.path).join(', '), dir.name, mode));
    });
  }

  /** Quick setup, second step when the folder has none: create the chosen file. */
  function handleQuickSetupCreate(fileName: CreatableContextFile) {
    void runSetupStep(async () => {
      const dir = setupDir;
      if (!dir) return;
      setSetupDir(null);
      setSetupFound(null);
      const handle = await dir.getFileHandle(fileName, { create: true });
      const mode = await addDefaultRoute(dir, [handle]);
      setSetupNotice(linkedNotice(fileName, dir.name, mode));
    });
  }


  async function handleRegrantSkillDir() {
    const dir = await getSkillProjectDir();
    if (!dir) return;
    try {
      await dir.requestPermission({ mode: 'readwrite' });
    } finally {
      await refreshSkillDir();
    }
  }

  async function handleUnlinkSkillDir() {
    if (!confirm(t('confirmUnlinkSkillDir'))) return;
    await clearSkillProjectDir();
    await refreshSkillDir();
  }

  /** The linked project folder with write permission (prompts if needed), or null. */
  async function acquireSkillDir(): Promise<FileSystemDirectoryHandle | null> {
    const dir = await getSkillProjectDir();
    if (!dir) return null;
    let perm = await dir.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted') perm = await dir.requestPermission({ mode: 'readwrite' });
    await refreshSkillDir();
    return perm === 'granted' ? dir : null;
  }

  async function refreshRoutes() {
    const list = await listRoutes();
    const enriched: RouteRow[] = await Promise.all(
      list.map(async (r) => {
        const perHandle = await Promise.all(
          r.handles.map(async (h) => {
            const permission = await h.queryPermission({ mode: 'readwrite' });
            // v1.7.0+: size the file so the list can flag bloated context files.
            let tokens: number | undefined;
            if (permission === 'granted') {
              try {
                tokens = estimateTokens(await (await h.getFile()).text());
              } catch {
                tokens = undefined;
              }
            }
            return { name: h.name, permission, tokens };
          })
        );
        const allGranted =
          perHandle.length > 0 && perHandle.every((p) => p.permission === 'granted');
        return {
          ...r,
          perHandle,
          // Aggregate badge: only "granted" when every handle is good. Any
          // lapsed handle drops the route's overall status — the per-handle
          // badges below tell the user exactly which file needs a re-grant.
          permission: allGranted ? 'granted' : 'prompt',
        };
      })
    );
    setRoutes(enriched);
  }

  async function refreshBuffer() {
    setBuffer(await readBuffer());
  }

  async function handleAddRoute(source: 'existing' | 'new' = 'existing') {
    const handle =
      source === 'new'
        ? await createContextFile(newFilePreset)
        : await pickExistingContextFile();
    if (!handle) return;

    const perm = await handle.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') {
      alert(t('errWritePermNotGranted'));
      return;
    }

    const label = (prompt(t('promptRouteLabel'), handle.name) ?? '').trim() || handle.name;
    const isFirst = routes.length === 0;
    const patternInput = prompt(
      isFirst ? t('promptRoutePatternFirst') : t('promptRoutePattern'),
      ''
    );
    if (patternInput === null) return; // user cancelled
    const pattern = patternInput.trim();
    const isDefault = pattern === '';

    // Demote any existing default if this route claims that role.
    if (isDefault) {
      for (const r of routes.filter((x) => x.isDefault)) {
        await saveRoute({ ...r, isDefault: false });
      }
    }

    const route: ClaudeMdRoute = {
      id: crypto.randomUUID(),
      label,
      pattern,
      isDefault,
      createdAt: new Date().toISOString(),
      handles: [handle],
    };
    await saveRoute(route);
    await refreshRoutes();
    await switchModeAfterLinking('context-file');
  }

  /** v0.9.0+: append another target file to an existing route. */
  async function handleAddHandleToRoute(
    routeId: string,
    source: 'existing' | 'new' = 'existing'
  ) {
    const r = routes.find((x) => x.id === routeId);
    if (!r) return;

    const handle =
      source === 'new'
        ? await createContextFile(newFilePreset)
        : await pickExistingContextFile();
    if (!handle) return;
    const perm = await handle.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') {
      alert(t('errWritePermNotGranted'));
      return;
    }
    // Reject the same file twice — comparing by name is loose but
    // FileSystemFileHandle has isSameEntry; not all Chromes implement it
    // synchronously, so fall back to name comparison if needed.
    for (const existing of r.handles) {
      try {
        if (await existing.isSameEntry?.(handle)) {
          alert(`"${handle.name}" ${t('errFileAlreadyLinked')}`);
          return;
        }
      } catch {
        if (existing.name === handle.name) {
          alert(`"${handle.name}" ${t('errFileAlreadyLinked')}`);
          return;
        }
      }
    }

    await saveRoute({ ...r, handles: [...r.handles, handle] });
    await refreshRoutes();
  }

  async function handleRemoveHandleFromRoute(routeId: string, idx: number) {
    const r = routes.find((x) => x.id === routeId);
    if (!r) return;
    const nextHandles = r.handles.filter((_, i) => i !== idx);
    if (nextHandles.length === 0) {
      if (!confirm(t('confirmRemoveLastFile'))) return;
      await deleteRoute(r.id);
    } else {
      await saveRoute({ ...r, handles: nextHandles });
    }
    await refreshRoutes();
  }

  async function handleRemoveRoute(id: string) {
    if (!confirm(t('confirmRemoveRoute'))) return;
    await deleteRoute(id);
    await refreshRoutes();
  }

  async function handleRegrant(id: string) {
    const r = routes.find((x) => x.id === id);
    if (!r) return;
    try {
      // Re-request for every handle on the route; Chrome only prompts once per
      // origin per user gesture, but stale handles still need the call to
      // refresh their internal state.
      for (const h of r.handles) {
        await h.requestPermission({ mode: 'readwrite' });
      }
      await refreshRoutes();
    } catch (err) {
      alert(`${t('errCouldNotRegrant')} ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function handleEditPattern(id: string) {
    const r = routes.find((x) => x.id === id);
    if (!r) return;
    const next = prompt(t('promptEditPattern'), r.pattern);
    if (next === null) return;
    const trimmed = next.trim();
    const becomingDefault = trimmed === '';

    if (becomingDefault && !r.isDefault) {
      // Clear the existing default before promoting this one.
      for (const other of routes.filter((x) => x.isDefault && x.id !== id)) {
        await saveRoute({ ...other, isDefault: false });
      }
    }

    await saveRoute({ ...r, pattern: trimmed, isDefault: becomingDefault });
    await refreshRoutes();
  }

  async function handleDismissOnboarding() {
    setOnboardingVisible(false);
    await saveOnboardingState({ dismissed: true });
  }

  async function handleSave() {
    await saveOptions(options);
    setSavedAt(new Date().toLocaleTimeString());
  }

  async function handleReset() {
    await resetOptions();
    setOptions(DEFAULT_OPTIONS);
    setSavedAt(new Date().toLocaleTimeString());
  }

  async function handleExportBuffer() {
    const md = await exportBufferAsMarkdown();
    if (!md) return;
    await navigator.clipboard.writeText(md);
    alert(t('bufferCopied'));
  }

  async function handleClearBuffer() {
    if (!confirm(t('confirmClearBuffer'))) return;
    await clearBuffer();
    await refreshBuffer();
  }

  async function handleRemoveEntry(id: string) {
    await removeFromBuffer(id);
    await refreshBuffer();
  }

  const onboardingSteps = deriveOnboardingSteps({
    // "granted handle" = the same per-handle permission the route list renders.
    routeHandleGrants: routes.map((r) =>
      r.perHandle.some((h) => h.permission === 'granted')
    ),
    mcpDirGranted: mcpDirPermission === 'granted' || skillDirPermission === 'granted',
    everCaptured,
    bufferCount: buffer.length,
  });

  return (
    <div className="mx-auto max-w-2xl px-6 py-10 font-sans">
      <h1 className="mb-2 text-2xl font-semibold">{t('extName')}</h1>
      <p className="mb-8 text-sm text-slate-600">{t('optionsSubtitle')}</p>

      {onboardingReady && onboardingVisible && (
        <OnboardingChecklist
          steps={onboardingSteps}
          onLinkContext={() => void handleAddRoute()}
          onQuickSetup={() => void handleQuickSetup().catch((err) => alert(String(err instanceof Error ? err.message : err)))}
          setupNotice={setupNotice}
          setup={{
            found: setupDir ? setupFound : null,
            picked: setupPicked,
            busy: setupBusy,
          }}
          onTogglePick={(path) =>
            setSetupPicked((cur) => {
              const next = new Set(cur);
              if (next.has(path)) next.delete(path);
              else next.add(path);
              return next;
            })
          }
          onLinkPicked={handleQuickSetupLink}
          onCreateFile={handleQuickSetupCreate}
          shortcuts={shortcuts}
          onDismiss={() => void handleDismissOnboarding()}
        />
      )}

      <section className="mb-10 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold">{t('outputSectionTitle')}</h2>

        <Field label={t('defaultActionLabel')}>
          <select
            value={options.defaultMode}
            onChange={(e) =>
              setOptions({ ...options, defaultMode: e.target.value as OutputMode })
            }
            className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="clipboard">{t('outputModeClipboard')}</option>
            <option value="append-buffer">{t('outputModeAppendBuffer')}</option>
            <option value="claude-md">{t('outputModeClaudeMd')}</option>
            <option value="skill">{t('outputModeSkill')}</option>
            <option value="mcp-store">{t('outputModeMcpStore')}</option>
            <option value="both">{t('outputModeBoth')}</option>
          </select>
        </Field>

        <Toggle
          label={t('optIncludeFrontmatter')}
          description={t('optIncludeFrontmatterDesc')}
          checked={options.includeFrontmatter}
          onChange={(v) => setOptions({ ...options, includeFrontmatter: v })}
        />
        <Toggle
          label={t('optIncludeSourceFooter')}
          description={t('optIncludeSourceFooterDesc')}
          checked={options.includeSourceFooter}
          onChange={(v) => setOptions({ ...options, includeSourceFooter: v })}
        />
        <Toggle
          label={t('optWrapCodeBlock')}
          description={t('optWrapCodeBlockDesc')}
          checked={options.wrapInCodeBlock}
          onChange={(v) => setOptions({ ...options, wrapInCodeBlock: v })}
        />
        <Toggle
          label={t('optPreviewBeforeWrite')}
          description={t('optPreviewBeforeWriteDesc')}
          checked={options.previewBeforeWrite}
          onChange={(v) => setOptions({ ...options, previewBeforeWrite: v })}
        />

        <Toggle
          label={t('optPreferMarkdownSource')}
          description={t('optPreferMarkdownSourceDesc')}
          checked={options.preferMarkdownSource}
          onChange={(v) => setOptions({ ...options, preferMarkdownSource: v })}
        />

        <Field label={t('contextBudgetLabel')}>
          <input
            type="number"
            min={0}
            step={500}
            value={options.contextFileTokenBudget}
            onChange={(e) =>
              setOptions({
                ...options,
                contextFileTokenBudget: Math.max(0, Number(e.target.value)),
              })
            }
            className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <p className="mt-1 text-xs text-slate-500">{t('contextBudgetDesc')}</p>
        </Field>

        <Field label={t('maxBodyLengthLabel')}>
          <input
            type="number"
            min={0}
            value={options.maxBodyLength}
            onChange={(e) =>
              setOptions({
                ...options,
                maxBodyLength: Math.max(0, Number(e.target.value)),
              })
            }
            className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </Field>

        <Field label={t('localeLabel')}>
          <select
            value={options.locale}
            onChange={(e) =>
              setOptions({
                ...options,
                locale: e.target.value as UserOptions['locale'],
              })
            }
            className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="en">English</option>
            <option value="ja">日本語</option>
          </select>
        </Field>

        <div className="mt-6 border-t border-slate-100 pt-5">
          <h3 className="mb-1 text-sm font-semibold text-slate-700">
            {t('claudeAiConversationsTitle')}
          </h3>
          <p className="mb-3 text-xs text-slate-500">
            {t('claudeAiConversationsHint')}
          </p>

          <Toggle
            label={t('artifactsOnly')}
            description={t('optArtifactsOnlyDesc')}
            checked={options.claudeAiArtifactsOnly}
            onChange={(v) => setOptions({ ...options, claudeAiArtifactsOnly: v })}
          />

          <Field label={t('keepLastNLabel')}>
            <input
              type="number"
              min={0}
              value={options.claudeAiMaxMessages}
              onChange={(e) =>
                setOptions({
                  ...options,
                  claudeAiMaxMessages: Math.max(0, Number(e.target.value)),
                })
              }
              className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </Field>
        </div>

        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            onClick={() => void handleSave()}
            className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
          >
            {t('save')}
          </button>
          <button
            type="button"
            onClick={() => void handleReset()}
            className="rounded border border-slate-300 px-4 py-2 text-sm hover:bg-slate-100"
          >
            {t('resetToDefaults')}
          </button>
          {savedAt && (
            <span className="text-xs text-slate-500">{t('savedAt')} {savedAt}</span>
          )}
        </div>
      </section>

      <section className="mb-10 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            {t('routesTitle')} ({routes.length})
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleAddRoute('existing')}
              className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
            >
              {t('addRoute')}
            </button>
            <button
              type="button"
              onClick={() => void handleAddRoute('new')}
              className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100"
            >
              {t('addRouteNewFile')}
            </button>
          </div>
        </div>
        <p className="mb-2 text-xs text-slate-500">{t('routesHelp')}</p>
        <label className="mb-4 flex items-center gap-2 text-xs text-slate-600">
          {t('newFilePresetLabel')}
          <select
            value={newFilePreset}
            onChange={(e) => setNewFilePreset(e.target.value as ContextFilePresetId)}
            className="rounded border border-slate-300 px-2 py-1 text-xs"
          >
            {CONTEXT_FILE_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.placementHint ?? ''}
                {p.suggestedName} ({p.agents})
              </option>
            ))}
          </select>
        </label>

        {routes.length === 0 ? (
          <p className="text-sm text-slate-500">{t('routesEmpty')}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {routes.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-900">{r.label}</span>
                      {r.isDefault && (
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                          {t('badgeDefault')}
                        </span>
                      )}
                      <span
                        className={
                          'rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ' +
                          (r.permission === 'granted'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-700')
                        }
                      >
                        {r.permission === 'granted' ? t('badgeWriteGranted') : t('badgeNeedsRegrant')}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      <div className="mb-1">
                        {t('patternLabel')}{' '}
                        <code className="rounded bg-slate-100 px-1">
                          {r.pattern || t('patternDefault')}
                        </code>
                      </div>
                      <ul className="space-y-1">
                        {r.perHandle.map((h, idx) => (
                          <li key={`${h.name}-${idx}`} className="flex items-center gap-2">
                            <code className="truncate rounded bg-slate-100 px-1">{h.name}</code>
                            {h.tokens !== undefined && (
                              <span className="text-[10px] text-slate-400">
                                {t('fileTokens', [formatTokens(h.tokens)])}
                              </span>
                            )}
                            {h.tokens !== undefined &&
                              assessBudget(h.tokens, options.contextFileTokenBudget) !== 'ok' && (
                                <span
                                  className={
                                    'rounded px-1 text-[10px] font-semibold uppercase ' +
                                    (assessBudget(h.tokens, options.contextFileTokenBudget) === 'over'
                                      ? 'bg-rose-100 text-rose-700'
                                      : 'bg-amber-100 text-amber-700')
                                  }
                                >
                                  {assessBudget(h.tokens, options.contextFileTokenBudget) === 'over'
                                    ? t('badgeOverBudget')
                                    : t('badgeNearBudget')}
                                </span>
                              )}
                            {h.permission !== 'granted' && (
                              <span className="rounded bg-amber-100 px-1 text-[10px] font-semibold uppercase text-amber-700">
                                {t('badgeNeedsRegrant')}
                              </span>
                            )}
                            {h.permission === 'granted' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setInventoryOpen((cur) =>
                                    cur?.routeId === r.id && cur.idx === idx ? null : { routeId: r.id, idx }
                                  )
                                }
                                className="text-[10px] text-slate-500 underline hover:text-slate-800"
                              >
                                {t('inventoryOpen')}
                              </button>
                            )}
                            {r.handles.length > 1 && (
                              <button
                                type="button"
                                onClick={() => void handleRemoveHandleFromRoute(r.id, idx)}
                                className="text-[10px] text-slate-400 hover:text-rose-600"
                                title={t('unlinkTitle')}
                              >
                                {t('unlink')}
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                      {inventoryOpen?.routeId === r.id && r.handles[inventoryOpen.idx] && (
                        <ContextInventory
                          handle={r.handles[inventoryOpen.idx]}
                          skill={
                            skillDirName
                              ? {
                                  name: sanitizeSkillName(options.skillName),
                                  mirrorAgents: options.skillMirrorAgents,
                                  acquire: acquireSkillDir,
                                }
                              : null
                          }
                          onChanged={() => void refreshRoutes()}
                          onClose={() => setInventoryOpen(null)}
                        />
                      )}
                      <div className="mt-1 flex flex-wrap gap-x-3">
                        <button
                          type="button"
                          onClick={() => void handleAddHandleToRoute(r.id, 'existing')}
                          className="text-[11px] text-slate-600 underline hover:text-slate-900"
                        >
                          {t('linkAnotherFile')}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAddHandleToRoute(r.id, 'new')}
                          className="text-[11px] text-slate-600 underline hover:text-slate-900"
                        >
                          {t('createAnotherFile')}
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-shrink-0 gap-2">
                    {r.permission !== 'granted' && (
                      <button
                        type="button"
                        onClick={() => void handleRegrant(r.id)}
                        className="rounded border border-amber-300 px-2 py-1 text-xs text-amber-700 hover:bg-amber-50"
                      >
                        {t('regrant')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleEditPattern(r.id)}
                      className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
                    >
                      {t('editPattern')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemoveRoute(r.id)}
                      className="rounded border border-rose-300 px-2 py-1 text-xs text-rose-700 hover:bg-rose-50"
                    >
                      {t('remove')}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mb-10 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{t('skillTitle')}</h2>
          {skillDirName ? (
            <button
              type="button"
              onClick={() => void handleUnlinkSkillDir()}
              className="rounded border border-rose-300 px-3 py-1.5 text-xs text-rose-700 hover:bg-rose-50"
            >
              {t('unlink')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleLinkSkillDir()}
              className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
            >
              {t('skillLinkProject')}
            </button>
          )}
        </div>
        <p className="mb-4 text-xs text-slate-500">{t('skillHelp')}</p>

        {skillDirName ? (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            <code className="rounded bg-slate-100 px-1.5 py-0.5">
              {skillDirName}/.claude/skills/{sanitizeSkillName(options.skillName)}/
            </code>
            <span
              className={
                'rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ' +
                (skillDirPermission === 'granted'
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-700')
              }
            >
              {skillDirPermission === 'granted' ? t('badgeWriteGranted') : t('badgeNeedsRegrant')}
            </span>
            {skillDirPermission !== 'granted' && (
              <button
                type="button"
                onClick={() => void handleRegrantSkillDir()}
                className="rounded border border-amber-300 px-2 py-1 text-xs text-amber-700 hover:bg-amber-50"
              >
                {t('regrant')}
              </button>
            )}
          </div>
        ) : (
          <p className="mb-4 text-sm text-slate-500">{t('skillEmpty')}</p>
        )}

        <Field label={t('skillNameLabel')}>
          <input
            type="text"
            value={options.skillName}
            onChange={(e) => setOptions({ ...options, skillName: e.target.value })}
            onBlur={() => setOptions({ ...options, skillName: sanitizeSkillName(options.skillName) })}
            className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <span className="mt-1 block text-xs text-slate-500">{t('skillNameDesc')}</span>
        </Field>
        <Toggle
          label={t('skillMirrorAgents')}
          description={t('skillMirrorAgentsDesc')}
          checked={options.skillMirrorAgents}
          onChange={(v) => setOptions({ ...options, skillMirrorAgents: v })}
        />
      </section>

      <section className="mb-10 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{t('mcpDirTitle')}</h2>
          {mcpDirName ? (
            <button
              type="button"
              onClick={() => void handleUnlinkMcpDir()}
              className="rounded border border-rose-300 px-3 py-1.5 text-xs text-rose-700 hover:bg-rose-50"
            >
              {t('unlinkDir')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleLinkMcpDir()}
              className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
            >
              {t('linkDirectory')}
            </button>
          )}
        </div>
        <p className="mb-4 text-xs text-slate-500">{t('mcpDirHelp')}</p>

        {mcpDirName ? (
          <div className="flex items-center gap-2">
            <code className="rounded bg-slate-100 px-2 py-1 text-xs">
              {mcpDirName}/
            </code>
            <span
              className={
                'rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ' +
                (mcpDirPermission === 'granted'
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-700')
              }
            >
              {mcpDirPermission === 'granted' ? t('badgeWriteGranted') : t('badgeNeedsRegrant')}
            </span>
            {mcpDirPermission !== 'granted' && (
              <button
                type="button"
                onClick={() => void handleRegrantMcpDir()}
                className="rounded border border-amber-300 px-2 py-1 text-xs text-amber-700 hover:bg-amber-50"
              >
                Re-grant
              </button>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-500">{t('mcpDirEmpty')}</p>
        )}

        <details className="mt-4 text-xs text-slate-500">
          <summary className="cursor-pointer font-medium text-slate-600">
            {t('mcpHowToSummary')}
          </summary>
          <ol className="ml-4 mt-2 list-decimal space-y-1">
            <li>{t('mcpStep1')}</li>
            <li>
              {t('mcpStep2')}
              <pre className="mt-1 overflow-x-auto rounded bg-slate-900 px-3 py-2 text-[11px] text-slate-100">
{`claude mcp add ccc-contexts \\
  -- npx -y claude-code-context-capturer-mcp \\
  ./.ccc-contexts`}
              </pre>
            </li>
            <li>{t('mcpStep3')}</li>
          </ol>
        </details>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            {t('captureBufferTitle')} ({buffer.length})
          </h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleExportBuffer()}
              disabled={buffer.length === 0}
              className="rounded border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-100 disabled:opacity-50"
            >
              {t('copyAllAsMarkdown')}
            </button>
            <button
              type="button"
              onClick={() => void handleClearBuffer()}
              disabled={buffer.length === 0}
              className="rounded border border-rose-300 px-3 py-1.5 text-xs text-rose-700 hover:bg-rose-50 disabled:opacity-50"
            >
              {t('clearAll')}
            </button>
          </div>
        </div>

        {buffer.length === 0 ? (
          <p className="text-sm text-slate-500">{t('bufferEmpty')}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {buffer.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center justify-between py-2 text-sm"
              >
                <div className="min-w-0 flex-1 pr-3">
                  <a
                    href={entry.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block truncate font-medium text-slate-900 hover:underline"
                  >
                    {entry.title}
                  </a>
                  <span className="text-xs text-slate-500">
                    {new Date(entry.capturedAt).toLocaleString()}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRemoveEntry(entry.id)}
                  className="text-xs text-slate-400 hover:text-rose-600"
                >
                  {t('removeEntry')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className="mt-10 border-t border-slate-100 pt-4 text-center text-xs text-slate-400">
        <p>
          {t('footerEnjoying')}{' '}
          <a
            href="https://oceanscreative.lemonsqueezy.com/checkout/buy/145f2e53-a428-4b5e-b5a8-3cb4f7a740b0?utm_source=cccc-ext&utm_medium=options"
            target="_blank"
            rel="noreferrer"
            className="text-slate-500 underline hover:text-slate-700"
          >
            Claude Code Power Pack ($29)
          </a>{' '}
          {t('footerPowerPackDesc')}
        </p>
        <p className="mt-1">
          <a
            href="https://github.com/OceansCreative/claude-code-context-capturer"
            target="_blank"
            rel="noreferrer"
            className="text-slate-500 underline hover:text-slate-700"
          >
            GitHub
          </a>{' '}
          · {t('footerLicenseLine')}
        </p>
      </footer>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="mb-4 block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
    </label>
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="mb-3 flex items-start gap-3 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
      />
      <span className="flex-1">
        <span className="block font-medium text-slate-700">{label}</span>
        <span className="block text-xs text-slate-500">{description}</span>
      </span>
    </label>
  );
}
