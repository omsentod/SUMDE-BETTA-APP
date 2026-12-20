import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, verifySession } from '@/lib/auth';
import { getRolePermissions, checkPermissionMatch } from '@/lib/permissions';

export const metadata = {
  title: 'Finance & Rekonsiliasi Kas | SUMDE BETTA',
  description: 'Ruang kerja keuangan, rekonsiliasi saldo rekening, settlement DOKU, dan log biaya API Biteship SUMDE BETTA.',
};

export default async function FinanceLayout({ children }) {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySession(token) : null;

  if (!session) {
    redirect('/login?next=/finance');
  }

  if (session.role === 'admin') {
    return children;
  }

  if (session.role === 'customer') {
    redirect('/customer/dashboard');
  }

  const permissions = await getRolePermissions(session.role);
  if (!checkPermissionMatch(permissions, 'finance:view')) {
    redirect('/admin/dashboard');
  }

  return children;
}
