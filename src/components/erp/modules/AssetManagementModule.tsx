import {
  ArrowRightLeft,
  Download,
  Plus,
  QrCode,
  Search,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AssetCategoryRecord,
  AssetMaintenanceRecord,
  AssetRecord,
  AssetTransferRecord,
  DepartmentRecord,
  ErpRoleCode,
  LocationRecord,
  RolePermissionEntry,
} from '../../../types/erp';
import { erpApi } from '../../../utils/erpApi';
import { formatIdr, hasModulePermission } from '../../../utils/erpLogic';
import { exportRowsToExcel } from '../../../utils/exportUtils';
import { ConfirmDialog } from '../ConfirmDialog';
import { HorizontalBarBreakdown } from '../ErpCharts';
import { FacilityTourHistoryPanel } from '../FacilityTourHistoryPanel';
import { OperationalChecklistPanel } from '../OperationalChecklistPanel';
import { QrCodeSvg } from '../QrCodeSvg';

interface AssetManagementModuleProps {
  token: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
  userName: string;
  departments: DepartmentRecord[];
  locations: LocationRecord[];
  assetCategories: AssetCategoryRecord[];
  onChecklistChanged?: () => void | Promise<void>;
}

export function AssetManagementModule({
  token,
  roleCode,
  permissions,
  userName,
  departments,
  locations,
  assetCategories,
  onChecklistChanged,
}: AssetManagementModuleProps) {
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [transfers, setTransfers] = useState<AssetTransferRecord[]>([]);
  const [maintenance, setMaintenance] = useState<AssetMaintenanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'list' | 'transfers' | 'maintenance' | 'checklist'>('list');

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [qrAsset, setQrAsset] = useState<AssetRecord | null>(null);
  const [transferTarget, setTransferTarget] = useState<AssetRecord | null>(null);
  const [maintTarget, setMaintTarget] = useState<AssetRecord | null>(null);
  const [disposeTarget, setDisposeTarget] = useState<AssetRecord | null>(null);

  // Create form
  const [assetCode, setAssetCode] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('2026-11-30');
  const [condition, setCondition] = useState<AssetRecord['condition']>('Baik');
  const [responsiblePerson, setResponsiblePerson] = useState(userName);
  const [description, setDescription] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');

  // Transfer form
  const [toLocationId, setToLocationId] = useState('');
  const [toDepartmentId, setToDepartmentId] = useState('');
  const [transferNotes, setTransferNotes] = useState('');

  // Maint form
  const [maintType, setMaintType] = useState('Perawatan Berkala');
  const [maintVendor, setMaintVendor] = useState('');
  const [maintCost, setMaintCost] = useState('1000000');
  const [maintNotes, setMaintNotes] = useState('');

  const canCreate = hasModulePermission(roleCode, permissions, 'assets', 'create');
  const canEdit = hasModulePermission(roleCode, permissions, 'assets', 'edit');
  const canDelete = hasModulePermission(roleCode, permissions, 'assets', 'delete');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpApi.getAssets(token);
      setAssets(res.assets);
      setTransfers(res.transfers);
      setMaintenance(res.maintenance);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data aset.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!categoryId && assetCategories[0]) setCategoryId(assetCategories[0].id);
    if (!locationId && locations[0]) setLocationId(locations[0].id);
    if (!departmentId && departments[0]) setDepartmentId(departments[0].id);
  }, [assetCategories, locations, departments, categoryId, locationId, departmentId]);

  const filtered = useMemo(() => {
    return assets.filter((a) => {
      const q = search.trim().toLowerCase();
      if (
        q &&
        !a.assetCode.toLowerCase().includes(q) &&
        !a.name.toLowerCase().includes(q) &&
        !a.locationName.toLowerCase().includes(q) &&
        !a.responsiblePerson.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (catFilter !== 'ALL' && a.categoryId !== catFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      return true;
    });
  }, [assets, search, catFilter, statusFilter]);

  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of assets.filter((x) => x.status !== 'Dihapuskan')) {
      map.set(a.categoryName, (map.get(a.categoryName) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([label, value]) => ({ label, value }));
  }, [assets]);

  const byCondition = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of assets) {
      map.set(a.condition, (map.get(a.condition) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([label, value]) => ({ label, value }));
  }, [assets]);

  const handlePhotoUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPhotoUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await erpApi.createAsset(token, {
        assetCode,
        name,
        categoryId,
        locationId,
        departmentId,
        purchaseDate,
        purchaseValue: 0,
        condition,
        responsiblePerson,
        description,
        photoUrl,
      });
      setCreateOpen(false);
      setAssetCode('');
      setName('');
      setPhotoUrl('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftarkan aset.');
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTarget) return;
    try {
      await erpApi.transferAsset(token, transferTarget.id, {
        toLocationId: toLocationId || locations[0]?.id,
        toDepartmentId: toDepartmentId || departments[0]?.id,
        notes: transferNotes,
      });
      setTransferTarget(null);
      setTransferNotes('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memindahkan aset.');
    }
  };

  const handleMaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!maintTarget) return;
    try {
      await erpApi.addAssetMaintenance(token, maintTarget.id, {
        maintenanceType: maintType,
        vendor: maintVendor,
        cost: Number(maintCost) || 0,
        status: 'Proses',
        notes: maintNotes,
      });
      setMaintTarget(null);
      setMaintVendor('');
      setMaintNotes('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat pemeliharaan.');
    }
  };

  const handleDispose = async () => {
    if (!disposeTarget) return;
    try {
      await erpApi.updateAsset(token, disposeTarget.id, { status: 'Dihapuskan' });
      setDisposeTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapuskan aset.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Aset Non Medis Divisi GA
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Inventarisasi aset, pelabelan QR Code, mutasi antar unit, pemeliharaan, dan penghapusan aset.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                'Daftar-Aset-GA',
                'Laporan Inventaris Aset Divisi GA',
                ['Kode Aset', 'Nama Aset', 'Kategori', 'Lokasi', 'Departemen', 'Kondisi', 'Status', 'PIC'],
                filtered.map((a) => ({
                  'Kode Aset': a.assetCode,
                  'Nama Aset': a.name,
                  Kategori: a.categoryName,
                  Lokasi: a.locationName,
                  Departemen: a.departmentName,
                  Kondisi: a.condition,
                  Status: a.status,
                  PIC: a.responsiblePerson,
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
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Aset
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* KPIs + Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div className="glass-raised rounded-2xl p-4 flex flex-col justify-center space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Aset Aktif</div>
          <div className="text-3xl font-bold font-mono tabular-nums text-[#0077B6] dark:text-sky-400">
            {assets.filter((a) => a.status !== 'Dihapuskan').length}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Dari {assets.length} total aset terdaftar
          </div>
        </div>

        <div className="lg:col-span-2 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <h2 className="text-xs font-bold text-slate-900 dark:text-white mb-2.5">Aset per Kategori</h2>
          <HorizontalBarBreakdown rows={byCategory} valueFormatter={(v) => `${v} unit`} />
        </div>

        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4">
          <h2 className="text-xs font-bold text-slate-900 dark:text-white mb-2.5">Kondisi Aset</h2>
          <HorizontalBarBreakdown rows={byCondition} valueFormatter={(v) => `${v} unit`} />
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'list', label: `Daftar Aset (${assets.length})` },
          { id: 'transfers', label: `Riwayat Mutasi (${transfers.length})` },
          { id: 'maintenance', label: `Riwayat Pemeliharaan (${maintenance.length})` },
          { id: 'checklist', label: 'Checklist & Monitoring Bagian' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              tab === t.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'list' && (
        <>
          <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari kode aset, nama, lokasi, atau penanggung jawab..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
            </div>
            <select
              aria-label="Filter kategori aset"
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
            >
              <option value="ALL">Semua Kategori</option>
              {assetCategories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              aria-label="Filter status aset"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
            >
              <option value="ALL">Semua Status</option>
              <option value="Aktif">Aktif</option>
              <option value="Pemeliharaan">Pemeliharaan</option>
              <option value="Dipindahkan">Dipindahkan</option>
              <option value="Dihapuskan">Dihapuskan</option>
            </select>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Kode</th>
                    <th className="px-4 py-3 font-semibold">Nama Aset</th>
                    <th className="px-4 py-3 font-semibold">Kategori</th>
                    <th className="px-4 py-3 font-semibold">Lokasi &amp; Unit</th>
                    <th className="px-4 py-3 font-semibold">Kondisi / Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {loading ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Memuat aset...</td></tr>
                  ) : paged.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Tidak ada data aset.</td></tr>
                  ) : (
                    paged.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="px-4 py-3 font-mono font-semibold text-blue-600 dark:text-sky-400">
                          {a.assetCode}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white">{a.name}</div>
                          <div className="text-[11px] text-slate-500">PIC: {a.responsiblePerson}</div>
                        </td>
                        <td className="px-4 py-3">{a.categoryName}</td>
                        <td className="px-4 py-3">
                          <div>{a.locationName}</div>
                          <div className="text-[11px] text-slate-500">{a.departmentName}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{a.condition}</span>
                          <span className="text-slate-400"> · </span>
                          <span
                            className={`font-semibold ${
                              a.status === 'Aktif'
                                ? 'text-emerald-600'
                                : a.status === 'Pemeliharaan'
                                ? 'text-amber-600'
                                : a.status === 'Dihapuskan'
                                ? 'text-red-600'
                                : 'text-blue-600'
                            }`}
                          >
                            {a.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setQrAsset(a)}
                              title="Lihat Label QR Code"
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                            </button>
                            {canEdit && a.status !== 'Dihapuskan' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTransferTarget(a);
                                    setToLocationId(a.locationId ?? '');
                                    setToDepartmentId(a.departmentId ?? '');
                                  }}
                                  title="Mutasi / Transfer Aset"
                                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <ArrowRightLeft className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMaintTarget(a)}
                                  title="Catat Pemeliharaan Aset"
                                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Wrench className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            {canDelete && a.status !== 'Dihapuskan' && (
                              <button
                                type="button"
                                onClick={() => setDisposeTarget(a)}
                                title="Hapuskan Aset (Disposal)"
                                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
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
            <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>{filtered.length} total aset</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                >
                  Prev
                </button>
                <span className="font-mono">{page} / {totalPages}</span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {tab === 'transfers' && (
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-semibold">Tanggal</th>
                <th className="px-4 py-3 font-semibold">Aset</th>
                <th className="px-4 py-3 font-semibold">Dari Lokasi / Unit</th>
                <th className="px-4 py-3 font-semibold">Ke Lokasi / Unit</th>
                <th className="px-4 py-3 font-semibold">Petugas</th>
                <th className="px-4 py-3 font-semibold">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {transfers.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3 font-mono">{t.transferDate}</td>
                  <td className="px-4 py-3 font-semibold">{t.assetCode} · {t.assetName}</td>
                  <td className="px-4 py-3">{t.fromLocation} ({t.fromDepartment})</td>
                  <td className="px-4 py-3 font-medium text-blue-600">{t.toLocation} ({t.toDepartment})</td>
                  <td className="px-4 py-3">{t.transferredBy}</td>
                  <td className="px-4 py-3 text-slate-500">{t.notes || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'maintenance' && (
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-semibold">Tanggal</th>
                <th className="px-4 py-3 font-semibold">Aset</th>
                <th className="px-4 py-3 font-semibold">Jenis Pemeliharaan</th>
                <th className="px-4 py-3 font-semibold">Vendor</th>
                <th className="px-4 py-3 font-semibold">Biaya</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {maintenance.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3 font-mono">{m.maintenanceDate}</td>
                  <td className="px-4 py-3 font-semibold">{m.assetCode} · {m.assetName}</td>
                  <td className="px-4 py-3">{m.maintenanceType}</td>
                  <td className="px-4 py-3">{m.vendor || '-'}</td>
                  <td className="px-4 py-3 font-mono">{formatIdr(m.cost)}</td>
                  <td className="px-4 py-3 font-semibold">{m.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'checklist' && (
        <OperationalChecklistPanel
          token={token}
          userName={userName}
          roleCode={roleCode}
          divisionScope="Aset Non Medis"
          canCreate={canCreate}
          canEdit={canEdit || (roleCode === 'USER' && canCreate)}
          onChanged={onChecklistChanged}
        />
      )}

      <FacilityTourHistoryPanel
        token={token}
        divisionFilter="Aset Non Medis"
        userName={userName}
        title="Riwayat Penyelesaian Facility Tour — Aset Non Medis"
      />

      {/* QR Modal */}
      {qrAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 text-center space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Label QR Inventaris GA</h3>
            <div className="flex justify-center">
              <QrCodeSvg value={qrAsset.qrCode ?? qrAsset.assetCode ?? ''} size={150} />
            </div>
            <div className="text-xs space-y-1">
              <div className="font-mono font-bold text-blue-600">{qrAsset.assetCode}</div>
              <div className="font-semibold text-slate-900 dark:text-white">{qrAsset.name}</div>
              <div className="text-slate-500">{qrAsset.locationName} · {qrAsset.departmentName}</div>
            </div>
            {qrAsset.photoUrl && (
              <img src={qrAsset.photoUrl} alt={qrAsset.name} className="w-full h-32 object-cover rounded-lg border border-slate-200" />
            )}
            <button
              type="button"
              onClick={() => setQrAsset(null)}
              className="w-full py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Create Asset Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleCreateAsset} className="w-full max-w-lg rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3 max-h-[90vh] overflow-y-auto">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Registrasi Aset Baru</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Kode Aset (Opsional)</label>
                <input type="text" value={assetCode} onChange={(e) => setAssetCode(e.target.value)} placeholder="Otomatis jika kosong" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tanggal Perolehan</label>
                <input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Nama Aset</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Kategori</label>
                <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                  {assetCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Lokasi</label>
                <select value={locationId} onChange={(e) => setLocationId(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                  {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Departemen</label>
                <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Kondisi</label>
                <select value={condition} onChange={(e) => setCondition(e.target.value as AssetRecord['condition'])} className="w-full px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                  <option value="Baik">Baik</option>
                  <option value="Perlu Perbaikan">Perlu Perbaikan</option>
                  <option value="Rusak">Rusak</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Penanggung Jawab</label>
                <input type="text" value={responsiblePerson} onChange={(e) => setResponsiblePerson(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Deskripsi / Spesifikasi</label>
              <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Foto Aset (Opsional)</label>
              <input type="file" accept="image/*" onChange={(e) => handlePhotoUpload(e.target.files?.[0])} className="text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Simpan Aset</button>
            </div>
          </form>
        </div>
      )}

      {/* Transfer Modal */}
      {transferTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleTransfer} className="w-full max-w-md rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Mutasi Aset {transferTarget.assetCode}</h2>
            <div>
              <label className="block text-xs font-semibold mb-1">Lokasi Tujuan</label>
              <select value={toLocationId} onChange={(e) => setToLocationId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Departemen Tujuan</label>
              <select value={toDepartmentId} onChange={(e) => setToDepartmentId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Keterangan Mutasi</label>
              <input type="text" value={transferNotes} onChange={(e) => setTransferNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setTransferTarget(null)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Proses Mutasi</button>
            </div>
          </form>
        </div>
      )}

      {/* Maintenance Modal */}
      {maintTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleMaint} className="w-full max-w-md rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Pemeliharaan {maintTarget.assetCode}</h2>
            <div>
              <label className="block text-xs font-semibold mb-1">Jenis Perbaikan / Servis</label>
              <input type="text" required value={maintType} onChange={(e) => setMaintType(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Vendor</label>
                <input type="text" value={maintVendor} onChange={(e) => setMaintVendor(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Estimasi Biaya (Rp)</label>
                <input type="number" value={maintCost} onChange={(e) => setMaintCost(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Catatan</label>
              <input type="text" value={maintNotes} onChange={(e) => setMaintNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setMaintTarget(null)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Simpan Pemeliharaan</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(disposeTarget)}
        title="Penghapusan Aset (Disposal)"
        description={`Aset ${disposeTarget?.assetCode} (${disposeTarget?.name}) akan ditandai berstatus Dihapuskan dan tetap tersimpan dalam arsip audit.`}
        confirmLabel="Ya, Hapuskan Aset"
        danger
        onConfirm={handleDispose}
        onCancel={() => setDisposeTarget(null)}
      />
    </div>
  );
}
