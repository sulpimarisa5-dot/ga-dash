import { CheckCircle2, Download, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  DepartmentRecord,
  ErpRoleCode,
  InspectionRecord,
  MasterItemRecord,
  RolePermissionEntry,
  SlaRecord,
} from '../../../types/erp';
import { erpApi } from '../../../utils/erpApi';
import { calculateSlaCompliance, hasModulePermission, SLA_SIX_UNITS } from '../../../utils/erpLogic';
import { exportRowsToExcel } from '../../../utils/exportUtils';
import { OperationalChecklistPanel } from '../OperationalChecklistPanel';

const DEFAULT_DAILY_CHECKLIST = [
  'Kebersihan lantai Pagi (Lt. 1, 2, 3, 9) & Middle (Lt. B, 5-8, 10, Outdoor)',
  'Kebersihan peralatan Cleaning Service & stok tisu/hand soap',
  'Ceklis kendaraan operasional (6 mobil + 2 motor + ambulans)',
  'Retur + hutang linen & pencucian gorden sesuai jadwal',
];

const DEFAULT_WEEKLY_CHECKLIST = [
  'Service Hoffmen (Minggu ke-2 & ke-4) & pembersihan kulkas',
  'Kelengkapan isi Morgan troli & peralatan sanitasi',
  'Cek bukti free parkir & audit kartu ke buku registrasi',
  'Realisasi saldo RFID + Flazz (2x seminggu) & cuci armada',
];

interface SlaInspectionModuleProps {
  mode: 'sla' | 'Daily' | 'Weekly';
  onSwitchMode: (m: 'sla' | 'Daily' | 'Weekly') => void;
  token: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
  userName: string;
  departments: DepartmentRecord[];
  masterItems: MasterItemRecord[];
  onChecklistChanged?: () => void | Promise<void>;
}

export function SlaInspectionModule({
  mode,
  onSwitchMode,
  token,
  roleCode,
  permissions,
  userName,
  departments,
  masterItems,
  onChecklistChanged,
}: SlaInspectionModuleProps) {
  const [slas, setSlas] = useState<SlaRecord[]>([]);
  const [inspections, setInspections] = useState<InspectionRecord[]>([]);
  const [openSla, setOpenSla] = useState(false);
  const [openInsp, setOpenInsp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unitFilter, setUnitFilter] = useState<string>('ALL');

  // SLA form
  const [slaCat, setSlaCat] = useState<string>(SLA_SIX_UNITS[0]);
  const [slaDeptId, setSlaDeptId] = useState('');
  const [slaReqDate, setSlaReqDate] = useState('2026-11-30');
  const [slaTargetDate, setSlaTargetDate] = useState('2026-12-01');
  const [slaPic, setSlaPic] = useState(userName ?? '');
  const [slaNotes, setSlaNotes] = useState('');

  // Inspection form
  const [inspDate, setInspDate] = useState('2026-11-30');
  const [inspector, setInspector] = useState(userName ?? '');
  const [inspLocation, setInspLocation] = useState('Gedung Utama & Basement');
  const [inspFindings, setInspFindings] = useState('');
  const [inspAction, setInspAction] = useState('');
  const [inspPic, setInspPic] = useState(userName ?? '');
  const [inspDue, setInspDue] = useState('2026-12-02');
  const [inspChecks, setInspChecks] = useState<boolean[]>([true, true, true, true]);

  const canCreateSla = hasModulePermission(roleCode, permissions, 'sla', 'create');
  const canEditSla = hasModulePermission(roleCode, permissions, 'sla', 'edit');
  const canCreateInsp = hasModulePermission(roleCode, permissions, 'inspections', 'create');
  const canEditInsp = hasModulePermission(roleCode, permissions, 'inspections', 'edit');

  const slaCategories = masterItems.filter((m) => m.categoryType === 'sla_category');

  const load = useCallback(async () => {
    try {
      const [sRes, iRes] = await Promise.all([
        hasModulePermission(roleCode, permissions, 'sla', 'view') ? erpApi.getSla(token) : Promise.resolve({ records: [] }),
        hasModulePermission(roleCode, permissions, 'inspections', 'view') ? erpApi.getInspections(token) : Promise.resolve({ records: [] }),
      ]);
      setSlas(sRes.records);
      setInspections(iRes.records);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data SLA & Inspeksi.');
    }
  }, [token, roleCode, permissions]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!slaDeptId && departments[0]) setSlaDeptId(departments[0].id);
  }, [departments, slaDeptId]);

  const filteredSlas = useMemo(() => {
    const allowedUnits = new Set(SLA_SIX_UNITS.map((u) => u.toLowerCase()));
    const scopedSlas = slas.filter((s) => allowedUnits.has((s.category || '').trim().toLowerCase()));
    const base = scopedSlas.length > 0 ? scopedSlas : slas;
    if (unitFilter === 'ALL') return base;
    return base.filter(
      (s) =>
        (s.category || '').toLowerCase() === unitFilter.toLowerCase() ||
        (s.departmentName || '').toLowerCase().includes(unitFilter.toLowerCase()),
    );
  }, [slas, unitFilter]);

  const unitSummaries = useMemo(() => {
    return SLA_SIX_UNITS.map((unit) => {
      const rows = slas.filter(
        (s) =>
          (s.category || '').toLowerCase() === unit.toLowerCase() ||
          (s.departmentName || '').toLowerCase().includes(unit.toLowerCase()),
      );
      return { unit, ...calculateSlaCompliance(rows) };
    });
  }, [slas]);

  const slaMetrics = useMemo(() => calculateSlaCompliance(filteredSlas), [filteredSlas]);
  const activeChecklist = mode === 'Weekly' ? DEFAULT_WEEKLY_CHECKLIST : DEFAULT_DAILY_CHECKLIST;
  const filteredInsp = useMemo(
    () => inspections.filter((i) => i.inspectionType === (mode === 'Weekly' ? 'Weekly' : 'Daily')),
    [inspections, mode],
  );

  const handleCreateSla = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpApi.createSla(token, {
        category: slaCat,
        departmentId: slaDeptId,
        requestDate: slaReqDate,
        targetDate: slaTargetDate,
        responsiblePerson: slaPic,
        notes: slaNotes,
      });
      setOpenSla(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat SLA.');
    }
  };

  const handleCompleteSla = async (id: string) => {
    try {
      await erpApi.updateSla(token, id, { actualDate: '2026-11-30' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyelesaikan SLA.');
    }
  };

  const handleCreateInsp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpApi.createInspection(token, {
        inspectionType: mode === 'Weekly' ? 'Weekly' : 'Daily',
        inspectionDate: inspDate,
        inspector,
        location: inspLocation,
        checklist: activeChecklist.map((item, idx) => ({ item, passed: inspChecks[idx] ?? true })),
        findings: inspFindings,
        correctiveAction: inspAction,
        pic: inspPic,
        dueDate: inspDue,
      });
      setOpenInsp(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan inspeksi.');
    }
  };

  const handleCloseInsp = async (id: string) => {
    try {
      await erpApi.updateInspection(token, id, { status: 'Closed' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menutup inspeksi.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {mode === 'sla' ? 'Service Level Agreement (SLA)' : `${mode} Inspection GA`}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pemantauan pencapaian target SLA layanan operasional serta inspeksi harian & mingguan.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (mode === 'sla') {
                exportRowsToExcel(
                  'Laporan-SLA-GA',
                  'Laporan Kepatuhan SLA 6 Unit Divisi GA',
                  ['Kode SLA', 'Unit SLA', 'Departemen', 'Tgl Permintaan', 'Target', 'Aktual', 'PIC', 'Status'],
                  filteredSlas.map((s) => ({
                    'Kode SLA': s.slaCode,
                    'Unit SLA': s.category,
                    Departemen: s.departmentName,
                    'Tgl Permintaan': s.requestDate,
                    Target: s.targetDate,
                    Aktual: s.actualDate ?? '-',
                    PIC: s.responsiblePerson,
                    Status: s.status,
                  })),
                  { generatedBy: userName },
                );
              } else {
                exportRowsToExcel(
                  `Laporan-Inspeksi-${mode}`,
                  `Laporan ${mode} Inspection Divisi GA`,
                  ['Kode', 'Tanggal', 'Inspektor', 'Lokasi', 'Temuan', 'Skor (%)', 'PIC', 'Status'],
                  filteredInsp.map((i) => ({
                    Kode: i.inspectionCode,
                    Tanggal: i.inspectionDate,
                    Inspektor: i.inspector,
                    Lokasi: i.location,
                    Temuan: i.findings,
                    'Skor (%)': i.score,
                    PIC: i.pic,
                    Status: i.status,
                  })),
                  { generatedBy: userName },
                );
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>

          {mode === 'sla' && canCreateSla && (
            <button
              type="button"
              onClick={() => setOpenSla(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah SLA
            </button>
          )}
          {mode !== 'sla' && canCreateInsp && (
            <button
              type="button"
              onClick={() => {
                setInspChecks(activeChecklist.map(() => true));
                setOpenInsp(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Catat {mode} Inspection
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'sla', label: 'SLA Monitoring' },
          { id: 'Daily', label: 'Daily Inspection' },
          { id: 'Weekly', label: 'Weekly Inspection' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onSwitchMode(t.id as typeof mode)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              mode === t.id ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {mode === 'sla' ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Kepatuhan SLA</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#0077B6] mt-1">{slaMetrics.percentage}%</div>
            </div>
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Tercapai</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#00A859] mt-1">{slaMetrics.achieved}</div>
            </div>
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Terlewat</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-red-600 mt-1">{slaMetrics.missed}</div>
            </div>
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Menunggu</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-1">{slaMetrics.pending}</div>
            </div>
          </div>

          {/* 6 Unit SLA Breakdown & Filter */}
          <div className="glass-raised rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Unit Pemantauan SLA (6 Unit Operasional GA)
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setUnitFilter('ALL')}
                  className={`px-3 py-1 rounded-xl text-xs font-semibold transition-all ${
                    unitFilter === 'ALL'
                      ? 'glass-pill-active'
                      : 'glass-sunken text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Semua (6 Unit)
                </button>
                {SLA_SIX_UNITS.map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => setUnitFilter(unit)}
                    className={`px-3 py-1 rounded-xl text-xs font-semibold transition-all ${
                      unitFilter === unit
                        ? 'glass-pill-active'
                        : 'glass-sunken text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {unitSummaries.map((u) => {
                const selected = unitFilter === u.unit;
                return (
                  <button
                    key={u.unit}
                    type="button"
                    onClick={() => setUnitFilter(selected ? 'ALL' : u.unit)}
                    className={`text-left p-3 rounded-xl transition-all ${
                      selected
                        ? 'glass-pill-active'
                        : 'glass-sunken hover:bg-white/70 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className={`text-[11px] font-bold truncate ${selected ? 'text-white' : 'text-slate-900 dark:text-white'}`}>
                      {u.unit}
                    </div>
                    <div className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${selected ? 'text-white' : 'text-[#0077B6] dark:text-sky-400'}`}>
                      {u.total > 0 ? `${u.percentage}%` : '-'}
                    </div>
                    <div className={`text-[10px] ${selected ? 'text-white/85' : 'text-slate-500 dark:text-slate-400'}`}>
                      {u.total} SLA · {u.achieved} Tercapai
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="glass-raised rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 font-semibold">Kode SLA</th>
                  <th className="px-4 py-3 font-semibold">Unit SLA &amp; Departemen</th>
                  <th className="px-4 py-3 font-semibold">Permintaan / Target</th>
                  <th className="px-4 py-3 font-semibold">Aktual Selesai</th>
                  <th className="px-4 py-3 font-semibold">PIC</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredSlas.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      Belum ada data SLA untuk unit yang dipilih.
                    </td>
                  </tr>
                ) : (
                  filteredSlas.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-mono font-semibold text-[#0077B6] dark:text-sky-400">{s.slaCode}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{s.category}</div>
                        <div className="text-[11px] text-slate-500">{s.departmentName}</div>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">{s.requestDate} → {s.targetDate}</td>
                      <td className="px-4 py-3 font-mono tabular-nums">{s.actualDate ?? '-'}</td>
                      <td className="px-4 py-3">{s.responsiblePerson}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          s.status === 'Tercapai' ? 'bg-emerald-50 text-emerald-700' :
                          s.status === 'Terlewat' ? 'bg-red-50 text-red-700' :
                          'bg-amber-50 text-amber-700'
                        }`}>
                          {s.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canEditSla && !s.actualDate && (
                          <button
                            type="button"
                            onClick={() => handleCompleteSla(s.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 text-[11px] font-semibold"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Selesaikan
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-semibold">Kode & Tanggal</th>
                <th className="px-4 py-3 font-semibold">Lokasi & Inspektor</th>
                <th className="px-4 py-3 font-semibold">Skor Kepatuhan</th>
                <th className="px-4 py-3 font-semibold">Temuan & Tindakan</th>
                <th className="px-4 py-3 font-semibold">PIC / Batas</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredInsp.map((ins) => (
                <tr key={ins.id}>
                  <td className="px-4 py-3 font-mono">
                    <div className="font-semibold text-blue-600">{ins.inspectionCode}</div>
                    <div className="text-[11px] text-slate-500">{ins.inspectionDate}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-white">{ins.location}</div>
                    <div className="text-[11px] text-slate-500">Inspektor: {ins.inspector}</div>
                  </td>
                  <td className="px-4 py-3 font-mono font-bold text-blue-600">{ins.score}%</td>
                  <td className="px-4 py-3 max-w-xs">
                    <div>{ins.findings || 'Nihil'}</div>
                    {ins.correctiveAction && <div className="text-[11px] text-slate-500">Aksi: {ins.correctiveAction}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <div>{ins.pic}</div>
                    <div className="text-[11px] font-mono text-slate-500">{ins.dueDate}</div>
                  </td>
                  <td className="px-4 py-3 font-semibold">{ins.status}</td>
                  <td className="px-4 py-3 text-right">
                    {canEditInsp && ins.status !== 'Closed' && (
                      <button
                        type="button"
                        onClick={() => handleCloseInsp(ins.id)}
                        className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 text-[11px] font-semibold"
                      >
                        Tutup
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* SLA Create Modal */}
      {openSla && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleCreateSla} className="w-full max-w-md rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Catat Target SLA Baru</h2>
            <div>
              <label className="block text-xs font-semibold mb-1">Unit SLA</label>
              <select value={slaCat} onChange={(e) => setSlaCat(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                {SLA_SIX_UNITS.map((unit) => (
                  <option key={unit} value={unit}>{unit}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Departemen</label>
              <select value={slaDeptId} onChange={(e) => setSlaDeptId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Tgl Permintaan</label>
                <input type="date" value={slaReqDate} onChange={(e) => setSlaReqDate(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Target Selesai</label>
                <input type="date" value={slaTargetDate} onChange={(e) => setSlaTargetDate(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Penanggung Jawab</label>
              <input type="text" value={slaPic} onChange={(e) => setSlaPic(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Catatan</label>
              <input type="text" value={slaNotes} onChange={(e) => setSlaNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpenSla(false)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Simpan SLA</button>
            </div>
          </form>
        </div>
      )}

      {/* Inspection Create Modal */}
      {openInsp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleCreateInsp} className="w-full max-w-lg rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3 max-h-[90vh] overflow-y-auto">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Input {mode} Inspection</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Tanggal Inspeksi</label>
                <input type="date" value={inspDate} onChange={(e) => setInspDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Inspektor</label>
                <input type="text" value={inspector} onChange={(e) => setInspector(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Lokasi Inspeksi</label>
              <input type="text" required value={inspLocation} onChange={(e) => setInspLocation(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Checklist ({mode})</label>
              <div className="space-y-1.5 rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                {activeChecklist.map((item, idx) => (
                  <label key={item} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={inspChecks[idx] ?? true}
                      onChange={(e) => {
                        const c = [...inspChecks];
                        c[idx] = e.target.checked;
                        setInspChecks(c);
                      }}
                    />
                    <span>{item}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Temuan</label>
              <input type="text" value={inspFindings} onChange={(e) => setInspFindings(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-semibold mb-1">Tindakan Perbaikan</label>
                <input type="text" value={inspAction} onChange={(e) => setInspAction(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Batas Waktu</label>
                <input type="date" value={inspDue} onChange={(e) => setInspDue(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">PIC</label>
              <input type="text" value={inspPic} onChange={(e) => setInspPic(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpenInsp(false)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Simpan Inspeksi</button>
            </div>
          </form>
        </div>
      )}
      <OperationalChecklistPanel
        token={token}
        userName={userName}
        roleCode={roleCode}
        divisionScope="SLA"
        subDivisionScope={mode === 'sla' ? 'Rekap SLA' : `${mode} Inspection`}
        canCreate={mode === 'sla' ? canCreateSla : canCreateInsp}
        canEdit={
          (mode === 'sla' ? canEditSla : canEditInsp) ||
          (roleCode === 'USER' && (mode === 'sla' ? canCreateSla : canCreateInsp))
        }
        onChanged={onChecklistChanged}
      />
    </div>
  );
}
