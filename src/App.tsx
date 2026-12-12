/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { ErpLoginView } from './components/erp/ErpLoginView';
import { ErpSidebar } from './components/erp/ErpSidebar';
import { ErpTopBar, type DateRangePreset } from './components/erp/ErpTopBar';
import { DashboardModule } from './components/erp/modules/DashboardModule';
import type {
  AssetCategoryRecord,
  DashboardAccessRules,
  DashboardSubMenuId,
  DepartmentRecord,
  ErpAuthStatus,
  ErpDashboardSummary,
  ErpMenuId,
  ErpUser,
  LocationRecord,
  MasterItemRecord,
  RolePermissionEntry,
  SelectedChecklistVehicle,
} from './types/erp';
import type { PublicPortalSummary } from './types/ga';
import { gaApi } from './utils/api';
import { erpApi } from './utils/erpApi';
import {
  canAccessDashboardSubMenu,
  createEmptyDashboardSummary,
  getCurrentTransportationShift,
  getDefaultDashboardAccessRules,
  hasGranularModulePermission,
  hasModulePermission,
  resolveDefaultDashboardMenu,
} from './utils/erpLogic';
import { setStoredSession } from './utils/authStorage';
import { signOutGoogle } from './utils/googleAuth';

// Lazy-loaded heavy sidebar & secondary modules so Login & Dashboard load instantaneously
const PortalFmsgaView = lazy(() =>
  import('./components/PortalFmsgaView').then((m) => ({ default: m.PortalFmsgaView })),
);
const PublicVehicleChecklistView = lazy(() =>
  import('./components/erp/PublicVehicleChecklistView').then((m) => ({
    default: m.PublicVehicleChecklistView,
  })),
);
const MortuaryModule = lazy(() =>
  import('./components/erp/modules/MortuaryModule').then((m) => ({ default: m.MortuaryModule })),
);
const AssetManagementModule = lazy(() =>
  import('./components/erp/modules/AssetManagementModule').then((m) => ({
    default: m.AssetManagementModule,
  })),
);
const CardsModule = lazy(() =>
  import('./components/erp/modules/CardsModule').then((m) => ({ default: m.CardsModule })),
);
const ParkingRevenueModule = lazy(() =>
  import('./components/erp/modules/ParkingRevenueModule').then((m) => ({
    default: m.ParkingRevenueModule,
  })),
);
const AuditCenterModule = lazy(() =>
  import('./components/erp/modules/AuditCenterModule').then((m) => ({
    default: m.AuditCenterModule,
  })),
);
const SlaInspectionModule = lazy(() =>
  import('./components/erp/modules/SlaInspectionModule').then((m) => ({
    default: m.SlaInspectionModule,
  })),
);
const DivisionOperationsModule = lazy(() =>
  import('./components/erp/modules/DivisionOperationsModule').then((m) => ({
    default: m.DivisionOperationsModule,
  })),
);
const FleetManagementModule = lazy(() =>
  import('./components/erp/modules/FleetManagementModule').then((m) => ({
    default: m.FleetManagementModule,
  })),
);
const VehicleMaintenanceModule = lazy(() =>
  import('./components/erp/modules/VehicleMaintenanceTaxModule').then((m) => ({
    default: m.VehicleMaintenanceModule,
  })),
);
const VehicleTaxModule = lazy(() =>
  import('./components/erp/modules/VehicleMaintenanceTaxModule').then((m) => ({
    default: m.VehicleTaxModule,
  })),
);
const HygieneModule = lazy(() =>
  import('./components/erp/modules/HygieneModule').then((m) => ({ default: m.HygieneModule })),
);
const ReportCenterModule = lazy(() =>
  import('./components/erp/modules/ReportCenterModule').then((m) => ({
    default: m.ReportCenterModule,
  })),
);
const MasterDataModule = lazy(() =>
  import('./components/erp/modules/MasterDataUsersSettingsModule').then((m) => ({
    default: m.MasterDataModule,
  })),
);
const UserManagementModule = lazy(() =>
  import('./components/erp/modules/MasterDataUsersSettingsModule').then((m) => ({
    default: m.UserManagementModule,
  })),
);
const SettingsModule = lazy(() =>
  import('./components/erp/modules/MasterDataUsersSettingsModule').then((m) => ({
    default: m.SettingsModule,
  })),
);
const DashboardAccessSettingsModule = lazy(() =>
  import('./components/erp/modules/MasterDataUsersSettingsModule').then((m) => ({
    default: m.DashboardAccessSettingsModule,
  })),
);
const DatabaseWorksheetModule = lazy(() =>
  import('./components/erp/modules/DatabaseWorksheetModule').then((m) => ({
    default: m.DatabaseWorksheetModule,
  })),
);

const BREADCRUMBS: Record<ErpMenuId, string> = {
  dashboard: 'Dashboard',
  'dashboard-rapor-kendaraan': 'Dashboard · Rapor Kendaraan',
  'dashboard-facility-tour': 'Dashboard · Facility Tour Monitoring',
  'dashboard-operational-checklist': 'Dashboard · Operational Checklist Monitoring',
  'dashboard-work-program': 'Dashboard · Monthly Work Program',
  'dashboard-risk-register': 'Dashboard · Monthly Risk Register',
  'dashboard-meeting-room': 'Dashboard · Meeting Room Utilization',
  'dashboard-budget-monitoring': 'Dashboard · Budget Monitoring',
  'dashboard-warning-list': 'Dashboard · Warning List',
  mortuary: 'Pengelolaan Kamar Jenazah (Mortuary) · Form Logbook & Informasi Petugas',
  'mortuary-history': 'Pengelolaan Kamar Jenazah (Mortuary) · Riwayat Pencatatan Mortuary',
  assets: 'Aset Non Medis',
  'parking-cards': 'Pengelolaan Parkir · Kartu Parkir',
  'access-cards': 'Pengelolaan Parkir · Kartu Akses',
  'parking-revenue': 'Pengelolaan Parkir · Pendapatan Parkir',
  'audit-parking': 'Pengelolaan Parkir · Audit Parkir',
  'audit-registration': 'Pengelolaan Parkir · Audit Registrasi',
  'audit-cashier': 'Pengelolaan Parkir · Audit Kasir',
  sla: 'SLA · Rekap SLA',
  'inspection-daily': 'SLA · Daily Inspection',
  'inspection-weekly': 'SLA · Weekly Inspection',
  'div-perizinan-track': 'Perizinan · Perizinan Outsource',
  'div-perizinan-alarm': 'Perizinan · Perizinan Tenant',
  'div-perizinan-sla': 'Perizinan · Perizinan Outsource',
  'div-budget-mon': 'Budget · Alokasi vs Realisasi',
  'div-budget-rab': 'Budget · Pengajuan RAB Perbaikan',
  'div-budget-verif': 'Budget · Verifikasi Mingguan/Bulan',
  'div-security-patrol': 'Security · Patroli',
  'div-security-visitor': 'Security · Visitor',
  'div-security-cctv': 'Security · Laporan CCTV Non Terintegrasi',
  'div-cleaning-sweeping': 'Cleaning Service',
  'div-linen-stock': 'Linen & Laundry · Stok Linen & Wash',
  'div-linen-damage': 'Linen & Laundry · Kerusakan Kain',
  'div-linen-storage': 'Linen & Laundry · Audit Storage Linen',
  fleet: 'Driver & Transport · Ceklist Kendaraan Operasional',
  'fleet-usage': 'Driver & Transport · Rekap Pemakaian Kendaraan',
  'vehicle-maintenance': 'Driver & Transport · Perawatan Kendaraan',
  'vehicle-tax': 'Perizinan · Perizinan Kendaraan',
  'div-driver-ambulance': 'Driver & Transport · SLA Ambulance',
  'div-hygiene-kendaraan': 'Hygiene · Kebersihan Kendaraan Operasional',
  'div-hygiene-periodik': 'Hygiene · Kebersihan Periodik',
  'div-hygiene-coating': 'Hygiene · Coating & Kristal Periodik',
  'div-hygiene-kulkas': 'Hygiene · Ceklist Pembersihan Kulkas',
  'div-hygiene-sputum': 'Hygiene · Ceklist Pembersihan Wastafel Sputum',
  'div-hygiene-dispenser': 'Hygiene · Ceklist Pembersihan Dispenser',
  'div-hygiene-logistik': 'Hygiene · Laporan Logistik',
  'div-hygiene-sabun': 'Hygiene · Sabun & Sanitizer',
  'div-hygiene-tisu': 'Hygiene · Tisu',
  'div-hygiene-probin': 'Hygiene · Pro bin',
  'div-hygiene-promat': 'Hygiene · Pro Mat',
  'div-hygiene-b3': 'Hygiene · Limbah B3 & Medis',
  'div-hygiene-pest': 'Hygiene · Pest Control & Uji Lab',
  'div-hygiene-audit': 'Hygiene · Audit Hygiene RS',
  reports: 'Report Center',
  settings: 'Settings · Pengaturan & Audit Log',
  users: 'Settings · User Management',
  'master-data': 'Settings · Master Data',
  'dashboard-access': 'Settings · Hak Akses Dashboard',
  'database-worksheet': 'Settings · Database Terhubung',
};

function resolveQrVehicleFromLocation(): SelectedChecklistVehicle | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const plate = params.get('plate');
  if (!plate) return null;
  const rawCat = params.get('cat');
  const category =
    rawCat === 'Motor' || rawCat === 'Ambulance' || rawCat === 'Mobil'
      ? rawCat
      : params.get('qrChecklist') === 'operasional-ambulance'
        ? 'Ambulance'
        : 'Mobil';
  return { plateNumber: plate, category };
}

function resolveQrMenuFromLocation(): ErpMenuId | null {
  if (typeof window === 'undefined') return null;
  const slug = new URLSearchParams(window.location.search).get('qrChecklist');
  switch (slug) {
    case 'operasional-kendaraan':
    case 'operasional-ambulance':
      return 'dashboard-operational-checklist';
    case 'kebersihan-kendaraan':
    case 'kebersihan-ambulance':
      return 'div-hygiene-kendaraan';
    case 'hygiene-kulkas':
      return 'div-hygiene-kulkas';
    case 'hygiene-sputum':
      return 'div-hygiene-sputum';
    case 'hygiene-dispenser':
      return 'div-hygiene-dispenser';
    default:
      return null;
  }
}

interface PublicVehicleQrTarget {
  plateNumber?: string;
  barcode?: string;
  category?: 'Mobil' | 'Ambulance' | 'Motor';
  initialTab: 'operational' | 'hygiene';
}

function resolvePublicVehicleQrFromLocation(): PublicVehicleQrTarget | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const slug = params.get('qrChecklist') || '';
  const plate = params.get('plate')?.trim() || '';
  const barcode = params.get('barcode')?.trim() || '';
  const rawCat = params.get('cat') || '';
  const isVehicleQrSlug =
    slug === 'operasional-kendaraan' ||
    slug === 'operasional-ambulance' ||
    slug === 'kebersihan-kendaraan' ||
    slug === 'kebersihan-ambulance';
  if (!isVehicleQrSlug && !plate && !barcode) return null;

  const category: 'Mobil' | 'Ambulance' | 'Motor' | undefined =
    rawCat === 'Motor' || rawCat === 'Ambulance' || rawCat === 'Mobil'
      ? rawCat
      : slug === 'operasional-ambulance' || slug === 'kebersihan-ambulance'
        ? 'Ambulance'
        : undefined;
  const initialTab: 'operational' | 'hygiene' =
    slug === 'kebersihan-kendaraan' || slug === 'kebersihan-ambulance'
      ? 'hygiene'
      : 'operational';
  return {
    plateNumber: plate || undefined,
    barcode: barcode || undefined,
    category,
    initialTab,
  };
}

function resolvePresetDates(preset: DateRangePreset): { from: string; to: string } {
  const ref = new Date('2026-11-30T00:00:00Z');
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (preset === 'today') return { from: iso(ref), to: iso(ref) };
  if (preset === '7d') {
    const start = new Date(ref);
    start.setUTCDate(start.getUTCDate() - 6);
    return { from: iso(start), to: iso(ref) };
  }
  if (preset === '30d') {
    const start = new Date(ref);
    start.setUTCDate(start.getUTCDate() - 29);
    return { from: iso(start), to: iso(ref) };
  }
  if (preset === 'month') return { from: '2026-11-01', to: '2026-11-30' };
  if (preset === 'year') return { from: '2026-01-01', to: '2026-12-31' };
  return { from: '', to: '' };
}

export default function App() {
  const [surface, setSurface] = useState<'erp' | 'portal'>('erp');
  const [portalSubView, setPortalSubView] = useState<'portal-fmsga' | 'fms-view' | 'k3l-view'>('portal-fmsga');
  const [publicSummary, setPublicSummary] = useState<PublicPortalSummary | null>(null);
  const [publicLoading, setPublicLoading] = useState(false);

  const [isDark, setIsDark] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [transportMonitorShift, setTransportMonitorShift] = useState<'P' | 'S' | 'M'>(() =>
    getCurrentTransportationShift(),
  );

  // In-memory ERP auth session (never persisted in localStorage)
  const [authStatus, setAuthStatus] = useState<ErpAuthStatus | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<ErpUser | null>(null);
  const [permissions, setPermissions] = useState<RolePermissionEntry[]>([]);
  const [recoveryKeyBanner, setRecoveryKeyBanner] = useState<string | null>(null);

  const [activeMenu, setActiveMenu] = useState<ErpMenuId>('dashboard');
  const [menuHistory, setMenuHistory] = useState<ErpMenuId[]>([]);
  const [selectedChecklistVehicle, setSelectedChecklistVehicle] =
    useState<SelectedChecklistVehicle | null>(() => resolveQrVehicleFromLocation());
  const [publicQrTarget, setPublicQrTarget] = useState<PublicVehicleQrTarget | null>(() =>
    resolvePublicVehicleQrFromLocation(),
  );
  const [datePreset, setDatePreset] = useState<DateRangePreset>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [meetingDate, setMeetingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dashboardData, setDashboardData] = useState<ErpDashboardSummary | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardAccessRules, setDashboardAccessRules] = useState<DashboardAccessRules>(() =>
    getDefaultDashboardAccessRules(),
  );

  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [assetCategories, setAssetCategories] = useState<AssetCategoryRecord[]>([]);
  const [masterItems, setMasterItems] = useState<MasterItemRecord[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [isDark]);

  const refreshAuthStatus = useCallback(async () => {
    let timerId: number | null = null;
    try {
      const timeoutGuard = new Promise<null>((resolve) => {
        timerId = window.setTimeout(() => resolve(null), 2000);
      });
      const status = await Promise.race([erpApi.getAuthStatus(), timeoutGuard]);
      if (status) {
        setAuthStatus(status);
      }
    } catch {
      // Fallback cleanly without blocking login UI
    } finally {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    }
  }, []);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const loadMasterData = useCallback(async (authToken: string) => {
    try {
      const m = await erpApi.getMasterData(authToken);
      setDepartments(m.departments);
      setLocations(m.locations);
      setAssetCategories(m.assetCategories);
      setMasterItems(m.masterItems);
    } catch {
      // ignore
    }
  }, []);

  const loadDashboard = useCallback(async (authToken: string, from: string, to: string, mDate?: string) => {
    setDashboardLoading(true);
    try {
      const d = await erpApi.getDashboard(authToken, from || undefined, to || undefined, mDate);
      setDashboardData(d);
      if (d.dashboardAccessRules) {
        setDashboardAccessRules(d.dashboardAccessRules);
      }
    } catch {
      // Fallback to fast empty dashboard state so UI never stalls
      setDashboardData((prev) => prev ?? createEmptyDashboardSummary(mDate));
    } finally {
      setDashboardLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    if (activeMenu.startsWith('dashboard')) {
      const currentSub = activeMenu as DashboardSubMenuId;
      if (!canAccessDashboardSubMenu(user.roleCode, user.id, currentSub, dashboardAccessRules, permissions)) {
        setActiveMenu(resolveDefaultDashboardMenu(user.roleCode, user.id, dashboardAccessRules, permissions));
      }
    }
  }, [user, activeMenu, dashboardAccessRules, permissions]);

  const handleAuthenticated = (
    newToken: string,
    newUser: ErpUser,
    newPerms: RolePermissionEntry[],
    recoveryKey?: string,
    targetMenu?: ErpMenuId,
  ) => {
    const qrTarget = resolveQrMenuFromLocation();
    const resolvedTarget = targetMenu ?? qrTarget;
    setToken(newToken || 'local-offline-session');
    setUser(newUser);
    setPermissions(newPerms);
    setRecoveryKeyBanner(recoveryKey ?? null);
    setSurface('erp');
    setActiveMenu(
      resolvedTarget ?? resolveDefaultDashboardMenu(newUser.roleCode, newUser.id, dashboardAccessRules, newPerms),
    );
    if (newToken) {
      erpApi
        .getDashboardAccessRules(newToken)
        .then((res) => {
          setDashboardAccessRules(res.rules);
          if (!resolvedTarget) {
            setActiveMenu(resolveDefaultDashboardMenu(newUser.roleCode, newUser.id, res.rules, newPerms));
          }
        })
        .catch(() => {});
      loadDashboard(newToken, dateFrom, dateTo, meetingDate);
      loadMasterData(newToken);
    } else {
      setDashboardData(createEmptyDashboardSummary(meetingDate));
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setPermissions([]);
    setRecoveryKeyBanner(null);
    setDashboardData(null);
    setDashboardAccessRules(getDefaultDashboardAccessRules());
    setActiveMenu('dashboard');
    setMenuHistory([]);
    setStoredSession(null);
    signOutGoogle().catch(() => {});
    refreshAuthStatus();
  };

  const handleOpenPortalFmsga = () => {
    setSurface('portal');
    if (!publicSummary) {
      setPublicLoading(true);
      gaApi
        .getPublicSummary()
        .then(setPublicSummary)
        .catch(() => {})
        .finally(() => setPublicLoading(false));
    }
  };

  const handleChangeDatePreset = (preset: DateRangePreset) => {
    setDatePreset(preset);
    if (preset === 'custom') return;
    const { from, to } = resolvePresetDates(preset);
    setDateFrom(from);
    setDateTo(to);
    if (token) loadDashboard(token, from, to, meetingDate);
  };

  const handleChangeCustomDates = (from: string, to: string) => {
    setDateFrom(from);
    setDateTo(to);
    if (token && from && to) loadDashboard(token, from, to, meetingDate);
  };

  const handleSelectMenu = (menu: ErpMenuId) => {
    setActiveMenu((prev) => {
      if (prev !== menu) {
        setMenuHistory((hist) => [...hist.slice(-19), prev]);
      }
      return menu;
    });
    if (menu.startsWith('dashboard') && token) {
      loadDashboard(token, dateFrom, dateTo, meetingDate);
    }
  };

  const handleNavigateBack = () => {
    setMenuHistory((hist) => {
      if (hist.length === 0) {
        setActiveMenu('dashboard');
        if (token) loadDashboard(token, dateFrom, dateTo, meetingDate);
        return [];
      }
      const previousMenu = hist[hist.length - 1];
      setActiveMenu(previousMenu);
      if (previousMenu.startsWith('dashboard') && token) {
        loadDashboard(token, dateFrom, dateTo, meetingDate);
      }
      return hist.slice(0, -1);
    });
  };

  const handleOpenVehicleChecklist = (vehicle: SelectedChecklistVehicle) => {
    setSelectedChecklistVehicle(vehicle);
    handleSelectMenu('dashboard-operational-checklist');
  };

  // Legacy Portal FMSGA view when requested from Login or Sidebar footer
  if (surface === 'portal') {
    return (
      <div className="min-h-screen bg-[#F4F6FA] dark:bg-[#060D1A] text-slate-900 dark:text-slate-100">
        <div className="sticky top-0 z-30 h-14 px-4 lg:px-6 bg-[#0B162C] text-white flex items-center justify-between border-b border-slate-800">
          <div className="text-sm font-bold">Portal Publik FMSGA — Mayapada Hospital Kuningan</div>
          <button
            type="button"
            onClick={() => setSurface('erp')}
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white"
          >
            {token ? 'Kembali ke GA Operations' : 'Masuk ke GA Operations'}
          </button>
        </div>
        <Suspense fallback={<ModuleLoadingFallback label="Memuat Portal Publik FMSGA..." />}>
          <PortalFmsgaView
            summary={publicSummary}
            loading={publicLoading}
            activeView={portalSubView}
            searchQuery=""
            onNavigate={(route) => {
              if (route === 'ga-login' || route === 'ga-dashboard') {
                setSurface('erp');
              } else {
                setPortalSubView(route);
              }
            }}
            onOpenGaPortal={() => setSurface('erp')}
          />
        </Suspense>
      </div>
    );
  }

  // Public Barcode / QR Scan View for Vehicle Operational & Hygiene Checklists (Tanpa Login)
  if (!token || !user) {
    if (publicQrTarget) {
      return (
        <Suspense fallback={<ModuleLoadingFallback label="Memuat Ceklist Kendaraan..." />}>
          <PublicVehicleChecklistView
            initialPlate={publicQrTarget.plateNumber}
            initialBarcode={publicQrTarget.barcode}
            initialCategory={publicQrTarget.category}
            initialTab={publicQrTarget.initialTab}
            onRequestLogin={() => setPublicQrTarget(null)}
          />
        </Suspense>
      );
    }
    return (
      <ErpLoginView
        authStatus={authStatus}
        onAuthenticated={handleAuthenticated}
        onOpenPortalFmsga={handleOpenPortalFmsga}
        onOpenPublicVehicleChecklist={() => setPublicQrTarget({ initialTab: 'operational' })}
        onRefreshAuthStatus={refreshAuthStatus}
      />
    );
  }

  const checkAccess = (moduleKey: string) =>
    hasModulePermission(user.roleCode, permissions, moduleKey, 'view');

  const checkGranularAccess = (moduleKey: string, fallbackKey?: string) =>
    hasGranularModulePermission(user.roleCode, permissions, moduleKey, 'view', fallbackKey);

  const renderActiveModule = () => {
    switch (activeMenu) {
      case 'dashboard':
      case 'dashboard-rapor-kendaraan':
      case 'dashboard-facility-tour':
      case 'dashboard-operational-checklist':
      case 'dashboard-work-program':
      case 'dashboard-risk-register':
      case 'dashboard-meeting-room':
      case 'dashboard-budget-monitoring':
      case 'dashboard-warning-list':
        return (
          <DashboardModule
            subMenu={activeMenu === 'dashboard-warning-list' ? 'dashboard' : (activeMenu as DashboardSubMenuId)}
            data={dashboardData}
            loading={dashboardLoading}
            token={token}
            userId={user.id}
            roleCode={user.roleCode}
            permissions={permissions}
            divisionScope={user.divisionScope}
            subDivisionScope={user.subDivisionScope}
            userName={user.name}
            dashboardAccessRules={dashboardAccessRules}
            transportShift={transportMonitorShift}
            onChangeTransportShift={setTransportMonitorShift}
            selectedChecklistVehicle={selectedChecklistVehicle}
            onSelectChecklistVehicle={setSelectedChecklistVehicle}
            onNavigate={handleSelectMenu}
            onBack={handleNavigateBack}
            onRefreshDashboard={async (nextMeetingDate?: string) => {
              const targetDate = nextMeetingDate ?? meetingDate;
              if (nextMeetingDate) setMeetingDate(nextMeetingDate);
              await loadDashboard(token, dateFrom, dateTo, targetDate);
            }}
          />
        );
      case 'mortuary':
      case 'mortuary-history':
        return (
          activeMenu === 'mortuary-history'
            ? checkGranularAccess('mortuary-history', 'mortuary')
            : checkAccess('mortuary')
        ) ? (
          <MortuaryModule
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
            userName={user.name}
            sectionMode={activeMenu === 'mortuary-history' ? 'history' : 'form'}
            onNavigate={handleSelectMenu}
            onChecklistChanged={() => loadDashboard(token, dateFrom, dateTo, meetingDate)}
          />
        ) : (
          <AccessDenied />
        );
      case 'assets':
        return checkAccess('assets') ? (
          <AssetManagementModule
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
            userName={user.name}
            departments={departments}
            locations={locations}
            assetCategories={assetCategories}
            onChecklistChanged={() => loadDashboard(token, dateFrom, dateTo, meetingDate)}
          />
        ) : (
          <AccessDenied />
        );
      case 'parking-cards':
        return checkAccess('parking-cards') ? (
          <CardsModule
            kind="parking"
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
            userName={user.name}
            departments={departments}
            masterItems={masterItems}
            onChecklistChanged={() => loadDashboard(token, dateFrom, dateTo, meetingDate)}
          />
        ) : (
          <AccessDenied />
        );
      case 'access-cards':
        return checkAccess('access-cards') ? (
          <CardsModule
            kind="access"
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
            userName={user.name}
            departments={departments}
            masterItems={masterItems}
            onChecklistChanged={() => loadDashboard(token, dateFrom, dateTo, meetingDate)}
          />
        ) : (
          <AccessDenied />
        );
      case 'fleet':
      case 'fleet-usage':
        return (
          activeMenu === 'fleet-usage'
            ? checkGranularAccess('fleet-usage', 'fleet')
            : checkAccess('fleet')
        ) ? (
          <FleetManagementModule
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
            userName={user.name}
            departments={departments}
            fleetDailyStatus={dashboardData?.operationalChecklistMonitor?.fleetDailyStatus}
            selectedShift={transportMonitorShift}
            onSelectShift={setTransportMonitorShift}
            sectionMode={activeMenu === 'fleet-usage' ? 'usage' : 'checklist'}
            onSelectVehicle={handleOpenVehicleChecklist}
            onNavigate={handleSelectMenu}
            onChecklistChanged={() => loadDashboard(token, dateFrom, dateTo, meetingDate)}
          />
        ) : (
          <AccessDenied />
        );
      case 'parking-revenue':
        return checkAccess('parking-revenue') ? (
          <ParkingRevenueModule
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
            userName={user.name}
            masterItems={masterItems}
            onChecklistChanged={() => loadDashboard(token, dateFrom, dateTo, meetingDate)}
          />
        ) : (
          <AccessDenied />
        );
      case 'vehicle-maintenance':
        return checkAccess('vehicle-maintenance') ? (
          <VehicleMaintenanceModule
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
            userName={user.name}
            masterItems={masterItems}
            onNavigate={handleSelectMenu}
            onChecklistChanged={() => loadDashboard(token, dateFrom, dateTo, meetingDate)}
          />
        ) : (
          <AccessDenied />
        );
      case 'vehicle-tax':
        return checkGranularAccess('vehicle-tax', 'perizinan') ? (
          <VehicleTaxModule
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
            userName={user.name}
            masterItems={masterItems}
            onNavigate={handleSelectMenu}
            onChecklistChanged={() => loadDashboard(token, dateFrom, dateTo, meetingDate)}
          />
        ) : (
          <AccessDenied />
        );
      case 'audit-parking':
      case 'audit-registration':
      case 'audit-cashier':
        return checkAccess('audits') ? (
          <AuditCenterModule
            auditType={
              activeMenu === 'audit-parking'
                ? 'Parking Audit'
                : activeMenu === 'audit-registration'
                ? 'Registration Audit'
                : 'Cashier Audit'
            }
            onSwitchAuditType={(t) =>
              handleSelectMenu(
                t === 'Parking Audit'
                  ? 'audit-parking'
                  : t === 'Registration Audit'
                  ? 'audit-registration'
                  : 'audit-cashier',
              )
            }
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
            userName={user.name}
            onChecklistChanged={() => loadDashboard(token, dateFrom, dateTo, meetingDate)}
          />
        ) : (
          <AccessDenied />
        );
      case 'sla':
      case 'inspection-daily':
      case 'inspection-weekly':
        return (
          <SlaInspectionModule
            mode={
              activeMenu === 'sla'
                ? 'sla'
                : activeMenu === 'inspection-daily'
                ? 'Daily'
                : 'Weekly'
            }
            onSwitchMode={(m) =>
              handleSelectMenu(
                m === 'sla' ? 'sla' : m === 'Daily' ? 'inspection-daily' : 'inspection-weekly',
              )
            }
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
            userName={user.name}
            departments={departments}
            masterItems={masterItems}
            onChecklistChanged={() => loadDashboard(token, dateFrom, dateTo, meetingDate)}
          />
        );
      case 'reports':
        return checkAccess('reports') ? (
          <ReportCenterModule
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
          />
        ) : (
          <AccessDenied />
        );
      case 'master-data':
        return checkAccess('master-data') ? (
          <MasterDataModule
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
            departments={departments}
            locations={locations}
            assetCategories={assetCategories}
            masterItems={masterItems}
            onRefreshMasterData={() => loadMasterData(token)}
            onNavigateFleet={handleSelectMenu}
          />
        ) : (
          <AccessDenied />
        );
      case 'users':
        return checkAccess('users') ? (
          <UserManagementModule
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
            departments={departments}
          />
        ) : (
          <AccessDenied />
        );
      case 'settings':
        return checkAccess('settings') ? (
          <SettingsModule
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
          />
        ) : (
          <AccessDenied />
        );
      case 'dashboard-access':
        return user.roleCode === 'SUPER_ADMIN' ? (
          <DashboardAccessSettingsModule
            token={token}
            roleCode={user.roleCode}
            onRulesUpdated={(nextRules) => {
              setDashboardAccessRules(nextRules);
              loadDashboard(token, dateFrom, dateTo, meetingDate);
            }}
          />
        ) : (
          <AccessDenied />
        );
      case 'database-worksheet':
        return user.roleCode === 'SUPER_ADMIN' ? (
          <DatabaseWorksheetModule
            token={token}
            roleCode={user.roleCode}
            userName={user.name}
          />
        ) : (
          <AccessDenied />
        );
      case 'div-hygiene-kendaraan':
      case 'div-hygiene-periodik':
      case 'div-hygiene-coating':
      case 'div-hygiene-kulkas':
      case 'div-hygiene-sputum':
      case 'div-hygiene-dispenser':
      case 'div-hygiene-logistik':
      case 'div-hygiene-sabun':
      case 'div-hygiene-tisu':
      case 'div-hygiene-probin':
      case 'div-hygiene-promat':
      case 'div-hygiene-b3':
      case 'div-hygiene-pest':
      case 'div-hygiene-audit':
        return checkGranularAccess('hygiene', 'division-ops') ? (
          <HygieneModule
            menuId={activeMenu}
            onSelectMenu={handleSelectMenu}
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
            userName={user.name}
            onChecklistChanged={() => loadDashboard(token, dateFrom, dateTo, meetingDate)}
          />
        ) : (
          <AccessDenied />
        );
      case 'div-security-patrol':
      case 'div-security-visitor':
      case 'div-security-cctv':
      case 'div-cleaning-sweeping':
      case 'div-linen-stock':
      case 'div-linen-damage':
      case 'div-linen-storage':
      case 'div-driver-ambulance':
      case 'div-perizinan-track':
      case 'div-perizinan-alarm':
      case 'div-perizinan-sla':
      case 'div-budget-mon':
      case 'div-budget-rab':
      case 'div-budget-verif': {
        const hasRouteAccess =
          activeMenu === 'div-perizinan-track' || activeMenu === 'div-perizinan-sla'
            ? checkGranularAccess('perizinan-outsource', 'perizinan')
            : activeMenu === 'div-perizinan-alarm'
              ? checkGranularAccess('perizinan-tenant', 'perizinan')
              : activeMenu.startsWith('div-budget')
            ? checkAccess('budget')
            : activeMenu.startsWith('div-security')
              ? checkGranularAccess('security', 'division-ops')
              : activeMenu.startsWith('div-cleaning')
                ? checkGranularAccess('cleaning', 'division-ops')
                : activeMenu.startsWith('div-linen')
                  ? checkGranularAccess('linen', 'division-ops')
                  : activeMenu.startsWith('div-driver')
                    ? checkGranularAccess('fleet', 'division-ops')
                    : checkAccess('division-ops');
        return hasRouteAccess ? (
          <DivisionOperationsModule
            menuId={activeMenu}
            onSelectMenu={handleSelectMenu}
            token={token}
            roleCode={user.roleCode}
            permissions={permissions}
            userName={user.name}
            onChecklistChanged={() => loadDashboard(token, dateFrom, dateTo, meetingDate)}
          />
        ) : (
          <AccessDenied />
        );
      }
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen flex glass-canvas text-slate-900 dark:text-slate-100">
      <ErpSidebar
        activeMenu={activeMenu}
        onSelectMenu={handleSelectMenu}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        user={user}
        userId={user.id}
        roleCode={user.roleCode}
        permissions={permissions}
        divisionScope={user.divisionScope}
        subDivisionScope={user.subDivisionScope}
        dashboardAccessRules={dashboardAccessRules}
        onOpenPortalFmsga={handleOpenPortalFmsga}
        onLogout={handleLogout}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <ErpTopBar
          breadcrumb={BREADCRUMBS[activeMenu]}
          notifications={dashboardData?.notifications ?? []}
          datePreset={datePreset}
          dateFrom={dateFrom}
          dateTo={dateTo}
          onChangeDatePreset={handleChangeDatePreset}
          onChangeCustomDates={handleChangeCustomDates}
          onNavigateMenu={handleSelectMenu}
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
          onOpenMobileMenu={() => setMobileOpen(true)}
        />

        <main className="flex-1 p-4 lg:p-6 overflow-x-hidden space-y-4">
          {recoveryKeyBanner && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-950 dark:text-amber-100 space-y-0.5">
                <p className="font-bold">
                  Simpan Kode Pemulihan Darurat Super Admin Anda
                </p>
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  Gunakan kode ini pada menu &ldquo;Lupa Akun Super Admin?&rdquo; di halaman login jika suatu saat Anda lupa Nama Pengguna atau Pin Super Admin.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  data-testid="superadmin-recovery-key"
                  className="px-3.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 font-mono text-sm font-bold tracking-wider text-amber-900 dark:text-amber-200"
                >
                  {recoveryKeyBanner}
                </span>
                <button
                  type="button"
                  onClick={() => setRecoveryKeyBanner(null)}
                  className="px-2.5 py-1.5 rounded-lg border border-amber-300 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                >
                  Sudah Disimpan
                </button>
              </div>
            </div>
          )}
          {(() => {
            const parkingTabs: Array<{ id: ErpMenuId; label: string; visible: boolean; activeFor: ErpMenuId[] }> = [
              { id: 'parking-cards', label: 'Kartu Parkir', visible: checkAccess('parking-cards'), activeFor: ['parking-cards'] },
              { id: 'access-cards', label: 'Kartu Akses', visible: checkAccess('access-cards'), activeFor: ['access-cards'] },
              { id: 'parking-revenue', label: 'Pendapatan Parkir', visible: checkAccess('parking-revenue'), activeFor: ['parking-revenue'] },
              {
                id: 'audit-parking',
                label: 'Audit Parkir & Kasir',
                visible: checkAccess('audits'),
                activeFor: ['audit-parking', 'audit-registration', 'audit-cashier'],
              },
            ];
            const mortuaryTabs: Array<{ id: ErpMenuId; label: string; visible: boolean; activeFor: ErpMenuId[] }> = [
              {
                id: 'mortuary',
                label: 'Form Logbook & Informasi Petugas',
                visible: checkAccess('mortuary'),
                activeFor: ['mortuary'],
              },
              {
                id: 'mortuary-history',
                label: 'Riwayat Pencatatan Mortuary',
                visible: checkGranularAccess('mortuary-history', 'mortuary'),
                activeFor: ['mortuary-history'],
              },
            ];
            const driverTabs: Array<{ id: ErpMenuId; label: string; visible: boolean; activeFor: ErpMenuId[] }> = [
              {
                id: 'fleet',
                label: 'Ceklist Kendaraan Operasional',
                visible: checkAccess('fleet'),
                activeFor: ['fleet'],
              },
              {
                id: 'vehicle-maintenance',
                label: 'Perawatan Kendaraan',
                visible: checkAccess('vehicle-maintenance'),
                activeFor: ['vehicle-maintenance'],
              },
              {
                id: 'fleet-usage',
                label: 'Rekap Pemakaian Kendaraan',
                visible: checkGranularAccess('fleet-usage', 'fleet'),
                activeFor: ['fleet-usage'],
              },
            ];
            const perizinanTabs: Array<{ id: ErpMenuId; label: string; visible: boolean; activeFor: ErpMenuId[] }> = [
              {
                id: 'vehicle-tax',
                label: 'Perizinan Kendaraan',
                visible: checkGranularAccess('vehicle-tax', 'perizinan'),
                activeFor: ['vehicle-tax'],
              },
              {
                id: 'div-perizinan-track',
                label: 'Perizinan Outsource',
                visible: checkGranularAccess('perizinan-outsource', 'perizinan'),
                activeFor: ['div-perizinan-track', 'div-perizinan-sla'],
              },
              {
                id: 'div-perizinan-alarm',
                label: 'Perizinan Tenant',
                visible: checkGranularAccess('perizinan-tenant', 'perizinan'),
                activeFor: ['div-perizinan-alarm'],
              },
            ];
            const settingsTabs: Array<{ id: ErpMenuId; label: string; visible: boolean; activeFor: ErpMenuId[] }> = [
              { id: 'users', label: 'User Management', visible: checkAccess('users'), activeFor: ['users'] },
              {
                id: 'database-worksheet',
                label: 'Database Terhubung',
                visible: user.roleCode === 'SUPER_ADMIN',
                activeFor: ['database-worksheet'],
              },
            ];

            const activeHubTabs = mortuaryTabs.some((t) => t.activeFor.includes(activeMenu))
              ? mortuaryTabs.filter((t) => t.visible)
              : parkingTabs.some((t) => t.activeFor.includes(activeMenu))
              ? parkingTabs.filter((t) => t.visible)
              : perizinanTabs.some((t) => t.activeFor.includes(activeMenu))
              ? perizinanTabs.filter((t) => t.visible)
              : driverTabs.some((t) => t.activeFor.includes(activeMenu))
              ? driverTabs.filter((t) => t.visible)
              : settingsTabs.some((t) => t.activeFor.includes(activeMenu))
              ? settingsTabs.filter((t) => t.visible)
              : null;

            if (!activeHubTabs || activeHubTabs.length === 0) return null;

            return (
              <div className="inline-flex flex-wrap gap-1.5 glass-sunken p-1.5 rounded-2xl">
                {activeHubTabs.map((tab) => {
                  const isActive = tab.activeFor.includes(activeMenu);
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSelectMenu(tab.id)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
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
          })()}
          <Suspense fallback={<ModuleLoadingFallback label={`Memuat ${BREADCRUMBS[activeMenu]}...`} />}>
            {renderActiveModule()}
          </Suspense>
        </main>
      </div>
    </div>
  );
}

function ModuleLoadingFallback({ label = 'Memuat modul...' }: { label?: string }) {
  return (
    <div className="glass-raised rounded-2xl p-6 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-5 h-5 rounded-full border-2 border-[#1D63B8] border-t-[#1FA34B] animate-spin shrink-0" />
        <span className="text-xs font-semibold text-[#0D3B7A] dark:text-slate-200">{label}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="h-20 rounded-xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
        <div className="h-20 rounded-xl bg-slate-200/50 dark:bg-slate-800/50 animate-pulse" />
        <div className="h-20 rounded-xl bg-slate-200/40 dark:bg-slate-800/40 animate-pulse" />
      </div>
    </div>
  );
}

function AccessDenied() {
  return (
    <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-red-200 dark:border-red-900/50 p-8 text-center space-y-2">
      <div className="text-base font-bold text-red-600">Akses Modul Dibatasi</div>
      <p className="text-xs text-slate-500">
        Role akun Anda tidak memiliki izin melihat modul ini. Hubungi Super Admin GA untuk penyesuaian hak akses.
      </p>
    </div>
  );
}
