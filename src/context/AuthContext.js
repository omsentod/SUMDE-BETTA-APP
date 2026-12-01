'use client';
import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';

const AuthContext = createContext();

const AUTH_CACHE_KEY = 'sumde_auth_user';

function getStoredUser() {
    if (typeof window === 'undefined') return null;
    try {
        const item = localStorage.getItem(AUTH_CACHE_KEY);
        if (!item) return null;
        const parsed = JSON.parse(item);
        if (parsed && typeof parsed === 'object' && parsed.id) {
            return parsed;
        }
    } catch {
        // ignore
    }
    return null;
}

// Helper to notify other open browser tabs of session state mutations
function broadcastAuthChange() {
    if (typeof window === 'undefined') return;
    try {
        if ('BroadcastChannel' in window) {
            const bc = new BroadcastChannel('sumde_auth_channel');
            bc.postMessage({ type: 'AUTH_STATE_CHANGED', timestamp: Date.now() });
            bc.close();
        }
        localStorage.setItem('sumde_auth_sync_event', String(Date.now()));
    } catch {
        // BroadcastChannel / localStorage access may be blocked in some private browsing modes
    }
}

export function AuthProvider({ children }) {
    const [currentUser, setCurrentUser] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const sessionMutationSeqRef = useRef(0);
    const refreshControllerRef = useRef(null);
    const refreshPromiseRef = useRef(null);

    const applyCurrentUser = useCallback((updater) => {
        sessionMutationSeqRef.current += 1;
        refreshControllerRef.current?.abort();
        refreshControllerRef.current = null;
        refreshPromiseRef.current = null;
        setCurrentUser(updater);
    }, []);

    const refreshSession = useCallback(() => {
        if (refreshPromiseRef.current) {
            return refreshPromiseRef.current;
        }
        const seqAtStart = sessionMutationSeqRef.current;
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        refreshControllerRef.current = controller;

        const promise = (async () => {
            let timeoutId = null;
            try {
                timeoutId = controller ? setTimeout(() => controller.abort(), 4000) : null;
                const res = await fetch('/api/auth/me', {
                    cache: 'no-store',
                    signal: controller?.signal,
                });
                if (timeoutId) clearTimeout(timeoutId);

                // Jangan timpa state terbaru jika login/logout terjadi saat request masih berjalan
                if (seqAtStart !== sessionMutationSeqRef.current) return null;

                if (res.ok) {
                    const data = await res.json();
                    if (seqAtStart !== sessionMutationSeqRef.current) return null;
                    const nextUser = data.user || null;
                    if (!nextUser && typeof window !== 'undefined') {
                        try {
                            localStorage.removeItem(AUTH_CACHE_KEY);
                        } catch {
                            // ignore
                        }
                    }
                    // Cegah cascading re-render & re-fetch jika identitas & profil inti user tidak berubah
                    setCurrentUser((prev) => {
                        if (!prev && !nextUser) return null;
                        if (
                            prev &&
                            nextUser &&
                            prev.id === nextUser.id &&
                            prev.role === nextUser.role &&
                            prev.name === nextUser.name &&
                            prev.phone === nextUser.phone &&
                            prev.avatarUrl === nextUser.avatarUrl &&
                            prev.emailVerified === nextUser.emailVerified
                        ) {
                            return prev;
                        }
                        return nextUser;
                    });
                    return nextUser;
                }

                if (typeof window !== 'undefined') {
                    try {
                        localStorage.removeItem(AUTH_CACHE_KEY);
                    } catch {
                        // ignore
                    }
                }
                setCurrentUser(null);
                return null;
            } catch {
                // Network failure or abort — retain current state
                return undefined;
            } finally {
                if (timeoutId) clearTimeout(timeoutId);
                if (refreshControllerRef.current === controller) {
                    refreshControllerRef.current = null;
                }
                if (refreshPromiseRef.current === promise) {
                    refreshPromiseRef.current = null;
                }
            }
        })();

        refreshPromiseRef.current = promise;
        return promise;
    }, []);

    useEffect(() => {
        let mounted = true;
        // 1. Instant hydration dari snapshot sesi lokal (mencegah FOUC / flash halaman guest saat refresh)
        const cached = getStoredUser();
        if (cached && mounted) {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate cached session before network
            setCurrentUser(cached);
        }

        // 2. Verifikasi otoritatif dengan server via cookie httpOnly
        refreshSession().finally(() => {
            if (mounted) setIsLoading(false);
        });
        return () => {
            mounted = false;
        };
    }, [refreshSession]);

    // Sinkronisasi otomatis cache sesi lokal saat data user berubah
    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            if (currentUser) {
                localStorage.setItem(AUTH_CACHE_KEY, JSON.stringify(currentUser));
            } else if (!isLoading) {
                localStorage.removeItem(AUTH_CACHE_KEY);
            }
        } catch {
            // ignore
        }
    }, [currentUser, isLoading]);

    // Cross-tab synchronization: gunakan BroadcastChannel jika didukung,
    // fallback ke storage event hanya jika BroadcastChannel tidak ada (mencegah double-fetch di Chrome).
    useEffect(() => {
        if (typeof window === 'undefined') return;

        let bc = null;
        let handleStorage = null;

        if ('BroadcastChannel' in window) {
            try {
                bc = new BroadcastChannel('sumde_auth_channel');
                bc.onmessage = (event) => {
                    if (event.data?.type === 'AUTH_STATE_CHANGED') {
                        refreshSession();
                    }
                };
            } catch {
                // ignore
            }
        } else {
            handleStorage = (e) => {
                if (e.key === 'sumde_auth_sync_event') {
                    refreshSession();
                }
            };
            window.addEventListener('storage', handleStorage);
        }

        return () => {
            if (bc) {
                try { bc.close(); } catch {}
            }
            if (handleStorage) {
                window.removeEventListener('storage', handleStorage);
            }
        };
    }, [refreshSession]);

    // Bersihkan state sesi lokal jika request terautentikasi menerima 401 (cookie habis)
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const handleSessionExpired = () => {
            try {
                localStorage.removeItem(AUTH_CACHE_KEY);
            } catch {
                // ignore
            }
            applyCurrentUser(null);
        };
        window.addEventListener('sumde:session-expired', handleSessionExpired);
        return () => window.removeEventListener('sumde:session-expired', handleSessionExpired);
    }, [applyCurrentUser]);

    const login = useCallback(async (email, password) => {
        const response = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password }),
        });
        const data = await response.json();
        if (!response.ok) {
            const err = new Error(data.error || 'Login gagal.');
            // Preserve backend code/email supaya UI login bisa redirect ke
            // /verify-email saat EMAIL_NOT_VERIFIED (bukan hanya show error).
            if (data.code) err.code = data.code;
            if (data.email) err.email = data.email;
            throw err;
        }
        applyCurrentUser(data);
        broadcastAuthChange();
        return data;
    }, [applyCurrentUser]);

    const register = useCallback(async (name, email, password) => {
        const response = await fetch('/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, email, password }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Registrasi gagal.');
        if (data.id) {
            applyCurrentUser(data);
        }
        broadcastAuthChange();
        return data;
    }, [applyCurrentUser]);

    const logout = useCallback(async () => {
        try {
            if (typeof window !== 'undefined') {
                localStorage.removeItem(AUTH_CACHE_KEY);
            }
            await fetch('/api/auth/logout', { method: 'POST' });
        } catch {
            // ignore network errors on logout
        }
        applyCurrentUser(null);
        broadcastAuthChange();
    }, [applyCurrentUser]);

    // Reads currentUser via functional-update-safe accessor. Since the caller
    // usually needs currentUser (e.g. to send id), we keep it as a dep.
    const updateUserProfile = useCallback(async (profileData) => {
        if (!currentUser) return;
        const response = await fetch('/api/users', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: currentUser.id, ...profileData }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Gagal memperbarui profil.');
        const updated = { ...currentUser, ...data };
        setCurrentUser(updated);
        broadcastAuthChange();
        return updated;
    }, [currentUser]);

    const uploadAvatar = useCallback(async (file) => {
        if (!currentUser) return null;
        const formData = new FormData();
        formData.append('file', file);
        const response = await fetch('/api/auth/avatar', {
            method: 'POST',
            body: formData,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Gagal mengunggah foto profil.');
        setCurrentUser((prev) => (prev ? { ...prev, avatarUrl: data.avatarUrl } : prev));
        broadcastAuthChange();
        return data.avatarUrl;
    }, [currentUser]);

    const removeAvatar = useCallback(async () => {
        if (!currentUser) return;
        const response = await fetch('/api/auth/avatar', { method: 'DELETE' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Gagal menghapus foto profil.');
        setCurrentUser((prev) => (prev ? { ...prev, avatarUrl: null } : prev));
        broadcastAuthChange();
    }, [currentUser]);

    const fetchMyOrders = useCallback(async () => {
        // Selalu scope ke pesanan akun sendiri (?mine=true) agar tidak bocor pesanan customer lain ketika dibuka oleh akun admin
        const res = await fetch('/api/orders?mine=true');
        if (res.ok) return res.json();
        return [];
    }, []);

    const fetchMyAddresses = useCallback(async () => {
        const res = await fetch('/api/addresses');
        if (res.ok) return res.json();
        return [];
    }, []);

    const createAddress = useCallback(async (data) => {
        const res = await fetch('/api/addresses', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        const result = await res.json();
        if (!res.ok) throw new Error(result.error || 'Gagal menyimpan alamat.');
        return result;
    }, []);

    const updateAddress = useCallback(async (id, data) => {
        const res = await fetch(`/api/addresses/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        const result = await res.json();
        if (!res.ok) throw new Error(result.error || 'Gagal memperbarui alamat.');
        return result;
    }, []);

    const deleteAddress = useCallback(async (id) => {
        const res = await fetch(`/api/addresses/${id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Gagal menghapus alamat.');
    }, []);

    const value = useMemo(() => ({
        currentUser, isLoading,
        setCurrentUser: applyCurrentUser, // Di-expose untuk verify-otp: setelah OTP valid, session
                        // cookie sudah di-set server-side + endpoint balikin user data.
                        // Update state langsung supaya /customer/dashboard tidak
                        // race dengan /api/auth/me.
        refreshSession,
        login, register, logout,
        updateUserProfile, uploadAvatar, removeAvatar,
        fetchMyOrders, fetchMyAddresses,
        createAddress, updateAddress, deleteAddress,
    }), [
        currentUser, isLoading, applyCurrentUser, refreshSession,
        login, register, logout,
        updateUserProfile, uploadAvatar, removeAvatar,
        fetchMyOrders, fetchMyAddresses,
        createAddress, updateAddress, deleteAddress,
    ]);

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
    return useContext(AuthContext);
}
