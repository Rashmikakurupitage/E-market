'use client';

import { useSyncExternalStore } from 'react';

// Is the phone on slow or expensive mobile data? True when the person turned on "Data saver" in Chrome,
// or the connection is 2G/3G. Then the site skips autoplaying videos and other big downloads.
// Browsers without navigator.connection (Safari, Firefox) count as "not slow".
export function isSlowConnection() {
  if (typeof navigator === 'undefined') return false;
  const connection = navigator.connection;
  if (!connection) return false;
  return Boolean(connection.saveData) || ['slow-2g', '2g', '3g'].includes(connection.effectiveType);
}

function subscribe(onChange) {
  const connection = typeof navigator !== 'undefined' ? navigator.connection : null;
  connection?.addEventListener?.('change', onChange);
  return () => connection?.removeEventListener?.('change', onChange);
}

export function useSlowConnection() {
  return useSyncExternalStore(subscribe, isSlowConnection, () => false);
}
