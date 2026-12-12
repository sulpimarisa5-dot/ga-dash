import {
  ArrowRight,
  Camera,
  ClipboardCheck,
  FileText,
  LayoutGrid,
  PlusCircle,
  TrendingUp,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import type { AuthUser, BagianId, GaDashboardData } from '../types/ga';
import { GaAdminAssetsSection } from './ga/GaAdminAssetsSection';
import { GaInspeksiSection } from './ga/GaInspeksiSection';
import { GaOverviewSection, type GaTabId } from './ga/GaOverviewSection';
import { GaPelaporanSection } from './ga/GaPelaporanSection';
import { GaSecurityOpsSection } from './ga/GaSecurityOpsSection';
import { GaSlaSection } from './ga/GaSlaSection';

interface GaDashboardViewProps {
  data: GaDashboardData | null;
  loading: boolean;
  authUser: AuthUser;
  token: string;
  searchQuery: string;
  onUpdateData: (updater: (prev: GaDashboardData) => GaDashboardData) => void;
}

export function GaDashboardView({
  data,
  loading,
  authUser,
  token,
  searchQuery,
  onUpdateData,
}: GaDashboardViewProps) {
  const [activeTab, setActiveTab] = useState<GaTabId>('overview');
  const [selectedBagian, setSelectedBagian] = useState<BagianId | 'all'>('all');
  const [reportFormSignal, setReportFormSignal] = useState(0);
  const [inspectionFormSignal, setInspectionFormSignal] = useState(0);
  const [securitySubTabSignal, setSecuritySubTabSignal] = useState<
    { tab: 'patroli' | 'visitor' | 'cctv'; seq: number } | undefined
  >(undefined);

  if (loading || !data) {
    return (
      <div className="p-6 max-w-7xl mx-auto space-y-4 animate-pulse">
        <div className="h-20 rounded-xl bg-slate-200 dark:bg-slate-800/60" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800/60" />
          <div className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800/60" />
          <div className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800/60" />
          <div className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800/60" />
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: GaTabId; label: string; icon: typeof LayoutGrid }> = [
    { id: 'overview', label: 'Ringkasan & 9 Bagian', icon: LayoutGrid },
    { id: 'sla', label: 'SLA · Periode', icon: TrendingUp },
    { id: 'pelaporan', label: 'Pelaporan · Bagian', icon: FileText },
    { id: 'inspeksi', label: 'Inspeksi · Daily/Weekly/Bulanan', icon: ClipboardCheck },
    { id: 'security-ops', label: 'Patroli · Visitor · CCTV', icon: Camera },
    { id: 'aset-budget', label: 'Aset · Ijin · Budget', icon: Wallet },
  ];

  const handleQuickMaintenanceRequest = () => {
    setActiveTab('pelaporan');
    setReportFormSignal((n) => n + 1);
  };

  const handleQuickCctvInspection = () => {
    setActiveTab('security-ops');
    setSecuritySubTabSignal((prev) => ({ tab: 'cctv', seq: (prev?.seq ?? 0) + 1 }));
  };

  const handleQuickDailyInspection = () => {
    setActiveTab('inspeksi');
    setInspectionFormSignal((n) => n + 1);
  };

  const handleQuickVisitorLog = () => {
    setActiveTab('security-ops');
    setSecuritySubTabSignal((prev) => ({ tab: 'visitor', seq: (prev?.seq ?? 0) + 1 }));
  };

  return (
    <div className="p-4 lg:p-6 max-w-7xl mx-auto space-y-6">
      {/* GA Division Header Banner */}
      <div className="rounded-2xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wide text-sky-600 dark:text-sky-400">
            DIVISI GENERAL AFFAIR - {authUser.role}
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
            Dashboard & Portal Operasional Divisi GA
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Mayapada Hospital Kuningan · Pengendalian 9 Bagian, SLA Periode, Pelaporan, Inspeksi & Security Ops
          </p>
        </div>

        {/* 9 Bagian Quick Filter Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="ga-bagian-global" className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Filter Bagian:
          </label>
          <select
            id="ga-bagian-global"
            value={selectedBagian}
            onChange={(e) => setSelectedBagian(e.target.value as BagianId | 'all')}
            className="px-3 py-2 rounded-lg text-xs font-semibold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
          >
            <option value="all">Semua 9 Bagian</option>
            {data.bagianList.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nama}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Quick-Action Cards Row */}
      <section aria-label="Aksi Cepat Tugas GA" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={handleQuickMaintenanceRequest}
          className="text-left p-4 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 hover:border-sky-500 dark:hover:border-sky-500/70 transition-colors group flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-sky-600 dark:text-sky-400">
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span>Aksi Cepat · Pelaporan</span>
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-1.5">
              Permintaan Maintenance Baru
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Buka formulir laporan & perbaikan unit
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-sky-500 shrink-0 mt-1 transition-colors" />
        </button>

        <button
          type="button"
          onClick={handleQuickCctvInspection}
          className="text-left p-4 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 hover:border-sky-500 dark:hover:border-sky-500/70 transition-colors group flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <Camera className="w-4 h-4 shrink-0" />
              <span>Aksi Cepat · Security</span>
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-1.5">
              Inspeksi CCTV
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Pantau kamera & status rekaman NVR
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-sky-500 shrink-0 mt-1 transition-colors" />
        </button>

        <button
          type="button"
          onClick={handleQuickDailyInspection}
          className="text-left p-4 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 hover:border-sky-500 dark:hover:border-sky-500/70 transition-colors group flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-600 dark:text-amber-400">
              <ClipboardCheck className="w-4 h-4 shrink-0" />
              <span>Aksi Cepat · Mutu</span>
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-1.5">
              Checklist Inspeksi Baru
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Isi inspeksi Daily, Weekly, atau Bulanan bagian
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-sky-500 shrink-0 mt-1 transition-colors" />
        </button>

        <button
          type="button"
          onClick={handleQuickVisitorLog}
          className="text-left p-4 rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 hover:border-sky-500 dark:hover:border-sky-500/70 transition-colors group flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-sky-600 dark:text-sky-400">
              <UserCheck className="w-4 h-4 shrink-0" />
              <span>Aksi Cepat · Visitor</span>
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-1.5">
              Registrasi Visitor Masuk
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Catat kartu tamu & vendor eksternal
            </p>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-sky-500 shrink-0 mt-1 transition-colors" />
        </button>
      </section>

      {/* Horizontal Module Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Modul Dashboard GA"
        className="flex flex-wrap items-center gap-1.5 pb-1"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 border ${
                active
                  ? 'bg-sky-600 text-white border-sky-500'
                  : 'bg-white dark:bg-[#0B1528] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Module Viewport */}
      {activeTab === 'overview' && (
        <GaOverviewSection
          data={data}
          authUser={authUser}
          selectedBagian={selectedBagian}
          onSelectBagian={setSelectedBagian}
          onSwitchTab={setActiveTab}
        />
      )}

      {activeTab === 'sla' && (
        <GaSlaSection
          data={data}
          authUser={authUser}
          token={token}
          selectedBagian={selectedBagian}
          onSelectBagian={setSelectedBagian}
          onSlaCreated={(record) =>
            onUpdateData((prev) => ({ ...prev, sla: [record, ...prev.sla] }))
          }
          onSlaUpdated={(record) =>
            onUpdateData((prev) => ({
              ...prev,
              sla: prev.sla.map((s) => (s.id === record.id ? record : s)),
            }))
          }
        />
      )}

      {activeTab === 'pelaporan' && (
        <GaPelaporanSection
          data={data}
          authUser={authUser}
          token={token}
          searchQuery={searchQuery}
          selectedBagian={selectedBagian}
          onSelectBagian={setSelectedBagian}
          openFormSignal={reportFormSignal}
          onCreated={(record) =>
            onUpdateData((prev) => ({ ...prev, pelaporan: [record, ...prev.pelaporan] }))
          }
          onUpdated={(record) =>
            onUpdateData((prev) => ({
              ...prev,
              pelaporan: prev.pelaporan.map((p) => (p.id === record.id ? record : p)),
            }))
          }
          onDeleted={(id) =>
            onUpdateData((prev) => ({
              ...prev,
              pelaporan: prev.pelaporan.filter((p) => p.id !== id),
            }))
          }
        />
      )}

      {activeTab === 'inspeksi' && (
        <GaInspeksiSection
          data={data}
          authUser={authUser}
          token={token}
          selectedBagian={selectedBagian}
          onSelectBagian={setSelectedBagian}
          openFormSignal={inspectionFormSignal}
          onCreated={(record) =>
            onUpdateData((prev) => ({ ...prev, inspeksi: [record, ...prev.inspeksi] }))
          }
        />
      )}

      {activeTab === 'security-ops' && (
        <GaSecurityOpsSection
          data={data}
          token={token}
          requestedSubTab={securitySubTabSignal}
          onPatroliCreated={(record) =>
            onUpdateData((prev) => ({ ...prev, patroli: [record, ...prev.patroli] }))
          }
          onVisitorCreated={(record) =>
            onUpdateData((prev) => ({ ...prev, visitor: [record, ...prev.visitor] }))
          }
          onVisitorCheckedOut={(record) =>
            onUpdateData((prev) => ({
              ...prev,
              visitor: prev.visitor.map((v) => (v.id === record.id ? record : v)),
            }))
          }
          onCctvUpdated={(record) =>
            onUpdateData((prev) => ({
              ...prev,
              cctv: prev.cctv.map((c) => (c.id === record.id ? record : c)),
            }))
          }
        />
      )}

      {activeTab === 'aset-budget' && (
        <GaAdminAssetsSection
          data={data}
          authUser={authUser}
          token={token}
          onAsetCreated={(record) =>
            onUpdateData((prev) => ({ ...prev, aset: [record, ...prev.aset] }))
          }
          onIjinCreated={(record) =>
            onUpdateData((prev) => ({ ...prev, ijin: [record, ...prev.ijin] }))
          }
          onBudgetCreated={(record) =>
            onUpdateData((prev) => ({ ...prev, budget: [record, ...prev.budget] }))
          }
          onBudgetUpdated={(record) =>
            onUpdateData((prev) => ({
              ...prev,
              budget: prev.budget.map((b) => (b.id === record.id ? record : b)),
            }))
          }
        />
      )}
    </div>
  );
}
