import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Download,
  Droplets,
  Plus,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  ErpMenuId,
  ErpRoleCode,
  MasterItemRecord,
  RolePermissionEntry,
  VehicleMaintenanceRecord,
  VehicleRecord,
  VehicleTaxRecord,
  VehicleWashScheduleRecord,
} from '../../../types/erp';
import { erpApi } from '../../../utils/erpApi';
import {
  classifyMaintenanceReminder,
  classifyTaxReminder,
  formatIdr,
  hasModulePermission,
} from '../../../utils/erpLogic';
import { exportRowsToExcel } from '../../../utils/exportUtils';

interface MaintTaxProps {
  token: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
  userName: string;
  masterItems: MasterItemRecord[];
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

export function VehicleMaintenanceModule({
  token,
  roleCode,
  permissions,
  userName,
  onChecklistChanged,
}: MaintTaxProps) {
  const [subTab, setSubTab] = useState<'servis' | 'pencucian'>('servis');
  const [records, setRecords] = useState<VehicleMaintenanceRecord[]>([]);
  const [washRecords, setWashRecords] = useState<VehicleWashScheduleRecord[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [openServisModal, setOpenServisModal] = useState(false);
  const [openWashModal, setOpenWashModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form Servis Kendaraan
  const [vehicleId, setVehicleId] = useState('');
  const [serviceType, setServiceType] = useState('');
  const [serviceDate, setServiceDate] = useState(() => getTodayIso());
  const [odometer, setOdometer] = useState('0');
  const [workshop, setWorkshop] = useState('');
  const [serviceCost, setServiceCost] = useState('0');
  const [nextServiceDate, setNextServiceDate] = useState(() => getTodayIso());
  const [nextServiceOdometer, setNextServiceOdometer] = useState('0');
  const [notes, setNotes] = useState('');

  // Form Jadwal Pencucian Kendaraan
  const [washVehicleId, setWashVehicleId] = useState('');
  const [washDate, setWashDate] = useState(() => getTodayIso());
  const [washType, setWashType] = useState('Cuci Body, Interior & Vakum');
  const [washLocation, setWashLocation] = useState('');
  const [washPic, setWashPic] = useState(userName ?? '');
  const [washStatus, setWashStatus] = useState<VehicleWashScheduleRecord['status']>('Terjadwal');
  const [washNotes, setWashNotes] = useState('');

  const canCreate = hasModulePermission(roleCode, permissions, 'vehicle-maintenance', 'create');
  const canEdit = hasModulePermission(roleCode, permissions, 'vehicle-maintenance', 'edit');

  const load = useCallback(async () => {
    try {
      const [mRes, wRes, fRes] = await Promise.all([
        erpApi.getVehicleMaintenance(token),
        erpApi.getVehicleWash(token).catch(() => ({ records: [] })),
        erpApi.getFleet(token),
      ]);
      setRecords(mRes.records);
      setWashRecords(wRes.records);
      setVehicles(fRes.vehicles);
      if (fRes.vehicles[0]) {
        setVehicleId((prev) => prev || fRes.vehicles[0].id);
        setWashVehicleId((prev) => prev || fRes.vehicles[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data perawatan kendaraan.');
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const handleOpenServisModal = () => {
    setError(null);
    if (!vehicleId && vehicles[0]) setVehicleId(vehicles[0].id);
    setServiceType('');
    setServiceDate(getTodayIso());
    setOdometer('0');
    setWorkshop('');
    setServiceCost('0');
    setNextServiceDate(getTodayIso());
    setNextServiceOdometer('0');
    setNotes('');
    setOpenServisModal(true);
  };

  const handleOpenWashModal = () => {
    setError(null);
    if (!washVehicleId && vehicles[0]) setWashVehicleId(vehicles[0].id);
    setWashDate(getTodayIso());
    setWashType('Cuci Body, Interior & Vakum');
    setWashLocation('');
    setWashPic(userName ?? '');
    setWashStatus('Terjadwal');
    setWashNotes('');
    setOpenWashModal(true);
  };

  const handleCreateServis = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!serviceType.trim()) {
      setError('Jenis Servis wajib diisi.');
      return;
    }
    try {
      await erpApi.createVehicleMaintenance(token, {
        vehicleId,
        serviceType: serviceType.trim(),
        serviceDate,
        odometer: Number(odometer) || 0,
        workshop: workshop.trim(),
        serviceCost: Number(serviceCost) || 0,
        nextServiceDate,
        nextServiceOdometer: Number(nextServiceOdometer) || 0,
        status: 'Planned',
        notes: notes.trim(),
      });
      setOpenServisModal(false);
      await load();
      await onChecklistChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan jadwal servis.');
    }
  };

  const handleMarkServisDone = async (id: string) => {
    setError(null);
    try {
      await erpApi.updateVehicleMaintenance(token, id, { status: 'Completed' });
      await load();
      await onChecklistChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status servis.');
    }
  };

  const handleDeleteServis = async (id: string) => {
    setError(null);
    try {
      await erpApi.deleteVehicleMaintenance(token, id);
      await load();
      await onChecklistChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus jadwal servis.');
    }
  };

  const handleCreateWash = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!washType.trim()) {
      setError('Jenis pencucian wajib diisi.');
      return;
    }
    try {
      await erpApi.createVehicleWash(token, {
        vehicleId: washVehicleId,
        washDate,
        washType: washType.trim(),
        location: washLocation.trim(),
        pic: washPic.trim(),
        status: washStatus,
        notes: washNotes.trim(),
      });
      setOpenWashModal(false);
      await load();
      await onChecklistChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan jadwal pencucian kendaraan.');
    }
  };

  const handleUpdateWashStatus = async (id: string, status: VehicleWashScheduleRecord['status']) => {
    setError(null);
    try {
      await erpApi.updateVehicleWash(token, id, { status });
      await load();
      await onChecklistChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status pencucian.');
    }
  };

  const handleDeleteWash = async (id: string) => {
    setError(null);
    try {
      await erpApi.deleteVehicleWash(token, id);
      await load();
      await onChecklistChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus jadwal pencucian.');
    }
  };

  const refDate = new Date();
  const vehMap = new Map(vehicles.map((v) => [v.id, v]));
  const totalCost = records.reduce((a, b) => a + b.serviceCost, 0);

  const washPendingCount = washRecords.filter(
    (w) => w.status === 'Terjadwal' || w.status === 'Belum Terlaksana',
  ).length;
  const washNonCompliantCount = washRecords.filter((w) => w.status === 'Tidak Sesuai').length;
  const washDoneCount = washRecords.filter((w) => w.status === 'Selesai').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0B2C5F] dark:text-white">Perawatan Kendaraan</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pengelolaan jadwal servis kendaraan berkala dan jadwal pencucian armada operasional Mayapada Hospital Kuningan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subTab === 'servis' ? (
            <>
              <button
                type="button"
                onClick={() =>
                  exportRowsToExcel(
                    'Laporan-Servis-Kendaraan',
                    'Laporan Servis Kendaraan Operasional',
                    ['Kode Servis', 'Plat Nomor', 'Nama Kendaraan', 'Jenis Servis', 'Bengkel', 'Odometer', 'Biaya', 'Jadwal Berikutnya', 'Status'],
                    records.map((r) => ({
                      'Kode Servis': r.maintenanceCode,
                      'Plat Nomor': r.plateNumber,
                      'Nama Kendaraan': r.vehicleName,
                      'Jenis Servis': r.serviceType,
                      Bengkel: r.workshop,
                      Odometer: r.odometer,
                      Biaya: r.serviceCost,
                      'Jadwal Berikutnya': r.nextServiceDate,
                      Status: r.status,
                    })),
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
                  onClick={handleOpenServisModal}
                  className="btn-ocean inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Jadwalkan Servis
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  exportRowsToExcel(
                    'Jadwal-Pencucian-Kendaraan',
                    'Laporan Jadwal Pencucian Kendaraan Operasional',
                    ['Kode', 'Plat Nomor', 'Kendaraan', 'Tanggal', 'Jenis Pencucian', 'Lokasi / Vendor', 'PIC', 'Status', 'Catatan'],
                    washRecords.map((w) => ({
                      Kode: w.washCode,
                      'Plat Nomor': w.plateNumber,
                      Kendaraan: w.vehicleName,
                      Tanggal: w.washDate,
                      'Jenis Pencucian': w.washType,
                      'Lokasi / Vendor': w.location,
                      PIC: w.pic,
                      Status: w.status,
                      Catatan: w.notes,
                    })),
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
                  onClick={handleOpenWashModal}
                  className="btn-fresh inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Jadwal Pencucian
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Sub-sub-menu switcher: Servis Kendaraan | Jadwal Pencucian Kendaraan */}
      <div className="glass-sunken p-1.5 rounded-2xl inline-flex flex-wrap gap-1.5 border border-white/80 dark:border-slate-700/60">
        <button
          type="button"
          onClick={() => setSubTab('servis')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            subTab === 'servis'
              ? 'btn-ocean shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60'
          }`}
        >
          <Wrench className="w-3.5 h-3.5" />
          Servis Kendaraan ({records.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('pencucian')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            subTab === 'pencucian'
              ? 'btn-ocean shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60'
          }`}
        >
          <Droplets className="w-3.5 h-3.5" />
          Jadwal Pencucian Kendaraan ({washRecords.length})
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl glass-raised border border-red-300/80 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* ==================== SUB-SUB-MENU 1: SERVIS KENDARAAN ==================== */}
      {subTab === 'servis' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Total Jadwal Servis</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {records.length}
              </div>
            </div>
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Belum Terlaksana / Overdue</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-rose-600 mt-1">
                {records.filter((r) => r.status !== 'Completed').length}
              </div>
            </div>
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Pengingat Aktif (≤30 Hari)</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-1">
                {
                  records.filter((r) =>
                    ['7 Hari', '14 Hari', '30 Hari'].includes(
                      classifyMaintenanceReminder(
                        r.nextServiceDate,
                        vehMap.get(r.vehicleId)?.currentOdometer ?? r.odometer,
                        r.nextServiceOdometer,
                        r.status,
                        refDate,
                      ).tier,
                    ),
                  ).length
                }
              </div>
            </div>
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Total Biaya Servis</div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#0077B6] dark:text-sky-400 mt-1">
                {formatIdr(totalCost)}
              </div>
            </div>
          </div>

          <div className="glass-raised rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 dark:bg-slate-900/70 border-b border-slate-200/80 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 font-semibold">Kode</th>
                  <th className="px-4 py-3 font-semibold">Kendaraan</th>
                  <th className="px-4 py-3 font-semibold">Jenis Servis &amp; Bengkel</th>
                  <th className="px-4 py-3 font-semibold">Jadwal Berikutnya</th>
                  <th className="px-4 py-3 font-semibold">Pengingat</th>
                  <th className="px-4 py-3 font-semibold">Biaya</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {records.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400 dark:text-slate-500">
                      Belum ada jadwal servis kendaraan. Klik &ldquo;Jadwalkan Servis&rdquo; untuk menambahkan data baru.
                    </td>
                  </tr>
                ) : (
                  records.map((r) => {
                    const curOdo = vehMap.get(r.vehicleId)?.currentOdometer ?? r.odometer;
                    const rem = classifyMaintenanceReminder(
                      r.nextServiceDate,
                      curOdo,
                      r.nextServiceOdometer,
                      r.status,
                      refDate,
                    );
                    return (
                      <tr key={r.id} className="hover:bg-white/60 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono font-semibold text-[#1D63B8] dark:text-sky-400">
                          {r.maintenanceCode}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white">{r.plateNumber}</div>
                          <div className="text-[11px] text-slate-500">{r.vehicleName}</div>
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <div className="whitespace-pre-wrap text-slate-800 dark:text-slate-100">{r.serviceType}</div>
                          {r.workshop && <div className="text-[11px] text-slate-500 mt-0.5">{r.workshop}</div>}
                          {r.notes && <div className="text-[11px] text-slate-400 mt-0.5">Catatan: {r.notes}</div>}
                        </td>
                        <td className="px-4 py-3 font-mono">
                          <div>{r.nextServiceDate || '-'}</div>
                          {r.nextServiceOdometer > 0 && (
                            <div className="text-[11px] text-slate-500">
                              Target {r.nextServiceOdometer.toLocaleString('id-ID')} km
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              rem.tier === 'Overdue'
                                ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                                : rem.tier === '7 Hari'
                                ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                                : rem.tier === 'Selesai'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-sky-300'
                            }`}
                          >
                            <BellRing className="w-3 h-3" />
                            {rem.tier}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono">{formatIdr(r.serviceCost)}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              r.status === 'Completed'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                            }`}
                          >
                            {r.status === 'Completed' ? 'Selesai' : 'Belum Terlaksana'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canEdit && r.status !== 'Completed' && (
                              <button
                                type="button"
                                onClick={() => handleMarkServisDone(r.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-semibold hover:bg-emerald-100"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                Selesai
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleDeleteServis(r.id)}
                                title="Hapus jadwal servis"
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== SUB-SUB-MENU 2: JADWAL PENCUCIAN KENDARAAN ==================== */}
      {subTab === 'pencucian' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Total Jadwal Pencucian</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {washRecords.length}
              </div>
            </div>
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Terjadwal / Belum Terlaksana</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-1">
                {washPendingCount}
              </div>
            </div>
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Tidak Sesuai</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-rose-600 mt-1">
                {washNonCompliantCount}
              </div>
            </div>
            <div className="glass-raised rounded-2xl p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Selesai</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#00A859] mt-1">
                {washDoneCount}
              </div>
            </div>
          </div>

          <div className="glass-raised rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 dark:bg-slate-900/70 border-b border-slate-200/80 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 font-semibold">Kode</th>
                  <th className="px-4 py-3 font-semibold">Kendaraan</th>
                  <th className="px-4 py-3 font-semibold">Tanggal</th>
                  <th className="px-4 py-3 font-semibold">Jenis Pencucian &amp; Lokasi</th>
                  <th className="px-4 py-3 font-semibold">PIC</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {washRecords.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-400 dark:text-slate-500">
                      Belum ada jadwal pencucian kendaraan. Klik &ldquo;Tambah Jadwal Pencucian&rdquo; untuk menjadwalkan.
                    </td>
                  </tr>
                ) : (
                  washRecords.map((w) => (
                    <tr key={w.id} className="hover:bg-white/60 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono font-semibold text-[#1D63B8] dark:text-sky-400">
                        {w.washCode}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{w.plateNumber}</div>
                        <div className="text-[11px] text-slate-500">{w.vehicleName}</div>
                      </td>
                      <td className="px-4 py-3 font-mono">{w.washDate}</td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="text-slate-800 dark:text-slate-100 font-medium">{w.washType}</div>
                        {w.location && <div className="text-[11px] text-slate-500">{w.location}</div>}
                        {w.notes && <div className="text-[11px] text-slate-400 mt-0.5">Catatan: {w.notes}</div>}
                      </td>
                      <td className="px-4 py-3">{w.pic || '-'}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                            w.status === 'Selesai'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : w.status === 'Tidak Sesuai'
                              ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                              : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                          }`}
                        >
                          {w.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canEdit && w.status !== 'Selesai' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateWashStatus(w.id, 'Selesai')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-semibold hover:bg-emerald-100"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Selesai
                            </button>
                          )}
                          {canEdit && w.status !== 'Tidak Sesuai' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateWashStatus(w.id, 'Tidak Sesuai')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 text-rose-700 text-[11px] font-semibold hover:bg-rose-100"
                            >
                              <AlertTriangle className="w-3 h-3" />
                              Tidak Sesuai
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleDeleteWash(w.id)}
                              title="Hapus jadwal pencucian"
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
        </div>
      )}

      {/* ==================== MODAL: TAMBAH JADWAL SERVIS KENDARAAN ==================== */}
      {openServisModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateServis}
            className="w-full max-w-lg rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 border border-white/80 dark:border-slate-700 p-5 space-y-3.5 my-auto"
          >
            <h2 className="text-base font-bold text-[#0B2C5F] dark:text-white">
              Tambah Jadwal Servis Kendaraan
            </h2>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Kendaraan
              </label>
              <select
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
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

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Tgl Servis
                </label>
                <input
                  type="date"
                  value={serviceDate}
                  onChange={(e) => setServiceDate(e.target.value)}
                  required
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Odometer (km)
                </label>
                <input
                  type="number"
                  value={odometer}
                  onChange={(e) => setOdometer(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Biaya (Rp)
                </label>
                <input
                  type="number"
                  value={serviceCost}
                  onChange={(e) => setServiceCost(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Bengkel
                </label>
                <input
                  type="text"
                  value={workshop}
                  onChange={(e) => setWorkshop(e.target.value)}
                  placeholder="Nama bengkel"
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Jadwal Berikutnya
                </label>
                <input
                  type="date"
                  value={nextServiceDate}
                  onChange={(e) => setNextServiceDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Target Odo (km)
                </label>
                <input
                  type="number"
                  value={nextServiceOdometer}
                  onChange={(e) => setNextServiceOdometer(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            </div>

            {/* Jenis Servis: textinput diperbesar seperti kolom Keterangan, berada di atas kolom Catatan */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Jenis Servis
              </label>
              <textarea
                rows={3}
                required
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value)}
                placeholder="Uraikan jenis servis, perbaikan, atau penggantian sparepart kendaraan secara lengkap..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs resize-y"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Catatan
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Catatan tambahan (opsional)..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs resize-y"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setOpenServisModal(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="btn-ocean px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Simpan Jadwal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: TAMBAH JADWAL PENCUCIAN KENDARAAN ==================== */}
      {openWashModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateWash}
            className="w-full max-w-lg rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 border border-white/80 dark:border-slate-700 p-5 space-y-3.5 my-auto"
          >
            <h2 className="text-base font-bold text-[#0B2C5F] dark:text-white">
              Tambah Jadwal Pencucian Kendaraan
            </h2>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Kendaraan
              </label>
              <select
                value={washVehicleId}
                onChange={(e) => setWashVehicleId(e.target.value)}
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

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Tanggal Pencucian
                </label>
                <input
                  type="date"
                  value={washDate}
                  onChange={(e) => setWashDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Status Pelaksanaan
                </label>
                <select
                  value={washStatus}
                  onChange={(e) => setWashStatus(e.target.value as VehicleWashScheduleRecord['status'])}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="Terjadwal">Terjadwal</option>
                  <option value="Selesai">Selesai</option>
                  <option value="Belum Terlaksana">Belum Terlaksana</option>
                  <option value="Tidak Sesuai">Tidak Sesuai</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Lokasi / Tempat Cuci
                </label>
                <input
                  type="text"
                  value={washLocation}
                  onChange={(e) => setWashLocation(e.target.value)}
                  placeholder="Area Cuci RS / Vendor Car Wash"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  PIC / Driver
                </label>
                <input
                  type="text"
                  value={washPic}
                  onChange={(e) => setWashPic(e.target.value)}
                  placeholder="Nama petugas / driver"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Jenis Pencucian
              </label>
              <textarea
                rows={2}
                required
                value={washType}
                onChange={(e) => setWashType(e.target.value)}
                placeholder="Contoh: Cuci body lengkap, vakum interior, disinfeksi kabin ambulance..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs resize-y"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Catatan
              </label>
              <textarea
                rows={2}
                value={washNotes}
                onChange={(e) => setWashNotes(e.target.value)}
                placeholder="Catatan hasil pencucian / kendala (opsional)..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs resize-y"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setOpenWashModal(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="btn-fresh px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Simpan Jadwal Pencucian
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function VehicleTaxModule({
  token,
  roleCode,
  permissions,
  userName,
  masterItems,
  onChecklistChanged,
}: MaintTaxProps) {
  const [records, setRecords] = useState<VehicleTaxRecord[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [open, setOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<VehicleTaxRecord | null>(null);
  const [payEvidence, setPayEvidence] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [vehicleId, setVehicleId] = useState('');
  const [taxType, setTaxType] = useState('Pajak Kendaraan Bermotor (PKB Tahunan)');
  const [dueDate, setDueDate] = useState(() => getTodayIso());
  const [amount, setAmount] = useState('0');
  const [pic, setPic] = useState(userName ?? '');
  const [notes, setNotes] = useState('');

  const canCreate = hasModulePermission(roleCode, permissions, 'vehicle-tax', 'create');
  const canEdit = hasModulePermission(roleCode, permissions, 'vehicle-tax', 'edit');
  const taxOptions = masterItems.filter((m) => m.categoryType === 'tax_type');

  const load = useCallback(async () => {
    try {
      const [tRes, fRes] = await Promise.all([
        erpApi.getVehicleTax(token),
        erpApi.getFleet(token),
      ]);
      setRecords(tRes.records);
      setVehicles(fRes.vehicles);
      if (fRes.vehicles[0]) {
        setVehicleId((prev) => prev || fRes.vehicles[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pajak kendaraan.');
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await erpApi.createVehicleTax(token, {
        vehicleId,
        taxType,
        dueDate,
        amount: Number(amount) || 0,
        pic,
        notes,
      });
      setOpen(false);
      await load();
      await onChecklistChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah jadwal pajak.');
    }
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setError(null);
    try {
      await erpApi.updateVehicleTax(token, payTarget.id, {
        paymentStatus: 'Lunas',
        paymentDate: getTodayIso(),
        paymentEvidence: payEvidence || `SSP-${payTarget.taxCode}.pdf`,
      });
      setPayTarget(null);
      setPayEvidence('');
      await load();
      await onChecklistChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat pelunasan pajak.');
    }
  };

  const refDate = new Date();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0B2C5F] dark:text-white">Perizinan Kendaraan (Pajak &amp; Uji KIR)</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pemantauan STNK, PKB, dan uji KIR dengan pengingat bertingkat 90/60/30/14/7 hari serta bukti bayar.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                'Laporan-Pajak-Kendaraan',
                'Laporan Pajak & KIR Kendaraan Operasional',
                ['Kode Pajak', 'Plat Nomor', 'Nama Kendaraan', 'Jenis Pajak', 'Jatuh Tempo', 'Nominal', 'Status Bayar', 'Bukti', 'PIC'],
                records.map((r) => ({
                  'Kode Pajak': r.taxCode,
                  'Plat Nomor': r.plateNumber,
                  'Nama Kendaraan': r.vehicleName,
                  'Jenis Pajak': r.taxType,
                  'Jatuh Tempo': r.dueDate,
                  Nominal: r.amount,
                  'Status Bayar': r.paymentStatus,
                  Bukti: r.paymentEvidence,
                  PIC: r.pic,
                })),
                { generatedBy: userName },
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-raised text-[#0B2C5F] dark:text-slate-100 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="btn-ocean inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Jadwal Pajak / KIR
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl glass-raised border border-red-300/80 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="glass-raised rounded-2xl p-4">
          <div className="text-xs text-slate-500">Total Dokumen Pajak &amp; KIR</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1">{records.length}</div>
        </div>
        <div className="glass-raised rounded-2xl p-4">
          <div className="text-xs text-slate-500">Uji Kendaraan (Uji KIR) Aktif</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-1">
            {records.filter((r) => (r.taxType || '').toUpperCase().includes('KIR') && r.paymentStatus !== 'Lunas').length}
          </div>
        </div>
        <div className="glass-raised rounded-2xl p-4">
          <div className="text-xs text-slate-500">Pajak Kendaraan (PKB / STNK)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0077B6] mt-1">
            {records.filter((r) => !(r.taxType || '').toUpperCase().includes('KIR') && r.paymentStatus !== 'Lunas').length}
          </div>
        </div>
        <div className="glass-raised rounded-2xl p-4">
          <div className="text-xs text-slate-500">Sudah Lunas</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#00A859] mt-1">
            {records.filter((r) => r.paymentStatus === 'Lunas').length}
          </div>
        </div>
      </div>

      <div className="glass-raised rounded-2xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/80 dark:bg-slate-900/70 border-b border-slate-200/80 dark:border-slate-800">
            <tr>
              <th className="px-4 py-3 font-semibold">Kode</th>
              <th className="px-4 py-3 font-semibold">Kendaraan &amp; Plat</th>
              <th className="px-4 py-3 font-semibold">Jenis Pajak / KIR</th>
              <th className="px-4 py-3 font-semibold">Jatuh Tempo</th>
              <th className="px-4 py-3 font-semibold">Pengingat</th>
              <th className="px-4 py-3 font-semibold">Nominal</th>
              <th className="px-4 py-3 font-semibold">Status &amp; Bukti</th>
              <th className="px-4 py-3 font-semibold text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {records.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-slate-400 dark:text-slate-500">
                  Belum ada jadwal pajak atau Uji KIR kendaraan tercatat.
                </td>
              </tr>
            ) : (
              records.map((r) => {
                const rem = classifyTaxReminder(r.dueDate, r.paymentStatus, refDate);
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-[#1D63B8] dark:text-sky-400">{r.taxCode}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{r.plateNumber}</div>
                      <div className="text-[11px] text-slate-500">{r.vehicleName}</div>
                    </td>
                    <td className="px-4 py-3">{r.taxType}</td>
                    <td className="px-4 py-3 font-mono">{r.dueDate}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          rem.tier === 'Overdue'
                            ? 'bg-red-50 text-red-700'
                            : rem.tier === '7 Hari' || rem.tier === '14 Hari'
                            ? 'bg-amber-50 text-amber-700'
                            : rem.tier === 'Lunas'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {rem.tier}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono">{formatIdr(r.amount)}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{r.paymentStatus}</div>
                      {r.paymentEvidence && <div className="text-[11px] text-slate-500 font-mono">{r.paymentEvidence}</div>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canEdit && r.paymentStatus !== 'Lunas' && (
                        <button
                          type="button"
                          onClick={() => setPayTarget(r)}
                          className="btn-ocean px-2.5 py-1 rounded-lg text-[11px] font-semibold"
                        >
                          Catat Pelunasan
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 border border-white/80 dark:border-slate-700 p-5 space-y-3"
          >
            <h2 className="text-base font-bold text-[#0B2C5F] dark:text-white">Tambah Jadwal Pajak / KIR</h2>
            <div>
              <label className="block text-xs font-semibold mb-1">Kendaraan</label>
              <select
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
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
              <label className="block text-xs font-semibold mb-1">Jenis Pajak / KIR</label>
              <select
                value={taxType}
                onChange={(e) => setTaxType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                {taxOptions.length > 0 ? (
                  taxOptions.map((t) => (
                    <option key={t.id} value={t.name}>
                      {t.name}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="Pajak Kendaraan Bermotor (PKB Tahunan)">Pajak Kendaraan Bermotor (PKB Tahunan)</option>
                    <option value="Perpanjangan STNK 5 Tahunan">Perpanjangan STNK 5 Tahunan</option>
                    <option value="Uji KIR Berkala">Uji KIR Berkala</option>
                  </>
                )}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Jatuh Tempo</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Estimasi Nominal (Rp)</label>
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">PIC</label>
              <input
                type="text"
                value={pic}
                onChange={(e) => setPic(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Catatan</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Batal
              </button>
              <button type="submit" className="btn-ocean px-4 py-2 rounded-xl text-xs font-semibold">
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {payTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handlePaySubmit}
            className="w-full max-w-md rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 border border-white/80 dark:border-slate-700 p-5 space-y-3"
          >
            <h2 className="text-base font-bold text-[#0B2C5F] dark:text-white">
              Pelunasan {payTarget.taxCode} ({payTarget.plateNumber})
            </h2>
            <p className="text-xs text-slate-500">Nominal: {formatIdr(payTarget.amount)}</p>
            <div>
              <label className="block text-xs font-semibold mb-1">Nomor Bukti / NTPN / Referensi STNK</label>
              <input
                type="text"
                required
                value={payEvidence}
                onChange={(e) => setPayEvidence(e.target.value)}
                placeholder="BUKTI-PKB-2026.pdf"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Batal
              </button>
              <button type="submit" className="btn-fresh px-4 py-2 rounded-xl text-xs font-semibold">
                Tandai Lunas
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
