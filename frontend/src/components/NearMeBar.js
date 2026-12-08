'use client';

import { useState } from 'react';
import { LoaderCircle, LocateFixed, MapPin } from 'lucide-react';
import { fill, useLanguage } from '../lib/i18n';
import { DISTRICTS } from '../lib/catalog';
import { districtName, nearestDistrict } from '../lib/districts';

// Store: "Shop near you". The shopper picks a district (or lets the phone find it),
// and the store lists products from that district first, then the closest ones.
export default function NearMeBar({ homeDistrict, onChange, localCount, onlyMine, onToggleOnlyMine }) {
  const { t, lang } = useLanguage();
  const n = t.nearMe;
  const [editing, setEditing] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');

  const choose = (value) => {
    setError('');
    setEditing(false);
    onChange(value || null);
  };

  const locate = () => {
    if (!navigator.geolocation) {
      setError(n.locationFailed);
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const found = nearestDistrict(position.coords.latitude, position.coords.longitude);
        if (found) choose(found);
        else setError(n.locationFailed);
      },
      () => {
        setLocating(false);
        setError(n.locationFailed);
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60 * 1000 }
    );
  };

  const picker = (
    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
      <label className="sr-only" htmlFor="near-me-district">{n.choose}</label>
      <select
        id="near-me-district"
        value={homeDistrict || ''}
        onChange={(event) => choose(event.target.value)}
        className="min-h-12 flex-1 rounded-full border border-ink/15 bg-white px-4 text-base font-semibold text-ink focus:border-magenta focus:outline-none focus:ring-2 focus:ring-magenta/20 sm:max-w-xs"
      >
        <option value="">{n.chooseOption}</option>
        {DISTRICTS.map((d) => (
          <option key={d} value={d}>{districtName(d, lang)}</option>
        ))}
      </select>
      <button
        type="button"
        onClick={locate}
        disabled={locating}
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-magenta/30 bg-magenta/5 px-5 text-sm font-bold text-magenta transition hover:bg-magenta/10 disabled:opacity-60"
      >
        {locating ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
        {locating ? n.locating : n.useLocation}
      </button>
    </div>
  );

  return (
    <section aria-label={n.title} className="mt-4 rounded-[24px] bg-linear-to-r from-leaf/10 via-white/40 to-saffron/10 dark:via-white/5 p-4 ring-1 ring-leaf/20 sm:p-5">
      {homeDistrict && !editing ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-leaf text-white shadow-md">
            <MapPin className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-ink sm:text-base">{fill(n.showingNear, { district: districtName(homeDistrict, lang) })}</p>
            <p className="text-xs font-semibold text-leaf sm:text-sm">{fill(n.inYourDistrict, { count: localCount })}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {localCount > 0 && (
              <button
                type="button"
                onClick={onToggleOnlyMine}
                aria-pressed={onlyMine}
                className={`min-h-11 rounded-full px-4 text-sm font-bold transition ${onlyMine ? 'bg-leaf text-white' : 'bg-white text-leaf ring-1 ring-leaf/30 hover:bg-leaf/10'}`}
              >
                {onlyMine ? n.showAll : n.onlyMine}
              </button>
            )}
            <button type="button" onClick={() => setEditing(true)} className="min-h-11 rounded-full bg-white px-4 text-sm font-bold text-ink/70 ring-1 ring-ink/10 hover:text-magenta">
              {n.change}
            </button>
          </div>
        </div>
      ) : (
        <div>
          <p className="flex items-center gap-2 text-base font-bold text-ink">
            <MapPin className="h-5 w-5 text-leaf" />
            {n.title}
          </p>
          <p className="mb-3 mt-1 text-sm text-ink/65">{n.hint}</p>
          {picker}
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
    </section>
  );
}
