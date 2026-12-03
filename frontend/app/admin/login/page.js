'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLanguage } from '../../../src/lib/i18n';
import { useSession, useHydrated } from '../../../src/lib/auth';
import AdminAuthCard from '../../../src/components/AdminAuthCard';
import CodeLogin from '../../../src/components/CodeLogin';

export default function AdminLogin() {
  const router = useRouter();
  const { t } = useLanguage();
  const a = t.admin;
  const session = useSession();
  const hydrated = useHydrated();
  const isAdmin = session?.user?.role === 'SUPER_ADMIN';
  // Explain a logout caused by 30 minutes without activity (the reason is saved in src/lib/api.js)
  const [loggedOutIdle] = useState(() => {
    try {
      return typeof window !== 'undefined' && sessionStorage.getItem('lw_logout_reason') === 'SESSION_IDLE';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try { sessionStorage.removeItem('lw_logout_reason'); } catch {}
  }, []);

  // Already logged in as an admin? Go straight to the admin dashboard
  useEffect(() => {
    if (hydrated && isAdmin) router.replace('/admin');
  }, [hydrated, isAdmin, router]);

  if (hydrated && isAdmin) return <main className="flex-1" />;

  // Same email + NIC + emailed code login as sellers, with admin wording
  const texts = {
    ...t.loginPage,
    nicHint: a.loginNicHint,
    errors: { ...t.loginPage.errors, ...a.loginErrors },
  };

  return (
    <AdminAuthCard title={a.loginTitle} subtitle={a.loginSubtitle}>
      {hydrated && loggedOutIdle && (
        <p role="status" className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
          {t.loginPage.errors.SESSION_IDLE}
        </p>
      )}
      <CodeLogin
        requestPath="/auth/admin-login/request-code"
        verifyPath="/auth/admin-login/verify-code"
        texts={texts}
        redirectTo="/admin"
      />
    </AdminAuthCard>
  );
}
