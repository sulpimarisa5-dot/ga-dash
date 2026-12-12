import {
  Building2,
  ExternalLink,
  LayoutGrid,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import type { AuthUser } from '../types/ga';

export type AppRoute = 'portal-fmsga' | 'fms-view' | 'k3l-view' | 'ga-login' | 'ga-dashboard';

interface SidebarProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onOpenGaPortal: () => void;
  authUser: AuthUser | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeRoute,
  onNavigate,
  onOpenGaPortal,
  authUser,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItemClass = (isActive: boolean) =>
    `w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
      isActive
        ? 'bg-sky-50 text-sky-700 dark:bg-[#113353] dark:text-sky-300 border border-sky-200 dark:border-sky-800/70'
        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white border border-transparent'
    }`;

  const content = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0B1424] border-r border-slate-200 dark:border-slate-800/80 w-64 shrink-0">
      {/* Brand Card */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800/80">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="bg-white rounded-xl px-3 py-2 border border-slate-200 shadow-xs w-full flex items-center gap-2.5">
            <img
              src="/assets/aistudio/logo_mayapada_684a4f40.png"
              alt="Logo Mayapada Hospital"
              className="h-7 w-auto object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#143D73] leading-tight">
                Mayapada Hospital Kuningan
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup navigasi"
            className="lg:hidden p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Jl H. R. Rasuna Said Kav C-18 12940 Karet Kuningan Daerah Khusus Ibukota Jakarta
        </p>
      </div>

      {/* Navigation Groups */}
      <nav aria-label="Navigasi Portal FMSGA" className="flex-1 overflow-y-auto p-3 space-y-6">
        <div>
          <p className="px-3 mb-2 text-xs font-medium text-slate-400 dark:text-slate-500">
            Tampilan Dasbor
          </p>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                onNavigate('portal-fmsga');
                onCloseMobile();
              }}
              className={navItemClass(activeRoute === 'portal-fmsga')}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <LayoutGrid className="w-4 h-4 shrink-0" />
                <span className="truncate">Portal FMSGA</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigate('fms-view');
                onCloseMobile();
              }}
              className={navItemClass(activeRoute === 'fms-view')}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Wrench className="w-4 h-4 shrink-0" />
                <span className="truncate">FMS · Fasilitas & MEP</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenGaPortal();
                onCloseMobile();
              }}
              className={navItemClass(activeRoute === 'ga-dashboard' || activeRoute === 'ga-login')}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Building2 className="w-4 h-4 shrink-0" />
                <span className="truncate">GA · Layanan Umum</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigate('k3l-view');
                onCloseMobile();
              }}
              className={navItemClass(activeRoute === 'k3l-view')}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="truncate">K3L · Keselamatan RS</span>
              </span>
            </button>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80">
          <p className="px-3 mb-2 text-xs font-medium text-slate-400 dark:text-slate-500">
            Navigasi Cepat Sistem
          </p>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                onNavigate('fms-view');
                onCloseMobile();
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
            >
              <span className="flex items-center gap-2.5 truncate">
                <Wrench className="w-4 h-4 shrink-0 text-slate-400" />
                <span className="truncate">Portal FMS</span>
              </span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenGaPortal();
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors border ${
                activeRoute === 'ga-login' || activeRoute === 'ga-dashboard'
                  ? 'border-sky-500/50 bg-sky-500/10 text-sky-600 dark:text-sky-300'
                  : 'border-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Building2 className="w-4 h-4 shrink-0" />
                <span className="truncate">Portal GA</span>
              </span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" />
            </button>

            <button
              type="button"
              onClick={() => {
                onNavigate('k3l-view');
                onCloseMobile();
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
            >
              <span className="flex items-center gap-2.5 truncate">
                <ShieldCheck className="w-4 h-4 shrink-0 text-slate-400" />
                <span className="truncate">Portal K3L</span>
              </span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          </div>
        </div>
      </nav>

      {/* Active Session Footer */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 text-xs">
        {authUser ? (
          <div className="rounded-lg bg-slate-100 dark:bg-slate-900/90 p-2.5 border border-slate-200 dark:border-slate-800">
            <div className="font-semibold text-slate-900 dark:text-white truncate">{authUser.name}</div>
            <div className="text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {authUser.role === 'ADMIN' ? 'Admin Divisi GA' : `PIC · ${authUser.assignedBagian}`}
            </div>
          </div>
        ) : (
          <div className="text-slate-500 dark:text-slate-400 px-1">
            Klik <span className="font-medium text-slate-700 dark:text-slate-200">Portal GA</span> untuk masuk akun GA.
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
