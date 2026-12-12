import { CheckCircle2, Download, Package, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { HygieneLogisticsRecord, HygieneLogisticsSource } from '../../types/erp';
import { erpApi } from '../../utils/erpApi';
import { getLocalIsoDate } from '../../utils/erpLogic';
import { exportRowsToExcel } from '../../utils/exportUtils';

interface HygieneLogisticsPanelProps {
  token: string;
  userName: string;
  canDelete?: boolean;
}

const SOURCE_ITEMS_MAP: Record<HygieneLogisticsSource, string[]> = {
  'Gudang Umum': ['Tisu Roll', 'Tisu Towel'],
  'Gudang Farmasi': ['Handsoap', 'Sanitizer'],
  Vendor: ['HANDSOAP', 'SPRAY', 'FRESH', 'SANITIZER TOILET', 'PRO BIN', 'PRO MAT'],
};

const SOURCE_UNIT_DEFAULTS: Record<string, string> = {
  'Tisu Roll': 'Roll',
  'Tisu Towel': 'Pack',
  Handsoap: 'Botol 500ml',
  Sanitizer: 'Botol 500ml',
  HANDSOAP: 'Cartridge',
  SPRAY: 'Cartridge',
  FRESH: 'Unit',
  'SANITIZER TOILET': 'Cartridge',
  'PRO BIN': 'Unit',
  'PRO MAT': 'Lembar',
};

export function HygieneLogisticsPanel({
  token,
  userName,
  canDelete = false,
}: HygieneLogisticsPanelProps) {
  const [records, setRecords] = useState<HygieneLogisticsRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterSource, setFilterSource] = useState<'ALL' | HygieneLogisticsSource>('ALL');
  const [sourceGroup, setSourceGroup] = useState<HygieneLogisticsSource>('Gudang Umum');
  const [itemName, setItemName] = useState<string>(SOURCE_ITEMS_MAP['Gudang Umum'][0]);
  const [qty, setQty] = useState<number>(10);
  const [unit, setUnit] = useState<string>('Roll');
  const [area, setArea] = useState<string>('Toilet Lobby Utama');
  const [reportDate, setReportDate] = useState<string>(() => getLocalIsoDate(new Date()));
  const [officerName, setOfficerName] = useState<string>(userName || '');
  const [status, setStatus] = useState<'Tersedia' | 'Permintaan' | 'Dikirim' | 'Selesai'>('Permintaan');
  const [notes, setNotes] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpApi.getHygieneLogistics(token);
      setRecords(res.records);
    } catch {
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSourceChange = (nextSource: HygieneLogisticsSource) => {
    setSourceGroup(nextSource);
    const firstItem = SOURCE_ITEMS_MAP[nextSource][0];
    setItemName(firstItem);
    setUnit(SOURCE_UNIT_DEFAULTS[firstItem] ?? 'Pcs');
  };

  const handleItemChange = (nextItem: string) => {
    setItemName(nextItem);
    setUnit(SOURCE_UNIT_DEFAULTS[nextItem] ?? 'Pcs');
  };

  const filteredRecords = useMemo(() => {
    if (filterSource === 'ALL') return records;
    return records.filter((r) => r.sourceGroup === filterSource);
  }, [records, filterSource]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      await erpApi.createHygieneLogistics(token, {
        sourceGroup,
        itemName,
        qty,
        unit,
        area: area.trim(),
        reportDate,
        officerName: officerName.trim() || userName,
        status,
        notes: notes.trim(),
      });
      setBanner({ type: 'ok', text: `Laporan logistik ${sourceGroup} · ${itemName} berhasil disimpan.` });
      setNotes('');
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan laporan logistik.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (
    id: string,
    nextStatus: 'Tersedia' | 'Permintaan' | 'Dikirim' | 'Selesai',
  ) => {
    try {
      await erpApi.updateHygieneLogistics(token, id, { status: nextStatus });
      await loadData();
    } catch {
      // ignore
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await erpApi.deleteHygieneLogistics(token, id);
      await loadData();
    } catch {
      // ignore
    }
  };

  const handleExport = () => {
    const columns = ['Kode', 'Tanggal', 'Sumber Logistik', 'Item', 'Jumlah', 'Satuan', 'Area', 'Petugas', 'Status', 'Catatan'];
    const rows = filteredRecords.map((r) => ({
      Kode: r.recordCode,
      Tanggal: r.reportDate,
      'Sumber Logistik': r.sourceGroup,
      Item: r.itemName,
      Jumlah: r.qty,
      Satuan: r.unit,
      Area: r.area,
      Petugas: r.officerName,
      Status: r.status,
      Catatan: r.notes || '-',
    }));
    exportRowsToExcel('Laporan-Logistik-Hygiene', 'Laporan Logistik Hygiene GA', columns, rows, {
      generatedBy: userName,
    });
  };

  const countGudangUmum = records.filter((r) => r.sourceGroup === 'Gudang Umum').length;
  const countFarmasi = records.filter((r) => r.sourceGroup === 'Gudang Farmasi').length;
  const countVendor = records.filter((r) => r.sourceGroup === 'Vendor').length;

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-raised rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Gudang Umum</p>
            <p className="text-2xl font-black text-[#0077B6] tabular-nums mt-0.5">{countGudangUmum}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Tisu Roll · Tisu Towel</p>
          </div>
          <Package className="w-7 h-7 text-[#0077B6]/70" />
        </div>
        <div className="glass-raised rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Gudang Farmasi</p>
            <p className="text-2xl font-black text-[#00A859] tabular-nums mt-0.5">{countFarmasi}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Handsoap · Sanitizer</p>
          </div>
          <Package className="w-7 h-7 text-[#00A859]/70" />
        </div>
        <div className="glass-raised rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Vendor</p>
            <p className="text-2xl font-black text-indigo-600 tabular-nums mt-0.5">{countVendor}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              HANDSOAP · SPRAY · FRESH · SANITIZER TOILET · PRO BIN · PRO MAT
            </p>
          </div>
          <CheckCircle2 className="w-7 h-7 text-indigo-500/70" />
        </div>
      </div>

      {/* Add Logistik Form */}
      <form onSubmit={handleCreate} className="glass-raised rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            Input Laporan Logistik Hygiene (Gudang Umum · Gudang Farmasi · Vendor)
          </h4>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-raised text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Sumber Logistik
            </label>
            <select
              value={sourceGroup ?? 'Gudang Umum'}
              onChange={(e) => handleSourceChange(e.target.value as HygieneLogisticsSource)}
              className="w-full px-3 py-2 rounded-xl glass-sunken text-xs font-bold text-slate-900 dark:text-white"
            >
              <option value="Gudang Umum">Gudang Umum</option>
              <option value="Gudang Farmasi">Gudang Farmasi</option>
              <option value="Vendor">Vendor</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Item ({sourceGroup})
            </label>
            <select
              value={itemName ?? ''}
              onChange={(e) => handleItemChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl glass-sunken text-xs font-bold text-slate-900 dark:text-white"
            >
              {SOURCE_ITEMS_MAP[sourceGroup].map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Jumlah
              </label>
              <input
                type="number"
                min={0}
                value={qty ?? 0}
                onChange={(e) => setQty(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-xl glass-sunken text-xs font-mono font-bold text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                Satuan
              </label>
              <input
                type="text"
                value={unit ?? ''}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full px-3 py-2 rounded-xl glass-sunken text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Area Distribusi
            </label>
            <input
              type="text"
              value={area ?? ''}
              onChange={(e) => setArea(e.target.value)}
              placeholder="Contoh: Toilet Poliklinik Lt. 2"
              className="w-full px-3 py-2 rounded-xl glass-sunken text-xs text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Tanggal Laporan
            </label>
            <input
              type="date"
              value={reportDate ?? ''}
              onChange={(e) => setReportDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl glass-sunken text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Petugas
            </label>
            <input
              type="text"
              value={officerName ?? ''}
              onChange={(e) => setOfficerName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl glass-sunken text-xs text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              Status
            </label>
            <select
              value={status ?? 'Permintaan'}
              onChange={(e) =>
                setStatus(e.target.value as 'Tersedia' | 'Permintaan' | 'Dikirim' | 'Selesai')
              }
              className="w-full px-3 py-2 rounded-xl glass-sunken text-xs font-semibold text-slate-900 dark:text-white"
            >
              <option value="Permintaan">Permintaan</option>
              <option value="Tersedia">Tersedia</option>
              <option value="Dikirim">Dikirim</option>
              <option value="Selesai">Selesai</option>
            </select>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-fresh text-xs font-bold"
            >
              <Plus className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Logistik'}
            </button>
          </div>
        </div>

        <input
          type="text"
          value={notes ?? ''}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Catatan tambahan distribusi / vendor (opsional)..."
          className="w-full px-3 py-2 rounded-xl glass-sunken text-xs text-slate-900 dark:text-white"
        />

        {banner && (
          <div
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
              banner.type === 'ok'
                ? 'bg-emerald-50/90 text-emerald-700 border border-emerald-200'
                : 'bg-red-50/90 text-red-700 border border-red-200'
            }`}
          >
            {banner.text}
          </div>
        )}
      </form>

      {/* Filter & Records Table */}
      <div className="glass-raised rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200/70 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex glass-sunken p-1 rounded-xl gap-1">
            {(['ALL', 'Gudang Umum', 'Gudang Farmasi', 'Vendor'] as const).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setFilterSource(src)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                  filterSource === src
                    ? 'glass-pill-active'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {src === 'ALL' ? 'Semua Sumber' : src}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            {filteredRecords.length} catatan logistik
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100/80 dark:bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-2.5">Kode & Tanggal</th>
                <th className="px-4 py-2.5">Sumber Logistik</th>
                <th className="px-4 py-2.5">Nama Item</th>
                <th className="px-4 py-2.5">Jumlah</th>
                <th className="px-4 py-2.5">Area</th>
                <th className="px-4 py-2.5">Petugas</th>
                <th className="px-4 py-2.5">Status</th>
                {canDelete && <th className="px-3 py-2.5 text-center">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={canDelete ? 8 : 7} className="px-4 py-8 text-center text-slate-500">
                    Memuat data logistik...
                  </td>
                </tr>
              ) : filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={canDelete ? 8 : 7} className="px-4 py-8 text-center text-slate-500">
                    Belum ada catatan logistik untuk filter ini.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((r) => (
                  <tr key={r.id} className="hover:bg-sky-50/40 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-mono">
                      <div className="font-bold text-slate-900 dark:text-white">{r.recordCode}</div>
                      <div className="text-[11px] text-slate-500">{r.reportDate}</div>
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-[#0077B6] dark:text-sky-300">
                      {r.sourceGroup}
                    </td>
                    <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white">
                      {r.itemName}
                      {r.notes && (
                        <div className="text-[11px] font-normal text-slate-500 mt-0.5">{r.notes}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {r.qty} {r.unit}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{r.area || '-'}</td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{r.officerName}</td>
                    <td className="px-4 py-2.5">
                      <select
                        value={r.status}
                        onChange={(e) =>
                          handleStatusChange(
                            r.id,
                            e.target.value as 'Tersedia' | 'Permintaan' | 'Dikirim' | 'Selesai',
                          )
                        }
                        className="px-2 py-1 rounded-lg glass-sunken text-[11px] font-semibold text-slate-800 dark:text-white"
                      >
                        <option value="Permintaan">Permintaan</option>
                        <option value="Tersedia">Tersedia</option>
                        <option value="Dikirim">Dikirim</option>
                        <option value="Selesai">Selesai</option>
                      </select>
                    </td>
                    {canDelete && (
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id)}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                          title="Hapus"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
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
