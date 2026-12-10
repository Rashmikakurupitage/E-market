'use client';

import { useSyncExternalStore } from 'react';

// "Install the app" (Add to Home screen), shared by the banner, the Help page card and the step-by-step guide.
//
// Chrome on Android fires `beforeinstallprompt` once, early, when the site can be installed. It is caught here
// as soon as this file loads (AppShell imports it on every page), so an Install button anywhere on the site can
// open the phone's own install window later. iPhones never fire it: there the guide shows the Share steps.

let promptEvent = null;
let installed = false;
let guideOpen = false;
const listeners = new Set();
const emit = () => listeners.forEach((listener) => listener());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault(); // we show our own, larger banner instead of the small browser bar
    promptEvent = event;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    promptEvent = null;
    emit();
  });
}

function detectPlatform() {
  const ua = navigator.userAgent || '';
  // iPadOS reports itself as a Mac; a touch screen gives it away
  if (/iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  return 'computer';
}

function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

// One snapshot object per change, so React only re-renders when something really changed
let snapshot = null;
function getSnapshot() {
  const next = {
    platform: detectPlatform(),
    installed: installed || isStandalone(),
    canPrompt: Boolean(promptEvent),
    guideOpen,
  };
  if (!snapshot || Object.keys(next).some((key) => next[key] !== snapshot[key])) snapshot = next;
  return snapshot;
}
const SERVER_SNAPSHOT = { platform: 'computer', installed: false, canPrompt: false, guideOpen: false };

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInstall() {
  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER_SNAPSHOT);
}

// Opens the phone's install window when it can; otherwise the step-by-step guide.
// Returns 'accepted', 'dismissed' or 'guide'.
export async function installApp() {
  if (!promptEvent) {
    openInstallGuide();
    return 'guide';
  }
  const event = promptEvent;
  promptEvent = null; // the browser lets each prompt be used only once
  emit();
  event.prompt();
  const choice = await event.userChoice.catch(() => ({ outcome: 'dismissed' }));
  if (choice.outcome === 'accepted') {
    installed = true;
    emit();
  }
  return choice.outcome;
}

export function openInstallGuide() {
  guideOpen = true;
  emit();
}

export function closeInstallGuide() {
  guideOpen = false;
  emit();
}
