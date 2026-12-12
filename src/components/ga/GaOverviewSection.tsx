import {
  ArrowRight,
  Building2,
  CalendarCheck,
  Camera,
  ClipboardCheck,
  FileText,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { useState } from 'react';
import type { AuthUser, BagianId, GaDashboardData } from '../../types/ga';
import { calculateBudgetSummary, calculateSlaSummary, formatRupiah } from '../../utils/gaLogic';

type RoutinePeriod = 'Harian' | 'Mingguan' | 'Bulanan' | 'Insidental & Tahunan';

interface RoutineGroup {
  unitTitle: string;
  bagianId: BagianId;
  meta: string;
  tasks: string[];
  targetTab: GaTabId;
}

const AKREDITASI_ROUTINES: Record<RoutinePeriod, RoutineGroup[]> = {
  Harian: [
    {
      unitTitle: 'HK · Kebersihan (Daily + Periodik)',
      bagianId: 'cleaning',
      meta: 'Pagi: Lt. 1, 2, 3, 9 · Middle: Lt. B, 5, 6, 7, 8, 10 & Outdoor',
      targetTab: 'inspeksi',
      tasks: [
        'Cek kebersihan harian (Daily + Periodik) & laporan per lantai',
        'Cek kebersihan peralatan Cleaning Service (CS)',
        'Pengecekan kebersihan kendaraan (Mobil + Motor + Ambulans)',
        'Pemakaian tisu hand towel + roll & sabun hand soap',
      ],
    },
    {
      unitTitle: 'Linen · Operasional Harian',
      bagianId: 'linen',
      meta: 'Sirkulasi Ruang Rawat & Laundry',
      targetTab: 'inspeksi',
      tasks: [
        'Retur + Hutang linen ruangan',
        'Rekap pencucian linen harian',
        'Pencucian gorden sesuai jadwal',
        'Pencucian sarung troli sesuai jadwal',
      ],
    },
    {
      unitTitle: 'Parkir & Driver · Harian',
      bagianId: 'driver',
      meta: 'Armada 6 Mobil + 2 Motor · Pos Parkir',
      targetTab: 'inspeksi',
      tasks: [
        'Parkir: Rekap Operasional (uang & keluar-masuk) → validasi',
        'Driver: Ceklis kendaraan operasional (6 mobil + 2 motor)',
        'Driver: Pengaturan pergerakan & jadwal driver',
      ],
    },
    {
      unitTitle: 'Asset · Penerimaan & Mutasi',
      bagianId: 'aset',
      meta: 'Inventarisasi Barang Masuk',
      targetTab: 'aset-budget',
      tasks: [
        'Penerimaan + pencatatan barang masuk + tagging barcode',
        'Pencatatan perpindahan / mutasi asset antar unit',
      ],
    },
  ],
  Mingguan: [
    {
      unitTitle: 'HK · Kebersihan & Hygiene Mingguan',
      bagianId: 'hygiene',
      meta: 'Jadwal Minggu ke-2 & ke-4 · Morgan Troli',
      targetTab: 'inspeksi',
      tasks: [
        'Service Hoffmen (Minggu ke-2 & Minggu ke-4)',
        'Pembersihan kulkas seluruh area unit',
        'Pengecekan kelengkapan isi Morgan troli',
      ],
    },
    {
      unitTitle: 'Parkir · Audit Mingguan',
      bagianId: 'security',
      meta: 'Rekonsiliasi Kartu & Free Parkir',
      targetTab: 'inspeksi',
      tasks: [
        'Cek bukti free parkir dengan log sistem free parkir',
        'Audit kartu parkir ke buku registrasi',
      ],
    },
    {
      unitTitle: 'Driver · BBM/Tol & Cuci Armada',
      bagianId: 'driver',
      meta: 'Frekuensi 2 Kali Seminggu',
      targetTab: 'inspeksi',
      tasks: [
        'Realisasi pengisian saldo RFID + Flazz (2 kali seminggu)',
        'Monitoring pencucian & kebersihan kendaraan operasional',
      ],
    },
  ],
  Bulanan: [
    {
      unitTitle: 'HK · Kebersihan Akhir Bulan',
      bagianId: 'cleaning',
      meta: 'Realisasi & Serah Terima Chemical',
      targetTab: 'inspeksi',
      tasks: [
        'Jadwal pembersihan kendaraan + realisasi',
        'Pembersihan dispenser unit & mendampingi penerimaan chemical',
        'Laporan checklist kebersihan & laporan bulanan GA',
      ],
    },
    {
      unitTitle: 'Linen · Stock Opname & Tagihan',
      bagianId: 'linen',
      meta: 'BA SO Linen & Verifikasi Vendor',
      targetTab: 'inspeksi',
      tasks: [
        'Jadwal & realisasi pencucian gorden serta sarung troli',
        'Stock Opname (SO) Linen, BA SO Linen & BA Pemutihan / Tagihan SO',
        'Cek Tagihan Linen vendor bulanan',
      ],
    },
    {
      unitTitle: 'Parkir, Driver & Mortuary · Akhir Bulan',
      bagianId: 'mortuary',
      meta: 'Asset: Monitoring Odoo · Mortuary: Rekap',
      targetTab: 'inspeksi',
      tasks: [
        'Parkir: Ceklis fasilitas parkir, cek invoice, BA Pemakaian & kehilangan, Laporan parkir + PJK',
        'Driver: Pengajuan service kendaraan, jadwal ceklis & laporan pemakaian kendaraan',
        'Mortuary: Rekap data mortuary & dokumentasi · Asset: Monitoring Odoo & Monitoring Asset',
      ],
    },
  ],
  'Insidental & Tahunan': [
    {
      unitTitle: 'Parkir · Manajemen Member (Optional)',
      bagianId: 'security',
      meta: 'Mutasi Karyawan & Dokter',
      targetTab: 'security-ops',
      tasks: [
        'Non-aktifkan member parkir karyawan & dokter yang keluar',
        'Daftarkan member parkir baru sesuai pengajuan HR/Komite Medik',
      ],
    },
    {
      unitTitle: 'Driver · Service Temuan & Legalitas (Optional)',
      bagianId: 'driver',
      meta: 'Pajak · GPS · Uji KIR',
      targetTab: 'pelaporan',
      tasks: [
        'Pengajuan service temuan + Berita Acara (BA) + realisasi + monitoring',
        'Pengajuan perpanjangan Pajak STNK + GPS + Uji KIR kendaraan',
      ],
    },
    {
      unitTitle: 'Mortuary & Asset · APD & SO Tahunan',
      bagianId: 'aset',
      meta: 'Audit APD & SO Asset 1 Tahun Sekali',
      targetTab: 'aset-budget',
      tasks: [
        'Mortuary (Optional): Laporan ceklis kelengkapan APD petugas',
        'Asset (Tahunan): Stock Opname (SO) Asset seluruh rumah sakit 1 tahun sekali',
      ],
    },
  ],
};

export type GaTabId = 'overview' | 'sla' | 'pelaporan' | 'inspeksi' | 'security-ops' | 'aset-budget';

interface GaOverviewSectionProps {
  data: GaDashboardData;
  authUser: AuthUser;
  selectedBagian: BagianId | 'all';
  onSelectBagian: (bagian: BagianId | 'all') => void;
  onSwitchTab: (tab: GaTabId) => void;
}

export function GaOverviewSection({
  data,
  authUser,
  selectedBagian,
  onSelectBagian,
  onSwitchTab,
}: GaOverviewSectionProps) {
  const slaSummary = calculateSlaSummary(data.sla, 'all', selectedBagian);
  const openReports = data.pelaporan.filter(
    (p) =>
      p.status !== 'Selesai' &&
      (selectedBagian === 'all' || p.bagian === selectedBagian),
  ).length;
  const filteredInspeksi = data.inspeksi.filter(
    (i) => selectedBagian === 'all' || i.bagian === selectedBagian,
  );
  const avgInspeksi =
    filteredInspeksi.length > 0
      ? Math.round(filteredInspeksi.reduce((a, b) => a + b.skor, 0) / filteredInspeksi.length)
      : 0;
  const cctvOnline = data.cctv.filter((c) => c.status === 'Online').length;
  const activeVisitors = data.visitor.filter((v) => v.status === 'Aktif di Area').length;
  const budgetSummary = calculateBudgetSummary(data.budget);

  const [routineTab, setRoutineTab] = useState<RoutinePeriod>('Harian');

  const operasionalUnits = data.bagianList.filter((b) => b.kelompok === 'operasional');
  const dukunganUnits = data.bagianList.filter((b) => b.kelompok === 'dukungan');

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Capaian SLA Rata-rata</span>
            <TrendingUp className="w-4 h-4 text-sky-500" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
            {slaSummary.rataRataCapaian}%
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {slaSummary.tercapai} dari {slaSummary.total} indikator memenuhi target
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Pelaporan Terbuka</span>
            <FileText className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
            {openReports}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Menunggu verifikasi atau dalam tindak lanjut
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Skor Inspeksi (Daily, Weekly & Bulanan)</span>
            <ClipboardCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
            {avgInspeksi}%
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Dari {filteredInspeksi.length} log inspeksi tercatat
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>CCTV & Visitor Aktif</span>
            <Camera className="w-4 h-4 text-sky-500" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
            {cctvOnline}/{data.cctv.length} · {activeVisitors} Tamu
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Serapan budget GA: {budgetSummary.persentaseSerapan}% ({formatRupiah(budgetSummary.totalRealisasi)})
          </p>
        </div>
      </div>

      {/* Flowchart Quick Action Strip */}
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Alur Modul Utama Divisi GA
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pilih modul operasional sesuai peran akun Anda ({authUser.role})
            </p>
          </div>
          {selectedBagian !== 'all' && (
            <button
              type="button"
              onClick={() => onSelectBagian('all')}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline self-start sm:self-auto"
            >
              Tampilkan Semua 9 Bagian
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onSwitchTab('sla')}
            className="text-left p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 hover:border-sky-500/60 transition-colors group"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900 dark:text-white">SLA → Periode</span>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-sky-500 transition-colors" />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              Pantau capaian SLA vendor & unit per periode bulanan/triwulan.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onSwitchTab('pelaporan')}
            className="text-left p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 hover:border-sky-500/60 transition-colors group"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900 dark:text-white">Pelaporan → Bagian</span>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-sky-500 transition-colors" />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              Kirim & verifikasi laporan insiden, temuan, atau permintaan tiap bagian.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onSwitchTab('inspeksi')}
            className="text-left p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 hover:border-sky-500/60 transition-colors group"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Inspeksi → Daily, Weekly & Bulanan
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-sky-500 transition-colors" />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              Jalankan daftar periksa harian dan mingguan dengan skor otomatis.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onSwitchTab('security-ops')}
            className="text-left p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 hover:border-sky-500/60 transition-colors group"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Patroli · Visitor · CCTV
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-sky-500 transition-colors" />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              Kontrol checkpoint patroli, buku tamu visitor, dan monitoring kamera CCTV.
            </p>
          </button>
        </div>
      </div>

      {/* 9 Bagian Directory matching Flowchart Groups */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Bagian Operasional Lapangan (5 Unit)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Security, Cleaning Service, Linen, Driver, dan Hygiene
              </p>
            </div>
            <ShieldAlert className="w-4 h-4 text-amber-500" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {operasionalUnits.map((unit) => {
              const isSelected = selectedBagian === unit.id;
              const unitReports = data.pelaporan.filter(
                (p) => p.bagian === unit.id && p.status !== 'Selesai',
              ).length;
              return (
                <button
                  key={unit.id}
                  type="button"
                  onClick={() => {
                    onSelectBagian(isSelected ? 'all' : unit.id);
                    if (unit.id === 'security') {
                      onSwitchTab('security-ops');
                    }
                  }}
                  className={`text-left p-4 rounded-xl border transition-colors ${
                    isSelected
                      ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-400 dark:border-amber-600'
                      : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {unit.nama}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-amber-700 dark:text-amber-300">
                      {unitReports} aktif
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 line-clamp-2">
                    {unit.ringkasan}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
                    {unit.pic} · {unit.shiftAktif}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Bagian Dukungan, Legal & Aset (4 Unit)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mortuary, Aset, Ijin, dan Budget
              </p>
            </div>
            <Building2 className="w-4 h-4 text-sky-500" />
          </div>

          <div className="space-y-3">
            {dukunganUnits.map((unit) => {
              const isSelected = selectedBagian === unit.id;
              return (
                <button
                  key={unit.id}
                  type="button"
                  onClick={() => {
                    onSelectBagian(isSelected ? 'all' : unit.id);
                    if (unit.id === 'aset' || unit.id === 'ijin' || unit.id === 'budget') {
                      onSwitchTab('aset-budget');
                    }
                  }}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                    isSelected
                      ? 'bg-sky-50 dark:bg-sky-950/30 border-sky-400 dark:border-sky-600'
                      : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {unit.nama}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-sky-600 dark:text-sky-400">
                      {unit.shiftAktif}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{unit.ringkasan}</p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Matriks Program Akreditasi & Tugas Rutin GA (Whiteboard Schedule) */}
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <CalendarCheck className="w-4 h-4 text-sky-500 shrink-0" />
              <span>Matriks Program Akreditasi & Tugas Rutin HK–GA</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Rencana kerja HK Kebersihan, Asset, Linen, Parkir, Driver & Mortuary (Shift Pagi Lt. 1, 2, 3, 9 · Middle Lt. B, 5–8, 10 & Outdoor)
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Periode Tugas Akreditasi GA"
            className="inline-flex flex-wrap items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 self-start"
          >
            {(['Harian', 'Mingguan', 'Bulanan', 'Insidental & Tahunan'] as const).map((period) => (
              <button
                key={period}
                type="button"
                role="tab"
                aria-selected={routineTab === period}
                onClick={() => setRoutineTab(period)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  routineTab === period
                    ? 'bg-white dark:bg-sky-600 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {period}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {AKREDITASI_ROUTINES[routineTab].map((group) => (
            <div
              key={group.unitTitle}
              className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {group.unitTitle}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {group.meta}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectBagian(group.bagianId);
                      onSwitchTab(group.targetTab);
                    }}
                    className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline shrink-0"
                  >
                    Buka Modul →
                  </button>
                </div>

                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 border-t border-slate-200 dark:border-slate-800 pt-2.5">
                  {group.tasks.map((task) => (
                    <li key={task} className="flex items-start gap-2">
                      <span className="text-sky-500 font-bold shrink-0">·</span>
                      <span>{task}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
