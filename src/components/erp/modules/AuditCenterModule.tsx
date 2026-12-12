import { CheckCircle2, ClipboardList, Download, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AuditRecord, AuditType, ErpRoleCode, RolePermissionEntry } from '../../../types/erp';
import { erpApi } from '../../../utils/erpApi';
import { calculateAuditSummary, hasModulePermission } from '../../../utils/erpLogic';
import { exportRowsToExcel } from '../../../utils/exportUtils';
import { OperationalChecklistPanel } from '../OperationalChecklistPanel';

const AUDIT_CHECKLIST_DEFAULTS: Record<AuditType, string[]> = {
  'Parking Audit': [
    'Rekonsiliasi transaksi sistem gate',
    'Rekonsiliasi pendapatan kotor & bersih',
    'Rekonsiliasi settlement harian',
    'Verifikasi kartu member & free parkir',
    'Kepatuhan SOP petugas pos parkir',
    'Kelengkapan laporan shift',
    'Verifikasi bukti lampiran / struk',
  ],
  'Registration Audit': [
    'Kelengkapan formulir registrasi',
    'Verifikasi identitas pemohon (KTP/ID Pegawai)',
    'Verifikasi nomor seri kartu fisik',
    'Verifikasi persetujuan atasan / GA',
    'Verifikasi tanggal aktivasi sistem',
    'Verifikasi deaktivasi kartu resign/keluar',
    'Pemeriksaan duplikasi kepemilikan kartu',
    'Verifikasi arsip dokumen pendukung',
  ],
  'Cashier Audit': [
    'Pengecekan modal awal (Opening Cash)',
    'Verifikasi seluruh transaksi shift',
    'Penghitungan kas akhir (Closing Cash)',
    'Rekonsiliasi setoran tunai (Cash Settlement)',
    'Rekonsiliasi non-tunai (QRIS / EDC / Flazz)',
    'Verifikasi dokumen refund & pembatalan',
    'Laporan selisih kas (Variance Report)',
    'Penandatanganan berita acara laporan shift',
  ],
};

interface AuditCenterModuleProps {
  auditType: AuditType;
  onSwitchAuditType: (t: AuditType) => void;
  token: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
  userName: string;
  onChecklistChanged?: () => void | Promise<void>;
}

export function AuditCenterModule({
  auditType,
  onSwitchAuditType,
  token,
  roleCode,
  permissions,
  userName,
  onChecklistChanged,
}: AuditCenterModuleProps) {
  const [audits, setAudits] = useState<AuditRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AuditRecord | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create form
  const [auditDate, setAuditDate] = useState('2026-11-30');
  const [auditor, setAuditor] = useState(userName ?? '');
  const [location, setLocation] = useState('Pos Parkir Basement B1');
  const [shift, setShift] = useState('Pagi');
  const [pic, setPic] = useState('A. Pratama');
  const [dueDate, setDueDate] = useState('2026-12-07');
  const [findingText, setFindingText] = useState('');
  const [findingSeverity, setFindingSeverity] = useState<'Tinggi' | 'Sedang' | 'Rendah'>('Sedang');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [checklistChecks, setChecklistChecks] = useState<boolean[]>([]);

  const canCreate = hasModulePermission(roleCode, permissions, 'audits', 'create');
  const canEdit = hasModulePermission(roleCode, permissions, 'audits', 'edit');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpApi.getAudits(token);
      setAudits(res.audits);
      if (selected) {
        const refreshed = res.audits.find((a) => a.id === selected.id) ?? null;
        setSelected(refreshed);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data audit.');
    } finally {
      setLoading(false);
    }
  }, [token, selected?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const allFindings = useMemo(() => audits.flatMap((a) => a.findings), [audits]);
  const summary = useMemo(() => calculateAuditSummary(audits, allFindings), [audits, allFindings]);
  const filteredAudits = useMemo(() => audits.filter((a) => a.auditType === auditType), [audits, auditType]);

  const openCreateModal = () => {
    setChecklistChecks(AUDIT_CHECKLIST_DEFAULTS[auditType].map(() => true));
    setFindingText('');
    setCorrectiveAction('');
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const items = AUDIT_CHECKLIST_DEFAULTS[auditType].map((itemText, idx) => ({
        itemText,
        checked: checklistChecks[idx] ?? false,
        remarks: checklistChecks[idx] ? 'Sesuai' : 'Perlu Tindak Lanjut',
      }));
      await erpApi.createAudit(token, {
        auditType,
        auditDate,
        auditor,
        location,
        shift,
        pic,
        dueDate,
        findingText,
        findingSeverity,
        correctiveAction,
        checklists: items,
      });
      setCreateOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat audit baru.');
    }
  };

  const handleToggleChecklist = async (audit: AuditRecord, itemId: string, nextChecked: boolean) => {
    if (!canEdit) return;
    try {
      await erpApi.updateAudit(token, audit.id, {
        checklistUpdates: [{ id: itemId, checked: nextChecked, remarks: nextChecked ? 'Sesuai' : 'Belum sesuai' }],
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui checklist.');
    }
  };

  const handleCloseFinding = async (audit: AuditRecord, findingId: string) => {
    if (!canEdit) return;
    try {
      await erpApi.updateAudit(token, audit.id, { findingId, findingStatus: 'Closed' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menutup temuan.');
    }
  };

  const handleAuditStatus = async (audit: AuditRecord, nextStatus: AuditRecord['status']) => {
    if (!canEdit) return;
    try {
      await erpApi.updateAudit(token, audit.id, { status: nextStatus });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status audit.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Audit Center — {auditType}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pengelolaan terpusat Parking Audit, Registration Audit, dan Cashier Audit beserta temuan & tindakan korektif.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                `Laporan-${auditType.replace(/\s+/g, '-')}`,
                `Laporan ${auditType}`,
                ['Kode Audit', 'Tanggal', 'Auditor', 'Lokasi', 'Shift', 'PIC', 'Batas Waktu', 'Tindakan Perbaikan', 'Status'],
                filteredAudits.map((a) => ({
                  'Kode Audit': a.auditCode,
                  Tanggal: a.auditDate,
                  Auditor: a.auditor,
                  Lokasi: a.location,
                  Shift: a.shift,
                  PIC: a.pic,
                  'Batas Waktu': a.dueDate,
                  'Tindakan Perbaikan': a.correctiveAction,
                  Status: a.status,
                })),
                { generatedBy: userName },
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Buat {auditType}
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

      {/* Centralized Audit Dashboard KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Total Audit / Selesai</div>
          <div className="text-xl font-bold font-mono mt-1">{summary.totalAudits} / {summary.completedAudits}</div>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Open / Overdue Audit</div>
          <div className="text-xl font-bold font-mono text-red-600 mt-1">{summary.openAudits + summary.inProgressAudits} / {summary.overdueAudits}</div>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Temuan (Open / Closed)</div>
          <div className="text-xl font-bold font-mono mt-1">{summary.openFindings} / {summary.closedFindings}</div>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Progres Tindakan Korektif</div>
          <div className="text-xl font-bold font-mono text-emerald-600 mt-1">{summary.correctiveProgress}%</div>
        </div>
      </div>

      {/* Audit Type Switcher */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {(['Parking Audit', 'Registration Audit', 'Cashier Audit'] as AuditType[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              onSwitchAuditType(t);
              setSelected(null);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              auditType === t
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t} ({audits.filter((a) => a.auditType === t).length})
          </button>
        ))}
      </div>

      {/* Table & Interactive Detail Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-semibold">Kode</th>
                <th className="px-4 py-3 font-semibold">Tanggal & Shift</th>
                <th className="px-4 py-3 font-semibold">Lokasi & Auditor</th>
                <th className="px-4 py-3 font-semibold">PIC & Batas</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">Memuat audit...</td></tr>
              ) : filteredAudits.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">Belum ada audit pada kategori ini.</td></tr>
              ) : (
                filteredAudits.map((a) => (
                  <tr
                    key={a.id}
                    onClick={() => setSelected(a)}
                    className={`cursor-pointer hover:bg-blue-50/40 dark:hover:bg-slate-800/40 ${
                      selected?.id === a.id ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''
                    }`}
                  >
                    <td className="px-4 py-3 font-mono font-semibold text-blue-600">{a.auditCode}</td>
                    <td className="px-4 py-3 font-mono">
                      <div>{a.auditDate}</div>
                      <div className="text-[11px] text-slate-500">Shift {a.shift}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{a.location}</div>
                      <div className="text-[11px] text-slate-500">{a.auditor}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{a.pic}</div>
                      <div className="text-[11px] font-mono text-slate-500">Due: {a.dueDate}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        a.status === 'Closed' ? 'bg-emerald-50 text-emerald-700' :
                        a.status === 'Overdue' ? 'bg-red-50 text-red-700' :
                        'bg-amber-50 text-amber-700'
                      }`}>
                        {a.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Checklist & Findings Inspector */}
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          {selected ? (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <div className="text-xs font-mono font-bold text-blue-600">{selected.auditCode}</div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{selected.location}</div>
                </div>
                {canEdit && selected.status !== 'Closed' && (
                  <button
                    type="button"
                    onClick={() => handleAuditStatus(selected, 'Closed')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    Tutup Audit
                  </button>
                )}
              </div>

              <div>
                <h3 className="text-xs font-bold mb-2">Checklist Audit ({selected.checklists.filter((c) => c.checked).length}/{selected.checklists.length})</h3>
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                  {selected.checklists.map((c) => (
                    <label key={c.id} className="flex items-start gap-2 text-xs p-1.5 rounded hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(c.checked)}
                        disabled={!canEdit}
                        onChange={(e) => handleToggleChecklist(selected, c.id, e.target.checked)}
                        className="mt-0.5"
                      />
                      <span className={c.checked ? 'text-slate-700 dark:text-slate-200' : 'text-amber-700 dark:text-amber-300 font-medium'}>
                        {c.itemText}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
                <h3 className="text-xs font-bold mb-2">Temuan & Tindakan Perbaikan</h3>
                {selected.findings.length === 0 ? (
                  <p className="text-xs text-slate-400">Tidak ada temuan terbuka.</p>
                ) : (
                  <div className="space-y-2">
                    {selected.findings.map((f) => (
                      <div key={f.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">{f.severity}</span>
                          <span className="font-mono text-[11px]">{f.status}</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{f.findingText}</p>
                        {f.correctiveAction && (
                          <p className="text-[11px] text-slate-500">Koreksi: {f.correctiveAction}</p>
                        )}
                        {canEdit && f.status !== 'Closed' && (
                          <button
                            type="button"
                            onClick={() => handleCloseFinding(selected, f.id)}
                            className="text-[11px] font-semibold text-emerald-600 hover:underline"
                          >
                            Tandai Temuan Selesai
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-xs text-slate-400 space-y-2">
              <ClipboardList className="w-8 h-8 mx-auto opacity-50" />
              <p>Pilih salah satu baris audit di tabel untuk memeriksa checklist dan menutup temuan.</p>
            </div>
          )}
        </div>
      </div>

      {/* Create Audit Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleCreate} className="w-full max-w-xl rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3 max-h-[90vh] overflow-y-auto">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Buat {auditType} Baru</h2>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Tanggal Audit</label>
                <input type="date" value={auditDate} onChange={(e) => setAuditDate(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Shift</label>
                <select value={shift} onChange={(e) => setShift(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                  <option value="Pagi">Pagi</option>
                  <option value="Siang">Siang</option>
                  <option value="Malam">Malam</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Auditor</label>
                <input type="text" value={auditor} onChange={(e) => setAuditor(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Lokasi</label>
                <input type="text" required value={location} onChange={(e) => setLocation(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">PIC Tindak Lanjut</label>
                <input type="text" value={pic} onChange={(e) => setPic(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Batas Waktu</label>
                <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Checklist Standar {auditType}</label>
              <div className="space-y-1.5 rounded-lg border border-slate-200 dark:border-slate-700 p-3 max-h-40 overflow-y-auto">
                {AUDIT_CHECKLIST_DEFAULTS[auditType].map((label, idx) => (
                  <label key={label} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={checklistChecks[idx] ?? true}
                      onChange={(e) => {
                        const copy = [...checklistChecks];
                        copy[idx] = e.target.checked;
                        setChecklistChecks(copy);
                      }}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-semibold mb-1">Temuan Audit (Opsional)</label>
                <input type="text" value={findingText} onChange={(e) => setFindingText(e.target.value)} placeholder="Isi jika ditemukan ketidaksesuaian" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tingkat Risiko</label>
                <select value={findingSeverity} onChange={(e) => setFindingSeverity(e.target.value as 'Tinggi' | 'Sedang' | 'Rendah')} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                  <option value="Rendah">Rendah</option>
                  <option value="Sedang">Sedang</option>
                  <option value="Tinggi">Tinggi</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Tindakan Perbaikan</label>
              <input type="text" value={correctiveAction} onChange={(e) => setCorrectiveAction(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Simpan Audit</button>
            </div>
          </form>
        </div>
      )}
      <OperationalChecklistPanel
        token={token}
        userName={userName}
        roleCode={roleCode}
        divisionScope="Pengelolaan Parkir"
        subDivisionScope={auditType}
        canCreate={canCreate}
        canEdit={canEdit || (roleCode === 'USER' && canCreate)}
        onChanged={onChecklistChanged}
      />
    </div>
  );
}
