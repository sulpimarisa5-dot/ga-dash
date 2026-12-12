import {
  AlertCircle,
  CheckCircle2,
  Droplets,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type {
  ErpMenuId,
  ErpRoleCode,
  HygieneCategoryKey,
  HygieneDispenserItemRecord,
  HygieneRefillLogRecord,
  RolePermissionEntry,
  VehicleHygieneCategory,
} from '../../../types/erp';
import { erpApi } from '../../../utils/erpApi';
import { hasGranularModulePermission } from '../../../utils/erpLogic';
import { FacilityTourHistoryPanel } from '../FacilityTourHistoryPanel';
import { HygieneLogisticsPanel } from '../HygieneLogisticsPanel';
import { MonthlyHygieneFormPanel } from '../MonthlyHygieneFormPanel';
import { VehicleHygieneChecklistPanel } from '../VehicleHygieneChecklistPanel';
import { DivisionOperationsModule } from './DivisionOperationsModule';

interface HygieneModuleProps {
  menuId: ErpMenuId;
  onSelectMenu: (menu: ErpMenuId) => void;
  token: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
  userName: string;
  onChecklistChanged?: () => void | Promise<void>;
}

const HYGIENE_TABS: Array<{ id: ErpMenuId; label: string; categoryKey?: HygieneCategoryKey }> = [
  { id: 'div-hygiene-kendaraan', label: 'Kebersihan Kendaraan Operasional' },
  { id: 'div-hygiene-periodik', label: 'Kebersihan Periodik', categoryKey: 'kebersihan-periodik' },
  { id: 'div-hygiene-coating', label: 'Coating & Kristal Periodik', categoryKey: 'coating-kristal' },
  { id: 'div-hygiene-kulkas', label: 'Ceklist Pembersihan Kulkas' },
  { id: 'div-hygiene-sputum', label: 'Ceklist Pembersihan Wastafel Sputum' },
  { id: 'div-hygiene-dispenser', label: 'Ceklist Pembersihan Dispenser' },
  { id: 'div-hygiene-logistik', label: 'Laporan Logistik' },
  { id: 'div-hygiene-sabun', label: 'Sabun & Sanitizer', categoryKey: 'sabun-sanitizer' },
  { id: 'div-hygiene-tisu', label: 'Tisu', categoryKey: 'tisu' },
  { id: 'div-hygiene-probin', label: 'Pro bin', categoryKey: 'pro-bin' },
  { id: 'div-hygiene-promat', label: 'Pro Mat', categoryKey: 'pro-mat' },
  { id: 'div-hygiene-b3', label: 'Limbah B3 & Medis' },
  { id: 'div-hygiene-pest', label: 'Pest Control & Uji Lab' },
  { id: 'div-hygiene-audit', label: 'Audit Hygiene RS' },
];

const DISPENSER_MENUS = new Set<ErpMenuId>([
  'div-hygiene-sabun',
  'div-hygiene-tisu',
  'div-hygiene-probin',
  'div-hygiene-promat',
  'div-hygiene-periodik',
  'div-hygiene-coating',
]);

const SABUN_PRODUCT_FILTERS = ['Semua', 'Hand Soap Spray', 'Hand Sanitizer', 'Sanitizer SOS'] as const;

export function HygieneModule({
  menuId,
  onSelectMenu,
  token,
  roleCode,
  permissions,
  userName,
  onChecklistChanged,
}: HygieneModuleProps) {
  const canCreate = hasGranularModulePermission(roleCode, permissions, 'hygiene', 'create', 'division-ops');
  const canEdit = hasGranularModulePermission(roleCode, permissions, 'hygiene', 'edit', 'division-ops');
  const canDelete = hasGranularModulePermission(roleCode, permissions, 'hygiene', 'delete', 'division-ops');

  // Vehicle Hygiene state (synced 2-way via DB)
  const [selectedVehCategory, setSelectedVehCategory] = useState<VehicleHygieneCategory>('Mobil');

  // Dispenser / Monitoring state
  const activeTabMeta = HYGIENE_TABS.find((t) => t.id === menuId) ?? HYGIENE_TABS[0];
  const categoryKey = activeTabMeta.categoryKey;
  const isDispenserView = DISPENSER_MENUS.has(menuId) && Boolean(categoryKey);

  const [subTab, setSubTab] = useState<'monitoring' | 'refill' | 'stock'>('monitoring');
  const [items, setItems] = useState<HygieneDispenserItemRecord[]>([]);
  const [refillLogs, setRefillLogs] = useState<HygieneRefillLogRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Filters
  const [productFilter, setProductFilter] = useState<string>('Semua');
  const [vendorFilter, setVendorFilter] = useState<string>('Semua');
  const [areaFilter, setAreaFilter] = useState<string>('Semua');

  // Add Monitoring Check Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newArea, setNewArea] = useState('');
  const [newProductType, setNewProductType] = useState('Hand Soap Spray');
  const [newVendor, setNewVendor] = useState('Hoffman');
  const [newStatusIsi, setNewStatusIsi] = useState<'Terisi Baik' | 'Hampir Habis' | 'Perlu Isi Ulang'>('Terisi Baik');
  const [newStockQty, setNewStockQty] = useState('10');
  const [newStockUnit, setNewStockUnit] = useState('Botol');
  const [newMinStock, setNewMinStock] = useState('4');
  const [newOfficer, setNewOfficer] = useState(userName ?? '');
  const [newNotes, setNewNotes] = useState('');

  // Quick Refill Modal
  const [refillTarget, setRefillTarget] = useState<HygieneDispenserItemRecord | null>(null);
  const [refillQty, setRefillQty] = useState('5');
  const [refillOfficer, setRefillOfficer] = useState(userName ?? '');
  const [refillNotes, setRefillNotes] = useState('');

  const loadMonitoring = useCallback(async () => {
    if (!categoryKey) return;
    setLoading(true);
    setError(null);
    try {
      const res = await erpApi.getHygieneMonitoring(token, categoryKey);
      setItems(res.items);
      setRefillLogs(res.refillLogs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data monitoring Hygiene.');
    } finally {
      setLoading(false);
    }
  }, [token, categoryKey]);

  useEffect(() => {
    setProductFilter('Semua');
    setVendorFilter('Semua');
    setAreaFilter('Semua');
    setSubTab('monitoring');
    if (isDispenserView) {
      loadMonitoring();
    }
  }, [menuId, isDispenserView, loadMonitoring]);

  const vendorOptions = useMemo(() => {
    const set = new Set<string>(items.map((i) => i.vendor).filter(Boolean));
    if (categoryKey === 'sabun-sanitizer') set.add('Hoffman');
    return ['Semua', ...Array.from(set)];
  }, [items, categoryKey]);

  const areaOptions = useMemo(() => {
    const set = new Set<string>(items.map((i) => i.area).filter(Boolean));
    return ['Semua', ...Array.from(set)];
  }, [items]);

  const productOptions = useMemo(() => {
    if (categoryKey === 'sabun-sanitizer') return [...SABUN_PRODUCT_FILTERS];
    const set = new Set<string>(items.map((i) => i.productType).filter(Boolean));
    return ['Semua', ...Array.from(set)];
  }, [items, categoryKey]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (productFilter !== 'Semua' && item.productType !== productFilter) return false;
      if (vendorFilter !== 'Semua' && item.vendor !== vendorFilter) return false;
      if (areaFilter !== 'Semua' && item.area !== areaFilter) return false;
      return true;
    });
  }, [items, productFilter, vendorFilter, areaFilter]);

  const kpis = useMemo(() => {
    const total = filteredItems.length;
    const good = filteredItems.filter((i) => i.statusIsi === 'Terisi Baik').length;
    const low = filteredItems.filter((i) => i.statusIsi === 'Hampir Habis').length;
    const refill = filteredItems.filter((i) => i.statusIsi === 'Perlu Isi Ulang').length;
    return { total, good, low, refill };
  }, [filteredItems]);

  const openAddModal = () => {
    setNewArea('');
    setNewProductType(
      categoryKey === 'sabun-sanitizer'
        ? 'Hand Soap Spray'
        : categoryKey === 'tisu'
          ? 'Tisu Towel Lipat'
          : categoryKey === 'pro-bin'
            ? 'Pro Bin Medis & Sanitary'
            : categoryKey === 'pro-mat'
              ? 'Pro Mat Lobby'
              : categoryKey === 'coating-kristal'
                ? 'Coating & Kristalisasi Marmer'
                : 'General Cleaning Periodik',
    );
    setNewVendor('Hoffman');
    setNewStatusIsi('Terisi Baik');
    setNewStockQty('10');
    setNewStockUnit(categoryKey === 'sabun-sanitizer' ? 'Pouch / Botol' : 'Unit');
    setNewMinStock('4');
    setNewOfficer(userName ?? '');
    setNewNotes('');
    setAddModalOpen(true);
  };

  const handleCreateItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!categoryKey || !newArea.trim()) return;
    setBusyId('create-hygiene');
    setError(null);
    try {
      await erpApi.createHygieneMonitoringItem(token, {
        categoryKey,
        area: newArea.trim(),
        productType: newProductType.trim(),
        vendor: newVendor.trim(),
        statusIsi: newStatusIsi,
        stockQty: Number(newStockQty) || 0,
        stockUnit: newStockUnit.trim() || 'Unit',
        minStock: Number(newMinStock) || 0,
        officerName: newOfficer.trim() || userName,
        notes: newNotes.trim(),
      });
      setAddModalOpen(false);
      await loadMonitoring();
      await onChecklistChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah pengecekan hygiene.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (
    item: HygieneDispenserItemRecord,
    nextStatus: 'Terisi Baik' | 'Hampir Habis' | 'Perlu Isi Ulang',
  ) => {
    setBusyId(item.id);
    setError(null);
    try {
      await erpApi.updateHygieneMonitoringItem(token, item.id, {
        statusIsi: nextStatus,
        officerName: userName,
      });
      await loadMonitoring();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status isi.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRefillSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!refillTarget) return;
    setBusyId(refillTarget.id);
    setError(null);
    try {
      await erpApi.refillHygieneMonitoringItem(token, refillTarget.id, {
        qtyAdded: Math.max(1, Number(refillQty) || 1),
        officerName: refillOfficer.trim() || userName,
        notes: refillNotes.trim(),
      });
      setRefillTarget(null);
      setRefillNotes('');
      await loadMonitoring();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat pengisian ulang.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteItem = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await erpApi.deleteHygieneMonitoringItem(token, id);
      await loadMonitoring();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus data monitoring.');
    } finally {
      setBusyId(null);
    }
  };

  // Delegate legacy Hygiene sub-menus directly to DivisionOperationsModule
  if (
    menuId === 'div-hygiene-b3' ||
    menuId === 'div-hygiene-pest' ||
    menuId === 'div-hygiene-audit'
  ) {
    return (
      <div className="space-y-4">
        <HygieneTabBar activeMenu={menuId} onSelectMenu={onSelectMenu} />
        <DivisionOperationsModule
          menuId={menuId}
          onSelectMenu={onSelectMenu}
          token={token}
          roleCode={roleCode}
          permissions={permissions}
          userName={userName}
          onChecklistChanged={onChecklistChanged}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <HygieneTabBar activeMenu={menuId} onSelectMenu={onSelectMenu} />

      {/* Ocean Blue Header Banner */}
      <div className="glass-ocean-header rounded-2xl p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-100">
            Divisi General Affairs · Modul Hygiene
          </div>
          <h1 className="text-xl font-bold tracking-tight">{activeTabMeta.label}</h1>
          <p className="text-xs text-sky-100/90">
            {menuId === 'div-hygiene-kendaraan'
              ? 'Ceklis harian kebersihan armada operasional (Mobil, Motor, Ambulance) 3 shift tersinkronisasi dengan Operational Checklist & Barcode.'
              : menuId === 'div-hygiene-kulkas' || menuId === 'div-hygiene-sputum' || menuId === 'div-hygiene-dispenser'
                ? 'Form bulanan digital Hygiene tersinkronisasi dengan tab Monthly pada Operational Checklist Monitoring beserta QR Code / Barcode.'
                : menuId === 'div-hygiene-logistik'
                  ? 'Laporan permintaan, pengiriman & pemakaian logistik Gudang Umum, Gudang Farmasi, dan Vendor.'
                  : menuId === 'div-hygiene-periodik' || menuId === 'div-hygiene-coating'
                    ? 'Pemantauan jadwal pengerjaan kebersihan periodik & perawatan lantai gedung.'
                    : 'Monitoring real-time kondisi dispenser, pencatatan pengisian ulang, dan kontrol stok unit area RS.'}
          </p>
        </div>

        {menuId === 'div-hygiene-kendaraan' ? (
          <div className="flex items-center gap-2 bg-white/15 backdrop-blur-md px-3 py-2 rounded-xl border border-white/25">
            <Truck className="w-4 h-4 text-white shrink-0" />
            <label htmlFor="hygiene-vehicle-cat" className="text-xs font-semibold text-white whitespace-nowrap">
              Kategori Armada:
            </label>
            <select
              id="hygiene-vehicle-cat"
              value={selectedVehCategory}
              onChange={(e) => setSelectedVehCategory(e.target.value as VehicleHygieneCategory)}
              className="px-2.5 py-1 rounded-lg bg-white text-slate-900 text-xs font-bold focus:outline-none"
            >
              <option value="Mobil">Mobil</option>
              <option value="Motor">Motor</option>
              <option value="Ambulance">Ambulance</option>
            </select>
          </div>
        ) : (
          isDispenserView &&
          canCreate && (
            <button
              type="button"
              onClick={openAddModal}
              className="btn-fresh inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Tambah Pengecekan
            </button>
          )
        )}
      </div>

      {/* VIEW 1: Kebersihan Kendaraan Operasional */}
      {menuId === 'div-hygiene-kendaraan' && (
        <VehicleHygieneChecklistPanel
          token={token}
          userName={userName}
          initialCategory={selectedVehCategory}
          onSaved={onChecklistChanged}
        />
      )}

      {/* VIEW 1B: Monthly Hygiene Cleaning Forms */}
      {menuId === 'div-hygiene-kulkas' && (
        <MonthlyHygieneFormPanel
          token={token}
          userName={userName}
          formType="kulkas"
          canDelete={canDelete}
        />
      )}
      {menuId === 'div-hygiene-sputum' && (
        <MonthlyHygieneFormPanel
          token={token}
          userName={userName}
          formType="wastafel-sputum"
          canDelete={canDelete}
        />
      )}
      {menuId === 'div-hygiene-dispenser' && (
        <MonthlyHygieneFormPanel
          token={token}
          userName={userName}
          formType="dispenser"
          canDelete={canDelete}
        />
      )}

      {/* VIEW 1C: Laporan Logistik Hygiene */}
      {menuId === 'div-hygiene-logistik' && (
        <HygieneLogisticsPanel
          token={token}
          userName={userName}
          canDelete={canDelete}
        />
      )}

      {/* VIEW 2: Dispenser, Stok & Periodik Views */}
      {isDispenserView && categoryKey && (
        <div className="space-y-4">
          {error && (
            <div className="glass-raised rounded-xl border-red-300 dark:border-red-800 p-3 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)} className="font-semibold hover:underline">
                Tutup
              </button>
            </div>
          )}

          {/* 3 Sub-Tabs for Sabun & Sanitizer, Tisu, Pro Bin, Pro Mat */}
          {categoryKey !== 'kebersihan-periodik' && categoryKey !== 'coating-kristal' && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex glass-sunken p-1 rounded-xl gap-1">
                <button
                  type="button"
                  onClick={() => setSubTab('monitoring')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                    subTab === 'monitoring'
                      ? 'glass-pill-active'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Monitoring Dispenser
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('refill')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                    subTab === 'refill'
                      ? 'glass-pill-active'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Pengisian Ulang ({refillLogs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('stock')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                    subTab === 'stock'
                      ? 'glass-pill-active'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Stok &amp; Pemakaian
                </button>
              </div>
            </div>
          )}

          {/* Empty State for Kebersihan Periodik & Coating Kristal when no items */}
          {(categoryKey === 'kebersihan-periodik' || categoryKey === 'coating-kristal') &&
          !loading &&
          items.length === 0 ? (
            <div className="glass-raised rounded-2xl py-14 px-6 text-center space-y-3">
              <Sparkles className="w-9 h-9 text-[#0077B6] mx-auto opacity-85" />
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {categoryKey === 'kebersihan-periodik'
                    ? 'Belum ada item Kebersihan Periodik'
                    : 'Belum ada item Coating & Kristal Periodik'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Klik tombol &ldquo;+ Tambah Pengecekan&rdquo; untuk menambahkan jadwal atau hasil pengecekan berkala.
                </p>
              </div>
              {canCreate && (
                <button
                  type="button"
                  onClick={openAddModal}
                  className="btn-ocean inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Pengecekan
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Filter Bar */}
              <div className="glass-raised rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                    Jenis Produk:
                  </span>
                  {productOptions.map((prod) => (
                    <button
                      key={prod}
                      type="button"
                      onClick={() => setProductFilter(prod)}
                      className={`px-3 py-1 rounded-xl text-xs font-semibold transition-all ${
                        productFilter === prod
                          ? 'glass-pill-active'
                          : 'glass-sunken text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {prod}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter vendor"
                    value={vendorFilter}
                    onChange={(e) => setVendorFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-xl glass-sunken text-xs font-medium"
                  >
                    {vendorOptions.map((v) => (
                      <option key={v} value={v}>
                        {v === 'Semua' ? 'Vendor: Semua' : `Vendor: ${v}`}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter lokasi"
                    value={areaFilter}
                    onChange={(e) => setAreaFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-xl glass-sunken text-xs font-medium"
                  >
                    {areaOptions.map((a) => (
                      <option key={a} value={a}>
                        {a === 'Semua' ? 'Lokasi: Semua' : a}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 4 KPI Summary Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="glass-raised rounded-2xl p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>Total Titik Dispenser</span>
                    <Droplets className="w-4 h-4 text-[#0077B6]" />
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {kpis.total}
                  </div>
                </div>
                <div className="glass-raised rounded-2xl p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>Terisi Baik</span>
                    <CheckCircle2 className="w-4 h-4 text-[#00A859]" />
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#00A859]">
                    {kpis.good}
                  </div>
                </div>
                <div className="glass-raised rounded-2xl p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>Hampir Habis</span>
                    <AlertCircle className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                    {kpis.low}
                  </div>
                </div>
                <div className="glass-raised rounded-2xl p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <span>Perlu Isi Ulang</span>
                    <RefreshCw className="w-4 h-4 text-red-500" />
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
                    {kpis.refill}
                  </div>
                </div>
              </div>

              {/* SUB-TAB 1: Monitoring Dispenser Table */}
              {subTab === 'monitoring' && (
                <div className="glass-raised rounded-2xl p-5 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-2.5 pr-3 font-semibold">Lokasi / Area</th>
                        <th className="py-2.5 px-2 font-semibold">Jenis Produk</th>
                        <th className="py-2.5 px-2 font-semibold">Vendor</th>
                        <th className="py-2.5 px-2 font-semibold">Status Isi</th>
                        <th className="py-2.5 px-2 font-semibold">Terakhir Dicek</th>
                        <th className="py-2.5 px-2 font-semibold">Petugas</th>
                        <th className="py-2.5 pl-2 font-semibold text-right">Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                      {loading ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-400">
                            Memuat data monitoring...
                          </td>
                        </tr>
                      ) : filteredItems.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-400">
                            Tidak ada data titik dispenser pada filter aktif.
                          </td>
                        </tr>
                      ) : (
                        filteredItems.map((item) => (
                          <tr key={item.id}>
                            <td className="py-3 pr-3">
                              <div className="font-semibold text-slate-900 dark:text-white">{item.area}</div>
                              <div className="text-[10px] font-mono text-slate-500">{item.code}</div>
                            </td>
                            <td className="py-3 px-2 font-medium text-slate-700 dark:text-slate-200">
                              {item.productType}
                            </td>
                            <td className="py-3 px-2 text-slate-600 dark:text-slate-300">
                              {item.vendor || '-'}
                            </td>
                            <td className="py-3 px-2">
                              {canEdit ? (
                                <select
                                  aria-label={`Status isi ${item.code}`}
                                  disabled={busyId === item.id}
                                  value={item.statusIsi}
                                  onChange={(e) =>
                                    handleStatusChange(
                                      item,
                                      e.target.value as 'Terisi Baik' | 'Hampir Habis' | 'Perlu Isi Ulang',
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                                    item.statusIsi === 'Terisi Baik'
                                      ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                      : item.statusIsi === 'Hampir Habis'
                                        ? 'border-amber-300 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                                        : 'border-red-300 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800'
                                  }`}
                                >
                                  <option value="Terisi Baik">Terisi Baik</option>
                                  <option value="Hampir Habis">Hampir Habis</option>
                                  <option value="Perlu Isi Ulang">Perlu Isi Ulang</option>
                                </select>
                              ) : (
                                <span
                                  className={`px-2 py-0.5 rounded-lg text-[11px] font-bold ${
                                    item.statusIsi === 'Terisi Baik'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : item.statusIsi === 'Hampir Habis'
                                        ? 'bg-amber-100 text-amber-700'
                                        : 'bg-red-100 text-red-700'
                                  }`}
                                >
                                  {item.statusIsi}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-2 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {item.lastCheckedAt || '-'}
                            </td>
                            <td className="py-3 px-2 text-slate-700 dark:text-slate-300">
                              {item.officerName || '-'}
                            </td>
                            <td className="py-3 pl-2 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRefillTarget(item);
                                      setRefillQty('5');
                                      setRefillOfficer(userName ?? '');
                                      setRefillNotes('');
                                    }}
                                    className="btn-ocean px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap"
                                  >
                                    Isi Ulang
                                  </button>
                                )}
                                {canDelete && (
                                  <button
                                    type="button"
                                    aria-label={`Hapus ${item.code}`}
                                    disabled={busyId === item.id}
                                    onClick={() => handleDeleteItem(item.id)}
                                    className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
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
              )}

              {/* SUB-TAB 2: Pengisian Ulang History */}
              {subTab === 'refill' && (
                <div className="glass-raised rounded-2xl p-5 space-y-3 overflow-x-auto">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    Riwayat Pengisian Ulang ({activeTabMeta.label})
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-2.5 pr-3 font-semibold">Tanggal &amp; Jam</th>
                        <th className="py-2.5 px-2 font-semibold">Lokasi / Area</th>
                        <th className="py-2.5 px-2 font-semibold">Produk &amp; Vendor</th>
                        <th className="py-2.5 px-2 font-semibold text-right">Jumlah Isi</th>
                        <th className="py-2.5 px-2 font-semibold">Petugas</th>
                        <th className="py-2.5 pl-2 font-semibold">Catatan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                      {refillLogs.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            Belum ada log pengisian ulang tercatat.
                          </td>
                        </tr>
                      ) : (
                        refillLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {log.refillDate} {log.refillTime}
                            </td>
                            <td className="py-2.5 px-2 font-semibold text-slate-900 dark:text-white">{log.area}</td>
                            <td className="py-2.5 px-2 text-slate-600 dark:text-slate-300">
                              {log.productType} · {log.vendor || '-'}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-bold text-[#00A859]">
                              +{log.qtyAdded} {log.unit}
                            </td>
                            <td className="py-2.5 px-2 text-slate-700 dark:text-slate-300">{log.officerName}</td>
                            <td className="py-2.5 pl-2 text-slate-500 dark:text-slate-400">{log.notes || '-'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* SUB-TAB 3: Stok & Pemakaian */}
              {subTab === 'stock' && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredItems.map((item) => {
                    const isBelowMin = item.stockQty <= item.minStock;
                    const ratio = item.minStock > 0 ? Math.min(100, Math.round((item.stockQty / (item.minStock * 3)) * 100)) : 100;
                    return (
                      <div key={item.id} className="glass-raised rounded-2xl p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-bold text-slate-900 dark:text-white">{item.area}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {item.productType} · Vendor: {item.vendor || '-'}
                            </div>
                          </div>
                          <Package className={`w-4 h-4 shrink-0 ${isBelowMin ? 'text-red-500' : 'text-[#00A859]'}`} />
                        </div>
                        <div className="flex items-baseline justify-between">
                          <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                            {item.stockQty} <span className="text-xs font-normal text-slate-500">{item.stockUnit}</span>
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">Min: {item.minStock}</span>
                        </div>
                        <div className="h-2 rounded-full glass-sunken overflow-hidden">
                          <div
                            className={`h-full rounded-full ${isBelowMin ? 'bg-red-500' : 'bg-[#00A859]'}`}
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      <FacilityTourHistoryPanel
        token={token}
        divisionFilter="Hygiene"
        userName={userName}
        title="Riwayat Penyelesaian Facility Tour — Hygiene"
      />

      {/* Modal: Tambah Pengecekan Hygiene */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreateItem}
            className="w-full max-w-md rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 p-5 space-y-3 my-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Tambah Pengecekan · {activeTabMeta.label}
              </h3>
              <button type="button" onClick={() => setAddModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Lokasi / Area</label>
              <input
                type="text"
                required
                value={newArea ?? ''}
                onChange={(e) => setNewArea(e.target.value)}
                placeholder="Contoh: Toilet Poli Lantai 2"
                className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Jenis Produk</label>
                {categoryKey === 'sabun-sanitizer' ? (
                  <select
                    value={newProductType}
                    onChange={(e) => setNewProductType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
                  >
                    <option value="Hand Soap Spray">Hand Soap Spray</option>
                    <option value="Hand Sanitizer">Hand Sanitizer</option>
                    <option value="Sanitizer SOS">Sanitizer SOS</option>
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    value={newProductType ?? ''}
                    onChange={(e) => setNewProductType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Vendor</label>
                <input
                  type="text"
                  value={newVendor ?? ''}
                  onChange={(e) => setNewVendor(e.target.value)}
                  placeholder="Contoh: Hoffman"
                  className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Status Isi</label>
                <select
                  value={newStatusIsi}
                  onChange={(e) =>
                    setNewStatusIsi(e.target.value as 'Terisi Baik' | 'Hampir Habis' | 'Perlu Isi Ulang')
                  }
                  className="w-full px-2.5 py-2 rounded-xl glass-sunken text-xs"
                >
                  <option value="Terisi Baik">Terisi Baik</option>
                  <option value="Hampir Habis">Hampir Habis</option>
                  <option value="Perlu Isi Ulang">Perlu Isi Ulang</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Stok</label>
                <input
                  type="number"
                  min={0}
                  value={newStockQty ?? ''}
                  onChange={(e) => setNewStockQty(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl glass-sunken text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Min. Stok</label>
                <input
                  type="number"
                  min={0}
                  value={newMinStock ?? ''}
                  onChange={(e) => setNewMinStock(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl glass-sunken text-xs font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Petugas</label>
                <input
                  type="text"
                  value={newOfficer ?? ''}
                  onChange={(e) => setNewOfficer(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Satuan</label>
                <input
                  type="text"
                  value={newStockUnit ?? ''}
                  onChange={(e) => setNewStockUnit(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Catatan</label>
              <input
                type="text"
                value={newNotes ?? ''}
                onChange={(e) => setNewNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAddModalOpen(false)} className="px-3.5 py-2 rounded-xl glass-raised text-xs font-semibold">
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === 'create-hygiene'}
                className="btn-ocean px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Simpan Pengecekan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Pengisian Ulang Cepat */}
      {refillTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleRefillSubmit}
            className="w-full max-w-sm rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#00A859]" />
                Isi Ulang · {refillTarget.code}
              </h3>
              <button type="button" onClick={() => setRefillTarget(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {refillTarget.area} · {refillTarget.productType} ({refillTarget.vendor})
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Jumlah Pengisian ({refillTarget.stockUnit})</label>
              <input
                type="number"
                min={1}
                required
                value={refillQty ?? ''}
                onChange={(e) => setRefillQty(e.target.value)}
                className="w-full px-3 py-2 rounded-xl glass-sunken text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Petugas Pengisi</label>
              <input
                type="text"
                required
                value={refillOfficer ?? ''}
                onChange={(e) => setRefillOfficer(e.target.value)}
                className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Catatan</label>
              <input
                type="text"
                value={refillNotes ?? ''}
                onChange={(e) => setRefillNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setRefillTarget(null)} className="px-3.5 py-2 rounded-xl glass-raised text-xs font-semibold">
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === refillTarget.id}
                className="btn-fresh px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Konfirmasi Isi Ulang
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function HygieneTabBar({
  activeMenu,
  onSelectMenu,
}: {
  activeMenu: ErpMenuId;
  onSelectMenu: (menu: ErpMenuId) => void;
}) {
  return (
    <div className="glass-sunken p-1.5 rounded-2xl flex flex-wrap gap-1.5">
      {HYGIENE_TABS.map((tab) => {
        const isActive = activeMenu === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectMenu(tab.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
              isActive
                ? 'glass-pill-active'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
