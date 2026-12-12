import {
  Bell,
  Calendar,
  Menu,
  Moon,
  Sun,
} from 'lucide-react';
import { useState } from 'react';
import type { DashboardNotification, ErpMenuId } from '../../types/erp';

export type DateRangePreset = 'all' | 'today' | '7d' | '30d' | 'month' | 'year' | 'custom';

interface ErpTopBarProps {
  breadcrumb: string;
  notifications: DashboardNotification[];
  datePreset: DateRangePreset;
  dateFrom: string;
  dateTo: string;
  onChangeDatePreset: (preset: DateRangePreset) => void;
  onChangeCustomDates: (from: string, to: string) => void;
  onNavigateMenu: (menu: ErpMenuId) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
}

export function ErpTopBar({
  breadcrumb,
  notifications,
  datePreset,
  dateFrom,
  dateTo,
  onChangeDatePreset,
  onChangeCustomDates,
  onNavigateMenu,
  isDark,
  onToggleTheme,
  onOpenMobileMenu,
}: ErpTopBarProps) {
  const [notifOpen, setNotifOpen] = useState(false);

  const criticalCount = notifications.filter((n) => n.severity === 'critical' || n.severity === 'warning').length;

  return (
    <header className="sticky top-0 z-30 h-16 bg-gradient-to-r from-[#0D3B7A] via-[#1D63B8] to-[#16803C] dark:from-[#071A33] dark:via-[#0D3B7A] dark:to-[#0F5B2C] backdrop-blur-2xl border-b border-white/25 dark:border-white/15 shadow-[0_8px_28px_-8px_rgba(13,59,122,0.4)] px-4 lg:px-6 flex items-center justify-between gap-3">
      {/* Left: mobile menu + breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Buka menu navigasi"
          className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white shadow-sm transition-colors cursor-pointer"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-white/80">
            <span className="hidden sm:inline font-bold text-[#86EFAC]">GA Operations</span>
            <span className="hidden sm:inline text-white/55">/</span>
            <span className="font-bold text-white truncate">
              {breadcrumb}
            </span>
          </div>
          <p className="text-[11px] text-sky-100/85 hidden md:block truncate max-w-xl">
            Mayapada Hospital Kuningan · Jl H. R. Rasuna Said Kav C-18 12940 Karet Kuningan Daerah Khusus Ibukota Jakarta
          </p>
        </div>
      </div>

      {/* Right: Date filter, Notifications, Theme */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Date range filter */}
        <div className="hidden xl:flex items-center gap-1.5 bg-white/15 hover:bg-white/20 backdrop-blur-md border border-white/25 rounded-xl px-2.5 py-1.5 transition-colors">
          <Calendar className="w-3.5 h-3.5 text-[#86EFAC] shrink-0" />
          <label htmlFor="topbar-date-filter" className="sr-only">
            Filter Rentang Tanggal
          </label>
          <select
            id="topbar-date-filter"
            value={datePreset}
            onChange={(e) => onChangeDatePreset(e.target.value as DateRangePreset)}
            className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer [&>option]:text-slate-900 [&>option]:bg-white"
          >
            <option value="all">Semua Periode</option>
            <option value="today">Hari Ini</option>
            <option value="7d">7 Hari Terakhir</option>
            <option value="30d">30 Hari Terakhir</option>
            <option value="month">Bulan Ini</option>
            <option value="year">Tahun Ini</option>
            <option value="custom">Kustom Tanggal</option>
          </select>
          {datePreset === 'custom' && (
            <div className="flex items-center gap-1 pl-1.5 border-l border-white/25">
              <input
                type="date"
                aria-label="Tanggal mulai"
                value={dateFrom}
                onChange={(e) => onChangeCustomDates(e.target.value, dateTo)}
                className="bg-transparent text-[11px] font-mono text-white focus:outline-none [color-scheme:dark]"
              />
              <span className="text-[11px] text-white/70">s/d</span>
              <input
                type="date"
                aria-label="Tanggal akhir"
                value={dateTo}
                onChange={(e) => onChangeCustomDates(dateFrom, e.target.value)}
                className="bg-transparent text-[11px] font-mono text-white focus:outline-none [color-scheme:dark]"
              />
            </div>
          )}
        </div>

        {/* Notifications */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            aria-label="Buka notifikasi operasional"
            className="relative inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white shadow-sm cursor-pointer transition-colors"
          >
            <Bell className="w-4 h-4" />
            {criticalCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 ring-2 ring-white/80 text-white text-[10px] font-bold flex items-center justify-center font-mono tabular-nums">
                {criticalCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded-2xl bg-white/95 dark:bg-[#0B1528]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-700 shadow-2xl z-40 overflow-hidden text-slate-900 dark:text-slate-100">
              <div className="px-4 py-2.5 bg-gradient-to-r from-[#0D3B7A] via-[#1D63B8] to-[#16803C] text-white flex items-center justify-between">
                <span className="text-xs font-bold">
                  Pengingat & Notifikasi GA ({notifications.length})
                </span>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="text-[11px] text-white/80 hover:text-white cursor-pointer"
                >
                  Tutup
                </button>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {notifications.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500 text-center">
                    Tidak ada pengingat mendesak saat ini.
                  </p>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onNavigateMenu(n.targetMenu);
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {n.type === 'facility-tour' ? 'Facility Tour · ' : ''}
                          {n.title}
                        </span>
                        <span
                          className={`text-[10px] font-mono tabular-nums shrink-0 ${
                            n.severity === 'critical'
                              ? 'text-red-600 dark:text-red-400 font-bold'
                              : n.severity === 'warning'
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : 'text-[#1D63B8] dark:text-sky-400'
                          }`}
                        >
                          {n.dueDate}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {n.subtitle}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Light / Dark theme toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
          className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white shadow-sm cursor-pointer transition-colors"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-white" />}
        </button>
      </div>
    </header>
  );
}
