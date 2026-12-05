import { useEffect, useState } from 'react';
import {
  entryToReferenceFile,
  matchEntryIds,
  parseCapturedEntries,
  removeEntries,
  type CapturedEntry,
} from '@/shared/context-entries';
import { estimateTokens, formatTokens } from '@/shared/context-budget';
import { buildContextSlug } from '@/shared/slug';
import { writeSkillFileset } from '@/shared/skill-writer';
import { t } from '@/shared/i18n';
import type { CapturedContext } from '@/shared/types';

/**
 * v1.9.0+: lists the captures this extension appended to one context file and
 * lets the user remove them, or move them into the project's Agent Skill (where
 * they load only on demand). Hand-written parts of the file are never touched.
 */
export default function ContextInventory({
  handle,
  skill,
  onChanged,
  onClose,
}: {
  handle: FileSystemFileHandle;
  /** Present when skill mode has a linked project folder. */
  skill: {
    name: string;
    mirrorAgents: boolean;
    /** Resolves the project folder with write permission (may prompt), or null. */
    acquire: () => Promise<FileSystemDirectoryHandle | null>;
  } | null;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [entries, setEntries] = useState<CapturedEntry[] | null>(null);
  const [fileTokens, setFileTokens] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const text = await (await handle.getFile()).text();
    setEntries(parseCapturedEntries(text));
    setFileTokens(estimateTokens(text));
    setSelected(new Set());
  }

  useEffect(() => {
    void load().catch((err) => setNotice(String(err instanceof Error ? err.message : err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handle]);

  const picked = (entries ?? []).filter((e) => selected.has(e.id));
  const pickedTokens = picked.reduce((sum, e) => sum + e.tokens, 0);

  function toggle(id: string) {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** Remove the picked entries from the file, matched against its current text. */
  async function removePicked(): Promise<boolean> {
    const text = await (await handle.getFile()).text();
    const ids = matchEntryIds(text, picked);
    if (ids.length !== picked.length) {
      setNotice(t('inventoryFileChanged'));
      await load();
      return false;
    }
    const writable = await handle.createWritable({ keepExistingData: false });
    await writable.write(removeEntries(text, ids));
    await writable.close();
    return true;
  }

  async function handleRemove() {
    if (!picked.length || !confirm(t('inventoryConfirmRemove', [String(picked.length), handle.name]))) {
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      if (await removePicked()) {
        setNotice(t('inventoryRemoved', [String(picked.length), formatTokens(pickedTokens)]));
        await load();
        onChanged();
      }
    } catch (err) {
      setNotice(String(err instanceof Error ? err.message : err));
    } finally {
      setBusy(false);
    }
  }

  async function handleMove() {
    if (!skill || !picked.length) return;
    setBusy(true);
    setNotice(null);
    try {
      const dir = await skill.acquire();
      if (!dir) {
        setNotice(t('errWritePermNotGranted'));
        return;
      }
      const slug = (title: string, url: string, capturedAt: string) =>
        buildContextSlug({ title, url, capturedAt } as CapturedContext);
      const files = picked.map((e) => entryToReferenceFile(e, slug));
      // Write the skill first: if that fails, nothing is removed from the file.
      const result = await writeSkillFileset(dir, {
        skillName: skill.name,
        cleanupPrefix: null,
        files,
        mirrorAgents: skill.mirrorAgents,
        keepExisting: true,
      });
      if (!(await removePicked())) {
        // The skill copy exists but the file changed under us, so nothing was
        // removed: say so, rather than leaving a silent duplicate.
        setNotice(t('inventoryMovedNotRemoved', [result.skillPaths.join(', ')]));
      } else {
        setNotice(
          t('inventoryMoved', [String(picked.length), result.skillPaths.join(', '), formatTokens(pickedTokens)])
        );
        await load();
        onChanged();
      }
    } catch (err) {
      setNotice(String(err instanceof Error ? err.message : err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-medium text-slate-900">
          {t('inventoryTitle', [handle.name])}
          {entries && (
            <span className="ml-1 font-normal text-slate-500">
              {t('inventorySummary', [String(entries.length), formatTokens(fileTokens)])}
            </span>
          )}
        </span>
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">
          {t('inventoryClose')}
        </button>
      </div>

      {entries === null ? (
        <p className="text-slate-500">…</p>
      ) : entries.length === 0 ? (
        <p className="text-slate-500">{t('inventoryEmpty')}</p>
      ) : (
        <>
          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {entries.map((e) => (
              <li key={e.id}>
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    checked={selected.has(e.id)}
                    disabled={!e.boundaryKnown}
                    onChange={() => toggle(e.id)}
                    className="mt-0.5"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-slate-800" title={e.title}>
                      {e.title}
                    </span>
                    <span className="block text-[10px] text-slate-400">
                      {[e.stamp, hostOf(e.url), `~${formatTokens(e.tokens)}`].filter(Boolean).join(' · ')}
                    </span>
                    {!e.boundaryKnown && (
                      <span className="block text-[10px] text-amber-700">{t('inventoryNoFooter')}</span>
                    )}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || !picked.length || !skill}
              onClick={() => void handleMove()}
              title={skill ? undefined : t('inventoryMoveNeedsSkill')}
              className="rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {t('inventoryMove')}
            </button>
            <button
              type="button"
              disabled={busy || !picked.length}
              onClick={() => void handleRemove()}
              className="rounded border border-rose-300 px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-50 disabled:opacity-50"
            >
              {t('inventoryRemove')}
            </button>
            {picked.length > 0 && (
              <span className="text-[10px] text-slate-500">
                {t('inventorySelected', [String(picked.length), formatTokens(pickedTokens)])}
              </span>
            )}
          </div>
          {!skill && <p className="mt-1 text-[10px] text-slate-400">{t('inventoryMoveNeedsSkill')}</p>}
        </>
      )}
      {notice && <p className="mt-2 rounded bg-white px-2 py-1 text-[11px] text-slate-700">{notice}</p>}
    </div>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
