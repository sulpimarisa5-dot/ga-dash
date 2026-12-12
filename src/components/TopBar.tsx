import { Lock, LogOut, Menu, Moon, Search, Sun } from 'lucide-react';
import type { AuthUser } from '../types/ga';

interface TopBarProps {
  breadcrumb: string;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  authUser: AuthUser | null;
  onOpenGaLogin: () => void;
  onLogout: () => void;
  onOpenMobileMenu: () => void;
}

export function TopBar({
  breadcrumb,
  searchQuery,
  onSearchChange,
  isDark,
  onToggleTheme,
  authUser,
  onOpenGaLogin,
  onLogout,
  onOpenMobileMenu,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-16 px-4 lg:px-6 bg-white/95 dark:bg-[#081121]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Buka menu navigasi"
          className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Mayapada Hospital Kuningan
          </span>
          <span className="hidden sm:inline text-slate-400 dark:text-slate-600">/</span>
          <span className="font-semibold text-slate-900 dark:text-white truncate">{breadcrumb}</span>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <div className="relative hidden md:block w-56 lg:w-64">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Cari di portal dan dasbor GA"
            placeholder="Cari bagian, laporan, SLA..."
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
          <span>{isDark ? 'Mode Terang' : 'Mode Gelap'}</span>
        </button>

        {authUser ? (
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-slate-800 text-white hover:bg-slate-800 dark:hover:bg-slate-700 border border-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar ({authUser.role})</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenGaLogin}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Mode Admin</span>
          </button>
        )}
      </div>
    </header>
  );
}
