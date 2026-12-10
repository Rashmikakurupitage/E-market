'use client';

import { useLanguage } from '../lib/i18n';

// Grey shapes in the layout of the page that is coming, shown while it loads on slow mobile data.
// They shimmer gold (.skeleton in app/glass-motion.css; still under "reduce motion").
// A short "Loading..." line stays readable for screen readers and for people who wonder what is happening.
function Bar({ className = '' }) {
  return <div aria-hidden="true" className={`skeleton rounded-full ${className}`} />;
}

function Block({ className = '' }) {
  return <div aria-hidden="true" className={`skeleton rounded-[24px] ${className}`} />;
}

function LoadingLine() {
  const { t } = useLanguage();
  return (
    <p role="status" className="page-skeleton-label text-center text-sm font-semibold text-ink/55">
      {t.pageLoading}
    </p>
  );
}

function StoreSkeleton() {
  return (
    <>
      <Block className="h-40 sm:h-52" />
      <div className="mt-5 flex gap-2 overflow-hidden">
        {[0, 1, 2, 3, 4].map((i) => (
          <Bar key={i} className="h-11 w-28 shrink-0" />
        ))}
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="space-y-2.5">
            <Block className="aspect-square" />
            <Bar className="h-4 w-3/4" />
            <Bar className="h-3 w-1/2" />
            <Bar className="h-11 w-full" />
          </div>
        ))}
      </div>
    </>
  );
}

function AccountSkeleton() {
  return (
    <>
      <div className="flex items-center gap-4">
        <div aria-hidden="true" className="skeleton h-16 w-16 shrink-0 rounded-full" />
        <div className="flex-1 space-y-2.5">
          <Bar className="h-5 w-1/2" />
          <Bar className="h-3.5 w-1/3" />
        </div>
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-4">
          <Block className="h-44" />
          <Block className="h-44" />
        </div>
        <Block className="h-72" />
      </div>
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex gap-5">
      <Block className="hidden h-[70vh] w-60 shrink-0 lg:block" />
      <div className="min-w-0 flex-1">
        <Bar className="h-6 w-1/2 sm:w-1/3" />
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Block key={i} className="h-24" />
          ))}
        </div>
        <div className="mt-5 space-y-3">
          {[0, 1, 2].map((i) => (
            <Block key={i} className="h-20" />
          ))}
        </div>
      </div>
    </div>
  );
}

const SHAPES = { store: StoreSkeleton, account: AccountSkeleton, dashboard: DashboardSkeleton };

export default function PageSkeleton({ page = 'store' }) {
  const Shape = SHAPES[page] || StoreSkeleton;
  return (
    <main aria-busy="true" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
      <LoadingLine />
      <div className="mt-4">
        <Shape />
      </div>
    </main>
  );
}
