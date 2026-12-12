import {
  Activity,
  BadgeCheck,
  Biohazard,
  Building2,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  FileCheck2,
  FileText,
  IdCard,
  LayoutDashboard,
  LogOut,
  Mail,
  Package,
  ParkingSquare,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Shirt,
  Sparkles,
  UserCircle2,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type {
  DashboardAccessRules,
  ErpMenuId,
  ErpRoleCode,
  ErpUser,
  RolePermissionEntry,
} from '../../types/erp';
import { DASHBOARD_MATRIX_KEYS } from '../../types/erp';
import {
  getAllowedDashboardMenus,
  getDefaultDashboardAccessRules,
  hasGranularModulePermission,
  hasModulePermission,
  resolveDefaultDashboardMenu,
  resolveEffectiveUserDivision,
} from '../../utils/erpLogic';

interface ErpSidebarProps {
  activeMenu: ErpMenuId;
  onSelectMenu: (menu: ErpMenuId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  user: ErpUser;
  userId?: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
  divisionScope?: string | null;
  subDivisionScope?: string | null;
  dashboardAccessRules?: DashboardAccessRules;
  onOpenPortalFmsga: () => void;
  onLogout: () => void;
}

interface MainNavItem {
  id: ErpMenuId;
  label: string;
  icon: ReactNode;
  matches: ErpMenuId[];
  canSee: (roleCode: ErpRoleCode, permissions: RolePermissionEntry[]) => boolean;
}

const HOSPITAL_ADDRESS =
  'Jl H. R. Rasuna Said Kav C-18 12940 Karet Kuningan Daerah Khusus Ibukota Jakarta';

const hasAnyView = (
  roleCode: ErpRoleCode,
  permissions: RolePermissionEntry[],
  keys: string[],
) => keys.some((k) => hasModulePermission(roleCode, permissions, k, 'view'));

const MAIN_NAV_ITEMS: MainNavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
    matches: [
      'dashboard',
      'dashboard-rapor-kendaraan',
      'dashboard-facility-tour',
      'dashboard-operational-checklist',
      'dashboard-work-program',
      'dashboard-risk-register',
      'dashboard-meeting-room',
      'dashboard-budget-monitoring',
      'dashboard-warning-list',
    ],
    canSee: (r, p) => hasAnyView(r, p, ['dashboard', ...DASHBOARD_MATRIX_KEYS]),
  },
  {
    id: 'mortuary',
    label: 'Pengelolaan Kamar Jenazah (Mortuary)',
    icon: <Activity className="w-4 h-4 shrink-0" />,
    matches: ['mortuary', 'mortuary-history'],
    canSee: (r, p) => hasAnyView(r, p, ['mortuary', 'mortuary-history']),
  },
  {
    id: 'assets',
    label: 'Aset Non Medis',
    icon: <Package className="w-4 h-4 shrink-0" />,
    matches: ['assets'],
    canSee: (r, p) => hasAnyView(r, p, ['assets']),
  },
  {
    id: 'parking-cards',
    label: 'Pengelolaan Parkir',
    icon: <ParkingSquare className="w-4 h-4 shrink-0" />,
    matches: [
      'parking-cards',
      'access-cards',
      'parking-revenue',
      'audit-parking',
      'audit-registration',
      'audit-cashier',
    ],
    canSee: (r, p) => hasAnyView(r, p, ['parking-cards', 'access-cards', 'parking-revenue', 'audits']),
  },
  {
    id: 'sla',
    label: 'SLA',
    icon: <ClipboardCheck className="w-4 h-4 shrink-0" />,
    matches: ['sla', 'inspection-daily', 'inspection-weekly'],
    canSee: (r, p) => hasAnyView(r, p, ['sla', 'inspections']),
  },
  {
    id: 'vehicle-tax',
    label: 'Perizinan',
    icon: <FileCheck2 className="w-4 h-4 shrink-0" />,
    matches: ['vehicle-tax', 'div-perizinan-track', 'div-perizinan-alarm', 'div-perizinan-sla'],
    canSee: (r, p) => hasAnyView(r, p, ['vehicle-tax', 'perizinan-outsource', 'perizinan-tenant', 'perizinan']),
  },
  {
    id: 'div-budget-mon',
    label: 'Budget',
    icon: <Wallet className="w-4 h-4 shrink-0" />,
    matches: ['div-budget-mon', 'div-budget-rab', 'div-budget-verif'],
    canSee: (r, p) => hasAnyView(r, p, ['budget']),
  },
  {
    id: 'div-security-patrol',
    label: 'Security',
    icon: <ShieldAlert className="w-4 h-4 shrink-0" />,
    matches: ['div-security-patrol', 'div-security-visitor', 'div-security-cctv'],
    canSee: (r, p) => hasGranularModulePermission(r, p, 'security', 'view', 'division-ops'),
  },
  {
    id: 'div-cleaning-sweeping',
    label: 'Cleaning Service',
    icon: <Sparkles className="w-4 h-4 shrink-0" />,
    matches: ['div-cleaning-sweeping'],
    canSee: (r, p) => hasGranularModulePermission(r, p, 'cleaning', 'view', 'division-ops'),
  },
  {
    id: 'div-linen-stock',
    label: 'Linen & Laundry',
    icon: <Shirt className="w-4 h-4 shrink-0" />,
    matches: ['div-linen-stock', 'div-linen-damage', 'div-linen-storage'],
    canSee: (r, p) => hasGranularModulePermission(r, p, 'linen', 'view', 'division-ops'),
  },
  {
    id: 'fleet',
    label: 'Driver & Transport',
    icon: <Car className="w-4 h-4 shrink-0" />,
    matches: ['fleet', 'fleet-usage', 'vehicle-maintenance', 'div-driver-ambulance'],
    canSee: (r, p) =>
      hasAnyView(r, p, ['fleet', 'vehicle-maintenance', 'fleet-usage']) ||
      hasGranularModulePermission(r, p, 'fleet', 'view', 'division-ops'),
  },
  {
    id: 'div-hygiene-kendaraan',
    label: 'Hygiene',
    icon: <Biohazard className="w-4 h-4 shrink-0" />,
    matches: [
      'div-hygiene-kendaraan',
      'div-hygiene-periodik',
      'div-hygiene-coating',
      'div-hygiene-kulkas',
      'div-hygiene-sputum',
      'div-hygiene-dispenser',
      'div-hygiene-logistik',
      'div-hygiene-sabun',
      'div-hygiene-tisu',
      'div-hygiene-probin',
      'div-hygiene-promat',
      'div-hygiene-b3',
      'div-hygiene-pest',
      'div-hygiene-audit',
    ],
    canSee: (r, p) => hasGranularModulePermission(r, p, 'hygiene', 'view', 'division-ops'),
  },
  {
    id: 'reports',
    label: 'Report Center',
    icon: <FileText className="w-4 h-4 shrink-0" />,
    matches: ['reports'],
    canSee: (r, p) => hasAnyView(r, p, ['reports']),
  },
  {
    id: 'users',
    label: 'Settings',
    icon: <Settings className="w-4 h-4 shrink-0" />,
    matches: ['users', 'database-worksheet'],
    canSee: (r, p) => r === 'SUPER_ADMIN' || hasAnyView(r, p, ['users']),
  },
];

const SUB_DIVISION_TO_MENU: Record<string, ErpMenuId> = {
  'Registrasi Mortuary': 'mortuary',
  'Checklist APD': 'mortuary',
  'Inventaris & Tagging Aset': 'assets',
  'Mutasi & Pemeliharaan': 'assets',
  'Kartu Parkir': 'parking-cards',
  'Kartu Akses': 'access-cards',
  'Pendapatan Parkir': 'parking-revenue',
  'Audit Parkir & Kasir': 'audit-parking',
  'Rekap SLA': 'sla',
  'Daily Inspection': 'inspection-daily',
  'Weekly Inspection': 'inspection-weekly',
  'Perizinan Kendaraan': 'vehicle-tax',
  'Perizinan Outsource': 'div-perizinan-track',
  'Perizinan Tenant': 'div-perizinan-alarm',
  'Masa Berlaku Izin': 'div-perizinan-track',
  'Alarm Kadaluarsa (K3/B3)': 'div-perizinan-alarm',
  'SLA Perpanjangan': 'div-perizinan-sla',
  'Alokasi vs Realisasi': 'div-budget-mon',
  'Pengajuan RAB Perbaikan': 'div-budget-rab',
  'Verifikasi Mingguan/Bulan': 'div-budget-verif',
  Patroli: 'div-security-patrol',
  Visitor: 'div-security-visitor',
  'Laporan CCTV Non Terintegrasi': 'div-security-cctv',
  'Kebersihan & Sweeping': 'div-cleaning-sweeping',
  'Stok Linen & Wash': 'div-linen-stock',
  'Kerusakan Kain': 'div-linen-damage',
  'Audit Storage Linen': 'div-linen-storage',
  'Armada & Jadwal Driver': 'fleet',
  'Perawatan Kendaraan': 'vehicle-maintenance',
  'Pajak & KIR Kendaraan': 'vehicle-tax',
  'SLA Ambulance': 'div-driver-ambulance',
  'Kebersihan Kendaraan Operasional': 'div-hygiene-kendaraan',
  'Kebersihan Periodik': 'div-hygiene-periodik',
  'Coating & Kristal Periodik': 'div-hygiene-coating',
  'Ceklist Pembersihan Kulkas': 'div-hygiene-kulkas',
  'Ceklist Pembersihan Wastafel Sputum': 'div-hygiene-sputum',
  'Ceklist Pembersihan Dispenser': 'div-hygiene-dispenser',
  'Laporan Logistik': 'div-hygiene-logistik',
  'Sabun & Sanitizer': 'div-hygiene-sabun',
  Tisu: 'div-hygiene-tisu',
  'Pro bin': 'div-hygiene-probin',
  'Pro Mat': 'div-hygiene-promat',
  'Limbah B3 & Medis': 'div-hygiene-b3',
  'Pest Control & Uji Lab': 'div-hygiene-pest',
  'Audit Hygiene RS': 'div-hygiene-audit',
};

function matchesSidebarScope(
  item: MainNavItem,
  roleCode: ErpRoleCode,
  divisionScope?: string | null,
  subDivisionScope?: string | null,
): boolean {
  if (roleCode === 'SUPER_ADMIN') return true;
  if (item.id === 'dashboard') return true;
  if (item.id === 'users') return false;
  if (item.id === 'reports') return roleCode === 'ADMIN' || roleCode === 'VIEWER';

  if (divisionScope && divisionScope !== 'Semua Bagian') {
    if (item.label.toLowerCase() !== divisionScope.toLowerCase()) {
      return false;
    }
  }
  if (roleCode === 'USER' && subDivisionScope && subDivisionScope !== 'Seluruh Sub-Bagian') {
    const mappedMenu = SUB_DIVISION_TO_MENU[subDivisionScope];
    if (mappedMenu) {
      return item.matches.includes(mappedMenu);
    }
  }
  return true;
}

export function ErpSidebar({
  activeMenu,
  onSelectMenu,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  user,
  userId = '',
  roleCode,
  permissions,
  divisionScope,
  subDivisionScope,
  dashboardAccessRules,
  onOpenPortalFmsga,
  onLogout,
}: ErpSidebarProps) {
  const [logoFailed, setLogoFailed] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  useEffect(() => {
    if (!accountModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccountModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [accountModalOpen]);

  const activeRules = dashboardAccessRules ?? getDefaultDashboardAccessRules();
  const effectiveDivisionScope = resolveEffectiveUserDivision(roleCode, divisionScope, activeRules);
  const allowedDashboardMenus = getAllowedDashboardMenus(roleCode, userId, activeRules, permissions);

  const handleNav = (item: MainNavItem) => {
    if (item.id === 'dashboard') {
      onSelectMenu(resolveDefaultDashboardMenu(roleCode, userId, activeRules, permissions));
      onCloseMobile();
      return;
    }

    // User with specific subDivisionScope jumps directly into their scoped sub-menu
    if (roleCode === 'USER' && subDivisionScope && subDivisionScope !== 'Seluruh Sub-Bagian') {
      const scopedMenu = SUB_DIVISION_TO_MENU[subDivisionScope];
      if (scopedMenu && item.matches.includes(scopedMenu)) {
        onSelectMenu(scopedMenu);
        onCloseMobile();
        return;
      }
    }

    // Pick the first accessible menu ID inside the hub if the default requires another module permission
    if (item.id === 'parking-cards' && !hasModulePermission(roleCode, permissions, 'parking-cards', 'view')) {
      if (hasModulePermission(roleCode, permissions, 'access-cards', 'view')) {
        onSelectMenu('access-cards');
      } else if (hasModulePermission(roleCode, permissions, 'parking-revenue', 'view')) {
        onSelectMenu('parking-revenue');
      } else {
        onSelectMenu('audit-parking');
      }
    } else if (item.id === 'mortuary' && !hasModulePermission(roleCode, permissions, 'mortuary', 'view')) {
      onSelectMenu('mortuary-history');
    } else if (item.id === 'sla' && !hasModulePermission(roleCode, permissions, 'sla', 'view')) {
      onSelectMenu('inspection-daily');
    } else if (item.id === 'vehicle-tax' && !hasModulePermission(roleCode, permissions, 'vehicle-tax', 'view')) {
      if (hasGranularModulePermission(roleCode, permissions, 'perizinan-outsource', 'view', 'perizinan')) {
        onSelectMenu('div-perizinan-track');
      } else {
        onSelectMenu('div-perizinan-alarm');
      }
    } else if (item.id === 'fleet' && !hasModulePermission(roleCode, permissions, 'fleet', 'view')) {
      if (hasModulePermission(roleCode, permissions, 'vehicle-maintenance', 'view')) {
        onSelectMenu('vehicle-maintenance');
      } else if (hasGranularModulePermission(roleCode, permissions, 'fleet-usage', 'view', 'fleet')) {
        onSelectMenu('fleet-usage');
      } else {
        onSelectMenu('div-driver-ambulance');
      }
    } else if (item.id === 'users' && !hasModulePermission(roleCode, permissions, 'users', 'view')) {
      if (roleCode === 'SUPER_ADMIN') {
        onSelectMenu('database-worksheet');
      } else {
        onSelectMenu('users');
      }
    } else {
      onSelectMenu(item.id);
    }
    onCloseMobile();
  };

  const navContent = (isCollapsed: boolean) => (
    <div className="flex flex-col h-full bg-gradient-to-b from-[#071A33] via-[#09203F] to-[#061529] text-slate-200 select-none backdrop-blur-xl">
      {/* Official Mayapada Hospital Logo + Name + Address */}
      <div className="px-3.5 py-3 border-b border-white/10 shrink-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`bg-white/95 rounded-xl flex items-center justify-center shrink-0 shadow-[0_6px_16px_-4px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.9)] ${
                isCollapsed ? 'w-9 h-9 p-1' : 'px-2 py-1.5'
              }`}
            >
              {!logoFailed ? (
                <img
                  src="/assets/aistudio/logo_mayapada_684a4f40.png"
                  alt="Logo Mayapada Hospital"
                  className={isCollapsed ? 'h-5 w-auto object-contain' : 'h-7 w-auto object-contain'}
                  onError={() => setLogoFailed(true)}
                />
              ) : (
                <Building2 className="w-5 h-5 text-[#0066B2]" />
              )}
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <div className="text-xs font-bold text-white tracking-tight leading-tight">
                  Mayapada Hospital Kuningan
                </div>
                <div className="text-[11px] font-semibold text-[#10B981] mt-0.5 leading-tight">
                  GA Operations
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            className="hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup menu navigasi"
            className="lg:hidden inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isCollapsed && (
          <p className="mt-2 text-[10px] leading-relaxed text-slate-400">
            {HOSPITAL_ADDRESS}
          </p>
        )}
      </div>

      {/* Menu items — strictly 14 ordered items scoped by 3 roles */}
      <nav aria-label="Navigasi Utama GA" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
        {MAIN_NAV_ITEMS.filter(
          (item) =>
            item.canSee(roleCode, permissions) &&
            matchesSidebarScope(item, roleCode, effectiveDivisionScope, subDivisionScope) &&
            (item.id !== 'dashboard' || allowedDashboardMenus.length > 0),
        ).map((item) => {
          const active = item.matches.includes(activeMenu);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item)}
              title={isCollapsed ? item.label : undefined}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium text-left transition-all ${
                active
                  ? 'glass-pill-active text-white font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              } ${isCollapsed ? 'justify-center px-2' : ''}`}
            >
              {item.icon}
              {!isCollapsed && <span className="leading-snug flex-1">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Footer: Portal FMSGA link + Frosted-glass User Profile Card & Keluar */}
      <div className="p-2.5 border-t border-white/10 shrink-0 space-y-2.5">
        <button
          type="button"
          onClick={onOpenPortalFmsga}
          title={isCollapsed ? 'Portal FMSGA Terpadu' : undefined}
          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer ${
            isCollapsed ? 'justify-center px-2' : ''
          }`}
        >
          <ExternalLink className="w-4 h-4 shrink-0 text-[#1FA34B]" />
          {!isCollapsed && <span className="truncate">Portal FMSGA Terpadu</span>}
        </button>

        {/* Wadah Frosted-Glass Profil Pengguna di pojok kiri bawah sidebar */}
        {isCollapsed ? (
          <div className="rounded-2xl p-1.5 bg-white/12 backdrop-blur-xl border border-white/20 shadow-[0_10px_28px_-8px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.24)] flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              title={`Detail Akun: ${user.name} (${user.roleName})`}
              aria-label={`Buka detail akun ${user.name}`}
              className="w-9 h-9 rounded-xl bg-white/95 flex items-center justify-center shadow-sm ring-2 ring-[#1D63B8]/40 hover:scale-[1.03] hover:ring-[#1FA34B]/70 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1FA34B]"
            >
              <UserCircle2 className="w-6 h-6 text-[#1D63B8]" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onLogout();
              }}
              title="Keluar"
              aria-label="Keluar dari aplikasi"
              className="w-9 h-8 rounded-xl bg-white/10 hover:bg-red-500/85 border border-white/15 hover:border-red-400/60 text-slate-200 hover:text-white inline-flex items-center justify-center transition-all duration-150 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="rounded-2xl p-2 bg-gradient-to-br from-white/16 via-[#1D63B8]/18 to-[#0D3B7A]/40 backdrop-blur-xl border border-white/22 shadow-[0_12px_30px_-10px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.26)] flex items-center justify-between gap-2">
            {/* Area Profil Dapat Diklik -> Membuka Detail Akun */}
            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              aria-label={`Lihat detail akun ${user.name}`}
              title="Klik untuk melihat detail akun"
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-xl p-1 -m-0.5 hover:bg-white/12 active:scale-[0.99] transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1FA34B]"
            >
              <div className="w-9 h-9 rounded-xl bg-white/95 flex items-center justify-center shrink-0 shadow-[0_4px_12px_-2px_rgba(13,59,122,0.45)] ring-2 ring-[#1D63B8]/35">
                <UserCircle2 className="w-6 h-6 text-[#1D63B8]" />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="text-xs font-bold text-white truncate">
                  {user.name}
                </div>
                <div className="text-[11px] font-medium text-sky-100/80 truncate mt-0.5">
                  {user.roleName}
                </div>
              </div>
            </button>

            {/* Tombol Keluar di sisi kanan kartu profil */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onLogout();
              }}
              aria-label="Keluar dari akun"
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white/12 hover:bg-red-500/90 border border-white/20 hover:border-red-300/60 text-[11px] font-semibold text-white shadow-sm transition-all duration-150 shrink-0 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Keluar</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const unitLabel = user.departmentName
    ? `${user.departmentName} · General Affairs Mayapada Hospital Kuningan`
    : 'General Affairs · Mayapada Hospital Kuningan';

  const scopeLabel = [
    user.divisionScope && user.divisionScope !== 'Semua Bagian' ? user.divisionScope : 'Seluruh Unit General Affairs',
    user.subDivisionScope && user.subDivisionScope !== 'Seluruh Sub-Bagian' ? user.subDivisionScope : null,
  ]
    .filter(Boolean)
    .join(' / ');

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 border-r border-slate-800 ${
          collapsed ? 'w-16' : 'w-72'
        }`}
      >
        <div className="sticky top-0 h-screen">{navContent(collapsed)}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 h-full shadow-2xl">
            {navContent(false)}
          </aside>
        </div>
      )}

      {/* Modal Detail Akun Pengguna (iOS Glassmorphism · Palet Mayapada) */}
      {accountModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-detail-modal-title"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-[#071A33]/55 backdrop-blur-md transition-opacity"
            onClick={() => setAccountModalOpen(false)}
            aria-hidden="true"
          />

          <div className="relative z-10 w-full max-w-md rounded-3xl overflow-hidden bg-white/92 dark:bg-[#0B1B36]/92 backdrop-blur-2xl border border-white/85 dark:border-white/15 shadow-[0_24px_64px_-12px_rgba(13,59,122,0.48)] text-slate-900 dark:text-slate-100">
            {/* Header Frosted Mayapada Navy-Ocean-Green */}
            <div className="relative px-6 pt-6 pb-5 bg-gradient-to-br from-[#0D3B7A] via-[#1D63B8] to-[#16803C] text-white">
              <button
                type="button"
                onClick={() => setAccountModalOpen(false)}
                aria-label="Tutup detail akun"
                className="absolute right-4 top-4 w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 inline-flex items-center justify-center text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3.5 pr-8">
                <div className="w-14 h-14 rounded-2xl bg-white/95 flex items-center justify-center shrink-0 shadow-[0_10px_24px_-6px_rgba(7,26,51,0.45)] ring-4 ring-white/25">
                  <UserCircle2 className="w-9 h-9 text-[#1D63B8]" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-white/80">
                    Detail Akun Pengguna
                  </p>
                  <h2
                    id="account-detail-modal-title"
                    className="text-lg font-bold tracking-tight text-white truncate mt-0.5"
                  >
                    {user.name}
                  </h2>
                  <p className="text-xs font-medium text-sky-100/90 truncate mt-0.5">
                    {user.roleName} · {user.roleCode}
                  </p>
                </div>
              </div>
            </div>

            {/* Detail Informasi Akun */}
            <div className="px-6 py-5 divide-y divide-slate-200/75 dark:divide-slate-700/60">
              <div className="pb-3.5 flex items-start gap-3">
                <Building2 className="w-4 h-4 text-[#1D63B8] dark:text-sky-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Unit / Divisi
                  </div>
                  <div className="text-xs font-semibold text-[#0D3B7A] dark:text-white mt-0.5">
                    {unitLabel}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Cakupan Akses: {scopeLabel}
                  </div>
                </div>
              </div>

              <div className="py-3.5 flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-[#16803C] dark:text-[#1FA34B] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Status Sesi & Akun
                    </div>
                    <div className="text-xs font-semibold text-[#16803C] dark:text-[#1FA34B] inline-flex items-center gap-1.5 mt-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Sesi Aktif · Akun {user.status}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="py-3.5 flex items-start gap-3">
                <Mail className="w-4 h-4 text-[#1D63B8] dark:text-sky-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Email Akun
                  </div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-0.5 break-all">
                    {user.email || '-'}
                  </div>
                </div>
              </div>

              <div className="pt-3.5 flex items-start gap-3">
                <IdCard className="w-4 h-4 text-[#0D3B7A] dark:text-sky-300 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      ID Pegawai & Peran Sistem
                    </div>
                    <div className="text-xs font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                      {user.employeeId || '-'} · {user.roleName}
                    </div>
                  </div>
                  <BadgeCheck className="w-4 h-4 text-[#1FA34B] shrink-0" />
                </div>
              </div>
            </div>

            {/* Footer Aksi */}
            <div className="px-6 py-4 bg-slate-50/75 dark:bg-slate-900/55 border-t border-slate-200/75 dark:border-slate-700/60 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setAccountModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-colors cursor-pointer whitespace-nowrap"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => {
                  setAccountModalOpen(false);
                  onLogout();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0D3B7A] to-[#1D63B8] hover:from-red-600 hover:to-red-700 text-xs font-semibold text-white shadow-sm transition-all duration-150 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
