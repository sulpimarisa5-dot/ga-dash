import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  DivisionOpsRecord,
  ErpMenuId,
  ErpRoleCode,
  GaBudgetRecord,
  GaDivisionKey,
  GaLicenseRecord,
  RolePermissionEntry,
} from '../../../types/erp';
import { erpApi } from '../../../utils/erpApi';
import { diffDaysFromDate, formatIdr, hasGranularModulePermission } from '../../../utils/erpLogic';
import { exportRowsToExcel } from '../../../utils/exportUtils';
import { FacilityTourHistoryPanel } from '../FacilityTourHistoryPanel';
import { OperationalChecklistPanel } from '../OperationalChecklistPanel';

interface DivisionOperationsModuleProps {
  menuId: ErpMenuId;
  onSelectMenu: (menu: ErpMenuId) => void;
  token: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
  userName: string;
  onChecklistChanged?: () => void | Promise<void>;
}

interface DivisionConfig {
  mode: 'ops' | 'perizinan' | 'budget';
  division?: GaDivisionKey;
  subModule: string;
  title: string;
  subtitle: string;
  tabs: Array<{ id: ErpMenuId; label: string }>;
}

const MENU_CONFIG: Record<string, DivisionConfig> = {
  'div-security-patrol': {
    mode: 'ops',
    division: 'security',
    subModule: 'Patroli',
    title: 'Security — Patroli',
    subtitle: 'Monitoring rotasi patroli pos keamanan dan temuan kondisi fisik area RS.',
    tabs: [
      { id: 'div-security-patrol', label: 'Patroli' },
      { id: 'div-security-visitor', label: 'Visitor' },
      { id: 'div-security-cctv', label: 'Laporan CCTV Non Terintegrasi' },
    ],
  },
  'div-security-visitor': {
    mode: 'ops',
    division: 'security',
    subModule: 'Visitor',
    title: 'Security — Visitor',
    subtitle: 'Pencatatan tamu VIP, vendor, dan peminjaman kartu identitas pengunjung.',
    tabs: [
      { id: 'div-security-patrol', label: 'Patroli' },
      { id: 'div-security-visitor', label: 'Visitor' },
      { id: 'div-security-cctv', label: 'Laporan CCTV Non Terintegrasi' },
    ],
  },
  'div-security-cctv': {
    mode: 'ops',
    division: 'security',
    subModule: 'Laporan CCTV Non Terintegrasi',
    title: 'Security — Laporan CCTV Non Terintegrasi',
    subtitle: 'Pelaporan kamera pengawas area non-terintegrasi dan tiket tindak lanjut perbaikan CCTV.',
    tabs: [
      { id: 'div-security-patrol', label: 'Patroli' },
      { id: 'div-security-visitor', label: 'Visitor' },
      { id: 'div-security-cctv', label: 'Laporan CCTV Non Terintegrasi' },
    ],
  },
  'div-cleaning-sweeping': {
    mode: 'ops',
    division: 'cleaning',
    subModule: 'Kebersihan & Sweeping',
    title: 'Cleaning Service — Kebersihan & Sweeping',
    subtitle: 'Penjadwalan sweeping area high-touch, koridor, dan deep cleaning berkala.',
    tabs: [
      { id: 'div-cleaning-sweeping', label: 'Kebersihan & Sweeping' },
      { id: 'sla', label: 'SLA Respon CS' },
      { id: 'inspection-daily', label: 'Checklist Daily & Weekly' },
    ],
  },
  'div-linen-stock': {
    mode: 'ops',
    division: 'linen',
    subModule: 'Stok Linen & Wash',
    title: 'Linen & Laundry — Stok Linen & Wash',
    subtitle: 'Pencatatan sirkulasi linen bersih, kotor, retur, dan proses pencucian.',
    tabs: [
      { id: 'div-linen-stock', label: 'Stok Linen & Wash' },
      { id: 'div-linen-damage', label: 'Kerusakan Kain' },
      { id: 'div-linen-storage', label: 'Audit Storage Linen' },
    ],
  },
  'div-linen-damage': {
    mode: 'ops',
    division: 'linen',
    subModule: 'Kerusakan Kain',
    title: 'Linen & Laundry — Kerusakan Kain',
    subtitle: 'Pelaporan linen robek, noda permanen, dan pengajuan aphkir atau penggantian.',
    tabs: [
      { id: 'div-linen-stock', label: 'Stok Linen & Wash' },
      { id: 'div-linen-damage', label: 'Kerusakan Kain' },
      { id: 'div-linen-storage', label: 'Audit Storage Linen' },
    ],
  },
  'div-linen-storage': {
    mode: 'ops',
    division: 'linen',
    subModule: 'Audit Storage Linen',
    title: 'Linen & Laundry — Audit Storage Linen',
    subtitle: 'Pemeriksaan suhu, kelembaban, dan standar penyimpanan ruang linen bersih.',
    tabs: [
      { id: 'div-linen-stock', label: 'Stok Linen & Wash' },
      { id: 'div-linen-damage', label: 'Kerusakan Kain' },
      { id: 'div-linen-storage', label: 'Audit Storage Linen' },
    ],
  },
  'div-driver-ambulance': {
    mode: 'ops',
    division: 'driver',
    subModule: 'SLA Ambulance',
    title: 'Driver & Transport — SLA Ambulance',
    subtitle: 'Pemantauan kecepatan respon dispatch darurat ambulans Mayapada Hospital Kuningan.',
    tabs: [],
  },
  'div-hygiene-b3': {
    mode: 'ops',
    division: 'hygiene',
    subModule: 'Limbah B3 & Medis',
    title: 'Hygiene — Limbah B3 & Medis',
    subtitle: 'Manifest penimbangan limbah infeksius, benda tajam, dan pengangkutan transporter resmi.',
    tabs: [
      { id: 'div-hygiene-b3', label: 'Limbah B3 & Medis' },
      { id: 'div-hygiene-pest', label: 'Pest Control & Uji Lab' },
      { id: 'div-hygiene-audit', label: 'Audit Hygiene RS' },
    ],
  },
  'div-hygiene-pest': {
    mode: 'ops',
    division: 'hygiene',
    subModule: 'Pest Control & Uji Lab',
    title: 'Hygiene — Pest Control & Uji Lab',
    subtitle: 'Pemantauan pengendalian hama, uji swab permukaan, dan kualitas udara ruangan.',
    tabs: [
      { id: 'div-hygiene-b3', label: 'Limbah B3 & Medis' },
      { id: 'div-hygiene-pest', label: 'Pest Control & Uji Lab' },
      { id: 'div-hygiene-audit', label: 'Audit Hygiene RS' },
    ],
  },
  'div-hygiene-audit': {
    mode: 'ops',
    division: 'hygiene',
    subModule: 'Audit Hygiene RS',
    title: 'Hygiene — Audit Hygiene RS',
    subtitle: 'Inspeksi berkala dapur gizi, air bersih, dan fasilitas sanitasi lingkungan RS.',
    tabs: [
      { id: 'div-hygiene-b3', label: 'Limbah B3 & Medis' },
      { id: 'div-hygiene-pest', label: 'Pest Control & Uji Lab' },
      { id: 'div-hygiene-audit', label: 'Audit Hygiene RS' },
    ],
  },
  'div-perizinan-track': {
    mode: 'perizinan',
    subModule: 'Perizinan Outsource',
    title: 'Perizinan — Perizinan Outsource',
    subtitle: 'Database dan pemantauan masa berlaku izin operasional vendor outsource, K3, listrik, B3, dan fasilitas RS.',
    tabs: [],
  },
  'div-perizinan-alarm': {
    mode: 'perizinan',
    subModule: 'Perizinan Tenant',
    title: 'Perizinan — Perizinan Tenant',
    subtitle: 'Database dan pemantauan izin operasional, kontrak, serta masa berlaku perizinan tenant Mayapada Hospital Kuningan.',
    tabs: [],
  },
  'div-perizinan-sla': {
    mode: 'perizinan',
    subModule: 'Perizinan Outsource',
    title: 'Perizinan — Perizinan Outsource',
    subtitle: 'Pelacakan target hari pengurusan perpanjangan dokumen perizinan outsource di instansi terkait.',
    tabs: [],
  },
  'div-budget-mon': {
    mode: 'budget',
    subModule: 'Alokasi vs Realisasi',
    title: 'Budget — Alokasi vs Realisasi',
    subtitle: 'Transparansi penyerapan anggaran operasional General Affairs per divisi.',
    tabs: [
      { id: 'div-budget-mon', label: 'Alokasi vs Realisasi' },
      { id: 'div-budget-rab', label: 'Pengajuan RAB Perbaikan' },
      { id: 'div-budget-verif', label: 'Verifikasi Mingguan/Bulan' },
    ],
  },
  'div-budget-rab': {
    mode: 'budget',
    subModule: 'Pengajuan RAB Perbaikan',
    title: 'Budget — Pengajuan RAB Perbaikan',
    subtitle: 'Pengajuan Rencana Anggaran Biaya perbaikan dan pengadaan sarana rumah sakit.',
    tabs: [
      { id: 'div-budget-mon', label: 'Alokasi vs Realisasi' },
      { id: 'div-budget-rab', label: 'Pengajuan RAB Perbaikan' },
      { id: 'div-budget-verif', label: 'Verifikasi Mingguan/Bulan' },
    ],
  },
  'div-budget-verif': {
    mode: 'budget',
    subModule: 'Verifikasi Mingguan/Bulan',
    title: 'Budget — Verifikasi Mingguan/Bulan',
    subtitle: 'Persetujuan pimpinan divisi terhadap pengajuan RAB dan klaim realisasi anggaran.',
    tabs: [
      { id: 'div-budget-mon', label: 'Alokasi vs Realisasi' },
      { id: 'div-budget-rab', label: 'Pengajuan RAB Perbaikan' },
      { id: 'div-budget-verif', label: 'Verifikasi Mingguan/Bulan' },
    ],
  },
};

export function DivisionOperationsModule({
  menuId,
  onSelectMenu,
  token,
  roleCode,
  permissions,
  userName,
  onChecklistChanged,
}: DivisionOperationsModuleProps) {
  const cfg = MENU_CONFIG[menuId] ?? MENU_CONFIG['div-security-patrol'];

  const checklistDivisionScope =
    cfg.mode === 'perizinan'
      ? 'Perizinan'
      : cfg.mode === 'budget'
      ? 'Budget'
      : cfg.division === 'security'
      ? 'Security'
      : cfg.division === 'cleaning'
      ? 'Cleaning Service'
      : cfg.division === 'linen'
      ? 'Linen & Laundry'
      : cfg.division === 'driver'
      ? 'Driver & Transport'
      : 'Hygiene';

  const [opsRecords, setOpsRecords] = useState<DivisionOpsRecord[]>([]);
  const [licenses, setLicenses] = useState<GaLicenseRecord[]>([]);
  const [budgets, setBudgets] = useState<GaBudgetRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Ops form state
  const [opsDate, setOpsDate] = useState('2026-12-01');
  const [opsShift, setOpsShift] = useState('Pagi');
  const [opsArea, setOpsArea] = useState('');
  const [opsTitle, setOpsTitle] = useState('');
  const [opsMetric, setOpsMetric] = useState('');
  const [opsPic, setOpsPic] = useState(userName ?? '');
  const [opsStatus, setOpsStatus] = useState<DivisionOpsRecord['status']>('Normal');
  const [opsNotes, setOpsNotes] = useState('');

  // License form state
  const [licName, setLicName] = useState('');
  const [licIssuer, setLicIssuer] = useState('');
  const [licCategory, setLicCategory] = useState('K3 & Utilitas');
  const [licIssueDate, setLicIssueDate] = useState('2026-01-01');
  const [licExpiryDate, setLicExpiryDate] = useState('2027-01-15');
  const [licPic, setLicPic] = useState(userName ?? '');
  const [licSlaDays, setLicSlaDays] = useState(30);
  const [licNotes, setLicNotes] = useState('');

  // Budget form state
  const [bdgDiv, setBdgDiv] = useState('Security');
  const [bdgPeriod, setBdgPeriod] = useState('2026-12');
  const [bdgCat, setBdgCat] = useState<GaBudgetRecord['category']>('Pengajuan RAB Perbaikan');
  const [bdgTitle, setBdgTitle] = useState('');
  const [bdgAllocated, setBdgAllocated] = useState('');
  const [bdgRealized, setBdgRealized] = useState('0');
  const [bdgNotes, setBdgNotes] = useState('');

  const permModule =
    cfg.mode === 'perizinan'
      ? 'perizinan'
      : cfg.mode === 'budget'
        ? 'budget'
        : cfg.division === 'driver'
          ? 'fleet'
          : cfg.division ?? 'division-ops';
  const permFallback = cfg.mode === 'ops' ? 'division-ops' : undefined;
  const canCreate = hasGranularModulePermission(roleCode, permissions, permModule, 'create', permFallback);
  const canEdit = hasGranularModulePermission(roleCode, permissions, permModule, 'edit', permFallback);
  const canDelete = hasGranularModulePermission(roleCode, permissions, permModule, 'delete', permFallback);
  const canApprove = hasGranularModulePermission(roleCode, permissions, permModule, 'approve', permFallback);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (cfg.mode === 'ops') {
        const res = await erpApi.getDivisionOps(token, cfg.division, cfg.subModule);
        setOpsRecords(res.records);
      } else if (cfg.mode === 'perizinan') {
        const res = await erpApi.getLicenses(token);
        setLicenses(res.records);
      } else {
        const res = await erpApi.getBudgets(token);
        setBudgets(res.records);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data modul.');
    } finally {
      setLoading(false);
    }
  }, [token, cfg.mode, cfg.division, cfg.subModule]);

  useEffect(() => {
    setFormOpen(false);
    setSearch('');
    if (menuId === 'div-perizinan-alarm') {
      setLicCategory('Perizinan Tenant');
    } else if (menuId === 'div-perizinan-track' || menuId === 'div-perizinan-sla') {
      setLicCategory('Perizinan Outsource');
    }
    loadData();
  }, [loadData, menuId]);

  const filteredOps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return opsRecords;
    return opsRecords.filter(
      (r) =>
        r.recordCode.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.area.toLowerCase().includes(q) ||
        r.pic.toLowerCase().includes(q),
    );
  }, [opsRecords, search]);

  const scopedLicenses = useMemo(() => {
    if (menuId === 'div-perizinan-alarm') {
      return licenses.filter((l) => (l.category || '').toLowerCase().includes('tenant'));
    }
    if (menuId === 'div-perizinan-track' || menuId === 'div-perizinan-sla') {
      return licenses.filter((l) => !(l.category || '').toLowerCase().includes('tenant'));
    }
    return licenses;
  }, [licenses, menuId]);

  const filteredLicenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scopedLicenses;
    return scopedLicenses.filter(
      (l) =>
        l.licenseCode.toLowerCase().includes(q) ||
        l.licenseName.toLowerCase().includes(q) ||
        l.issuer.toLowerCase().includes(q),
    );
  }, [scopedLicenses, search]);

  const filteredBudgets = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = budgets;
    if (menuId === 'div-budget-rab') {
      list = budgets.filter((b) => b.category !== 'Alokasi Rutin');
    } else if (menuId === 'div-budget-verif') {
      list = budgets.filter((b) => b.verificationStatus === 'Menunggu Verifikasi' || b.verificationStatus === 'Disetujui');
    }
    if (!q) return list;
    return list.filter(
      (b) =>
        b.budgetCode.toLowerCase().includes(q) ||
        b.divisionName.toLowerCase().includes(q) ||
        b.title.toLowerCase().includes(q),
    );
  }, [budgets, search, menuId]);

  const handleCreateOps = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpApi.createDivisionOps(token, {
        division: cfg.division,
        subModule: cfg.subModule,
        recordDate: opsDate,
        shift: opsShift,
        area: opsArea,
        title: opsTitle,
        pic: opsPic,
        metricValue: opsMetric || '-',
        status: opsStatus,
        notes: opsNotes,
      });
      setFormOpen(false);
      setOpsArea('');
      setOpsTitle('');
      setOpsMetric('');
      setOpsNotes('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan data.');
    }
  };

  const handleCreateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpApi.createLicense(token, {
        licenseName: licName,
        issuer: licIssuer,
        category: licCategory,
        issueDate: licIssueDate,
        expiryDate: licExpiryDate,
        pic: licPic,
        renewalStatus: 'Aktif',
        slaDays: Number(licSlaDays) || 30,
        notes: licNotes,
      });
      setFormOpen(false);
      setLicName('');
      setLicIssuer('');
      setLicNotes('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan dokumen perizinan.');
    }
  };

  const handleCreateBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpApi.createBudget(token, {
        divisionName: bdgDiv,
        period: bdgPeriod,
        category: bdgCat,
        title: bdgTitle,
        allocatedAmount: Number(bdgAllocated) || 0,
        realizedAmount: Number(bdgRealized) || 0,
        requester: userName,
        notes: bdgNotes,
      });
      setFormOpen(false);
      setBdgTitle('');
      setBdgAllocated('');
      setBdgRealized('0');
      setBdgNotes('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengajukan anggaran.');
    }
  };

  const totalAllocated = budgets.reduce((a, b) => a + b.allocatedAmount, 0);
  const totalRealized = budgets.reduce((a, b) => a + b.realizedAmount, 0);
  const absorptionPct = totalAllocated > 0 ? Math.round((totalRealized / totalAllocated) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">{cfg.title}</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">{cfg.subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (cfg.mode === 'ops') {
                exportRowsToExcel(
                  `divisi-${cfg.division}`,
                  cfg.title,
                  ['Kode', 'Tanggal', 'Shift', 'Area', 'Aktivitas', 'Metrik', 'PIC', 'Status'],
                  filteredOps.map((r) => ({
                    Kode: r.recordCode,
                    Tanggal: r.recordDate,
                    Shift: r.shift,
                    Area: r.area,
                    Aktivitas: r.title,
                    Metrik: r.metricValue,
                    PIC: r.pic,
                    Status: r.status,
                  })),
                );
              } else if (cfg.mode === 'perizinan') {
                exportRowsToExcel(
                  'perizinan-ga',
                  cfg.title,
                  ['Kode', 'Nama Izin', 'Instansi', 'Kategori', 'Berlaku s/d', 'Sisa Hari', 'Status'],
                  filteredLicenses.map((l) => ({
                    Kode: l.licenseCode,
                    'Nama Izin': l.licenseName,
                    Instansi: l.issuer,
                    Kategori: l.category,
                    'Berlaku s/d': l.expiryDate,
                    'Sisa Hari': diffDaysFromDate(l.expiryDate),
                    Status: l.renewalStatus,
                  })),
                );
              } else {
                exportRowsToExcel(
                  'budget-ga',
                  cfg.title,
                  ['Kode', 'Bagian', 'Periode', 'Kategori', 'Uraian', 'Alokasi', 'Realisasi', 'Status'],
                  filteredBudgets.map((b) => ({
                    Kode: b.budgetCode,
                    Bagian: b.divisionName,
                    Periode: b.period,
                    Kategori: b.category,
                    Uraian: b.title,
                    Alokasi: b.allocatedAmount,
                    Realisasi: b.realizedAmount,
                    Status: b.verificationStatus,
                  })),
                );
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-xs font-medium hover:bg-slate-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            Export Excel
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() => setFormOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              {cfg.mode === 'perizinan'
                ? 'Tambah Perizinan'
                : cfg.mode === 'budget'
                ? 'Ajukan RAB / Anggaran'
                : 'Catat Aktivitas'}
            </button>
          )}
        </div>
      </div>

      {/* Sub-module Tabs */}
      {cfg.tabs.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
          {cfg.tabs.map((tab) => {
            const active = tab.id === menuId;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectMenu(tab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-[#0B1528] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Summary KPI strip */}
      {cfg.mode === 'perizinan' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-xs text-slate-500">Total Dokumen {cfg.subModule}</div>
            <div className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-1">
              {scopedLicenses.length}
            </div>
          </div>
          <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-xs text-slate-500">Alarm H-90 / Perlu Perpanjangan</div>
            <div className="text-2xl font-bold font-mono text-amber-600 mt-1">
              {scopedLicenses.filter((l) => diffDaysFromDate(l.expiryDate) <= 90).length}
            </div>
          </div>
          <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-xs text-slate-500">Kritis (≤ 30 Hari / Kadaluarsa)</div>
            <div className="text-2xl font-bold font-mono text-red-600 mt-1">
              {scopedLicenses.filter((l) => diffDaysFromDate(l.expiryDate) <= 30).length}
            </div>
          </div>
        </div>
      )}

      {cfg.mode === 'budget' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-xs text-slate-500">Total Alokasi Anggaran</div>
            <div className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-1">
              {formatIdr(totalAllocated)}
            </div>
          </div>
          <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-xs text-slate-500">Realisasi Penyerapan ({absorptionPct}%)</div>
            <div className="text-xl font-bold font-mono text-blue-600 mt-1">
              {formatIdr(totalRealized)}
            </div>
          </div>
          <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-xs text-slate-500">Sisa Anggaran Tersedia</div>
            <div className="text-xl font-bold font-mono text-emerald-600 mt-1">
              {formatIdr(Math.max(0, totalAllocated - totalRealized))}
            </div>
          </div>
        </div>
      )}

      {/* Create Forms */}
      {formOpen && cfg.mode === 'ops' && (
        <form
          onSubmit={handleCreateOps}
          className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <div>
            <label className="block text-xs font-semibold mb-1">Tanggal</label>
            <input type="date" required value={opsDate} onChange={(e) => setOpsDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Shift</label>
            <select value={opsShift} onChange={(e) => setOpsShift(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs">
              <option value="Pagi">Pagi</option>
              <option value="Siang">Siang</option>
              <option value="Malam">Malam</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Area / Lokasi</label>
            <input type="text" required value={opsArea} onChange={(e) => setOpsArea(e.target.value)} placeholder="Contoh: Pos 02 / TPS B3 / Ruang Linen" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Hasil / Metrik</label>
            <input type="text" value={opsMetric} onChange={(e) => setOpsMetric(e.target.value)} placeholder="Contoh: 120 Kg / Skor 98 / Aman" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Judul Aktivitas / Temuan</label>
            <input type="text" required value={opsTitle} onChange={(e) => setOpsTitle(e.target.value)} placeholder={`Catatan ${cfg.subModule}...`} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">PIC / Petugas</label>
            <input type="text" value={opsPic} onChange={(e) => setOpsPic(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Status</label>
            <select value={opsStatus} onChange={(e) => setOpsStatus(e.target.value as DivisionOpsRecord['status'])} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs">
              <option value="Normal">Normal</option>
              <option value="Perlu Tindak Lanjut">Perlu Tindak Lanjut</option>
              <option value="Urgent">Urgent</option>
              <option value="Selesai">Selesai</option>
            </select>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-semibold mb-1">Keterangan</label>
            <input type="text" value={opsNotes} onChange={(e) => setOpsNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div className="flex items-end gap-2">
            <button type="submit" className="flex-1 py-2 px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold">Simpan</button>
            <button type="button" onClick={() => setFormOpen(false)} className="py-2 px-3 rounded-lg border border-slate-300 text-xs">Batal</button>
          </div>
        </form>
      )}

      {formOpen && cfg.mode === 'perizinan' && (
        <form
          onSubmit={handleCreateLicense}
          className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Nama Dokumen Perizinan</label>
            <input type="text" required value={licName} onChange={(e) => setLicName(e.target.value)} placeholder="Contoh: Izin Operasional Lift & Eskalator" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Instansi Penerbit</label>
            <input type="text" required value={licIssuer} onChange={(e) => setLicIssuer(e.target.value)} placeholder="Disnaker / DLH / DPMPTSP" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Kategori</label>
            <input type="text" value={licCategory} onChange={(e) => setLicCategory(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Tanggal Terbit</label>
            <input type="date" value={licIssueDate} onChange={(e) => setLicIssueDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Berlaku Sampai</label>
            <input type="date" required value={licExpiryDate} onChange={(e) => setLicExpiryDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Target SLA Pengurusan (Hari)</label>
            <input type="number" min={1} value={licSlaDays} onChange={(e) => setLicSlaDays(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">PIC</label>
            <input type="text" value={licPic} onChange={(e) => setLicPic(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-semibold mb-1">Catatan</label>
            <input type="text" value={licNotes} onChange={(e) => setLicNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div className="flex items-end gap-2">
            <button type="submit" className="flex-1 py-2 px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold">Simpan Izin</button>
            <button type="button" onClick={() => setFormOpen(false)} className="py-2 px-3 rounded-lg border border-slate-300 text-xs">Batal</button>
          </div>
        </form>
      )}

      {formOpen && cfg.mode === 'budget' && (
        <form
          onSubmit={handleCreateBudget}
          className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <div>
            <label className="block text-xs font-semibold mb-1">Bagian / Divisi GA</label>
            <input type="text" required value={bdgDiv} onChange={(e) => setBdgDiv(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Periode</label>
            <input type="text" required value={bdgPeriod} onChange={(e) => setBdgPeriod(e.target.value)} placeholder="2026-12 / 2026-Q4" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Kategori</label>
            <select value={bdgCat} onChange={(e) => setBdgCat(e.target.value as GaBudgetRecord['category'])} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs">
              <option value="Alokasi Rutin">Alokasi Rutin</option>
              <option value="Pengajuan RAB Perbaikan">Pengajuan RAB Perbaikan</option>
              <option value="Pengadaan Sarana">Pengadaan Sarana</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Nominal Alokasi / RAB (Rp)</label>
            <input type="number" min={0} required value={bdgAllocated} onChange={(e) => setBdgAllocated(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">Uraian Pengajuan / Anggaran</label>
            <input type="text" required value={bdgTitle} onChange={(e) => setBdgTitle(e.target.value)} placeholder="Uraian pekerjaan atau pengadaan..." className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Realisasi Awal (Rp)</label>
            <input type="number" min={0} value={bdgRealized} onChange={(e) => setBdgRealized(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Catatan</label>
            <input type="text" value={bdgNotes} onChange={(e) => setBdgNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="py-2 px-3 rounded-lg border border-slate-300 text-xs">Batal</button>
            <button type="submit" className="py-2 px-4 rounded-lg bg-blue-600 text-white text-xs font-semibold">Simpan Pengajuan</button>
          </div>
        </form>
      )}

      {/* Search bar */}
      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari kode, nama, area, atau PIC..."
          className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-xs"
        />
      </div>

      {/* Data Tables */}
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">Memuat data operasional...</div>
        ) : cfg.mode === 'ops' ? (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-semibold">Kode & Tanggal</th>
                <th className="px-4 py-3 font-semibold">Area & Shift</th>
                <th className="px-4 py-3 font-semibold">Aktivitas / Temuan</th>
                <th className="px-4 py-3 font-semibold">Metrik</th>
                <th className="px-4 py-3 font-semibold">PIC</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredOps.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Belum ada catatan untuk {cfg.subModule}. Klik "Catat Aktivitas" untuk menambahkan.
                  </td>
                </tr>
              ) : (
                filteredOps.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-blue-600">{r.recordCode}</div>
                      <div className="text-[11px] font-mono text-slate-400">{r.recordDate}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">{r.area}</div>
                      <div className="text-[11px] text-slate-500">Shift {r.shift}</div>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <div className="font-semibold text-slate-800 dark:text-slate-100">{r.title}</div>
                      {r.notes && <div className="text-[11px] text-slate-500 truncate">{r.notes}</div>}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold">{r.metricValue}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{r.pic}</td>
                    <td className="px-4 py-3">
                      {canEdit ? (
                        <select
                          value={r.status ?? 'Normal'}
                          onChange={async (e) => {
                            await erpApi.updateDivisionOps(token, r.id, { status: e.target.value });
                            await loadData();
                          }}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] font-semibold"
                        >
                          <option value="Normal">Normal</option>
                          <option value="Perlu Tindak Lanjut">Perlu Tindak Lanjut</option>
                          <option value="Urgent">Urgent</option>
                          <option value="Selesai">Selesai</option>
                        </select>
                      ) : (
                        <span className="font-semibold">{r.status}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canDelete && (
                        <button
                          type="button"
                          onClick={async () => {
                            await erpApi.deleteDivisionOps(token, r.id);
                            await loadData();
                          }}
                          className="p-1.5 rounded text-red-600 hover:bg-red-50"
                          title="Hapus"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : cfg.mode === 'perizinan' ? (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-semibold">Kode & Kategori</th>
                <th className="px-4 py-3 font-semibold">Nama Izin & Instansi</th>
                <th className="px-4 py-3 font-semibold">Berlaku s/d</th>
                <th className="px-4 py-3 font-semibold">Sisa Hari / Alarm</th>
                <th className="px-4 py-3 font-semibold">SLA & PIC</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredLicenses.map((l) => {
                const daysLeft = diffDaysFromDate(l.expiryDate);
                return (
                  <tr key={l.id}>
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-blue-600">{l.licenseCode}</div>
                      <div className="text-[11px] text-slate-500">{l.category}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{l.licenseName}</div>
                      <div className="text-[11px] text-slate-500">{l.issuer}</div>
                    </td>
                    <td className="px-4 py-3 font-mono">{l.expiryDate}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-bold ${
                          daysLeft <= 30
                            ? 'text-red-600'
                            : daysLeft <= 90
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                        }`}
                      >
                        {daysLeft <= 30 && <AlertTriangle className="w-3.5 h-3.5" />}
                        {daysLeft} hari
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-[11px]">Target SLA: {l.slaDays} hari</div>
                      <div className="text-[11px] text-slate-500">{l.pic}</div>
                    </td>
                    <td className="px-4 py-3">
                      {canEdit ? (
                        <select
                          value={l.renewalStatus ?? 'Aktif'}
                          onChange={async (e) => {
                            await erpApi.updateLicense(token, l.id, { renewalStatus: e.target.value });
                            await loadData();
                          }}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] font-semibold"
                        >
                          <option value="Aktif">Aktif</option>
                          <option value="Proses Perpanjangan">Proses Perpanjangan</option>
                          <option value="Menunggu Verifikasi">Menunggu Verifikasi</option>
                          <option value="Kadaluarsa">Kadaluarsa</option>
                        </select>
                      ) : (
                        <span className="font-semibold">{l.renewalStatus}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canDelete && (
                        <button
                          type="button"
                          onClick={async () => {
                            await erpApi.deleteLicense(token, l.id);
                            await loadData();
                          }}
                          className="p-1.5 rounded text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-semibold">Kode & Periode</th>
                <th className="px-4 py-3 font-semibold">Bagian & Uraian</th>
                <th className="px-4 py-3 font-semibold text-right">Alokasi</th>
                <th className="px-4 py-3 font-semibold text-right">Realisasi</th>
                <th className="px-4 py-3 font-semibold">Verifikasi</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredBudgets.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3">
                    <div className="font-mono font-semibold text-blue-600">{b.budgetCode}</div>
                    <div className="text-[11px] font-mono text-slate-500">{b.period} · {b.category}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-white">{b.divisionName}</div>
                    <div className="text-[11px] text-slate-500">{b.title}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold">{formatIdr(b.allocatedAmount)}</td>
                  <td className="px-4 py-3 text-right font-mono text-blue-600 font-semibold">{formatIdr(b.realizedAmount)}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                        b.verificationStatus === 'Disetujui'
                          ? 'bg-emerald-50 text-emerald-700'
                          : b.verificationStatus === 'Ditolak'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {b.verificationStatus === 'Disetujui' && <CheckCircle2 className="w-3 h-3" />}
                      {b.verificationStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1">
                    {canApprove && b.verificationStatus !== 'Disetujui' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await erpApi.updateBudget(token, b.id, { verificationStatus: 'Disetujui' });
                          await loadData();
                        }}
                        className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold"
                      >
                        Setujui
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={async () => {
                          await erpApi.deleteBudget(token, b.id);
                          await loadData();
                        }}
                        className="p-1.5 rounded text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {cfg.mode !== 'budget' && (
        <OperationalChecklistPanel
          token={token}
          userName={userName}
          roleCode={roleCode}
          divisionScope={checklistDivisionScope}
          subDivisionScope={cfg.subModule}
          showDriverCategories={cfg.division === 'driver'}
          canCreate={canCreate}
          canEdit={canEdit || (roleCode === 'USER' && canCreate)}
          onChanged={onChecklistChanged}
        />
      )}

      {cfg.mode === 'ops' && (
        <FacilityTourHistoryPanel
          token={token}
          divisionFilter={checklistDivisionScope}
          userName={userName}
          title={`Riwayat Penyelesaian Facility Tour — ${checklistDivisionScope}`}
        />
      )}
    </div>
  );
}
