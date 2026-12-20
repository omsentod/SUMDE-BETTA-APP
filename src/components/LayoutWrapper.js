'use client';

import { useState, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CartSidebar from '@/components/CartSidebar';
import AdminHeader from '@/components/AdminHeader';
import AdminSidebar from '@/components/AdminSidebar';
import MobileBottomNav from '@/components/MobileBottomNav';
import { ChatProvider } from '@/context/ChatContext';
import CustomerChatWidget from '@/components/chat/CustomerChatWidget';
import WhatsAppFloatingButton from '@/components/WhatsAppFloatingButton';
import { useVip } from '@/context/VipContext';
import { useTheme } from '@/context/ThemeContext';
import styles from './LayoutWrapper.module.css';

export default function LayoutWrapper({ children }) {
  const pathname = usePathname() || '';
  const { isVip } = useVip();
  const { theme } = useTheme();
  const [adminSidebarOpen, setAdminSidebarOpen] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);

  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    if (adminSidebarOpen) setAdminSidebarOpen(false);
  }

  const toggleAdminSidebar = useCallback(() => {
    setAdminSidebarOpen((prev) => !prev);
  }, []);

  const closeAdminSidebar = useCallback(() => {
    setAdminSidebarOpen(false);
  }, []);

  const isAdminRoute = pathname.startsWith('/admin');
  const isTasksRoute = pathname.startsWith('/tasks');
  const isFinanceRoute = pathname.startsWith('/finance');
  const isPrintableRoute =
    (pathname.includes('/admin/orders/') && pathname.endsWith('/label')) ||
    pathname === '/admin/orders/labels-batch' ||
    pathname.startsWith('/admin/packing/manifest');

  if (isPrintableRoute) {
    // Printable page — render raw children with no headers/footers/sidebars
    return <main>{children}</main>;
  }

  if (isTasksRoute || isFinanceRoute) {
    // Standalone mobile-first workspace (no store header/footer, no admin sidebar)
    return (
      <div className={styles.tasksShell} data-theme={theme}>
        {children}
      </div>
    );
  }

  if (isAdminRoute) {
    return (
      <ChatProvider>
        <div className={styles.adminShell}>
          <AdminHeader onToggleSidebar={toggleAdminSidebar} isSidebarOpen={adminSidebarOpen} />
          <div className={styles.adminBody}>
            <AdminSidebar open={adminSidebarOpen} onClose={closeAdminSidebar} />
            <main className={styles.adminMain}>{children}</main>
          </div>
        </div>
      </ChatProvider>
    );
  }

  return (
    <ChatProvider>
      <div className={isVip ? 'vip-app-shell' : ''} data-vip={isVip ? 'true' : undefined}>
        <Header isVip={isVip} />
        <CartSidebar />
        <main className={`has-mobile-bottom-nav ${isVip ? 'vip-main-container' : ''}`}>{children}</main>
        <Footer isVip={isVip} />
        <CustomerChatWidget />
        <WhatsAppFloatingButton />
        <MobileBottomNav isVip={isVip} />
      </div>
    </ChatProvider>
  );
}
