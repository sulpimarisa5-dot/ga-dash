import { Building2, Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  ErpRoleCode,
  GeneratedReportPayload,
  ReportCategory,
  ReportHistoryRecord,
  RolePermissionEntry,
} from '../../../types/erp';
import { erpApi } from '../../../utils/erpApi';
import { hasModulePermission } from '../../../utils/erpLogic';
import { exportReportHtmlFile, exportRowsToExcel } from '../../../utils/exportUtils';
import { RevenueBarChart } from '../ErpCharts';

const REPORT_CATEGORIES: ReportCategory[] = [
  'Mortuary',
  'Asset',
  'Parking Card',
  'Access Card',
  'Vehicle Usage',
  'Parking Revenue',
  'Vehicle Maintenance',
  'Vehicle Tax',
  'Parking Audit',
  'Registration Audit',
  'Cashier Audit',
  'SLA',
  'Daily Inspection',
  'Weekly Inspection',
];

interface ReportCenterModuleProps {
  token: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
}

export function ReportCenterModule({ token, roleCode, permissions }: ReportCenterModuleProps) {
  const [category, setCategory] = useState<ReportCategory>('Parking Revenue');
  const [periodType, setPeriodType] = useState<'Daily' | 'Weekly' | 'Monthly' | 'Yearly' | 'Custom'>('Monthly');
  const [dateFrom, setDateFrom] = useState('2026-01-01');
  const [dateTo, setDateTo] = useState('2026-12-31');
  const [statusFilter, setStatusFilter] = useState('');
  const [preview, setPreview] = useState<GeneratedReportPayload | null>(null);
  const [history, setHistory] = useState<ReportHistoryRecord[]>([]);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canCreate = hasModulePermission(roleCode, permissions, 'reports', 'create');

  const loadHistory = useCallback(async () => {
    try {
      const res = await erpApi.getReportHistory(token);
      setHistory(res.history);
    } catch {
      // ignore if restricted
    }
  }, [token]);

  const handleGenerate = useCallback(
    async (saveHistory = true) => {
      setGenerating(true);
      setError(null);
      try {
        const res = await erpApi.generateReport(token, {
          category,
          periodType,
          dateFrom,
          dateTo,
          statusFilter: statusFilter || undefined,
          saveHistory,
        });
        setPreview(res);
        if (saveHistory) await loadHistory();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal menyusun pratinjau laporan.');
      } finally {
        setGenerating(false);
      }
    },
    [token, category, periodType, dateFrom, dateTo, statusFilter, loadHistory],
  );

  useEffect(() => {
    loadHistory();
    if (canCreate) {
      handleGenerate(false);
    }
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Report Center Divisi GA (14 Kategori Resmi)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Susun laporan manajemen resmi lengkap dengan ringkasan KPI, grafik, tabel detail, dan kolom pengesahan.
          </p>
        </div>

        {preview && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(
                  `${preview.reportCode}-${preview.category.replace(/\s+/g, '_')}`,
                  `Laporan ${preview.category}`,
                  preview.columns,
                  preview.rows,
                  {
                    companyName: preview.companyName,
                    periodLabel: `${preview.periodType} (${preview.dateFrom} s/d ${preview.dateTo})`,
                    generatedBy: preview.generatedBy,
                  },
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel (.xls)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak / Simpan PDF
            </button>
            <button
              type="button"
              onClick={() => exportReportHtmlFile(preview)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh HTML Resmi
            </button>
          </div>
        )}
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 no-print">{error}</div>}

      {/* Report Builder Controls */}
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end no-print">
        <div className="lg:col-span-2">
          <label htmlFor="rpt-category" className="block text-xs font-semibold mb-1">Kategori Laporan (14 Modul)</label>
          <select
            id="rpt-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as ReportCategory)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
          >
            {REPORT_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c} Report</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="rpt-period" className="block text-xs font-semibold mb-1">Periode</label>
          <select
            id="rpt-period"
            value={periodType}
            onChange={(e) => setPeriodType(e.target.value as typeof periodType)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
          >
            <option value="Daily">Daily</option>
            <option value="Weekly">Weekly</option>
            <option value="Monthly">Monthly</option>
            <option value="Yearly">Yearly</option>
            <option value="Custom">Custom Range</option>
          </select>
        </div>
        <div>
          <label htmlFor="rpt-from" className="block text-xs font-semibold mb-1">Dari Tanggal</label>
          <input id="rpt-from" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono" />
        </div>
        <div>
          <label htmlFor="rpt-to" className="block text-xs font-semibold mb-1">Sampai Tanggal</label>
          <input id="rpt-to" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono" />
        </div>
        <div>
          <button
            type="button"
            disabled={!canCreate || generating}
            onClick={() => handleGenerate(true)}
            className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5" />
            {generating ? 'Menyusun...' : 'Buat & Simpan Laporan'}
          </button>
        </div>
      </div>

      {/* Official Corporate Report Preview */}
      {preview && (
        <div className="print-report-sheet rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-6 lg:p-8 space-y-6 shadow-sm">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b-2 border-[#0B162C] dark:border-slate-700 pb-4">
            <div className="flex items-start gap-3">
              <div className="bg-white rounded-lg border border-slate-200 px-2.5 py-1.5 flex items-center justify-center shrink-0">
                <img
                  src="/assets/aistudio/logo_mayapada_684a4f40.png"
                  alt="Logo Mayapada Hospital"
                  className="h-8 w-auto object-contain"
                />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">{preview.companyName}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{preview.hospitalAddress}</p>
                <div className="text-sm font-bold text-blue-600 dark:text-sky-400 mt-1">
                  Laporan Resmi: {preview.category}
                </div>
              </div>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 sm:text-right space-y-0.5 font-mono">
              <div><strong>No:</strong> {preview.reportCode}</div>
              <div><strong>Periode:</strong> {preview.periodType} ({preview.dateFrom} s/d {preview.dateTo})</div>
              <div><strong>Dibuat:</strong> {preview.generatedAt}</div>
              <div><strong>Oleh:</strong> {preview.generatedBy}</div>
            </div>
          </div>

          {/* KPI Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {preview.kpis.map((k) => (
              <div key={k.label} className="rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-[11px] text-slate-500">{k.label}</div>
                <div className="text-base font-bold font-mono text-slate-900 dark:text-white mt-0.5">{k.value}</div>
              </div>
            ))}
          </div>

          {/* Visual Chart */}
          {preview.chartSeries.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">Grafik Ringkasan Data</div>
              <RevenueBarChart
                items={preview.chartSeries.map((c) => ({ label: c.label, value: c.value }))}
                valueFormatter={(v) => v.toLocaleString('id-ID')}
              />
            </div>
          )}

          {/* Detailed Table */}
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0B162C] text-white">
                <tr>
                  {preview.columns.map((col) => (
                    <th key={col} className="px-3 py-2.5 font-semibold whitespace-nowrap">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {preview.rows.length === 0 ? (
                  <tr>
                    <td colSpan={preview.columns.length} className="px-4 py-6 text-center text-slate-400">
                      Tidak ada catatan pada rentang tanggal yang dipilih.
                    </td>
                  </tr>
                ) : (
                  preview.rows.map((r, idx) => (
                    <tr key={idx}>
                      {preview.columns.map((col) => (
                        <td key={col} className="px-3 py-2 whitespace-nowrap font-mono text-[11px]">
                          {typeof r[col] === 'number' ? Number(r[col]).toLocaleString('id-ID') : String(r[col] ?? '-')}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Remarks & Signature Approval */}
          <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/50 rounded-lg p-3">
            <strong>Catatan Evaluasi:</strong> {preview.remarks}
          </div>

          <div className="grid grid-cols-2 gap-8 pt-6 text-xs">
            <div>
              <div>Disusun oleh,</div>
              <div className="h-14" />
              <div className="font-bold border-t border-slate-300 dark:border-slate-700 pt-1 inline-block min-w-[180px]">
                {preview.approval.preparedBy}
              </div>
            </div>
            <div className="text-right">
              <div>Mengetahui ({preview.approval.approverTitle}),</div>
              <div className="h-14" />
              <div className="font-bold border-t border-slate-300 dark:border-slate-700 pt-1 inline-block min-w-[180px]">
                {preview.approval.approverName}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Report History */}
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 no-print">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
          Riwayat Laporan Tersimpan ({history.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-3 py-2 font-semibold">Kode Laporan</th>
                <th className="px-3 py-2 font-semibold">Kategori</th>
                <th className="px-3 py-2 font-semibold">Periode</th>
                <th className="px-3 py-2 font-semibold">Dibuat Oleh</th>
                <th className="px-3 py-2 font-semibold">Waktu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.length === 0 ? (
                <tr><td colSpan={5} className="px-3 py-4 text-center text-slate-400">Belum ada riwayat laporan tersimpan. Klik "Buat & Simpan Laporan" untuk mengarsipkan.</td></tr>
              ) : (
                history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-3 py-2 font-mono font-semibold text-blue-600">{h.reportCode}</td>
                    <td className="px-3 py-2 font-medium">{h.category}</td>
                    <td className="px-3 py-2 font-mono">{h.periodType} ({h.dateFrom} s/d {h.dateTo})</td>
                    <td className="px-3 py-2">{h.generatedBy}</td>
                    <td className="px-3 py-2 font-mono text-slate-500">{h.createdAt.slice(0, 16).replace('T', ' ')}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
