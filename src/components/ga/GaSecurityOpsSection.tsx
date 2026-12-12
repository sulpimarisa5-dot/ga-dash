import { Camera, Footprints, LogOut, Plus, UserCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type {
  CctvCamera,
  GaDashboardData,
  PatroliRecord,
  VisitorRecord,
} from '../../types/ga';
import { ApiError, gaApi } from '../../utils/api';

interface GaSecurityOpsSectionProps {
  data: GaDashboardData;
  token: string;
  onPatroliCreated: (record: PatroliRecord) => void;
  onVisitorCreated: (record: VisitorRecord) => void;
  onVisitorCheckedOut: (record: VisitorRecord) => void;
  onCctvUpdated: (record: CctvCamera) => void;
  requestedSubTab?: { tab: 'patroli' | 'visitor' | 'cctv'; seq: number };
}

export function GaSecurityOpsSection({
  data,
  token,
  onPatroliCreated,
  onVisitorCreated,
  onVisitorCheckedOut,
  onCctvUpdated,
  requestedSubTab,
}: GaSecurityOpsSectionProps) {
  const [subTab, setSubTab] = useState<'patroli' | 'visitor' | 'cctv'>('patroli');

  useEffect(() => {
    if (requestedSubTab) {
      setSubTab(requestedSubTab.tab);
    }
  }, [requestedSubTab]);

  // Patroli state
  const [checkpoint, setCheckpoint] = useState('');
  const [zona, setZona] = useState('Zona A (Publik)');
  const [shift, setShift] = useState<PatroliRecord['shift']>('Siang');
  const [kondisi, setKondisi] = useState<PatroliRecord['kondisi']>('Aman');
  const [temuan, setTemuan] = useState('');
  const [patroliErr, setPatroliErr] = useState<string | null>(null);

  // Visitor state
  const [visNama, setVisNama] = useState('');
  const [visInstansi, setVisInstansi] = useState('');
  const [visKeperluan, setVisKeperluan] = useState('');
  const [visTujuan, setVisTujuan] = useState('');
  const [visKartu, setVisKartu] = useState('');
  const [visitorErr, setVisitorErr] = useState<string | null>(null);

  // CCTV filter
  const [cctvFilter, setCctvFilter] = useState<'all' | CctvCamera['status']>('all');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const handlePatroliSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPatroliErr(null);
    try {
      const created = await gaApi.createPatroli(token, {
        checkpoint,
        zona,
        shift,
        kondisi,
        temuan,
      });
      onPatroliCreated(created);
      setCheckpoint('');
      setTemuan('');
    } catch (err) {
      setPatroliErr(err instanceof ApiError ? err.message : 'Gagal mencatat patroli.');
    }
  };

  const handleVisitorSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setVisitorErr(null);
    try {
      const created = await gaApi.createVisitor(token, {
        nama: visNama,
        instansi: visInstansi,
        keperluan: visKeperluan,
        tujuanUnit: visTujuan,
        nomorKartu: visKartu,
      });
      onVisitorCreated(created);
      setVisNama('');
      setVisInstansi('');
      setVisKeperluan('');
      setVisTujuan('');
      setVisKartu('');
    } catch (err) {
      setVisitorErr(err instanceof ApiError ? err.message : 'Gagal mendaftarkan visitor.');
    }
  };

  const handleCheckout = async (id: string) => {
    try {
      const updated = await gaApi.checkoutVisitor(token, id);
      onVisitorCheckedOut(updated);
    } catch {
      // ignore
    }
  };

  const handleCctvStatusToggle = async (cam: CctvCamera, nextStatus: CctvCamera['status']) => {
    try {
      const updated = await gaApi.updateCctv(token, cam.id, {
        status: nextStatus,
        catatan: `Diperbarui ke ${nextStatus} melalui Monitoring CCTV`,
      });
      onCctvUpdated(updated);
    } catch {
      // ignore
    }
  };

  const filteredCameras = data.cctv.filter(
    (c) => cctvFilter === 'all' || c.status === cctvFilter,
  );

  return (
    <div className="space-y-6">
      {/* Sub-navigation matching right side of Flowchart */}
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Operasional Lapangan: Patroli, Visitor & Monitoring CCTV
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Kendali checkpoint keamanan, registrasi tamu & vendor, serta pantauan kamera CCTV gedung
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Sub-modul Operasional Keamanan"
            className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'patroli'}
              onClick={() => setSubTab('patroli')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                subTab === 'patroli'
                  ? 'bg-white dark:bg-sky-600 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Footprints className="w-3.5 h-3.5" />
              <span>Patroli</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'visitor'}
              onClick={() => setSubTab('visitor')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                subTab === 'visitor'
                  ? 'bg-white dark:bg-sky-600 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Visitor</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'cctv'}
              onClick={() => setSubTab('cctv')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                subTab === 'cctv'
                  ? 'bg-white dark:bg-sky-600 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Monitoring CCTV</span>
            </button>
          </div>
        </div>

        {/* PATROLI VIEW */}
        {subTab === 'patroli' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handlePatroliSubmit}
              className="lg:col-span-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 h-fit"
            >
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Catat Checkpoint Patroli
              </h3>
              {patroliErr && (
                <p className="text-xs text-red-600 dark:text-red-400">{patroliErr}</p>
              )}
              <div>
                <label
                  htmlFor="ptr-cp"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                >
                  Titik Checkpoint
                </label>
                <input
                  id="ptr-cp"
                  type="text"
                  required
                  value={checkpoint}
                  onChange={(e) => setCheckpoint(e.target.value)}
                  placeholder="Contoh: CP-04 · Farmasi Lt. 1"
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="ptr-zona"
                    className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Zona
                  </label>
                  <select
                    id="ptr-zona"
                    value={zona}
                    onChange={(e) => setZona(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  >
                    <option value="Zona A (Publik)">Zona A (Publik)</option>
                    <option value="Zona B (Kritis)">Zona B (Kritis)</option>
                    <option value="Zona C (Basement)">Zona C (Basement)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="ptr-shift"
                    className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Shift
                  </label>
                  <select
                    id="ptr-shift"
                    value={shift}
                    onChange={(e) => setShift(e.target.value as PatroliRecord['shift'])}
                    className="w-full px-2.5 py-2 rounded-lg text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  >
                    <option value="Pagi">Pagi</option>
                    <option value="Siang">Siang</option>
                    <option value="Malam">Malam</option>
                  </select>
                </div>
              </div>
              <div>
                <label
                  htmlFor="ptr-kondisi"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                >
                  Kondisi
                </label>
                <select
                  id="ptr-kondisi"
                  value={kondisi}
                  onChange={(e) => setKondisi(e.target.value as PatroliRecord['kondisi'])}
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                >
                  <option value="Aman">Aman</option>
                  <option value="Perlu Tindak Lanjut">Perlu Tindak Lanjut</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="ptr-temuan"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                >
                  Catatan Patroli
                </label>
                <textarea
                  id="ptr-temuan"
                  rows={2}
                  value={temuan}
                  onChange={(e) => setTemuan(e.target.value)}
                  placeholder="Hasil pantauan di titik checkpoint"
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Simpan Log Patroli</span>
              </button>
            </form>

            <div className="lg:col-span-8 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Waktu</th>
                    <th className="py-2 pr-3 font-medium">Checkpoint & Zona</th>
                    <th className="py-2 pr-3 font-medium">Petugas</th>
                    <th className="py-2 pr-3 font-medium">Kondisi</th>
                    <th className="py-2 font-medium">Temuan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {data.patroli.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {p.waktu}
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {p.checkpoint}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {p.zona} · Shift {p.shift}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {p.petugas}
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-xs font-semibold whitespace-nowrap ${
                          p.kondisi === 'Aman'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {p.kondisi}
                      </td>
                      <td className="py-2.5 text-xs text-slate-600 dark:text-slate-300">
                        {p.temuan}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* VISITOR VIEW */}
        {subTab === 'visitor' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleVisitorSubmit}
              className="lg:col-span-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3 h-fit"
            >
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Registrasi Visitor / Vendor
              </h3>
              {visitorErr && (
                <p className="text-xs text-red-600 dark:text-red-400">{visitorErr}</p>
              )}
              <div>
                <label
                  htmlFor="vis-nama"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                >
                  Nama Tamu
                </label>
                <input
                  id="vis-nama"
                  type="text"
                  required
                  value={visNama}
                  onChange={(e) => setVisNama(e.target.value)}
                  placeholder="Nama lengkap sesuai identitas"
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="vis-instansi"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                >
                  Instansi / Perusahaan
                </label>
                <input
                  id="vis-instansi"
                  type="text"
                  required
                  value={visInstansi}
                  onChange={(e) => setVisInstansi(e.target.value)}
                  placeholder="Nama vendor / dinas / tamu"
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label
                  htmlFor="vis-keperluan"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                >
                  Keperluan
                </label>
                <input
                  id="vis-keperluan"
                  type="text"
                  required
                  value={visKeperluan}
                  onChange={(e) => setVisKeperluan(e.target.value)}
                  placeholder="Contoh: Pemeliharaan lift / audit"
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="vis-tujuan"
                    className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                  >
                    Unit Tujuan
                  </label>
                  <input
                    id="vis-tujuan"
                    type="text"
                    value={visTujuan}
                    onChange={(e) => setVisTujuan(e.target.value)}
                    placeholder="GA Lt. 2"
                    className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="vis-kartu"
                    className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                  >
                    No. Kartu Pass
                  </label>
                  <input
                    id="vis-kartu"
                    type="text"
                    value={visKartu}
                    onChange={(e) => setVisKartu(e.target.value)}
                    placeholder="V-025"
                    className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Check-in Visitor</span>
              </button>
            </form>

            <div className="lg:col-span-8 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Kartu</th>
                    <th className="py-2 pr-3 font-medium">Pengunjung & Instansi</th>
                    <th className="py-2 pr-3 font-medium">Keperluan & Tujuan</th>
                    <th className="py-2 pr-3 font-medium">Masuk / Keluar</th>
                    <th className="py-2 font-medium text-right">Status / Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {data.visitor.map((v) => (
                    <tr key={v.id}>
                      <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-sky-600 dark:text-sky-400 whitespace-nowrap">
                        {v.nomorKartu}
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{v.nama}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {v.instansi}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="text-slate-700 dark:text-slate-200">{v.keperluan}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {v.tujuanUnit}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        <div>In: {v.jamMasuk.slice(11)}</div>
                        <div>{v.jamKeluar ? `Out: ${v.jamKeluar.slice(11)}` : 'Masih di area'}</div>
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        {v.status === 'Aktif di Area' ? (
                          <button
                            type="button"
                            onClick={() => handleCheckout(v.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            <span>Check-out</span>
                          </button>
                        ) : (
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            Sudah Keluar
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* MONITORING CCTV VIEW */}
        {subTab === 'cctv' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Menampilkan {filteredCameras.length} dari {data.cctv.length} titik kamera CCTV terpantau
              </p>
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                {(['all', 'Online', 'Maintenance', 'Gangguan'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setCctvFilter(st)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                      cctvFilter === st
                        ? 'bg-white dark:bg-sky-600 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st === 'all' ? 'Semua' : st}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredCameras.map((cam) => {
                const statusTone =
                  cam.status === 'Online'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : cam.status === 'Maintenance'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-red-600 dark:text-red-400';

                return (
                  <div
                    key={cam.id}
                    className="rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800"
                  >
                    <div className="relative aspect-video bg-slate-900">
                      {!failedImages[cam.id] ? (
                        <img
                          src={cam.feedImage}
                          alt={`Pantauan ${cam.kode} - ${cam.nama}`}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [cam.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-2">
                          <Camera className="w-8 h-8" />
                          <span className="text-xs">{cam.kode} · {cam.nama}</span>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent pointer-events-none" />
                      <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2 text-white">
                        <div>
                          <p className="text-sm font-bold">
                            <span className="font-mono text-sky-300 mr-1.5">{cam.kode}</span>
                            {cam.nama}
                          </p>
                          <p className="text-xs text-slate-200">
                            {cam.zona} · {cam.lantai}
                          </p>
                        </div>
                        <span className="bg-black/65 px-2 py-0.5 rounded text-[11px] font-mono shrink-0">
                          {cam.recording ? 'REC AKTIF' : 'STANDBY'}
                        </span>
                      </div>
                    </div>

                    <div className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="text-xs space-y-0.5">
                        <div className={`font-semibold ${statusTone}`}>
                          Status: {cam.status}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {cam.catatan} · Cek: <span className="font-mono">{cam.lastChecked}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          aria-label={`Ubah status ${cam.kode}`}
                          value={cam.status ?? 'Online'}
                          onChange={(e) =>
                            handleCctvStatusToggle(cam, e.target.value as CctvCamera['status'])
                          }
                          className="px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                        >
                          <option value="Online">Online</option>
                          <option value="Maintenance">Maintenance</option>
                          <option value="Gangguan">Gangguan</option>
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
