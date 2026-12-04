import { useEffect, useState } from 'react';
import { loadStagedCapture } from '@/shared/preview-stage';
import { listRoutes } from '@/shared/handle-store';
import { resolveTargetRoute } from '@/shared/route-matcher';
import type { RuntimeMessage, StagedCapture } from '@/shared/types';
import { t } from '@/shared/i18n';
import { assessBudget, estimateTokens, formatTokens } from '@/shared/context-budget';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; staged: StagedCapture; edited: string }
  | { kind: 'missing' }
  | { kind: 'submitting' }
  | { kind: 'done'; ok: boolean; message?: string; warning?: string };

/** v1.7.0+: current size of each file the capture is about to be appended to. */
interface TargetFileSize {
  name: string;
  tokens: number;
}

function getStageIdFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('id');
}

function describeDestination(staged: StagedCapture, routeLabel: string | null): string {
  const mode = staged.options.defaultMode;
  switch (mode) {
    case 'clipboard':
      return t('destClipboard');
    case 'append-buffer':
      return t('destBuffer');
    case 'claude-md':
      // Show the actual target route (whether URL-matched or an explicit
      // per-capture override) so the confirmation screen can't misreport it.
      return routeLabel ? `${t('destClaudeMd')} → ${routeLabel}` : t('destClaudeMd');
    case 'mcp-store':
      return t('destMcpStore');
    case 'both':
      return t('destBoth');
    default:
      return mode;
  }
}

export default function App() {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [skipFuture, setSkipFuture] = useState(false);
  const [routeLabel, setRouteLabel] = useState<string | null>(null);
  const [targetSizes, setTargetSizes] = useState<TargetFileSize[]>([]);

  useEffect(() => {
    const id = getStageIdFromUrl();
    if (!id) {
      setState({ kind: 'missing' });
      return;
    }
    void loadStagedCapture(id).then((staged) => {
      if (!staged) {
        setState({ kind: 'missing' });
        return;
      }
      setState({ kind: 'ready', staged, edited: staged.finalMarkdown });
      // For CLAUDE.md mode, resolve the real target route (honoring any
      // per-capture override) so the destination label is accurate.
      if (staged.options.defaultMode === 'claude-md') {
        void listRoutes()
          .then((routes) => {
            const target = resolveTargetRoute(staged.routeId, staged.payload.url, routes);
            setRouteLabel(target?.label ?? null);
            if (target) void loadTargetSizes(target.handles).then(setTargetSizes);
          })
          .catch(() => setRouteLabel(null));
      }
    });
  }, []);

  async function handleConfirm() {
    if (state.kind !== 'ready') return;
    setState({ kind: 'submitting' });
    const message: RuntimeMessage = {
      type: 'PREVIEW_CONFIRM',
      stageId: state.staged.id,
      editedMarkdown: state.edited,
      skipFutureWrites: skipFuture,
    };
    try {
      const reply = (await chrome.runtime.sendMessage(message)) as
        | { ok: true; warning?: string }
        | { ok: false; error: string };
      if (reply.ok) {
        setState({ kind: 'done', ok: true, warning: reply.warning });
        // Leave a budget warning on screen long enough to be read.
        setTimeout(() => window.close(), reply.warning ? 6000 : 800);
      } else {
        setState({ kind: 'done', ok: false, message: reply.error });
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setState({ kind: 'done', ok: false, message: errMsg });
    }
  }

  async function handleCancel() {
    if (state.kind === 'ready') {
      const message: RuntimeMessage = {
        type: 'PREVIEW_CANCEL',
        stageId: state.staged.id,
      };
      void chrome.runtime.sendMessage(message);
    }
    window.close();
  }

  if (state.kind === 'loading') {
    return (
      <div className="flex h-screen items-center justify-center text-sm text-slate-500">
        {t('previewLoading')}
      </div>
    );
  }

  if (state.kind === 'missing') {
    return (
      <div className="mx-auto max-w-xl px-6 py-10 font-sans">
        <h1 className="mb-2 text-xl font-semibold text-rose-700">
          {t('previewExpiredTitle')}
        </h1>
        <p className="text-sm text-slate-600">
          {t('previewExpiredBody')}
        </p>
        <button
          type="button"
          onClick={() => window.close()}
          className="mt-6 rounded border border-slate-300 px-4 py-2 text-sm hover:bg-slate-100"
        >
          {t('close')}
        </button>
      </div>
    );
  }

  if (state.kind === 'submitting') {
    return (
      <div className="flex h-screen items-center justify-center text-sm text-slate-500">
        {t('previewWriting')}
      </div>
    );
  }

  if (state.kind === 'done') {
    return (
      <div className="mx-auto max-w-xl px-6 py-10 font-sans">
        {state.ok ? (
          <>
            <h1 className="mb-2 text-xl font-semibold text-emerald-700">
              {t('captured')}
            </h1>
            {state.warning && (
              <p className="mb-3 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {state.warning}
              </p>
            )}
            <p className="text-sm text-slate-600">{t('previewClosing')}</p>
          </>
        ) : (
          <>
            <h1 className="mb-2 text-xl font-semibold text-rose-700">
              {t('previewWriteFailed')}
            </h1>
            <p className="rounded bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {state.message ?? t('unknownError')}
            </p>
            <button
              type="button"
              onClick={() => window.close()}
              className="mt-6 rounded border border-slate-300 px-4 py-2 text-sm hover:bg-slate-100"
            >
              {t('close')}
            </button>
          </>
        )}
      </div>
    );
  }

  const { staged, edited } = state;
  const charCount = edited.length;
  const byteCount = new Blob([edited]).size;
  const originalChars = staged.finalMarkdown.length;
  const delta = charCount - originalChars;
  const budget = staged.options.contextFileTokenBudget;
  const addTokens = estimateTokens(edited);
  const projected = targetSizes.map((f) => ({
    ...f,
    after: f.tokens + addTokens,
    level: assessBudget(f.tokens + addTokens, budget),
  }));
  const anyOver = projected.some((f) => f.level === 'over');

  return (
    <div className="flex h-screen flex-col font-sans">
      <header className="border-b border-slate-200 bg-slate-50 px-6 py-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-semibold text-slate-900">
              {staged.payload.title}
            </h1>
            <p className="mt-0.5 truncate text-xs text-slate-500">
              <span className="font-mono">{staged.payload.url}</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {t('previewParser')}{' '}
              <span className="font-mono">{staged.payload.parser}</span>
              {' · '}
              {t('previewDestination')}{' '}
              <span className="font-medium text-slate-700">
                {describeDestination(staged, routeLabel)}
              </span>
            </p>
            {projected.length > 0 && (
              <p className="mt-1 text-xs text-slate-500">
                {projected.map((f, i) => (
                  <span
                    key={`${f.name}-${i}`}
                    className={
                      'mr-3 ' +
                      (f.level === 'over'
                        ? 'font-medium text-rose-700'
                        : f.level === 'near'
                          ? 'text-amber-700'
                          : '')
                    }
                  >
                    {t('previewTargetSize', [
                      f.name,
                      formatTokens(f.tokens),
                      formatTokens(f.after),
                    ])}
                  </span>
                ))}
              </p>
            )}
            {anyOver && (
              <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
                {t('previewOverBudget', [formatTokens(budget)])}
              </p>
            )}
          </div>
          <div className="flex-shrink-0 text-right text-xs text-slate-500">
            <div>
              {charCount.toLocaleString()} {t('chars')} · {byteCount.toLocaleString()}{' '}
              {t('bytes')}
            </div>
            {delta !== 0 && (
              <div className={delta < 0 ? 'text-emerald-600' : 'text-amber-600'}>
                {delta > 0 ? '+' : ''}
                {delta.toLocaleString()} {t('previewVsOriginal')}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col p-6">
        <label className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">
          {t('previewEditableLabel')}
        </label>
        <textarea
          value={edited}
          onChange={(e) =>
            setState({ kind: 'ready', staged, edited: e.target.value })
          }
          className="min-h-0 flex-1 resize-none rounded border border-slate-300 p-3 font-mono text-xs leading-relaxed focus:border-slate-500 focus:outline-none"
          spellCheck={false}
        />
      </main>

      <footer className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-4">
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input
            type="checkbox"
            checked={skipFuture}
            onChange={(e) => setSkipFuture(e.target.checked)}
            className="h-3.5 w-3.5"
          />
          {t('previewSkipFuture')}
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleCancel()}
            className="rounded border border-slate-300 px-4 py-2 text-sm hover:bg-slate-100"
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
          >
            {t('previewConfirmWrite')}
          </button>
        </div>
      </footer>
    </div>
  );
}

/** Read the current size of each target file we still have permission for. */
async function loadTargetSizes(handles: FileSystemFileHandle[]): Promise<TargetFileSize[]> {
  const out: TargetFileSize[] = [];
  for (const h of handles) {
    try {
      if ((await h.queryPermission({ mode: 'readwrite' })) !== 'granted') continue;
      const text = await (await h.getFile()).text();
      out.push({ name: h.name, tokens: estimateTokens(text) });
    } catch {
      // Unreadable file — just omit it from the size line.
    }
  }
  return out;
}
