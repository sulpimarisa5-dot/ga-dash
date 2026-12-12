import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Link2,
  RefreshCw,
  Search,
  Table2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  DatabaseWorksheetOverview,
  DatabaseWorksheetTableData,
  ErpRoleCode,
} from '../../../types/erp';
import { erpApi } from '../../../utils/erpApi';
import {
  exportMultiSheetExcel,
  exportRowsToCsv,
  exportRowsToExcel,
} from '../../../utils/exportUtils';

interface DatabaseWorksheetModuleProps {
  token: string;
  roleCode: ErpRoleCode;
  userName: string;
}

function toSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function getColumnLetter(index: number): string {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function DatabaseWorksheetModule({
  token,
  roleCode,
  userName,
}: DatabaseWorksheetModuleProps) {
  const [overview, setOverview] = useState<DatabaseWorksheetOverview | null>(null);
  const [selectedTable, setSelectedTable] = useState<string>('users');
  const [tableData, setTableData] = useState<DatabaseWorksheetTableData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingTable, setLoadingTable] = useState(false);
  const [exportingAll, setExportingAll] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // External Excel / Google Sheets / SharePoint Worksheet URL
  const [worksheetName, setWorksheetName] = useState('');
  const [worksheetUrl, setWorksheetUrl] = useState('');
  const [savingLink, setSavingLink] = useState(false);

  // Inline PIN Reset for users table
  const [resetTarget, setResetTarget] = useState<{ id: string; name: string; email: string } | null>(
    null,
  );
  const [newPin, setNewPin] = useState('');
  const [resettingPin, setResettingPin] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    setError(null);
    try {
      const data = await erpApi.getDatabaseWorksheetOverview(token);
      setOverview(data);
      setWorksheetUrl(data.externalWorksheetUrl ?? '');
      setWorksheetName(data.externalWorksheetName ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar tabel database.');
    } finally {
      setLoadingOverview(false);
    }
  }, [token]);

  const loadTable = useCallback(
    async (tableName: string) => {
      setLoadingTable(true);
      setError(null);
      try {
        const data = await erpApi.getDatabaseWorksheetTable(token, tableName);
        setTableData(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memuat isi worksheet tabel.');
      } finally {
        setLoadingTable(false);
      }
    },
    [token],
  );

  useEffect(() => {
    if (roleCode === 'SUPER_ADMIN') {
      loadOverview();
    }
  }, [roleCode, loadOverview]);

  useEffect(() => {
    if (roleCode === 'SUPER_ADMIN' && selectedTable) {
      loadTable(selectedTable);
    }
  }, [roleCode, selectedTable, loadTable]);

  const filteredRows = useMemo(() => {
    if (!tableData) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tableData.rows;
    return tableData.rows.filter((row) =>
      tableData.columns.some((col) =>
        String(row[col] ?? '')
          .toLowerCase()
          .includes(q),
      ),
    );
  }, [tableData, searchQuery]);

  const safeExternalHref = useMemo(
    () => toSafeHttpUrl(overview?.externalWorksheetUrl ?? ''),
    [overview?.externalWorksheetUrl],
  );

  const handleSaveWorksheetLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingLink(true);
    try {
      const res = await erpApi.saveExternalWorksheetLink(token, {
        url: worksheetUrl.trim(),
        name: worksheetName.trim() || 'Worksheet GA Operations',
      });
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              externalWorksheetUrl: res.externalWorksheetUrl,
              externalWorksheetName: res.externalWorksheetName,
            }
          : prev,
      );
      setNotice(
        res.externalWorksheetUrl
          ? 'Tautan Excel / Worksheet eksternal berhasil disimpan ke database.'
          : 'Tautan Excel / Worksheet eksternal dihapus.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan tautan worksheet.');
    } finally {
      setSavingLink(false);
    }
  };

  const handleExportWorkbook = async () => {
    setError(null);
    setNotice(null);
    setExportingAll(true);
    try {
      const res = await erpApi.exportAllDatabaseWorksheets(token);
      exportMultiSheetExcel('GA-Operations-Database-Workbook', res.sheets);
      setNotice(`Workbook Excel (${res.sheets.length} worksheet) berhasil diunduh.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengekspor workbook Excel.');
    } finally {
      setExportingAll(false);
    }
  };

  const handleExportActiveExcel = () => {
    if (!tableData) return;
    exportRowsToExcel(
      `Worksheet-${tableData.sheetName}`,
      `${tableData.label} (${tableData.tableName})`,
      tableData.columns,
      filteredRows,
      {
        generatedBy: userName,
        periodLabel: 'Snapshot Database Real-Time',
      },
    );
  };

  const handleExportActiveCsv = () => {
    if (!tableData) return;
    exportRowsToCsv(`Worksheet-${tableData.sheetName}`, tableData.columns, filteredRows);
  };

  const handleResetUserPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setError(null);
    setNotice(null);
    setResettingPin(true);
    try {
      await erpApi.resetUserPassword(token, resetTarget.id, newPin);
      setNotice(`PIN / Password akun ${resetTarget.name} (${resetTarget.email}) berhasil diperbarui.`);
      setResetTarget(null);
      setNewPin('');
      await loadTable('users');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengatur ulang PIN / Password.');
    } finally {
      setResettingPin(false);
    }
  };

  if (roleCode !== 'SUPER_ADMIN') {
    return (
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-red-200 dark:border-red-900/50 p-8 text-center space-y-2">
        <div className="text-base font-bold text-red-600">Akses Khusus Super Admin</div>
        <p className="text-xs text-slate-500">
          Modul Database Terhubung hanya dapat diakses oleh akun Super Admin.
        </p>
      </div>
    );
  }

  const totalRows = overview?.tables.reduce((acc, t) => acc + t.rowCount, 0) ?? 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
            Database Terhubung &amp; Export Spreadsheet
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Inspeksi seluruh tabel database operasional, ekspor ke Microsoft Excel (.xls / .csv), dan kelola tautan spreadsheet terhubung.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              loadOverview();
              loadTable(selectedTable);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Data
          </button>
          <button
            type="button"
            onClick={handleExportWorkbook}
            disabled={exportingAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingAll ? 'Menyusun Workbook...' : 'Download Workbook Excel (.xls)'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Database Connection Info + External Excel/Sheets Link */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-600" />
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Status Koneksi Database
              </span>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
              Terhubung Aktif
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Database</div>
              <div className="font-mono font-semibold text-slate-800 dark:text-slate-100 truncate mt-0.5">
                {overview?.databaseName ?? 'ga-operations.db'}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Total Worksheet</div>
              <div className="font-mono font-bold text-blue-600 dark:text-sky-400 mt-0.5">
                {overview?.tables.length ?? 0} Tabel
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
              <div className="text-[10px] text-slate-500">Total Baris</div>
              <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {totalRows} Baris
              </div>
            </div>
          </div>
          {safeExternalHref && (
            <a
              href={safeExternalHref}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs font-semibold text-blue-700 dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Buka Worksheet Terhubung: {overview?.externalWorksheetName || 'Excel / Google Sheets'}
            </a>
          )}
        </div>

        <form
          onSubmit={handleSaveWorksheetLink}
          className="lg:col-span-7 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-emerald-600" />
            <span className="text-xs font-bold text-slate-900 dark:text-white">
              Tautan Worksheet Eksternal (Excel Online / SharePoint / Google Sheets)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Nama Worksheet
              </label>
              <input
                type="text"
                value={worksheetName}
                onChange={(e) => setWorksheetName(e.target.value)}
                placeholder="Master Excel GA Kuningan"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                URL Excel / Worksheet (https://...)
              </label>
              <input
                type="url"
                value={worksheetUrl}
                onChange={(e) => setWorksheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={savingLink}
              className="py-2 px-3 rounded-lg bg-[#0B1528] dark:bg-blue-600 hover:opacity-90 disabled:opacity-60 text-white text-xs font-semibold"
            >
              {savingLink ? 'Menyimpan...' : 'Simpan Link'}
            </button>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Hubungkan file Google Sheets atau Excel Online rumah sakit di sini agar mudah diakses kembali saat pemulihan Super Admin.
          </p>
        </form>
      </div>

      {/* Inline PIN Reset Modal/Drawer for selected user */}
      {resetTarget && (
        <form
          onSubmit={handleResetUserPin}
          className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 p-4 flex flex-wrap items-end justify-between gap-3"
        >
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-amber-950 dark:text-amber-100 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-amber-600" />
              Atur Ulang PIN / Password Akun: {resetTarget.name} ({resetTarget.email})
            </div>
            <p className="text-[11px] text-amber-800 dark:text-amber-300">
              Password disimpan terenkripsi (scrypt) di database. Masukkan PIN / kata sandi baru minimal 4 karakter.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="password"
              required
              minLength={4}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="PIN / Password baru"
              className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white dark:bg-slate-900 text-xs"
            />
            <button
              type="submit"
              disabled={resettingPin}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
            >
              {resettingPin ? 'Menyimpan...' : 'Simpan PIN Baru'}
            </button>
            <button
              type="button"
              onClick={() => {
                setResetTarget(null);
                setNewPin('');
              }}
              className="px-3 py-1.5 rounded-lg border border-amber-300 text-xs font-semibold text-amber-900 dark:text-amber-200"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Worksheet Sheet Selector Tabs */}
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Table2 className="w-4 h-4 text-emerald-600" />
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {tableData ? `${tableData.label} (${tableData.sheetName})` : 'Memuat Worksheet...'}
            </span>
            {tableData && (
              <span className="text-[11px] font-mono text-slate-500">
                · {filteredRows.length} baris
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari isi worksheet..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-48"
              />
            </div>
            <button
              type="button"
              onClick={handleExportActiveExcel}
              disabled={!tableData}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-semibold"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel (.xls)
            </button>
            <button
              type="button"
              onClick={handleExportActiveCsv}
              disabled={!tableData}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>

        {/* Excel-style Spreadsheet Table */}
        <div className="overflow-x-auto max-h-[460px]">
          {loadingTable ? (
            <div className="p-8 text-center text-xs text-slate-500">Memuat data worksheet...</div>
          ) : !tableData || tableData.columns.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada baris data pada worksheet ini.
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-900 border-b border-slate-300 dark:border-slate-700">
                <tr>
                  <th className="w-10 px-2.5 py-2 text-center font-mono text-[10px] font-bold text-slate-500 border-r border-slate-200 dark:border-slate-800 bg-slate-200/70 dark:bg-slate-800">
                    #
                  </th>
                  {tableData.columns.map((col, idx) => (
                    <th
                      key={col}
                      className="px-3 py-2 font-semibold text-slate-700 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap"
                    >
                      <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 mr-1.5">
                        [{getColumnLetter(idx)}]
                      </span>
                      {col}
                    </th>
                  ))}
                  {tableData.tableName === 'users' && (
                    <th className="px-3 py-2 font-semibold text-right text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      Aksi Akun
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={tableData.columns.length + (tableData.tableName === 'users' ? 2 : 1)}
                      className="px-4 py-8 text-center text-slate-400"
                    >
                      Tidak ada baris yang cocok dengan pencarian.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, rowIndex) => (
                    <tr
                      key={`${tableData.tableName}-${rowIndex}`}
                      className="hover:bg-emerald-50/40 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-2.5 py-2 text-center font-mono text-[11px] text-slate-500 border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40">
                        {rowIndex + 1}
                      </td>
                      {tableData.columns.map((col) => (
                        <td
                          key={col}
                          className="px-3 py-2 border-r border-slate-100 dark:border-slate-800/70 text-slate-700 dark:text-slate-200 whitespace-nowrap max-w-[280px] truncate"
                          title={String(row[col] ?? '')}
                        >
                          {String(row[col] ?? '-')}
                        </td>
                      ))}
                      {tableData.tableName === 'users' && (
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget({
                                id: String(row.id ?? ''),
                                name: String(row.Nama ?? 'Pengguna'),
                                email: String(row.Email ?? ''),
                              });
                              setNewPin('');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-[11px] font-semibold hover:bg-amber-100"
                          >
                            <KeyRound className="w-3 h-3" />
                            Reset PIN
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Excel-style Bottom Worksheet Tabs */}
        <div className="px-3 py-2.5 bg-slate-100 dark:bg-slate-900/90 border-t border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto">
          {loadingOverview ? (
            <span className="text-[11px] text-slate-500 px-2">Memuat daftar worksheet...</span>
          ) : (
            overview?.tables.map((t) => {
              const active = selectedTable === t.tableName;
              return (
                <button
                  key={t.tableName}
                  type="button"
                  onClick={() => {
                    setSelectedTable(t.tableName);
                    setSearchQuery('');
                  }}
                  className={`shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1.5 ${
                    active
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-white dark:bg-[#0B1528] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{t.sheetName}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {t.rowCount}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
