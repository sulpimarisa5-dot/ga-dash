import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  CalendarClock,
  Camera,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ChevronRight,
  DoorOpen,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  PenTool,
  Plus,
  Receipt,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import type {
  ChecklistDetailItem,
  DashboardAccessRules,
  DashboardSubMenuId,
  ErpDashboardSummary,
  ErpMenuId,
  ErpRoleCode,
  FacilityTourPhotoAttachment,
  FacilityTourRecord,
  MeetingRoomBookingItem,
  MonthlyRiskRecord,
  MonthlyWorkProgramRecord,
  OperationalChecklistMonitorRecord,
  RolePermissionEntry,
  SelectedChecklistVehicle,
  VehicleHygieneCategory,
} from '../../../types/erp';
import {
  FACILITY_TOUR_LOCATIONS,
  FACILITY_TOUR_RESPONSIBLE_UNITS,
  GA_DIVISION_CATALOG,
} from '../../../types/erp';
import { erpApi } from '../../../utils/erpApi';
import {
  canAccessDashboardSubMenu,
  canMutateDashboardSubMenu,
  canUseChecklistInputMode,
  createEmptyDashboardSummary,
  diffDaysFromDate,
  formatIdr,
  formatIdShortDate,
  formatIndonesianMonthYear,
  formatShortIdr,
  getAllowedDashboardMenus,
  getCurrentTransportationShift,
  getDefaultDashboardAccessRules,
  getLocalIsoDate,
  hasModulePermission,
  isMeetingBookingActiveNow,
  isMeetingRoomUsedForDate,
  normalizeFacilityTourDivisionScope,
  resolveChecklistInteractionMode,
  resolveEffectiveUserDivision,
} from '../../../utils/erpLogic';
import {
  compressImageFileToJpeg,
  type CompressedCameraPhoto,
} from '../../../utils/imageCompress';
import { BudgetVsActualChart } from '../ErpCharts';
import { DashboardWeatherWidget } from '../DashboardWeatherWidget';
import { TransportationChecklistMonitorCard } from '../TransportationChecklistMonitorCard';

const CameraCaptureModal = lazy(() =>
  import('../CameraCaptureModal').then((m) => ({ default: m.CameraCaptureModal })),
);
const FacilityTourHistoryPanel = lazy(() =>
  import('../FacilityTourHistoryPanel').then((m) => ({ default: m.FacilityTourHistoryPanel })),
);
const FleetOperationalChecklistPanel = lazy(() =>
  import('../FleetOperationalChecklistPanel').then((m) => ({
    default: m.FleetOperationalChecklistPanel,
  })),
);
const MonthlyHygieneFormPanel = lazy(() =>
  import('../MonthlyHygieneFormPanel').then((m) => ({ default: m.MonthlyHygieneFormPanel })),
);
const VehicleHygieneChecklistPanel = lazy(() =>
  import('../VehicleHygieneChecklistPanel').then((m) => ({
    default: m.VehicleHygieneChecklistPanel,
  })),
);

interface DashboardModuleProps {
  subMenu: DashboardSubMenuId;
  data: ErpDashboardSummary | null;
  loading: boolean;
  token: string;
  userId?: string;
  roleCode: ErpRoleCode;
  permissions?: RolePermissionEntry[];
  divisionScope?: string | null;
  subDivisionScope?: string | null;
  userName: string;
  dashboardAccessRules?: DashboardAccessRules;
  transportShift?: 'P' | 'S' | 'M';
  onChangeTransportShift?: (shift: 'P' | 'S' | 'M') => void;
  selectedChecklistVehicle?: SelectedChecklistVehicle | null;
  onSelectChecklistVehicle?: (vehicle: SelectedChecklistVehicle | null) => void;
  onNavigate: (menu: ErpMenuId) => void;
  onBack?: () => void;
  onRefreshDashboard: (meetingDate?: string) => Promise<void>;
}

const DIVISION_OPTIONS = GA_DIVISION_CATALOG.filter((d) => d.division !== 'Semua Bagian').map((d) => d.division);

const SUBMENU_HEADERS: Record<DashboardSubMenuId, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard Operasional General Affairs',
    subtitle: '',
  },
  'dashboard-rapor-kendaraan': {
    title: 'Rapor Kendaraan',
    subtitle: 'Pemantauan jadwal Servis Kendaraan, Uji Kendaraan (Uji KIR), dan Pajak Kendaraan yang terintegrasi dengan modul Driver & Transport.',
  },
  'dashboard-facility-tour': {
    title: 'Facility Tour Monitoring',
    subtitle: 'Daftar temuan pekerjaan berstatus selesai otomatis hilang dari daftar aktif',
  },
  'dashboard-operational-checklist': {
    title: 'Checklist Operasional GA',
    subtitle: 'Terintegrasi dengan Kartu Pemeriksaan Mobil dan modul Driver & Transport.',
  },
  'dashboard-work-program': {
    title: 'Monthly Work Program',
    subtitle: 'Program kerja bulan berjalan dan persentase progres. Program selesai (100%) otomatis hilang, disertai Panel Notifikasi H-7 bulan berikutnya.',
  },
  'dashboard-risk-register': {
    title: 'Monthly Risk Register',
    subtitle: 'Daftar risiko operasional GA bulan berjalan, tingkat risiko, rencana mitigasi, status mitigasi, dan tindak lanjut.',
  },
  'dashboard-meeting-room': {
    title: 'Meeting Room Utilization',
    subtitle: 'Pemakaian dan ketersediaan ruang meeting secara harian (slot waktu terpakai vs tersedia).',
  },
  'dashboard-budget-monitoring': {
    title: 'Budget Monitoring',
    subtitle: 'Realisasi anggaran GA bulan berjalan, grafik perbandingan Budget vs Actual, dan sisa anggaran tiap bagian.',
  },
  'dashboard-warning-list': {
    title: 'Warning List',
    subtitle: 'Daftar peringatan operasional yang memerlukan tindak lanjut.',
  },
};

const ALLOWED_PHOTO_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const CADENCE_ORDER: Record<string, number> = { Harian: 0, Mingguan: 1, Bulanan: 2 };
const CADENCE_LABELS: Record<'Harian' | 'Mingguan' | 'Bulanan', string> = {
  Harian: 'Daily',
  Mingguan: 'Weekly',
  Bulanan: 'Monthly',
};

const TRANSPORT_OP_FLEET = {
  'Mobil Operasional': [
    { plate: 'B 1362 CJC', label: 'Toyota Fortuner' },
    { plate: 'B 2898 SRA', label: 'Honda Avanza' },
    { plate: 'B 7119 IE', label: 'Shuttle Hiace' },
    { plate: 'B 2683 SRB', label: 'Honda Avanza' },
  ],
  'Ambulance Operasional': [
    { plate: 'B 1794 SIX', label: 'Ambulance Operasional 1' },
    { plate: 'B 1792 SIX', label: 'Ambulance Operasional 2' },
  ],
  'Motor Operasional': [
    { plate: 'B 4368 SPT', label: 'Motor Operasional 1' },
    { plate: 'B 4374 SKW', label: 'Motor Operasional 2' },
  ],
} as const;

type DailyChecklistSubMenu =
  | 'kendaraan-operasional'
  | 'kebersihan-operasional'
  | 'kendaraan-ambulance'
  | 'kebersihan-ambulance';

type MonthlyChecklistSubMenu = 'kulkas' | 'wastafel-sputum' | 'dispenser' | 'template-bulanan';

export function DashboardModule({
  subMenu,
  data,
  loading,
  token,
  userId = '',
  roleCode,
  permissions,
  divisionScope,
  subDivisionScope,
  userName,
  dashboardAccessRules,
  transportShift,
  onChangeTransportShift,
  selectedChecklistVehicle,
  onSelectChecklistVehicle,
  onNavigate,
  onBack,
  onRefreshDashboard,
}: DashboardModuleProps) {
  const activeRules = dashboardAccessRules ?? data?.dashboardAccessRules ?? getDefaultDashboardAccessRules();
  const effectiveDivisionScope = resolveEffectiveUserDivision(roleCode, divisionScope, activeRules);
  const fixedDivision = effectiveDivisionScope !== 'Semua Bagian' ? effectiveDivisionScope : '';

  const [checklistCadence, setChecklistCadence] = useState<'Harian' | 'Mingguan' | 'Bulanan'>('Harian');
  const [localOverviewShift, setLocalOverviewShift] = useState<'P' | 'S' | 'M'>(() =>
    getCurrentTransportationShift(),
  );
  const overviewShift = transportShift ?? localOverviewShift;
  const setOverviewShift = (next: 'P' | 'S' | 'M') => {
    setLocalOverviewShift(next);
    onChangeTransportShift?.(next);
  };
  const [dailySubMenu, setDailySubMenu] = useState<DailyChecklistSubMenu>('kendaraan-operasional');
  const [operationalCategory, setOperationalCategory] = useState<VehicleHygieneCategory>(
    selectedChecklistVehicle?.category ?? 'Mobil',
  );
  const [hygieneCategory, setHygieneCategory] = useState<VehicleHygieneCategory>(
    selectedChecklistVehicle?.category ?? 'Mobil',
  );
  const [requestedChecklistMode, setRequestedChecklistMode] = useState<'view' | 'edit'>(() =>
    canUseChecklistInputMode(roleCode) ? 'edit' : 'view',
  );
  const canEditChecklistMode = canUseChecklistInputMode(roleCode);
  const activeChecklistMode = resolveChecklistInteractionMode(roleCode, requestedChecklistMode);

  useEffect(() => {
    if (!selectedChecklistVehicle) return;
    setOperationalCategory(selectedChecklistVehicle.category);
    setHygieneCategory(selectedChecklistVehicle.category);
    setDailySubMenu('kendaraan-operasional');
    setChecklistCadence('Harian');
  }, [selectedChecklistVehicle]);

  const [exportPdfDate, setExportPdfDate] = useState<string>(() => getLocalIsoDate());
  const [exportExcelMonth, setExportExcelMonth] = useState<string>(() => getLocalIsoDate().slice(0, 7));
  const [exportingFormat, setExportingFormat] = useState<'pdf' | 'excel' | null>(null);
  const [monthlySubMenu, setMonthlySubMenu] = useState<MonthlyChecklistSubMenu>('kulkas');
  const [weeklySubMenu, setWeeklySubMenu] = useState<'umum' | 'kebersihan-periodik'>('umum');
  const [expandedChecklists, setExpandedChecklists] = useState<Record<string, boolean>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeChecklistIsHygiene =
    dailySubMenu === 'kebersihan-operasional' || dailySubMenu === 'kebersihan-ambulance';
  const activeChecklistCategory: VehicleHygieneCategory = activeChecklistIsHygiene
    ? hygieneCategory
    : operationalCategory;

  const handleExportChecklistPdf = async () => {
    setExportingFormat('pdf');
    setActionError(null);
    try {
      const targetDate = exportPdfDate || getLocalIsoDate();
      const [res, { exportChecklistDailyPdf }] = await Promise.all([
        activeChecklistIsHygiene
          ? erpApi.getVehicleHygieneLogs(token, {
              logDate: targetDate,
              category: activeChecklistCategory,
            })
          : erpApi.getFleetOperationalLogs(token, {
              logDate: targetDate,
              category: activeChecklistCategory,
            }),
        import('../../../utils/exportUtils'),
      ]);
      exportChecklistDailyPdf({
        title: activeChecklistIsHygiene
          ? 'Checklist Kebersihan Kendaraan Operasional'
          : 'Checklist Kendaraan Operasional',
        categoryLabel: activeChecklistCategory,
        dateIso: targetDate,
        generatedBy: userName,
        logs: res.logs,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal mengekspor laporan PDF harian.');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleExportChecklistExcel = async () => {
    setExportingFormat('excel');
    setActionError(null);
    try {
      const targetMonth = exportExcelMonth || getLocalIsoDate().slice(0, 7);
      const [res, { exportChecklistMonthlyExcel }] = await Promise.all([
        activeChecklistIsHygiene
          ? erpApi.getVehicleHygieneLogs(token, {
              month: targetMonth,
              category: activeChecklistCategory,
            })
          : erpApi.getFleetOperationalLogs(token, {
              month: targetMonth,
              category: activeChecklistCategory,
            }),
        import('../../../utils/exportUtils'),
      ]);
      exportChecklistMonthlyExcel({
        title: activeChecklistIsHygiene
          ? 'Checklist Kebersihan Kendaraan Operasional'
          : 'Checklist Kendaraan Operasional',
        categoryLabel: activeChecklistCategory,
        monthIso: targetMonth,
        generatedBy: userName,
        logs: res.logs,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal mengekspor laporan Excel bulanan.');
    } finally {
      setExportingFormat(null);
    }
  };

  // Template Modal for Weekly / Monthly / Daily Checklist
  const [templateModalCadence, setTemplateModalCadence] = useState<'Harian' | 'Mingguan' | 'Bulanan' | null>(null);
  const [templateTitle, setTemplateTitle] = useState('');
  const [templateDivision, setTemplateDivision] = useState(fixedDivision || 'Driver & Transport');
  const [templatePic, setTemplatePic] = useState(userName ?? '');
  const [templateDueDate, setTemplateDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [templateItems, setTemplateItems] = useState<ChecklistDetailItem[]>([
    { item: 'Pemeriksaan kondisi & kesiapan operasional area/unit', checked: false },
  ]);
  const [templateCustomPoint, setTemplateCustomPoint] = useState('');

  // Facility Tour Modal (6 fields, without PIC & Digital Signature, reset blank on open) + Evidence Viewer
  const [tourModalOpen, setTourModalOpen] = useState(false);
  const [tourArea, setTourArea] = useState('');
  const [tourResponsibleUnit, setTourResponsibleUnit] = useState<string>(
    fixedDivision || FACILITY_TOUR_RESPONSIBLE_UNITS[0],
  );
  const [tourFinding, setTourFinding] = useState('');
  const [tourDueDate, setTourDueDate] = useState('');
  const [tourFollowUp, setTourFollowUp] = useState('');
  const [tourPhotos, setTourPhotos] = useState<
    Array<{ attachmentId: string; fileName: string; previewUrl: string }>
  >([]);
  const [tourPhotoUploading, setTourPhotoUploading] = useState(false);
  const [tourCameraOpen, setTourCameraOpen] = useState(false);
  const [viewingEvidence, setViewingEvidence] = useState<{
    title: string;
    tourCode: string;
    photos: Array<{ fileName: string; dataUrl: string }>;
    signatureData?: string | null;
  } | null>(null);

  // Work Program Modal
  const [progModalOpen, setProgModalOpen] = useState(false);
  const [progTitle, setProgTitle] = useState('');
  const [progDivision, setProgDivision] = useState(fixedDivision || 'Security');
  const [progPeriod, setProgPeriod] = useState<'current' | 'next'>('current');
  const [progTargetDate, setProgTargetDate] = useState('');
  const [progNotes, setProgNotes] = useState('');

  // Risk Register Modal & Month/Year Period Filter
  const [riskModalOpen, setRiskModalOpen] = useState(false);
  const [riskDivision, setRiskDivision] = useState(fixedDivision || 'Hygiene');
  const [riskTitle, setRiskTitle] = useState('');
  const [riskLevel, setRiskLevel] = useState<'Rendah' | 'Sedang' | 'Tinggi' | 'Kritis'>('Sedang');
  const [riskImpact, setRiskImpact] = useState('');
  const [riskMitigation, setRiskMitigation] = useState('');
  const [riskFollowUp, setRiskFollowUp] = useState('');
  const [riskMonth, setRiskMonth] = useState<string>(() =>
    String(new Date().getMonth() + 1).padStart(2, '0'),
  );
  const [riskYear, setRiskYear] = useState<string>(() => String(new Date().getFullYear()));
  const selectedRiskPeriod = `${riskYear}-${riskMonth}`;
  const [periodRisks, setPeriodRisks] = useState<MonthlyRiskRecord[] | null>(null);
  const [riskPeriodLoading, setRiskPeriodLoading] = useState(false);

  const loadRiskRegisterByPeriod = useCallback(
    async (period: string) => {
      setRiskPeriodLoading(true);
      try {
        const res = await erpApi.getRisks(token, period);
        setPeriodRisks(res.risks);
      } catch {
        setPeriodRisks([]);
      } finally {
        setRiskPeriodLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    if (subMenu !== 'dashboard-risk-register') return;
    loadRiskRegisterByPeriod(selectedRiskPeriod);
  }, [subMenu, selectedRiskPeriod, loadRiskRegisterByPeriod]);

  // Meeting Room Booking Modal & Inline Per-Room Forms (4 Dedicated Rooms)
  const [bookingSlot, setBookingSlot] = useState<{ roomId: string; roomName: string; slotLabel: string } | null>(null);
  const [bookingTitle, setBookingTitle] = useState('');
  const [bookingOrganizer, setBookingOrganizer] = useState(userName ?? '');
  const [bookingDivision, setBookingDivision] = useState(fixedDivision || 'General Affairs');
  const WAITING_MEETING_ROOM_OPTIONS = [
    'Meeting Room 2 Lantai 9 MHKN',
    'Meeting Room Big Lantai 6 Grha Binakarsa',
    'Meeting Room Medium Lantai 6 Grha Binakarsa',
    'Meeting Room Small Lantai 6 Grha Binakarsa',
  ] as const;

  const formatSlashDate = (isoDate: string) => {
    const clean = (isoDate || '').trim().slice(0, 10);
    const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return clean || '-';
    return `${match[3]}/${match[2]}/${match[1]}`;
  };

  const [roomForms, setRoomForms] = useState<
    Record<
      string,
      {
        bookingDate: string;
        slotLabel: string;
        organizer: string;
        divisionScope: string;
        notes: string;
        targetRoomName: string;
      }
    >
  >({});
  const [waitingDetailBooking, setWaitingDetailBooking] = useState<MeetingRoomBookingItem | null>(null);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const allowedMenus = getAllowedDashboardMenus(roleCode, userId, activeRules, permissions);
  const canAccessSub = canAccessDashboardSubMenu(roleCode, userId, subMenu, activeRules, permissions);

  const isElevatedRole = roleCode !== 'USER' && roleCode !== 'VIEWER';
  const canCreateTour = canMutateDashboardSubMenu(
    roleCode,
    userId,
    'dashboard-facility-tour',
    'create',
    activeRules,
    permissions,
  );
  const canManageTourStatus =
    isElevatedRole &&
    canMutateDashboardSubMenu(roleCode, userId, 'dashboard-facility-tour', 'update', activeRules, permissions);
  const canToggleChecklist = canMutateDashboardSubMenu(
    roleCode,
    userId,
    'dashboard-operational-checklist',
    'update',
    activeRules,
    permissions,
  );
  const canCompleteChecklist = isElevatedRole && canToggleChecklist;
  const canCreateProg = canMutateDashboardSubMenu(
    roleCode,
    userId,
    'dashboard-work-program',
    'create',
    activeRules,
    permissions,
  );
  const canUpdateProg =
    isElevatedRole &&
    canMutateDashboardSubMenu(roleCode, userId, 'dashboard-work-program', 'update', activeRules, permissions);
  const canCreateRisk = canMutateDashboardSubMenu(
    roleCode,
    userId,
    'dashboard-risk-register',
    'create',
    activeRules,
    permissions,
  );
  const canUpdateRisk =
    isElevatedRole &&
    canMutateDashboardSubMenu(roleCode, userId, 'dashboard-risk-register', 'update', activeRules, permissions);
  const canBookRoom = canMutateDashboardSubMenu(
    roleCode,
    userId,
    'dashboard-meeting-room',
    'create',
    activeRules,
    permissions,
  );
  const canReleaseRoom =
    isElevatedRole &&
    canMutateDashboardSubMenu(roleCode, userId, 'dashboard-meeting-room', 'update', activeRules, permissions);

  const emptyFallbackData = useMemo(() => createEmptyDashboardSummary(), []);
  const safeData = data ?? emptyFallbackData;

  const {
    facilityTours,
    operationalChecklistMonitor,
    workPrograms,
    riskRegister,
    meetingRooms,
    budgetMonitoring,
  } = safeData;

  if (!canAccessSub) {
    return (
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-red-200 dark:border-red-900/50 p-8 text-center space-y-2">
        <div className="text-base font-bold text-red-600">Akses Sub-Menu Dashboard Dibatasi</div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Berdasarkan aturan hak akses yang ditetapkan Super Admin, akun Anda hanya dapat mengakses sub-menu Dashboard yang ditugaskan pada 1 bagian ({effectiveDivisionScope}).
        </p>
      </div>
    );
  }

  const runMutation = async (key: string, fn: () => Promise<unknown>, nextMeetingDate?: string) => {
    setActionError(null);
    setBusyId(key);
    try {
      await fn();
      await onRefreshDashboard(nextMeetingDate);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memperbarui data dashboard.');
    } finally {
      setBusyId(null);
    }
  };

  const responsibleUnitOptions =
    roleCode !== 'SUPER_ADMIN' && fixedDivision
      ? FACILITY_TOUR_RESPONSIBLE_UNITS.filter(
          (unit) => normalizeFacilityTourDivisionScope(unit).toLowerCase() === fixedDivision.toLowerCase(),
        )
      : [...FACILITY_TOUR_RESPONSIBLE_UNITS];

  const defaultResponsibleUnit =
    responsibleUnitOptions[0] ?? (fixedDivision || FACILITY_TOUR_RESPONSIBLE_UNITS[0]);

  const clearTourFormFields = () => {
    setTourArea('');
    setTourResponsibleUnit(defaultResponsibleUnit);
    setTourDueDate('');
    setTourFinding('');
    setTourPhotos([]);
    setTourFollowUp('');
  };

  const openTourModal = () => {
    clearTourFormFields();
    setActionError(null);
    setTourModalOpen(true);
  };

  const resetTourModalState = () => {
    setTourCameraOpen(false);
    setTourModalOpen(false);
    clearTourFormFields();
  };

  const openTemplateModal = (cadence: 'Harian' | 'Mingguan' | 'Bulanan') => {
    setTemplateModalCadence(cadence);
    setTemplateTitle('');
    setTemplateDivision(fixedDivision || 'Driver & Transport');
    setTemplatePic(userName ?? '');
    setTemplateDueDate(new Date().toISOString().slice(0, 10));
    setTemplateItems([{ item: 'Pemeriksaan kesiapan sarana & kebersihan area', checked: false }]);
    setTemplateCustomPoint('');
  };

  const handleCreateTemplateChecklist = async (e: FormEvent) => {
    e.preventDefault();
    if (!templateModalCadence || !templateTitle.trim() || templateItems.length === 0) return;
    await runMutation('create-template-chk', async () => {
      await erpApi.createOperationalChecklist(token, {
        cadence: templateModalCadence,
        divisionScope: fixedDivision || templateDivision,
        title: templateTitle.trim(),
        pic: templatePic.trim() || userName,
        dueDate: templateDueDate,
        items: templateItems,
      });
      setTemplateModalCadence(null);
    });
  };

  const uploadCompressedTourPhoto = async (photo: CompressedCameraPhoto) => {
    if (tourPhotos.length >= 2) {
      throw new Error('Maksimal 2 foto bukti temuan pekerjaan.');
    }
    if (photo.sizeBytes > 2097152) {
      throw new Error('Ukuran foto hasil kompresi melebihi batas maksimal 2 MB.');
    }
    const uploaded = await erpApi.uploadAttachment(token, {
      entityType: 'facility_tour',
      fileName: photo.fileName,
      mimeType: photo.mimeType,
      dataBase64: photo.base64,
    });
    setTourPhotos((prev) =>
      prev.length >= 2
        ? prev
        : [...prev, { attachmentId: uploaded.id, fileName: uploaded.fileName, previewUrl: photo.dataUrl }],
    );
  };

  const handleSelectTourPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (tourPhotos.length >= 2) {
      setActionError('Maksimal 2 foto bukti temuan pekerjaan.');
      e.target.value = '';
      return;
    }
    if (!ALLOWED_PHOTO_MIMES.has(file.type.toLowerCase())) {
      setActionError('Bukti foto harus berformat PNG, JPG/JPEG, atau WEBP.');
      e.target.value = '';
      return;
    }
    setActionError(null);
    setTourPhotoUploading(true);
    try {
      const compressed = await compressImageFileToJpeg(file, 'facility_tour_galeri', 1280);
      await uploadCompressedTourPhoto(compressed);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal mengompresi atau mengunggah foto bukti temuan.');
    } finally {
      setTourPhotoUploading(false);
      e.target.value = '';
    }
  };

  const handleCaptureTourCameraPhoto = async (photo: CompressedCameraPhoto) => {
    setActionError(null);
    setTourPhotoUploading(true);
    try {
      await uploadCompressedTourPhoto(photo);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengunggah foto bukti kamera.';
      setActionError(msg);
      throw new Error(msg);
    } finally {
      setTourPhotoUploading(false);
    }
  };

  const handleViewTourEvidence = async (item: FacilityTourRecord) => {
    const refs: FacilityTourPhotoAttachment[] =
      item.photoAttachments && item.photoAttachments.length > 0
        ? item.photoAttachments
        : item.photoAttachmentId
          ? [{ attachmentId: item.photoAttachmentId, fileName: item.photoName || 'Foto Bukti' }]
          : [];
    if (refs.length === 0 && !item.signatureData) return;
    setActionError(null);
    setBusyId(`photo-${item.id}`);
    try {
      const loadedPhotos = await Promise.all(
        refs.map(async (ref) => {
          const att = await erpApi.getAttachment(token, ref.attachmentId);
          const mime = att.mimeType.toLowerCase();
          if (!ALLOWED_PHOTO_MIMES.has(mime)) {
            throw new Error('Format foto bukti tidak valid.');
          }
          return {
            fileName: att.fileName || ref.fileName,
            dataUrl: `data:${mime};base64,${att.dataBase64}`,
          };
        }),
      );
      setViewingEvidence({
        title: item.findingTitle,
        tourCode: item.tourCode,
        photos: loadedPhotos,
        signatureData: item.signatureData ?? null,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memuat lampiran bukti temuan.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateTour = async (e: FormEvent) => {
    e.preventDefault();
    const effectiveUnit = tourResponsibleUnit || defaultResponsibleUnit;
    await runMutation('create-tour', async () => {
      await erpApi.createFacilityTour(token, {
        area: tourArea.trim(),
        divisionScope: fixedDivision || normalizeFacilityTourDivisionScope(effectiveUnit),
        subDivisionScope: subDivisionScope ?? '',
        responsibleUnit: effectiveUnit,
        findingTitle: tourFinding.trim(),
        dueDate: tourDueDate,
        followUpAction: tourFollowUp.trim(),
        photoAttachmentId: tourPhotos[0]?.attachmentId ?? null,
        photoName: tourPhotos[0]?.fileName ?? null,
        photoAttachments: tourPhotos.map((p) => ({
          attachmentId: p.attachmentId,
          fileName: p.fileName,
        })),
      });
      resetTourModalState();
    });
  };

  const handleUpdateTourStatus = async (item: FacilityTourRecord, status: 'Temuan Baru' | 'Dalam Proses' | 'Selesai') => {
    await runMutation(item.id, () => erpApi.updateFacilityTour(token, item.id, { status }));
  };

  const handleToggleChecklistItem = async (chk: OperationalChecklistMonitorRecord, idx: number) => {
    if (!chk.items || !chk.items[idx]) return;
    const updatedItems: ChecklistDetailItem[] = chk.items.map((row, i) =>
      i === idx ? { ...row, checked: !row.checked } : row,
    );
    await runMutation(chk.id, () =>
      erpApi.updateOperationalChecklist(token, chk.id, { items: updatedItems }),
    );
  };

  const handleCreateWorkProgram = async (e: FormEvent) => {
    e.preventDefault();
    const targetMonth = progPeriod === 'next' ? workPrograms.nextMonth : workPrograms.currentMonth;
    await runMutation('create-prog', async () => {
      await erpApi.createWorkProgram(token, {
        title: progTitle,
        divisionScope: fixedDivision || progDivision,
        monthPeriod: targetMonth,
        pic: userName,
        targetDate: progTargetDate || `${targetMonth}-25`,
        notes: progNotes,
      });
      setProgModalOpen(false);
      setProgTitle('');
      setProgTargetDate('');
      setProgNotes('');
    });
  };

  const handleAdvanceProgram = async (prog: MonthlyWorkProgramRecord, nextPct: number, markDone?: boolean) => {
    await runMutation(prog.id, () =>
      erpApi.updateWorkProgram(token, prog.id, {
        progressPct: markDone ? 100 : Math.min(100, nextPct),
        status: markDone || nextPct >= 100 ? 'Selesai' : 'Berjalan',
      }),
    );
  };

  const handleUpdateProgramStatus = async (
    prog: MonthlyWorkProgramRecord,
    nextStatus: 'Belum Mulai' | 'Berjalan' | 'Selesai',
  ) => {
    const nextPct =
      nextStatus === 'Selesai' ? 100 : nextStatus === 'Berjalan' ? Math.max(prog.progressPct || 0, 50) : 0;
    await runMutation(prog.id, () =>
      erpApi.updateWorkProgram(token, prog.id, {
        status: nextStatus,
        progressPct: nextPct,
      }),
    );
  };

  const handleCreateRisk = async (e: FormEvent) => {
    e.preventDefault();
    await runMutation('create-risk', async () => {
      await erpApi.createRisk(token, {
        divisionScope: fixedDivision || riskDivision,
        riskTitle,
        riskLevel,
        impact: riskImpact,
        mitigationPlan: riskMitigation,
        followUp: riskFollowUp,
        pic: userName,
        monthPeriod: selectedRiskPeriod,
      });
      setRiskModalOpen(false);
      setRiskTitle('');
      setRiskImpact('');
      setRiskMitigation('');
      setRiskFollowUp('');
      await loadRiskRegisterByPeriod(selectedRiskPeriod);
    });
  };

  const handleUpdateRiskStatus = async (
    risk: MonthlyRiskRecord,
    mitigationStatus: 'Terbuka' | 'Dalam Mitigasi' | 'Terkendali',
  ) => {
    await runMutation(risk.id, async () => {
      await erpApi.updateRisk(token, risk.id, { mitigationStatus });
      if (subMenu === 'dashboard-risk-register') {
        await loadRiskRegisterByPeriod(selectedRiskPeriod);
      }
    });
  };

  const handleCreateBooking = async (e: FormEvent) => {
    e.preventDefault();
    if (!bookingSlot) return;
    await runMutation('create-booking', async () => {
      await erpApi.createMeetingBooking(token, {
        roomId: bookingSlot.roomId,
        bookingDate: meetingRooms.selectedDate,
        slotLabel: bookingSlot.slotLabel,
        title: bookingTitle,
        organizer: bookingOrganizer,
        divisionScope: fixedDivision || bookingDivision,
      });
      setBookingSlot(null);
      setBookingTitle('');
    });
  };

  const getRoomForm = (roomId: string) => ({
    bookingDate: roomForms[roomId]?.bookingDate ?? meetingRooms.selectedDate,
    slotLabel: roomForms[roomId]?.slotLabel ?? '',
    organizer: roomForms[roomId]?.organizer ?? '',
    divisionScope: roomForms[roomId]?.divisionScope ?? '',
    notes: roomForms[roomId]?.notes ?? '',
    targetRoomName: roomForms[roomId]?.targetRoomName ?? WAITING_MEETING_ROOM_OPTIONS[0],
  });

  const updateRoomForm = (
    roomId: string,
    patch: Partial<{
      bookingDate: string;
      slotLabel: string;
      organizer: string;
      divisionScope: string;
      notes: string;
      targetRoomName: string;
    }>,
  ) => {
    setRoomForms((prev) => ({
      ...prev,
      [roomId]: {
        bookingDate: prev[roomId]?.bookingDate ?? meetingRooms.selectedDate,
        slotLabel: prev[roomId]?.slotLabel ?? '',
        organizer: prev[roomId]?.organizer ?? '',
        divisionScope: prev[roomId]?.divisionScope ?? '',
        notes: prev[roomId]?.notes ?? '',
        targetRoomName: prev[roomId]?.targetRoomName ?? WAITING_MEETING_ROOM_OPTIONS[0],
        ...patch,
      },
    }));
  };

  const handleQuickRoomBooking = async (e: FormEvent, roomId: string) => {
    e.preventDefault();
    const form = getRoomForm(roomId);
    const isWaitingRoom = roomId === 'mr-waiting';
    if (
      !form.bookingDate ||
      !form.slotLabel.trim() ||
      !form.organizer.trim() ||
      !form.divisionScope.trim() ||
      (isWaitingRoom && !form.targetRoomName.trim())
    ) {
      setActionError(
        isWaitingRoom
          ? 'Lengkapi Ruangan Meeting Room, Tanggal, Jam, Penyelenggara, dan Bagian sebelum menyimpan antrean.'
          : 'Lengkapi Tanggal, Jam, Penyelenggara, dan Bagian sebelum menyimpan pemesanan ruang.',
      );
      return;
    }
    await runMutation(
      `book-${roomId}`,
      async () => {
        await erpApi.createMeetingBooking(token, {
          roomId,
          bookingDate: form.bookingDate,
          slotLabel: form.slotLabel.trim(),
          title: `${form.divisionScope.trim()} · ${form.organizer.trim()}`,
          organizer: form.organizer.trim(),
          divisionScope: form.divisionScope.trim(),
          notes: form.notes.trim(),
          targetRoomName: isWaitingRoom ? form.targetRoomName.trim() : undefined,
        });
        setRoomForms((prev) => ({
          ...prev,
          [roomId]: {
            bookingDate: form.bookingDate,
            slotLabel: '',
            organizer: '',
            divisionScope: '',
            notes: '',
            targetRoomName: form.targetRoomName || WAITING_MEETING_ROOM_OPTIONS[0],
          },
        }));
      },
      form.bookingDate,
    );
  };

  const handleReleaseBooking = async (bookingId: string) => {
    await runMutation(bookingId, () => erpApi.deleteMeetingBooking(token, bookingId));
  };

  const sortedChecklists = [...operationalChecklistMonitor.items].sort(
    (a, b) => (CADENCE_ORDER[a.cadence] ?? 9) - (CADENCE_ORDER[b.cadence] ?? 9),
  );
  const weeklyChecklists = sortedChecklists.filter((c) => c.cadence === 'Mingguan');
  const monthlyChecklists = sortedChecklists.filter((c) => c.cadence === 'Bulanan');

  const serviceAlerts = operationalChecklistMonitor.fleetAlerts.filter((a) => a.kind === 'Servis');
  const kirAlerts = operationalChecklistMonitor.fleetAlerts.filter((a) => a.kind === 'KIR');
  const taxAlerts = operationalChecklistMonitor.fleetAlerts.filter((a) => a.kind === 'Pajak');

  const highRiskCount = riskRegister.filter(
    (r) => r.riskLevel === 'Kritis' || r.riskLevel === 'Tinggi',
  ).length;
  const controlledRiskCount = riskRegister.filter((r) => r.mitigationStatus === 'Terkendali').length;
  const openRiskCount = riskRegister.length - controlledRiskCount;
  const meetingUsagePct =
    meetingRooms.totalSlots > 0
      ? Math.round((meetingRooms.usedSlots / meetingRooms.totalSlots) * 100)
      : 0;

  const sortedActiveTours = [...facilityTours.activeItems].sort((a, b) =>
    (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31'),
  );
  const overdueTourItems = sortedActiveTours.filter(
    (item) => item.dueDate && diffDaysFromDate(item.dueDate, new Date()) < 0,
  );
  const dueSoonTourItems = sortedActiveTours.filter((item) => {
    if (!item.dueDate) return false;
    const days = diffDaysFromDate(item.dueDate, new Date());
    return days >= 0 && days <= 7;
  });
  const nearestTourItem = sortedActiveTours[0];
  const hasOverdueTours = overdueTourItems.length > 0;
  const hasDueSoonTours = dueSoonTourItems.length > 0;

  const operationalPanels: Array<{
    id: DashboardSubMenuId;
    title: string;
    metric: string;
    subtitle: string;
    highlight: string;
    actionLabel: string;
    icon: typeof ClipboardCheck;
    accent: string;
    progressPct?: number;
    warn?: boolean;
    danger?: boolean;
  }> = [
    {
      id: 'dashboard-facility-tour',
      title: 'Facility Tour Monitoring',
      metric: `${facilityTours.activeItems.length} Temuan Aktif`,
      subtitle: 'Daftar temuan aktif & batas waktu penyelesaian',
      highlight: hasOverdueTours
        ? `Notifikasi Due Date: ${overdueTourItems.length} temuan melewati tanggal (${overdueTourItems[0].dueDate})`
        : hasDueSoonTours
          ? `Notifikasi Due Date: ${dueSoonTourItems.length} temuan jatuh tempo (${dueSoonTourItems[0].dueDate})`
          : nearestTourItem
            ? `Notifikasi Due Date: Terdekat ${nearestTourItem.dueDate} (${nearestTourItem.tourCode})`
            : 'Notifikasi Due Date: Semua temuan selesai',
      actionLabel: 'Lihat & Update Status',
      icon: ClipboardCheck,
      accent: hasOverdueTours
        ? 'bg-red-500/15 text-red-600 dark:bg-red-500/20 dark:text-red-400'
        : hasDueSoonTours
          ? 'bg-amber-500/15 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300'
          : 'bg-[#0077B6]/12 text-[#0077B6] dark:bg-sky-500/20 dark:text-sky-300',
      warn: !hasOverdueTours && hasDueSoonTours,
      danger: hasOverdueTours,
    },
    {
      id: 'dashboard-operational-checklist',
      title: 'Operational Checklist Monitoring',
      metric: `${operationalChecklistMonitor.items.length} Checklist`,
      subtitle: `${serviceAlerts.length} Servis · ${kirAlerts.length} Uji KIR · ${taxAlerts.length} Pajak Kendaraan`,
      highlight:
        serviceAlerts.length + kirAlerts.length + taxAlerts.length > 0
          ? `${serviceAlerts.length + kirAlerts.length + taxAlerts.length} pengingat armada perlu pantauan`
          : 'Semua jadwal servis, KIR & pajak aman',
      actionLabel: 'Pantau Checklist & Armada',
      icon: Wrench,
      accent:
        serviceAlerts.length + kirAlerts.length + taxAlerts.length > 0
          ? 'bg-amber-500/15 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300'
          : 'bg-[#00A859]/15 text-[#00A859] dark:bg-emerald-500/20 dark:text-emerald-300',
      warn: serviceAlerts.length + kirAlerts.length + taxAlerts.length > 0,
    },
    {
      id: 'dashboard-work-program',
      title: 'Monthly Work Program',
      metric: `${workPrograms.activeItems.length} Program Aktif`,
      subtitle: `${workPrograms.completedCount} program selesai (100%) disembunyikan`,
      highlight: `Notifikasi H-7 (${workPrograms.nextMonth}): ${workPrograms.nextMonthItems.length} program`,
      actionLabel: 'Kelola Program Kerja',
      icon: Bell,
      accent: workPrograms.isH7Window
        ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400'
        : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400',
      warn: workPrograms.isH7Window,
    },
    {
      id: 'dashboard-risk-register',
      title: 'Monthly Risk Register',
      metric: `${riskRegister.length} Risiko`,
      subtitle: `${highRiskCount} Kritis/Tinggi · ${openRiskCount} dalam mitigasi · ${controlledRiskCount} Terkendali`,
      highlight:
        riskRegister[0]
          ? `${riskRegister[0].riskCode} · ${riskRegister[0].riskTitle}`
          : 'Belum ada risiko tercatat bulan berjalan',
      actionLabel: 'Tinjau Mitigasi Risiko',
      icon: ShieldAlert,
      accent:
        highRiskCount > 0
          ? 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400'
          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
      warn: highRiskCount > 0,
    },
    {
      id: 'dashboard-meeting-room',
      title: 'Meeting Room Utilization',
      metric: `${meetingRooms.availableSlots}/${meetingRooms.totalSlots} Tersedia`,
      subtitle: `${meetingRooms.usedSlots} slot terpakai · ${meetingRooms.selectedDate}`,
      highlight: `Tingkat pemakaian harian: ${meetingUsagePct}% (${meetingRooms.rooms.filter((r) => r.id !== 'mr-waiting').length} ruang aktif)`,
      actionLabel: 'Jadwal & Slot Ruang',
      icon: DoorOpen,
      accent: 'bg-sky-50 text-sky-600 dark:bg-sky-950/40 dark:text-sky-400',
      progressPct: meetingUsagePct,
    },
    {
      id: 'dashboard-budget-monitoring',
      title: 'Budget Monitoring',
      metric: `${budgetMonitoring.utilizationRate}% Terpakai`,
      subtitle: `Budget ${formatShortIdr(budgetMonitoring.totalBudget)} · Actual ${formatShortIdr(budgetMonitoring.totalActual)}`,
      highlight: `Sisa anggaran: ${formatShortIdr(budgetMonitoring.remainingBudget)}`,
      actionLabel: 'Grafik Budget vs Actual',
      icon: Wallet,
      accent: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400',
      progressPct: budgetMonitoring.utilizationRate,
    },
  ];

  const visiblePanels = operationalPanels.filter((panel) => allowedMenus.includes(panel.id));

  const dueDateBadgeMeta = (dueDate: string) => {
    const days = dueDate ? diffDaysFromDate(dueDate, new Date()) : 99;
    if (days < 0) {
      return {
        cls: 'text-red-700 bg-red-50 border border-red-200 dark:text-red-300 dark:bg-red-950/40 dark:border-red-900',
        label: `Due Date: ${dueDate} (Terlambat ${Math.abs(days)}h)`,
      };
    }
    if (days === 0) {
      return {
        cls: 'text-red-700 bg-red-50 border border-red-200 dark:text-red-300 dark:bg-red-950/40 dark:border-red-900',
        label: `Due Date: ${dueDate} (Hari Ini)`,
      };
    }
    if (days <= 7) {
      return {
        cls: 'text-amber-700 bg-amber-50 border border-amber-200 dark:text-amber-300 dark:bg-amber-950/40 dark:border-amber-900',
        label: `Due Date: ${dueDate} (H-${days})`,
      };
    }
    return {
      cls: 'text-blue-700 bg-blue-50 border border-blue-200 dark:text-sky-300 dark:bg-blue-950/30 dark:border-sky-900',
      label: `Due Date: ${dueDate || '-'}`,
    };
  };

  const upcomingTourReminders = facilityTours.activeItems.filter(
    (item) => item.dueDate && diffDaysFromDate(item.dueDate, new Date()) <= 7,
  );

  const riskLevelColor = (level: string) => {
    if (level === 'Kritis') return 'text-red-800 bg-red-100 dark:text-red-200 dark:bg-red-950/60';
    if (level === 'Tinggi') return 'text-red-700 bg-red-50 dark:text-red-300 dark:bg-red-950/40';
    if (level === 'Sedang') return 'text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-950/40';
    return 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-950/40';
  };

  const roleScopeSummary =
    roleCode === 'SUPER_ADMIN'
      ? 'Super Admin · Akses penuh seluruh modul, bagian & sub-bagian'
      : roleCode === 'ADMIN'
        ? `Admin Bagian · ${effectiveDivisionScope} (Lihat, Input & Kelola)`
        : roleCode === 'VIEWER'
          ? `Viewer · Akses baca saja (Read-Only · ${effectiveDivisionScope})`
          : `User · 1 Bagian (${effectiveDivisionScope}) · 1 Sub-Menu Dashboard`;

  const headerInfo = SUBMENU_HEADERS[subMenu] ?? SUBMENU_HEADERS.dashboard;

  return (
    <div className="space-y-6">
      {/* Header + Scope Info (Hidden for full-page Checklist Operasional GA which renders its own integrated header & breadcrumb) */}
      {subMenu !== 'dashboard-operational-checklist' && (
        <div
          className={
            subMenu === 'dashboard'
              ? 'relative overflow-hidden rounded-2xl px-5 py-4 bg-gradient-to-r from-[#0D3B7A] via-[#1D63B8] to-[#16803C] dark:from-[#081F3E] dark:via-[#124A8F] dark:to-[#136932] border border-white/30 dark:border-white/15 shadow-[0_14px_34px_-12px_rgba(13,59,122,0.42),inset_0_1px_0_rgba(255,255,255,0.28)] flex flex-col sm:flex-row sm:items-center justify-between gap-3.5'
              : 'flex flex-col sm:flex-row sm:items-center justify-between gap-3'
          }
        >
          {subMenu === 'dashboard' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(31,163,75,0.38),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(255,255,255,0.12),transparent_50%)]"
            />
          )}
          <div className="relative z-10 space-y-1 min-w-0">
            {subMenu !== 'dashboard' && (
              <button
                type="button"
                onClick={() => (onBack ? onBack() : onNavigate('dashboard'))}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1D63B8] dark:text-sky-400 hover:text-[#0D3B7A] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
            )}
            <h1
              className={
                subMenu === 'dashboard'
                  ? 'text-xl sm:text-2xl font-bold text-white tracking-tight drop-shadow-[0_1px_2px_rgba(7,26,51,0.28)]'
                  : 'text-xl font-bold text-slate-900 dark:text-white tracking-tight'
              }
            >
              {headerInfo.title}
            </h1>
            {subMenu === 'dashboard' ? (
              <p className="text-xs font-medium text-sky-100/90">
                Mayapada Hospital Kuningan · Pusat Monitoring Operasional General Affairs
              </p>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {subMenu === 'dashboard-facility-tour' || subMenu === 'dashboard-rapor-kendaraan'
                  ? headerInfo.subtitle
                  : `${headerInfo.subtitle} · ${roleScopeSummary}`}
              </p>
            )}
          </div>

          <div className="relative z-10 flex flex-wrap items-center gap-2 shrink-0">
          {loading && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/85 dark:bg-slate-900/80 border border-white/70 dark:border-slate-700 text-[11px] font-semibold text-[#0D3B7A] dark:text-sky-300 shadow-xs">
              <span className="w-2.5 h-2.5 rounded-full border-2 border-[#1D63B8] border-t-[#1FA34B] animate-spin" />
              Menyinkronkan...
            </span>
          )}
          {subMenu === 'dashboard' && <DashboardWeatherWidget />}
          {subMenu === 'dashboard-facility-tour' && canCreateTour && (
            <button
              type="button"
              onClick={openTourModal}
              className="btn-ocean inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Catat Temuan
            </button>
          )}
          {subMenu === 'dashboard-work-program' && canCreateProg && (
            <button
              type="button"
              onClick={() => {
                setProgDivision(fixedDivision || progDivision);
                setProgModalOpen(true);
              }}
              className="btn-ocean inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Program Kerja
            </button>
          )}
          {subMenu === 'dashboard-risk-register' && canCreateRisk && (
            <button
              type="button"
              onClick={() => {
                setRiskDivision(fixedDivision || riskDivision);
                setRiskModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-raised text-slate-900 dark:text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-red-600" />
              Tambah Risiko
            </button>
          )}
        </div>
      </div>
      )}

      {actionError && (
        <div className="p-3 rounded-xl glass-raised border-red-300/80 dark:border-red-800/70 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="text-xs font-semibold hover:underline">
            Tutup
          </button>
        </div>
      )}

      {/* ==================== SUB-MENU 1: FACILITY TOUR MONITORING ==================== */}
      {subMenu === 'dashboard-facility-tour' && (
        <div className="space-y-5">
          <section className="glass-raised rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Daftar Temuan Pekerjaan Aktif
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                  {facilityTours.activeItems.length} temuan aktif · {facilityTours.completedCount} selesai diarsipkan
                </p>
              </div>
              {canCreateTour && (
                <button
                  type="button"
                  onClick={openTourModal}
                  className="btn-ocean inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Catat Temuan
                </button>
              )}
            </div>

            {upcomingTourReminders.length > 0 && (
              <div
                className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-2 ${
                  hasOverdueTours
                    ? 'border-red-300 dark:border-red-800 bg-red-50/90 dark:bg-red-950/40'
                    : 'border-amber-200 dark:border-amber-800 bg-amber-50/85 dark:bg-amber-950/35'
                }`}
              >
                <div
                  className={`flex items-center gap-2 text-xs ${
                    hasOverdueTours ? 'text-red-700 dark:text-red-200 font-semibold' : 'text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <Bell
                    className={`w-4 h-4 shrink-0 ${hasOverdueTours ? 'text-red-600' : 'text-amber-600'}`}
                  />
                  <span>
                    <span className="font-bold">Notifikasi Due Date:</span>{' '}
                    {hasOverdueTours
                      ? `${overdueTourItems.length} temuan Facility Tour telah melewati tanggal batas penyelesaian.`
                      : `${upcomingTourReminders.length} temuan Facility Tour mendekati batas waktu penyelesaian.`}
                  </span>
                </div>
                <span
                  className={`text-[11px] font-mono tabular-nums font-bold ${
                    hasOverdueTours ? 'text-red-700 dark:text-red-300' : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  Terdekat: {sortedActiveTours[0]?.tourCode} ({sortedActiveTours[0]?.dueDate})
                </span>
              </div>
            )}

            <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {facilityTours.activeItems.length === 0 ? (
                <div className="py-12 text-center space-y-1">
                  <CheckCircle2 className="w-6 h-6 text-[#00A859] mx-auto" />
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Seluruh temuan Facility Tour pada cakupan Anda sudah selesai.
                  </p>
                </div>
              ) : (
                facilityTours.activeItems.map((item) => {
                  const dueMeta = dueDateBadgeMeta(item.dueDate);
                  const isOverdueItem = Boolean(item.dueDate && diffDaysFromDate(item.dueDate, new Date()) < 0);
                  const photoCount =
                    item.photoAttachments && item.photoAttachments.length > 0
                      ? item.photoAttachments.length
                      : item.photoAttachmentId
                        ? 1
                        : 0;
                  const hasEvidence = photoCount > 0 || Boolean(item.signatureData);
                  return (
                  <div
                    key={item.id}
                    className={`py-3.5 px-3 -mx-2 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isOverdueItem ? 'bg-red-50/75 dark:bg-red-950/25 border border-red-200/70 dark:border-red-900/50 my-1' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[11px] font-mono tabular-nums font-bold ${
                            isOverdueItem ? 'text-red-600 dark:text-red-400' : 'text-[#0077B6] dark:text-sky-400'
                          }`}
                        >
                          {item.tourCode}
                        </span>
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-mono tabular-nums font-bold ${dueMeta.cls}`}>
                          {dueMeta.label}
                        </span>
                        <span
                          className={`text-xs font-semibold ${
                            isOverdueItem ? 'text-red-700 dark:text-red-300' : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {item.findingTitle}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Lokasi: {item.area} · Penanggung Jawab: {item.responsibleUnit || item.divisionScope} · Dicatat:{' '}
                        <span className="font-mono tabular-nums">{item.tourDate}</span>
                      </div>
                      {item.followUpAction && (
                        <div className="text-[11px] text-slate-700 dark:text-slate-300">
                          Action Plan: {item.followUpAction}
                        </div>
                      )}
                      {hasEvidence && (
                        <div className="pt-0.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === `photo-${item.id}`}
                            onClick={() => handleViewTourEvidence(item)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-sunken text-[11px] font-semibold text-[#0077B6] dark:text-sky-300 hover:brightness-105"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            {busyId === `photo-${item.id}`
                              ? 'Memuat Lampiran...'
                              : photoCount > 0 && item.signatureData
                                ? `Lihat Foto (${photoCount}) & TTD`
                                : photoCount > 0
                                  ? `Lihat Foto Bukti (${photoCount})`
                                  : 'Lihat Tanda Tangan Digital'}
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {canManageTourStatus ? (
                        <>
                          <select
                            aria-label={`Status ${item.tourCode}`}
                            disabled={busyId === item.id}
                            value={item.status ?? 'Temuan Baru'}
                            onChange={(e) =>
                              handleUpdateTourStatus(
                                item,
                                e.target.value as 'Temuan Baru' | 'Dalam Proses' | 'Selesai',
                              )
                            }
                            className="px-2.5 py-1.5 rounded-xl glass-sunken text-xs font-medium"
                          >
                            <option value="Temuan Baru">Temuan Baru</option>
                            <option value="Dalam Proses">Sedang Pengerjaan</option>
                            <option value="Selesai">Selesai</option>
                          </select>
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleUpdateTourStatus(item, 'Selesai')}
                            className="btn-fresh px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            Selesai
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] font-medium text-[#0077B6] dark:text-sky-300 whitespace-nowrap">
                          {item.status === 'Dalam Proses' ? 'Sedang Pengerjaan' : item.status}
                        </span>
                      )}
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          </section>

          <Suspense
            fallback={
              <div className="glass-raised rounded-2xl p-5 text-xs text-slate-500">
                Memuat riwayat Facility Tour...
              </div>
            }
          >
            <FacilityTourHistoryPanel
              token={token}
              userName={userName}
              itemsOverride={facilityTours.completedItems}
              title="Riwayat Penyelesaian Pekerjaan Facility Tour"
              subtitle="Temuan berstatus Selesai tersimpan permanen di sini dan terintegrasi langsung ke database masing-masing bagian (Export Excel & PDF)."
            />
          </Suspense>
        </div>
      )}

      {/* ==================== SUB-MENU KHUSUS: RAPOR KENDARAAN (PINDAHAN SERVIS, UJI KIR, PAJAK) ==================== */}
      {subMenu === 'dashboard-rapor-kendaraan' && (
        <section className="space-y-4">
          <div className="glass-raised rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Pengingat Jadwal Servis, Uji KIR &amp; Pajak Armada
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Terintegrasi penuh dengan modul Driver &amp; Transport (Servis Berkala, Uji KIR, dan PKB/STNK).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('fleet')}
                className="btn-ocean px-3 py-1.5 rounded-xl text-xs font-semibold"
              >
                Armada Driver &amp; Transport →
              </button>
              <button
                type="button"
                onClick={() => onNavigate('vehicle-maintenance')}
                className="glass-raised px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Perawatan Kendaraan
              </button>
              <button
                type="button"
                onClick={() => onNavigate('vehicle-tax')}
                className="glass-raised px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Perizinan Kendaraan
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="glass-raised rounded-2xl p-4 space-y-2.5">
              <button
                type="button"
                onClick={() => onNavigate('vehicle-maintenance')}
                className="w-full flex items-center justify-between gap-2 text-left group"
              >
                <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-[#0077B6]">
                  Servis Kendaraan
                </span>
                <div className="w-8 h-8 rounded-xl bg-amber-500/15 flex items-center justify-center">
                  <Wrench className="w-4 h-4 text-amber-600 shrink-0" />
                </div>
              </button>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {serviceAlerts.length} Jadwal
              </div>
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {serviceAlerts.length === 0 ? (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 py-2">Semua unit dalam status servis aman.</p>
                ) : (
                  serviceAlerts.map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => onNavigate('vehicle-maintenance')}
                      className="w-full py-1.5 text-left flex items-center justify-between gap-2 text-[11px] hover:text-[#0077B6]"
                    >
                      <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                        {al.plateNumber || al.vehicleCode} · {al.title}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-amber-600 shrink-0">
                        {al.dueDate}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="glass-raised rounded-2xl p-4 space-y-2.5">
              <button
                type="button"
                onClick={() => onNavigate('vehicle-tax')}
                className="w-full flex items-center justify-between gap-2 text-left group"
              >
                <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-[#0077B6]">
                  Uji Kendaraan (Uji KIR)
                </span>
                <div className="w-8 h-8 rounded-xl bg-red-500/15 flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                </div>
              </button>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {kirAlerts.length} Unit
              </div>
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {kirAlerts.length === 0 ? (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 py-2">Seluruh Uji KIR kendaraan aktif.</p>
                ) : (
                  kirAlerts.map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => onNavigate('vehicle-tax')}
                      className="w-full py-1.5 text-left flex items-center justify-between gap-2 text-[11px] hover:text-[#0077B6]"
                    >
                      <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                        {al.plateNumber} · {al.title}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-red-600 shrink-0">
                        {al.dueDate}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="glass-raised rounded-2xl p-4 space-y-2.5">
              <button
                type="button"
                onClick={() => onNavigate('vehicle-tax')}
                className="w-full flex items-center justify-between gap-2 text-left group"
              >
                <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-[#0077B6]">
                  Pajak Kendaraan
                </span>
                <div className="w-8 h-8 rounded-xl bg-[#0077B6]/15 flex items-center justify-center">
                  <Receipt className="w-4 h-4 text-[#0077B6] shrink-0" />
                </div>
              </button>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {taxAlerts.length} Tagihan
              </div>
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {taxAlerts.length === 0 ? (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 py-2">Seluruh pajak STNK kendaraan lunas.</p>
                ) : (
                  taxAlerts.map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => onNavigate('vehicle-tax')}
                      className="w-full py-1.5 text-left flex items-center justify-between gap-2 text-[11px] hover:text-[#0077B6]"
                    >
                      <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                        {al.plateNumber} · {al.title}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#0077B6] shrink-0">
                        {al.dueDate}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ==================== SUB-MENU 2: CHECKLIST OPERASIONAL GA (FULL PAGE) ==================== */}
      {subMenu === 'dashboard-operational-checklist' && (
        <section className="space-y-5">
          {/* Header Modul, Interactive Breadcrumb, Export Panel (PDF Harian & Excel Bulanan) & 2 Primary Tabs */}
          <div className="rounded-3xl bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl border border-white/75 dark:border-slate-700/70 shadow-[0_12px_36px_-14px_rgba(13,59,122,0.16)] p-5 space-y-4">
            {/* Top Row: Back + Interactive Breadcrumb (Daily/Weekly/Monthly dropdown removed) */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => (onBack ? onBack() : onNavigate('dashboard'))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/90 dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700 text-xs font-bold text-[#0D3B7A] dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-700 shadow-sm transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>

                <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => onNavigate('dashboard')}
                    className="text-slate-500 dark:text-slate-400 hover:text-[#1D63B8] dark:hover:text-sky-300 transition-colors"
                  >
                    GA Operations
                  </button>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <button
                    type="button"
                    onClick={() => onNavigate('fleet')}
                    className="text-slate-500 dark:text-slate-400 hover:text-[#1D63B8] dark:hover:text-sky-300 transition-colors"
                  >
                    Driver &amp; Transport
                  </button>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="text-[#0D3B7A] dark:text-white font-extrabold">
                    Checklist Operasional GA
                  </span>
                </nav>
              </div>
            </div>

            {/* Title + Compact Segmented Switcher ("Melihat" | "Mengisi") + Right-Side Export Controls */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pt-1">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-xl sm:text-2xl font-extrabold text-[#0D3B7A] dark:text-white tracking-tight">
                    Checklist Operasional GA
                  </h1>

                  {/* Compact Segmented Switcher ("Melihat" | "Mengisi") — Mayapada Glassmorphism, NO role badge */}
                  <div
                    role="group"
                    aria-label="Mode Checklist Operasional GA"
                    className="inline-flex p-[1.5px] rounded-2xl bg-gradient-to-r from-[#1D63B8]/65 via-[#0D3B7A]/40 to-[#00A859]/70 shadow-sm shrink-0"
                  >
                    <div className="inline-flex items-center gap-0.5 p-0.5 rounded-[14.5px] bg-white/85 dark:bg-slate-900/85 backdrop-blur-md">
                      <button
                        type="button"
                        aria-pressed={activeChecklistMode === 'view'}
                        onClick={() => setRequestedChecklistMode('view')}
                        className={`px-3 py-1 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                          activeChecklistMode === 'view'
                            ? 'bg-gradient-to-r from-[#0D3B7A] via-[#1D63B8] to-[#00A859] text-white shadow-sm'
                            : 'text-[#0D3B7A] dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/80'
                        }`}
                      >
                        Melihat
                      </button>
                      <button
                        type="button"
                        disabled={!canEditChecklistMode}
                        aria-pressed={activeChecklistMode === 'edit'}
                        onClick={() => {
                          if (canEditChecklistMode) setRequestedChecklistMode('edit');
                        }}
                        className={`px-3 py-1 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                          activeChecklistMode === 'edit'
                            ? 'bg-gradient-to-r from-[#0D3B7A] via-[#1D63B8] to-[#00A859] text-white shadow-sm'
                            : canEditChecklistMode
                              ? 'text-[#0D3B7A] dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/80'
                              : 'text-slate-400 dark:text-slate-600 cursor-not-allowed opacity-55'
                        }`}
                      >
                        Mengisi
                      </button>
                    </div>
                  </div>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Terintegrasi langsung dengan Kartu Pemeriksaan Armada &amp; menu Driver &amp; Transport.
                </p>
              </div>

              {/* Export Panel */}
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Export to PDF + Daily Real-Time Date Picker (3 Shift Columns: Pagi / Siang / Malam) */}
                <div className="inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 shadow-sm">
                  <input
                    type="date"
                    aria-label="Tanggal Harian Export PDF"
                    value={exportPdfDate}
                    onChange={(e) => {
                      if (e.target.value) setExportPdfDate(e.target.value);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1D63B8]/35"
                  />
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={handleExportChecklistPdf}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#0D3B7A] to-[#1D63B8] hover:brightness-105 text-white text-xs font-bold shadow-sm whitespace-nowrap disabled:opacity-50"
                    title="Ekspor laporan harian ke PDF (3 kolom shift: Pagi, Siang, Malam)"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {exportingFormat === 'pdf' ? 'Menyiapkan PDF...' : 'Export to PDF'}
                  </button>
                </div>

                {/* Export to Excel + Monthly Picker (3 Shift Columns: P / S / M) */}
                <div className="inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 shadow-sm">
                  <input
                    type="month"
                    aria-label="Bulan Export Excel"
                    value={exportExcelMonth}
                    onChange={(e) => {
                      if (e.target.value) setExportExcelMonth(e.target.value);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00A859]/35"
                  />
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={handleExportChecklistExcel}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#00A859] to-[#059669] hover:brightness-105 text-white text-xs font-bold shadow-sm whitespace-nowrap disabled:opacity-50"
                    title="Ekspor rekap bulanan ke Excel (3 kolom shift: P, S, M)"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    {exportingFormat === 'excel' ? 'Menyiapkan Excel...' : 'Export to Excel'}
                  </button>
                </div>
              </div>
            </div>

            {/* ==================== TWO PRIMARY NAVIGATION TABS (WITH CATEGORY DROPDOWN) ==================== */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {/* Tab 1: Checklist Kendaraan Operasional + Category Dropdown */}
              <div
                className={`rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2 border transition-all ${
                  !activeChecklistIsHygiene
                    ? 'bg-gradient-to-r from-[#0D3B7A]/10 via-[#1D63B8]/10 to-[#00A859]/10 border-[#1D63B8]/40 shadow-sm'
                    : 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setDailySubMenu('kendaraan-operasional')}
                  className={`flex-1 text-left px-3 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-all ${
                    !activeChecklistIsHygiene
                      ? 'bg-gradient-to-r from-[#0D3B7A] to-[#1D63B8] text-white shadow-sm'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-700/70'
                  }`}
                >
                  Checklist Kendaraan Operasional
                </button>
                <select
                  aria-label="Kategori Checklist Kendaraan Operasional"
                  value={operationalCategory}
                  onChange={(e) => {
                    const nextCat = e.target.value as VehicleHygieneCategory;
                    setOperationalCategory(nextCat);
                    if (selectedChecklistVehicle && selectedChecklistVehicle.category !== nextCat) {
                      onSelectChecklistVehicle?.(null);
                    }
                    setDailySubMenu('kendaraan-operasional');
                  }}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300/90 dark:border-slate-600 text-xs font-extrabold text-[#0D3B7A] dark:text-sky-300 focus:outline-none focus:ring-2 focus:ring-[#1D63B8]/40 shrink-0"
                >
                  <option value="Mobil">Mobil</option>
                  <option value="Motor">Motor</option>
                  <option value="Ambulance">Ambulance</option>
                </select>
              </div>

              {/* Tab 2: Checklist Kebersihan Kendaraan Operasional + Category Dropdown */}
              <div
                className={`rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2 border transition-all ${
                  activeChecklistIsHygiene
                    ? 'bg-gradient-to-r from-[#00A859]/12 via-[#1D63B8]/10 to-[#0D3B7A]/10 border-[#00A859]/45 shadow-sm'
                    : 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setDailySubMenu('kebersihan-operasional')}
                  className={`flex-1 text-left px-3 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-all ${
                    activeChecklistIsHygiene
                      ? 'bg-gradient-to-r from-[#00A859] to-[#059669] text-white shadow-sm'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-700/70'
                  }`}
                >
                  Checklist Kebersihan Kendaraan Operasional
                </button>
                <select
                  aria-label="Kategori Checklist Kebersihan Kendaraan Operasional"
                  value={hygieneCategory}
                  onChange={(e) => {
                    const nextCat = e.target.value as VehicleHygieneCategory;
                    setHygieneCategory(nextCat);
                    if (selectedChecklistVehicle && selectedChecklistVehicle.category !== nextCat) {
                      onSelectChecklistVehicle?.(null);
                    }
                    setDailySubMenu('kebersihan-operasional');
                  }}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300/90 dark:border-slate-600 text-xs font-extrabold text-[#00A859] dark:text-emerald-300 focus:outline-none focus:ring-2 focus:ring-[#00A859]/40 shrink-0"
                >
                  <option value="Mobil">Mobil</option>
                  <option value="Motor">Motor</option>
                  <option value="Ambulance">Ambulance</option>
                </select>
              </div>
            </div>
          </div>

          {/* ==================== CONTENT: DAILY CHECKLISTS ==================== */}
          <div className="space-y-4">
            <Suspense
              fallback={
                <div className="glass-raised rounded-2xl p-5 text-xs text-slate-500">
                  Memuat formulir ceklist kendaraan...
                </div>
              }
            >
              {!activeChecklistIsHygiene ? (
                <FleetOperationalChecklistPanel
                  token={token}
                  userName={userName}
                  mode={operationalCategory === 'Ambulance' ? 'ambulance' : 'operational'}
                  controlledCategory={operationalCategory}
                  onCategoryChange={setOperationalCategory}
                  selectedPlateNumber={
                    selectedChecklistVehicle?.category === operationalCategory
                      ? selectedChecklistVehicle.plateNumber
                      : undefined
                  }
                  controlledDate={exportPdfDate}
                  onDateChange={setExportPdfDate}
                  controlledShift={overviewShift}
                  onShiftChange={setOverviewShift}
                  readOnlyMode={activeChecklistMode === 'view'}
                  onSaved={onRefreshDashboard}
                />
              ) : (
                <VehicleHygieneChecklistPanel
                  token={token}
                  userName={userName}
                  initialCategory={hygieneCategory}
                  allowedCategories={['Mobil', 'Motor', 'Ambulance']}
                  controlledCategory={hygieneCategory}
                  onCategoryChange={setHygieneCategory}
                  selectedPlateNumber={
                    selectedChecklistVehicle?.category === hygieneCategory
                      ? selectedChecklistVehicle.plateNumber
                      : undefined
                  }
                  controlledDate={exportPdfDate}
                  onDateChange={setExportPdfDate}
                  readOnlyMode={activeChecklistMode === 'view'}
                  onSaved={onRefreshDashboard}
                />
              )}
            </Suspense>
          </div>

          {/* ==================== CONTENT: WEEKLY / MONTHLY CADENCES ==================== */}
          {checklistCadence !== 'Harian' && (
            <div className="glass-raised rounded-2xl p-5 space-y-4">

            {/* ==================== TAB B: CEKLIST WEEKLY ==================== */}
            {checklistCadence === 'Mingguan' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex glass-sunken p-1 rounded-xl gap-1">
                    <button
                      type="button"
                      onClick={() => setWeeklySubMenu('umum')}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                        weeklySubMenu === 'umum' ? 'glass-pill-active' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Daftar Template Weekly
                    </button>
                    <button
                      type="button"
                      onClick={() => setWeeklySubMenu('kebersihan-periodik')}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                        weeklySubMenu === 'kebersihan-periodik'
                          ? 'glass-pill-active'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Ceklist Kebersihan Periodik
                    </button>
                  </div>

                  {canToggleChecklist && (
                    <button
                      type="button"
                      onClick={() => openTemplateModal('Mingguan')}
                      className="btn-ocean inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap"
                    >
                      + Tambah Template Weekly
                    </button>
                  )}
                </div>

                {weeklySubMenu === 'kebersihan-periodik' || weeklyChecklists.length === 0 ? (
                  <div className="glass-sunken rounded-2xl py-12 px-6 text-center space-y-3">
                    <ClipboardCheck className="w-8 h-8 text-[#0077B6] mx-auto opacity-80" />
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      Belum ada item checklist mingguan
                    </p>
                    {canToggleChecklist && (
                      <button
                        type="button"
                        onClick={() => openTemplateModal('Mingguan')}
                        className="btn-ocean inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold"
                      >
                        + Tambah Template Weekly
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                    {weeklyChecklists.map((chk) => {
                      const hasItems = Boolean(chk.items && chk.items.length > 0);
                      const isExpanded = expandedChecklists[chk.id] ?? false;
                      return (
                        <div key={chk.id} className="py-3.5 space-y-2.5">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-slate-900 dark:text-white truncate">
                                  <span className="font-mono text-[#0077B6] dark:text-sky-400 mr-1.5">
                                    {chk.checklistCode}
                                  </span>
                                  {chk.title}
                                </span>
                                <span className="font-mono tabular-nums font-bold text-slate-700 dark:text-slate-200 shrink-0">
                                  {chk.completedItems}/{chk.totalItems} ({chk.completionRate}%)
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                Bagian: {chk.divisionScope} · PIC: {chk.pic} · Tanggal:{' '}
                                <span className="font-mono tabular-nums">{chk.dueDate}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {hasItems && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedChecklists((prev) => ({ ...prev, [chk.id]: !isExpanded }))
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl glass-raised text-xs font-medium"
                                >
                                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                  Rincian Poin ({chk.items!.length})
                                </button>
                              )}
                            </div>
                          </div>
                          {hasItems && isExpanded && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                              {chk.items!.map((point, idx) => (
                                <label
                                  key={`${chk.id}-wpt-${idx}`}
                                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl glass-sunken text-xs cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={Boolean(point.checked)}
                                    disabled={!canToggleChecklist || busyId === chk.id}
                                    onChange={() => handleToggleChecklistItem(chk, idx)}
                                    className="rounded border-slate-300 text-[#00A859]"
                                  />
                                  <span className={point.checked ? 'line-through text-slate-500' : ''}>
                                    {point.item}
                                  </span>
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ==================== TAB C: CEKLIST MONTHLY (KULKAS, WASTAFEL SPUTUM, DISPENSER + TEMPLATE) ==================== */}
            {checklistCadence === 'Bulanan' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 glass-sunken p-1.5 rounded-2xl">
                    {(
                      [
                        { key: 'kulkas', label: 'Ceklist Pembersihan Kulkas' },
                        { key: 'wastafel-sputum', label: 'Ceklist Pembersihan Wastafel Sputum' },
                        { key: 'dispenser', label: 'Ceklist Pembersihan Dispenser' },
                        { key: 'template-bulanan', label: 'Daftar Template Monthly' },
                      ] as const
                    ).map((mSub) => (
                      <button
                        key={mSub.key}
                        type="button"
                        onClick={() => setMonthlySubMenu(mSub.key)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                          monthlySubMenu === mSub.key
                            ? 'glass-pill-active'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {mSub.label}
                      </button>
                    ))}
                  </div>

                  {monthlySubMenu === 'template-bulanan' && canToggleChecklist && (
                    <button
                      type="button"
                      onClick={() => openTemplateModal('Bulanan')}
                      className="btn-ocean inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap"
                    >
                      + Tambah Template Monthly
                    </button>
                  )}
                </div>

                <Suspense
                  fallback={
                    <div className="glass-raised rounded-2xl p-5 text-xs text-slate-500">
                      Memuat formulir kebersihan bulanan...
                    </div>
                  }
                >
                  {monthlySubMenu === 'kulkas' && (
                    <MonthlyHygieneFormPanel
                      token={token}
                      userName={userName}
                      formType="kulkas"
                      canDelete={isElevatedRole}
                    />
                  )}
                  {monthlySubMenu === 'wastafel-sputum' && (
                    <MonthlyHygieneFormPanel
                      token={token}
                      userName={userName}
                      formType="wastafel-sputum"
                      canDelete={isElevatedRole}
                    />
                  )}
                  {monthlySubMenu === 'dispenser' && (
                    <MonthlyHygieneFormPanel
                      token={token}
                      userName={userName}
                      formType="dispenser"
                      canDelete={isElevatedRole}
                    />
                  )}
                </Suspense>

                {monthlySubMenu === 'template-bulanan' &&
                  (monthlyChecklists.length === 0 ? (
                    <div className="glass-sunken rounded-2xl py-12 px-6 text-center space-y-3">
                      <ClipboardCheck className="w-8 h-8 text-[#00A859] mx-auto opacity-80" />
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                        Belum ada item template checklist bulanan tambahan
                      </p>
                      {canToggleChecklist && (
                        <button
                          type="button"
                          onClick={() => openTemplateModal('Bulanan')}
                          className="btn-ocean inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold"
                        >
                          + Tambah Template Monthly
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                      {monthlyChecklists.map((chk) => {
                        const hasItems = Boolean(chk.items && chk.items.length > 0);
                        const isExpanded = expandedChecklists[chk.id] ?? false;
                        return (
                          <div key={chk.id} className="py-3.5 space-y-2.5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                                    <span className="font-mono text-[#0077B6] dark:text-sky-400 mr-1.5">
                                      {chk.checklistCode}
                                    </span>
                                    {chk.title}
                                  </span>
                                  <span className="font-mono tabular-nums font-bold text-slate-700 dark:text-slate-200 shrink-0">
                                    {chk.completedItems}/{chk.totalItems} ({chk.completionRate}%)
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Bagian: {chk.divisionScope} · PIC: {chk.pic} · Tanggal:{' '}
                                  <span className="font-mono tabular-nums">{chk.dueDate}</span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {hasItems && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedChecklists((prev) => ({ ...prev, [chk.id]: !isExpanded }))
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl glass-raised text-xs font-medium"
                                  >
                                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                    Rincian Poin ({chk.items!.length})
                                  </button>
                                )}
                              </div>
                            </div>
                            {hasItems && isExpanded && (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                                {chk.items!.map((point, idx) => (
                                  <label
                                    key={`${chk.id}-mpt-${idx}`}
                                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl glass-sunken text-xs cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={Boolean(point.checked)}
                                      disabled={!canToggleChecklist || busyId === chk.id}
                                      onChange={() => handleToggleChecklistItem(chk, idx)}
                                      className="rounded border-slate-300 text-[#00A859]"
                                    />
                                    <span className={point.checked ? 'line-through text-slate-500' : ''}>
                                      {point.item}
                                    </span>
                                  </label>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
              </div>
            )}
            </div>
          )}
        </section>
      )}

      {/* ==================== SUB-MENU 3: MONTHLY WORK PROGRAM + H-7 ==================== */}
      {subMenu === 'dashboard-work-program' && (
        <section className="space-y-4">
          {/* Panel Notifikasi H-7 Sebelum Pergantian Bulan */}
          <div
            className={`glass-raised rounded-2xl p-4 space-y-2.5 border ${
              workPrograms.isH7Window
                ? 'border-amber-300/90 dark:border-amber-700/80 bg-amber-50/75 dark:bg-amber-950/30'
                : 'border-[#0077B6]/20 dark:border-sky-500/20'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell
                  className={`w-4 h-4 shrink-0 ${
                    workPrograms.isH7Window ? 'text-amber-600' : 'text-[#0077B6] dark:text-sky-400'
                  }`}
                />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Notifikasi Pengingat H-7 · {formatIndonesianMonthYear(workPrograms.nextMonth)}:{' '}
                  {workPrograms.nextMonthItems.length} Program
                </span>
              </div>
              <span
                className={`text-[11px] font-mono tabular-nums font-bold px-2.5 py-0.5 rounded-lg ${
                  workPrograms.isH7Window
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-[#0077B6]/12 text-[#0077B6] dark:text-sky-300'
                }`}
              >
                {workPrograms.isH7Window
                  ? `[Mendekati Batas Waktu · H-${workPrograms.daysToNextMonth}]`
                  : `H-${workPrograms.daysToNextMonth} menuju ${formatIndonesianMonthYear(workPrograms.nextMonth)}`}
              </span>
            </div>

            {workPrograms.nextMonthItems.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Belum ada draf program kerja bulan {formatIndonesianMonthYear(workPrograms.nextMonth)}. Klik &ldquo;+ Program Kerja&rdquo; untuk menyiapkan rencana bulan depan.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                {workPrograms.nextMonthItems.map((np) => (
                  <div
                    key={np.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl glass-sunken text-xs"
                  >
                    <span className="text-slate-800 dark:text-slate-200 font-medium truncate">
                      <span className="font-mono text-[#0077B6] dark:text-sky-400 mr-1.5">{np.programCode}</span>
                      {np.title} · {np.divisionScope}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                      {np.targetDate}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="glass-raised rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Program Kerja Bulan Berjalan ({formatIndonesianMonthYear(workPrograms.currentMonth)})
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                  {workPrograms.activeItems.length} program aktif · {workPrograms.completedCount} program selesai otomatis hilang dari daftar aktif
                </p>
              </div>
              {canCreateProg && (
                <button
                  type="button"
                  onClick={() => {
                    setProgDivision(fixedDivision || progDivision);
                    setProgModalOpen(true);
                  }}
                  className="btn-ocean inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Program Kerja
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {workPrograms.activeItems.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <Sparkles className="w-6 h-6 text-[#00A859] mx-auto" />
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Daftar program kerja bulan berjalan masih kosong — siap untuk diinput.
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Tambahkan program kerja baru melalui tombol &ldquo;+ Program Kerja&rdquo; di kanan atas.
                  </p>
                </div>
              ) : (
                workPrograms.activeItems.map((prog) => (
                  <div key={prog.id} className="py-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          <span className="font-mono text-[#0077B6] dark:text-sky-400 mr-1.5">{prog.programCode}</span>
                          {prog.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Bagian: {prog.divisionScope} · PIC: {prog.pic} · Target:{' '}
                          <span className="font-mono tabular-nums">{prog.targetDate}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-mono tabular-nums font-bold text-[#0077B6] dark:text-sky-300">
                          {prog.progressPct}%
                        </span>
                        {canUpdateProg ? (
                          <select
                            aria-label={`Status ${prog.programCode}`}
                            disabled={busyId === prog.id}
                            value={prog.status ?? 'Belum Mulai'}
                            onChange={(e) =>
                              handleUpdateProgramStatus(
                                prog,
                                e.target.value as 'Belum Mulai' | 'Berjalan' | 'Selesai',
                              )
                            }
                            className="px-2.5 py-1.5 rounded-xl glass-sunken text-xs font-semibold text-slate-800 dark:text-slate-100"
                          >
                            <option value="Belum Mulai">Belum Pengerjaan</option>
                            <option value="Berjalan">Sedang Pengerjaan</option>
                            <option value="Selesai">Selesai</option>
                          </select>
                        ) : (
                          <span className="text-[11px] font-semibold text-[#0077B6] dark:text-sky-300">
                            {prog.status === 'Belum Mulai'
                              ? 'Belum Pengerjaan'
                              : prog.status === 'Berjalan'
                                ? 'Sedang Pengerjaan'
                                : prog.status}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="flex-1 h-2 rounded-full glass-sunken overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#0077B6] to-[#00A859] transition-all"
                          style={{ width: `${prog.progressPct}%` }}
                        />
                      </div>
                      {canUpdateProg && (
                        <button
                          type="button"
                          disabled={busyId === prog.id}
                          onClick={() => handleAdvanceProgram(prog, prog.progressPct + 25)}
                          className="px-2.5 py-1 rounded-lg glass-sunken text-[11px] font-mono font-semibold text-[#0077B6] dark:text-sky-300 hover:brightness-105 whitespace-nowrap"
                        >
                          +25%
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      )}

      {/* ==================== SUB-MENU 4: MONTHLY RISK REGISTER ==================== */}
      {subMenu === 'dashboard-risk-register' && (() => {
        const displayedRisks = periodRisks ?? riskRegister;
        const RISK_MONTH_OPTIONS = [
          { value: '01', label: 'Januari' },
          { value: '02', label: 'Februari' },
          { value: '03', label: 'Maret' },
          { value: '04', label: 'April' },
          { value: '05', label: 'Mei' },
          { value: '06', label: 'Juni' },
          { value: '07', label: 'Juli' },
          { value: '08', label: 'Agustus' },
          { value: '09', label: 'September' },
          { value: '10', label: 'Oktober' },
          { value: '11', label: 'November' },
          { value: '12', label: 'Desember' },
        ];
        const currentYr = new Date().getFullYear();
        const RISK_YEAR_OPTIONS = Array.from(
          new Set([currentYr - 2, currentYr - 1, currentYr, currentYr + 1, currentYr + 2, 2025, 2026, 2027]),
        ).sort((a, b) => a - b);
        return (
          <section className="glass-raised rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-[#0077B6] dark:text-sky-400 shrink-0" />
                    <span>Daftar Risiko Operasional GA · Terintegrasi FMSGA</span>
                  </h2>
                  <div className="inline-flex items-center gap-1.5">
                    <select
                      aria-label="Pilih Bulan Daftar Risiko Operasional GA"
                      value={riskMonth}
                      onChange={(e) => setRiskMonth(e.target.value)}
                      className="px-2.5 py-1 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700 text-xs font-semibold text-[#0B2C5F] dark:text-sky-300"
                    >
                      {RISK_MONTH_OPTIONS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Pilih Tahun Daftar Risiko Operasional GA"
                      value={riskYear}
                      onChange={(e) => setRiskYear(e.target.value)}
                      className="px-2.5 py-1 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700 text-xs font-semibold font-mono text-[#0B2C5F] dark:text-sky-300"
                    >
                      {RISK_YEAR_OPTIONS.map((yr) => (
                        <option key={yr} value={String(yr)}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Periode: {formatIndonesianMonthYear(selectedRiskPeriod)} · Total: {displayedRisks.length} risiko · Kritis/Tinggi:{' '}
                  {displayedRisks.filter((r) => r.riskLevel === 'Kritis' || r.riskLevel === 'Tinggi').length} · Terkendali:{' '}
                  {displayedRisks.filter((r) => r.mitigationStatus === 'Terkendali').length}
                </p>
              </div>
              {canCreateRisk && (
                <button
                  type="button"
                  onClick={() => {
                    setRiskDivision(fixedDivision || riskDivision);
                    setRiskModalOpen(true);
                  }}
                  className="btn-ocean inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Tambah Risiko
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 pr-3 font-semibold">Risiko &amp; Bagian</th>
                    <th className="py-2.5 px-2 font-semibold">Tingkat Risiko</th>
                    <th className="py-2.5 px-2 font-semibold">Rencana Mitigasi &amp; Tindak Lanjut</th>
                    <th className="py-2.5 pl-2 font-semibold text-right">Status Mitigasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800">
                  {riskPeriodLoading ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-400">
                        Memuat daftar risiko periode {formatIndonesianMonthYear(selectedRiskPeriod)}...
                      </td>
                    </tr>
                  ) : displayedRisks.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-400">
                        Belum ada risiko tercatat pada periode {formatIndonesianMonthYear(selectedRiskPeriod)}.
                      </td>
                    </tr>
                  ) : (
                    displayedRisks.map((r) => (
                      <tr key={r.id}>
                        <td className="py-3 pr-3 align-top">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            <span className="font-mono text-[#0077B6] dark:text-sky-400 mr-1.5">{r.riskCode}</span>
                            {r.riskTitle}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            Bagian: {r.divisionScope} · PIC: {r.pic}
                          </div>
                        </td>
                        <td className="py-3 px-2 align-top">
                          <span className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold whitespace-nowrap ${riskLevelColor(r.riskLevel)}`}>
                            {r.riskLevel}
                          </span>
                        </td>
                        <td className="py-3 px-2 align-top text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                          <div>{r.mitigationPlan || '-'}</div>
                          {r.followUp && (
                            <div className="text-slate-500 dark:text-slate-400">
                              Tindak Lanjut: {r.followUp}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pl-2 align-top text-right">
                          {canUpdateRisk ? (
                            <select
                              aria-label={`Status mitigasi ${r.riskCode}`}
                              disabled={busyId === r.id}
                              value={r.mitigationStatus ?? 'Terbuka'}
                              onChange={(e) =>
                                handleUpdateRiskStatus(
                                  r,
                                  e.target.value as 'Terbuka' | 'Dalam Mitigasi' | 'Terkendali',
                                )
                              }
                              className="px-2.5 py-1.5 rounded-xl glass-sunken text-xs font-medium"
                            >
                              <option value="Terbuka">Terbuka</option>
                              <option value="Dalam Mitigasi">Dalam Mitigasi</option>
                              <option value="Terkendali">Terkendali</option>
                            </select>
                          ) : (
                            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                              {r.mitigationStatus}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        );
      })()}

      {/* ==================== SUB-MENU 5: MEETING ROOM UTILIZATION ==================== */}
      {subMenu === 'dashboard-meeting-room' && (() => {
        const activeMeetingDate = meetingRooms.selectedDate || getLocalIsoDate(nowTick);
        const regularRooms = meetingRooms.rooms.filter((r) => r.id !== 'mr-waiting');
        const waitingRoom = meetingRooms.rooms.find((r) => r.id === 'mr-waiting');

        const isRoomActiveNow = (roomBookings: Array<{ bookingDate: string; slotLabel: string }>) =>
          isMeetingRoomUsedForDate(roomBookings, activeMeetingDate, nowTick);

        const totalRoomCount = regularRooms.length;
        const usedRoomCount = regularRooms.filter((r) => isRoomActiveNow(r.bookings ?? [])).length;
        const availableRoomCount = Math.max(0, totalRoomCount - usedRoomCount);

        return (
          <section className="glass-raised rounded-2xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <DoorOpen className="w-4 h-4 text-[#0077B6] dark:text-sky-400" />
                  Jadwal &amp; Ketersediaan Ruang Meeting Harian
                </h2>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 font-mono tabular-nums font-semibold">
                  Terpakai: <span className="text-[#0077B6] dark:text-sky-400">{usedRoomCount} Ruangan</span> | Tersedia:{' '}
                  <span className="text-[#00A859] dark:text-emerald-400">{availableRoomCount} Ruangan</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#0077B6] dark:text-[#00A859]" />
                <input
                  type="date"
                  aria-label="Tanggal jadwal ruang meeting"
                  value={activeMeetingDate}
                  onChange={(e) => onRefreshDashboard(e.target.value)}
                  className="px-3 py-1.5 rounded-xl glass-sunken text-xs font-mono"
                />
              </div>
            </div>

            {/* Kartu Baris Atas (Dua Kolom Berdampingan) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {regularRooms.map((room) => {
                const form = getRoomForm(room.id);
                const roomBookings = room.bookings ?? [];
                const isRoomUsed = isRoomActiveNow(roomBookings);
                return (
                  <div
                    key={room.id}
                    className={`rounded-2xl glass-sunken p-4 space-y-3 border ${
                      isRoomUsed
                        ? 'border-red-400/40 dark:border-red-500/40'
                        : 'border-[#00A859]/30 dark:border-emerald-500/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">{room.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {room.floor} · Kapasitas <span className="font-mono">{room.capacity}</span> orang
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold whitespace-nowrap backdrop-blur-md border ${
                          isRoomUsed
                            ? 'bg-red-500/15 text-red-600 dark:bg-red-500/20 dark:text-red-300 border-red-500/25'
                            : 'bg-[#00A859]/15 text-[#00A859] dark:text-emerald-300 border-[#00A859]/30'
                        }`}
                      >
                        {isRoomUsed ? 'Terpakai' : 'Tersedia'}
                      </span>
                    </div>

                    {roomBookings.length > 0 && (
                      <div className="space-y-1.5">
                        {roomBookings.map((bk) => {
                          const bkLive = isMeetingBookingActiveNow(bk.bookingDate || activeMeetingDate, bk.slotLabel, nowTick);
                          return (
                            <div
                              key={bk.id}
                              className={`flex items-center justify-between gap-2 rounded-xl bg-white/80 dark:bg-slate-900/60 border px-3 py-2 text-[11px] ${
                                bkLive ? 'border-red-400/40 dark:border-red-500/40' : 'border-[#0077B6]/20'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono font-bold text-[#0077B6] dark:text-sky-300">
                                    {bk.slotLabel}
                                  </span>
                                  {bkLive && (
                                    <span className="px-1.5 py-0.5 rounded bg-red-500/15 text-red-600 dark:text-red-300 text-[9px] font-bold">
                                      Sedang Berlangsung
                                    </span>
                                  )}
                                </div>
                                <div className="text-slate-700 dark:text-slate-200 truncate">
                                  {bk.organizer} · <span className="font-semibold">{bk.divisionScope}</span>
                                </div>
                                {bk.notes && (
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 break-words">
                                    Catatan: {bk.notes}
                                  </div>
                                )}
                              </div>
                              {canReleaseRoom && (
                                <button
                                  type="button"
                                  disabled={busyId === bk.id}
                                  onClick={() => handleReleaseBooking(bk.id)}
                                  className="text-[10px] font-bold text-red-600 hover:underline shrink-0"
                                >
                                  Kosongkan
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {canBookRoom && (
                      <form onSubmit={(e) => handleQuickRoomBooking(e, room.id)} className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                            Tanggal
                          </label>
                          <input
                            type="date"
                            required
                            value={form.bookingDate}
                            onChange={(e) => updateRoomForm(room.id, { bookingDate: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                            Jam
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="cth: 09.00 - 11.00"
                            value={form.slotLabel}
                            onChange={(e) => updateRoomForm(room.id, { slotLabel: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                            Penyelenggara
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="Nama penyelenggara"
                            value={form.organizer}
                            onChange={(e) => updateRoomForm(room.id, { organizer: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                            Bagian
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="Nama bagian / unit"
                            value={form.divisionScope}
                            onChange={(e) => updateRoomForm(room.id, { divisionScope: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-xs"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                            Catatan Tambahan
                          </label>
                          <textarea
                            rows={2}
                            maxLength={500}
                            placeholder="Keterangan"
                            value={form.notes}
                            onChange={(e) => updateRoomForm(room.id, { notes: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-xs resize-none"
                          />
                        </div>
                        <div className="sm:col-span-2 flex justify-end pt-0.5">
                          <button
                            type="submit"
                            disabled={busyId === `book-${room.id}`}
                            className="btn-fresh inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {busyId === `book-${room.id}` ? 'Menyimpan...' : 'Simpan Jadwal Ruang'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Kartu Baris Bawah: WAITING MEETING ROOM (Full-Width / Wide Card) */}
            {waitingRoom && (() => {
              const form = getRoomForm(waitingRoom.id);
              const waitingBookings = waitingRoom.bookings ?? [];
              const isWaitingUsed = isRoomActiveNow(waitingBookings);
              const todayIso = getLocalIsoDate(nowTick);
              return (
                <div
                  key={waitingRoom.id}
                  className={`rounded-2xl glass-sunken p-4 sm:p-5 space-y-4 border shadow-[0_10px_30px_-15px_rgba(0,119,182,0.18)] ${
                    isWaitingUsed
                      ? 'border-red-400/40 dark:border-red-500/40'
                      : 'border-[#00A859]/30 dark:border-emerald-500/30'
                  }`}
                >
                  {/* 1. Header Kartu */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                        Waiting Meeting Room
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        List Waiting Meeting Room
                      </div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-[10px] font-bold whitespace-nowrap backdrop-blur-md border ${
                        isWaitingUsed
                          ? 'bg-red-500/15 text-red-600 dark:bg-red-500/20 dark:text-red-300 border-red-500/30'
                          : 'bg-[#00A859]/15 text-[#00A859] dark:text-emerald-300 border-[#00A859]/30'
                      }`}
                    >
                      {isWaitingUsed ? 'Terpakai' : 'Tersedia'}
                    </span>
                  </div>

                  {/* 2. Form Input dengan Dropdown Ruangan Meeting Room */}
                  {canBookRoom && (
                    <form onSubmit={(e) => handleQuickRoomBooking(e, waitingRoom.id)} className="space-y-3 pt-0.5">
                      {/* Baris 1 Input (Grid 5 Kolom Responsif) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Ruangan Meeting Room
                          </label>
                          <select
                            required
                            value={form.targetRoomName}
                            onChange={(e) => updateRoomForm(waitingRoom.id, { targetRoomName: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                          >
                            {WAITING_MEETING_ROOM_OPTIONS.map((roomOption) => (
                              <option key={roomOption} value={roomOption}>
                                {roomOption}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Tanggal
                          </label>
                          <input
                            type="date"
                            required
                            value={form.bookingDate}
                            onChange={(e) => updateRoomForm(waitingRoom.id, { bookingDate: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Jam
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="contoh: 09.00 - 11.00"
                            value={form.slotLabel}
                            onChange={(e) => updateRoomForm(waitingRoom.id, { slotLabel: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Penyelenggara
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="Nama penyelenggara"
                            value={form.organizer}
                            onChange={(e) => updateRoomForm(waitingRoom.id, { organizer: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Bagian
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="Nama bagian / unit"
                            value={form.divisionScope}
                            onChange={(e) => updateRoomForm(waitingRoom.id, { divisionScope: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-xs"
                          />
                        </div>
                      </div>

                      {/* Baris 2 Input: Catatan Tambahan */}
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Catatan Tambahan
                        </label>
                        <textarea
                          rows={2}
                          maxLength={500}
                          placeholder="Keterangan"
                          value={form.notes}
                          onChange={(e) => updateRoomForm(waitingRoom.id, { notes: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-xs resize-none"
                        />
                      </div>

                      {/* Baris 3 Aksi */}
                      <div className="flex justify-end pt-0.5">
                        <button
                          type="submit"
                          disabled={busyId === `book-${waitingRoom.id}`}
                          className="btn-fresh inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-sm"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {busyId === `book-${waitingRoom.id}` ? 'Menyimpan...' : 'Simpan Jadwal Ruang'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* 3. Daftar Antrean Pemesanan Ruang Meeting (Waiting List) */}
                  <div className="pt-3 border-t border-slate-200/70 dark:border-slate-700/70 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        Daftar Antrean Pemesanan Ruang Meeting (Waiting List)
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#0077B6]/10 text-[#0077B6] dark:bg-sky-500/20 dark:text-sky-300 border border-[#0077B6]/20">
                        {waitingBookings.length} Antrean
                      </span>
                    </div>

                    {waitingBookings.length === 0 ? (
                      <div className="rounded-xl bg-white/60 dark:bg-slate-900/45 border border-dashed border-slate-300/80 dark:border-slate-700/80 px-4 py-4 text-center text-[11px] text-slate-500 dark:text-slate-400">
                        Belum ada unit dalam antrean pemesanan ruang meeting untuk tanggal{' '}
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                          {formatSlashDate(activeMeetingDate)}
                        </span>
                        .
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {waitingBookings.map((bk) => {
                          const bkDate = bk.bookingDate || activeMeetingDate;
                          const bkLive = isMeetingBookingActiveNow(bkDate, bk.slotLabel, nowTick);
                          const queueStatusLabel = bkLive
                            ? 'Sedang Berlangsung'
                            : bkDate === todayIso
                              ? 'Menunggu Giliran'
                              : 'Terbooking';
                          const queueStatusCls = bkLive
                            ? 'bg-red-500/15 text-red-600 dark:bg-red-500/20 dark:text-red-300 border-red-500/30'
                            : bkDate === todayIso
                              ? 'bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300 border-amber-500/30'
                              : 'bg-[#00A859]/15 text-[#00A859] dark:bg-emerald-500/20 dark:text-emerald-300 border-[#00A859]/30';
                          return (
                            <div
                              key={bk.id}
                              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl bg-white/80 dark:bg-slate-900/65 backdrop-blur-md border px-3.5 py-2.5 transition-all hover:bg-white/95 dark:hover:bg-slate-900/80 ${
                                bkLive
                                  ? 'border-red-400/40 dark:border-red-500/40'
                                  : 'border-[#0077B6]/20 dark:border-sky-500/20'
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
                                {/* Badge pill Bagian / Unit */}
                                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#0077B6]/12 text-[#0077B6] dark:bg-sky-500/20 dark:text-sky-300 border border-[#0077B6]/25 whitespace-nowrap">
                                  {bk.divisionScope || 'Unit GA'}
                                </span>
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-800 dark:text-white truncate">
                                    {bk.targetRoomName || 'Waiting Meeting Room'}
                                  </div>
                                  <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                    {formatSlashDate(bkDate)} · {bk.slotLabel}
                                    {bk.organizer ? (
                                      <span className="font-sans text-slate-500 dark:text-slate-400">
                                        {' '}
                                        · {bk.organizer}
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-center">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${queueStatusCls}`}
                                >
                                  {queueStatusLabel}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setWaitingDetailBooking(bk)}
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0077B6] dark:text-sky-400 hover:underline whitespace-nowrap"
                                >
                                  Detail
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </section>
        );
      })()}

      {/* ==================== SUB-MENU 6: BUDGET MONITORING ==================== */}
      {subMenu === 'dashboard-budget-monitoring' && (
        <section className="glass-raised rounded-2xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#0077B6] dark:text-sky-400" />
                Realisasi Anggaran GA ({formatIndonesianMonthYear(budgetMonitoring.currentMonth)})
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Perbandingan Budget vs Actual serta sisa anggaran aktif per bagian GA
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('div-budget-mon')}
              className="btn-ocean px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Kelola Pengajuan RAB &amp; Budget →
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl glass-sunken p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Budget</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {formatShortIdr(budgetMonitoring.totalBudget)}
              </div>
            </div>
            <div className="rounded-xl glass-sunken p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Realisasi Aktual</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#0077B6] dark:text-sky-400 mt-0.5">
                {formatShortIdr(budgetMonitoring.totalActual)}
              </div>
            </div>
            <div className="rounded-xl glass-sunken p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Sisa Anggaran</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#00A859] dark:text-emerald-400 mt-0.5">
                {formatShortIdr(budgetMonitoring.remainingBudget)}
              </div>
            </div>
            <div className="rounded-xl glass-sunken p-3.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Penyerapan</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {budgetMonitoring.utilizationRate}%
              </div>
            </div>
          </div>

          <BudgetVsActualChart divisions={budgetMonitoring.divisions} />

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 pr-2 font-semibold">Bagian</th>
                  <th className="py-2.5 px-2 font-semibold text-right">Budget</th>
                  <th className="py-2.5 px-2 font-semibold text-right">Actual</th>
                  <th className="py-2.5 px-2 font-semibold text-right">Sisa Anggaran</th>
                  <th className="py-2.5 pl-2 font-semibold text-right">Penyerapan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800">
                {budgetMonitoring.divisions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      Belum ada data anggaran pada periode ini.
                    </td>
                  </tr>
                ) : (
                  budgetMonitoring.divisions.map((divRow) => (
                    <tr key={divRow.divisionName}>
                      <td className="py-2.5 pr-2 font-medium text-slate-800 dark:text-slate-200">{divRow.divisionName}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatIdr(divRow.allocatedAmount)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#0077B6] dark:text-sky-400 font-semibold">
                        {formatIdr(divRow.realizedAmount)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#00A859] dark:text-emerald-400 font-semibold">
                        {formatIdr(divRow.remainingAmount)}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {divRow.utilizationRate}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ==================== DEFAULT OVERVIEW: TATA LETAK BARIS PER BARIS MAYAPADA (PUTIH-HIJAU-BIRU GLASS) ==================== */}
      {subMenu === 'dashboard' && (() => {
        const compliance = operationalChecklistMonitor.fleetComplianceSummary ?? {
          servis: {
            kind: 'Servis' as const,
            title: 'Servis Kendaraan',
            vehicleLabel: '',
            plateNumber: '',
            dueDate: '',
            daysRemaining: 999,
            statusLabel: 'Belum Ada Jadwal',
            targetMenu: 'vehicle-maintenance' as const,
          },
          kir: {
            kind: 'KIR' as const,
            title: 'Uji KIR',
            vehicleLabel: '',
            plateNumber: '',
            dueDate: '',
            daysRemaining: 999,
            statusLabel: 'Belum Ada Jadwal',
            targetMenu: 'vehicle-tax' as const,
          },
          pajak: {
            kind: 'Pajak' as const,
            title: 'Pajak Kendaraan',
            vehicleLabel: '',
            plateNumber: '',
            dueDate: '',
            daysRemaining: 999,
            statusLabel: 'Belum Ada Jadwal',
            targetMenu: 'vehicle-tax' as const,
          },
        };

        const fleetDaily = operationalChecklistMonitor.fleetDailyStatus;

        const showFacilityTourCard = visiblePanels.some((p) => p.id === 'dashboard-facility-tour');
        const showWorkProgramCard = visiblePanels.some((p) => p.id === 'dashboard-work-program');
        const showRiskCard = visiblePanels.some((p) => p.id === 'dashboard-risk-register');
        const showChecklistCard = visiblePanels.some((p) => p.id === 'dashboard-operational-checklist');
        const showMeetingRoomCard = visiblePanels.some((p) => p.id === 'dashboard-meeting-room');
        const showBudgetCard = visiblePanels.some((p) => p.id === 'dashboard-budget-monitoring');
        const showWarningListCard =
          roleCode === 'SUPER_ADMIN' ||
          !(permissions ?? []).some((p) => p.moduleKey === 'dashboard-warning-list') ||
          hasModulePermission(roleCode, permissions ?? [], 'dashboard-warning-list', 'view');

        const physicalOverviewRooms = meetingRooms.rooms.filter((r) => r.id !== 'mr-waiting');
        const totalRoomCount = physicalOverviewRooms.length || 4;
        const usedRoomCount = physicalOverviewRooms.filter(
          (r) =>
            isMeetingRoomUsedForDate(r.bookings ?? [], meetingRooms.selectedDate || getLocalIsoDate(nowTick), nowTick) ||
            r.slots.some((s) => s.status === 'Terpakai'),
        ).length;
        const availableRoomCount = Math.max(0, totalRoomCount - usedRoomCount);

        const complianceTiles = [
          {
            key: 'servis',
            tile: compliance.servis,
            targetMenu: 'vehicle-maintenance' as const,
            icon: Wrench,
            iconCls: 'bg-[#0077B6]/15 text-[#0077B6] dark:text-sky-300',
          },
          {
            key: 'kir',
            tile: compliance.kir,
            targetMenu: 'vehicle-tax' as const,
            icon: ClipboardCheck,
            iconCls: 'bg-[#00A859]/15 text-[#00A859] dark:text-emerald-300',
          },
          {
            key: 'pajak',
            tile: compliance.pajak,
            targetMenu: 'vehicle-tax' as const,
            icon: Receipt,
            iconCls: 'bg-[#0077B6]/12 text-[#0077B6] dark:text-sky-300',
          },
        ] as const;

        const nextMonthLabel = formatIndonesianMonthYear(workPrograms.nextMonth);

        return (
          <div className="space-y-5">
            {/* ==================== TOP FULL-WIDTH: KARTU RAPOR KENDARAAN ==================== */}
            <section className="glass-raised rounded-2xl p-5 space-y-4 border border-white/90 dark:border-sky-400/20">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-2xl glass-ocean-header flex items-center justify-center shrink-0 text-white shadow-md">
                    <Car className="w-5 h-5" />
                  </div>
                  <div className="space-y-0.5">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      Rapor Kendaraan
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Pantauan jadwal pemeliharaan servis kendaraan, Uji KIR, dan jatuh tempo pajak armada operasional Mayapada Hospital Kuningan.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {complianceTiles.map(({ key, tile, targetMenu, icon: TileIcon, iconCls }) => {
                  const hasSchedule = Boolean(tile.plateNumber || tile.dueDate);
                  const isOverdue = hasSchedule && (tile.daysRemaining < 0 || tile.statusLabel === 'Overdue');
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onNavigate(targetMenu)}
                      className="text-left rounded-xl glass-sunken p-3.5 border border-white/80 dark:border-slate-700/60 hover:brightness-[1.03] transition-all flex items-start gap-3"
                    >
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconCls}`}>
                        <TileIcon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                            {tile.title}
                          </span>
                          <span
                            className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md ${
                              !hasSchedule
                                ? 'bg-slate-200/70 dark:bg-slate-700/70 text-slate-500 dark:text-slate-300'
                                : isOverdue
                                ? 'bg-[#FF0000]/15 text-[#FF0000]'
                                : 'bg-[#00A859]/15 text-[#00A859]'
                            }`}
                          >
                            {!hasSchedule ? 'Kosong' : isOverdue ? 'Terlambat' : tile.statusLabel}
                          </span>
                        </div>
                        {hasSchedule ? (
                          <div className="text-xs font-semibold text-[#0077B6] dark:text-sky-300 truncate">
                            {tile.vehicleLabel} {tile.plateNumber} -{' '}
                            <span className="font-mono">{formatIdShortDate(tile.dueDate)}</span>
                          </div>
                        ) : (
                          <div className="text-xs text-slate-400 dark:text-slate-500 truncate">
                            Belum ada jadwal tercatat
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* ==================== BARIS 1: OPERATIONAL CHECKLIST MONITORING (3 Pill Status Shift Sejajar di Bawah) ==================== */}
            {showChecklistCard && (
              <TransportationChecklistMonitorCard
                variant="dashboard"
                fleetDaily={fleetDaily}
                selectedShift={overviewShift}
                onSelectShift={(nextShift) => {
                  const activeShiftNow = getCurrentTransportationShift();
                  if (nextShift !== activeShiftNow) return;
                  setOverviewShift(nextShift);
                  setDailySubMenu('kendaraan-operasional');
                  setOperationalCategory('Mobil');
                  setChecklistCadence('Harian');
                  if (selectedChecklistVehicle && selectedChecklistVehicle.category !== 'Mobil') {
                    onSelectChecklistVehicle?.(null);
                  }
                  onNavigate('dashboard-operational-checklist');
                }}
                onOpenChecklist={() => {
                  setDailySubMenu('kendaraan-operasional');
                  setOperationalCategory('Mobil');
                  setChecklistCadence('Harian');
                  onNavigate('dashboard-operational-checklist');
                }}
              />
            )}

            {/* ==================== BARIS 2: FACILITY TOUR MONITORING (KIRI) | MONTHLY WORK PROGRAM (KANAN) ==================== */}
            {(showFacilityTourCard || showWorkProgramCard) && (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch">
                {/* [KIRI] FACILITY TOUR MONITORING */}
                {showFacilityTourCard && (
                  <section
                    className={`glass-raised rounded-2xl p-5 flex flex-col justify-between gap-4 border ${
                      hasOverdueTours
                        ? 'border-[#FF0000]/45 dark:border-red-700/70'
                        : 'border-white/90 dark:border-sky-400/20'
                    }`}
                  >
                    <div className="space-y-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              hasOverdueTours
                                ? 'bg-[#FF0000]/12 text-[#FF0000]'
                                : 'bg-[#0077B6]/12 text-[#0077B6] dark:text-sky-300'
                            }`}
                          >
                            <ClipboardCheck className="w-5 h-5" />
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                              Facility Tour Monitoring
                            </h3>
                            <div className="text-lg font-bold font-mono tabular-nums text-[#0077B6] dark:text-sky-300 leading-tight mt-0.5">
                              {facilityTours.activeItems.length} Temuan Aktif
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {canCreateTour && (
                            <button
                              type="button"
                              onClick={openTourModal}
                              className="btn-fresh inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Catat
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onNavigate('dashboard-facility-tour')}
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#0077B6] dark:text-sky-400 hover:underline whitespace-nowrap"
                          >
                            Detail
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {hasOverdueTours && (
                        <div className="rounded-xl bg-[#FF0000]/10 border border-[#FF0000]/40 px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-[#FF0000] dark:text-red-300 font-semibold">
                          <span className="flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            Notifikasi Due Date: {overdueTourItems.length} temuan melewati batas waktu!
                          </span>
                          <span className="font-mono tabular-nums shrink-0">{overdueTourItems[0]?.dueDate}</span>
                        </div>
                      )}

                      <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                        {sortedActiveTours.length === 0 ? (
                          <div className="rounded-xl glass-sunken py-8 px-4 text-center space-y-1">
                            <CheckCircle2 className="w-5 h-5 text-[#00A859] mx-auto" />
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                              Seluruh temuan Facility Tour telah selesai &amp; diarsipkan.
                            </div>
                          </div>
                        ) : (
                          sortedActiveTours.map((item) => {
                            const isOverdue = Boolean(item.dueDate && diffDaysFromDate(item.dueDate, new Date()) < 0);
                            return (
                              <div
                                key={item.id}
                                className={`rounded-xl px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border ${
                                  isOverdue
                                    ? 'bg-red-50/85 dark:bg-red-950/30 border-[#FF0000]/40'
                                    : 'glass-sunken border-white/75 dark:border-slate-700/60'
                                }`}
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`text-[10px] font-mono font-bold ${
                                        isOverdue ? 'text-[#FF0000]' : 'text-[#0077B6] dark:text-sky-400'
                                      }`}
                                    >
                                      {item.tourCode}
                                    </span>
                                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                      {item.findingTitle}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                                    <span>{item.area}</span>
                                    <span>·</span>
                                    <span>{item.responsibleUnit || item.divisionScope}</span>
                                    <span>·</span>
                                    <span
                                      className={`font-mono font-semibold ${
                                        isOverdue ? 'text-[#FF0000]' : 'text-[#0077B6] dark:text-sky-300'
                                      }`}
                                    >
                                      Due: {item.dueDate}
                                    </span>
                                  </div>
                                </div>

                                <div className="shrink-0">
                                  {canManageTourStatus ? (
                                    <select
                                      aria-label={`Ubah status ${item.tourCode}`}
                                      disabled={busyId === item.id}
                                      value={item.status ?? 'Temuan Baru'}
                                      onChange={(e) =>
                                        handleUpdateTourStatus(
                                          item,
                                          e.target.value as 'Temuan Baru' | 'Dalam Proses' | 'Selesai',
                                        )
                                      }
                                      className="px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-[#0077B6]/30 text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                                    >
                                      <option value="Temuan Baru">Temuan Baru</option>
                                      <option value="Dalam Proses">Sedang Pengerjaan</option>
                                      <option value="Selesai">Selesai</option>
                                    </select>
                                  ) : (
                                    <span className="text-[11px] font-semibold text-[#0077B6] dark:text-sky-300">
                                      {item.status === 'Dalam Proses' ? 'Sedang Pengerjaan' : item.status}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Status &ldquo;Selesai&rdquo; otomatis diarsipkan ke database bagian terkait.</span>
                      <span className="font-mono font-semibold text-[#00A859] shrink-0">
                        {facilityTours.completedCount} Selesai
                      </span>
                    </div>
                  </section>
                )}

                {/* [KANAN] MONTHLY WORK PROGRAM */}
                {showWorkProgramCard && (
                  <section className="glass-raised rounded-2xl p-5 flex flex-col justify-between gap-4 border border-white/90 dark:border-sky-400/20">
                    <div className="space-y-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="w-10 h-10 rounded-xl bg-[#00A859]/14 text-[#00A859] dark:text-emerald-300 flex items-center justify-center shrink-0">
                            <Bell className="w-5 h-5" />
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                              Monthly Work Program
                            </h3>
                            <div className="text-lg font-bold font-mono tabular-nums text-[#0077B6] dark:text-sky-300 leading-tight mt-0.5">
                              {workPrograms.activeItems.length} Program Aktif
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {canCreateProg && (
                            <button
                              type="button"
                              onClick={() => {
                                setProgDivision(fixedDivision || progDivision);
                                setProgPeriod('current');
                                setProgModalOpen(true);
                              }}
                              className="btn-ocean inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Input
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onNavigate('dashboard-work-program')}
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#0077B6] dark:text-sky-400 hover:underline whitespace-nowrap"
                          >
                            Kelola
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Notifikasi Pengingat H-7 Sebelum Bulan Berikutnya Tiba */}
                      {(workPrograms.isH7Window || workPrograms.nextMonthItems.length > 0) && (
                        <div
                          className={`rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] border ${
                            workPrograms.isH7Window
                              ? 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-300/90 text-amber-800 dark:text-amber-200 font-semibold'
                              : 'bg-[#0077B6]/8 dark:bg-sky-950/30 border-[#0077B6]/25 text-[#0077B6] dark:text-sky-300 font-semibold'
                          }`}
                        >
                          <span className="flex items-center gap-1.5">
                            <Bell className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {nextMonthLabel}: {workPrograms.nextMonthItems.length} Program{' '}
                              <span className="font-mono font-bold">[Mendekati Batas Waktu]</span>
                            </span>
                          </span>
                          <span className="font-mono text-[10px] font-bold">
                            H-{workPrograms.daysToNextMonth}
                          </span>
                        </div>
                      )}

                      <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                        {workPrograms.activeItems.length === 0 ? (
                          <div className="rounded-xl glass-sunken py-8 px-4 text-center space-y-2 border border-dashed border-[#0077B6]/30">
                            <Sparkles className="w-5 h-5 text-[#00A859] mx-auto" />
                            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                              Daftar Program Kerja Bulan Berjalan Kosong · Siap Input
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Belum ada program kerja aktif untuk {formatIndonesianMonthYear(workPrograms.currentMonth)}.
                            </p>
                            {canCreateProg && (
                              <button
                                type="button"
                                onClick={() => {
                                  setProgDivision(fixedDivision || progDivision);
                                  setProgPeriod('current');
                                  setProgModalOpen(true);
                                }}
                                className="btn-fresh inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Tambah Program Kerja
                              </button>
                            )}
                          </div>
                        ) : (
                          workPrograms.activeItems.map((prog) => (
                            <div
                              key={prog.id}
                              className="rounded-xl glass-sunken px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border border-white/75 dark:border-slate-700/60"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  <span className="font-mono text-[#0077B6] dark:text-sky-400 mr-1.5">
                                    {prog.programCode}
                                  </span>
                                  {prog.title}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {prog.divisionScope} · Target{' '}
                                  <span className="font-mono">{prog.targetDate}</span>
                                </div>
                              </div>

                              <div className="shrink-0">
                                {canUpdateProg ? (
                                  <select
                                    aria-label={`Status program ${prog.programCode}`}
                                    disabled={busyId === prog.id}
                                    value={prog.status ?? 'Belum Mulai'}
                                    onChange={(e) =>
                                      handleUpdateProgramStatus(
                                        prog,
                                        e.target.value as 'Belum Mulai' | 'Berjalan' | 'Selesai',
                                      )
                                    }
                                    className="px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-[#00A859]/35 text-[11px] font-semibold text-slate-800 dark:text-slate-100"
                                  >
                                    <option value="Belum Mulai">Belum Pengerjaan</option>
                                    <option value="Berjalan">Sedang Pengerjaan</option>
                                    <option value="Selesai">Selesai</option>
                                  </select>
                                ) : (
                                  <span className="text-[11px] font-semibold text-[#00A859]">
                                    {prog.status === 'Belum Mulai'
                                      ? 'Belum Pengerjaan'
                                      : prog.status === 'Berjalan'
                                        ? 'Sedang Pengerjaan'
                                        : prog.status}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Program berstatus &ldquo;Selesai&rdquo; otomatis hilang dari tampilan depan.</span>
                      <span className="font-mono font-semibold text-[#00A859] shrink-0">
                        {workPrograms.completedCount} Selesai
                      </span>
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* ==================== BARIS 3: KARTU RINGKAS (MONTHLY RISK REGISTER · MEETING ROOM UTILIZATION · BUDGET MONITORING) ==================== */}
            {(showRiskCard || showMeetingRoomCard || showBudgetCard) && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
                {/* 1. MONTHLY RISK REGISTER (RINGKAS) */}
                {showRiskCard && (
                  <button
                    type="button"
                    onClick={() => onNavigate('dashboard-risk-register')}
                    className="text-left rounded-2xl glass-raised glass-raised-interactive p-5 flex flex-col justify-between gap-4 border border-white/90 dark:border-sky-400/20 group"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#0077B6]/14 text-[#0077B6] dark:text-sky-300 flex items-center justify-center shrink-0">
                          <ShieldAlert className="w-5 h-5" />
                        </div>
                        <span className="text-[11px] font-bold text-[#0077B6] dark:text-sky-400 inline-flex items-center gap-1 group-hover:underline whitespace-nowrap shrink-0">
                          Tinjau Mitigasi
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                            Monthly Risk Register
                          </span>
                          <span className="px-1.5 py-0.5 rounded-md bg-[#00A859]/15 text-[#00A859] text-[10px] font-mono font-bold">
                            FMSGA
                          </span>
                        </div>
                        <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                          {riskRegister.length} Risiko
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          {highRiskCount} Kritis/Tinggi · {openRiskCount} Mitigasi · {controlledRiskCount} Terkendali
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                      {riskRegister[0]
                        ? `${riskRegister[0].riskCode} · ${riskRegister[0].riskTitle}`
                        : 'Terintegrasi FMSGA · Belum ada risiko aktif'}
                    </div>
                  </button>
                )}

                {/* 2. MEETING ROOM UTILIZATION (RINGKAS) */}
                {showMeetingRoomCard && (
                  <button
                    type="button"
                    onClick={() => onNavigate('dashboard-meeting-room')}
                    className="text-left rounded-2xl glass-raised glass-raised-interactive p-5 flex flex-col justify-between gap-4 border border-white/90 dark:border-sky-400/20 group"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#0077B6]/14 text-[#0077B6] dark:text-sky-300 flex items-center justify-center shrink-0">
                          <DoorOpen className="w-5 h-5" />
                        </div>
                        <span className="text-[11px] font-bold text-[#0077B6] dark:text-sky-400 inline-flex items-center gap-1 group-hover:underline whitespace-nowrap shrink-0">
                          Jadwal &amp; Booking
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>

                      <div>
                        <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          Meeting Room Utilization
                        </div>
                        <div className="text-2xl font-bold font-mono tabular-nums text-[#00A859] dark:text-emerald-400 mt-1">
                          {availableRoomCount}/{totalRoomCount} Tersedia
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                          Terpakai: {usedRoomCount} Ruangan | Tersedia: {availableRoomCount} Ruangan
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                      Jadwal &amp; Ketersediaan Ruang Meeting Harian ({meetingRooms.selectedDate})
                    </div>
                  </button>
                )}

                {/* 3. BUDGET MONITORING (RINGKAS) */}
                {showBudgetCard && (
                  <button
                    type="button"
                    onClick={() => onNavigate('dashboard-budget-monitoring')}
                    className="text-left rounded-2xl glass-raised glass-raised-interactive p-5 flex flex-col justify-between gap-4 border border-white/90 dark:border-sky-400/20 group"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#00A859]/14 text-[#00A859] dark:text-emerald-300 flex items-center justify-center shrink-0">
                          <Wallet className="w-5 h-5" />
                        </div>
                        <span className="text-[11px] font-bold text-[#0077B6] dark:text-sky-400 inline-flex items-center gap-1 group-hover:underline whitespace-nowrap shrink-0">
                          Grafik Budget
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>

                      <div>
                        <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          Budget Monitoring
                        </div>
                        <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                          {budgetMonitoring.utilizationRate}% Terpakai
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                          Budget {formatShortIdr(budgetMonitoring.totalBudget)} · Actual {formatShortIdr(budgetMonitoring.totalActual)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 pt-3 border-t border-slate-200/70 dark:border-slate-800">
                      <div className="h-1.5 rounded-full glass-sunken overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#0077B6] to-[#00A859]"
                          style={{ width: `${Math.min(100, Math.max(0, budgetMonitoring.utilizationRate))}%` }}
                        />
                      </div>
                      <div className="text-[11px] font-semibold text-[#00A859] font-mono tabular-nums truncate">
                        Sisa anggaran: {formatShortIdr(budgetMonitoring.remainingBudget)}
                      </div>
                    </div>
                  </button>
                )}
              </div>
            )}

            {/* ==================== BARIS 4: KARTU WARNING LIST (NOTIFIKASI DRIVER & TRANSPORT) ==================== */}
            {showWarningListCard && (() => {
              const warningItems = safeData.warningList ?? [];
              const criticalCount = warningItems.filter((w) => w.severity === 'critical').length;
              return (
                <section
                  data-testid="dashboard-warning-list-card"
                  className={`glass-raised rounded-2xl p-5 space-y-4 border ${
                    warningItems.length > 0
                      ? 'border-rose-300/75 dark:border-rose-500/35'
                      : 'border-white/90 dark:border-sky-400/20'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border backdrop-blur-md bg-rose-500/12 text-[#DC2626] dark:text-rose-300 border-rose-400/30">
                        <AlertTriangle className="w-5 h-5" />
                      </div>
                      <div className="flex items-center">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-[#0B2C5F] dark:text-white tracking-tight">
                            Warning List
                          </h3>
                          {warningItems.length > 0 && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/15 text-[#DC2626] dark:text-rose-300 border border-rose-400/30 font-mono">
                              {warningItems.length} Notifikasi Aktif{criticalCount > 0 ? ` · ${criticalCount} Kritis` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {warningItems.length === 0 ? (
                    <div className="min-h-[110px] rounded-xl glass-sunken border border-white/75 dark:border-slate-700/60 flex items-center justify-center px-4">
                      <span className="text-xs text-slate-400 dark:text-slate-500">
                        Belum ada peringatan aktif — seluruh pekerjaan operasional &amp; formulir logbook telah terlaksana lengkap sesuai standar.
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                      {warningItems.map((warn) => {
                        const isCritical = warn.severity === 'critical';
                        return (
                          <button
                            key={warn.id}
                            type="button"
                            onClick={() => onNavigate(warn.targetMenu)}
                            className={`w-full text-left rounded-xl p-3.5 border transition-all hover:brightness-[1.03] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                              isCritical
                                ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-300/75 dark:border-rose-700/50'
                                : 'bg-amber-50/80 dark:bg-amber-950/25 border-amber-300/75 dark:border-amber-700/50'
                            }`}
                          >
                            <div className="min-w-0 flex items-start gap-2.5">
                              <AlertTriangle
                                className={`w-4 h-4 mt-0.5 shrink-0 ${
                                  isCritical ? 'text-[#DC2626] dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'
                                }`}
                              />
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/85 dark:bg-slate-900/70 text-[#0D3B7A] dark:text-sky-300 border border-slate-200/80 dark:border-slate-700">
                                    {warn.category}
                                  </span>
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                      isCritical
                                        ? 'bg-rose-600 text-white'
                                        : 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                                    }`}
                                  >
                                    {warn.ruleLabel}
                                  </span>
                                </div>
                                <div className="text-xs font-bold text-slate-900 dark:text-white">
                                  {warn.title}
                                </div>
                                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                                  {warn.detail}
                                </div>
                              </div>
                            </div>
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1D63B8] dark:text-sky-300 whitespace-nowrap shrink-0">
                              Tindak Lanjuti
                              <ArrowRight className="w-3.5 h-3.5" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })()}
          </div>
        );
      })()}

      {/* Modal: Viewer Foto Bukti & Tanda Tangan Facility Tour */}
      {viewingEvidence && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 p-5 space-y-4 my-auto">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-mono font-bold text-[#0077B6] dark:text-sky-400">
                  {viewingEvidence.tourCode}
                </div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {viewingEvidence.title}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Tutup lampiran bukti"
                onClick={() => setViewingEvidence(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {viewingEvidence.photos.length > 0 && (
              <div className={`grid gap-3 ${viewingEvidence.photos.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                {viewingEvidence.photos.map((photo, idx) => (
                  <div key={`${photo.fileName}-${idx}`} className="glass-sunken rounded-xl p-2 space-y-1.5">
                    <div className="rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-900 flex items-center justify-center max-h-64">
                      <img
                        src={photo.dataUrl}
                        alt={`Bukti foto ${idx + 1} ${viewingEvidence.tourCode}`}
                        className="max-h-60 w-auto object-contain"
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate px-1">{photo.fileName}</p>
                  </div>
                ))}
              </div>
            )}

            {viewingEvidence.signatureData && (
              <div className="glass-sunken rounded-xl p-3 space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <PenTool className="w-3.5 h-3.5 text-[#0077B6]" />
                  Tanda Tangan Digital
                </div>
                <div className="rounded-lg bg-white p-2 inline-block border border-slate-200">
                  <img
                    src={viewingEvidence.signatureData}
                    alt={`Tanda tangan ${viewingEvidence.tourCode}`}
                    className="h-24 w-auto object-contain"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Catat Temuan Facility Tour (Dropdown Lokasi & Penanggung Jawab, tanpa PIC & TTD Digital) */}
      {tourModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreateTour}
            className="w-full max-w-lg rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 p-5 space-y-3.5 my-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Catat Temuan Facility Tour</h3>
              <button type="button" onClick={resetTourModalState} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">1. Lokasi Temuan</label>
                <select
                  required
                  value={tourArea ?? ''}
                  onChange={(e) => setTourArea(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
                >
                  <option value="">— Pilih Lokasi Temuan —</option>
                  {FACILITY_TOUR_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">2. Penanggung Jawab</label>
                <select
                  required
                  value={tourResponsibleUnit || defaultResponsibleUnit}
                  disabled={roleCode !== 'SUPER_ADMIN' && responsibleUnitOptions.length <= 1}
                  onChange={(e) => setTourResponsibleUnit(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
                >
                  {responsibleUnitOptions.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">3. Due Date</label>
              <input
                type="date"
                required
                value={tourDueDate ?? ''}
                onChange={(e) => setTourDueDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl glass-sunken text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">4. Uraian Temuan Pekerjaan</label>
              <textarea
                rows={3}
                required
                value={tourFinding ?? ''}
                onChange={(e) => setTourFinding(e.target.value)}
                placeholder="Deskripsikan kondisi temuan secara rinci..."
                className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">
                5. Foto Bukti Temuan Pekerjaan (Maximal 2MB)
              </label>
              {tourPhotos.length > 0 && (
                <div className="grid grid-cols-2 gap-2 mb-2">
                  {tourPhotos.map((ph, idx) => (
                    <div key={`${ph.attachmentId}-${idx}`} className="glass-sunken rounded-xl p-2 space-y-1.5">
                      <img
                        src={ph.previewUrl}
                        alt={`Pratinjau foto ${idx + 1}`}
                        className="w-full h-24 object-cover rounded-lg"
                      />
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <span className="truncate font-medium text-slate-700 dark:text-slate-300">{ph.fileName}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setTourPhotos((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="inline-flex items-center gap-0.5 text-red-600 hover:underline font-semibold shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                          Hapus
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {tourPhotos.length < 2 && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label
                      className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-[#1D63B8]/50 glass-sunken hover:border-[#1D63B8] hover:bg-[#1D63B8]/5 text-xs font-semibold text-[#0D3B7A] dark:text-sky-300 transition-colors ${
                        tourPhotoUploading ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
                      }`}
                    >
                      <ImageIcon className="w-4 h-4 text-[#1D63B8] dark:text-sky-400 shrink-0" />
                      <span className="truncate">
                        {tourPhotoUploading
                          ? 'Mengompresi...'
                          : `Pilih dari Galeri (${tourPhotos.length}/2)`}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={tourPhotoUploading}
                        onChange={handleSelectTourPhoto}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      disabled={tourPhotoUploading}
                      onClick={() => setTourCameraOpen(true)}
                      className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-gradient-to-r from-[#0D3B7A] via-[#1D63B8] to-[#16803C] hover:brightness-105 text-white text-xs font-semibold shadow-sm transition-all cursor-pointer disabled:opacity-50"
                    >
                      <Camera className="w-4 h-4 shrink-0" />
                      <span className="truncate">Ambil Foto Kamera</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Auto-compress aktif untuk galeri &amp; kamera langsung · Maksimal 2 foto (masing-masing maks. 2 MB).
                  </p>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">6. Action Plan</label>
              <textarea
                rows={3}
                value={tourFollowUp ?? ''}
                onChange={(e) => setTourFollowUp(e.target.value)}
                placeholder="Rencana perbaikan & tindak lanjut penyelesaian..."
                className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={resetTourModalState}
                className="px-3.5 py-2 rounded-xl glass-raised text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === 'create-tour' || tourPhotoUploading}
                className="btn-ocean px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Simpan Temuan
              </button>
            </div>
          </form>
        </div>
      )}

      {tourCameraOpen && (
        <Suspense fallback={null}>
          <CameraCaptureModal
            open={tourCameraOpen}
            title="Ambil Foto Bukti Temuan Facility Tour"
            subtitle="Kamera terintegrasi dengan auto-compress otomatis (maks. 2 MB)."
            filePrefix="facility_tour"
            onClose={() => setTourCameraOpen(false)}
            onCapture={handleCaptureTourCameraPhoto}
          />
        </Suspense>
      )}

      {/* Modal: Tambah Template Checklist (Weekly / Monthly / Daily) */}
      {templateModalCadence && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreateTemplateChecklist}
            className="w-full max-w-lg rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 p-5 space-y-3.5 my-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Tambah Template {CADENCE_LABELS[templateModalCadence]}
              </h3>
              <button
                type="button"
                onClick={() => setTemplateModalCadence(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Judul Checklist</label>
                <input
                  type="text"
                  required
                  value={templateTitle ?? ''}
                  onChange={(e) => setTemplateTitle(e.target.value)}
                  placeholder={`Contoh: Checklist ${CADENCE_LABELS[templateModalCadence]} Kebersihan`}
                  className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Bagian</label>
                <select
                  value={fixedDivision || templateDivision}
                  disabled={roleCode !== 'SUPER_ADMIN' && Boolean(fixedDivision)}
                  onChange={(e) => setTemplateDivision(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
                >
                  {DIVISION_OPTIONS.map((div) => (
                    <option key={div} value={div}>
                      {div}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">PIC</label>
                <input
                  type="text"
                  required
                  value={templatePic ?? ''}
                  onChange={(e) => setTemplatePic(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tanggal Target</label>
                <input
                  type="date"
                  required
                  value={templateDueDate ?? ''}
                  onChange={(e) => setTemplateDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl glass-sunken text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold">Poin Pemeriksaan ({templateItems.length})</label>
              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                {templateItems.map((pt, idx) => (
                  <div
                    key={`tpl-pt-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl glass-sunken text-xs"
                  >
                    <span className="truncate">{pt.item}</span>
                    <button
                      type="button"
                      onClick={() => setTemplateItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[11px] text-red-600 hover:underline shrink-0"
                    >
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={templateCustomPoint ?? ''}
                  onChange={(e) => setTemplateCustomPoint(e.target.value)}
                  placeholder="Tulis poin pemeriksaan baru..."
                  className="flex-1 px-3 py-1.5 rounded-xl glass-sunken text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!templateCustomPoint.trim()) return;
                    setTemplateItems((prev) => [...prev, { item: templateCustomPoint.trim(), checked: false }]);
                    setTemplateCustomPoint('');
                  }}
                  className="px-3 py-1.5 rounded-xl glass-raised text-xs font-semibold"
                >
                  + Poin
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTemplateModalCadence(null)}
                className="px-3.5 py-2 rounded-xl glass-raised text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === 'create-template-chk' || templateItems.length === 0}
                className="btn-ocean px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Simpan Template
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Tambah Program Kerja */}
      {progModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreateWorkProgram}
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Tambah Program Kerja Bulanan</h3>
              <button type="button" onClick={() => setProgModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Nama Program Kerja</label>
              <input
                type="text"
                required
                value={progTitle}
                onChange={(e) => setProgTitle(e.target.value)}
                placeholder="Contoh: Kalibrasi CCTV & Access Door Zona IGD"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Periode Bulan</label>
                <select
                  value={progPeriod}
                  onChange={(e) => setProgPeriod(e.target.value as 'current' | 'next')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                >
                  <option value="current">Bulan Berjalan ({workPrograms.currentMonth})</option>
                  <option value="next">Bulan Berikutnya ({workPrograms.nextMonth})</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Bagian</label>
                <select
                  value={fixedDivision || progDivision}
                  disabled={roleCode !== 'SUPER_ADMIN' && Boolean(fixedDivision)}
                  onChange={(e) => setProgDivision(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  {DIVISION_OPTIONS.map((div) => (
                    <option key={div} value={div}>
                      {div}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Target Tanggal</label>
              <input
                type="date"
                value={progTargetDate}
                onChange={(e) => setProgTargetDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Catatan</label>
              <input
                type="text"
                value={progNotes}
                onChange={(e) => setProgNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProgModalOpen(false)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === 'create-prog'}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Simpan Program
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Tambah Risiko Bulanan */}
      {riskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreateRisk}
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Catat Risiko Operasional GA</h3>
              <button type="button" onClick={() => setRiskModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Bagian</label>
                <select
                  value={fixedDivision || riskDivision}
                  disabled={roleCode !== 'SUPER_ADMIN' && Boolean(fixedDivision)}
                  onChange={(e) => setRiskDivision(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  {DIVISION_OPTIONS.map((div) => (
                    <option key={div} value={div}>
                      {div}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tingkat Risiko</label>
                <select
                  value={riskLevel}
                  onChange={(e) => setRiskLevel(e.target.value as 'Rendah' | 'Sedang' | 'Tinggi' | 'Kritis')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="Rendah">Rendah</option>
                  <option value="Sedang">Sedang</option>
                  <option value="Tinggi">Tinggi</option>
                  <option value="Kritis">Kritis</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Deskripsi Risiko</label>
              <input
                type="text"
                required
                value={riskTitle}
                onChange={(e) => setRiskTitle(e.target.value)}
                placeholder="Contoh: Keterlambatan angkut limbah B3 medis"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Dampak Potensial</label>
              <input
                type="text"
                value={riskImpact}
                onChange={(e) => setRiskImpact(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Rencana Mitigasi</label>
              <input
                type="text"
                value={riskMitigation}
                onChange={(e) => setRiskMitigation(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Tindak Lanjut</label>
              <input
                type="text"
                value={riskFollowUp}
                onChange={(e) => setRiskFollowUp(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRiskModalOpen(false)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === 'create-risk'}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Simpan Risiko
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Reservasi Slot Ruang Meeting */}
      {bookingSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreateBooking}
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Pesan {bookingSlot.roomName}
              </h3>
              <button type="button" onClick={() => setBookingSlot(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
              Tanggal {meetingRooms.selectedDate} · Slot {bookingSlot.slotLabel}
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Agenda Rapat / Kegiatan</label>
              <input
                type="text"
                required
                value={bookingTitle}
                onChange={(e) => setBookingTitle(e.target.value)}
                placeholder="Contoh: Koordinasi Vendor Parkir & Security"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Penyelenggara / PIC</label>
                <input
                  type="text"
                  value={bookingOrganizer}
                  onChange={(e) => setBookingOrganizer(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Bagian</label>
                <input
                  type="text"
                  disabled={roleCode !== 'SUPER_ADMIN' && Boolean(fixedDivision)}
                  value={fixedDivision || bookingDivision}
                  onChange={(e) => setBookingDivision(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBookingSlot(null)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === 'create-booking'}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Konfirmasi Slot
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Detail Antrean Waiting Meeting Room */}
      {waitingDetailBooking && (() => {
        const detailDate = waitingDetailBooking.bookingDate || meetingRooms.selectedDate;
        const isLive = isMeetingBookingActiveNow(detailDate, waitingDetailBooking.slotLabel, nowTick);
        const todayIso = getLocalIsoDate(nowTick);
        const statusText = isLive
          ? 'Sedang Berlangsung'
          : detailDate === todayIso
            ? 'Menunggu Giliran'
            : 'Terbooking';
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-md rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 border border-white/60 dark:border-slate-700/80 p-5 space-y-4 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#0077B6]/12 text-[#0077B6] dark:bg-sky-500/20 dark:text-sky-300 border border-[#0077B6]/25">
                    {waitingDetailBooking.divisionScope || 'Unit GA'}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-1.5">
                    {waitingDetailBooking.targetRoomName || 'Waiting Meeting Room'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Detail Antrean Pemesanan Ruang Meeting
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWaitingDetailBooking(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl glass-sunken p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Status Antrean</span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                      isLive
                        ? 'bg-red-500/15 text-red-600 dark:text-red-300 border-red-500/30'
                        : detailDate === todayIso
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                          : 'bg-[#00A859]/15 text-[#00A859] dark:text-emerald-300 border-[#00A859]/30'
                    }`}
                  >
                    {statusText}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Tanggal &amp; Jam</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                    {formatSlashDate(detailDate)} · {waitingDetailBooking.slotLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Penyelenggara</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {waitingDetailBooking.organizer || '-'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Bagian / Unit</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {waitingDetailBooking.divisionScope || '-'}
                  </span>
                </div>
                <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                    Catatan Tambahan
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">
                    {waitingDetailBooking.notes?.trim() ? waitingDetailBooking.notes : 'Tidak ada catatan tambahan.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                {canReleaseRoom ? (
                  <button
                    type="button"
                    disabled={busyId === waitingDetailBooking.id}
                    onClick={async () => {
                      const idToDelete = waitingDetailBooking.id;
                      setWaitingDetailBooking(null);
                      await handleReleaseBooking(idToDelete);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/12 text-red-600 dark:text-red-300 border border-red-500/25 text-xs font-bold hover:bg-red-500/20"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Antrean
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => setWaitingDetailBooking(null)}
                  className="btn-ocean px-4 py-2 rounded-xl text-xs font-bold"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
