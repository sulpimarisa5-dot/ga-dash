import {
  ArrowLeft,
  ArrowRight,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  QrCode,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useState } from 'react';
import type { ErpAuthStatus, ErpMenuId, ErpUser, RolePermissionEntry } from '../../types/erp';
import { erpApi } from '../../utils/erpApi';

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

export function ErpLoginView({
  authStatus,
  onAuthenticated,
  onOpenPortalFmsga,
  onOpenPublicVehicleChecklist,
  onRefreshAuthStatus,
}: ErpLoginViewProps) {
  const [logoFailed, setLogoFailed] = useState(false);

  // Manual Login state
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
      onAuthenticated(res.token, res.user, res.permissions, res.recoveryKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses login akun.');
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
      <div className="relative z-10 w-full max-w-[460px] text-center mb-6 space-y-1.5">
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

      {/* Single Unified iOS Glassmorphism Manual Login Card */}
      <div className="relative z-10 w-full max-w-[460px] bg-white/75 backdrop-blur-2xl rounded-[30px] shadow-[0_24px_60px_-16px_rgba(13,59,122,0.20),0_8px_20px_-8px_rgba(22,128,60,0.10),inset_0_1px_0_rgba(255,255,255,0.96)] border border-white/90 p-6 sm:p-7 space-y-5">
        {/* Subtle Mayapada Brand Accent Hairline */}
        <div
          aria-hidden="true"
          className="absolute inset-x-10 top-0 h-[3px] rounded-b-full bg-gradient-to-r from-[#0D3B7A] via-[#1D63B8] to-[#1FA34B] opacity-85"
        />

        {recoveryTab === 'none' ? (
          <div className="space-y-4">
            <div className="text-center space-y-1.5">
              {authStatus?.firstManualSuperAdminAvailable ? (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1FA34B]/12 border border-[#16803C]/25 text-[11px] font-semibold text-[#16803C]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#1FA34B]" />
                  <span>Aktivasi Perdana: Akun Pertama Otomatis Super Admin</span>
                </div>
              ) : null}
              <h2 className="text-base font-bold text-[#0D3B7A] tracking-tight">
                LOGIN AKUN MANUAL
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                {authStatus?.firstManualSuperAdminAvailable
                  ? 'Masukkan Nama Pengguna & PIN pilihan Anda. Akun login manual pertama akan langsung aktif sebagai Super Admin.'
                  : 'Masuk ke GA Operations menggunakan Nama Pengguna dan PIN Anda.'}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-2xl bg-red-50/90 backdrop-blur-md border border-red-200/90 text-xs text-red-700"
              >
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
                    id="manual-username"
                    type="text"
                    required
                    autoFocus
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
                className="w-full py-3 px-5 rounded-2xl bg-gradient-to-r from-[#0D3B7A] to-[#1D63B8] hover:brightness-105 active:scale-[0.99] disabled:opacity-60 text-white text-sm font-semibold transition-all shadow-[0_10px_24px_-6px_rgba(13,59,122,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {submitting
                    ? 'Memproses...'
                    : authStatus?.firstManualSuperAdminAvailable
                      ? 'Aktifkan & Masuk sebagai Super Admin'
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
        ) : (
          <div className="space-y-4">
            <div className="text-center">
              <h2 className="text-base font-bold text-[#0D3B7A] tracking-tight">
                PEMULIHAN AKUN SUPER ADMIN
              </h2>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-2xl bg-red-50/90 backdrop-blur-md border border-red-200/90 text-xs text-red-700"
              >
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
                    Jika lupa PIN Super Admin, masukkan Kode Pemulihan Darurat di bawah untuk melihat seluruh tabel database, mengekspor ke Excel (.xls / .csv), membuka tautan spreadsheet, serta mengatur ulang PIN akun.
                  </p>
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
