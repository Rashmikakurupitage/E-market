'use client';

import { Check, House, Package, ShoppingBag, Truck, XCircle } from 'lucide-react';
import { useLanguage, fill } from '../lib/i18n';
import { formatDate } from '../lib/catalog';
import ListenButton from './ListenButton';

// "Where is my order?": four big steps (Placed, Packed, Sent, Delivered) with pictures, the date each one
// happened, and one plain sentence about what is happening now. Built for older customers on small phones:
// on phones the steps run top to bottom with large icons; on wider screens they run left to right.
// Sellers see the same steps in a smaller form (compact), without the sentence.

const STEPS = [
  { status: 'PENDING', icon: ShoppingBag, time: 'createdAt' },
  { status: 'CONFIRMED', icon: Package, time: 'confirmedAt' },
  { status: 'SHIPPED', icon: Truck, time: 'shippedAt' },
  { status: 'DELIVERED', icon: House, time: 'deliveredAt' },
];

function StepDate({ order, step, lang, k }) {
  const when = order[step.time];
  if (when) return <span className="block text-xs font-medium text-ink/55 sm:text-sm">{formatDate(when, lang)}</span>;
  // Still on the way: the seller's expected delivery date goes under "Delivered"
  if (step.status === 'DELIVERED' && order.status === 'SHIPPED' && order.estimatedDeliveryAt) {
    return <span className="block text-xs font-semibold text-magenta sm:text-sm">{fill(k.expected, { date: formatDate(order.estimatedDeliveryAt, lang) })}</span>;
  }
  return null;
}

export default function OrderTimeline({ order, compact = false }) {
  const { t, lang } = useLanguage();
  const k = t.track;

  if (order.status === 'CANCELLED') {
    return (
      <div className="order-track mt-4 flex items-center gap-3 rounded-2xl bg-ink/5 p-3.5 ring-1 ring-ink/10">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink/10 text-ink/60">
          <XCircle className="h-6 w-6" />
        </span>
        <p className="min-w-0 flex-1 text-base font-semibold text-ink/75">
          {k.hint.CANCELLED}
          {order.cancelledAt && <span className="block text-sm font-medium text-ink/50">{formatDate(order.cancelledAt, lang)}</span>}
        </p>
      </div>
    );
  }

  const reached = Math.max(0, STEPS.findIndex((step) => step.status === order.status));
  const finished = order.status === 'DELIVERED';
  const hint = k.hint[order.status];

  return (
    <div className={`order-track ${compact ? 'mt-4' : 'mt-4 rounded-[22px] bg-white/80 p-4 ring-1 ring-ink/5 sm:p-5'}`}>
      {!compact && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-ink sm:text-lg">{k.title}</h3>
          <ListenButton size="sm" text={() => `${k.title} ${k.steps[order.status]}. ${hint}`} label={k.title} />
        </div>
      )}

      <ol
        aria-label={k.title}
        className={compact ? 'grid grid-cols-4' : 'flex flex-col gap-0 sm:grid sm:grid-cols-4'}
      >
        {STEPS.map((step, index) => {
          const Icon = step.icon;
          const done = index < reached || (finished && index === reached);
          const current = index === reached && !finished;
          const lit = done || current;
          const lineLit = index <= reached; // the line leading into this step
          const circle = compact ? 'h-9 w-9' : 'h-12 w-12 sm:h-14 sm:w-14';
          const iconSize = compact ? 'h-4 w-4' : 'h-6 w-6 sm:h-7 sm:w-7';

          return (
            <li
              key={step.status}
              aria-current={current ? 'step' : undefined}
              className={
                compact
                  ? 'relative flex flex-col items-center text-center'
                  : 'relative flex items-start gap-4 pb-6 last:pb-0 sm:flex-col sm:items-center sm:gap-0 sm:pb-0 sm:text-center'
              }
            >
              {/* The line joining this step to the one before it */}
              {index > 0 && (
                <span
                  aria-hidden="true"
                  className={`absolute rounded-full transition-colors duration-700 ${lineLit ? 'bg-magenta' : 'bg-ink/12'} ${
                    compact
                      ? 'right-1/2 top-[17px] h-1 w-full'
                      : 'hidden sm:block sm:right-1/2 sm:top-[26px] sm:h-1 sm:w-full'
                  }`}
                />
              )}
              {/* Phones: the line runs down from each step to the next */}
              {!compact && index < STEPS.length - 1 && (
                <span
                  aria-hidden="true"
                  className={`absolute left-[22px] top-12 bottom-0 w-1 rounded-full sm:hidden ${index < reached ? 'bg-magenta' : 'bg-ink/12'}`}
                />
              )}

              <span className={`relative z-10 flex shrink-0 items-center justify-center rounded-full ${circle}`}>
                {current && <span aria-hidden="true" className="absolute inset-0 rounded-full bg-magenta/35 motion-safe:animate-ping" />}
                <span
                  className={`relative flex h-full w-full items-center justify-center rounded-full ring-4 transition-colors duration-500 ${
                    lit ? 'bg-magenta text-white ring-white shadow-md shadow-magenta/25' : 'bg-cream text-ink/35 ring-white'
                  } order-track-dot`}
                >
                  <Icon className={iconSize} strokeWidth={2.2} />
                  {done && (
                    <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-leaf text-white ring-2 ring-white">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  )}
                </span>
              </span>

              <span className={compact ? 'mt-1.5 min-w-0' : 'min-w-0 pt-1 sm:mt-2.5 sm:pt-0'}>
                <span
                  className={`block font-bold leading-tight ${compact ? 'text-[11px] sm:text-xs' : 'text-base sm:text-[15px]'} ${lit ? 'text-ink' : 'text-ink/45'}`}
                >
                  {k.steps[step.status]}
                  {current && !compact && (
                    <span className="ml-2 inline-block rounded-full bg-magenta px-2 py-0.5 align-middle text-[11px] font-bold text-white sm:hidden">{k.now}</span>
                  )}
                </span>
                {!compact && <StepDate order={order} step={step} lang={lang} k={k} />}
                {done && <span className="sr-only"> ✓</span>}
              </span>
            </li>
          );
        })}
      </ol>

      {!compact && hint && (
        <p role="status" className={`mt-4 rounded-2xl px-4 py-3 text-base font-semibold leading-snug ${finished ? 'bg-leaf/12 text-leaf' : 'bg-magenta/10 text-ink'}`}>
          {hint}
        </p>
      )}
    </div>
  );
}
