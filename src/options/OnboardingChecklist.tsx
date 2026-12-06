import type { OnboardingStepId, OnboardingStepState } from './onboarding';
import { t } from '@/shared/i18n';
import { CREATABLE_CONTEXT_FILES, type CreatableContextFile } from '@/shared/project-setup';

const README_URL =
  'https://github.com/OceansCreative/claude-code-context-capturer#readme';

interface OnboardingChecklistProps {
  /** Derived step states (see deriveOnboardingSteps). */
  steps: OnboardingStepState[];
  /** Triggers the existing "add route / link file" flow (handleAddRoute). */
  onLinkContext: () => void;
  /** v1.10.0+: pick the project folder and link what's in it. */
  onQuickSetup: () => void;
  /** Result of the last quick setup, or null. */
  setupNotice: string | null;
  /**
   * The picked folder's context files (null before a folder is picked or
   * after linking). An empty list offers to create one.
   */
  setup: { found: { path: string }[] | null; picked: Set<string>; busy: boolean };
  onTogglePick: (path: string) => void;
  onLinkPicked: () => void;
  onCreateFile: (name: CreatableContextFile) => void;
  /** Current keyboard shortcuts ('' when the user removed one). */
  shortcuts: { page: string; selection: string };
  /** Marks onboarding dismissed and hides the checklist for good. */
  onDismiss: () => void;
}

/**
 * First-run onboarding checklist shown at the top of the options page. Styled to
 * match the page's existing cards/badges (Tailwind slate/emerald palette). The
 * three steps auto-check from real state; the "Got it" control dismisses it
 * permanently.
 */
export default function OnboardingChecklist({
  steps,
  onLinkContext,
  onQuickSetup,
  setupNotice,
  setup,
  onTogglePick,
  onLinkPicked,
  onCreateFile,
  shortcuts,
  onDismiss,
}: OnboardingChecklistProps) {
  const awaitingCreate = setup.found !== null && setup.found.length === 0;
  const choosing = setup.found !== null && setup.found.length > 0;
  const done = (id: OnboardingStepId) => steps.find((s) => s.id === id)?.done ?? false;
  const completedCount = steps.filter((s) => s.done).length;

  return (
    <section className="mb-10 rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="text-lg font-semibold">{t('onboardingTitle')}</h2>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-100"
        >
          {completedCount === steps.length ? t('onboardingGotIt') : t('onboardingDismiss')}
        </button>
      </div>
      <p className="mb-4 text-xs text-slate-500">
        {t('onboardingIntro')} ({completedCount}/{steps.length})
      </p>

      <ol className="space-y-3">
        <Step
          index={1}
          done={done('link')}
          title={t('onboardingStep1Title')}
          description={t('onboardingStep1Desc')}
        >
          {!done('link') && setup.found === null && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onQuickSetup}
                className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
              >
                {t('quickSetupButton')}
              </button>
              <button
                type="button"
                onClick={onLinkContext}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-100"
              >
                {t('onboardingLinkFile')}
              </button>
            </div>
          )}
          {choosing && (
            <div className="mt-2">
              <ul className="space-y-1">
                {setup.found!.map((f) => (
                  <li key={f.path}>
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={setup.picked.has(f.path)}
                        onChange={() => onTogglePick(f.path)}
                      />
                      <code>{f.path}</code>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[11px] text-slate-500">{t('quickSetupPickHint')}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={setup.busy || setup.picked.size === 0}
                  onClick={onLinkPicked}
                  className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                >
                  {t('quickSetupLinkPicked')}
                </button>
                <button
                  type="button"
                  disabled={setup.busy}
                  onClick={onQuickSetup}
                  className="rounded border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-100 disabled:opacity-50"
                >
                  {t('quickSetupPickAgain')}
                </button>
              </div>
            </div>
          )}
          {awaitingCreate && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {CREATABLE_CONTEXT_FILES.map((name) => (
                <button
                  key={name}
                  type="button"
                  disabled={setup.busy}
                  onClick={() => onCreateFile(name)}
                  className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                >
                  {t('quickSetupCreate', [name])}
                </button>
              ))}
              <button
                type="button"
                onClick={onQuickSetup}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-100"
              >
                {t('quickSetupPickAgain')}
              </button>
            </div>
          )}
          {setupNotice && (
            <p className="mt-2 rounded bg-slate-50 px-2 py-1 text-xs text-slate-700">{setupNotice}</p>
          )}
        </Step>

        <Step
          index={2}
          done={done('capture')}
          title={t('onboardingStep2Title')}
          description={
            <>
              {shortcuts.page
                ? t('onboardingStep2Desc', [shortcuts.page])
                : t('onboardingStep2DescNoKey')}{' '}
              {!shortcuts.page && (
                <a
                  href="chrome://extensions/shortcuts"
                  onClick={(e) => {
                    e.preventDefault();
                    void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
                  }}
                  className="text-slate-500 underline hover:text-slate-700"
                >
                  {t('onboardingSetShortcut')}
                </a>
              )}
            </>
          }
        />

        <Step
          index={3}
          done={done('ready')}
          title={t('onboardingStep3Title')}
          description={
            <>
              {shortcuts.page && shortcuts.selection
                ? t('onboardingStep3Desc', [shortcuts.page, shortcuts.selection])
                : t('onboardingStep3DescNoKey')}{' '}
              <a
                href={README_URL}
                target="_blank"
                rel="noreferrer"
                className="text-slate-500 underline hover:text-slate-700"
              >
                {t('readDocs')}
              </a>
            </>
          }
        />
      </ol>
    </section>
  );
}

function Step({
  index,
  done,
  title,
  description,
  children,
}: {
  index: number;
  done: boolean;
  title: string;
  description: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-3">
      <span
        className={
          'mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ' +
          (done
            ? 'bg-emerald-100 text-emerald-700'
            : 'border border-slate-300 bg-white text-slate-500')
        }
        aria-hidden="true"
      >
        {index}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span
            className={
              'text-sm font-medium ' +
              (done ? 'text-slate-400 line-through' : 'text-slate-800')
            }
          >
            {title}
          </span>
          {done && (
            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-700">
              {t('badgeDone')}
            </span>
          )}
        </div>
        <div className="mt-0.5 text-xs text-slate-500">{description}</div>
        {children}
      </div>
    </li>
  );
}
