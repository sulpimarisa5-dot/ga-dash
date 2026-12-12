import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  CreditCard,
  Download,
  Plus,
  Radio,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  DashboardFleetDailyChecklistSummary,
  DepartmentRecord,
  ErpMenuId,
  ErpRoleCode,
  RolePermissionEntry,
  SelectedChecklistVehicle,
  VehicleCardUsageRecord,
  VehicleRecord,
} from '../../../types/erp';
import { erpApi } from '../../../utils/erpApi';
import {
  formatIdr,
  getCurrentTransportationShift,
  hasModulePermission,
} from '../../../utils/erpLogic';
import { exportRowsToExcel } from '../../../utils/exportUtils';
import { HorizontalBarBreakdown } from '../ErpCharts';
import { TransportationChecklistMonitorCard } from '../TransportationChecklistMonitorCard';

interface FleetManagementModuleProps {
  token: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
  userName: string;
  departments: DepartmentRecord[];
  fleetDailyStatus?: DashboardFleetDailyChecklistSummary;
  selectedShift?: 'P' | 'S' | 'M';
  onSelectShift?: (shift: 'P' | 'S' | 'M') => void;
  sectionMode?: 'checklist' | 'usage';
  onSelectVehicle?: (vehicle: SelectedChecklistVehicle) => void;
  onNavigate?: (menu: ErpMenuId) => void;
  onChecklistChanged?: () => void | Promise<void>;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function FleetManagementModule({
  token,
  roleCode,
  permissions,
  userName,
  fleetDailyStatus,
  selectedShift,
  onSelectShift,
  sectionMode = 'checklist',
  onSelectVehicle,
  onNavigate,
  onChecklistChanged,
}: FleetManagementModuleProps) {
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [cardRecords, setCardRecords] = useState<VehicleCardUsageRecord[]>([]);
  const [cardTab, setCardTab] = useState<'RFID' | 'Elektronik'>('RFID');
  const [localShift, setLocalShift] = useState<'P' | 'S' | 'M'>(() => getCurrentTransportationShift());
  const activeMonitorShift = selectedShift ?? localShift;
  const handleSelectMonitorShift = (shift: 'P' | 'S' | 'M') => {
    setLocalShift(shift);
    onSelectShift?.(shift);
  };
  const [error, setError] = useState<string | null>(null);

  // Modal Tambah Pemakaian Kartu (RFID / Elektronik)
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [cVehicleId, setCVehicleId] = useState('');
  const [cCardNumber, setCCardNumber] = useState('');
  const [cDriver, setCDriver] = useState('');
  const [cDate, setCDate] = useState(() => getTodayIso());
  const [cLocation, setCLocation] = useState('');
  const [cPurpose, setCPurpose] = useState('');
  const [cFuelLiters, setCFuelLiters] = useState('0');
  const [cAmount, setCAmount] = useState('0');
  const [cBalanceAfter, setCBalanceAfter] = useState('0');
  const [cStatus, setCStatus] = useState<VehicleCardUsageRecord['status']>('Selesai');
  const [cNotes, setCNotes] = useState('');

  // Analitik Penggunaan Kendaraan Filters
  const [fltVeh, setFltVeh] = useState('ALL');
  const [fltDriver, setFltDriver] = useState('ALL');
  const [fltCardType, setFltCardType] = useState<'ALL' | 'RFID' | 'Elektronik'>('ALL');

  const canCreate = hasModulePermission(roleCode, permissions, 'fleet', 'create');
  const canEdit = hasModulePermission(roleCode, permissions, 'fleet', 'edit');

  const load = useCallback(async () => {
    try {
      const [fleetRes, cardRes] = await Promise.all([
        erpApi.getFleet(token),
        erpApi.getVehicleCardUsage(token).catch(() => ({ records: [] })),
      ]);
      setVehicles(fleetRes.vehicles);
      setCardRecords(cardRes.records);
      if (fleetRes.vehicles[0]) {
        setCVehicleId((prev) => prev || fleetRes.vehicles[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data armada.');
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const openCardForm = () => {
    setError(null);
    const defaultVeh = vehicles[0];
    if (defaultVeh) {
      setCVehicleId(defaultVeh.id);
      setCDriver(defaultVeh.driver || '');
    }
    setCCardNumber('');
    setCDate(getTodayIso());
    setCLocation('');
    setCPurpose('');
    setCFuelLiters('0');
    setCAmount('0');
    setCBalanceAfter('0');
    setCStatus('Selesai');
    setCNotes('');
    setCardModalOpen(true);
  };

  const handleCardVehicleChange = (vid: string) => {
    setCVehicleId(vid);
    const v = vehicles.find((x) => x.id === vid);
    if (v?.driver) setCDriver(v.driver);
  };

  const handleSaveCardUsage = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await erpApi.createVehicleCardUsage(token, {
        cardType: cardTab,
        cardNumber: cCardNumber.trim(),
        vehicleId: cVehicleId,
        driver: cDriver.trim(),
        usageDate: cDate,
        location: cLocation.trim(),
        purpose: cPurpose.trim(),
        fuelLiters: cardTab === 'RFID' ? Number(cFuelLiters) || 0 : 0,
        amount: Number(cAmount) || 0,
        balanceAfter: Number(cBalanceAfter) || 0,
        status: cStatus,
        notes: cNotes.trim(),
      });
      setCardModalOpen(false);
      await load();
      await onChecklistChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan rekap pemakaian kartu.');
    }
  };

  const handleUpdateCardStatus = async (id: string, status: VehicleCardUsageRecord['status']) => {
    setError(null);
    try {
      await erpApi.updateVehicleCardUsage(token, id, { status });
      await load();
      await onChecklistChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status pemakaian kartu.');
    }
  };

  const handleDeleteCardUsage = async (id: string) => {
    setError(null);
    try {
      await erpApi.deleteVehicleCardUsage(token, id);
      await load();
      await onChecklistChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus catatan pemakaian kartu.');
    }
  };

  const rfidRecords = useMemo(() => cardRecords.filter((r) => r.cardType === 'RFID'), [cardRecords]);
  const electronicRecords = useMemo(() => cardRecords.filter((r) => r.cardType === 'Elektronik'), [cardRecords]);
  const activeCardRecords = cardTab === 'RFID' ? rfidRecords : electronicRecords;

  const activeTabAmount = activeCardRecords.reduce((s, r) => s + r.amount, 0);
  const activeTabFuel = activeCardRecords.reduce((s, r) => s + r.fuelLiters, 0);
  const activeTabIssues = activeCardRecords.filter((r) => r.status !== 'Selesai').length;

  // Analitik Penggunaan Kendaraan (dari seluruh rekap Kartu RFID & Elektronik)
  const filteredAnalyticsRecords = useMemo(() => {
    return cardRecords.filter((r) => {
      if (fltVeh !== 'ALL' && r.vehicleId !== fltVeh) return false;
      if (fltDriver !== 'ALL' && r.driver !== fltDriver) return false;
      if (fltCardType !== 'ALL' && r.cardType !== fltCardType) return false;
      return true;
    });
  }, [cardRecords, fltVeh, fltDriver, fltCardType]);

  const analyticsByVehicle = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of filteredAnalyticsRecords) {
      const label = `${r.plateNumber} — ${r.vehicleName}`;
      map.set(label, (map.get(label) ?? 0) + r.amount);
    }
    return Array.from(map.entries()).map(([label, value]) => ({ label, value }));
  }, [filteredAnalyticsRecords]);

  const analyticsByCardType = useMemo(() => {
    const rfidSum = filteredAnalyticsRecords
      .filter((r) => r.cardType === 'RFID')
      .reduce((s, r) => s + r.amount, 0);
    const elecSum = filteredAnalyticsRecords
      .filter((r) => r.cardType === 'Elektronik')
      .reduce((s, r) => s + r.amount, 0);
    return [
      { label: 'Pemakaian Kartu RFID', value: rfidSum },
      { label: 'Pemakaian Kartu Elektronik', value: elecSum },
    ].filter((row) => row.value > 0);
  }, [filteredAnalyticsRecords]);

  const analyticsTotalCost = filteredAnalyticsRecords.reduce((s, r) => s + r.amount, 0);
  const analyticsTotalFuel = filteredAnalyticsRecords.reduce((s, r) => s + r.fuelLiters, 0);
  const driverFilterOptions = useMemo(
    () => Array.from(new Set(cardRecords.map((r) => r.driver).filter(Boolean))),
    [cardRecords],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0B2C5F] dark:text-white">
            {sectionMode === 'usage'
              ? 'Rekap Pemakaian Kendaraan'
              : `Ceklist Kendaraan Operasional (${vehicles.length} Unit)`}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {sectionMode === 'usage'
              ? 'Rekapitulasi pemakaian Kartu RFID, Kartu Elektronik (E-Toll / Parkir), serta analitik penggunaan kendaraan operasional.'
              : 'Pemantauan ceklis operasional 3 shift armada Mayapada Hospital Kuningan — klik kendaraan untuk membuka Kartu Pemeriksaan.'}
          </p>
        </div>

        {sectionMode === 'usage' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(
                  cardTab === 'RFID' ? 'Rekap-Kartu-RFID-Kendaraan' : 'Rekap-Kartu-Elektronik-Kendaraan',
                  cardTab === 'RFID'
                    ? 'Rekap Pemakaian Kartu RFID Kendaraan Operasional'
                    : 'Rekap Pemakaian Kartu Elektronik Kendaraan Operasional',
                  cardTab === 'RFID'
                    ? ['Kode', 'Plat Nomor', 'Kendaraan', 'Nomor Kartu', 'Driver', 'Tanggal', 'Lokasi / SPBU', 'Keperluan', 'Liter BBM', 'Nominal (Rp)', 'Saldo Akhir (Rp)', 'Status', 'Catatan']
                    : ['Kode', 'Plat Nomor', 'Kendaraan', 'Nomor Kartu', 'Driver', 'Tanggal', 'Lokasi / Gerbang Tol', 'Keperluan', 'Nominal (Rp)', 'Saldo Akhir (Rp)', 'Status', 'Catatan'],
                  activeCardRecords.map((r): Record<string, string | number> =>
                    cardTab === 'RFID'
                      ? {
                          Kode: r.recordCode,
                          'Plat Nomor': r.plateNumber,
                          Kendaraan: r.vehicleName,
                          'Nomor Kartu': r.cardNumber,
                          Driver: r.driver,
                          Tanggal: r.usageDate,
                          'Lokasi / SPBU': r.location,
                          Keperluan: r.purpose,
                          'Liter BBM': r.fuelLiters,
                          'Nominal (Rp)': r.amount,
                          'Saldo Akhir (Rp)': r.balanceAfter,
                          Status: r.status,
                          Catatan: r.notes,
                        }
                      : {
                          Kode: r.recordCode,
                          'Plat Nomor': r.plateNumber,
                          Kendaraan: r.vehicleName,
                          'Nomor Kartu': r.cardNumber,
                          Driver: r.driver,
                          Tanggal: r.usageDate,
                          'Lokasi / Gerbang Tol': r.location,
                          Keperluan: r.purpose,
                          'Nominal (Rp)': r.amount,
                          'Saldo Akhir (Rp)': r.balanceAfter,
                          Status: r.status,
                          Catatan: r.notes,
                        },
                  ),
                  { generatedBy: userName },
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-raised text-[#0B2C5F] dark:text-slate-100 text-xs font-semibold hover:brightness-[1.03]"
            >
              <Download className="w-3.5 h-3.5" />
              Export Excel
            </button>

            {canCreate && (
              <button
                type="button"
                onClick={openCardForm}
                className="btn-ocean inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                {cardTab === 'RFID' ? 'Catat Pemakaian Kartu RFID' : 'Catat Pemakaian Kartu Elektronik'}
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl glass-raised border-red-300/80 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* ==================== MODE 1: CEKLIST KENDARAAN OPERASIONAL ==================== */}
      {sectionMode === 'checklist' && (
        <TransportationChecklistMonitorCard
          variant="driver-transport"
          fleetDaily={fleetDailyStatus}
          selectedShift={activeMonitorShift}
          onSelectShift={handleSelectMonitorShift}
          onSelectVehicle={(veh) => {
            if (onSelectVehicle) {
              onSelectVehicle(veh);
            } else if (onNavigate) {
              onNavigate('dashboard-operational-checklist');
            }
          }}
          onOpenChecklist={() => {
            if (onNavigate) {
              onNavigate('dashboard-operational-checklist');
            }
          }}
        />
      )}

      {/* ==================== MODE 2: REKAP PEMAKAIAN KENDARAAN ==================== */}
      {sectionMode === 'usage' && (
        <div className="space-y-6">
          {/* Sub-sub-menu: Pemakaian Kartu RFID | Pemakaian Kartu Elektronik */}
          <div className="glass-sunken p-1.5 rounded-2xl inline-flex flex-wrap gap-1.5 border border-white/80 dark:border-slate-700/60">
            <button
              type="button"
              onClick={() => setCardTab('RFID')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                cardTab === 'RFID'
                  ? 'btn-ocean shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              Pemakaian Kartu RFID ({rfidRecords.length})
            </button>
            <button
              type="button"
              onClick={() => setCardTab('Elektronik')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                cardTab === 'Elektronik'
                  ? 'btn-ocean shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              Pemakaian Kartu Elektronik ({electronicRecords.length})
            </button>
          </div>

          {/* Ringkasan KPI untuk Sub-Sub-Menu Kartu Aktif */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Total Transaksi Kartu {cardTab}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {activeCardRecords.length}
              </div>
            </div>
            {cardTab === 'RFID' ? (
              <div className="glass-raised rounded-2xl p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Total BBM (RFID)</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-[#0077B6] dark:text-sky-400 mt-1">
                  {activeTabFuel.toLocaleString('id-ID')} L
                </div>
              </div>
            ) : (
              <div className="glass-raised rounded-2xl p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Transaksi Selesai</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-[#00A859] mt-1">
                  {activeCardRecords.filter((r) => r.status === 'Selesai').length}
                </div>
              </div>
            )}
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Total Nominal Kartu {cardTab}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#00A859] mt-1">
                {formatIdr(activeTabAmount)}
              </div>
            </div>
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Belum Terlaksana / Tidak Sesuai</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-rose-600 mt-1">
                {activeTabIssues}
              </div>
            </div>
          </div>

          {/* Tabel Rekap Kartu RFID / Kartu Elektronik */}
          <div className="glass-raised rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 dark:bg-slate-900/70 border-b border-slate-200/80 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 font-semibold">Kode</th>
                  <th className="px-4 py-3 font-semibold">Kendaraan</th>
                  <th className="px-4 py-3 font-semibold">Nomor Kartu &amp; Driver</th>
                  <th className="px-4 py-3 font-semibold">Tanggal &amp; Lokasi</th>
                  <th className="px-4 py-3 font-semibold">Keperluan</th>
                  <th className="px-4 py-3 font-semibold">
                    {cardTab === 'RFID' ? 'BBM & Nominal' : 'Nominal & Saldo'}
                  </th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeCardRecords.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400 dark:text-slate-500">
                      Belum ada catatan pemakaian Kartu {cardTab}. Klik tombol &ldquo;Catat Pemakaian Kartu {cardTab}&rdquo; untuk menambahkan data.
                    </td>
                  </tr>
                ) : (
                  activeCardRecords.map((r) => (
                    <tr key={r.id} className="hover:bg-white/60 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono font-semibold text-[#1D63B8] dark:text-sky-400">
                        {r.recordCode}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{r.plateNumber}</div>
                        <div className="text-[11px] text-slate-500">{r.vehicleName}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                          {r.cardNumber || '-'}
                        </div>
                        <div className="text-[11px] text-slate-500">Driver: {r.driver || '-'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-slate-800 dark:text-slate-100">{r.usageDate}</div>
                        <div className="text-[11px] text-slate-500">{r.location || '-'}</div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="text-slate-800 dark:text-slate-100">{r.purpose || '-'}</div>
                        {r.notes && <div className="text-[11px] text-slate-400 mt-0.5">{r.notes}</div>}
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {cardTab === 'RFID' && (
                          <div className="text-[#0077B6] dark:text-sky-400 font-semibold">
                            {r.fuelLiters} L
                          </div>
                        )}
                        <div className="font-semibold text-slate-900 dark:text-white">{formatIdr(r.amount)}</div>
                        <div className="text-[11px] text-slate-500">Saldo: {formatIdr(r.balanceAfter)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                            r.status === 'Selesai'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : r.status === 'Tidak Sesuai'
                              ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                              : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canEdit && r.status !== 'Selesai' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateCardStatus(r.id, 'Selesai')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-semibold hover:bg-emerald-100"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Selesai
                            </button>
                          )}
                          {canEdit && r.status !== 'Tidak Sesuai' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateCardStatus(r.id, 'Tidak Sesuai')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 text-rose-700 text-[11px] font-semibold hover:bg-rose-100"
                            >
                              <AlertTriangle className="w-3 h-3" />
                              Tidak Sesuai
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleDeleteCardUsage(r.id)}
                              title="Hapus catatan"
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* ==================== ANALITIK PENGGUNAAN KENDARAAN ==================== */}
          <section className="space-y-4 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl glass-ocean-header flex items-center justify-center text-white shadow-sm">
                  <BarChart3 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#0B2C5F] dark:text-white">
                    Analitik Penggunaan Kendaraan
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Ringkasan akumulasi pemakaian Kartu RFID &amp; Kartu Elektronik seluruh armada operasional.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter kendaraan"
                  value={fltVeh}
                  onChange={(e) => setFltVeh(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900 text-xs font-medium"
                >
                  <option value="ALL">Semua Kendaraan</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plateNumber} — {v.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter driver"
                  value={fltDriver}
                  onChange={(e) => setFltDriver(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900 text-xs font-medium"
                >
                  <option value="ALL">Semua Pengemudi</option>
                  {driverFilterOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter jenis kartu"
                  value={fltCardType}
                  onChange={(e) => setFltCardType(e.target.value as 'ALL' | 'RFID' | 'Elektronik')}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900 text-xs font-medium"
                >
                  <option value="ALL">Semua Jenis Kartu</option>
                  <option value="RFID">Kartu RFID</option>
                  <option value="Elektronik">Kartu Elektronik</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="glass-raised rounded-2xl p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Total Transaksi Pemakaian</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {filteredAnalyticsRecords.length} Transaksi
                </div>
              </div>
              <div className="glass-raised rounded-2xl p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Total Volume BBM (RFID)</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-[#0077B6] dark:text-sky-400 mt-1">
                  {analyticsTotalFuel.toLocaleString('id-ID')} Liter
                </div>
              </div>
              <div className="glass-raised rounded-2xl p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Total Biaya Pemakaian Kartu</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-[#00A859] mt-1">
                  {formatIdr(analyticsTotalCost)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="glass-raised rounded-2xl p-5">
                <h3 className="text-sm font-bold text-[#0B2C5F] dark:text-white mb-3">
                  Biaya Pemakaian per Kendaraan
                </h3>
                {analyticsByVehicle.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500 py-6 text-center">
                    Belum ada data pemakaian kendaraan pada filter aktif.
                  </p>
                ) : (
                  <HorizontalBarBreakdown rows={analyticsByVehicle} valueFormatter={formatIdr} />
                )}
              </div>
              <div className="glass-raised rounded-2xl p-5">
                <h3 className="text-sm font-bold text-[#0B2C5F] dark:text-white mb-3">
                  Perbandingan Biaya Kartu RFID vs Kartu Elektronik
                </h3>
                {analyticsByCardType.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500 py-6 text-center">
                    Belum ada data transaksi kartu tercatat.
                  </p>
                ) : (
                  <HorizontalBarBreakdown rows={analyticsByCardType} valueFormatter={formatIdr} />
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ==================== MODAL: CATAT PEMAKAIAN KARTU RFID / ELEKTRONIK ==================== */}
      {cardModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveCardUsage}
            className="w-full max-w-xl rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 border border-white/80 dark:border-slate-700 p-5 space-y-3.5 my-auto"
          >
            <h2 className="text-base font-bold text-[#0B2C5F] dark:text-white">
              Catat Pemakaian Kartu {cardTab}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Kendaraan
                </label>
                <select
                  value={cVehicleId}
                  onChange={(e) => handleCardVehicleChange(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plateNumber} — {v.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Nomor Kartu {cardTab}
                </label>
                <input
                  type="text"
                  required
                  value={cCardNumber}
                  onChange={(e) => setCCardNumber(e.target.value)}
                  placeholder={cardTab === 'RFID' ? 'Contoh: RFID-BBM-001' : 'Contoh: E-MONEY-001 / FLAZZ-001'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Driver
                </label>
                <input
                  type="text"
                  required
                  value={cDriver}
                  onChange={(e) => setCDriver(e.target.value)}
                  placeholder="Nama pengemudi"
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Tanggal
                </label>
                <input
                  type="date"
                  required
                  value={cDate}
                  onChange={(e) => setCDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Status
                </label>
                <select
                  value={cStatus}
                  onChange={(e) => setCStatus(e.target.value as VehicleCardUsageRecord['status'])}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="Selesai">Selesai</option>
                  <option value="Belum Terlaksana">Belum Terlaksana</option>
                  <option value="Tidak Sesuai">Tidak Sesuai</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  {cardTab === 'RFID' ? 'Lokasi SPBU / Pengisian' : 'Lokasi Gerbang Tol / Parkir'}
                </label>
                <input
                  type="text"
                  value={cLocation}
                  onChange={(e) => setCLocation(e.target.value)}
                  placeholder={cardTab === 'RFID' ? 'SPBU Pertamina Kuningan' : 'Gerbang Tol Semanggi / Parkir RS'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Keperluan / Tujuan
                </label>
                <input
                  type="text"
                  required
                  value={cPurpose}
                  onChange={(e) => setCPurpose(e.target.value)}
                  placeholder="Operasional pengantaran / rujukan pasien"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            </div>

            <div className={`grid gap-2.5 ${cardTab === 'RFID' ? 'grid-cols-3' : 'grid-cols-2'}`}>
              {cardTab === 'RFID' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    BBM (Liter)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={cFuelLiters}
                    onChange={(e) => setCFuelLiters(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Nominal Biaya (Rp)
                </label>
                <input
                  type="number"
                  value={cAmount}
                  onChange={(e) => setCAmount(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Saldo Akhir (Rp)
                </label>
                <input
                  type="number"
                  value={cBalanceAfter}
                  onChange={(e) => setCBalanceAfter(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Catatan
              </label>
              <textarea
                rows={2}
                value={cNotes}
                onChange={(e) => setCNotes(e.target.value)}
                placeholder="Catatan tambahan / bukti struk (opsional)..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs resize-y"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setCardModalOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Batal
              </button>
              <button type="submit" className="btn-ocean px-4 py-2 rounded-xl text-xs font-semibold">
                Simpan Pemakaian
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
