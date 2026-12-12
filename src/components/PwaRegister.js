'use client';

import { useEffect } from 'react';

// Daftarkan service worker sejak pageload supaya Chrome Android mengenali
// situs sebagai PWA yang bisa di-install penuh (bukan sekadar shortcut).
// Tidak meminta izin notifikasi — itu tetap lewat tombol "Aktifkan" di NotificationBell.
export default function PwaRegister() {
    useEffect(() => {
        if (process.env.NODE_ENV !== 'production') return;
        if (!('serviceWorker' in navigator)) return;
        navigator.serviceWorker.register('/sw.js').catch(() => {});
    }, []);

    return null;
}
