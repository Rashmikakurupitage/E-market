'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { House, LifeBuoy, Store, UserRound, Wifi, WifiOff } from 'lucide-react';
import { useLanguage } from '../lib/i18n';
import { homePathFor, useSession } from '../lib/auth';
import CartDrawer from './CartDrawer';
import { InstallBanner, InstallGuide, UpdateToast } from './InstallApp';

// Registers the service worker (production only, so development is never served from a cache)
function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);
  return null;
}

// A small strip at the top when the phone loses its connection, and a short "Back online" when it returns
function OfflineStrip() {
  const { t } = useLanguage();
  const [state, setState] = useState('online'); // online | offline | back

  useEffect(() => {
    let timer;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (navigator.onLine === false) setState('offline');
    const goOffline = () => {
      window.clearTimeout(timer);
      setState('offline');
    };
    const goOnline = () => {
      setState((current) => (current === 'offline' ? 'back' : 'online'));
      timer = window.setTimeout(() => setState('online'), 3000);
    };
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (state === 'online') return null;
  const offline = state === 'offline';
  return (
    <div
      role="status"
      className={`fixed inset-x-0 top-0 z-[70] flex items-center justify-center gap-2 px-4 py-2 text-center text-sm font-bold text-white shadow-md ${offline ? 'bg-slate-800' : 'bg-emerald-700'}`}
    >
      {offline ? <WifiOff className="h-4 w-4 shrink-0" /> : <Wifi className="h-4 w-4 shrink-0" />}
      {offline ? t.offline.banner : t.offline.back}
    </div>
  );
}

// App-style bottom tabs on phones (Home, Store, Help, Account/Login). Hidden on larger screens and in the admin portal.
function BottomTabs() {
  const { t } = useLanguage();
  const pathname = usePathname() || '/';
  const session = useSession();
  if (pathname.startsWith('/admin') || pathname.startsWith('/staff-portal')) return null;

  const tabs = [
    { href: '/', label: t.navHome, icon: House, active: pathname === '/' },
    { href: '/store', label: t.navStore, icon: Store, active: pathname.startsWith('/store') },
    { href: '/support', label: t.navSupport, icon: LifeBuoy, active: pathname.startsWith('/support') || pathname.startsWith('/faq') },
    session
      ? { href: homePathFor(session.user?.role), label: session.user?.role === 'CUSTOMER' ? t.myAccount : t.dashboardBtn, icon: UserRound, active: pathname.startsWith('/account') || pathname.startsWith('/dashboard') }
      : { href: '/login', label: t.login, icon: UserRound, active: pathname.startsWith('/login') || pathname.startsWith('/register') },
  ];

  return (
    <nav aria-label="App" className="bottom-tabs fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-white/95 backdrop-blur lg:hidden">
      <ul className="mx-auto flex max-w-lg">
        {tabs.map(({ href, label, icon: Icon, active }) => (
          <li key={href} className="flex-1">
            <Link href={href} aria-current={active ? 'page' : undefined} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold transition-colors ${active ? 'text-magenta' : 'text-ink/55'}`}>
              <Icon className="h-5 w-5" />
              <span className="max-w-full truncate px-1">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function AppShell() {
  return (
    <>
      <ServiceWorker />
      <OfflineStrip />
      <BottomTabs />
      {/* The cart drawer lives here so it also opens on account pages (they have no site header) */}
      <CartDrawer />
      <InstallBanner />
      <InstallGuide />
      <UpdateToast />
    </>
  );
}
