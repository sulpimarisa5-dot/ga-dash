import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { AuthUser, BagianId, GaDashboardData, PelaporanRecord } from '../../types/ga';
import { ApiError, gaApi } from '../../utils/api';
import { canPerformAction, filterPelaporan } from '../../utils/gaLogic';

interface GaPelaporanSectionProps {
  data: GaDashboardData;
  authUser: AuthUser;
  token: string;
  searchQuery: string;
  selectedBagian: BagianId | 'all';
  onSelectBagian: (bagian: BagianId | 'all') => void;
  onCreated: (record: PelaporanRecord) => void;
  onUpdated: (record: PelaporanRecord) => void;
  onDeleted: (id: string) => void;
  openFormSignal?: number;
}

export function GaPelaporanSection({
  data,
  authUser,
  token,
  searchQuery,
  selectedBagian,
  onSelectBagian,
  onCreated,
  onUpdated,
  onDeleted,
  openFormSignal,
}: GaPelaporanSectionProps) {
  const [statusFilter, setStatusFilter] = useState<PelaporanRecord['status'] | 'all'>('all');
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    if (openFormSignal && openFormSignal > 0) {
      setShowForm(true);
    }
  }, [openFormSignal]);

  const [bagianInput, setBagianInput] = useState<BagianId>(
    authUser.assignedBagian !== 'all' ? authUser.assignedBagian : 'security',
  );
  const [judulInput, setJudulInput] = useState('');
  const [kategoriInput, setKategoriInput] = useState<PelaporanRecord['kategori']>('Operasional');
  const [prioritasInput, setPrioritasInput] = useState<PelaporanRecord['prioritas']>('Sedang');
  const [lokasiInput, setLokasiInput] = useState('');
  const [deskripsiInput, setDeskripsiInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isAdmin = canPerformAction(authUser.role, 'verify_pelaporan');

  const filtered = filterPelaporan(data.pelaporan, {
    bagian: selectedBagian,
    status: statusFilter,
    query: searchQuery,
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const created = await gaApi.createPelaporan(token, {
        bagian: bagianInput,
        judul: judulInput.trim(),
        kategori: kategoriInput,
        prioritas: prioritasInput,
        lokasi: lokasiInput.trim(),
        deskripsi: deskripsiInput.trim(),
      });
      onCreated(created);
      setJudulInput('');
      setLokasiInput('');
      setDeskripsiInput('');
      setShowForm(false);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Gagal mengirim laporan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (id: string, status: PelaporanRecord['status']) => {
    try {
      const updated = await gaApi.updatePelaporan(token, id, {
        status,
        catatanAdmin:
          status === 'Selesai'
            ? `Diverifikasi selesai oleh ${authUser.name}`
            : `Sedang ditindaklanjuti (${authUser.name})`,
      });
      onUpdated(updated);
    } catch {
      // ignore
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await gaApi.deletePelaporan(token, id);
      onDeleted(id);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Pelaporan Operasional per Bagian
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Pencatatan insiden, temuan lapangan, dan permintaan layanan lintas 9 Bagian GA
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter Bagian Pelaporan"
              value={selectedBagian}
              onChange={(e) => onSelectBagian(e.target.value as BagianId | 'all')}
              className="px-3 py-2 rounded-lg text-xs font-medium bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
            >
              <option value="all">Semua Bagian</option>
              {data.bagianList.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nama}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Status Pelaporan"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as PelaporanRecord['status'] | 'all')}
              className="px-3 py-2 rounded-lg text-xs font-medium bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
            >
              <option value="all">Semua Status</option>
              <option value="Menunggu Verifikasi">Menunggu Verifikasi</option>
              <option value="Dalam Proses">Dalam Proses</option>
              <option value="Selesai">Selesai</option>
            </select>

            <button
              type="button"
              onClick={() => setShowForm(!showForm)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Laporan Bagian</span>
            </button>
          </div>
        </div>

        {showForm && (
          <form
            onSubmit={handleSubmit}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Formulir Pelaporan Baru
            </h3>
            {errorMsg && (
              <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label
                  htmlFor="lap-bagian"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                >
                  Bagian
                </label>
                <select
                  id="lap-bagian"
                  value={bagianInput}
                  onChange={(e) => setBagianInput(e.target.value as BagianId)}
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                >
                  {data.bagianList.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nama}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="lap-kategori"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                >
                  Kategori
                </label>
                <select
                  id="lap-kategori"
                  value={kategoriInput}
                  onChange={(e) => setKategoriInput(e.target.value as PelaporanRecord['kategori'])}
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                >
                  <option value="Operasional">Operasional</option>
                  <option value="Insiden">Insiden</option>
                  <option value="Temuan">Temuan</option>
                  <option value="Permintaan">Permintaan</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="lap-prioritas"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                >
                  Prioritas
                </label>
                <select
                  id="lap-prioritas"
                  value={prioritasInput}
                  onChange={(e) => setPrioritasInput(e.target.value as PelaporanRecord['prioritas'])}
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                >
                  <option value="Tinggi">Tinggi</option>
                  <option value="Sedang">Sedang</option>
                  <option value="Rendah">Rendah</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="lap-lokasi"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                >
                  Lokasi
                </label>
                <input
                  id="lap-lokasi"
                  type="text"
                  required
                  value={lokasiInput}
                  onChange={(e) => setLokasiInput(e.target.value)}
                  placeholder="Contoh: Lobby Lt. 1"
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <label
                  htmlFor="lap-judul"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                >
                  Judul Laporan
                </label>
                <input
                  id="lap-judul"
                  type="text"
                  required
                  value={judulInput}
                  onChange={(e) => setJudulInput(e.target.value)}
                  placeholder="Ringkasan laporan atau temuan lapangan"
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <label
                  htmlFor="lap-deskripsi"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                >
                  Detail Kronologi / Kebutuhan
                </label>
                <textarea
                  id="lap-deskripsi"
                  rows={2}
                  value={deskripsiInput}
                  onChange={(e) => setDeskripsiInput(e.target.value)}
                  placeholder="Jelaskan kondisi aktual dan tindak lanjut yang dibutuhkan"
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white"
              >
                {submitting ? 'Mengirim...' : 'Kirim Laporan'}
              </button>
            </div>
          </form>
        )}

        {/* Reports Table / List */}
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Belum ada laporan untuk filter yang dipilih.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filtered.map((item) => {
              const bagianNama =
                data.bagianList.find((b) => b.id === item.bagian)?.nama ?? item.bagian;
              const statusClass =
                item.status === 'Selesai'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : item.status === 'Dalam Proses'
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-amber-600 dark:text-amber-400';

              return (
                <div
                  key={item.id}
                  className="py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono">{item.id}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {bagianNama}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.kategori}</span>
                      <span aria-hidden="true">·</span>
                      <span>Prioritas {item.prioritas}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{item.tanggal}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {item.judul}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {item.deskripsi || 'Tidak ada catatan tambahan.'} —{' '}
                      <span className="text-slate-500 dark:text-slate-400">
                        Lokasi: {item.lokasi} · Pelapor: {item.pelapor}
                      </span>
                    </p>
                    {item.catatanAdmin && (
                      <p className="text-xs text-sky-700 dark:text-sky-300">
                        Catatan Admin: {item.catatanAdmin}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className={`text-xs font-semibold mr-2 ${statusClass}`}>
                      {item.status}
                    </span>

                    {isAdmin && item.status !== 'Selesai' && (
                      <>
                        {item.status === 'Menunggu Verifikasi' && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(item.id, 'Dalam Proses')}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            Proses
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleStatusChange(item.id, 'Selesai')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Selesaikan</span>
                        </button>
                      </>
                    )}

                    {isAdmin && (
                      <button
                        type="button"
                        aria-label={`Hapus laporan ${item.judul}`}
                        onClick={() => handleDelete(item.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
