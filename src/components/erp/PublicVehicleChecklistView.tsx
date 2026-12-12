import {
  AlertTriangle,
  Calendar,
  Car,
  CheckCircle2,
  ClipboardCheck,
  Image as ImageIcon,
  LogIn,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  FleetOperationalLogRecord,
  VehicleHygieneCategory,
  VehicleHygieneCheckState,
  VehicleHygieneLogRecord,
  VehicleHygieneShift,
} from '../../types/erp';
import { erpApi } from '../../utils/erpApi';
import {
  formatIsoToDdMmYyyy,
  getCurrentTransportationShift,
  getLocalIsoDate,
  TRANSPORTATION_SHIFT_WINDOWS,
} from '../../utils/erpLogic';
import {
  formatChecklistStatusLabel,
  getOperationalTemplateSections,
  getTemplateSectionsForCategory,
  type FleetUnitMeta,
} from '../../utils/vehicleHygieneTemplates';

interface PublicVehicleChecklistViewProps {
  initialPlate?: string;
  initialBarcode?: string;
  initialCategory?: VehicleHygieneCategory;
  initialTab?: 'operational' | 'hygiene';
  onRequestLogin: () => void;
}

function isSafeDataImageUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  return (
    val.startsWith('data:image/png;base64,') ||
    val.startsWith('data:image/jpeg;base64,') ||
    val.startsWith('data:image/jpg;base64,') ||
    val.startsWith('data:image/webp;base64,')
  );
}

export function PublicVehicleChecklistView({
  initialPlate,
  initialBarcode,
  initialCategory,
  initialTab = 'operational',
  onRequestLogin,
}: PublicVehicleChecklistViewProps) {
  const [activeTab, setActiveTab] = useState<'operational' | 'hygiene'>(initialTab);
  const [selectedPlate, setSelectedPlate] = useState<string>(initialPlate || '');
  const [activeBarcode, setActiveBarcode] = useState<string>(initialBarcode || '');
  const [selectedCategory, setSelectedCategory] = useState<VehicleHygieneCategory | ''>(
    initialCategory || '',
  );
  const [logDate, setLogDate] = useState<string>(() => getLocalIsoDate(new Date()));
  const [selectedShift, setSelectedShift] = useState<VehicleHygieneShift>(() =>
    getCurrentTransportationShift(),
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unitMeta, setUnitMeta] = useState<FleetUnitMeta | null>(null);
  const [units, setUnits] = useState<FleetUnitMeta[]>([]);
  const [recentDates, setRecentDates] = useState<string[]>([]);
  const [operationalLogs, setOperationalLogs] = useState<FleetOperationalLogRecord[]>([]);
  const [hygieneLogs, setHygieneLogs] = useState<VehicleHygieneLogRecord[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<Record<string, string>>({});
  const [lightboxImage, setLightboxImage] = useState<{ src: string; caption: string } | null>(null);

  const loadData = useCallback(
    async (plateArg: string, barcodeArg: string, catArg: string, dateArg: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await erpApi.getPublicVehicleChecklist({
          plate: plateArg || undefined,
          barcode: !plateArg && barcodeArg ? barcodeArg : undefined,
          category: catArg || undefined,
          date: dateArg || undefined,
        });
        setUnitMeta(res.selectedUnit);
        setUnits(res.units);
        setRecentDates(res.recentDates);
        setOperationalLogs(res.operationalLogs);
        setHygieneLogs(res.hygieneLogs);
        setPhotoPreviews(res.photoPreviews);
        if (!plateArg && res.selectedUnit?.plateNumber) {
          setSelectedPlate(res.selectedUnit.plateNumber);
        }
        if (!catArg && res.selectedUnit?.category) {
          setSelectedCategory(res.selectedUnit.category);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat data ceklist kendaraan. Silakan coba lagi.',
        );
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    loadData(selectedPlate, activeBarcode, selectedCategory, logDate);
  }, [loadData, selectedPlate, activeBarcode, selectedCategory, logDate]);

  // Auto-select a shift that has data if the current shift is empty on the chosen date
  useEffect(() => {
    const activeList = activeTab === 'operational' ? operationalLogs : hygieneLogs;
    if (activeList.length === 0) return;
    if (!activeList.some((l) => l.shift === selectedShift)) {
      setSelectedShift(activeList[0].shift);
    }
  }, [activeTab, operationalLogs, hygieneLogs, selectedShift]);

  const currentOpsLog = useMemo(
    () => operationalLogs.find((l) => l.shift === selectedShift) ?? null,
    [operationalLogs, selectedShift],
  );
  const currentHygLog = useMemo(
    () => hygieneLogs.find((l) => l.shift === selectedShift) ?? null,
    [hygieneLogs, selectedShift],
  );

  const activeCategory: VehicleHygieneCategory = unitMeta?.category ?? (selectedCategory || 'Mobil');

  const templateSections = useMemo(() => {
    return activeTab === 'operational'
      ? getOperationalTemplateSections(activeCategory)
      : getTemplateSectionsForCategory(activeCategory);
  }, [activeTab, activeCategory]);

  const activeLog = activeTab === 'operational' ? currentOpsLog : currentHygLog;

  const itemLookup = useMemo(() => {
    const map = new Map<string, VehicleHygieneCheckState>();
    const items = activeLog?.items ?? [];
    for (const it of items) {
      if (it?.key) map.set(it.key, it);
    }
    return map;
  }, [activeLog]);

  const summaryStats = useMemo(() => {
    const items = activeLog?.items ?? [];
    let okCount = 0;
    let issueCount = 0;
    for (const it of items) {
      const st = it.status ?? (it.checked ? 'B' : undefined);
      if (st === 'B') okCount += 1;
      else if (st === 'R' || st === 'T/A') issueCount += 1;
    }
    const totalTemplate = templateSections.reduce((sum, sec) => sum + sec.items.length, 0);
    return { okCount, issueCount, totalTemplate, filled: okCount + issueCount };
  }, [activeLog, templateSections]);

  const handleSelectUnitChange = (nextPlate: string) => {
    const found = units.find((u) => u.plateNumber === nextPlate);
    setActiveBarcode('');
    setSelectedPlate(nextPlate);
    setSelectedCategory(found?.category ?? '');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#EEF6FB] via-[#F2FBF7] to-[#E6F2FA] dark:from-[#060D1A] dark:via-[#081529] dark:to-[#071A24] text-slate-900 dark:text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-gradient-to-r from-[#0B2C5F] via-[#0E5A8A] to-[#00A859] text-white shadow-lg border-b border-white/15">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold tracking-tight truncate">
                Kartu Ceklist Kendaraan · Mayapada Hospital Kuningan
              </div>
              <div className="text-[11px] text-white/85 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>Mode Viewer · Scan Barcode Kartu Kendaraan (Tanpa Login Portal · Baca Saja)</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onRequestLogin}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#0B2C5F] hover:bg-sky-50 text-xs font-extrabold shadow-sm transition-colors shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            Masuk GA Operations
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-5 space-y-5">
        {/* Vehicle Identity & Filter Card */}
        <section className="rounded-2xl bg-white/90 dark:bg-[#0B1528]/90 backdrop-blur-xl border border-[#0E5A8A]/20 dark:border-sky-400/20 shadow-lg shadow-[#0B2C5F]/8 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#0B2C5F] to-[#00A859] text-white flex items-center justify-center shadow-md shrink-0">
                <Car className="w-6 h-6" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-extrabold font-mono text-[#0B2C5F] dark:text-white tracking-tight">
                    {unitMeta?.plateNumber || selectedPlate || 'Unit Armada'}
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#00A859]/15 text-[#008245] dark:text-emerald-300 border border-[#00A859]/30 text-[11px] font-bold">
                    {activeCategory}
                  </span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 font-medium mt-0.5">
                  {unitMeta?.brandModel || '-'} · Tahun {unitMeta?.year || '-'} ·{' '}
                  <span className="font-mono text-[#0E5A8A] dark:text-sky-300">
                    {unitMeta?.barcodeId || '-'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {units.length > 0 && (
                <select
                  aria-label="Pilih unit kendaraan"
                  value={unitMeta?.plateNumber || selectedPlate}
                  onChange={(e) => handleSelectUnitChange(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B2C5F] dark:text-white"
                >
                  {units.map((u) => (
                    <option key={u.plateNumber} value={u.plateNumber}>
                      {u.plateNumber} · {u.brandModel} ({u.category})
                    </option>
                  ))}
                </select>
              )}

              <div className="relative flex items-center">
                <Calendar className="w-3.5 h-3.5 text-[#0B2C5F] dark:text-sky-300 absolute left-3 pointer-events-none" />
                <input
                  type="date"
                  aria-label="Pilih tanggal ceklist"
                  value={logDate}
                  onChange={(e) => setLogDate(e.target.value)}
                  className="pl-8 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-[#0B2C5F] dark:text-white"
                />
              </div>

              <button
                type="button"
                onClick={() => loadData(selectedPlate, activeBarcode, selectedCategory, logDate)}
                disabled={loading}
                title="Muat ulang data"
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[#0B2C5F] dark:text-sky-300 border border-slate-200 dark:border-slate-700 disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {recentDates.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                Riwayat Tanggal Terisi:
              </span>
              {recentDates.slice(0, 7).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setLogDate(d)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition-colors ${
                    d === logDate
                      ? 'bg-[#0B2C5F] text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-sky-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {formatIsoToDdMmYyyy(d)}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Main Mode Tabs: Ceklist Kendaraan Operasional vs Kebersihan Kendaraan */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('operational')}
            className={`flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-xs sm:text-sm font-extrabold transition-all border ${
              activeTab === 'operational'
                ? 'bg-gradient-to-r from-[#0B2C5F] to-[#0E5A8A] text-white border-transparent shadow-md shadow-[#0B2C5F]/20'
                : 'bg-white/85 dark:bg-slate-900/70 text-[#0B2C5F] dark:text-slate-200 border-[#0E5A8A]/20 dark:border-slate-700 hover:bg-white'
            }`}
          >
            <ClipboardCheck className="w-4 h-4 shrink-0" />
            <span>Ceklist Harian Kendaraan</span>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-mono ${
                activeTab === 'operational'
                  ? 'bg-white/20 text-white'
                  : 'bg-[#0B2C5F]/10 text-[#0B2C5F] dark:bg-sky-400/15 dark:text-sky-300'
              }`}
            >
              {operationalLogs.length}/3 Shift
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('hygiene')}
            className={`flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-xs sm:text-sm font-extrabold transition-all border ${
              activeTab === 'hygiene'
                ? 'bg-gradient-to-r from-[#0E5A8A] to-[#00A859] text-white border-transparent shadow-md shadow-[#00A859]/20'
                : 'bg-white/85 dark:bg-slate-900/70 text-[#0B2C5F] dark:text-slate-200 border-[#00A859]/25 dark:border-slate-700 hover:bg-white'
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>Kebersihan Kendaraan</span>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-mono ${
                activeTab === 'hygiene'
                  ? 'bg-white/20 text-white'
                  : 'bg-[#00A859]/12 text-[#008245] dark:bg-emerald-400/15 dark:text-emerald-300'
              }`}
            >
              {hygieneLogs.length}/3 Shift
            </span>
          </button>
        </div>

        {/* 3-Shift Selector */}
        <div className="grid grid-cols-3 gap-2.5">
          {TRANSPORTATION_SHIFT_WINDOWS.map((sw) => {
            const list = activeTab === 'operational' ? operationalLogs : hygieneLogs;
            const hasShiftLog = list.some((l) => l.shift === sw.key);
            const isSelected = selectedShift === sw.key;
            return (
              <button
                key={sw.key}
                type="button"
                onClick={() => setSelectedShift(sw.key)}
                className={`rounded-xl p-3 text-left transition-all border ${
                  isSelected
                    ? 'bg-[#0B2C5F] text-white border-[#0B2C5F] shadow-md'
                    : 'bg-white/85 dark:bg-slate-900/70 text-slate-800 dark:text-slate-200 border-slate-200/80 dark:border-slate-700 hover:border-[#0E5A8A]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-extrabold">Shift {sw.label}</span>
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      hasShiftLog ? 'bg-[#00A859]' : 'bg-amber-400'
                    }`}
                  />
                </div>
                <div
                  className={`text-[10px] font-mono mt-0.5 ${
                    isSelected ? 'text-sky-200' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {sw.windowText}
                </div>
                <div
                  className={`text-[10px] font-bold mt-1 ${
                    hasShiftLog
                      ? isSelected
                        ? 'text-emerald-300'
                        : 'text-[#00A859]'
                      : isSelected
                        ? 'text-amber-300'
                        : 'text-amber-600'
                  }`}
                >
                  {hasShiftLog ? 'Sudah Diisi' : 'Belum Diisi'}
                </div>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-semibold">
            {error}
          </div>
        )}

        {/* Checklist Content */}
        {loading ? (
          <div className="rounded-2xl bg-white/85 dark:bg-[#0B1528]/85 border border-slate-200/80 dark:border-slate-800 p-10 text-center text-xs text-slate-500">
            Memuat data ceklist kendaraan...
          </div>
        ) : !activeLog ? (
          <div className="rounded-2xl bg-white/90 dark:bg-[#0B1528]/90 border border-slate-200/80 dark:border-slate-800 p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-300 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="text-sm font-bold text-[#0B2C5F] dark:text-white">
              Belum Ada Data {activeTab === 'operational' ? 'Ceklist Harian Kendaraan' : 'Kebersihan Kendaraan'}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Belum ditemukan pencatatan untuk unit{' '}
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                {unitMeta?.plateNumber || selectedPlate}
              </strong>{' '}
              pada Shift{' '}
              <strong>
                {TRANSPORTATION_SHIFT_WINDOWS.find((w) => w.key === selectedShift)?.label}
              </strong>{' '}
              tanggal <strong className="font-mono">{formatIsoToDdMmYyyy(logDate)}</strong>.
            </p>
            {recentDates.length > 0 && recentDates[0] !== logDate && (
              <button
                type="button"
                onClick={() => setLogDate(recentDates[0])}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2C5F] hover:bg-[#0E5A8A] text-white text-xs font-bold shadow-sm"
              >
                <Calendar className="w-3.5 h-3.5" />
                Lihat Data Terbaru ({formatIsoToDdMmYyyy(recentDates[0])})
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* KPI Summary Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-white/90 dark:bg-[#0B1528]/90 border border-slate-200/80 dark:border-slate-800 p-3.5">
                <div className="text-[11px] text-slate-500 font-semibold">Item Terisi</div>
                <div className="text-lg font-extrabold font-mono text-[#0B2C5F] dark:text-white mt-0.5">
                  {summaryStats.filled} / {summaryStats.totalTemplate}
                </div>
              </div>
              <div className="rounded-2xl bg-white/90 dark:bg-[#0B1528]/90 border border-emerald-200/80 dark:border-emerald-800/40 p-3.5">
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                  Baik / Ada
                </div>
                <div className="text-lg font-extrabold font-mono text-[#00A859] mt-0.5">
                  {summaryStats.okCount}
                </div>
              </div>
              <div className="rounded-2xl bg-white/90 dark:bg-[#0B1528]/90 border border-rose-200/80 dark:border-rose-800/40 p-3.5">
                <div className="text-[11px] text-rose-700 dark:text-rose-300 font-semibold">
                  Temuan / Tidak Baik
                </div>
                <div className="text-lg font-extrabold font-mono text-rose-600 mt-0.5">
                  {summaryStats.issueCount}
                </div>
              </div>
              <div className="rounded-2xl bg-white/90 dark:bg-[#0B1528]/90 border border-slate-200/80 dark:border-slate-800 p-3.5">
                <div className="text-[11px] text-slate-500 font-semibold">Petugas Pemeriksa</div>
                <div className="text-xs font-bold text-slate-900 dark:text-white mt-1 truncate">
                  {activeLog.driverParaf || activeLog.picName || '-'}
                </div>
                <div className="text-[10px] text-slate-500 truncate">
                  GA:{' '}
                  {activeTab === 'operational'
                    ? (activeLog as FleetOperationalLogRecord).staffGaParaf || '-'
                    : (activeLog as VehicleHygieneLogRecord).staffGaName || '-'}
                </div>
              </div>
            </div>

            {/* Section-by-Section Inspection Table */}
            <div className="rounded-2xl overflow-hidden border border-[#0E5A8A]/25 dark:border-sky-400/20 bg-white/95 dark:bg-[#0B1528]/95 shadow-md">
              <div className="px-4 py-3 bg-gradient-to-r from-[#0B2C5F] via-[#0E5A8A] to-[#00A859] text-white flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-extrabold uppercase tracking-wide">
                  {activeTab === 'operational'
                    ? `Rincian Ceklist Operasional — ${unitMeta?.plateNumber || selectedPlate}`
                    : `Rincian Ceklist Kebersihan — ${unitMeta?.plateNumber || selectedPlate}`}
                </div>
                <div className="text-[11px] font-mono text-white/90">
                  {formatIsoToDdMmYyyy(activeLog.logDate)} · Shift{' '}
                  {TRANSPORTATION_SHIFT_WINDOWS.find((w) => w.key === activeLog.shift)?.label}
                </div>
              </div>

              <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {templateSections.map((sec) => (
                  <div key={sec.section}>
                    <div className="px-4 py-2 bg-[#E8F4FA] dark:bg-slate-900/90 text-[11px] font-extrabold text-[#0B2C5F] dark:text-sky-300 uppercase tracking-wide">
                      {sec.section}
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {sec.items.map((tplItem) => {
                        const saved = itemLookup.get(tplItem.key);
                        const status = saved?.status ?? (saved?.checked ? 'B' : undefined);
                        const statusText =
                          activeTab === 'operational'
                            ? formatChecklistStatusLabel(sec.section, status)
                            : status === 'B'
                              ? 'Bersih / Baik'
                              : status === 'R'
                                ? 'Kotor / Kurang'
                                : status === 'T/A'
                                  ? 'Tidak Ada'
                                  : '—';
                        const isPositive = status === 'B';
                        const isIssue = status === 'R' || status === 'T/A';
                        const findingPhotoSrc =
                          saved?.findingPhotoId && isSafeDataImageUrl(photoPreviews[saved.findingPhotoId])
                            ? photoPreviews[saved.findingPhotoId]
                            : null;

                        return (
                          <div
                            key={tplItem.key}
                            className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50/80 dark:hover:bg-slate-800/30"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-medium text-slate-800 dark:text-slate-100">
                                {tplItem.label}
                              </div>
                              {saved?.findingNote && (
                                <div className="text-[11px] text-rose-700 dark:text-rose-300 mt-0.5">
                                  Catatan Temuan: {saved.findingNote}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {findingPhotoSrc && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxImage({
                                      src: findingPhotoSrc,
                                      caption: `${tplItem.label}${saved?.findingNote ? ` — ${saved.findingNote}` : ''}`,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 dark:bg-sky-900/30 text-[#0E5A8A] dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-[10px] font-bold"
                                >
                                  <ImageIcon className="w-3 h-3" />
                                  Foto
                                </button>
                              )}
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${
                                  isPositive
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
                                    : isIssue
                                      ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60'
                                      : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                                }`}
                              >
                                {isPositive && <CheckCircle2 className="w-3 h-3" />}
                                {isIssue && <AlertTriangle className="w-3 h-3" />}
                                {statusText}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Notes, General Photos & Digital Signatures */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Catatan & Foto Dokumentasi */}
              <div className="rounded-2xl bg-white/90 dark:bg-[#0B1528]/90 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
                <div className="text-xs font-extrabold text-[#0B2C5F] dark:text-sky-300 uppercase">
                  Catatan &amp; Dokumentasi
                </div>
                <div className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/70 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
                  {activeLog.notes?.trim() ? activeLog.notes : 'Tidak ada catatan tambahan.'}
                </div>

                {/* Operational photo attachments */}
                {activeTab === 'operational' &&
                  (() => {
                    const opsPhotos = (activeLog as FleetOperationalLogRecord).photoAttachments ?? [];
                    if (opsPhotos.length === 0) return null;
                    return (
                      <div className="grid grid-cols-2 gap-2.5">
                        {opsPhotos.map((att) => {
                          const src = photoPreviews[att.attachmentId];
                          if (!isSafeDataImageUrl(src)) return null;
                          return (
                            <button
                              key={att.attachmentId}
                              type="button"
                              onClick={() => setLightboxImage({ src, caption: att.fileName })}
                              className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-left"
                            >
                              <img
                                src={src}
                                alt={att.fileName}
                                className="w-full h-28 object-cover"
                              />
                              <div className="px-2 py-1 text-[10px] text-slate-500 truncate">
                                {att.fileName}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}

                {/* Hygiene single photo attachment */}
                {activeTab === 'hygiene' &&
                  (activeLog as VehicleHygieneLogRecord).photoAttachmentId &&
                  isSafeDataImageUrl(
                    photoPreviews[(activeLog as VehicleHygieneLogRecord).photoAttachmentId!],
                  ) && (
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxImage({
                          src: photoPreviews[
                            (activeLog as VehicleHygieneLogRecord).photoAttachmentId!
                          ],
                          caption: (activeLog as VehicleHygieneLogRecord).photoName || 'Foto Kebersihan',
                        })
                      }
                      className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-left w-full max-w-xs"
                    >
                      <img
                        src={
                          photoPreviews[(activeLog as VehicleHygieneLogRecord).photoAttachmentId!]
                        }
                        alt={(activeLog as VehicleHygieneLogRecord).photoName || 'Foto Kebersihan'}
                        className="w-full h-32 object-cover"
                      />
                      <div className="px-2 py-1 text-[10px] text-slate-500 truncate">
                        {(activeLog as VehicleHygieneLogRecord).photoName || 'Foto Kebersihan'}
                      </div>
                    </button>
                  )}
              </div>

              {/* Pengesahan Digital */}
              <div className="rounded-2xl bg-white/90 dark:bg-[#0B1528]/90 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0B2C5F] dark:text-sky-300 uppercase">
                  <UserCheck className="w-4 h-4 text-[#00A859]" />
                  Pengesahan Petugas
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3 text-center space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-500">TTD Driver / Petugas</div>
                    {isSafeDataImageUrl(activeLog.signatureData) ? (
                      <img
                        src={activeLog.signatureData}
                        alt="TTD Driver"
                        className="h-20 mx-auto object-contain"
                      />
                    ) : (
                      <div className="h-20 flex items-center justify-center text-[11px] text-slate-400">
                        Belum ada TTD
                      </div>
                    )}
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                      {activeLog.driverParaf || activeLog.picName || '-'}
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3 text-center space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-500">TTD Staff GA</div>
                    {isSafeDataImageUrl(activeLog.staffGaSignatureData) ? (
                      <img
                        src={activeLog.staffGaSignatureData}
                        alt="TTD Staff GA"
                        className="h-20 mx-auto object-contain"
                      />
                    ) : (
                      <div className="h-20 flex items-center justify-center text-[11px] text-slate-400">
                        Belum ada TTD
                      </div>
                    )}
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                      {activeTab === 'operational'
                        ? (activeLog as FleetOperationalLogRecord).staffGaParaf || '-'
                        : (activeLog as VehicleHygieneLogRecord).staffGaName || '-'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Lightbox Preview */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="max-w-2xl w-full rounded-2xl bg-white dark:bg-slate-900 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <div className="text-xs font-bold text-[#0B2C5F] dark:text-white truncate">
                {lightboxImage.caption}
              </div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-950 flex items-center justify-center">
              <img
                src={lightboxImage.src}
                alt={lightboxImage.caption}
                className="max-h-[70vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
