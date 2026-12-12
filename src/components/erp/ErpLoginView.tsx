import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  QrCode,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ErpAuthStatus, ErpMenuId, ErpUser, RolePermissionEntry } from '../../types/erp';
import {
  isCurrentOriginSupported,
  loginManual,
  setStoredSession,
} from '../../utils/authStorage';
import { ErpApiError, erpApi } from '../../utils/erpApi';
import {
  checkGoogleOriginAuthorization,
  getCurrentHostname,
  getCurrentOrigin,
  getGoogleAuthMetadata,
  GoogleAuthError,
  isUnauthorizedOriginError,
  signInWithGooglePopup,
  type GoogleOriginStatus,
} from '../../utils/googleAuth';

interface ErpLoginViewProps {
  authStatus: ErpAuthStatus | null;
  onAuthenticated: (
    token: string,
    user: ErpUser,
    permissions: RolePermissionEntry[],
    recoveryKey?: string,
    targetMenu?: ErpMenuId,
  ) => void;
  onOpenPortalFmsga: () => void;
  onOpenPublicVehicleChecklist?: () => void;
  onRefreshAuthStatus: () => void;
}

const HOSPITAL_ADDRESS =
  'Jl H. R. Rasuna Said Kav C-18 12940 Karet Kuningan Daerah Khusus Ibukota Jakarta';

function GoogleLogoIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

export function ErpLoginView({
  authStatus,
  onAuthenticated,
  onOpenPortalFmsga,
  onOpenPublicVehicleChecklist,
  onRefreshAuthStatus,
}: ErpLoginViewProps) {
  const [logoFailed, setLogoFailed] = useState(false);

  // Google Origin Authorization & SSO state (instant 0ms check via isCurrentOriginSupported)
  const [authLoading, setAuthLoading] = useState<boolean>(() => isCurrentOriginSupported());
  const [originStatus, setOriginStatus] = useState<GoogleOriginStatus>(() =>
    isCurrentOriginSupported() ? 'checking' : 'unauthorized',
  );
  const [currentOrigin, setCurrentOrigin] = useState<string>(() => getCurrentOrigin());
  const [currentHostname, setCurrentHostname] = useState<string>(() => getCurrentHostname());
  const [copiedOrigin, setCopiedOrigin] = useState(false);
  const [recheckingOrigin, setRecheckingOrigin] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  // Manual Access & Super Admin Recovery state
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualSuccess, setManualSuccess] = useState<string | null>(null);

  // Recovery mode: 'none' | 'recover-account' | 'database-worksheet'
  const [recoveryTab, setRecoveryTab] = useState<'none' | 'recover-account' | 'database-worksheet'>('none');
  const [recUsername, setRecUsername] = useState('');
  const [recPin, setRecPin] = useState('');
  const [recKey, setRecKey] = useState('');
  const [wsRecoveryKey, setWsRecoveryKey] = useState('');

  const manualSectionRef = useRef<HTMLDivElement | null>(null);
  const manualUsernameInputRef = useRef<HTMLInputElement | null>(null);
  const isMountedRef = useRef(true);
  const googleAuthMeta = getGoogleAuthMetadata();

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const verifyOriginAuthorization = useCallback(async (isManualRecheck = false) => {
    if (!isManualRecheck && !isCurrentOriginSupported()) {
      setCurrentOrigin(getCurrentOrigin());
      setCurrentHostname(getCurrentHostname());
      setOriginStatus('unauthorized');
      setAuthLoading(false);
      return;
    }

    if (isManualRecheck) {
      setRecheckingOrigin(true);
      setGoogleError(null);
    } else {
      setAuthLoading(true);
    }

    let timeoutId: number | null = null;
    try {
      const timeoutGuard = new Promise<null>((resolve) => {
        timeoutId = window.setTimeout(() => resolve(null), 2000);
      });
      const result = await Promise.race([
        checkGoogleOriginAuthorization(2000),
        timeoutGuard,
      ]);

      if (!isMountedRef.current) return;

      if (result) {
        setCurrentOrigin(result.origin || getCurrentOrigin());
        setCurrentHostname(result.hostname || getCurrentHostname());
        setOriginStatus(result.status);
      } else {
        setCurrentOrigin(getCurrentOrigin());
        setCurrentHostname(getCurrentHostname());
        setOriginStatus(isCurrentOriginSupported() ? 'unknown' : 'unauthorized');
      }
    } catch {
      if (isMountedRef.current) {
        setOriginStatus(isCurrentOriginSupported() ? 'unknown' : 'unauthorized');
      }
    } finally {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
      if (isMountedRef.current) {
        setAuthLoading(false);
        if (isManualRecheck) {
          setRecheckingOrigin(false);
        }
      }
    }
  }, []);

  useEffect(() => {
    void verifyOriginAuthorization(false);
  }, [verifyOriginAuthorization]);

  const isOriginUnauthorized =
    originStatus === 'unauthorized' || originStatus === 'misconfigured';
  const isOriginChecking = authLoading && originStatus === 'checking';

  const handleCopyOrigin = async () => {
    const valueToCopy = currentOrigin || getCurrentOrigin();
    if (!valueToCopy) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(valueToCopy);
      } else {
        const tempInput = document.createElement('input');
        tempInput.value = valueToCopy;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
      }
      setCopiedOrigin(true);
      window.setTimeout(() => setCopiedOrigin(false), 2200);
    } catch {
      // Fallback safely without crashing if clipboard API is restricted
      setCopiedOrigin(false);
    }
  };

  const focusManualLogin = () => {
    manualSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      manualUsernameInputRef.current?.focus();
    }, 180);
  };

  const handleGoogleOneClickLogin = async (targetMenu?: ErpMenuId, requireSuperAdmin = false) => {
    if (isOriginUnauthorized) {
      focusManualLogin();
      return;
    }

    setGoogleError(null);
    setError(null);
    setGoogleSubmitting(true);
    try {
      const { accessToken, idToken } = await signInWithGooglePopup();
      const res = await erpApi.googleSso({ accessToken, idToken });
      if (requireSuperAdmin && res.user.roleCode !== 'SUPER_ADMIN') {
        setError(
          'Akun Google ini bukan Super Admin. Gunakan akun Google pemilik aplikasi atau masukkan Kode Pemulihan.',
        );
        return;
      }
      setStoredSession({
        id: res.user.id,
        name: res.user.name,
        email: res.user.email,
        role: res.user.roleCode === 'SUPER_ADMIN' ? 'Super Admin' : 'User',
        provider: 'google',
      });
      onRefreshAuthStatus();
      onAuthenticated(res.token, res.user, res.permissions, res.recoveryKey, targetMenu);
    } catch (err) {
      if (
        isUnauthorizedOriginError(err) ||
        (err instanceof GoogleAuthError && err.code === 'config-error')
      ) {
        setCurrentOrigin(getCurrentOrigin());
        setCurrentHostname(getCurrentHostname());
        setOriginStatus(
          err instanceof GoogleAuthError && err.code === 'config-error'
            ? 'misconfigured'
            : 'unauthorized',
        );
        setGoogleError(null);
        if (!requireSuperAdmin) {
          window.setTimeout(() => {
            manualUsernameInputRef.current?.focus();
          }, 120);
        }
        return;
      }

      const msg = err instanceof Error ? err.message : 'Gagal masuk menggunakan akun Google.';
      if (requireSuperAdmin) setError(msg);
      else setGoogleError(msg);
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleManualLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setManualSuccess(null);

    if (username.trim().length < 2) {
      setError('Nama Pengguna minimal 2 karakter.');
      return;
    }
    if (pin.length < 4) {
      setError('PIN minimal 4 karakter.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await erpApi.manualAccess({
        username: username.trim(),
        pin,
      });
      onRefreshAuthStatus();
      if (res.pendingApproval || !res.token || !res.user || !res.permissions) {
        setManualSuccess(
          res.message ||
            'Akun baru berhasil dibuat dan menunggu persetujuan Admin.',
        );
        setPin('');
        return;
      }
      setStoredSession({
        id: res.user.id,
        name: res.user.name,
        email: res.user.email,
        role: res.user.roleCode === 'SUPER_ADMIN' ? 'Super Admin' : 'User',
        provider: 'manual',
      });
      onAuthenticated(res.token, res.user, res.permissions, res.recoveryKey);
    } catch (err) {
      // Offline / network fallback via local authStorage when server is unreachable
      const isNetworkOrTimeout =
        !(err instanceof ErpApiError) || err.status === 408 || err.status >= 500;
      if (isNetworkOrTimeout) {
        const localSession = loginManual(username.trim(), pin);
        if (localSession) {
          const fallbackRoleCode = localSession.role === 'Super Admin' ? 'SUPER_ADMIN' : 'USER';
          const fallbackUser: ErpUser = {
            id: localSession.id,
            name: localSession.name,
            email: localSession.email,
            employeeId: localSession.role === 'Super Admin' ? 'GA-001' : 'USR-GA',
            roleId: localSession.role === 'Super Admin' ? 'role-super-admin' : 'role-user',
            roleCode: fallbackRoleCode,
            roleName: localSession.role,
            departmentId: 'dept-ga',
            departmentName: 'General Affairs',
            divisionScope: 'Semua Bagian',
            subDivisionScope: 'Seluruh Sub-Bagian',
            status: 'Aktif',
            createdAt: new Date().toISOString(),
          };
          onAuthenticated('', fallbackUser, []);
          return;
        }
      }
      setError(err instanceof Error ? err.message : 'Gagal memproses aktivasi atau login akun.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoverSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setManualSuccess(null);

    if (recUsername.trim().length < 2) {
      setError('Nama Pengguna Super Admin baru minimal 2 karakter.');
      return;
    }
    if (recPin.length < 4) {
      setError('PIN baru minimal 4 karakter.');
      return;
    }
    if (authStatus?.superAdminClaimed && !recKey.trim()) {
      setError('Masukkan Kode Pemulihan Darurat Super Admin.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await erpApi.recoverSuperAdmin({
        username: recUsername.trim(),
        newPin: recPin,
        recoveryKey: recKey.trim() || undefined,
      });
      onRefreshAuthStatus();
      onAuthenticated(res.token, res.user, res.permissions, res.recoveryKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memulihkan akun Super Admin.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnlockDatabaseWorksheet = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (authStatus?.superAdminClaimed && !wsRecoveryKey.trim()) {
      setError('Masukkan Kode Pemulihan Darurat Super Admin atau GA_ADMIN_PASSCODE.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await erpApi.verifyRecoveryKey({
        recoveryKey: wsRecoveryKey.trim(),
      });
      onRefreshAuthStatus();
      onAuthenticated(res.token, res.user, res.permissions, undefined, 'database-worksheet');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuka Database Terhubung.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputBaseClass =
    'w-full pl-10 pr-4 py-2.5 rounded-2xl border border-[#0D3B7A]/15 bg-white/80 backdrop-blur-md text-sm text-[#0D3B7A] placeholder:text-slate-400 shadow-[inset_0_1px_3px_rgba(13,59,122,0.06)] focus:outline-none focus:bg-white focus:border-[#1D63B8] focus:ring-2 focus:ring-[#1D63B8]/20 transition-all';

  return (
    <div className="relative min-h-screen w-full overflow-hidden flex flex-col items-center justify-center px-4 py-8 text-[#0D3B7A] bg-[radial-gradient(920px_540px_at_8%_-8%,rgba(13,59,122,0.16),transparent_60%),radial-gradient(840px_520px_at_94%_8%,rgba(31,163,75,0.17),transparent_58%),radial-gradient(760px_520px_at_85%_95%,rgba(29,99,184,0.14),transparent_58%),radial-gradient(640px_420px_at_10%_88%,rgba(22,128,60,0.12),transparent_55%),linear-gradient(155deg,#F5F9FE_0%,#F2FBF6_50%,#EDF4FC_100%)]">
      {/* Subtle Ambient Frosted Orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-[#1D63B8]/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-20 h-80 w-80 rounded-full bg-[#1FA34B]/15 blur-3xl"
      />

      {/* Centered Header — Mayapada Hospital Kuningan */}
      <div className="relative z-10 w-full max-w-[520px] text-center mb-6 space-y-1.5">
        <div className="inline-flex items-center justify-center bg-white/85 backdrop-blur-xl px-4 py-2 rounded-2xl shadow-[0_10px_28px_-10px_rgba(13,59,122,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] border border-white/90 mb-1.5">
          {!logoFailed ? (
            <img
              src="/assets/aistudio/logo_mayapada_684a4f40.png"
              alt="Logo Mayapada Hospital"
              className="h-9 w-auto object-contain"
              onError={() => setLogoFailed(true)}
            />
          ) : (
            <span className="text-sm font-bold text-[#0D3B7A]">Mayapada Hospital</span>
          )}
        </div>

        <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#0D3B7A]">
          Mayapada Hospital Kuningan
        </h1>
        <p className="text-xs sm:text-[13px] font-bold tracking-wide text-[#1D63B8]">
          GA Operations
        </p>
        <p className="text-[11px] text-slate-500 leading-relaxed max-w-md mx-auto">
          {HOSPITAL_ADDRESS}
        </p>
      </div>

      {/* Single Unified iOS Glassmorphism Login Card */}
      <div className="relative z-10 w-full max-w-[520px] bg-white/75 backdrop-blur-2xl rounded-[30px] shadow-[0_24px_60px_-16px_rgba(13,59,122,0.20),0_8px_20px_-8px_rgba(22,128,60,0.10),inset_0_1px_0_rgba(255,255,255,0.96)] border border-white/90 p-6 sm:p-7 space-y-5">
        {/* Subtle Mayapada Brand Accent Hairline */}
        <div
          aria-hidden="true"
          className="absolute inset-x-10 top-0 h-[3px] rounded-b-full bg-gradient-to-r from-[#0D3B7A] via-[#1D63B8] to-[#1FA34B] opacity-85"
        />

        {recoveryTab === 'none' ? (
          <>
            {/* Bagian 1: Aktivasi Akun Google */}
            <div className="space-y-3">
              <div className="text-center space-y-1">
                <div className="inline-flex items-center justify-center gap-2">
                  <GoogleLogoIcon className="w-5 h-5 shrink-0" />
                  <h2 className="text-sm font-bold tracking-tight text-[#0D3B7A]">
                    AKTIVASI AKUN GOOGLE
                  </h2>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isOriginUnauthorized
                    ? 'Single Sign-On (SSO) Google dinonaktifkan sementara pada domain ini hingga origin didaftarkan.'
                    : 'Masuk secara instan melalui Single Sign-On (SSO) Google tanpa perlu mengisi PIN manual.'}
                </p>
              </div>

              {/* Friendly Notice when Origin / Domain is Not Registered */}
              {isOriginUnauthorized && (
                <div
                  role="status"
                  className="rounded-2xl bg-gradient-to-br from-white/90 via-[#EDF5FD]/85 to-[#EBF9F0]/80 backdrop-blur-xl border border-[#1D63B8]/25 shadow-[0_10px_28px_-12px_rgba(13,59,122,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] p-4 space-y-3 text-left"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0D3B7A]/10 text-[#0D3B7A] border border-[#0D3B7A]/15">
                      <AlertTriangle className="w-4 h-4 text-[#1D63B8]" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-xs sm:text-[13px] font-bold text-[#0D3B7A] leading-snug">
                        {originStatus === 'misconfigured'
                          ? 'Konfigurasi Google Sign-In Belum Lengkap'
                          : 'Domain Saat Ini Belum Terdaftar di Google Sign-In'}
                      </h3>
                      <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed">
                        Origin berikut belum terdaftar pada{' '}
                        <span className="font-semibold text-[#0D3B7A]">
                          Google Cloud Console (OAuth Authorized JavaScript Origins)
                        </span>{' '}
                        atau{' '}
                        <span className="font-semibold text-[#0D3B7A]">
                          Firebase Authorized Domains
                        </span>
                        . Silakan gunakan{' '}
                        <span className="font-semibold text-[#16803C]">
                          Aktivasi Akun Manual
                        </span>{' '}
                        di bawah untuk masuk selama pengembangan atau sebelum domain produksi terdaftar.
                      </p>
                    </div>
                  </div>

                  {/* Current window.location.origin Display + Copy Button */}
                  <div className="rounded-xl bg-white/85 border border-[#0D3B7A]/15 px-3 py-2 shadow-[inset_0_1px_3px_rgba(13,59,122,0.06)] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Globe className="w-3.5 h-3.5 text-[#1D63B8] shrink-0" />
                      <code className="text-[11px] font-mono font-medium text-[#0D3B7A] truncate select-all">
                        {currentOrigin || 'Origin tidak terdeteksi'}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyOrigin}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0D3B7A]/8 hover:bg-[#0D3B7A]/15 text-[#0D3B7A] text-[11px] font-semibold transition-colors cursor-pointer"
                    >
                      {copiedOrigin ? (
                        <>
                          <Check className="w-3 h-3 text-[#16803C]" />
                          <span className="text-[#16803C]">Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Salin Origin</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Short Step-by-Step Registration Guide */}
                  <div className="rounded-xl bg-white/65 border border-white/90 px-3.5 py-2.5 space-y-1.5">
                    <p className="text-[11px] font-bold text-[#0D3B7A]">
                      Panduan Singkat Mendaftarkan Origin:
                    </p>
                    <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-600 leading-relaxed">
                      <li>
                        Buka <span className="font-semibold text-[#0D3B7A]">Google Cloud Console</span> →{' '}
                        <em>APIs &amp; Services</em> → <em>Credentials</em> → pilih{' '}
                        <em>OAuth 2.0 Client ID</em>
                        {googleAuthMeta.projectId ? (
                          <span>
                            {' '}
                            (proyek <code className="px-1 py-0.5 rounded bg-[#0D3B7A]/8 text-[#0D3B7A] font-mono text-[10px]">{googleAuthMeta.projectId}</code>)
                          </span>
                        ) : null}
                        , lalu tambahkan origin di atas pada{' '}
                        <span className="font-semibold text-[#0D3B7A]">Authorized JavaScript origins</span>.
                      </li>
                      <li>
                        Buka <span className="font-semibold text-[#0D3B7A]">Firebase Console</span> →{' '}
                        <em>Authentication</em> → <em>Settings</em> →{' '}
                        <span className="font-semibold text-[#0D3B7A]">Authorized domains</span>, lalu
                        tambahkan hostname{' '}
                        <code className="px-1 py-0.5 rounded bg-[#1D63B8]/10 text-[#0D3B7A] font-mono text-[10px]">
                          {currentHostname || 'hostname-saat-ini'}
                        </code>
                        .
                      </li>
                      <li>
                        Simpan perubahan, tunggu 1–5 menit hingga propagasi selesai, lalu klik{' '}
                        <span className="font-semibold text-[#1D63B8]">Periksa Ulang</span>.
                      </li>
                    </ol>
                  </div>

                  {/* Quick Actions inside Notice */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={focusManualLogin}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#16803C] to-[#1FA34B] hover:brightness-105 text-white text-[11px] font-semibold shadow-[0_6px_14px_-4px_rgba(22,128,60,0.45)] transition-all cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                      <span>Gunakan Aktivasi Akun Manual</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void verifyOriginAuthorization(true)}
                      disabled={recheckingOrigin}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/80 hover:bg-white border border-[#0D3B7A]/15 text-[#0D3B7A] text-[11px] font-semibold transition-all disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3 h-3 text-[#1D63B8] ${recheckingOrigin ? 'animate-spin' : ''}`}
                      />
                      <span>{recheckingOrigin ? 'Memeriksa...' : 'Periksa Ulang'}</span>
                    </button>
                  </div>
                </div>
              )}

              {googleError && !isOriginUnauthorized && (
                <div className="p-3 rounded-2xl bg-red-50/90 backdrop-blur-md border border-red-200/90 text-xs text-red-700 leading-relaxed">
                  {googleError}
                </div>
              )}

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => void handleGoogleOneClickLogin()}
                  disabled={googleSubmitting || isOriginUnauthorized || isOriginChecking}
                  aria-disabled={googleSubmitting || isOriginUnauthorized || isOriginChecking}
                  className={
                    isOriginUnauthorized
                      ? 'w-full py-3 px-4 rounded-2xl bg-slate-100/75 border border-slate-200/80 text-slate-400 text-sm font-semibold flex items-center justify-center gap-3 cursor-not-allowed select-none'
                      : 'w-full py-3 px-4 rounded-2xl bg-white/90 hover:bg-white active:scale-[0.99] disabled:opacity-60 border border-[#0D3B7A]/18 text-[#0D3B7A] text-sm font-semibold transition-all shadow-[0_8px_20px_-8px_rgba(13,59,122,0.22),inset_0_1px_0_rgba(255,255,255,0.95)] hover:shadow-[0_12px_24px_-8px_rgba(29,99,184,0.28)] flex items-center justify-center gap-3 cursor-pointer'
                  }
                >
                  <GoogleLogoIcon
                    className={`w-5 h-5 shrink-0 ${isOriginUnauthorized ? 'opacity-45 grayscale' : ''}`}
                  />
                  <span>
                    {isOriginChecking
                      ? 'Memeriksa Otorisasi Domain Google...'
                      : isOriginUnauthorized
                        ? 'Google Sign-In Tidak Tersedia di Domain Ini'
                        : googleSubmitting
                          ? 'Menghubungkan ke Akun Google...'
                          : 'Masuk Sekali Klik dengan Google'}
                  </span>
                </button>
              </div>
            </div>

            {/* Pembatas */}
            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-[#0D3B7A]/12" />
              <span className="shrink mx-3 text-[11px] font-semibold uppercase tracking-wide text-[#1D63B8]/80">
                {isOriginUnauthorized ? 'opsi masuk aktif' : 'atau aktivasi akun manual'}
              </span>
              <div className="flex-grow border-t border-[#0D3B7A]/12" />
            </div>

            {/* Bagian 2: Aktivasi Akun Manual (Highlighted seamlessly as fallback when origin is unregistered) */}
            <div
              ref={manualSectionRef}
              className={
                isOriginUnauthorized
                  ? 'rounded-[24px] p-4 sm:p-5 bg-gradient-to-b from-white/95 via-[#F1FBF4]/90 to-[#EEF6FD]/90 backdrop-blur-xl border border-[#1FA34B]/45 ring-2 ring-[#1FA34B]/20 shadow-[0_14px_34px_-12px_rgba(22,128,60,0.22),inset_0_1px_0_rgba(255,255,255,0.98)] space-y-3.5 transition-all'
                  : 'space-y-3.5'
              }
            >
              <div className="text-center space-y-1.5">
                {authStatus?.firstManualSuperAdminAvailable ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1FA34B]/12 border border-[#16803C]/25 text-[11px] font-semibold text-[#16803C]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#1FA34B]" />
                    <span>Aktivasi Perdana: Akun Pertama Otomatis Super Admin</span>
                  </div>
                ) : isOriginUnauthorized ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1FA34B]/12 border border-[#16803C]/25 text-[11px] font-semibold text-[#16803C]">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#1FA34B]" />
                    <span>Rekomendasi Login Aktif (Fallback Pengembangan)</span>
                  </div>
                ) : null}
                <h2 className="text-sm font-bold text-[#0D3B7A] tracking-tight">
                  AKTIVASI AKUN MANUAL
                </h2>
                {authStatus?.firstManualSuperAdminAvailable ? (
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Masukkan Nama Pengguna &amp; PIN pilihan Anda. Akun login manual pertama akan langsung aktif masuk sebagai{' '}
                    <span className="font-semibold text-[#0D3B7A]">Super Admin</span>.
                  </p>
                ) : isOriginUnauthorized ? (
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Masuk atau aktifkan akun GA Operations langsung dengan Nama Pengguna dan PIN Anda.
                  </p>
                ) : null}
              </div>

              {error && (
                <div className="p-3 rounded-2xl bg-red-50/90 backdrop-blur-md border border-red-200/90 text-xs text-red-700">
                  {error}
                </div>
              )}

              {manualSuccess && (
                <div className="p-3.5 rounded-2xl bg-[#1FA34B]/10 backdrop-blur-md border border-[#16803C]/25 text-xs text-[#0D3B7A] space-y-1 leading-relaxed">
                  <div className="font-bold text-[#16803C]">Menunggu Persetujuan Admin</div>
                  <p>{manualSuccess}</p>
                </div>
              )}

              <form onSubmit={handleManualLogin} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="manual-username"
                    className="block text-xs font-semibold text-[#0D3B7A] mb-1.5"
                  >
                    Nama Pengguna
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#1D63B8]/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      ref={manualUsernameInputRef}
                      id="manual-username"
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Masukkan nama pengguna"
                      className={inputBaseClass}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="manual-pin"
                    className="block text-xs font-semibold text-[#0D3B7A] mb-1.5"
                  >
                    PIN
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#1D63B8]/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="manual-pin"
                      type={showPin ? 'text' : 'password'}
                      required
                      minLength={4}
                      autoComplete="current-password"
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      placeholder="••••••"
                      className={`${inputBaseClass} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((prev) => !prev)}
                      aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-[#0D3B7A] transition-colors cursor-pointer"
                    >
                      {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className={
                    isOriginUnauthorized
                      ? 'w-full py-3 px-5 rounded-2xl bg-gradient-to-r from-[#16803C] to-[#1FA34B] hover:brightness-105 active:scale-[0.99] disabled:opacity-60 text-white text-sm font-semibold transition-all shadow-[0_10px_24px_-6px_rgba(22,128,60,0.45),inset_0_1px_0_rgba(255,255,255,0.32)] flex items-center justify-center gap-2 cursor-pointer'
                      : 'w-full py-3 px-5 rounded-2xl bg-gradient-to-r from-[#0D3B7A] to-[#1D63B8] hover:brightness-105 active:scale-[0.99] disabled:opacity-60 text-white text-sm font-semibold transition-all shadow-[0_10px_24px_-6px_rgba(13,59,122,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] flex items-center justify-center gap-2 cursor-pointer'
                  }
                >
                  <span>
                    {submitting
                      ? 'Memproses...'
                      : authStatus?.firstManualSuperAdminAvailable
                        ? 'Aktifkan & Masuk sebagai Super Admin'
                        : isOriginUnauthorized
                          ? 'Masuk / Aktivasi Manual'
                          : 'Login'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="pt-1 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setManualSuccess(null);
                      setRecoveryTab('recover-account');
                    }}
                    className="text-xs font-semibold text-[#1D63B8] hover:text-[#0D3B7A] underline underline-offset-2 cursor-pointer"
                  >
                    Lupa Akun Super Admin?
                  </button>
                </div>
              </form>
            </div>
          </>
        ) : (
          <div className="space-y-4">
            <div className="text-center">
              <h2 className="text-base font-bold text-[#0D3B7A] tracking-tight">
                PEMULIHAN AKUN SUPER ADMIN
              </h2>
            </div>

            {error && (
              <div className="p-3 rounded-2xl bg-red-50/90 backdrop-blur-md border border-red-200/90 text-xs text-red-700">
                {error}
              </div>
            )}

            {/* Recovery Mode Tabs */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#0D3B7A]/8 border border-[#0D3B7A]/10 backdrop-blur-md">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setRecoveryTab('recover-account');
                }}
                className={`py-2 px-2.5 rounded-xl text-[11px] font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  recoveryTab === 'recover-account'
                    ? 'bg-white text-[#0D3B7A] shadow-sm'
                    : 'text-slate-600 hover:text-[#0D3B7A]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#1D63B8]" />
                Pulihkan Akun
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setRecoveryTab('database-worksheet');
                }}
                className={`py-2 px-2.5 rounded-xl text-[11px] font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  recoveryTab === 'database-worksheet'
                    ? 'bg-white text-[#0D3B7A] shadow-sm'
                    : 'text-slate-600 hover:text-[#0D3B7A]'
                }`}
              >
                <Database className="w-3.5 h-3.5 text-[#16803C]" />
                Database Terhubung
              </button>
            </div>

            {recoveryTab === 'recover-account' ? (
              <form onSubmit={handleRecoverSuperAdmin} className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-[#1D63B8]/8 backdrop-blur-md border border-[#1D63B8]/20 text-xs text-[#0D3B7A] leading-relaxed space-y-1">
                  {authStatus?.envAdminConfigured ? (
                    <>
                      <p className="font-semibold text-[#0D3B7A]">Panduan Masuk / Pemulihan Super Admin:</p>
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-700">
                        <li>
                          <strong>Login Manual:</strong> Nama Pengguna{' '}
                          <code className="px-1 py-0.5 rounded bg-white/80 font-mono text-[#0D3B7A]">Super Admin GA</code> atau{' '}
                          <code className="px-1 py-0.5 rounded bg-white/80 font-mono text-[#0D3B7A]">superadmin.ga@mayapada.co.id</code>{' '}
                          dengan PIN <code className="px-1 py-0.5 rounded bg-white/80 font-mono text-[#0D3B7A]">GA_ADMIN_PASSCODE</code>.
                        </li>
                        <li>
                          <strong>Atur Ulang Akun:</strong> Masukkan{' '}
                          <code className="px-1 py-0.5 rounded bg-white/80 font-mono text-[#0D3B7A]">GA_ADMIN_PASSCODE</code> atau Kode Pemulihan{' '}
                          <code className="px-1 py-0.5 rounded bg-white/80 font-mono text-[#0D3B7A]">GA-XXXXXXXX</code> di bawah.
                        </li>
                      </ul>
                    </>
                  ) : authStatus?.superAdminClaimed ? (
                    'Masukkan Kode Pemulihan Darurat Super Admin beserta Nama Pengguna dan PIN baru.'
                  ) : (
                    'Belum ada Super Admin aktif terdeteksi. Anda dapat langsung mengaktifkan akun Super Admin di bawah ini.'
                  )}
                </div>

                {authStatus?.superAdminClaimed && (
                  <div>
                    <label htmlFor="rec-key" className="block text-xs font-semibold text-[#0D3B7A] mb-1">
                      {authStatus.envAdminConfigured
                        ? 'Kode Pemulihan Darurat / GA_ADMIN_PASSCODE'
                        : 'Kode Pemulihan Darurat'}
                    </label>
                    <div className="relative">
                      <ShieldCheck className="w-4 h-4 text-[#1D63B8]/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="rec-key"
                        type="text"
                        required
                        value={recKey}
                        onChange={(e) => setRecKey(e.target.value)}
                        placeholder={authStatus.envAdminConfigured ? 'GA-XXXXXXXX atau GA_ADMIN_PASSCODE' : 'GA-XXXXXXXX'}
                        className={inputBaseClass}
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="rec-username" className="block text-xs font-semibold text-[#0D3B7A] mb-1">
                    Nama Pengguna Super Admin Baru
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#1D63B8]/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="rec-username"
                      type="text"
                      required
                      value={recUsername}
                      onChange={(e) => setRecUsername(e.target.value)}
                      placeholder="Contoh: Kepala Divisi GA"
                      className={inputBaseClass}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="rec-pin" className="block text-xs font-semibold text-[#0D3B7A] mb-1">
                    PIN Baru (min. 4)
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#1D63B8]/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="rec-pin"
                      type="password"
                      required
                      minLength={4}
                      value={recPin}
                      onChange={(e) => setRecPin(e.target.value)}
                      placeholder="••••••"
                      className={inputBaseClass}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-5 rounded-2xl bg-gradient-to-r from-[#0D3B7A] to-[#1D63B8] hover:brightness-105 disabled:opacity-60 text-white text-sm font-semibold transition-all shadow-[0_10px_24px_-6px_rgba(13,59,122,0.45)] flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{submitting ? 'Memulihkan...' : 'Pulihkan & Masuk Super Admin'}</span>
                </button>
              </form>
            ) : (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-[#1FA34B]/10 backdrop-blur-md border border-[#16803C]/25 text-xs text-[#0D3B7A] leading-relaxed space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-[#16803C]">
                    <Database className="w-4 h-4 text-[#16803C] shrink-0" />
                    <span>Akses Database Terhubung Super Admin</span>
                  </div>
                  <p className="text-[11px] text-slate-700">
                    Jika lupa password Super Admin, verifikasi identitas Anda di bawah untuk melihat seluruh tabel database, mengekspor ke Excel (.xls / .csv), membuka tautan spreadsheet, serta mengatur ulang PIN akun.
                  </p>
                </div>

                {isOriginUnauthorized && (
                  <div className="p-3 rounded-2xl bg-[#1D63B8]/8 border border-[#1D63B8]/20 text-[11px] text-[#0D3B7A] leading-relaxed">
                    Verifikasi Google dinonaktifkan karena origin{' '}
                    <code className="px-1 py-0.5 rounded bg-white/80 font-mono text-[10px]">
                      {currentOrigin}
                    </code>{' '}
                    belum terdaftar. Gunakan <strong>Kode Pemulihan Darurat</strong> di bawah.
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleGoogleOneClickLogin('database-worksheet', true)}
                  disabled={googleSubmitting || isOriginUnauthorized || isOriginChecking}
                  className={
                    isOriginUnauthorized
                      ? 'w-full py-2.5 px-4 rounded-2xl bg-slate-100/75 border border-slate-200 text-slate-400 text-xs font-semibold flex items-center justify-center gap-2.5 cursor-not-allowed'
                      : 'w-full py-2.5 px-4 rounded-2xl bg-white/90 hover:bg-white border border-[#0D3B7A]/18 text-[#0D3B7A] text-xs font-semibold transition-all shadow-sm flex items-center justify-center gap-2.5 cursor-pointer'
                  }
                >
                  <GoogleLogoIcon
                    className={`w-4 h-4 shrink-0 ${isOriginUnauthorized ? 'opacity-45 grayscale' : ''}`}
                  />
                  <span>
                    {isOriginChecking
                      ? 'Memeriksa Otorisasi Domain Google...'
                      : isOriginUnauthorized
                        ? 'Verifikasi Google Tidak Tersedia di Domain Ini'
                        : googleSubmitting
                          ? 'Memverifikasi Google Super Admin...'
                          : 'Verifikasi Google & Buka Database Terhubung'}
                  </span>
                </button>

                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t border-[#0D3B7A]/12" />
                  <span className="shrink mx-2 text-[10px] font-semibold uppercase text-slate-400">
                    atau kode pemulihan
                  </span>
                  <div className="flex-grow border-t border-[#0D3B7A]/12" />
                </div>

                <form onSubmit={handleUnlockDatabaseWorksheet} className="space-y-2.5">
                  {authStatus?.superAdminClaimed && (
                    <div>
                      <label htmlFor="ws-rec-key" className="block text-xs font-semibold text-[#0D3B7A] mb-1">
                        {authStatus.envAdminConfigured
                          ? 'Kode Pemulihan Darurat / GA_ADMIN_PASSCODE'
                          : 'Kode Pemulihan Darurat'}
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-[#1D63B8]/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          id="ws-rec-key"
                          type="text"
                          required
                          value={wsRecoveryKey}
                          onChange={(e) => setWsRecoveryKey(e.target.value)}
                          placeholder={authStatus.envAdminConfigured ? 'GA-XXXXXXXX atau GA_ADMIN_PASSCODE' : 'GA-XXXXXXXX'}
                          className={inputBaseClass}
                        />
                      </div>
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 rounded-2xl bg-gradient-to-r from-[#16803C] to-[#1FA34B] hover:brightness-105 disabled:opacity-60 text-white text-xs font-semibold transition-all shadow-[0_8px_20px_-6px_rgba(22,128,60,0.42)] flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Database className="w-4 h-4" />
                    <span>{submitting ? 'Membuka...' : 'Buka Database Terhubung'}</span>
                  </button>
                </form>
              </div>
            )}

            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setRecoveryTab('none');
                }}
                className="text-xs font-semibold text-[#1D63B8] hover:text-[#0D3B7A] cursor-pointer"
              >
                ← Kembali ke Login Manual
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Subtle Glassmorphism Footer Links */}
      <div className="relative z-10 mt-6 flex flex-wrap items-center justify-center gap-3 text-center">
        {onOpenPublicVehicleChecklist && (
          <button
            type="button"
            onClick={onOpenPublicVehicleChecklist}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-white/75 hover:bg-white/95 backdrop-blur-xl border border-[#1FA34B]/30 text-xs font-semibold text-[#16803C] shadow-[0_6px_18px_-8px_rgba(22,128,60,0.22)] transition-all cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5 text-[#1FA34B]" />
            Viewer: Ceklist Harian &amp; Kebersihan Kendaraan (Tanpa Login)
          </button>
        )}
        <button
          type="button"
          onClick={onOpenPortalFmsga}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white/60 hover:bg-white/85 backdrop-blur-xl border border-white/80 text-xs font-semibold text-[#0D3B7A]/80 hover:text-[#0D3B7A] transition-all cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[#1D63B8]" />
          Buka Portal Publik FMSGA
        </button>
      </div>
    </div>
  );
}
