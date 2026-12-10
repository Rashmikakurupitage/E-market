'use client';

import { useEffect, useState } from 'react';
import { CircleCheck, Download, EllipsisVertical, RefreshCw, Share, SquarePlus, X } from 'lucide-react';
import { useLanguage } from '../lib/i18n';
import { closeInstallGuide, installApp, openInstallGuide, useInstall } from '../lib/install';
import ListenButton from './ListenButton';
import Portal from './Portal';

const DISMISS_KEY = 'lw-install-dismissed'; // time the banner was last closed
const VISITS_KEY = 'lw-install-visits';
const SHOW_AGAIN_AFTER = 14 * 24 * 60 * 60 * 1000; // two weeks
const WAIT_BEFORE_SHOWING = 20 * 1000; // first visit: give the person time to look around first

function readNumber(key) {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

function writeNumber(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // storage blocked: nothing to remember
  }
}

/* ---------- The step-by-step guide (iPhone, or phones whose browser has no install window) ---------- */

export function InstallGuide() {
  const { t } = useLanguage();
  const i = t.install;
  const { guideOpen, platform } = useInstall();

  useEffect(() => {
    if (!guideOpen) return undefined;
    const onKey = (event) => event.key === 'Escape' && closeInstallGuide();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [guideOpen]);

  if (!guideOpen) return null;
  const ios = platform === 'ios';
  const steps = ios ? i.iosSteps : i.androidSteps;
  const icons = ios ? [Share, SquarePlus, CircleCheck] : [EllipsisVertical, Download, CircleCheck];
  const title = ios ? i.iosTitle : i.androidTitle;

  return (
    <Portal>
      <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/55 p-3 sm:items-center sm:p-4" onClick={closeInstallGuide}>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
          onClick={(event) => event.stopPropagation()}
          className="glass-strong install-guide w-full max-w-md rounded-[26px] bg-white p-5 shadow-2xl sm:p-6"
        >
          <div className="flex items-start gap-3">
            <img src="/icons/icon-192.png" alt="" width={56} height={56} className="h-14 w-14 shrink-0 rounded-2xl shadow-md ring-1 ring-ink/10" />
            <div className="min-w-0 flex-1">
              <h2 id="install-guide-title" className="text-lg font-extrabold leading-snug text-ink">{title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-ink/70">{i.body}</p>
            </div>
            <button type="button" onClick={closeInstallGuide} aria-label={i.close} className="-mr-1 -mt-1 flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-ink/60 hover:bg-ink/5 hover:text-ink">
              <X className="h-5 w-5" />
            </button>
          </div>

          <ol className="mt-5 space-y-3">
            {steps.map((step, index) => {
              const Icon = icons[index];
              return (
                <li key={step} className="flex items-start gap-3 rounded-2xl bg-cream/80 p-3.5 ring-1 ring-ink/5">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-magenta text-lg font-extrabold text-white">{index + 1}</span>
                  <p className="min-w-0 flex-1 pt-1 text-base leading-snug text-ink">{step}</p>
                  <Icon aria-hidden="true" className="mt-2 h-6 w-6 shrink-0 text-magenta" />
                </li>
              );
            })}
          </ol>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <ListenButton text={() => [title, ...steps].join('. ')} />
            <button type="button" onClick={closeInstallGuide} className="btn-rose min-h-12 rounded-full bg-ink px-6 text-base font-bold text-white">
              {i.close}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}

/* ---------- Banner above the bottom tabs on phones ---------- */

export function InstallBanner() {
  const { t } = useLanguage();
  const i = t.install;
  const { installed, canPrompt, platform } = useInstall();
  const [ready, setReady] = useState(false); // has the person looked around long enough?
  const [closed, setClosed] = useState(true);

  useEffect(() => {
    const lastClosed = readNumber(DISMISS_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setClosed(Boolean(lastClosed) && Date.now() - lastClosed < SHOW_AGAIN_AFTER);
    // Returning visitors see it straight away; on the very first visit it waits a little
    const visits = readNumber(VISITS_KEY) + 1;
    writeNumber(VISITS_KEY, visits);
    if (visits > 1) {
      setReady(true);
      return undefined;
    }
    const timer = window.setTimeout(() => setReady(true), WAIT_BEFORE_SHOWING);
    return () => window.clearTimeout(timer);
  }, []);

  // Chrome offers its own install window; iPhones only get the steps. Computers use the card on the Help page.
  const offer = canPrompt || platform === 'ios';
  if (installed || closed || !ready || !offer) return null;

  const close = () => {
    setClosed(true);
    writeNumber(DISMISS_KEY, Date.now());
  };
  const install = async () => {
    const outcome = await installApp();
    if (outcome !== 'guide') close();
  };

  return (
    <div role="region" aria-label={i.title} className="app-install glass-strong fixed inset-x-3 z-[55] rounded-[24px] bg-white p-4 text-ink shadow-2xl ring-1 ring-ink/10 lg:hidden">
      <div className="flex items-start gap-3">
        <img src="/icons/icon-192.png" alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-2xl shadow-sm ring-1 ring-ink/10" />
        <div className="min-w-0 flex-1">
          <p className="text-base font-extrabold leading-snug">{i.title}</p>
          <p className="mt-0.5 text-sm leading-snug text-ink/70">{i.body}</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={close} className="min-h-12 flex-1 rounded-full border border-ink/15 px-4 text-sm font-bold text-ink/75 hover:bg-ink/5">
          {i.later}
        </button>
        <button type="button" onClick={install} className="btn-rose inline-flex min-h-12 flex-[1.4] items-center justify-center gap-2 rounded-full bg-ink px-4 text-sm font-bold text-white">
          <Download className="h-5 w-5" />
          {canPrompt ? i.button : i.howTo}
        </button>
      </div>
    </div>
  );
}

/* ---------- Card on the Help page (always there, also after the banner was closed) ---------- */

export function InstallAppCard({ className = '' }) {
  const { t } = useLanguage();
  const i = t.install;
  const { installed, canPrompt } = useInstall();

  return (
    <section className={`glass-card flex flex-col gap-4 rounded-[28px] bg-white p-5 shadow-sm ring-1 ring-ink/5 sm:flex-row sm:items-center sm:p-6 ${className}`}>
      <img src="/icons/icon-192.png" alt="" width={64} height={64} className="h-16 w-16 shrink-0 rounded-2xl shadow-md ring-1 ring-ink/10" />
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-extrabold text-ink">{i.cardTitle}</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink/70">{installed ? i.installed : i.cardBody}</p>
      </div>
      {installed ? (
        <span className="inline-flex min-h-12 items-center gap-2 self-start rounded-full bg-leaf/15 px-5 text-sm font-bold text-leaf sm:self-center">
          <CircleCheck className="h-5 w-5" />
          {i.installed}
        </span>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={installApp} className="btn-rose inline-flex min-h-12 items-center gap-2 rounded-full bg-ink px-6 text-base font-bold text-white">
            <Download className="h-5 w-5" />
            {canPrompt ? i.button : i.howTo}
          </button>
          {canPrompt && (
            <button type="button" onClick={openInstallGuide} className="min-h-12 rounded-full border border-ink/15 px-5 text-sm font-bold text-ink/75 hover:bg-ink/5">
              {i.howTo}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/* ---------- "A new version is ready" after the site was updated ---------- */

export function UpdateToast() {
  const { t } = useLanguage();
  const i = t.install;
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    // Only an update counts: the very first install also changes the controller
    let hadController = Boolean(navigator.serviceWorker.controller);
    const onChange = () => {
      if (hadController) setShow(true);
      hadController = true;
    };
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
    return () => navigator.serviceWorker.removeEventListener('controllerchange', onChange);
  }, []);

  if (!show) return null;
  return (
    <div role="status" className="app-install glass-strong fixed inset-x-3 z-[56] mx-auto flex max-w-md items-center gap-3 rounded-[22px] bg-white p-3 pl-4 text-ink shadow-2xl ring-1 ring-ink/10 lg:bottom-6">
      <RefreshCw className="h-5 w-5 shrink-0 text-magenta" />
      <p className="min-w-0 flex-1 text-sm font-semibold leading-snug">{i.update}</p>
      <button type="button" onClick={() => window.location.reload()} className="btn-rose min-h-12 shrink-0 rounded-full bg-ink px-5 text-sm font-bold text-white">
        {i.updateButton}
      </button>
      <button type="button" onClick={() => setShow(false)} aria-label={i.close} className="flex h-12 w-10 shrink-0 items-center justify-center rounded-full text-ink/50 hover:text-ink">
        <X className="h-5 w-5" />
      </button>
    </div>
  );
}
