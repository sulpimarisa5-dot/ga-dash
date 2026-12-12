import { Check, ClipboardList, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type {
  AuthUser,
  BagianId,
  GaDashboardData,
  InspeksiCheckItem,
  InspeksiRecord,
} from '../../types/ga';
import { ApiError, gaApi } from '../../utils/api';
import { computeInspectionScore } from '../../utils/gaLogic';

interface GaInspeksiSectionProps {
  data: GaDashboardData;
  authUser: AuthUser;
  token: string;
  selectedBagian: BagianId | 'all';
  onSelectBagian: (bagian: BagianId | 'all') => void;
  onCreated: (record: InspeksiRecord) => void;
  openFormSignal?: number;
}

type InspeksiFreq = 'Daily' | 'Weekly' | 'Bulanan';

const BAGIAN_CHECKLISTS: Partial<Record<BagianId, Record<InspeksiFreq, string[]>>> = {
  cleaning: {
    Daily: [
      'Cek kebersihan harian (Daily + Periodik) lantai Pagi (Lt. 1, 2, 3, 9) & Middle (Lt. B, 5, 6, 7, 8, 10 & Outdoor)',
      'Cek kebersihan peralatan Cleaning Service (CS)',
      'Pengecekan kebersihan kendaraan (Mobil + Motor + Ambulans)',
      'Pemakaian tisu hand towel + tisu roll',
      'Pemakaian sabun hand soap',
    ],
    Weekly: [
      'Service Hoffmen (Minggu ke-2 & Minggu ke-4)',
      'Pembersihan kulkas area unit',
      'Pengecekan kelengkapan isi Morgan troli',
    ],
    Bulanan: [
      'Jadwal pembersihan kendaraan + realisasi',
      'Pembersihan dispenser air minum unit',
      'Mendampingi penerimaan chemical gudang',
      'Rekap laporan checklist kebersihan bulanan',
    ],
  },
  hygiene: {
    Daily: [
      'Cek kebersihan harian (Daily + Periodik) area gizi, pantry & ruang kritis',
      'Cek kebersihan peralatan sanitasi & disinfektan',
      'Pemakaian tisu hand towel, tisu roll & hand soap',
    ],
    Weekly: [
      'Service Hoffmen (Minggu ke-2 & Minggu ke-4)',
      'Pembersihan kulkas & kontrol suhu penyimpanan',
      'Pengecekan kelengkapan isi Morgan troli',
    ],
    Bulanan: [
      'Pembersihan dispenser seluruh lantai',
      'Mendampingi penerimaan chemical pest & sanitasi',
      'Laporan checklist kebersihan & audit hama bulanan',
    ],
  },
  linen: {
    Daily: [
      'Retur + Hutang linen ruang rawat inap & IGD',
      'Rekap pencucian linen harian',
      'Pencucian gorden sesuai jadwal',
      'Pencucian sarung troli sesuai jadwal',
    ],
    Weekly: [
      'Rekonsiliasi mingguan retur, hutang, dan stok linen bersih',
      'Evaluasi realisasi pencucian gorden & sarung troli mingguan',
    ],
    Bulanan: [
      'Jadwal & realisasi pencucian gorden bulanan',
      'Jadwal & realisasi pencucian sarung troli bulanan',
      'Stock Opname (SO) Linen',
      'BA SO Linen & BA Pemutihan / Tagihan SO',
      'Cek Tagihan Linen vendor',
    ],
  },
  driver: {
    Daily: [
      'Rekap Kendaraan Operasional (6 mobil + 2 motor)',
      'Ceklis kebersihan & kesiapan kendaraan operasional',
      'Pengaturan pergerakan & penugasan driver',
    ],
    Weekly: [
      'Realisasi pengisian saldo RFID + Flazz (2 kali seminggu)',
      'Monitoring pencucian & kondisi fisik kendaraan',
    ],
    Bulanan: [
      'Pengajuan service berkala kendaraan & temuan + BA',
      'Jadwal ceklis kendaraan akhir bulan',
      'Laporan pemakaian kendaraan operasional',
      'Monitoring Pajak, GPS & KIR kendaraan',
    ],
  },
  security: {
    Daily: [
      'Rekap Operasional Parkir (uang & keluar-masuk) + validasi',
      'Kelengkapan personel, atribut seragam, dan HT petugas shift',
      'Fungsi barrier gate & pembaca kartu akses area RS',
      'Kesiapan jalur evakuasi bebas hambatan',
    ],
    Weekly: [
      'Cek bukti free parkir dengan log sistem free parkir',
      'Audit kartu parkir & akses ke buku registrasi',
      'Non-aktifkan member keluar & daftarkan member karyawan/dokter baru',
    ],
    Bulanan: [
      'Ceklis fasilitas area parkir',
      'Cek invoice vendor parkir',
      'BA Pemakaian & kehilangan kartu/tiket',
      'Laporan parkir bulanan + PJK',
    ],
  },
  aset: {
    Daily: [
      'Penerimaan + pencatatan barang masuk + tagging barcode',
      'Pencatatan perpindahan / mutasi asset antar unit',
    ],
    Weekly: [
      'Verifikasi dokumen penerimaan barang & tagging mingguan',
      'Audit kesesuaian lokasi asset berpindah',
    ],
    Bulanan: [
      'Monitoring Odoo (sinkronisasi data aset)',
      'Monitoring Asset bulanan & persiapan SO Asset (1 tahun sekali)',
    ],
  },
  mortuary: {
    Daily: [
      'Suhu Chiller 1–3 stabil pada 2°C – 4°C',
      'Kesiapan ruang pemulasaraan & log serah terima jenazah',
    ],
    Weekly: [
      'Laporan ceklis APD petugas mortuary',
      'Audit kebersihan chiller & ketersediaan cairan disinfektan',
    ],
    Bulanan: [
      'Rekap data mortuary & dokumentasi akhir bulan',
      'Evaluasi kesiapan sarana kamar jenazah & bel darurat',
    ],
  },
};

const DEFAULT_CHECKLISTS: Record<InspeksiFreq, string[]> = {
  Daily: [
    'Rekap Kendaraan Operasional',
    'Kebersihan, kerapian, dan akses bebas hambatan di zona utama',
    'Kesiapan peralatan kerja serta log mutasi serah terima',
    'Pemenuhan standar keselamatan kerja & jalur evakuasi',
  ],
  Weekly: [
    'Audit menyeluruh kesesuaian SOP & catatan operasional mingguan',
    'Pengecekan kondisi fisik perangkat pendukung & kalibrasi',
    'Evaluasi stok bahan habis pakai / perlengkapan cadangan',
    'Kepatuhan dokumentasi perizinan, label aset, dan tindak lanjut temuan',
  ],
  Bulanan: [
    'Evaluasi realisasi jadwal pemeliharaan & kebersihan bulanan',
    'Rekonsiliasi dokumen berita acara (BA), tagihan, dan invoice vendor',
    'Audit kelengkapan pencatatan sistem & dokumentasi akreditasi GA',
  ],
};

function getChecklistTemplate(bagian: BagianId, freq: InspeksiFreq): InspeksiCheckItem[] {
  const list = BAGIAN_CHECKLISTS[bagian]?.[freq] ?? DEFAULT_CHECKLISTS[freq];
  return list.map((item) => ({ item, passed: true }));
}

export function GaInspeksiSection({
  data,
  authUser,
  token,
  selectedBagian,
  onSelectBagian,
  onCreated,
  openFormSignal,
}: GaInspeksiSectionProps) {
  const initialBagian: BagianId =
    authUser.assignedBagian !== 'all' ? authUser.assignedBagian : 'security';
  const [frekuensiTab, setFrekuensiTab] = useState<InspeksiFreq>('Daily');
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    if (openFormSignal && openFormSignal > 0) {
      setShowForm(true);
    }
  }, [openFormSignal]);

  const [bagianInput, setBagianInput] = useState<BagianId>(initialBagian);
  const [areaInput, setAreaInput] = useState('');
  const [items, setItems] = useState<InspeksiCheckItem[]>(
    DEFAULT_CHECKLISTS.Daily.map((item) => ({ item, passed: true })),
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFrequencySwitch = (freq: InspeksiFreq) => {
    setFrekuensiTab(freq);
    setItems(getChecklistTemplate(bagianInput, freq));
  };

  const handleBagianInputChange = (nextBagian: BagianId) => {
    setBagianInput(nextBagian);
    setItems(getChecklistTemplate(nextBagian, frekuensiTab));
  };

  const toggleItem = (idx: number) => {
    setItems((prev) =>
      prev.map((entry, i) => (i === idx ? { ...entry, passed: !entry.passed } : entry)),
    );
  };

  const updateNote = (idx: number, note: string) => {
    setItems((prev) =>
      prev.map((entry, i) => (i === idx ? { ...entry, note } : entry)),
    );
  };

  const previewScore = computeInspectionScore(items);

  const filteredInspeksi = data.inspeksi.filter((row) => {
    const matchFreq = row.frekuensi === frekuensiTab;
    const matchBagian = selectedBagian === 'all' || row.bagian === selectedBagian;
    return matchFreq && matchBagian;
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const created = await gaApi.createInspeksi(token, {
        bagian: bagianInput,
        frekuensi: frekuensiTab,
        area: areaInput.trim(),
        checklist: items,
      });
      onCreated(created);
      setAreaInput('');
      setShowForm(false);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Gagal menyimpan inspeksi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Inspeksi Operasional & Akreditasi (Daily, Weekly & Bulanan)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Daftar periksa HK Kebersihan, Asset, Linen, Parkir, Driver & Mortuary sesuai standar akreditasi GA
            </p>
          </div>

          <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
            {/* Daily | Weekly | Bulanan Segmented Control */}
            <div
              role="tablist"
              aria-label="Frekuensi Inspeksi"
              className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0"
            >
              {(['Daily', 'Weekly', 'Bulanan'] as const).map((freq) => (
                <button
                  key={freq}
                  type="button"
                  role="tab"
                  aria-selected={frekuensiTab === freq}
                  onClick={() => handleFrequencySwitch(freq)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    frekuensiTab === freq
                      ? 'bg-white dark:bg-sky-600 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Inspeksi {freq}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter Bagian Inspeksi"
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

            <button
              type="button"
              onClick={() => setShowForm(!showForm)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Isi Inspeksi {frekuensiTab}</span>
            </button>
          </div>
        </div>

        {showForm && (
          <form
            onSubmit={handleSubmit}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Checklist Inspeksi {frekuensiTab}
              </h3>
              <div className="text-xs font-mono tabular-nums">
                Skor Estimasi:{' '}
                <span className="font-bold text-sky-600 dark:text-sky-400">
                  {previewScore.skor}% ({previewScore.status})
                </span>
              </div>
            </div>

            {errorMsg && (
              <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="ins-bagian"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                >
                  Bagian
                </label>
                <select
                  id="ins-bagian"
                  value={bagianInput}
                  onChange={(e) => handleBagianInputChange(e.target.value as BagianId)}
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
                  htmlFor="ins-area"
                  className="block text-xs text-slate-600 dark:text-slate-300 mb-1"
                >
                  Area / Zona Inspeksi
                </label>
                <input
                  id="ins-area"
                  type="text"
                  required
                  value={areaInput}
                  onChange={(e) => setAreaInput(e.target.value)}
                  placeholder="Contoh: Lobby Utama & Akses IGD Lt. 1"
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              {items.map((check, idx) => (
                <div
                  key={check.item}
                  className="p-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-slate-800 dark:text-slate-200">{check.item}</span>
                    <button
                      type="button"
                      onClick={() => toggleItem(idx)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold shrink-0 transition-colors ${
                        check.passed
                          ? 'bg-emerald-600 text-white'
                          : 'bg-red-600 text-white'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{check.passed ? 'Sesuai' : 'Temuan'}</span>
                    </button>
                  </div>
                  {!check.passed && (
                    <input
                      type="text"
                      value={check.note ?? ''}
                      onChange={(e) => updateNote(idx, e.target.value)}
                      placeholder="Catatan temuan untuk poin ini..."
                      className="w-full px-2.5 py-1.5 rounded text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                  )}
                </div>
              ))}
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
                {submitting ? 'Menyimpan...' : `Simpan Hasil Inspeksi ${frekuensiTab}`}
              </button>
            </div>
          </form>
        )}

        {/* Inspection History */}
        {filteredInspeksi.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Belum ada catatan inspeksi {frekuensiTab} untuk bagian yang dipilih.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredInspeksi.map((ins) => {
              const bagianNama =
                data.bagianList.find((b) => b.id === ins.bagian)?.nama ?? ins.bagian;
              const tone =
                ins.status === 'Memenuhi'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : ins.status === 'Perlu Perhatian'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-red-600 dark:text-red-400';

              return (
                <div
                  key={ins.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {ins.frekuensi} · {bagianNama} ·{' '}
                        <span className="font-mono tabular-nums">{ins.tanggal}</span>
                      </p>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 flex items-center gap-1.5">
                        <ClipboardList className="w-4 h-4 text-sky-500 shrink-0" />
                        <span>{ins.area}</span>
                      </h3>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {ins.skor}%
                      </p>
                      <p className={`text-[11px] font-semibold ${tone}`}>{ins.status}</p>
                    </div>
                  </div>

                  <ul className="space-y-1.5 text-xs">
                    {ins.checklist.map((item) => (
                      <li
                        key={item.item}
                        className="flex items-start justify-between gap-2 text-slate-600 dark:text-slate-300"
                      >
                        <span>{item.item}</span>
                        <span
                          className={`font-semibold shrink-0 ${
                            item.passed
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {item.passed ? 'OK' : 'Temuan'}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
                    Petugas: {ins.petugas}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
