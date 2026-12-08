'use client';

// Saved products (wishlist) and "tell me when it's back" alerts for the logged-in customer.
// One shared copy for the whole page, so every heart and bell button stays in step.
import { useEffect, useSyncExternalStore } from 'react';
import API from './api';

const EMPTY = { userId: null, wishlist: new Set(), alerts: new Map(), loaded: false };
let state = EMPTY;
let loadingFor = null;
const listeners = new Set();

const emit = (next) => {
  state = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

async function load(userId) {
  if (loadingFor === userId || (state.userId === userId && state.loaded)) return;
  loadingFor = userId;
  try {
    const [wishlist, alerts] = await Promise.all([API.get('/customer/wishlist'), API.get('/customer/stock-alerts')]);
    if (loadingFor !== userId) return;
    emit({
      userId,
      loaded: true,
      wishlist: new Set(wishlist.data?.productIds || []),
      alerts: new Map((alerts.data?.alerts || []).map((alert) => [alert.productId, alert])),
    });
  } catch {
    // Buttons still work; they will try again on the next page
  } finally {
    if (loadingFor === userId) loadingFor = null;
  }
}

export function useSaved(session) {
  const userId = session?.user?.role === 'CUSTOMER' ? session.user.id : null;
  useEffect(() => {
    if (userId) load(userId);
    else if (state.userId) emit(EMPTY);
  }, [userId]);
  const current = useSyncExternalStore(subscribe, () => state, () => EMPTY);
  return current.userId === userId ? current : EMPTY;
}

export async function toggleWishlist(productId) {
  const saved = state.wishlist.has(productId);
  const wishlist = new Set(state.wishlist);
  if (saved) wishlist.delete(productId);
  else wishlist.add(productId);
  emit({ ...state, wishlist });
  try {
    if (saved) await API.delete(`/customer/wishlist/${encodeURIComponent(productId)}`);
    else await API.put(`/customer/wishlist/${encodeURIComponent(productId)}`);
  } catch (error) {
    const undo = new Set(state.wishlist);
    if (saved) undo.add(productId);
    else undo.delete(productId);
    emit({ ...state, wishlist: undo });
    throw error;
  }
}

export async function toggleStockAlert(productId) {
  const waiting = state.alerts.has(productId) && !state.alerts.get(productId).notifiedAt;
  const before = state.alerts;
  const alerts = new Map(state.alerts);
  if (waiting) alerts.delete(productId);
  else alerts.set(productId, { productId, notifiedAt: null });
  emit({ ...state, alerts });
  try {
    if (waiting) await API.delete(`/customer/stock-alerts/${encodeURIComponent(productId)}`);
    else await API.put(`/customer/stock-alerts/${encodeURIComponent(productId)}`);
  } catch (error) {
    emit({ ...state, alerts: before });
    throw error;
  }
}

// Closes a "back in stock" notice
export async function dismissStockAlert(productId) {
  const alerts = new Map(state.alerts);
  alerts.delete(productId);
  emit({ ...state, alerts });
  try {
    await API.delete(`/customer/stock-alerts/${encodeURIComponent(productId)}`);
  } catch {
    // It comes back next time; nothing is lost
  }
}

// After the wishlist page removes something, keep the hearts in step
export function forgetWishlistItem(productId) {
  if (!state.wishlist.has(productId)) return;
  const wishlist = new Set(state.wishlist);
  wishlist.delete(productId);
  emit({ ...state, wishlist });
}
