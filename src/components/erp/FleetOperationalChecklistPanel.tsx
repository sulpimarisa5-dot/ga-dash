import {
  AlertTriangle,
  Calendar,
  Camera,
  CheckCircle2,
  Eye,
  Lock,
  Save,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ChecklistItemStatus,
  FleetOperationalLogRecord,
  VehicleHygieneCategory,
  VehicleHygieneCheckState,
  VehicleHygieneShift,
} from '../../types/erp';
import { erpApi } from '../../utils/erpApi';
import {
  formatIsoToDdMmYyyy,
  getCurrentTransportationShift,
  getLocalIsoDate,
  getOperationalPendingShiftReminders,
  getOperationalShiftStatus,
  validateChecklistSubmission,
} from '../../utils/erpLogic';
import type { CompressedCameraPhoto } from '../../utils/imageCompress';
import {
  buildDefaultOperationalCheckItems,
  FLEET_HYGIENE_UNITS,
  formatChecklistStatusLabel,
  getOperationalStatusLabels,
  getOperationalTemplateSections,
  getVehiclePatentBarcode,
} from '../../utils/vehicleHygieneTemplates';
import { CameraCaptureModal } from './CameraCaptureModal';
import { ChecklistBarcodeModal } from './ChecklistBarcodeModal';
import { QrCodeSvg } from './QrCodeSvg';
import { SignaturePad } from './SignaturePad';

interface FleetOperationalChecklistPanelProps {
  token: string;
  userName: string;
  mode?: 'operational' | 'ambulance';
  controlledCategory?: VehicleHygieneCategory;
  onCategoryChange?: (category: VehicleHygieneCategory) => void;
  selectedPlateNumber?: string;
  controlledDate?: string;
  onDateChange?: (isoDate: string) => void;
  controlledShift?: VehicleHygieneShift;
  onShiftChange?: (shift: VehicleHygieneShift) => void;
  readOnlyMode?: boolean;
  onSaved?: () => void | Promise<void>;
}

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const SHIFT_COLUMNS: Array<{
  key: VehicleHygieneShift;
  headerLabel: string;
  fullLabel: string;
  windowLabel: string;
}> = [
  { key: 'P', headerLabel: 'Pagi (P)', fullLabel: 'Pagi', windowLabel: '07:00 - 14:00' },
  { key: 'S', headerLabel: 'Siang (S)', fullLabel: 'Siang', windowLabel: '14:00 - 21:00' },
  { key: 'M', headerLabel: 'Malam (M)', fullLabel: 'Malam', windowLabel: '21:00 - 07:00' },
];

function getMonthLabel(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length < 2) return '';
  const m = Number(parts[1]) - 1;
  return `${MONTH_NAMES[m] ?? ''} ${parts[0]}`.trim();
}

function getUnitCardTitle(category: VehicleHygieneCategory): string {
  if (category === 'Motor') return 'Kartu Pemeriksaan Motor';
  if (category === 'Ambulance') return 'Kartu Pemeriksaan Ambulance';
  return 'Kartu Pemeriksaan Mobil';
}

function getUnitCategoryDisplay(category: VehicleHygieneCategory): string {
  if (category === 'Motor') return 'Motor Operasional';
  if (category === 'Ambulance') return 'Ambulance Medis';
  return 'Mobil Operasional';
}

export function FleetOperationalChecklistPanel({
  token,
  userName,
  mode = 'operational',
  controlledCategory,
  onCategoryChange,
  selectedPlateNumber,
  controlledDate,
  onDateChange,
  controlledShift,
  onShiftChange,
  readOnlyMode = false,
  onSaved,
}: FleetOperationalChecklistPanelProps) {
  const [internalCategory, setInternalCategory] = useState<VehicleHygieneCategory>(
    mode === 'ambulance' ? 'Ambulance' : 'Mobil',
  );
  const category = controlledCategory ?? internalCategory;

  const [internalDate, setInternalDate] = useState<string>(() => getLocalIsoDate());
  const logDate = controlledDate ?? internalDate;

  const setLogDateSafe = (nextDate: string) => {
    if (onDateChange) onDateChange(nextDate);
    else setInternalDate(nextDate);
  };

  const setCategorySafe = (nextCat: VehicleHygieneCategory) => {
    if (onCategoryChange) onCategoryChange(nextCat);
    else setInternalCategory(nextCat);
  };

  useEffect(() => {
    if (controlledCategory) return;
    setInternalCategory(mode === 'ambulance' ? 'Ambulance' : 'Mobil');
  }, [mode, controlledCategory]);

  const unitsForCategory = useMemo(() => FLEET_HYGIENE_UNITS[category] ?? [], [category]);
  const [selectedPlate, setSelectedPlate] = useState<string>(
    () => selectedPlateNumber || unitsForCategory[0]?.plateNumber || 'B 1362 CJC',
  );

  useEffect(() => {
    if (selectedPlateNumber && unitsForCategory.some((u) => u.plateNumber === selectedPlateNumber)) {
      setSelectedPlate(selectedPlateNumber);
      return;
    }
    if (!unitsForCategory.some((u) => u.plateNumber === selectedPlate)) {
      setSelectedPlate(unitsForCategory[0]?.plateNumber ?? '');
    }
  }, [unitsForCategory, selectedPlate, selectedPlateNumber]);

  const selectedUnit = useMemo(
    () => unitsForCategory.find((u) => u.plateNumber === selectedPlate) ?? unitsForCategory[0],
    [unitsForCategory, selectedPlate],
  );

  // Default active shift follows real-time operational shift (07:00-14:00 P, 14:00-21:00 S, 21:00-07:00 M)
  const [internalShift, setInternalShift] = useState<VehicleHygieneShift>(
    () => controlledShift ?? getCurrentTransportationShift(),
  );
  const selectedShift = controlledShift ?? internalShift;
  const setSelectedShift = (nextShift: VehicleHygieneShift) => {
    setInternalShift(nextShift);
    onShiftChange?.(nextShift);
  };
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const [logs, setLogs] = useState<FleetOperationalLogRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const [items, setItems] = useState<VehicleHygieneCheckState[]>(() => buildDefaultOperationalCheckItems(category));
  const [driverName, setDriverName] = useState('');
  const [staffGaName, setStaffGaName] = useState(userName);
  const [driverSignature, setDriverSignature] = useState('');
  const [staffGaSignature, setStaffGaSignature] = useState('');

  // Local dataUrl preview cache by attachmentId for instant visual display after camera capture
  const [photoPreviews, setPhotoPreviews] = useState<Record<string, string>>({});
  const [cameraTargetKey, setCameraTargetKey] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{ src: string; label: string } | null>(null);
  const [barcodeModalOpen, setBarcodeModalOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const patentBarcodeId = useMemo(
    () => selectedUnit?.barcodeId || getVehiclePatentBarcode(selectedPlate),
    [selectedUnit, selectedPlate],
  );

  const loadLogs = useCallback(async () => {
    if (!selectedPlate) return;
    setLoading(true);
    try {
      const res = await erpApi.getFleetOperationalLogs(token, {
        logDate,
        category,
        plateNumber: selectedPlate,
      });
      setLogs(res.logs);
    } catch {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [token, logDate, category, selectedPlate]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const logByShift = useMemo(() => {
    const map: Partial<Record<VehicleHygieneShift, FleetOperationalLogRecord>> = {};
    for (const log of logs) {
      if (log.plateNumber === selectedPlate && log.vehicleCategory === category) {
        map[log.shift] = log;
      }
    }
    return map;
  }, [logs, selectedPlate, category]);

  // Hydrate active shift editor whenever saved log / shift / plate / category changes
  useEffect(() => {
    const baseItems = buildDefaultOperationalCheckItems(category);
    const activeLog = logByShift[selectedShift];
    if (activeLog) {
      const savedByKey = new Map(activeLog.items.map((it) => [it.key, it]));
      setItems(
        baseItems.map((b) => {
          const match = savedByKey.get(b.key);
          const resolvedStatus: ChecklistItemStatus | undefined =
            match?.status ?? (match?.checked ? 'B' : undefined);
          return {
            ...b,
            checked: resolvedStatus === 'B',
            status: resolvedStatus,
            findingNote: match?.findingNote ?? '',
            findingPhotoId: match?.findingPhotoId ?? '',
            findingPhotoName: match?.findingPhotoName ?? '',
          };
        }),
      );
      setDriverName(activeLog.driverParaf || activeLog.picName || '');
      setStaffGaName(activeLog.staffGaParaf || userName);
      setDriverSignature(activeLog.signatureData || '');
      setStaffGaSignature(activeLog.staffGaSignatureData || '');
    } else {
      setItems(baseItems);
      setDriverName('');
      setStaffGaName(userName);
      setDriverSignature('');
      setStaffGaSignature('');
    }
    setFeedback(null);
  }, [logByShift, selectedShift, category, selectedPlate, userName]);

  const sections = useMemo(() => getOperationalTemplateSections(category), [category]);
  const activeShiftStatus = useMemo(
    () => getOperationalShiftStatus(selectedShift, logDate, nowTick),
    [selectedShift, logDate, nowTick],
  );
  const isLocked = activeShiftStatus.locked || readOnlyMode;

  const submittedShifts = useMemo(
    () => (['P', 'S', 'M'] as const).filter((s) => Boolean(logByShift[s])),
    [logByShift],
  );

  const shiftReminders = useMemo(
    () => getOperationalPendingShiftReminders(submittedShifts, logDate, nowTick),
    [submittedShifts, logDate, nowTick],
  );

  const pendingShiftCount = useMemo(
    () => shiftReminders.filter((r) => !r.submitted).length,
    [shiftReminders],
  );

  const validation = useMemo(
    () => validateChecklistSubmission(items, driverSignature, staffGaSignature),
    [items, driverSignature, staffGaSignature],
  );

  const itemByKey = useMemo(() => {
    const map = new Map<string, VehicleHygieneCheckState>();
    for (const it of items) map.set(it.key, it);
    return map;
  }, [items]);

  const setItemStatus = (key: string, nextStatus: ChecklistItemStatus) => {
    if (isLocked) return;
    setItems((prev) =>
      prev.map((it) => {
        if (it.key !== key) return it;
        const isPositive = nextStatus === 'B';
        return {
          ...it,
          status: nextStatus,
          checked: isPositive,
          ...(isPositive
            ? { findingNote: '', findingPhotoId: '', findingPhotoName: '' }
            : {}),
        };
      }),
    );
    setFeedback(null);
  };

  const setItemFindingNote = (key: string, note: string) => {
    if (isLocked) return;
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, findingNote: note } : it)));
    setFeedback(null);
  };

  const clearItemFindingPhoto = (key: string) => {
    if (isLocked) return;
    setItems((prev) =>
      prev.map((it) =>
        it.key === key ? { ...it, findingPhotoId: '', findingPhotoName: '' } : it,
      ),
    );
    setFeedback(null);
  };

  // Hydrate persisted finding photo thumbnails via authenticated getAttachment API
  useEffect(() => {
    const missingIds = items
      .map((it) => it.findingPhotoId)
      .filter((id): id is string => Boolean(id && !photoPreviews[id]));
    if (missingIds.length === 0) return;

    let cancelled = false;
    const loadMissing = async () => {
      for (const attId of missingIds) {
        try {
          const att = await erpApi.getAttachment(token, attId);
          if (!cancelled && att.dataBase64) {
            const src = att.dataBase64.startsWith('data:')
              ? att.dataBase64
              : `data:${att.mimeType || 'image/jpeg'};base64,${att.dataBase64}`;
            setPhotoPreviews((prev) => ({ ...prev, [attId]: src }));
          }
        } catch {
          // ignore unavailable attachment
        }
      }
    };
    void loadMissing();
    return () => {
      cancelled = true;
    };
  }, [items, photoPreviews, token]);

  const handleCameraPhotoCaptured = async (photo: CompressedCameraPhoto) => {
    if (!cameraTargetKey) return;
    const targetKey = cameraTargetKey;
    const uploaded = await erpApi.uploadAttachment(token, {
      entityType: 'fleet_operational',
      entityId: `${selectedPlate}-${logDate}-${selectedShift}-${targetKey}`,
      fileName: photo.fileName,
      mimeType: photo.mimeType,
      dataBase64: photo.base64,
    });
    setPhotoPreviews((prev) => ({ ...prev, [uploaded.id]: photo.dataUrl }));
    setItems((prev) =>
      prev.map((it) =>
        it.key === targetKey
          ? {
              ...it,
              findingPhotoId: uploaded.id,
              findingPhotoName: uploaded.fileName,
            }
          : it,
      ),
    );
    setFeedback(null);
  };

  const resolvePhotoUrl = (attachmentId: string): string => {
    return photoPreviews[attachmentId] ?? '';
  };

  const handleSave = async () => {
    if (isLocked) {
      setFeedback({ type: 'err', text: `Tanggal ${formatIsoToDdMmYyyy(logDate)} sudah terkunci.` });
      return;
    }

    if (!validation.valid) {
      setFeedback({
        type: 'err',
        text:
          validation.errorMessage ??
          'Status tetap "Belum Melakukan Ceklist": lengkapi seluruh item pemeriksaan, keterangan & foto temuan, serta tanda tangan digital.',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const findingPhotos = items
        .filter((it) => (it.status === 'R' || it.status === 'T/A') && it.findingPhotoId)
        .slice(0, 2)
        .map((it) => ({
          attachmentId: it.findingPhotoId!,
          fileName: it.findingPhotoName || `Temuan ${it.label}`,
        }));

      const findingSummary = items
        .filter((it) => (it.status === 'R' || it.status === 'T/A') && it.findingNote?.trim())
        .map((it) => `${it.label}: ${it.findingNote?.trim()}`)
        .join(' | ')
        .slice(0, 500);

      await erpApi.saveFleetOperationalLog(token, {
        logDate,
        vehicleCategory: category,
        plateNumber: selectedPlate,
        vehicleBrand: selectedUnit?.brandModel ?? '',
        manufactureYear: selectedUnit?.year ?? '',
        monthLabel: getMonthLabel(logDate),
        shift: selectedShift,
        items,
        driverParaf: driverName.trim() || userName,
        staffGaParaf: staffGaName.trim() || userName,
        staffGaSignatureData: staffGaSignature,
        igdParaf: '',
        picName: driverName.trim() || userName,
        signatureData: driverSignature,
        notes: findingSummary,
        photoAttachments: findingPhotos,
      });

      setFeedback({
        type: 'ok',
        text: `Checklist ${selectedPlate} Shift ${selectedShift} (${formatIsoToDdMmYyyy(logDate)}) berhasil disimpan dan tervalidasi.`,
      });
      await loadLogs();
      await onSaved?.();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan checklist operasional.',
      });
    } finally {
      setSaving(false);
    }
  };

  const activeShiftSaved = Boolean(logByShift[selectedShift]);
  const activeCameraItem = cameraTargetKey ? itemByKey.get(cameraTargetKey) : null;
  const displayOfficer = driverName.trim() || logByShift[selectedShift]?.driverParaf || '-';

  return (
    <div className="space-y-5">
      {/* ==================== BANNER HEADER + METADATA "KARTU PEMERIKSAAN MOBIL" ==================== */}
      <div className="rounded-3xl overflow-hidden bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl border border-white/70 dark:border-slate-700/70 shadow-[0_12px_36px_-12px_rgba(13,59,122,0.18)]">
        {/* Mayapada Blue Navy -> Ocean Blue -> Bright Green Gradient Banner + Square QR Barcode at Right Corner */}
        <div className="bg-gradient-to-r from-[#0D3B7A] via-[#1D63B8] to-[#00A859] px-5 sm:px-6 py-4 text-white">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-white/95 shadow-md flex items-center justify-center p-1.5 shrink-0">
                <img
                  src="/assets/aistudio/logo_mayapada_684a4f40.png"
                  alt="Mayapada Hospital"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <h3 className="text-lg sm:text-xl font-extrabold tracking-tight leading-tight">
                  {getUnitCardTitle(category)}
                </h3>
                <p className="text-xs sm:text-[13px] text-white/90 font-medium mt-0.5">
                  Rekap Kesiapan &amp; Fungsi Armada Harian
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setBarcodeModalOpen(true)}
              data-testid="patent-barcode-badge"
              title={`Barcode Paten ${patentBarcodeId} — Klik untuk melihat & mencetak Stiker Barcode`}
              aria-label={`Barcode ${patentBarcodeId}`}
              className="w-16 h-16 aspect-square p-1.5 rounded-xl bg-white/95 hover:bg-white shadow-md hover:shadow-lg border border-white/85 flex items-center justify-center shrink-0 transition-transform hover:scale-[1.03] cursor-pointer"
            >
              <QrCodeSvg
                value={`${typeof window !== 'undefined' ? window.location.origin : ''}/?qrChecklist=${category === 'Ambulance' ? 'operasional-ambulance' : 'operasional-kendaraan'}&plate=${encodeURIComponent(selectedPlate)}&cat=${encodeURIComponent(category)}`}
                size={52}
              />
            </button>
          </div>
        </div>

        {/* 2-Column Frosted Glass Metadata Grid */}
        <div className="p-4 sm:p-5 bg-gradient-to-b from-slate-50/75 to-white/70 dark:from-slate-900/70 dark:to-slate-950/60">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Left Column */}
            <div className="rounded-2xl bg-white/75 dark:bg-slate-800/60 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 p-4 space-y-3 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Nomor Polisi</span>
                <span
                  data-testid="kartu-nomor-polisi"
                  className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-wide tabular-nums"
                >
                  {selectedPlate || '-'}
                </span>
              </div>

              <div className="h-px bg-slate-200/70 dark:bg-slate-700/60" />

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Kategori Unit</span>
                <span className="text-xs sm:text-sm font-bold text-[#0D3B7A] dark:text-sky-300">
                  {getUnitCategoryDisplay(category)}
                </span>
              </div>

              <div className="h-px bg-slate-200/70 dark:bg-slate-700/60" />

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Petugas Shift {selectedShift}
                </span>
                <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[200px]">
                  {displayOfficer}
                </span>
              </div>
            </div>

            {/* Right Column */}
            <div className="rounded-2xl bg-white/75 dark:bg-slate-800/60 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 p-4 space-y-3 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  Jenis / Merek
                  <Lock className="w-3 h-3 text-slate-400" aria-hidden="true" />
                </span>
                <input
                  type="text"
                  readOnly
                  aria-label="Jenis / Merek (Terkunci otomatis)"
                  value={selectedUnit?.brandModel ?? '-'}
                  className="text-right text-xs sm:text-sm font-bold text-slate-900 dark:text-white bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700 rounded-lg px-2.5 py-1 w-44 sm:w-52 cursor-not-allowed select-none"
                />
              </div>

              <div className="h-px bg-slate-200/70 dark:bg-slate-700/60" />

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  Tahun Pembuatan
                  <Lock className="w-3 h-3 text-slate-400" aria-hidden="true" />
                </span>
                <input
                  type="text"
                  readOnly
                  aria-label="Tahun Pembuatan (Terkunci otomatis)"
                  value={selectedUnit?.year ?? '-'}
                  className="text-right text-xs sm:text-sm font-bold text-slate-900 dark:text-white bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700 rounded-lg px-2.5 py-1 w-28 cursor-not-allowed select-none tabular-nums"
                />
              </div>

              <div className="h-px bg-slate-200/70 dark:bg-slate-700/60" />

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-[#1D63B8]" />
                  Tanggal
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {formatIsoToDdMmYyyy(logDate)}
                  </span>
                  <input
                    type="date"
                    aria-label="Pilih Tanggal Pemeriksaan"
                    value={logDate}
                    onChange={(e) => {
                      if (e.target.value) setLogDateSafe(e.target.value);
                    }}
                    className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300/80 dark:border-slate-600 text-[11px] font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1D63B8]/40"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Active Shift Selector Bar + Completion Status (NO "Set Semua Baik (B)" button) */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {!controlledCategory && mode === 'operational' && (
                <select
                  aria-label="Kategori Armada"
                  value={category}
                  onChange={(e) => setCategorySafe(e.target.value as VehicleHygieneCategory)}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0D3B7A] dark:text-sky-300"
                >
                  <option value="Mobil">Mobil</option>
                  <option value="Motor">Motor</option>
                  <option value="Ambulance">Ambulance</option>
                </select>
              )}

              <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80 backdrop-blur-md border border-white/60 dark:border-slate-700">
                {SHIFT_COLUMNS.map((sc) => {
                  const isSelected = selectedShift === sc.key;
                  const isSaved = Boolean(logByShift[sc.key]);
                  return (
                    <button
                      key={sc.key}
                      type="button"
                      onClick={() => setSelectedShift(sc.key)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap ${
                        isSelected
                          ? 'bg-gradient-to-r from-[#00A859] to-[#059669] text-white shadow-sm'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
                      }`}
                    >
                      <span>{sc.headerLabel}</span>
                      {isSaved && (
                        <CheckCircle2
                          className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'}`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1.5 rounded-xl bg-white/85 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                Terisi: {validation.filledItems} / {validation.totalItems} Item
              </span>
              {activeShiftSaved ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Shift {selectedShift} Sudah Diceklis
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Belum Melakukan Ceklist
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ==================== 5-COLUMN 3-SHIFT INTERACTIVE CHECKLIST TABLE ==================== */}
      <div className="rounded-3xl overflow-hidden bg-white/82 dark:bg-slate-900/82 backdrop-blur-xl border border-white/70 dark:border-slate-700/70 shadow-[0_12px_36px_-14px_rgba(13,59,122,0.16)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="bg-gradient-to-r from-[#0D3B7A] via-[#154F9C] to-[#1D63B8] text-white">
                <th className="px-4 py-3.5 text-xs font-extrabold uppercase tracking-wider w-[28%]">
                  ITEM CHECK
                </th>
                {SHIFT_COLUMNS.map((sc) => {
                  const isActiveCol = selectedShift === sc.key;
                  const isSaved = Boolean(logByShift[sc.key]);
                  return (
                    <th
                      key={sc.key}
                      onClick={() => setSelectedShift(sc.key)}
                      className={`px-3 py-3 text-center cursor-pointer transition-colors w-[15%] ${
                        isActiveCol
                          ? 'bg-emerald-500/90 text-white'
                          : 'hover:bg-white/10'
                      }`}
                    >
                      <div className="text-xs font-extrabold tracking-wide whitespace-nowrap">
                        {sc.headerLabel}
                      </div>
                      <div className="text-[10px] text-white/85 font-medium mt-0.5 whitespace-nowrap">
                        {sc.windowLabel} {isSaved ? '· ✓' : ''}
                      </div>
                    </th>
                  );
                })}
                <th className="px-4 py-3.5 text-xs font-extrabold uppercase tracking-wider w-[27%]">
                  Keterangan &amp; Bukti Foto (Temuan)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
              {loading && logs.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-xs text-slate-500">
                    Memuat data pemeriksaan armada...
                  </td>
                </tr>
              )}

              {sections.map((sectionGroup, secIdx) => {
                const labels = getOperationalStatusLabels(sectionGroup.section);
                return (
                  <SectionTableRows
                    key={sectionGroup.section}
                    groupIndex={secIdx + 1}
                    sectionTitle={sectionGroup.section}
                    templateItems={sectionGroup.items}
                    itemByKey={itemByKey}
                    selectedShift={selectedShift}
                    logByShift={logByShift}
                    positiveLabel={labels.positiveLabel}
                    positiveCode={labels.positiveCode}
                    negativeLabel={labels.negativeLabel}
                    negativeCode={labels.negativeCode}
                    isLocked={isLocked}
                    onSelectStatus={setItemStatus}
                    onChangeFindingNote={setItemFindingNote}
                    onOpenCamera={(key) => setCameraTargetKey(key)}
                    onClearPhoto={clearItemFindingPhoto}
                    resolvePhotoUrl={resolvePhotoUrl}
                    onPreviewPhoto={(src, label) => setLightboxPhoto({ src, label })}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ==================== DOKUMENTASI & VALIDASI PEMERIKSAAN — SHIFT X ==================== */}
      <div className="rounded-3xl bg-white/82 dark:bg-slate-900/82 backdrop-blur-xl border border-white/70 dark:border-slate-700/70 shadow-[0_10px_30px_-12px_rgba(13,59,122,0.16)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm sm:text-base font-extrabold text-[#0D3B7A] dark:text-white">
              Dokumentasi &amp; Validasi Pemeriksaan — Shift {selectedShift}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Seluruh item wajib terisi 100%, setiap temuan wajib disertai keterangan + foto kamera langsung, serta kedua tanda tangan digital.
            </p>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-[#1D63B8]/10 text-[#0D3B7A] dark:text-sky-300 border border-[#1D63B8]/20">
            {selectedPlate} · {formatIsoToDdMmYyyy(logDate)}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Card 1: TTD DIGITAL DRIVER */}
          <div className="rounded-2xl bg-slate-50/80 dark:bg-slate-800/50 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#0D3B7A] dark:text-sky-300">
                TTD DIGITAL DRIVER
              </span>
              {driverSignature ? (
                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">Terisi</span>
              ) : (
                <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">Wajib</span>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Nama Driver / Petugas
              </label>
              <input
                type="text"
                disabled={isLocked}
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="Nama lengkap driver"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1D63B8]/35 disabled:opacity-60"
              />
            </div>
            <SignaturePad
              label="Tanda Tangan Digital"
              value={driverSignature}
              onChange={setDriverSignature}
              disabled={isLocked}
            />
          </div>

          {/* Card 2: TTD DIGITAL STAFF GA */}
          <div className="rounded-2xl bg-slate-50/80 dark:bg-slate-800/50 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/70 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#00A859] dark:text-emerald-400">
                TTD DIGITAL STAFF GA
              </span>
              {staffGaSignature ? (
                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">Terisi</span>
              ) : (
                <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">Wajib</span>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Nama Staff GA Pemeriksa
              </label>
              <input
                type="text"
                disabled={isLocked}
                value={staffGaName}
                onChange={(e) => setStaffGaName(e.target.value)}
                placeholder="Nama staff GA"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00A859]/35 disabled:opacity-60"
              />
            </div>
            <SignaturePad
              label="Tanda Tangan Digital"
              value={staffGaSignature}
              onChange={setStaffGaSignature}
              disabled={isLocked}
            />
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`rounded-2xl px-4 py-3 text-xs font-semibold flex items-start gap-2.5 border ${
              feedback.type === 'ok'
                ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Save Bar */}
        {readOnlyMode ? (
          <div className="flex items-center justify-between gap-2 pt-1 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-2xl px-4 py-2.5">
            <span>Mode Melihat aktif — tampilan hanya baca (read-only).</span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {validation.valid ? (
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  Semua persyaratan terpenuhi — siap disimpan untuk Shift {selectedShift}.
                </span>
              ) : (
                <span>
                  Lengkapi <strong>{validation.unfilledKeys.length}</strong> item belum diisi,{' '}
                  <strong>{validation.missingFindingNoteKeys.length}</strong> keterangan temuan,{' '}
                  <strong>{validation.missingFindingPhotoKeys.length}</strong> foto temuan, dan kedua TTD digital.
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={saving || isLocked}
              onClick={handleSave}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#0D3B7A] via-[#1D63B8] to-[#00A859] hover:brightness-105 text-white text-xs sm:text-sm font-bold shadow-lg shadow-[#0D3B7A]/20 transition-all disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : `Simpan Checklist Shift ${selectedShift}`}
            </button>
          </div>
        )}
      </div>

      {/* ==================== BOTTOM SOFT-RED SHIFT REMINDER BANNER ==================== */}
      {pendingShiftCount > 0 ? (
        <div className="rounded-3xl bg-rose-50/85 dark:bg-rose-950/35 backdrop-blur-xl border border-rose-200/90 dark:border-rose-800/70 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-100 dark:bg-rose-900/60 border border-rose-200 dark:border-rose-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-300" />
            </div>
            <div>
              <div className="text-sm font-extrabold text-rose-800 dark:text-rose-200">
                Pengingat Ceklist Shift Belum Terisi ({selectedPlate} · {formatIsoToDdMmYyyy(logDate)})
              </div>
              <div className="text-xs text-rose-700/90 dark:text-rose-300/90 font-medium mt-0.5">
                Pagi (07:00 - 14:00) · Siang (14:00 - 21:00) · Malam (21:00 - 07:00)
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                {shiftReminders.map((rem) => (
                  <button
                    key={rem.shift}
                    type="button"
                    onClick={() => setSelectedShift(rem.shift)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                      rem.submitted
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                        : 'bg-white/85 border-rose-300 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/60 dark:border-rose-700 dark:text-rose-200'
                    }`}
                  >
                    {rem.label} ({rem.shift}): {rem.submitted ? 'Terisi' : 'Pending'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <span className="self-start sm:self-center shrink-0 px-3.5 py-1.5 rounded-full bg-rose-600 text-white text-xs font-extrabold tracking-wide shadow-sm tabular-nums">
            {pendingShiftCount} SHIFT PENDING
          </span>
        </div>
      ) : (
        <div className="rounded-3xl bg-emerald-50/85 dark:bg-emerald-950/35 backdrop-blur-xl border border-emerald-200/90 dark:border-emerald-800/70 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-900/60 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-300" />
            </div>
            <div>
              <div className="text-sm font-extrabold text-emerald-800 dark:text-emerald-200">
                Seluruh Shift Terisi ({selectedPlate} · {formatIsoToDdMmYyyy(logDate)})
              </div>
              <div className="text-xs text-emerald-700/90 dark:text-emerald-300/90">
                Pagi (07:00 - 14:00) · Siang (14:00 - 21:00) · Malam (21:00 - 07:00)
              </div>
            </div>
          </div>
          <span className="self-start sm:self-center shrink-0 px-3.5 py-1.5 rounded-full bg-[#00A859] text-white text-xs font-extrabold tracking-wide">
            3/3 SHIFT LENGKAP
          </span>
        </div>
      )}

      {/* ==================== CAMERA-ONLY MODAL (AUTO-COMPRESS, NO GALLERY) ==================== */}
      <CameraCaptureModal
        open={Boolean(cameraTargetKey)}
        title={activeCameraItem ? `Foto Temuan — ${activeCameraItem.label}` : 'Ambil Foto Bukti Temuan'}
        subtitle={`${selectedPlate} · Shift ${selectedShift} · Kamera Langsung + Auto-Compress`}
        filePrefix={`temuan_${selectedPlate}_${selectedShift}`}
        onClose={() => setCameraTargetKey(null)}
        onCapture={handleCameraPhotoCaptured}
      />

      {/* ==================== PHOTO LIGHTBOX PREVIEW ==================== */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="max-w-2xl w-full rounded-3xl overflow-hidden bg-white dark:bg-slate-900 border border-white/30 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#0D3B7A] text-white flex items-center justify-between gap-2">
              <span className="text-xs font-bold truncate">{lightboxPhoto.label}</span>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center"
                aria-label="Tutup pratinjau"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-950 flex items-center justify-center">
              <img
                src={lightboxPhoto.src}
                alt={lightboxPhoto.label}
                className="max-h-[75vh] w-auto object-contain rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
      {/* ==================== STIKER BARCODE PATEN KENDARAAN ==================== */}
      <ChecklistBarcodeModal
        open={barcodeModalOpen}
        title={`${selectedPlate} — ${selectedUnit?.brandModel ?? getUnitCategoryDisplay(category)}`}
        qrPath={`/?qrChecklist=${category === 'Ambulance' ? 'operasional-ambulance' : 'operasional-kendaraan'}&plate=${encodeURIComponent(selectedPlate)}&cat=${encodeURIComponent(category)}`}
        codeBadge={selectedPlate}
        categoryBadge={`OPS ${category.toUpperCase()} · ${selectedUnit?.year || '2025'}`}
        locationLabel={selectedUnit?.brandModel ?? getUnitCategoryDisplay(category)}
        subLocationLabel="DRIVER & TRANSPORT MAYAPADA HOSPITAL KUNINGAN"
        metaLine={`Bulan: ${getMonthLabel(logDate) || 'Desember 2026'} · Shift P / S / M`}
        barcodeValue={patentBarcodeId}
        directButtonLabel={`Buka Kartu ${selectedPlate}`}
        onClose={() => setBarcodeModalOpen(false)}
        onOpenDirect={() => setBarcodeModalOpen(false)}
      />
    </div>
  );
}

interface SectionTableRowsProps {
  groupIndex: number;
  sectionTitle: string;
  templateItems: Array<{ key: string; label: string }>;
  itemByKey: Map<string, VehicleHygieneCheckState>;
  selectedShift: VehicleHygieneShift;
  logByShift: Partial<Record<VehicleHygieneShift, FleetOperationalLogRecord>>;
  positiveLabel: string;
  positiveCode: 'B';
  negativeLabel: string;
  negativeCode: 'R' | 'T/A';
  isLocked: boolean;
  onSelectStatus: (key: string, status: ChecklistItemStatus) => void;
  onChangeFindingNote: (key: string, note: string) => void;
  onOpenCamera: (key: string) => void;
  onClearPhoto: (key: string) => void;
  resolvePhotoUrl: (attachmentId: string) => string;
  onPreviewPhoto: (src: string, label: string) => void;
}

function SectionTableRows({
  groupIndex,
  sectionTitle,
  templateItems,
  itemByKey,
  selectedShift,
  logByShift,
  positiveLabel,
  positiveCode,
  negativeLabel,
  negativeCode,
  isLocked,
  onSelectStatus,
  onChangeFindingNote,
  onOpenCamera,
  onClearPhoto,
  resolvePhotoUrl,
  onPreviewPhoto,
}: SectionTableRowsProps) {
  return (
    <>
      <tr className="bg-[#0D3B7A]/[0.07] dark:bg-sky-950/40">
        <td
          colSpan={5}
          className="px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#0D3B7A] dark:text-sky-300"
        >
          Kelompok {groupIndex} — {sectionTitle}
        </td>
      </tr>

      {templateItems.map((tpl) => {
        const activeState = itemByKey.get(tpl.key);
        const activeStatus = activeState?.status;
        const isNegativeActive = activeStatus === 'R' || activeStatus === 'T/A';
        const missingNote = isNegativeActive && !(activeState?.findingNote ?? '').trim();
        const missingPhoto = isNegativeActive && !(activeState?.findingPhotoId ?? '').trim();

        return (
          <tr
            key={tpl.key}
            className={`transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
              !activeStatus ? 'bg-amber-50/20 dark:bg-amber-950/10' : ''
            }`}
          >
            {/* Column 1: ITEM CHECK */}
            <td className="px-4 py-2.5 align-middle">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                {tpl.label}
              </div>
              {!activeStatus && (
                <div className="text-[10px] font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
                  Wajib dipilih
                </div>
              )}
            </td>

            {/* Columns 2, 3, 4: Pagi (P), Siang (S), Malam (M) */}
            {SHIFT_COLUMNS.map((sc) => {
              const isActiveCol = sc.key === selectedShift;
              if (isActiveCol) {
                return (
                  <td
                    key={sc.key}
                    className="px-2 py-2 align-middle bg-emerald-50/80 dark:bg-emerald-950/35 border-x border-emerald-200/70 dark:border-emerald-800/50"
                  >
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => onSelectStatus(tpl.key, positiveCode)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap ${
                          activeStatus === positiveCode
                            ? 'bg-[#1D63B8] text-white shadow-sm ring-2 ring-[#1D63B8]/30'
                            : 'bg-white/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-[#1D63B8]/50 hover:text-[#1D63B8]'
                        } disabled:opacity-50`}
                      >
                        {positiveLabel}
                      </button>
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => onSelectStatus(tpl.key, negativeCode)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap ${
                          activeStatus === negativeCode
                            ? 'bg-rose-600 text-white shadow-sm ring-2 ring-rose-500/30'
                            : 'bg-white/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-rose-400 hover:text-rose-600'
                        } disabled:opacity-50`}
                      >
                        {negativeLabel}
                      </button>
                    </div>
                  </td>
                );
              }

              // Inactive shift column: display saved shift record summary
              const savedShiftLog = logByShift[sc.key];
              const savedItem = savedShiftLog?.items.find((it) => it.key === tpl.key);
              const savedStatus = savedItem?.status ?? (savedItem?.checked ? 'B' : undefined);
              const statusText = formatChecklistStatusLabel(sectionTitle, savedStatus);

              return (
                <td key={sc.key} className="px-2 py-2 text-center align-middle">
                  {savedStatus ? (
                    <span
                      className={`inline-flex items-center justify-center px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${
                        savedStatus === 'B'
                          ? 'bg-[#1D63B8]/12 text-[#0D3B7A] dark:bg-sky-900/40 dark:text-sky-300'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      }`}
                    >
                      {statusText}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-300 dark:text-slate-600 font-medium">—</span>
                  )}
                </td>
              );
            })}

            {/* Column 5: Keterangan & Bukti Foto (Temuan) — Compact combined frosted-glass container ONLY when negative */}
            <td className="px-3 py-2 align-middle">
              {isNegativeActive ? (
                <div className="rounded-xl bg-rose-50/75 dark:bg-rose-950/35 backdrop-blur-md border border-rose-200/90 dark:border-rose-800/70 p-2 space-y-1.5 shadow-sm">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      disabled={isLocked}
                      value={activeState?.findingNote ?? ''}
                      onChange={(e) => onChangeFindingNote(tpl.key, e.target.value)}
                      placeholder="Keterangan temuan wajib diisi..."
                      className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white/95 dark:bg-slate-900 text-[11px] font-medium text-slate-800 dark:text-slate-100 border focus:outline-none focus:ring-2 ${
                        missingNote
                          ? 'border-rose-400 focus:ring-rose-400/40'
                          : 'border-slate-200 dark:border-slate-700 focus:ring-[#1D63B8]/35'
                      }`}
                    />
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => onOpenCamera(tpl.key)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors shrink-0 ${
                        activeState?.findingPhotoId
                          ? 'bg-[#1D63B8] hover:bg-[#0D3B7A] text-white'
                          : 'bg-rose-600 hover:bg-rose-700 text-white'
                      } disabled:opacity-50`}
                      title="Ambil bukti foto langsung dari kamera (auto-compress)"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      {activeState?.findingPhotoId ? 'Ganti' : '+ Foto'}
                    </button>
                  </div>

                  {activeState?.findingPhotoId ? (
                    <div className="flex items-center justify-between gap-2 bg-white/85 dark:bg-slate-900/75 rounded-lg px-2 py-1 border border-slate-200/80 dark:border-slate-700">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={resolvePhotoUrl(activeState.findingPhotoId)}
                          alt={activeState.findingPhotoName || 'Bukti foto temuan'}
                          className="w-8 h-8 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                        <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 truncate">
                          {activeState.findingPhotoName || 'Foto kamera terlampir'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewPhoto(
                              resolvePhotoUrl(activeState.findingPhotoId!),
                              `${tpl.label} — ${activeState.findingNote || 'Bukti Temuan'}`,
                            )
                          }
                          className="p-1 rounded-md text-[#1D63B8] hover:bg-sky-50 dark:hover:bg-slate-800"
                          aria-label="Lihat foto bukti"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {!isLocked && (
                          <button
                            type="button"
                            onClick={() => onClearPhoto(tpl.key)}
                            className="p-1 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60"
                            aria-label="Hapus foto bukti"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                      {missingNote && missingPhoto
                        ? 'Wajib isi keterangan & ambil foto kamera'
                        : missingPhoto
                          ? 'Wajib ambil bukti foto langsung dari kamera'
                          : 'Wajib isi keterangan temuan'}
                    </div>
                  )}
                </div>
              ) : (
                <span className="text-[11px] text-slate-400 dark:text-slate-600">—</span>
              )}
            </td>
          </tr>
        );
      })}
    </>
  );
}
