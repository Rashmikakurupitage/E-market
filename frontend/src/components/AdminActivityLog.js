'use client';

import { useCallback, useEffect, useState } from 'react';
import { History, LoaderCircle } from 'lucide-react';
import API from '../lib/api';
import { useLanguage } from '../lib/i18n';

// Admin activity log (primary admin only): logins, changes, and every look at NIC/BR documents.
// The server keeps these rows permanently; nothing here can change them.
const formatTime = (value) =>
  new Date(value).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function AdminActivityLog({ onAuthError }) {
  const { t } = useLanguage();
  const l = t.admin.activityLog;
  const [entries, setEntries] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async (before) => {
    const res = await API.get('/admin/audit-log', { params: before ? { before } : undefined });
    return res.data;
  }, []);

  const handleError = useCallback((err) => {
    if (err.response?.status === 401) onAuthError();
    else setFailed(true);
  }, [onAuthError]);

  useEffect(() => {
    let ignore = false;
    load()
      .then((data) => {
        if (ignore) return;
        setEntries(data.entries);
        setHasMore(data.hasMore);
      })
      .catch((err) => !ignore && handleError(err));
    return () => {
      ignore = true;
    };
  }, [load, handleError]);

  const loadMore = async () => {
    if (!entries?.length) return;
    setLoadingMore(true);
    try {
      const data = await load(entries[entries.length - 1].createdAt);
      setEntries((current) => [...current, ...data.entries]);
      setHasMore(data.hasMore);
    } catch (err) {
      handleError(err);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <section className="p-5 sm:p-7">
      <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
        <History className="h-5 w-5 text-brand-600" />
        {l.title}
      </h2>
      <p className="mt-1 text-sm text-slate-500">{l.description}</p>

      {failed ? (
        <p role="alert" className="py-8 text-center text-sm text-red-700">{l.loadError}</p>
      ) : !entries ? (
        <p className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
          <LoaderCircle className="h-4 w-4 animate-spin text-brand-600" />
          {l.loading}
        </p>
      ) : entries.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">{l.empty}</p>
      ) : (
        <>
          <ul className="mt-5 divide-y divide-slate-100 rounded-2xl ring-1 ring-slate-200">
            {entries.map((entry) => {
              const refused = entry.statusCode >= 400 || ['ADMIN_LOGIN_FAILED', 'ADMIN_LOGIN_UNKNOWN_ACCOUNT'].includes(entry.action);
              return (
                <li key={entry.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">
                      {l.actions[entry.action] || entry.action}
                      {refused && (
                        <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">{l.refused}</span>
                      )}
                    </p>
                    <p className="mt-0.5 break-all text-sm text-slate-600">
                      {entry.adminEmail || '—'}
                      {entry.targetId && <span className="text-slate-400"> · {l.target}: {entry.targetId.slice(0, 8)}</span>}
                    </p>
                  </div>
                  <p className="shrink-0 text-xs text-slate-500 sm:text-right">
                    {formatTime(entry.createdAt)}
                    {entry.ip && <span className="block">{entry.ip}</span>}
                  </p>
                </li>
              );
            })}
          </ul>
          {hasMore && (
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              className="mt-4 inline-flex items-center gap-2 rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-200"
            >
              {loadingMore && <LoaderCircle className="h-4 w-4 animate-spin" />}
              {l.loadMore}
            </button>
          )}
        </>
      )}
    </section>
  );
}
