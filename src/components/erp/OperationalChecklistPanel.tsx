import {
  Bell,
  CalendarClock,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  DoorOpen,
  Image as ImageIcon,
  PenTool,
  Plus,
  ShieldAlert,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import type {
  ChecklistDetailItem,
  ErpDashboardSummary,
  ErpRoleCode,
  FacilityTourPhotoAttachment,
  FacilityTourRecord,
  MonthlyRiskRecord,
  MonthlyWorkProgramRecord,
  OperationalChecklistMonitorRecord,
} from '../../types/erp';
import { erpApi } from '../../utils/erpApi';
import { diffDaysFromDate, formatIdr, formatShortIdr } from '../../utils/erpLogic';
import { FleetOperationalChecklistPanel } from './FleetOperationalChecklistPanel';
import { SignaturePad } from './SignaturePad';
import { VehicleHygieneChecklistPanel } from './VehicleHygieneChecklistPanel';

export type DriverChecklistCategory =
  | 'Ceklist Kendaraan Operasional'
  | 'Ceklist Kendaraan Ambulance'
  | 'Ceklist Kebersihan Kendaraan Operasional'
  | 'Ceklist Kebersihan Ambulance';

export const DRIVER_CHECKLIST_CATEGORIES: Array<{
  key: DriverChecklistCategory;
  label: string;
  subDivision: string;
}> = [
  {
    key: 'Ceklist Kendaraan Operasional',
    label: 'Ceklist Kendaraan Operasional',
    subDivision: 'Armada & Jadwal Driver',
  },
  {
    key: 'Ceklist Kendaraan Ambulance',
    label: 'Ceklist Kendaraan Ambulance',
    subDivision: 'SLA Ambulance',
  },
  {
    key: 'Ceklist Kebersihan Kendaraan Operasional',
    label: 'Ceklist Kebersihan Kendaraan Operasional',
    subDivision: 'Armada & Jadwal Driver',
  },
  {
    key: 'Ceklist Kebersihan Ambulance',
    label: 'Ceklist Kebersihan Ambulance',
    subDivision: 'SLA Ambulance',
  },
];

const DRIVER_CATEGORY_TEMPLATES: Record<DriverChecklistCategory, string[]> = {
  'Ceklist Kendaraan Operasional': [
    'Level Oli Mesin, Air Radiator & Minyak Rem',
    'Tekanan Angin & Kondisi Tapak Ban + Ban Serep',
    'Fungsi Rem Utama, Rem Tangan, Lampu Utama, Sein & Klakson',
    'Ketersediaan BBM >= 50% & Kartu Tol/Parkir Flazz Aktif',
    'Kelengkapan STNK, Buku KIR, Dongkrak & APAR Mini Kabin',
    'Fungsi AC Kabin, Wiper Kaca & Indikator Panel Dashboard',
  ],
  'Ceklist Kendaraan Ambulance': [
    'Mesin, BBM >= 75%, Kondisi Aki Utama/Cadangan & Ban',
    'Tabung Oksigen Sentral & Portable (>= 1500 PSI) + Regulator',
    'Fungsi Lampu Rotator, Sirene Darurat & Radio Komunikasi IGD',
    'Kondisi Brankar/Stretcher, Pengunci Rel & Sabuk Pengaman Pasien',
    'Inverter Listrik Medis 220V, Suction, AED & Tas P3K',
    'Kelengkapan STNK, Buku KIR & APAR Kabin Aktif',
  ],
  'Ceklist Kebersihan Kendaraan Operasional': [
    'Vakum Debu & Pembersihan Karpet Lantai Kabin',
    'Lap & Disinfeksi Setir, Tuas Transmisi, Dashboard & Handle Pintu',
    'Pembersihan Kaca Depan, Kaca Samping & Spion Tanpa Noda',
    'Pengosongan Tempat Sampah Kabin, Bagasi & Pengharum Netral',
    'Pencucian Eksterior Bodi, Bumper & Velg Kendaraan',
  ],
  'Ceklist Kebersihan Ambulance': [
    'Disinfeksi Lantai, Dinding & Plafon Kompartemen Medis',
    'Sterilisasi Matras Brankar, Pegangan Tangan & Permukaan Alat',
    'Penggantian Linen/Sprei & Sarung Bantal Brankar Bersih',
    'Pengosongan & Ganti Kantong Limbah Medis Infeksius Kuning',
    'Isi Ulang Hand Sanitizer Dinding & Tisu Antiseptik Kabin',
    'Kebersihan Kabin Pengemudi, Kaca Pembatas & Eksterior',
  ],
};

const DIVISION_TEMPLATE_ITEMS: Record<string, string[]> = {
  'Pengelolaan Kamar Jenazah (Mortuary)': [
    'Kalibrasi & pengecekan suhu Chiller 4-Kompartemen (2-4°C)',
    'Kelengkapan APD petugas (Masker N95, Coverall, Handscoon, Boot)',
    'Ketersediaan cairan disinfektan klorin & kantong jenazah',
    'Kebersihan ruang transit, meja pemulasaraan & saluran pembuangan',
  ],
  'Aset Non Medis': [
    'Verifikasi stiker QR Code aset terbaca & sesuai lokasi',
    'Audit fisik aset mutasi antar unit kerja',
    'Pengecekan kondisi peralatan penunjang non-medis & jadwal servis',
    'Pembaruan status aset rusak atau usulan penghapusan',
  ],
  'Pengelolaan Parkir': [
    'Rekonsiliasi transaksi tunai vs non-tunai (QRIS/Flazz) gate parkir',
    'Audit saldo kartu operasional & kartu member dokter/karyawan',
    'Verifikasi bukti paraf PIC pada log free parkir tamu RS',
    'Pengecekan kondisi palang otomatis, kamera LPR & printer struk',
  ],
  SLA: [
    'Rekap pencapaian waktu respon SLA layanan operasional GA',
    'Verifikasi tindak lanjut temuan Daily & Weekly Inspection',
    'Audit kelengkapan dokumentasi penyelesaian tiket unit RS',
  ],
  Perizinan: [
    'Monitoring alarm masa berlaku izin H-90, H-60 dan H-30',
    'Verifikasi progres pengurusan perpanjangan izin K3, Genset & TPS B3',
    'Kelengkapan arsip digital dokumen SLF, Damkar & lingkungan',
  ],
  Budget: [
    'Verifikasi bukti invoice vendor & kelengkapan realisasi anggaran',
    'Peninjauan sisa pagu alokasi rutin per bagian GA',
    'Audit antrean pengajuan RAB perbaikan & pengadaan sarana',
  ],
  Security: [
    'Pengecekan kunci & akses pintu darurat seluruh lantai',
    'Pemeriksaan log buku visitor VIP, vendor & peminjaman kartu tamu',
    'Verifikasi status kamera CCTV non-terintegrasi & HT jaga',
    'Patroli area parkir Basement B1-B2 dan perimeter luar RS',
  ],
  'Cleaning Service': [
    'Kebersihan lantai & disinfeksi area high-touch (Lobby, IGD, Lift)',
    'Pengisian ulang hand soap, tisu & pewangi toilet poliklinik',
    'Pengangkutan sampah medis & domestik sesuai jadwal shift',
    'Kelengkapan troli cleaning & pemasangan wet floor sign',
  ],
  'Linen & Laundry': [
    'Pengecekan suhu (18-22°C) & kelembaban (45-60% RH) storage linen',
    'Pemisahan rak linen bersih, retur & linen infeksius',
    'Verifikasi jadwal pencucian gorden & stok linen ruang perawatan',
    'Pencatatan linen rusak / aphkir untuk pengajuan penggantian',
  ],
  Hygiene: [
    'Pengecekan manifest & penimbangan limbah B3 medis di TPS',
    'Inspeksi perangkap hama (Pest Control) area gizi, taman & gudang',
    'Pengujian kadar klorin sisa & kejernihan air bersih reservoir',
    'Verifikasi jadwal swab mikrobiologi & uji kualitas udara ruangan',
  ],
};

const CADENCE_LABELS: Record<'Harian' | 'Mingguan' | 'Bulanan', string> = {
  Harian: 'Daily',
  Mingguan: 'Weekly',
  Bulanan: 'Monthly',
};

const ALLOWED_PHOTO_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

type MonitoringTab = 'checklist' | 'facility-tour' | 'work-program' | 'risk-register' | 'budget-room';

interface OperationalChecklistPanelProps {
  token: string;
  userName: string;
  divisionScope: string;
  subDivisionScope?: string;
  roleCode?: ErpRoleCode;
  canEdit?: boolean;
  canCreate?: boolean;
  title?: string;
  subtitle?: string;
  showDriverCategories?: boolean;
  vehicleOptions?: Array<{ plateNumber: string; name: string; vehicleType: string }>;
  onChanged?: () => void | Promise<void>;
}

export function OperationalChecklistPanel({
  token,
  userName,
  divisionScope,
  subDivisionScope = '',
  roleCode,
  canEdit = true,
  canCreate = true,
  title,
  subtitle,
  showDriverCategories = false,
  vehicleOptions = [],
  onChanged,
}: OperationalChecklistPanelProps) {
  const isDriver = showDriverCategories || divisionScope === 'Driver & Transport';
  const canManageStatus = canEdit && roleCode !== 'USER' && roleCode !== 'VIEWER';

  const [activeMonitoringTab, setActiveMonitoringTab] = useState<MonitoringTab>('checklist');
  const [items, setItems] = useState<OperationalChecklistMonitorRecord[]>([]);
  const [dashSummary, setDashSummary] = useState<ErpDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cadenceFilter, setCadenceFilter] = useState<'Semua' | 'Harian' | 'Mingguan' | 'Bulanan'>(
    isDriver ? 'Harian' : 'Semua',
  );
  const [driverCategory, setDriverCategory] = useState<'Semua' | DriverChecklistCategory>('Semua');
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});

  // Create/Fill New Checklist Modal
  const [formOpen, setFormOpen] = useState(false);
  const [newCadence, setNewCadence] = useState<'Harian' | 'Mingguan' | 'Bulanan'>('Harian');
  const [newDriverCat, setNewDriverCat] = useState<DriverChecklistCategory>('Ceklist Kendaraan Operasional');
  const [newPlate, setNewPlate] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newPic, setNewPic] = useState(userName ?? '');
  const [newDueDate, setNewDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newChecklistItems, setNewChecklistItems] = useState<ChecklistDetailItem[]>([]);
  const [customPointText, setCustomPointText] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  // Facility Tour Modal (7 fields, blank reset every open) + Evidence Viewer
  const [tourModalOpen, setTourModalOpen] = useState(false);
  const [tourArea, setTourArea] = useState('');
  const [tourPic, setTourPic] = useState('');
  const [tourFinding, setTourFinding] = useState('');
  const [tourDueDate, setTourDueDate] = useState('');
  const [tourFollowUp, setTourFollowUp] = useState('');
  const [tourPhotos, setTourPhotos] = useState<
    Array<{ attachmentId: string; fileName: string; previewUrl: string }>
  >([]);
  const [tourSignature, setTourSignature] = useState<string | null>(null);
  const [tourPhotoUploading, setTourPhotoUploading] = useState(false);
  const [viewingEvidence, setViewingEvidence] = useState<{
    title: string;
    tourCode: string;
    photos: Array<{ fileName: string; dataUrl: string }>;
    signatureData?: string | null;
  } | null>(null);

  // Work Program Modal
  const [progModalOpen, setProgModalOpen] = useState(false);
  const [progTitle, setProgTitle] = useState('');
  const [progPeriod, setProgPeriod] = useState<'current' | 'next'>('current');
  const [progTargetDate, setProgTargetDate] = useState('');
  const [progNotes, setProgNotes] = useState('');

  // Risk Register Modal
  const [riskModalOpen, setRiskModalOpen] = useState(false);
  const [riskTitle, setRiskTitle] = useState('');
  const [riskLevel, setRiskLevel] = useState<'Rendah' | 'Sedang' | 'Tinggi' | 'Kritis'>('Sedang');
  const [riskImpact, setRiskImpact] = useState('');
  const [riskMitigation, setRiskMitigation] = useState('');
  const [riskFollowUp, setRiskFollowUp] = useState('');

  // Meeting Room Date & Booking
  const [meetingDate, setMeetingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [bookingSlot, setBookingSlot] = useState<{ roomId: string; roomName: string; slotLabel: string } | null>(null);
  const [bookingTitle, setBookingTitle] = useState('');
  const [bookingOrganizer, setBookingOrganizer] = useState(userName ?? '');
  const [bookingNotes, setBookingNotes] = useState('');

  const load = useCallback(
    async (targetMeetingDate?: string) => {
      setLoading(true);
      setError(null);
      try {
        const [chkRes, dashRes] = await Promise.all([
          erpApi.getOperationalChecklists(token, divisionScope),
          erpApi.getDashboard(token, undefined, undefined, targetMeetingDate ?? meetingDate),
        ]);
        setItems(chkRes.items);
        setDashSummary(dashRes);
        setExpandedMap((prev) => {
          if (Object.keys(prev).length > 0) return prev;
          const init: Record<string, boolean> = {};
          chkRes.items.slice(0, 2).forEach((row) => {
            init[row.id] = true;
          });
          return init;
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memuat monitoring & checklist operasional.');
      } finally {
        setLoading(false);
      }
    },
    [token, divisionScope, meetingDate],
  );

  useEffect(() => {
    load();
  }, [load]);

  const divisionMatches = useCallback(
    (targetDiv: string | null | undefined) => {
      if (!targetDiv) return false;
      return targetDiv.trim().toLowerCase() === divisionScope.trim().toLowerCase();
    },
    [divisionScope],
  );

  const divisionTours = useMemo(
    () =>
      (dashSummary?.facilityTours.activeItems ?? [])
        .filter((t) => divisionMatches(t.divisionScope))
        .sort((a, b) => (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31')),
    [dashSummary, divisionMatches],
  );

  const overdueDivisionTours = useMemo(
    () => divisionTours.filter((t) => t.dueDate && diffDaysFromDate(t.dueDate, new Date()) < 0),
    [divisionTours],
  );

  const divisionWorkPrograms = useMemo(
    () => (dashSummary?.workPrograms.activeItems ?? []).filter((w) => divisionMatches(w.divisionScope)),
    [dashSummary, divisionMatches],
  );

  const divisionNextMonthPrograms = useMemo(
    () => (dashSummary?.workPrograms.nextMonthItems ?? []).filter((w) => divisionMatches(w.divisionScope)),
    [dashSummary, divisionMatches],
  );

  const divisionRisks = useMemo(
    () => (dashSummary?.riskRegister ?? []).filter((r) => divisionMatches(r.divisionScope)),
    [dashSummary, divisionMatches],
  );

  const divisionBudget = useMemo(
    () =>
      (dashSummary?.budgetMonitoring.divisions ?? []).find((b) => divisionMatches(b.divisionName)) ?? null,
    [dashSummary, divisionMatches],
  );

  const applyDriverTemplate = useCallback((category: DriverChecklistCategory, plate: string) => {
    const pts = DRIVER_CATEGORY_TEMPLATES[category] ?? [];
    setNewChecklistItems(
      pts.map((text, idx) => ({
        item: idx === 0 && plate ? `${text} (${plate})` : text,
        checked: true,
      })),
    );
    setNewTitle(plate ? `${category} · ${plate}` : category);
  }, []);

  const openFillModal = (presetCategory?: DriverChecklistCategory) => {
    const today = new Date().toISOString().slice(0, 10);
    setNewDueDate(today);
    setNewPic(userName ?? '');
    setCustomPointText('');

    if (isDriver) {
      const cat = presetCategory ?? (driverCategory !== 'Semua' ? driverCategory : 'Ceklist Kendaraan Operasional');
      setNewCadence('Harian');
      setNewDriverCat(cat);
      const isAmbulance = cat.toLowerCase().includes('ambulance');
      const matchingVeh = vehicleOptions.find((v) =>
        isAmbulance
          ? v.vehicleType.toLowerCase().includes('ambulan')
          : !v.vehicleType.toLowerCase().includes('ambulan'),
      );
      const defaultPlate = matchingVeh?.plateNumber ?? '';
      setNewPlate(defaultPlate);
      applyDriverTemplate(cat, defaultPlate);
    } else {
      const cad: 'Harian' | 'Mingguan' | 'Bulanan' =
        cadenceFilter === 'Mingguan' || cadenceFilter === 'Bulanan' ? cadenceFilter : 'Harian';
      setNewCadence(cad);
      const pts = DIVISION_TEMPLATE_ITEMS[divisionScope] ?? [
        `Pemeriksaan kesiapan area & peralatan ${divisionScope}`,
        `Verifikasi kepatuhan SOP harian/berkala ${divisionScope}`,
        `Pelaporan temuan & tindak lanjut ${divisionScope}`,
      ];
      setNewTitle(`Checklist ${CADENCE_LABELS[cad]} ${divisionScope} (${today})`);
      setNewChecklistItems(pts.map((item) => ({ item, checked: true })));
    }
    setFormOpen(true);
  };

  const handleToggleItem = async (chk: OperationalChecklistMonitorRecord, idx: number) => {
    if (!canEdit || !chk.items || !chk.items[idx]) return;
    setBusyId(chk.id);
    setError(null);
    try {
      const nextItems = chk.items.map((pt, i) => (i === idx ? { ...pt, checked: !pt.checked } : pt));
      await erpApi.updateOperationalChecklist(token, chk.id, { items: nextItems });
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui poin checklist.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkComplete = async (chk: OperationalChecklistMonitorRecord) => {
    if (!canEdit) return;
    setBusyId(chk.id);
    setError(null);
    try {
      await erpApi.updateOperationalChecklist(token, chk.id, { status: 'Selesai' });
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyelesaikan checklist.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || newChecklistItems.length === 0) return;
    setSavingNew(true);
    setError(null);
    try {
      const derivedSubDiv = isDriver
        ? DRIVER_CHECKLIST_CATEGORIES.find((c) => c.key === newDriverCat)?.subDivision ?? 'Armada & Jadwal Driver'
        : subDivisionScope;
      await erpApi.createOperationalChecklist(token, {
        cadence: newCadence,
        divisionScope,
        subDivisionScope: derivedSubDiv,
        title: newTitle.trim(),
        pic: newPic.trim() || userName,
        dueDate: newDueDate,
        items: newChecklistItems,
      });
      setFormOpen(false);
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan isian checklist.');
    } finally {
      setSavingNew(false);
    }
  };

  // Facility Tour handlers (blank reset every open)
  const clearTourFormFields = () => {
    setTourArea('');
    setTourPic('');
    setTourFinding('');
    setTourDueDate('');
    setTourFollowUp('');
    setTourPhotos([]);
    setTourSignature(null);
  };

  const openTourModal = () => {
    clearTourFormFields();
    setError(null);
    setTourModalOpen(true);
  };

  const resetTourModalState = () => {
    setTourModalOpen(false);
    clearTourFormFields();
  };

  const handleSelectTourPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (tourPhotos.length >= 2) {
      setError('Maksimal 2 foto bukti temuan pekerjaan.');
      e.target.value = '';
      return;
    }
    if (!ALLOWED_PHOTO_MIMES.has(file.type.toLowerCase())) {
      setError('Bukti foto harus berformat PNG, JPG/JPEG, atau WEBP.');
      e.target.value = '';
      return;
    }
    if (file.size > 2097152) {
      setError('Ukuran setiap foto bukti maksimal 2 MB.');
      e.target.value = '';
      return;
    }
    setError(null);
    setTourPhotoUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        const dataBase64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : '';
        if (!dataBase64) throw new Error('Gagal membaca berkas foto.');
        const uploaded = await erpApi.uploadAttachment(token, {
          entityType: 'facility_tour',
          fileName: file.name,
          mimeType: file.type,
          dataBase64,
        });
        setTourPhotos((prev) =>
          prev.length >= 2
            ? prev
            : [...prev, { attachmentId: uploaded.id, fileName: uploaded.fileName, previewUrl: result }],
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal mengunggah foto bukti temuan.');
      } finally {
        setTourPhotoUploading(false);
        e.target.value = '';
      }
    };
    reader.onerror = () => {
      setTourPhotoUploading(false);
      setError('Gagal membaca berkas foto dari perangkat.');
      e.target.value = '';
    };
    reader.readAsDataURL(file);
  };

  const handleViewTourEvidence = async (item: FacilityTourRecord) => {
    const refs: FacilityTourPhotoAttachment[] =
      item.photoAttachments && item.photoAttachments.length > 0
        ? item.photoAttachments
        : item.photoAttachmentId
          ? [{ attachmentId: item.photoAttachmentId, fileName: item.photoName || 'Foto Bukti' }]
          : [];
    if (refs.length === 0 && !item.signatureData) return;
    setError(null);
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
      setError(err instanceof Error ? err.message : 'Gagal memuat lampiran bukti temuan.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateTour = async (e: FormEvent) => {
    e.preventDefault();
    setBusyId('create-tour');
    setError(null);
    try {
      await erpApi.createFacilityTour(token, {
        area: tourArea.trim(),
        divisionScope,
        subDivisionScope,
        findingTitle: tourFinding.trim(),
        pic: tourPic.trim() || userName,
        dueDate: tourDueDate,
        followUpAction: tourFollowUp.trim(),
        photoAttachmentId: tourPhotos[0]?.attachmentId ?? null,
        photoName: tourPhotos[0]?.fileName ?? null,
        photoAttachments: tourPhotos.map((p) => ({
          attachmentId: p.attachmentId,
          fileName: p.fileName,
        })),
        signatureData: tourSignature,
      });
      resetTourModalState();
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat temuan Facility Tour.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateTourStatus = async (
    item: FacilityTourRecord,
    status: 'Temuan Baru' | 'Dalam Proses' | 'Selesai',
  ) => {
    setBusyId(item.id);
    setError(null);
    try {
      await erpApi.updateFacilityTour(token, item.id, { status });
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status Facility Tour.');
    } finally {
      setBusyId(null);
    }
  };

  // Work Program handlers
  const handleCreateWorkProgram = async (e: FormEvent) => {
    e.preventDefault();
    const curMonth = dashSummary?.workPrograms.currentMonth ?? new Date().toISOString().slice(0, 7);
    const nextMonth = dashSummary?.workPrograms.nextMonth ?? curMonth;
    const targetMonth = progPeriod === 'next' ? nextMonth : curMonth;
    setBusyId('create-prog');
    setError(null);
    try {
      await erpApi.createWorkProgram(token, {
        title: progTitle,
        divisionScope,
        monthPeriod: targetMonth,
        pic: userName,
        targetDate: progTargetDate || `${targetMonth}-25`,
        notes: progNotes,
      });
      setProgModalOpen(false);
      setProgTitle('');
      setProgTargetDate('');
      setProgNotes('');
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah program kerja.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAdvanceProgram = async (prog: MonthlyWorkProgramRecord, nextPct: number, markDone?: boolean) => {
    setBusyId(prog.id);
    setError(null);
    try {
      await erpApi.updateWorkProgram(token, prog.id, {
        progressPct: markDone ? 100 : Math.min(100, nextPct),
        status: markDone || nextPct >= 100 ? 'Selesai' : 'Berjalan',
      });
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui progres program kerja.');
    } finally {
      setBusyId(null);
    }
  };

  // Risk Register handlers
  const handleCreateRisk = async (e: FormEvent) => {
    e.preventDefault();
    setBusyId('create-risk');
    setError(null);
    try {
      await erpApi.createRisk(token, {
        divisionScope,
        riskTitle,
        riskLevel,
        impact: riskImpact,
        mitigationPlan: riskMitigation,
        followUp: riskFollowUp,
        pic: userName,
      });
      setRiskModalOpen(false);
      setRiskTitle('');
      setRiskImpact('');
      setRiskMitigation('');
      setRiskFollowUp('');
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat risiko.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateRiskStatus = async (
    risk: MonthlyRiskRecord,
    mitigationStatus: 'Terbuka' | 'Dalam Mitigasi' | 'Terkendali',
  ) => {
    setBusyId(risk.id);
    setError(null);
    try {
      await erpApi.updateRisk(token, risk.id, { mitigationStatus });
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status mitigasi risiko.');
    } finally {
      setBusyId(null);
    }
  };

  // Meeting Room Booking handlers
  const handleCreateBooking = async (e: FormEvent) => {
    e.preventDefault();
    if (!bookingSlot) return;
    setBusyId('create-booking');
    setError(null);
    try {
      await erpApi.createMeetingBooking(token, {
        roomId: bookingSlot.roomId,
        bookingDate: dashSummary?.meetingRooms.selectedDate ?? meetingDate,
        slotLabel: bookingSlot.slotLabel,
        title: bookingTitle,
        organizer: bookingOrganizer || userName,
        divisionScope,
        notes: bookingNotes.trim(),
      });
      setBookingSlot(null);
      setBookingTitle('');
      setBookingNotes('');
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memesan slot ruang meeting.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReleaseBooking = async (bookingId: string) => {
    setBusyId(bookingId);
    setError(null);
    try {
      await erpApi.deleteMeetingBooking(token, bookingId);
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal melepaskan slot ruang meeting.');
    } finally {
      setBusyId(null);
    }
  };

  const filteredItems = useMemo(() => {
    return items
      .filter((chk) => (cadenceFilter === 'Semua' ? true : chk.cadence === cadenceFilter))
      .filter((chk) => {
        if (!isDriver || driverCategory === 'Semua') return true;
        return chk.title.startsWith(driverCategory);
      });
  }, [items, cadenceFilter, isDriver, driverCategory]);

  const summaryCounts = useMemo(() => {
    const total = filteredItems.length;
    const done = filteredItems.filter((i) => i.status === 'Selesai').length;
    return { total, done };
  }, [filteredItems]);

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

  const riskLevelColor = (level: string) => {
    if (level === 'Kritis') return 'text-red-800 bg-red-100 dark:text-red-200 dark:bg-red-950/60';
    if (level === 'Tinggi') return 'text-red-700 bg-red-50 dark:text-red-300 dark:bg-red-950/40';
    if (level === 'Sedang') return 'text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-950/40';
    return 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-950/40';
  };

  return (
    <section className="glass-raised rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#0077B6] dark:text-sky-400 shrink-0" />
            {title || `Monitoring & Checklist Operasional · ${divisionScope}`}
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {subtitle ||
              `Terintegrasi langsung untuk bagian ${divisionScope}: Operational Checklist, Facility Tour, Program Kerja, Risk Register & Budget.`}
          </p>
        </div>

        {/* Context-sensitive primary action */}
        <div className="flex flex-wrap items-center gap-2">
          {activeMonitoringTab === 'checklist' && canCreate && (
            <button
              type="button"
              onClick={() => openFillModal()}
              className="btn-ocean inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Isi Checklist Baru
            </button>
          )}
          {activeMonitoringTab === 'facility-tour' && canCreate && (
            <button
              type="button"
              onClick={openTourModal}
              className="btn-ocean inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Catat Temuan
            </button>
          )}
          {activeMonitoringTab === 'work-program' && canCreate && (
            <button
              type="button"
              onClick={() => setProgModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Program Kerja
            </button>
          )}
          {activeMonitoringTab === 'risk-register' && canCreate && (
            <button
              type="button"
              onClick={() => setRiskModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Tambah Risiko
            </button>
          )}
        </div>
      </div>

      {/* Integrated Monitoring Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2.5">
        <button
          type="button"
          onClick={() => setActiveMonitoringTab('checklist')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeMonitoringTab === 'checklist'
              ? 'bg-blue-600 text-white'
              : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
          }`}
        >
          Operational Checklist ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveMonitoringTab('facility-tour')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
            activeMonitoringTab === 'facility-tour'
              ? overdueDivisionTours.length > 0
                ? 'bg-red-600 text-white'
                : 'bg-blue-600 text-white'
              : overdueDivisionTours.length > 0
                ? 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 border border-red-300 dark:border-red-800'
                : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
          }`}
        >
          Facility Tour ({divisionTours.length})
          {overdueDivisionTours.length > 0 && (
            <span className="text-[10px] font-mono font-bold">
              · {overdueDivisionTours.length} Lewat Tanggal
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveMonitoringTab('work-program')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeMonitoringTab === 'work-program'
              ? 'bg-blue-600 text-white'
              : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
          }`}
        >
          Monthly Work Program ({divisionWorkPrograms.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveMonitoringTab('risk-register')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeMonitoringTab === 'risk-register'
              ? 'bg-blue-600 text-white'
              : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
          }`}
        >
          Monthly Risk Register ({divisionRisks.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveMonitoringTab('budget-room')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeMonitoringTab === 'budget-room'
              ? 'bg-blue-600 text-white'
              : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
          }`}
        >
          Budget &amp; Meeting Room
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-xs font-semibold hover:underline">
            Tutup
          </button>
        </div>
      )}

      {/* ==================== TAB 1: OPERATIONAL CHECKLIST ==================== */}
      {activeMonitoringTab === 'checklist' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {summaryCounts.done}/{summaryCounts.total} checklist selesai pada filter aktif
            </span>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-900">
              {(['Harian', 'Mingguan', 'Bulanan', 'Semua'] as const).map((cad) => (
                <button
                  key={cad}
                  type="button"
                  onClick={() => setCadenceFilter(cad)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                    cadenceFilter === cad
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {cad === 'Semua' ? 'Semua' : CADENCE_LABELS[cad]}
                </button>
              ))}
            </div>
          </div>

          {isDriver && (cadenceFilter === 'Harian' || cadenceFilter === 'Semua') && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDriverCategory('Semua')}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
                    driverCategory === 'Semua'
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-sky-300 dark:border-sky-500'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  Semua Kategori ({items.filter((i) => i.cadence === 'Harian').length})
                </button>
                {DRIVER_CHECKLIST_CATEGORIES.map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => setDriverCategory(cat.key)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
                      driverCategory === cat.key
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-sky-300 dark:border-sky-500'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {driverCategory === 'Ceklist Kendaraan Operasional' && (
                <FleetOperationalChecklistPanel token={token} userName={userName} mode="operational" onSaved={load} />
              )}
              {driverCategory === 'Ceklist Kendaraan Ambulance' && (
                <FleetOperationalChecklistPanel token={token} userName={userName} mode="ambulance" onSaved={load} />
              )}
              {driverCategory === 'Ceklist Kebersihan Kendaraan Operasional' && (
                <VehicleHygieneChecklistPanel
                  token={token}
                  userName={userName}
                  initialCategory="Mobil"
                  allowedCategories={['Mobil', 'Motor']}
                  titleOverride="Ceklist Kebersihan Kendaraan Operasional (Mobil & Motor)"
                  onSaved={load}
                />
              )}
              {driverCategory === 'Ceklist Kebersihan Ambulance' && (
                <VehicleHygieneChecklistPanel
                  token={token}
                  userName={userName}
                  initialCategory="Ambulance"
                  allowedCategories={['Ambulance']}
                  titleOverride="Ceklist Kebersihan Ambulance Operasional (B 1794 SIX & B 1792 SIX)"
                  onSaved={load}
                />
              )}
            </div>
          )}

          {loading ? (
            <div className="py-8 text-center text-xs text-slate-400">Memuat daftar isian checklist...</div>
          ) : filteredItems.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Belum ada checklist pada filter periode ini untuk bagian {divisionScope}.
              </p>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => openFillModal()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Isi Checklist Pertama
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredItems.map((chk) => {
                const hasItems = Boolean(chk.items && chk.items.length > 0);
                const isExpanded = expandedMap[chk.id] ?? false;
                return (
                  <div key={chk.id} className="py-3.5 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900 dark:text-white truncate">
                            <span className="font-mono text-blue-600 dark:text-sky-400 mr-1.5">
                              {chk.checklistCode}
                            </span>
                            {chk.title}
                          </span>
                          <span className="font-mono tabular-nums font-bold text-slate-700 dark:text-slate-200 shrink-0">
                            {chk.completedItems}/{chk.totalItems} ({chk.completionRate}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              chk.status === 'Selesai' ? 'bg-emerald-600' : 'bg-blue-600 dark:bg-sky-500'
                            }`}
                            style={{ width: `${chk.completionRate}%` }}
                          />
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Periode: {CADENCE_LABELS[chk.cadence] ?? chk.cadence} · PIC: {chk.pic} · Tanggal:{' '}
                          <span className="font-mono tabular-nums">{chk.dueDate}</span> · Status:{' '}
                          <span
                            className={`font-semibold ${
                              chk.status === 'Selesai'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {chk.status}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {hasItems && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedMap((prev) => ({ ...prev, [chk.id]: !isExpanded }))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            Isian Poin ({chk.items!.length})
                          </button>
                        )}
                        {canEdit && chk.status !== 'Selesai' && (
                          <button
                            type="button"
                            disabled={busyId === chk.id}
                            onClick={() => handleMarkComplete(chk)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Tandai Selesai
                          </button>
                        )}
                      </div>
                    </div>

                    {hasItems && isExpanded && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1 pl-1">
                        {chk.items!.map((point, idx) => (
                          <label
                            key={`${chk.id}-pt-${idx}`}
                            className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs transition-colors ${
                              point.checked
                                ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/20 text-slate-800 dark:text-slate-200'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-slate-700 dark:text-slate-300'
                            } ${canEdit ? 'cursor-pointer hover:border-blue-300' : 'cursor-default'}`}
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(point.checked)}
                              disabled={!canEdit || busyId === chk.id}
                              onChange={() => handleToggleItem(chk, idx)}
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                            />
                            <span className={point.checked ? 'line-through text-slate-500 dark:text-slate-400' : ''}>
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

      {/* ==================== TAB 2: FACILITY TOUR MONITORING ==================== */}
      {activeMonitoringTab === 'facility-tour' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Daftar temuan pekerjaan berstatus selesai otomatis hilang dari daftar aktif ({divisionTours.length} aktif · bagian {divisionScope}).
            </p>
          </div>

          {divisionTours.some((t) => t.dueDate && diffDaysFromDate(t.dueDate, new Date()) <= 7) && (
            <div
              className={`rounded-lg border p-3 flex flex-wrap items-center justify-between gap-2 ${
                overdueDivisionTours.length > 0
                  ? 'border-red-300 dark:border-red-800 bg-red-50/90 dark:bg-red-950/35'
                  : 'border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30'
              }`}
            >
              <div
                className={`flex items-center gap-2 text-xs ${
                  overdueDivisionTours.length > 0
                    ? 'text-red-800 dark:text-red-200'
                    : 'text-amber-900 dark:text-amber-200'
                }`}
              >
                <Bell
                  className={`w-4 h-4 shrink-0 ${
                    overdueDivisionTours.length > 0 ? 'text-red-600' : 'text-amber-600'
                  }`}
                />
                <span>
                  <span className="font-bold">Notifikasi Due Date:</span>{' '}
                  {overdueDivisionTours.length > 0
                    ? `${overdueDivisionTours.length} temuan melewati tanggal batas penyelesaian.`
                    : `Terdapat temuan Facility Tour mendekati batas waktu penyelesaian.`}
                </span>
              </div>
              {divisionTours[0] && (
                <span
                  className={`text-[11px] font-mono tabular-nums font-semibold ${
                    overdueDivisionTours.length > 0
                      ? 'text-red-700 dark:text-red-300'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  Terdekat: {divisionTours[0].tourCode} ({divisionTours[0].dueDate})
                </span>
              )}
            </div>
          )}

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {divisionTours.length === 0 ? (
              <div className="py-10 text-center space-y-1">
                <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto" />
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Seluruh temuan Facility Tour bagian {divisionScope} sudah selesai.
                </p>
              </div>
            ) : (
              divisionTours.map((item) => {
                const dueMeta = dueDateBadgeMeta(item.dueDate);
                const isOverdueItem = Boolean(item.dueDate && diffDaysFromDate(item.dueDate, new Date()) < 0);
                return (
                  <div
                    key={item.id}
                    className={`py-3.5 px-2 -mx-2 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isOverdueItem ? 'bg-red-50/60 dark:bg-red-950/20' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[11px] font-mono tabular-nums font-bold ${
                            isOverdueItem ? 'text-red-600 dark:text-red-400' : 'text-blue-600 dark:text-sky-400'
                          }`}
                        >
                          {item.tourCode}
                        </span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-mono tabular-nums font-semibold ${dueMeta.cls}`}>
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
                        Lokasi: {item.area} · PIC: {item.pic} · Dicatat:{' '}
                        <span className="font-mono tabular-nums">{item.tourDate}</span>
                      </div>
                      {item.followUpAction && (
                        <div className="text-[11px] text-slate-700 dark:text-slate-300">
                          Action Plan: {item.followUpAction}
                        </div>
                      )}
                      {((item.photoAttachments && item.photoAttachments.length > 0) ||
                        item.photoAttachmentId ||
                        item.signatureData) && (
                        <div className="pt-0.5">
                          <button
                            type="button"
                            disabled={busyId === `photo-${item.id}`}
                            onClick={() => handleViewTourEvidence(item)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-sunken text-[11px] font-semibold text-[#0077B6] dark:text-sky-300 hover:brightness-105"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            {busyId === `photo-${item.id}` ? 'Memuat Lampiran...' : 'Lihat Foto & TTD'}
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {canManageStatus ? (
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
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium"
                          >
                            <option value="Temuan Baru">Temuan Baru</option>
                            <option value="Dalam Proses">Dalam Proses</option>
                            <option value="Selesai">Selesai (Sembunyikan)</option>
                          </select>
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleUpdateTourStatus(item, 'Selesai')}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            Selesai
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
                          {item.status}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: MONTHLY WORK PROGRAM ==================== */}
      {activeMonitoringTab === 'work-program' && (
        <div className="space-y-4">
          {dashSummary && (
            <div
              className={`rounded-lg border p-3.5 space-y-2 ${
                dashSummary.workPrograms.isH7Window
                  ? 'border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                  <Bell className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                  Notifikasi H-7 Pergantian Bulan · {dashSummary.workPrograms.nextMonth} ({divisionNextMonthPrograms.length} draf)
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {dashSummary.workPrograms.isH7Window
                    ? `H-${dashSummary.workPrograms.daysToNextMonth} Aktif`
                    : `H-${dashSummary.workPrograms.daysToNextMonth} menuju ${dashSummary.workPrograms.nextMonth}`}
                </span>
              </div>
              {divisionNextMonthPrograms.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {divisionNextMonthPrograms.map((np) => (
                    <div
                      key={np.id}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-xs"
                    >
                      <span className="truncate font-medium">
                        <span className="font-mono text-blue-600 dark:text-sky-400 mr-1.5">{np.programCode}</span>
                        {np.title}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0">{np.targetDate}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {divisionWorkPrograms.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                Belum ada program kerja aktif untuk bagian {divisionScope} pada bulan berjalan.
              </p>
            ) : (
              divisionWorkPrograms.map((prog) => (
                <div key={prog.id} className="py-3.5 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        <span className="font-mono text-blue-600 dark:text-sky-400 mr-1.5">{prog.programCode}</span>
                        {prog.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        PIC: {prog.pic} · Target: <span className="font-mono tabular-nums">{prog.targetDate}</span>
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                      {prog.progressPct}%
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-600 dark:bg-sky-500 transition-all"
                        style={{ width: `${prog.progressPct}%` }}
                      />
                    </div>
                    {canManageStatus && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === prog.id}
                          onClick={() => handleAdvanceProgram(prog, prog.progressPct + 25)}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          +25%
                        </button>
                        <button
                          type="button"
                          disabled={busyId === prog.id}
                          onClick={() => handleAdvanceProgram(prog, 100, true)}
                          className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                        >
                          Selesai
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: MONTHLY RISK REGISTER ==================== */}
      {activeMonitoringTab === 'risk-register' && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2.5 pr-3 font-semibold">Risiko &amp; PIC</th>
                <th className="py-2.5 px-2 font-semibold">Tingkat</th>
                <th className="py-2.5 px-2 font-semibold">Mitigasi &amp; Tindak Lanjut</th>
                <th className="py-2.5 pl-2 font-semibold text-right">Status Mitigasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {divisionRisks.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-400">
                    Belum ada risiko tercatat untuk bagian {divisionScope} bulan ini.
                  </td>
                </tr>
              ) : (
                divisionRisks.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 pr-3 align-top">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        <span className="font-mono text-blue-600 dark:text-sky-400 mr-1.5">{r.riskCode}</span>
                        {r.riskTitle}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">PIC: {r.pic}</div>
                    </td>
                    <td className="py-3 px-2 align-top">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap ${riskLevelColor(r.riskLevel)}`}>
                        {r.riskLevel}
                      </span>
                    </td>
                    <td className="py-3 px-2 align-top text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                      <div>{r.mitigationPlan || '-'}</div>
                      {r.followUp && <div className="text-slate-500">Tindak Lanjut: {r.followUp}</div>}
                    </td>
                    <td className="py-3 pl-2 align-top text-right">
                      {canManageStatus ? (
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
                          className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium"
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
      )}

      {/* ==================== TAB 5: BUDGET & MEETING ROOM ==================== */}
      {activeMonitoringTab === 'budget-room' && (
        <div className="space-y-5">
          {/* Division Budget Summary */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/50 dark:bg-slate-900/30">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Budget Monitoring · {divisionScope} ({dashSummary?.budgetMonitoring.currentMonth ?? '-'})
              </div>
              {divisionBudget && (
                <span className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200">
                  Penyerapan {divisionBudget.utilizationRate}%
                </span>
              )}
            </div>

            {divisionBudget ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] p-3">
                  <div className="text-[11px] text-slate-500">Alokasi Budget</div>
                  <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {formatIdr(divisionBudget.allocatedAmount)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] p-3">
                  <div className="text-[11px] text-slate-500">Realisasi (Actual)</div>
                  <div className="text-sm font-bold font-mono tabular-nums text-blue-600 dark:text-sky-400 mt-0.5">
                    {formatIdr(divisionBudget.realizedAmount)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] p-3">
                  <div className="text-[11px] text-slate-500">Sisa Anggaran</div>
                  <div className="text-sm font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {formatShortIdr(divisionBudget.remainingAmount)}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Belum ada entri anggaran khusus untuk bagian {divisionScope} pada bulan berjalan (Total GA terpakai:{' '}
                {dashSummary?.budgetMonitoring.utilizationRate ?? 0}%).
              </p>
            )}
          </div>

          {/* Meeting Room Utilization */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <DoorOpen className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                Meeting Room Utilization ({dashSummary?.meetingRooms.availableSlots ?? 0}/
                {dashSummary?.meetingRooms.totalSlots ?? 0} slot tersedia)
              </div>
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-slate-400 dark:text-[#00A859]" />
                <input
                  type="date"
                  aria-label="Tanggal jadwal ruang meeting bagian"
                  value={dashSummary?.meetingRooms.selectedDate ?? meetingDate ?? ''}
                  onChange={(e) => {
                    const nextD = e.target.value;
                    setMeetingDate(nextD);
                    load(nextD);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono"
                />
              </div>
            </div>

            {!dashSummary || dashSummary.meetingRooms.rooms.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">
                Jadwal ruang meeting tidak tersedia pada cakupan akses saat ini.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {dashSummary.meetingRooms.rooms.map((room) => (
                  <div
                    key={room.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900 dark:text-white">{room.name}</span>
                      <span className="text-[11px] text-slate-500">
                        {room.id === 'mr-waiting' ? room.floor : `${room.floor} · ${room.capacity} org`}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {room.slots.map((slot) => {
                        const used = slot.status === 'Terpakai';
                        return (
                          <div
                            key={slot.slotLabel}
                            className={`rounded border p-2 text-[11px] space-y-1 ${
                              used
                                ? 'border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/25'
                                : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/20'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 font-mono font-semibold">
                              <span>{slot.slotLabel}</span>
                              <span className={used ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}>
                                {slot.status}
                              </span>
                            </div>
                            {used ? (
                              <div className="space-y-0.5">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="truncate text-slate-700 dark:text-slate-300">{slot.title}</span>
                                  {canManageStatus && slot.bookingId && (
                                    <button
                                      type="button"
                                      disabled={busyId === slot.bookingId}
                                      onClick={() => handleReleaseBooking(slot.bookingId!)}
                                      className="text-red-600 hover:underline font-semibold shrink-0"
                                    >
                                      Lepas
                                    </button>
                                  )}
                                </div>
                                {slot.notes && (
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 break-words">
                                    Catatan: {slot.notes}
                                  </div>
                                )}
                              </div>
                            ) : (
                              canCreate && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBookingSlot({
                                      roomId: room.id,
                                      roomName: room.name,
                                      slotLabel: slot.slotLabel,
                                    });
                                    setBookingOrganizer(userName ?? '');
                                  }}
                                  className="text-blue-600 dark:text-sky-400 font-semibold hover:underline"
                                >
                                  + Pesan Slot
                                </button>
                              )
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Isi Checklist Baru */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-lg rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3.5 my-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Isi Checklist Operasional · {divisionScope}
              </h3>
              <button type="button" onClick={() => setFormOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Periode Checklist</label>
                <select
                  value={newCadence}
                  onChange={(e) => {
                    const nextCad = e.target.value as 'Harian' | 'Mingguan' | 'Bulanan';
                    setNewCadence(nextCad);
                    if (!isDriver) {
                      setNewTitle(`Checklist ${CADENCE_LABELS[nextCad]} ${divisionScope} (${newDueDate})`);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="Harian">Daily (Harian)</option>
                  <option value="Mingguan">Weekly (Mingguan)</option>
                  <option value="Bulanan">Monthly (Bulanan)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tanggal Pelaksanaan</label>
                <input
                  type="date"
                  required
                  value={newDueDate ?? ''}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
              </div>
            </div>

            {isDriver && newCadence === 'Harian' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Kategori Ceklist Armada</label>
                  <select
                    value={newDriverCat}
                    onChange={(e) => {
                      const cat = e.target.value as DriverChecklistCategory;
                      setNewDriverCat(cat);
                      const isAmb = cat.toLowerCase().includes('ambulance');
                      const matchingVeh = vehicleOptions.find((v) =>
                        isAmb
                          ? v.vehicleType.toLowerCase().includes('ambulan')
                          : !v.vehicleType.toLowerCase().includes('ambulan'),
                      );
                      const nextPlate = matchingVeh?.plateNumber ?? newPlate;
                      setNewPlate(nextPlate);
                      applyDriverTemplate(cat, nextPlate);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    {DRIVER_CHECKLIST_CATEGORIES.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Unit / Plat Nomor Kendaraan</label>
                  {vehicleOptions.length > 0 ? (
                    <select
                      value={newPlate ?? ''}
                      onChange={(e) => {
                        const plt = e.target.value;
                        setNewPlate(plt);
                        applyDriverTemplate(newDriverCat, plt);
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                    >
                      <option value="">-- Pilih Armada --</option>
                      {vehicleOptions.map((v) => (
                        <option key={v.plateNumber} value={v.plateNumber}>
                          {v.plateNumber} · {v.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={newPlate ?? ''}
                      onChange={(e) => {
                        const plt = e.target.value;
                        setNewPlate(plt);
                        applyDriverTemplate(newDriverCat, plt);
                      }}
                      placeholder="Contoh: B 1362 CJC"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                    />
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Judul Checklist</label>
                <input
                  type="text"
                  required
                  value={newTitle ?? ''}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Judul pemeriksaan operasional"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">PIC / Petugas Pemeriksa</label>
                <input
                  type="text"
                  required
                  value={newPic ?? ''}
                  onChange={(e) => setNewPic(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold">
                  Daftar Poin Pemeriksaan ({newChecklistItems.filter((x) => x.checked).length}/{newChecklistItems.length} sesuai)
                </label>
              </div>
              <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                {newChecklistItems.map((pt, idx) => (
                  <label
                    key={`new-pt-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 text-xs cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={Boolean(pt.checked)}
                        onChange={() =>
                          setNewChecklistItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, checked: !row.checked } : row)),
                          )
                        }
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="truncate">{pt.item}</span>
                    </span>
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.preventDefault();
                        setNewChecklistItems((prev) => prev.filter((_, i) => i !== idx));
                      }}
                      className="text-[11px] text-red-500 hover:underline shrink-0"
                    >
                      Hapus
                    </button>
                  </label>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={customPointText ?? ''}
                  onChange={(e) => setCustomPointText(e.target.value)}
                  placeholder="Tambah poin isian tambahan..."
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!customPointText.trim()) return;
                    setNewChecklistItems((prev) => [...prev, { item: customPointText.trim(), checked: true }]);
                    setCustomPointText('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  + Poin
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingNew || newChecklistItems.length === 0}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {savingNew ? 'Menyimpan...' : 'Simpan Isian Checklist'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Viewer Foto Bukti & Tanda Tangan Facility Tour */}
      {viewingEvidence && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 p-5 space-y-4 my-auto">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-mono font-bold text-[#0077B6] dark:text-sky-400">{viewingEvidence.tourCode}</div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">{viewingEvidence.title}</h3>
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

      {/* Modal: Catat Temuan Facility Tour (7 Field Lengkap, Reset Blank Setiap Dibuka) */}
      {tourModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreateTour}
            className="w-full max-w-lg rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 p-5 space-y-3.5 my-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Catat Temuan Facility Tour · {divisionScope}
              </h3>
              <button type="button" onClick={resetTourModalState} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">1. Lokasi Temuan</label>
              <input
                type="text"
                required
                value={tourArea ?? ''}
                onChange={(e) => setTourArea(e.target.value)}
                placeholder="Contoh: Koridor IGD Lantai 1"
                className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">2. PIC</label>
                <input
                  type="text"
                  required
                  value={tourPic ?? ''}
                  onChange={(e) => setTourPic(e.target.value)}
                  placeholder="Nama PIC penanggung jawab"
                  className="w-full px-3 py-2 rounded-xl glass-sunken text-xs"
                />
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
                      <img src={ph.previewUrl} alt={`Pratinjau foto ${idx + 1}`} className="w-full h-24 object-cover rounded-lg" />
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <span className="truncate font-medium text-slate-700 dark:text-slate-300">{ph.fileName}</span>
                        <button
                          type="button"
                          onClick={() => setTourPhotos((prev) => prev.filter((_, i) => i !== idx))}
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
                <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-[#0077B6]/45 glass-sunken hover:border-[#0077B6] cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-200">
                  <Camera className="w-4 h-4 text-[#0077B6] dark:text-sky-400 shrink-0" />
                  <span>{tourPhotoUploading ? 'Mengunggah foto...' : `Tambah Foto Bukti (${tourPhotos.length}/2)`}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={tourPhotoUploading}
                    onChange={handleSelectTourPhoto}
                    className="hidden"
                  />
                </label>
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
            <SignaturePad
              label="7. Tanda Tangan Digital"
              value={tourSignature ?? ''}
              onChange={(dataUrl) => setTourSignature(dataUrl || null)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={resetTourModalState} className="px-3.5 py-2 rounded-xl glass-raised text-xs font-semibold">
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

      {/* Modal: Tambah Program Kerja */}
      {progModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleCreateWorkProgram}
            className="w-full max-w-md rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Tambah Program Kerja · {divisionScope}
              </h3>
              <button type="button" onClick={() => setProgModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Nama Program Kerja</label>
              <input
                type="text"
                required
                value={progTitle ?? ''}
                onChange={(e) => setProgTitle(e.target.value)}
                placeholder="Contoh: Inspeksi & Kalibrasi Rutin"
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
                  <option value="current">Bulan Berjalan ({dashSummary?.workPrograms.currentMonth ?? '-'})</option>
                  <option value="next">Bulan Berikutnya ({dashSummary?.workPrograms.nextMonth ?? '-'})</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Target Tanggal</label>
                <input
                  type="date"
                  value={progTargetDate ?? ''}
                  onChange={(e) => setProgTargetDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Catatan</label>
              <input
                type="text"
                value={progNotes ?? ''}
                onChange={(e) => setProgNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setProgModalOpen(false)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">
                Batal
              </button>
              <button type="submit" disabled={busyId === 'create-prog'} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">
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
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Catat Risiko · {divisionScope}
              </h3>
              <button type="button" onClick={() => setRiskModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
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
            <div>
              <label className="block text-xs font-semibold mb-1">Deskripsi Risiko</label>
              <input
                type="text"
                required
                value={riskTitle ?? ''}
                onChange={(e) => setRiskTitle(e.target.value)}
                placeholder="Uraikan risiko operasional bagian..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Dampak Potensial</label>
              <input
                type="text"
                value={riskImpact ?? ''}
                onChange={(e) => setRiskImpact(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Rencana Mitigasi</label>
              <input
                type="text"
                value={riskMitigation ?? ''}
                onChange={(e) => setRiskMitigation(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Tindak Lanjut</label>
              <input
                type="text"
                value={riskFollowUp ?? ''}
                onChange={(e) => setRiskFollowUp(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setRiskModalOpen(false)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">
                Batal
              </button>
              <button type="submit" disabled={busyId === 'create-risk'} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">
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
              Tanggal {dashSummary?.meetingRooms.selectedDate ?? meetingDate} · Slot {bookingSlot.slotLabel} · {divisionScope}
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Agenda Rapat / Kegiatan</label>
              <input
                type="text"
                required
                value={bookingTitle ?? ''}
                onChange={(e) => setBookingTitle(e.target.value)}
                placeholder="Contoh: Koordinasi Mingguan Bagian"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Penyelenggara / PIC</label>
              <input
                type="text"
                value={bookingOrganizer ?? ''}
                onChange={(e) => setBookingOrganizer(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Catatan Tambahan</label>
              <textarea
                rows={2}
                maxLength={500}
                value={bookingNotes}
                onChange={(e) => setBookingNotes(e.target.value)}
                placeholder="Kebutuhan proyektor, konsumsi, link rapat, dll."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs resize-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setBookingSlot(null)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">
                Batal
              </button>
              <button type="submit" disabled={busyId === 'create-booking'} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">
                Konfirmasi Slot
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
