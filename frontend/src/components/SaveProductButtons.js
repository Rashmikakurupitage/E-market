'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Bell, BellOff, BellRing, Heart, LoaderCircle, X } from 'lucide-react';
import { fill, useLanguage } from '../lib/i18n';
import { useSession } from '../lib/auth';
import { dismissStockAlert, toggleStockAlert, toggleWishlist, useSaved } from '../lib/saved';

const loginLink = (productId) => `/login?as=customer&next=${encodeURIComponent(`/store?product=${productId}`)}`;

const SPARKS = [0, 45, 90, 135, 180, 225, 270, 315];

// Round heart on a product: tap to save it to "Saved products". Only customers (and visitors) see it.
export function HeartButton({ product, className = '' }) {
  const { t } = useLanguage();
  const copy = t.customerFeatures;
  const session = useSession();
  const saved = useSaved(session);
  const [busy, setBusy] = useState(false);
  const [burst, setBurst] = useState(0); // goes up each time the product is saved, to replay the sparkle burst
  const role = session?.user?.role;
  if (!product?.id || !product.sellerId || (role && role !== 'CUSTOMER')) return null;

  const isSaved = saved.wishlist.has(product.id);
  const label = isSaved ? copy.unsaveAria : copy.saveAria;
  const positioned = /\b(absolute|fixed|sticky)\b/.test(className) ? '' : 'relative';
  const base = `${positioned} flex h-11 w-11 items-center justify-center rounded-full bg-white/90 shadow-md ring-1 ring-ink/10 backdrop-blur-sm transition-transform active:scale-90 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-magenta dark:bg-ink/80 ${className}`;

  if (!role) {
    return (
      <Link href={loginLink(product.id)} aria-label={label} title={copy.loginToSave} className={base}>
        <Heart className="h-5 w-5 text-magenta" />
      </Link>
    );
  }

  const onClick = async (event) => {
    event.stopPropagation();
    if (busy) return;
    setBusy(true);
    // Saving: a little burst of saffron sparkles around the heart (app/glass-motion.css)
    if (!isSaved) setBurst((count) => count + 1);
    try {
      await toggleWishlist(product.id);
    } catch {
      // The heart goes back to how it was
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" onClick={onClick} aria-pressed={isSaved} aria-label={label} title={label} className={base}>
      <Heart key={burst} className={`h-5 w-5 transition-colors ${isSaved ? 'fill-magenta text-magenta' : 'text-magenta'} ${burst ? 'heart-pop' : ''}`} />
      {burst > 0 && (
        <span key={burst} className="heart-burst" aria-hidden="true">
          {SPARKS.map((angle, index) => (
            <i key={angle} style={{ '--a': `${angle}deg`, '--delay': `${(index % 2) * 40}ms` }} />
          ))}
        </span>
      )}
    </button>
  );
}

// For a product that has run out: "Tell me when it is back"
export function StockAlertButton({ product, compact = false, className = '' }) {
  const { t } = useLanguage();
  const copy = t.customerFeatures;
  const session = useSession();
  const saved = useSaved(session);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const role = session?.user?.role;
  if (!product?.id || !product.sellerId || product.stock !== 0 || (role && role !== 'CUSTOMER')) return null;

  const alert = saved.alerts.get(product.id);
  const waiting = Boolean(alert && !alert.notifiedAt);
  const size = compact ? 'min-h-11 px-3 text-xs' : 'min-h-12 px-5 text-sm';

  if (!role) {
    return (
      <Link
        href={loginLink(product.id)}
        title={copy.loginToSave}
        className={`flex w-full items-center justify-center gap-2 rounded-full bg-amber-50 font-semibold text-amber-900 ring-1 ring-amber-300 transition hover:bg-amber-100 ${size} ${className}`}
      >
        <Bell className="h-4 w-4 shrink-0" />
        {copy.notifyMe}
      </Link>
    );
  }

  const onClick = async (event) => {
    event.stopPropagation();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await toggleStockAlert(product.id);
    } catch {
      setError(copy.notifyError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={className}>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={waiting}
        className={`flex w-full items-center justify-center gap-2 rounded-full font-semibold transition ${size} ${
          waiting
            ? 'bg-leaf/10 text-leaf ring-1 ring-leaf/30 hover:bg-leaf/15'
            : 'bg-amber-50 text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100'
        }`}
      >
        {busy ? <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" /> : waiting ? <BellRing className="h-4 w-4 shrink-0" /> : <Bell className="h-4 w-4 shrink-0" />}
        <span className="min-w-0">{waiting ? copy.notifyOn : copy.notifyMe}</span>
      </button>
      {!compact && waiting && (
        <p className="mt-2 flex flex-wrap items-center justify-center gap-x-2 text-center text-xs text-ink/60">
          {copy.notifyHint}
          <button type="button" onClick={onClick} className="inline-flex items-center gap-1 font-semibold text-ink/70 underline underline-offset-2 hover:text-magenta">
            <BellOff className="h-3 w-3" />
            {copy.notifyOff}
          </button>
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-center text-xs font-semibold text-red-700">{error}</p>}
    </div>
  );
}

// Account page: "Good news, X is back in stock" for each alert that has gone off
export function BackInStockNotices() {
  const { t } = useLanguage();
  const copy = t.customerFeatures;
  const session = useSession();
  const saved = useSaved(session);
  const ready = [...saved.alerts.values()].filter((alert) => alert.notifiedAt && alert.inStock !== false);
  if (!ready.length) return null;

  return (
    <section aria-label={copy.backInStockTitle} className="space-y-2">
      {ready.map((alert) => (
        <div key={alert.productId} role="status" className="flex flex-wrap items-center gap-3 rounded-2xl bg-leaf/10 px-4 py-3 ring-1 ring-leaf/25">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-leaf text-white">
            <BellRing className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wider text-leaf">{copy.backInStockTitle}</p>
            <p className="text-sm font-semibold text-ink">{fill(copy.backInStockText, { title: alert.title || '' })}</p>
          </div>
          <Link
            href={`/store?product=${encodeURIComponent(alert.productId)}`}
            onClick={() => dismissStockAlert(alert.productId)}
            className="inline-flex min-h-11 items-center rounded-full bg-leaf px-5 text-sm font-bold text-white hover:bg-leaf/90"
          >
            {copy.backInStockView}
          </Link>
          <button
            type="button"
            onClick={() => dismissStockAlert(alert.productId)}
            aria-label={copy.backInStockClose}
            title={copy.backInStockClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink/55 ring-1 ring-ink/10 hover:bg-white/60"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </section>
  );
}
