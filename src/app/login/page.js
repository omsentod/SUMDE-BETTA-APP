'use client';
import { Suspense, useState, useEffect, useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import GoogleSignInButton from '@/components/GoogleSignInButton';
import { canUser, getFirstAccessibleAdminRoute } from '@/lib/permission-utils';

function resolveLoginDestination(user, nextParam) {
    const hasAdminAccess =
        user.role === 'admin' ||
        user.canAccessAdmin ||
        (Array.isArray(user.permissions) && user.permissions.length > 0);
    const isValidNext =
        nextParam &&
        /^\/[a-zA-Z0-9/\-_?=&]*$/.test(nextParam) &&
        !nextParam.startsWith('/login') &&
        !nextParam.startsWith('/register');
    const safeNext = isValidNext ? nextParam : null;

    const safeNextPath = safeNext ? safeNext.split('?')[0] : '';
    const isInternalNext =
        safeNextPath.startsWith('/admin') || safeNextPath === '/tasks' || safeNextPath.startsWith('/tasks/');

    if (
        safeNext &&
        !(safeNext === '/customer/dashboard' && hasAdminAccess) &&
        !(isInternalNext && !hasAdminAccess)
    ) {
        return safeNext;
    }
    if (hasAdminAccess) {
        return getFirstAccessibleAdminRoute((p) => canUser(user, p)) || '/admin/dashboard';
    }
    return '/customer/dashboard';
}

function LoginPageInner() {
    const { currentUser, isLoading: authLoading, login, refreshSession } = useAuth();
    const searchParams = useSearchParams();
    const nextParam = searchParams.get('next');
    const googleError = searchParams.get('googleError');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const isSubmittingRef = useRef(false);

    // Jika sudah login dengan sesi server yang terverifikasi, redirect ke dashboard yang sesuai.
    // Tunggu authLoading selesai dan verifikasi ulang ke server agar cache localStorage atau state
    // SPA yang sudah expired tidak memicu redirect loop ke /admin/*.
    useEffect(() => {
        if (authLoading || !currentUser || isSubmittingRef.current) return;

        let cancelled = false;
        refreshSession().then((verifiedUser) => {
            if (cancelled || !verifiedUser || isSubmittingRef.current) return;
            isSubmittingRef.current = true;
            const target = resolveLoginDestination(verifiedUser, nextParam);
            window.location.replace(target);
        });

        return () => {
            cancelled = true;
        };
    }, [authLoading, currentUser, refreshSession, nextParam]);

    // Pesan error dari flow Google OAuth (redirect balik dari /callback dengan
    // ?googleError=...). Tampilkan di banner error.
    useEffect(() => {
        if (googleError) {
            const map = {
                state_mismatch: 'Sesi login Google kedaluwarsa. Coba lagi.',
                missing_params: 'Login Google terputus. Coba lagi.',
                access_denied: 'Kamu batalkan login Google.',
            };
            // eslint-disable-next-line react-hooks/set-state-in-effect -- read one-shot query param
            setError(map[googleError] || 'Login Google gagal: ' + googleError);
        }
    }, [googleError]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (isLoading || isSubmittingRef.current) return;
        setError('');
        setIsLoading(true);
        isSubmittingRef.current = true;

        try {
            const user = await login(email, password);
            const target = resolveLoginDestination(user, nextParam);
            // Full navigation memastikan cookie httpOnly baru dibaca bersih oleh middleware & AdminLayout
            // tanpa terjebak Next.js Client Router Cache dari redirect sebelumnya.
            window.location.assign(target);
        } catch (err) {
            isSubmittingRef.current = false;
            setError(err.message || 'Email atau password salah.');
            setIsLoading(false);
        }
    };

    return (
        <div className="pageContainer auth-page-container">
            <div className="auth-card">
                <div className="auth-header">
                    <span className="auth-subtitle">
                        Welcome Back
                    </span>
                    <h1 className="auth-title">
                        Masuk Akun
                    </h1>
                </div>

                {error && (
                    <div className="auth-alert-error">
                        {error}
                    </div>
                )}

                <GoogleSignInButton next="/customer/dashboard" label="Masuk dengan Google" />

                <div className="auth-divider">atau login dengan email</div>

                <form onSubmit={handleSubmit} className="auth-form">
                    <div>
                        <label className="auth-label">
                            Email
                        </label>
                        <input
                            type="email"
                            className="search-input auth-input-full"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="nama@email.com"
                            required
                        />
                    </div>

                    <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <label className="auth-label">Password</label>
                            <Link href="/forgot-password" className="auth-link" style={{ fontSize: '0.8rem' }}>
                                Lupa password?
                            </Link>
                        </div>
                        <input
                            type="password"
                            className="search-input auth-input-full"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Masukkan password Anda"
                            required
                        />
                    </div>

                    <button
                        type="submit"
                        className="btn btn-primary auth-submit-btn"
                        disabled={isLoading}
                    >
                        {isLoading ? 'Memproses...' : 'Masuk'}
                    </button>
                </form>

                <div className="auth-footer">
                    Belum punya akun?{' '}
                    <Link href="/register" className="auth-link">
                        Daftar Sekarang
                    </Link>
                </div>
            </div>
        </div>
    );
}

export default function LoginPage() {
    return (
        <Suspense fallback={
            <div className="pageContainer auth-page-container">
                <div className="auth-card">
                    <p style={{ color: 'var(--text-muted)', textAlign: 'center' }}>Memuat...</p>
                </div>
            </div>
        }>
            <LoginPageInner />
        </Suspense>
    );
}
