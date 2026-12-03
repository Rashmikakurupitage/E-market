'use client';

import { useSyncExternalStore } from 'react';

// Text size (A / A+ / A++) and high contrast for the whole website.
// Kept in the browser (localStorage) and applied as <html data-text-size="lg" data-contrast="high">.
// The inline script in app/layout.tsx applies them before the page paints, so the page never jumps.
// The CSS is in app/readability.css.
export const TEXT_SIZES = ['md', 'lg', 'xl'];
const KEYS = { size: 'lw-text-size', contrast: 'lw-contrast' };
const listeners = new Set();
const emit = () => listeners.forEach((listener) => listener());

export function getTextSize() {
  if (typeof document === 'undefined') return 'md';
  const value = document.documentElement.getAttribute('data-text-size');
  return TEXT_SIZES.includes(value) ? value : 'md';
}

export function getHighContrast() {
  if (typeof document === 'undefined') return false;
  return document.documentElement.getAttribute('data-contrast') === 'high';
}

export function setTextSize(size) {
  if (!TEXT_SIZES.includes(size)) return;
  const doc = document.documentElement;
  if (size === 'md') doc.removeAttribute('data-text-size');
  else doc.setAttribute('data-text-size', size);
  try {
    if (size === 'md') localStorage.removeItem(KEYS.size);
    else localStorage.setItem(KEYS.size, size);
  } catch {}
  emit();
}

export function setHighContrast(on) {
  const doc = document.documentElement;
  if (on) doc.setAttribute('data-contrast', 'high');
  else doc.removeAttribute('data-contrast');
  try {
    if (on) localStorage.setItem(KEYS.contrast, 'high');
    else localStorage.removeItem(KEYS.contrast);
  } catch {}
  emit();
}

const subscribe = (listener) => {
  listeners.add(listener);
  const onStorage = (e) => {
    if (e.key !== KEYS.size && e.key !== KEYS.contrast) return;
    // Another tab changed it: follow along
    try {
      const size = localStorage.getItem(KEYS.size);
      const doc = document.documentElement;
      if (TEXT_SIZES.includes(size) && size !== 'md') doc.setAttribute('data-text-size', size);
      else doc.removeAttribute('data-text-size');
      if (localStorage.getItem(KEYS.contrast) === 'high') doc.setAttribute('data-contrast', 'high');
      else doc.removeAttribute('data-contrast');
    } catch {}
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
};

export const useTextSize = () => useSyncExternalStore(subscribe, getTextSize, () => 'md');
export const useHighContrast = () => useSyncExternalStore(subscribe, getHighContrast, () => false);
