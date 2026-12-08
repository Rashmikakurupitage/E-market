'use client';

// A copy of the store's product list kept on the phone, so the Store still opens
// (with the last products seen) when there is no signal. Only public product data is kept.
const KEY = 'lw-offline-catalog';
const MAX_BYTES = 1500000; // stay well inside the browser's storage limit

export function saveCatalog(products) {
  if (!Array.isArray(products) || products.length === 0) return;
  try {
    let list = products;
    let text = JSON.stringify({ savedAt: Date.now(), products: list });
    // Too big: keep the newest products only
    while (text.length > MAX_BYTES && list.length > 20) {
      list = list.slice(0, Math.floor(list.length * 0.7));
      text = JSON.stringify({ savedAt: Date.now(), products: list });
    }
    if (text.length <= MAX_BYTES) localStorage.setItem(KEY, text);
  } catch {
    // Storage full or blocked: the site works as before, just not offline
  }
}

export function loadCatalog() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved && Array.isArray(saved.products) && saved.products.length) return saved;
  } catch {
    // ignore a broken copy
  }
  return null;
}

export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
