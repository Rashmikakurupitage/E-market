'use client';

import { useEffect, useState } from 'react';
import { Package, RefreshCw, ShoppingBag, Sparkles, Truck, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import API from '../lib/api';
import { fill, useLanguage } from '../lib/i18n';
import { formatPrice } from '../lib/catalog';
import { Card, Empty } from './AdminOverview';
import ListenButton from './ListenButton';
import CountUp from './CountUp';

const money = (value) => <CountUp value={value} duration={1200} format={formatPrice} />;
const count = (value) => <CountUp value={value} duration={1000} format={(n) => n.toLocaleString('en-LK')} />;

const RANGES = [3, 6, 12];
const LOCALES = { en: 'en-GB', si: 'si-LK', ta: 'ta-LK' };

// Some phones have no Sinhala month names built in, so they are listed here
const SI_MONTHS = ['ජනවාරි', 'පෙබරවාරි', 'මාර්තු', 'අප්‍රේල්', 'මැයි', 'ජූනි', 'ජූලි', 'අගෝස්තු', 'සැප්තැම්බර්', 'ඔක්තෝබර්', 'නොවැම්බර්', 'දෙසැම්බර්'];
const SI_MONTHS_SHORT = ['ජන', 'පෙබ', 'මාර්', 'අප්‍රේ', 'මැයි', 'ජූනි', 'ජූලි', 'අගෝ', 'සැප්', 'ඔක්', 'නොවැ', 'දෙසැ'];

function monthLabel(key, lang, long = false) {
  const [year, month] = key.split('-').map(Number);
  if (lang === 'si') return (long ? SI_MONTHS : SI_MONTHS_SHORT)[month - 1];
  return new Date(Date.UTC(year, month - 1, 15)).toLocaleDateString(LOCALES[lang] || 'en-GB', { month: long ? 'long' : 'short', timeZone: 'UTC' });
}

function Stat({ icon: Icon, label, value, hint, tone = 'text-magenta' }) {
  return (
    <div className="rounded-2xl bg-cream p-4 ring-1 ring-ink/5">
      <p className="flex items-center gap-2 text-sm font-semibold text-ink/65">
        <Icon className={`h-5 w-5 shrink-0 ${tone}`} />
        {label}
      </p>
      <p className="mt-1.5 text-lg font-extrabold text-ink sm:text-2xl break-words">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-ink/50">{hint}</p>}
    </div>
  );
}

// One bar per month: the solid part is money earned, the light part on top is money still to come
function MonthBars({ monthly, lang }) {
  const max = Math.max(1, ...monthly.map((row) => row.earned + row.onTheWay));
  return (
    <div>
      <div className={`flex h-44 items-end ${monthly.length > 6 ? 'gap-1 sm:gap-2' : 'gap-2 sm:gap-4'}`} role="img" aria-label="Money earned each month">
        {monthly.map((row, index) => (
          <div
            key={row.month}
            className="group relative flex h-full min-w-0 flex-1 flex-col justify-end"
            title={`${monthLabel(row.month, lang, true)}: ${formatPrice(row.earned)}`}
          >
            <span className="pointer-events-none absolute -top-6 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-1.5 py-0.5 text-[11px] font-bold text-white group-hover:block">
              {formatPrice(row.earned)}
            </span>
            {row.onTheWay > 0 && (
              <div className="w-full rounded-t-lg bg-saffron/30" style={{ height: `${(row.onTheWay / max) * 100}%` }} />
            )}
            <div
              className={`w-full origin-bottom animate-grow-up bg-linear-to-t from-magenta to-saffron ${row.onTheWay > 0 ? '' : 'rounded-t-lg'}`}
              style={{ height: `${Math.max(3, (row.earned / max) * 100)}%`, animationDelay: `${index * 60}ms`, opacity: row.earned === 0 ? 0.25 : 1 }}
            />
          </div>
        ))}
      </div>
      <div className={`mt-2 flex ${monthly.length > 6 ? 'gap-1 sm:gap-2' : 'gap-2 sm:gap-4'}`}>
        {monthly.map((row) => (
          <span key={row.month} className="min-w-0 flex-1 truncate text-center text-[11px] font-semibold text-ink/55 sm:text-xs">
            {monthLabel(row.month, lang)}
          </span>
        ))}
      </div>
    </div>
  );
}

// Seller dashboard: how much money the shop made, month by month, and what sells best
export default function SellerSalesReport({ onAuthError, reloadKey: outsideReloadKey = 0 }) {
  const { t, lang } = useLanguage();
  const r = t.salesReport;
  const [months, setMonths] = useState(6);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let ignore = false;
    API.get('/products/seller-sales-report', { params: { months }, timeout: 15000 })
      .then((res) => {
        if (ignore) return;
        if (!Array.isArray(res.data?.monthly) || !Array.isArray(res.data?.bestSellers) || !res.data?.totals) {
          setFailed(true);
          return;
        }
        setData(res.data);
        setFailed(false);
      })
      .catch((err) => {
        if (ignore) return;
        if ([401, 403].includes(err.response?.status)) onAuthError?.();
        else setFailed(true);
      });
    return () => {
      ignore = true;
    };
  }, [months, onAuthError, outsideReloadKey, retryKey]);

  const chooseRange = (value) => {
    if (value === months) return;
    setData(null);
    setFailed(false);
    setMonths(value);
  };

  const retry = () => {
    setFailed(false);
    setData(null);
    setRetryKey((key) => key + 1);
  };

  const hasSales = data && data.totals.orders > 0;
  let trend = null;
  if (data?.lastMonth && (data.thisMonth.earned > 0 || data.lastMonth.earned > 0)) {
    if (data.lastMonth.earned === 0) trend = { dir: 'up', text: null };
    else {
      const change = Math.round(((data.thisMonth.earned - data.lastMonth.earned) / data.lastMonth.earned) * 100);
      trend = change === 0 ? { dir: 'same', text: r.same } : { dir: change > 0 ? 'up' : 'down', text: fill(change > 0 ? r.up : r.down, { change: Math.abs(change) }) };
    }
  }
  const maxUnits = data?.bestSellers[0]?.units || 1;

  const rangePicker = (
    <div className="flex items-center gap-1 rounded-full bg-sand/60 p-1" role="group" aria-label={r.title}>
      {RANGES.map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => chooseRange(value)}
          aria-pressed={months === value}
          className={`min-h-10 rounded-full px-3.5 text-sm font-bold transition-colors ${months === value ? 'btn-rose bg-magenta text-white shadow-sm' : 'text-ink/65 hover:bg-white/70'}`}
        >
          {fill(r.months, { count: value })}
        </button>
      ))}
    </div>
  );

  return (
    <Card title={r.title} action={rangePicker}>
      {failed ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">
          <span>{t.overview.loadError}</span>
          <button type="button" onClick={retry} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white px-4 py-2 font-semibold ring-1 ring-red-200 hover:bg-red-100">
            <RefreshCw className="h-4 w-4" />
            {t.dash.retry}
          </button>
        </div>
      ) : !data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((key) => <div key={key} className="skeleton h-24 rounded-2xl" />)}
          </div>
          <div className="skeleton h-44 rounded-2xl" />
        </div>
      ) : !hasSales ? (
        <Empty>{r.noSales}</Empty>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-linear-to-r from-magenta/10 to-saffron/10 p-4 ring-1 ring-magenta/10">
            <div>
              <p className="text-sm font-semibold text-ink/65">{r.thisMonth}</p>
              <p className="text-2xl font-extrabold text-ink sm:text-3xl">{money(data.thisMonth.earned)}</p>
              {trend?.text && (
                <p className={`mt-1 inline-flex items-center gap-1.5 text-sm font-bold ${trend.dir === 'down' ? 'text-red-700' : trend.dir === 'up' ? 'text-leaf' : 'text-ink/60'}`}>
                  {trend.dir === 'down' ? <TrendingDown className="h-4 w-4" /> : <TrendingUp className="h-4 w-4" />}
                  {trend.text}
                </p>
              )}
            </div>
            <ListenButton
              label={r.title}
              text={() =>
                fill(r.speech, {
                  months: data.months,
                  earned: formatPrice(data.totals.earned),
                  onTheWay: formatPrice(data.totals.onTheWay),
                  orders: data.totals.orders,
                  best: data.bestSellers[0]?.title || '-',
                })
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat icon={Wallet} label={r.earned} value={money(data.totals.earned)} hint={r.earnedHint} tone="text-leaf" />
            <Stat icon={Truck} label={r.onTheWay} value={money(data.totals.onTheWay)} hint={r.onTheWayHint} tone="text-saffron" />
            <Stat icon={ShoppingBag} label={r.orders} value={count(data.totals.orders)} hint={`${r.itemsSold}: ${data.totals.units.toLocaleString('en-LK')}`} />
            <Stat icon={Sparkles} label={r.averageOrder} value={money(data.totals.averageOrder)} />
          </div>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div>
              <h4 className="mb-3 text-sm font-bold text-ink">{r.monthlyTitle}</h4>
              <MonthBars monthly={data.monthly} lang={lang} />
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink/60">
                <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-linear-to-t from-magenta to-saffron" />{r.earned}</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-saffron/30" />{r.onTheWay}</span>
              </div>
            </div>

            <div>
              <h4 className="mb-3 text-sm font-bold text-ink">{r.bestSellers}</h4>
              <ol className="space-y-3">
                {data.bestSellers.map((product, index) => (
                  <li key={product.id || product.title} className="flex items-center gap-3">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${index === 0 ? 'bg-turmeric text-ink' : 'bg-sand/80 text-ink/60'}`}>{index + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-ink">
                          <Package className="h-3.5 w-3.5 shrink-0 text-ink/40" />
                          <span className="truncate">{product.title}</span>
                        </p>
                        <p className="shrink-0 text-xs font-semibold text-ink/60">{fill(r.unitsSold, { count: product.units })}</p>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink/5">
                        <div className="h-full rounded-full bg-linear-to-r from-magenta to-saffron" style={{ width: `${(product.units / maxUnits) * 100}%` }} />
                      </div>
                      {product.earned > 0 && <p className="mt-0.5 text-xs text-leaf">{formatPrice(product.earned)}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
