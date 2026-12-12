import { CheckCircle2, Download, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ErpRoleCode,
  MasterItemRecord,
  ParkingTransactionRecord,
  RolePermissionEntry,
} from '../../../types/erp';
import { erpApi } from '../../../utils/erpApi';
import {
  calculateNetRevenue,
  formatIdr,
  formatShortIdr,
  hasModulePermission,
} from '../../../utils/erpLogic';
import { exportRowsToExcel } from '../../../utils/exportUtils';
import { DonutStatusChart, HorizontalBarBreakdown, RevenueBarChart } from '../ErpCharts';
import { OperationalChecklistPanel } from '../OperationalChecklistPanel';

interface ParkingRevenueModuleProps {
  token: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
  userName: string;
  masterItems: MasterItemRecord[];
  onChecklistChanged?: () => void | Promise<void>;
}

export function ParkingRevenueModule({
  token,
  roleCode,
  permissions,
  userName,
  masterItems,
  onChecklistChanged,
}: ParkingRevenueModuleProps) {
  const [transactions, setTransactions] = useState<ParkingTransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [shiftFilter, setShiftFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [periodMode, setPeriodMode] = useState<'Harian' | 'Mingguan' | 'Bulanan' | 'Tahunan'>('Harian');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create form
  const [txDate, setTxDate] = useState('2026-11-30');
  const [shift, setShift] = useState<'Pagi' | 'Siang' | 'Malam'>('Siang');
  const [cashier, setCashier] = useState('Sari Dewi');
  const [parkingType, setParkingType] = useState('Mobil Umum / Pasien');
  const [txCount, setTxCount] = useState('320');
  const [gross, setGross] = useState('4800000');
  const [discount, setDiscount] = useState('100000');
  const [refund, setRefund] = useState('0');
  const [cashPay, setCashPay] = useState('1500000');
  const [nonCashPay, setNonCashPay] = useState('3200000');
  const [settlementStatus, setSettlementStatus] = useState<'Settled' | 'Pending' | 'Selisih'>('Settled');
  const [notes, setNotes] = useState('');

  const canCreate = hasModulePermission(roleCode, permissions, 'parking-revenue', 'create');
  const canEdit = hasModulePermission(roleCode, permissions, 'parking-revenue', 'edit');
  const parkingTypeOptions = masterItems.filter((m) => m.categoryType === 'parking_type');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpApi.getParkingRevenue(token);
      setTransactions(res.transactions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pendapatan parkir.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    return transactions.filter((t) => {
      if (shiftFilter !== 'ALL' && t.shift !== shiftFilter) return false;
      if (typeFilter !== 'ALL' && t.parkingType !== typeFilter) return false;
      if (statusFilter !== 'ALL' && t.settlementStatus !== statusFilter) return false;
      return true;
    });
  }, [transactions, shiftFilter, typeFilter, statusFilter]);

  const liveNet = calculateNetRevenue(Number(gross), Number(discount), Number(refund));

  const totalNet = filtered.reduce((a, b) => a + b.netRevenue, 0);
  const totalTx = filtered.reduce((a, b) => a + b.transactionCount, 0);
  const totalCash = filtered.reduce((a, b) => a + b.cashPayment, 0);
  const totalNonCash = filtered.reduce((a, b) => a + b.nonCashPayment, 0);

  const byShift = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of filtered) map.set(t.shift, (map.get(t.shift) ?? 0) + t.netRevenue);
    return Array.from(map.entries()).map(([label, value]) => ({ label, value }));
  }, [filtered]);

  const byCashier = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of filtered) map.set(t.cashier, (map.get(t.cashier) ?? 0) + t.netRevenue);
    return Array.from(map.entries()).map(([label, value]) => ({ label, value }));
  }, [filtered]);

  const byType = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of filtered) map.set(t.parkingType, (map.get(t.parkingType) ?? 0) + t.netRevenue);
    return Array.from(map.entries()).map(([label, value]) => ({ label, value }));
  }, [filtered]);

  const trendSeries = useMemo(() => {
    const map = new Map<string, { value: number; secondary: number }>();
    for (const t of [...filtered].reverse()) {
      const key =
        periodMode === 'Bulanan'
          ? t.txDate.slice(0, 7)
          : periodMode === 'Tahunan'
          ? t.txDate.slice(0, 4)
          : periodMode === 'Mingguan'
          ? `W-${t.txDate.slice(5, 10)}`
          : t.txDate.slice(5);
      const cur = map.get(key) ?? { value: 0, secondary: 0 };
      cur.value += t.netRevenue;
      cur.secondary += t.nonCashPayment;
      map.set(key, cur);
    }
    return Array.from(map.entries()).slice(-7).map(([label, v]) => ({ label, ...v }));
  }, [filtered, periodMode]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await erpApi.createParkingTransaction(token, {
        txDate,
        shift,
        cashier,
        parkingType,
        transactionCount: Number(txCount) || 0,
        grossRevenue: Number(gross) || 0,
        discount: Number(discount) || 0,
        refund: Number(refund) || 0,
        cashPayment: Number(cashPay) || 0,
        nonCashPayment: Number(nonCashPay) || 0,
        settlementStatus,
        notes,
      });
      setOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan transaksi parkir.');
    }
  };

  const handleSettle = async (id: string) => {
    try {
      await erpApi.updateParkingTransaction(token, id, { settlementStatus: 'Settled' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal melakukan settlement.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Parking Revenue & Settlement</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Rekonsiliasi pendapatan parkir harian per shift, kasir, tipe kendaraan, serta Cash vs Non-Cash.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                'Laporan-Pendapatan-Parkir',
                'Laporan Pendapatan Parkir Divisi GA',
                ['Kode', 'Tanggal', 'Shift', 'Kasir', 'Tipe Parkir', 'Jml Tx', 'Bruto', 'Diskon', 'Refund', 'Neto', 'Tunai', 'Non-Tunai', 'Settlement'],
                filtered.map((t) => ({
                  Kode: t.txCode,
                  Tanggal: t.txDate,
                  Shift: t.shift,
                  Kasir: t.cashier,
                  'Tipe Parkir': t.parkingType,
                  'Jml Tx': t.transactionCount,
                  Bruto: t.grossRevenue,
                  Diskon: t.discount,
                  Refund: t.refund,
                  Neto: t.netRevenue,
                  Tunai: t.cashPayment,
                  'Non-Tunai': t.nonCashPayment,
                  Settlement: t.settlementStatus,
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
              onClick={() => setOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Input Pendapatan Shift
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Total Pendapatan Neto</div>
          <div className="text-xl font-bold font-mono text-blue-600 mt-1">{formatIdr(totalNet)}</div>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Volume Transaksi</div>
          <div className="text-xl font-bold font-mono mt-1">{totalTx.toLocaleString('id-ID')} kend.</div>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Pembayaran Tunai</div>
          <div className="text-xl font-bold font-mono text-emerald-600 mt-1">{formatShortIdr(totalCash)}</div>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">Non-Tunai (QRIS/Flazz)</div>
          <div className="text-xl font-bold font-mono text-indigo-600 mt-1">{formatShortIdr(totalNonCash)}</div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-bold">Tren Pendapatan Parkir</h2>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5">
              {(['Harian', 'Mingguan', 'Bulanan', 'Tahunan'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPeriodMode(m)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium ${periodMode === m ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <RevenueBarChart items={trendSeries} />
        </div>
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5">
          <h2 className="text-sm font-bold mb-3">Komposisi Tunai vs Non-Tunai</h2>
          <DonutStatusChart
            segments={[
              { label: 'Tunai', count: Math.round(totalCash / 1000), color: '#16A34A' },
              { label: 'Non-Tunai', count: Math.round(totalNonCash / 1000), color: '#2563EB' },
            ]}
            centerValue={`${totalCash + totalNonCash > 0 ? Math.round((totalNonCash / (totalCash + totalNonCash)) * 100) : 0}%`}
            centerLabel="Non-Tunai"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <h2 className="text-xs font-bold mb-2.5">Pendapatan per Shift</h2>
          <HorizontalBarBreakdown rows={byShift} valueFormatter={formatShortIdr} />
        </div>
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <h2 className="text-xs font-bold mb-2.5">Pendapatan per Kasir</h2>
          <HorizontalBarBreakdown rows={byCashier} valueFormatter={formatShortIdr} />
        </div>
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <h2 className="text-xs font-bold mb-2.5">Pendapatan per Tipe Parkir</h2>
          <HorizontalBarBreakdown rows={byType} valueFormatter={formatShortIdr} />
        </div>
      </div>

      {/* Filters & Table */}
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap gap-3">
        <select aria-label="Filter shift" value={shiftFilter} onChange={(e) => setShiftFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs">
          <option value="ALL">Semua Shift</option>
          <option value="Pagi">Pagi</option>
          <option value="Siang">Siang</option>
          <option value="Malam">Malam</option>
        </select>
        <select aria-label="Filter tipe parkir" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs">
          <option value="ALL">Semua Tipe Parkir</option>
          {parkingTypeOptions.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
        </select>
        <select aria-label="Filter settlement" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs">
          <option value="ALL">Semua Settlement</option>
          <option value="Settled">Settled</option>
          <option value="Pending">Pending</option>
          <option value="Selisih">Selisih</option>
        </select>
      </div>

      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="px-4 py-3 font-semibold">Kode & Tanggal</th>
              <th className="px-4 py-3 font-semibold">Shift & Kasir</th>
              <th className="px-4 py-3 font-semibold">Tipe Parkir</th>
              <th className="px-4 py-3 font-semibold">Bruto / Potongan</th>
              <th className="px-4 py-3 font-semibold">Neto</th>
              <th className="px-4 py-3 font-semibold">Settlement</th>
              <th className="px-4 py-3 font-semibold text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">Memuat data...</td></tr>
            ) : (
              filtered.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3">
                    <div className="font-mono font-semibold text-blue-600">{t.txCode}</div>
                    <div className="text-[11px] font-mono text-slate-500">{t.txDate}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold">{t.shift} · {t.cashier}</div>
                    <div className="text-[11px] text-slate-500">{t.transactionCount} transaksi</div>
                  </td>
                  <td className="px-4 py-3">{t.parkingType}</td>
                  <td className="px-4 py-3 font-mono">
                    <div>{formatIdr(t.grossRevenue)}</div>
                    <div className="text-[11px] text-slate-500">Disk: {formatIdr(t.discount)} · Ref: {formatIdr(t.refund)}</div>
                  </td>
                  <td className="px-4 py-3 font-mono font-bold text-slate-900 dark:text-white">{formatIdr(t.netRevenue)}</td>
                  <td className="px-4 py-3 font-semibold">{t.settlementStatus}</td>
                  <td className="px-4 py-3 text-right">
                    {canEdit && t.settlementStatus !== 'Settled' && (
                      <button
                        type="button"
                        onClick={() => handleSettle(t.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 text-[11px] font-semibold"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Settle
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleCreate} className="w-full max-w-lg rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3 max-h-[90vh] overflow-y-auto">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Input Pendapatan Parkir Shift</h2>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Tanggal</label>
                <input type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Shift</label>
                <select value={shift} onChange={(e) => setShift(e.target.value as 'Pagi' | 'Siang' | 'Malam')} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                  <option value="Pagi">Pagi</option>
                  <option value="Siang">Siang</option>
                  <option value="Malam">Malam</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Kasir</label>
                <input type="text" required value={cashier} onChange={(e) => setCashier(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Tipe Parkir</label>
                <select value={parkingType} onChange={(e) => setParkingType(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                  {parkingTypeOptions.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Jumlah Kendaraan/Tx</label>
                <input type="number" value={txCount} onChange={(e) => setTxCount(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Bruto (Rp)</label>
                <input type="number" value={gross} onChange={(e) => setGross(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Diskon (Rp)</label>
                <input type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Refund (Rp)</label>
                <input type="number" value={refund} onChange={(e) => setRefund(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono" />
              </div>
            </div>
            <div className="rounded-lg bg-blue-50 dark:bg-blue-950/30 p-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-blue-700 dark:text-sky-300">Pendapatan Neto (Bruto - Diskon - Refund)</span>
              <span className="text-base font-bold font-mono text-blue-700 dark:text-sky-300">{formatIdr(liveNet)}</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Tunai (Rp)</label>
                <input type="number" value={cashPay} onChange={(e) => setCashPay(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Non-Tunai (Rp)</label>
                <input type="number" value={nonCashPay} onChange={(e) => setNonCashPay(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Status Settlement</label>
                <select value={settlementStatus} onChange={(e) => setSettlementStatus(e.target.value as 'Settled' | 'Pending' | 'Selisih')} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                  <option value="Settled">Settled</option>
                  <option value="Pending">Pending</option>
                  <option value="Selisih">Selisih</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Catatan</label>
              <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Simpan Pendapatan</button>
            </div>
          </form>
        </div>
      )}
      <OperationalChecklistPanel
        token={token}
        userName={userName}
        roleCode={roleCode}
        divisionScope="Pengelolaan Parkir"
        subDivisionScope="Pendapatan Parkir"
        canCreate={canCreate}
        canEdit={canEdit || (roleCode === 'USER' && canCreate)}
        onChanged={onChecklistChanged}
      />
    </div>
  );
}
