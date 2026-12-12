import { ArrowLeft, KeyRound, Lock, Shield, UserCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { BAGIAN_LIST, type AuthStatus, type AuthUser, type BagianId, type Role } from '../types/ga';
import { ApiError, gaApi } from '../utils/api';

interface GaLoginViewProps {
  authStatus: AuthStatus | null;
  onBackToPortal: () => void;
  onAuthenticated: (token: string, user: AuthUser) => void;
  onRefreshAuthStatus: () => void;
}

export function GaLoginView({
  authStatus,
  onBackToPortal,
  onAuthenticated,
  onRefreshAuthStatus,
}: GaLoginViewProps) {
  const [selectedRole, setSelectedRole] = useState<Role>('ADMIN');
  const [userMode, setUserMode] = useState<'login' | 'register'>('login');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('admin.ga@mayapada.co.id');
  const [password, setPassword] = useState('');
  const [assignedBagian, setAssignedBagian] = useState<BagianId>('security');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const needsAdminClaim =
    selectedRole === 'ADMIN' && authStatus !== null && !authStatus.adminClaimed;

  const handleRoleSwitch = (role: Role) => {
    setSelectedRole(role);
    setErrorMsg(null);
    setPassword('');
    if (role === 'ADMIN') {
      setEmail('admin.ga@mayapada.co.id');
    } else {
      setEmail('');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (selectedRole === 'ADMIN' && needsAdminClaim) {
        const res = await gaApi.claimAdmin({
          name: name.trim() || 'Kepala Divisi GA',
          email: email.trim(),
          password,
        });
        onRefreshAuthStatus();
        onAuthenticated(res.token, res.user);
        return;
      }

      if (selectedRole === 'USER' && userMode === 'register') {
        const res = await gaApi.registerUser({
          name: name.trim(),
          email: email.trim(),
          password,
          assignedBagian,
        });
        onRefreshAuthStatus();
        onAuthenticated(res.token, res.user);
        return;
      }

      const res = await gaApi.login({
        email: email.trim(),
        password,
        role: selectedRole,
      });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Gagal menghubungi server autentikasi GA.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-4 lg:p-8 max-w-6xl mx-auto">
      <div className="mb-6">
        <button
          type="button"
          onClick={onBackToPortal}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Portal FMSGA</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Flowchart Context Panel */}
        <div className="lg:col-span-5 rounded-2xl bg-gradient-to-br from-slate-900 via-[#092340] to-[#0B1528] text-white p-6 lg:p-7 border border-slate-800 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <p className="text-xs font-medium text-sky-300">
              Divisi General Affairs · Mayapada Hospital Kuningan
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-balance leading-snug">
              Gerbang Login Akun Divisi GA
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Sesuai alur kendali operasional GA, seluruh personel wajib masuk melalui akun peran{' '}
              <span className="font-semibold text-white">ADMIN</span> atau{' '}
              <span className="font-semibold text-white">USER</span> sebelum mengakses dasbor 9 bagian.
            </p>
          </div>

          <div className="space-y-3 pt-4 border-t border-white/10">
            <p className="text-xs font-semibold text-slate-300">Struktur Akses Flowchart GA</p>
            <div className="space-y-2 text-xs text-slate-300">
              <div className="p-3 rounded-lg bg-white/5 border border-white/10">
                <span className="font-semibold text-white">9 Bagian Terkelola:</span>{' '}
                Security, Cleaning Service, Linen, Driver, Hygiene, Mortuary, Aset, Ijin, Budget
              </div>
              <div className="p-3 rounded-lg bg-white/5 border border-white/10">
                <span className="font-semibold text-white">Modul Inti:</span>{' '}
                SLA (Periode) · Pelaporan (Bagian) · Inspeksi (Daily & Weekly)
              </div>
              <div className="p-3 rounded-lg bg-white/5 border border-white/10">
                <span className="font-semibold text-white">Operasional Security:</span>{' '}
                Patroli · Visitor · Monitoring CCTV
              </div>
            </div>
          </div>
        </div>

        {/* Right Login Form */}
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-6 lg:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Masuk ke Dashboard & Portal GA
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Pilih tipe akun GA Anda untuk melanjutkan.
            </p>
          </div>

          {/* Role Switcher Tabs (ADMIN vs USER) */}
          <div
            role="tablist"
            aria-label="Pilih peran akun GA"
            className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 mb-6"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedRole === 'ADMIN'}
              onClick={() => handleRoleSwitch('ADMIN')}
              className={`py-2.5 px-3 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                selectedRole === 'ADMIN'
                  ? 'bg-white dark:bg-sky-600 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Shield className="w-4 h-4" />
              <span>ADMIN GA</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectedRole === 'USER'}
              onClick={() => handleRoleSwitch('USER')}
              className={`py-2.5 px-3 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                selectedRole === 'USER'
                  ? 'bg-white dark:bg-sky-600 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>USER / PIC Bagian</span>
            </button>
          </div>

          {/* Role Permission Note */}
          <div className="mb-5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
            {selectedRole === 'ADMIN' ? (
              needsAdminClaim ? (
                <span>
                  <strong className="text-slate-900 dark:text-white">Aktivasi Perdana Admin GA:</strong>{' '}
                  Belum ada kata sandi Admin yang didaftarkan di server. Tetapkan kata sandi Admin
                  pertama Anda untuk membuka kendali penuh 9 Bagian, SLA, Verifikasi Pelaporan, Budget,
                  dan Ijin.
                </span>
              ) : (
                <span>
                  <strong className="text-slate-900 dark:text-white">Hak Akses ADMIN:</strong> Kendali penuh
                  9 Bagian, pengaturan target SLA Periode, verifikasi Pelaporan, persetujuan Budget &
                  perizinan, serta manajemen Aset & CCTV.
                </span>
              )
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <span>
                  <strong className="text-slate-900 dark:text-white">Hak Akses USER:</strong> Input
                  Inspeksi Daily/Weekly, kirim Pelaporan Bagian, catat Patroli & Visitor, serta pantau
                  SLA & CCTV.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setUserMode(userMode === 'login' ? 'register' : 'login');
                    setErrorMsg(null);
                  }}
                  className="text-sky-600 dark:text-sky-400 font-semibold hover:underline whitespace-nowrap shrink-0 text-left"
                >
                  {userMode === 'login' ? 'Daftar Akun PIC Baru' : 'Sudah punya akun? Masuk'}
                </button>
              </div>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {(needsAdminClaim || (selectedRole === 'USER' && userMode === 'register')) && (
              <div>
                <label
                  htmlFor="ga-login-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Nama Lengkap
                </label>
                <input
                  id="ga-login-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={needsAdminClaim ? 'Contoh: Kepala Divisi GA' : 'Contoh: Rina Kartika'}
                  className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            )}

            {selectedRole === 'USER' && userMode === 'register' && (
              <div>
                <label
                  htmlFor="ga-login-bagian"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Bagian Tugas (9 Unit GA)
                </label>
                <select
                  id="ga-login-bagian"
                  value={assignedBagian}
                  onChange={(e) => setAssignedBagian(e.target.value as BagianId)}
                  className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {BAGIAN_LIST.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nama} ({b.kelompok === 'operasional' ? 'Operasional' : 'Dukungan & Aset'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="ga-login-email"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Email Akun GA
              </label>
              <input
                id="ga-login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={
                  selectedRole === 'ADMIN'
                    ? 'admin.ga@mayapada.co.id'
                    : 'pic.bagian@mayapada.co.id'
                }
                className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label
                htmlFor="ga-login-password"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {needsAdminClaim ? 'Buat Kata Sandi Admin (min. 6 karakter)' : 'Kata Sandi'}
              </label>
              <div className="relative">
                <KeyRound
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="ga-login-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white transition-colors inline-flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Memverifikasi Akun...'
                  : needsAdminClaim
                  ? 'Aktifkan & Masuk Admin GA'
                  : selectedRole === 'USER' && userMode === 'register'
                  ? 'Daftar & Masuk Akun PIC'
                  : `Masuk sebagai ${selectedRole}`}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
