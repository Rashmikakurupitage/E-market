'use client';

import { useRef } from 'react';
import Image from 'next/image';
import { Camera, FileText, FolderOpen, Trash2, CircleCheck } from 'lucide-react';

// Upload box for the seller's Business Registration (BR) certificate.
// Big buttons, short words and a clear "done" sign, because many sellers are older and use phones.
// The value is a data URL (a JPEG photo made smaller in the browser, or a PDF as it is).
export default function BusinessRegistrationUpload({ value, fileName, onPick, onRemove, busy, error, r }) {
  const cameraRef = useRef(null);
  const fileRef = useRef(null);
  const isPdf = typeof value === 'string' && value.startsWith('data:application/pdf');

  const pick = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onPick(file);
  };

  const bigButton =
    'inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-2xl px-5 text-base font-bold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-100 disabled:opacity-60';

  return (
    <div id="businessRegistration" tabIndex={-1} className="glass-card space-y-3 rounded-2xl p-4 ring-1 ring-brand-100 sm:col-span-2">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 ring-1 ring-brand-200">
          <FileText className="h-6 w-6" />
        </span>
        <div>
          <p className="text-base font-bold text-ink">
            {r.brTitle}
            <span className="text-red-500"> *</span>
          </p>
          <p className="mt-0.5 text-sm text-ink/70">{r.brHint}</p>
        </div>
      </div>

      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} aria-hidden="true" tabIndex={-1} />
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={pick} aria-hidden="true" tabIndex={-1} />

      {value ? (
        <div className="space-y-3">
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200">
            <CircleCheck className="h-5 w-5 shrink-0" />
            {r.brAdded}
          </p>
          {isPdf ? (
            <p className="flex items-center gap-2 rounded-xl bg-white/80 p-3 text-sm text-ink ring-1 ring-slate-200">
              <FileText className="h-5 w-5 shrink-0 text-brand-700" />
              <span className="truncate font-semibold">{fileName || 'BR.pdf'}</span>
            </p>
          ) : (
            <Image src={value} alt={r.brTitle} width={640} height={480} unoptimized className="max-h-56 w-full rounded-xl border border-slate-200 bg-white object-contain" />
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className={`${bigButton} bg-brand-50 text-brand-800 ring-1 ring-brand-200 hover:bg-brand-100`}>
              <FolderOpen className="h-5 w-5" />
              {r.brChange}
            </button>
            <button type="button" disabled={busy} onClick={onRemove} className={`${bigButton} text-red-700 ring-1 ring-red-200 hover:bg-red-50`}>
              <Trash2 className="h-5 w-5" />
              {r.brRemove}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="button" disabled={busy} onClick={() => cameraRef.current?.click()} className={`${bigButton} btn-rose bg-brand-600 text-white shadow-sm hover:bg-brand-700`}>
            <Camera className="h-5 w-5" />
            {busy ? r.brReading : r.brTakePhoto}
          </button>
          <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className={`${bigButton} bg-brand-50 text-brand-800 ring-1 ring-brand-200 hover:bg-brand-100`}>
            <FolderOpen className="h-5 w-5" />
            {r.brChooseFile}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
