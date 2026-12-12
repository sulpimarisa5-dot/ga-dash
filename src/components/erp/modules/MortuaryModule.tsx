import {
  AlertTriangle,
  Ambulance,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileUp,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ErpMenuId,
  ErpRoleCode,
  MortuaryApdItem,
  MortuaryDiseaseType,
  MortuaryDocumentationPhoto,
  MortuaryFormDetails,
  MortuaryRecord,
  RolePermissionEntry,
} from '../../../types/erp';
import { erpApi } from '../../../utils/erpApi';
import { getMortuaryMissingFields, hasModulePermission } from '../../../utils/erpLogic';
import { exportMortuaryPatientToPdf, exportRowsToExcel } from '../../../utils/exportUtils';
import type { CompressedCameraPhoto } from '../../../utils/imageCompress';
import { CameraCaptureModal } from '../CameraCaptureModal';
import { ConfirmDialog } from '../ConfirmDialog';
import { SignaturePad } from '../SignaturePad';

interface MortuaryModuleProps {
  token: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
  userName: string;
  sectionMode?: 'form' | 'history';
  onNavigate?: (menu: ErpMenuId) => void;
  onChecklistChanged?: () => void | Promise<void>;
}

const DARI_RUANGAN_OPTIONS = [
  'IGD',
  'Rawat Inap',
  'ICU',
  'Kamar Operasi',
  'NICU/PICU',
  'ICCU',
  'LDR',
  'IPD LANTAI 5',
  'IPD LANTAI 7',
  'IPD LANTAI 8',
] as const;

const AMBULANCE_OPTIONS: Array<MortuaryFormDetails['ambulanceService']> = [
  'Ambulance Rekan MHKN',
  'Ambulance MHKN',
  'Ambulance Keluarga / Pribadi',
  'Tidak Menggunakan Ambulance',
];

const DISEASE_TYPE_OPTIONS: Array<{ value: Exclude<MortuaryDiseaseType, ''>; label: string }> = [
  { value: 'Menular', label: 'Menular' },
  { value: 'Tidak Menular', label: 'Tidak Menular' },
  { value: 'Antraks', label: 'Antraks' },
  { value: 'Ebola', label: 'Ebola' },
];

interface ApdTemplateItem {
  item: string;
  optional?: boolean;
}

function getApdConfigForDisease(diseaseType: MortuaryDiseaseType): {
  title: string;
  subtitle: string;
  accent: 'amber' | 'emerald' | 'rose';
  items: ApdTemplateItem[];
} | null {
  if (diseaseType === 'Menular') {
    return {
      title: 'Ceklist APD Penyakit Menular',
      subtitle: 'Kelengkapan APD wajib petugas kamar jenazah untuk penanganan kasus penyakit menular.',
      accent: 'amber',
      items: [
        { item: 'Gown' },
        { item: 'Handscoon' },
        { item: 'Masker Bedah' },
        { item: 'Haircap (Opsional)', optional: true },
      ],
    };
  }
  if (diseaseType === 'Tidak Menular') {
    return {
      title: 'Ceklist APD Penyakit Tidak Menular',
      subtitle: 'Kelengkapan APD standar petugas kamar jenazah untuk kasus penyakit tidak menular.',
      accent: 'emerald',
      items: [{ item: 'Apron' }, { item: 'Handscoon' }],
    };
  }
  if (diseaseType === 'Antraks' || diseaseType === 'Ebola') {
    return {
      title: 'Ceklist APD Penyakit Antraks Atau Ebola',
      subtitle: 'Protokol APD isolasi ketat (Level Tinggi) untuk penanganan kasus Antraks / Ebola.',
      accent: 'rose',
      items: [
        { item: 'Coverall' },
        { item: 'Masker N95' },
        { item: 'Face Shield/ Kaca Mata Google' },
        { item: 'Sepatu Booth' },
        { item: 'Hand Scoon' },
      ],
    };
  }
  return null;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getNowTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function getCurrentShiftLabel(): 'Pagi' | 'Siang' | 'Malam' {
  const h = new Date().getHours();
  if (h >= 7 && h < 14) return 'Pagi';
  if (h >= 14 && h < 21) return 'Siang';
  return 'Malam';
}

export function MortuaryModule({
  token,
  roleCode,
  permissions,
  userName,
  sectionMode = 'form',
  onNavigate,
  onChecklistChanged,
}: MortuaryModuleProps) {
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [formWarningNotice, setFormWarningNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // ==================== 2-SLIDE WIZARD FORM STATE ====================
  const [slide, setSlide] = useState<1 | 2>(1);
  const [saving, setSaving] = useState(false);
  const [editingRecord, setEditingRecord] = useState<MortuaryRecord | null>(null);

  // SLIDE 1 — INFORMASI PASIEN
  const [patientName, setPatientName] = useState('');
  const [noRm, setNoRm] = useState('');
  const [birthPlace, setBirthPlace] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [fromRoom, setFromRoom] = useState<string>('IGD');
  const [roomNote, setRoomNote] = useState('');
  const [deathTime, setDeathTime] = useState('');
  const [downTime, setDownTime] = useState('');
  const [ambulanceService, setAmbulanceService] = useState<MortuaryFormDetails['ambulanceService']>(
    'Ambulance Rekan MHKN',
  );
  const [ambulanceNote, setAmbulanceNote] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  // Serah Terima & Pengesahan
  const [mortuaryOfficerName, setMortuaryOfficerName] = useState('');
  const [mortuaryOfficerSignature, setMortuaryOfficerSignature] = useState('');
  const [familyName, setFamilyName] = useState('');
  const [familySignature, setFamilySignature] = useState('');

  // SLIDE 2 — INFORMASI PETUGAS KAMAR JENAZAH
  const [officerCallTime, setOfficerCallTime] = useState('');
  const [mobilInArea, setMobilInArea] = useState('');
  const [mobilOutArea, setMobilOutArea] = useState('');
  const [diseaseDiagnosis, setDiseaseDiagnosis] = useState('');
  const [diseaseType, setDiseaseType] = useState<MortuaryDiseaseType>('');
  const [dynamicApdItems, setDynamicApdItems] = useState<Array<{ item: string; checked: boolean; optional?: boolean }>>(
    [],
  );
  const [documentationPhotos, setDocumentationPhotos] = useState<MortuaryDocumentationPhoto[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [securityOfficerName, setSecurityOfficerName] = useState('');
  const [securityOfficerSignature, setSecurityOfficerSignature] = useState('');

  // ==================== HISTORY STATE ====================
  const [records, setRecords] = useState<MortuaryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState('ALL');
  const [filterDate, setFilterDate] = useState('');
  const [page, setPage] = useState(1);

  const [detailTarget, setDetailTarget] = useState<MortuaryRecord | null>(null);
  const [selectedPdfPatientId, setSelectedPdfPatientId] = useState<string>('');
  const [pdfSearchQuery, setPdfSearchQuery] = useState<string>('');
  const [pdfSearchOpen, setPdfSearchOpen] = useState<boolean>(false);
  const [excelMonth, setExcelMonth] = useState<string>('ALL');
  const [excelYear, setExcelYear] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MortuaryRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MortuaryRecord | null>(null);

  // Edit modal fields for history status updates
  const [editStatus, setEditStatus] = useState<MortuaryRecord['status']>('Menunggu');
  const [editResponsibleStaff, setEditResponsibleStaff] = useState(userName ?? '');
  const [editCompletionStatus, setEditCompletionStatus] = useState<'Belum Selesai' | 'Selesai'>('Belum Selesai');
  const [editNotes, setEditNotes] = useState('');
  const [editAttachmentId, setEditAttachmentId] = useState<string | null>(null);
  const [editAttachmentLabel, setEditAttachmentLabel] = useState<string>('');

  const canCreate = hasModulePermission(roleCode, permissions, 'mortuary', 'create');
  const canEdit = hasModulePermission(roleCode, permissions, 'mortuary', 'edit');
  const canCompleteForm = canEdit || canCreate;
  const canDelete = hasModulePermission(roleCode, permissions, 'mortuary', 'delete');
  const canExportPatientPdf = roleCode === 'SUPER_ADMIN' || roleCode === 'ADMIN';
  const formEditable = editingRecord ? canCompleteForm : canCreate;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpApi.getMortuary(token);
      setRecords(res.records);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data kamar jenazah (mortuary).');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const activeApdConfig = useMemo(() => getApdConfigForDisease(diseaseType), [diseaseType]);

  const handleDiseaseTypeChange = (nextType: MortuaryDiseaseType) => {
    setDiseaseType(nextType);
    const cfg = getApdConfigForDisease(nextType);
    if (cfg) {
      setDynamicApdItems(cfg.items.map((it) => ({ item: it.item, checked: false, optional: it.optional })));
    } else {
      setDynamicApdItems([]);
    }
  };

  const resetWizardForm = () => {
    setSlide(1);
    setEditingRecord(null);
    setPatientName('');
    setNoRm('');
    setBirthPlace('');
    setBirthDate('');
    setFromRoom('IGD');
    setRoomNote('');
    setDeathTime('');
    setDownTime('');
    setAmbulanceService('Ambulance Rekan MHKN');
    setAmbulanceNote('');
    setDeliveryAddress('');
    setMortuaryOfficerName('');
    setMortuaryOfficerSignature('');
    setFamilyName('');
    setFamilySignature('');
    setOfficerCallTime('');
    setMobilInArea('');
    setMobilOutArea('');
    setDiseaseDiagnosis('');
    setDiseaseType('');
    setDynamicApdItems([]);
    setDocumentationPhotos([]);
    setSecurityOfficerName('');
    setSecurityOfficerSignature('');
  };

  const openCompleteForm = (rec: MortuaryRecord) => {
    const d = rec.details ?? {};
    const dType = (d.diseaseType || '') as MortuaryDiseaseType;
    const cfg = getApdConfigForDisease(dType);
    const existingApd = Array.isArray(d.apdItems) ? d.apdItems : [];
    const hydratedApd =
      existingApd.length > 0
        ? existingApd.map((it) => ({
            item: it.item,
            checked: Boolean(it.checked),
            optional: Boolean(it.optional) || it.item.toLowerCase().includes('opsional'),
          }))
        : cfg
          ? cfg.items.map((it) => ({ item: it.item, checked: false, optional: it.optional }))
          : [];

    setEditingRecord(rec);
    setSlide(1);
    setError(null);
    setFormSuccess(null);
    setFormWarningNotice(null);
    setPatientName(d.patientName ?? '');
    setNoRm(d.noRm ?? rec.referenceNumber ?? '');
    setBirthPlace(d.birthPlace ?? '');
    setBirthDate(d.birthDate ?? '');
    setFromRoom(d.fromRoom || rec.unit || 'IGD');
    setRoomNote(d.roomNote ?? '');
    setDeathTime(d.deathTime ?? '');
    setDownTime(d.downTime ?? rec.recordTime ?? '');
    setAmbulanceService(
      d.ambulanceService &&
        (AMBULANCE_OPTIONS.includes(d.ambulanceService) || d.ambulanceService === 'Ambulance Luar')
        ? d.ambulanceService
        : 'Ambulance Rekan MHKN',
    );
    setAmbulanceNote(d.ambulanceNote ?? '');
    setDeliveryAddress(d.deliveryAddress ?? '');
    setMortuaryOfficerName(d.mortuaryOfficerName ?? '');
    setMortuaryOfficerSignature(d.mortuaryOfficerSignature ?? '');
    setFamilyName(d.familyName ?? '');
    setFamilySignature(d.familySignature ?? '');
    setOfficerCallTime(d.officerCallTime ?? '');
    setMobilInArea(d.mobilInArea ?? '');
    setMobilOutArea(d.mobilOutArea ?? '');
    setDiseaseDiagnosis(d.diseaseDiagnosis ?? '');
    setDiseaseType(dType);
    setDynamicApdItems(hydratedApd);
    setDocumentationPhotos(Array.isArray(d.documentationPhotos) ? d.documentationPhotos : []);
    setSecurityOfficerName(d.securityOfficerName ?? '');
    setSecurityOfficerSignature(d.securityOfficerSignature ?? '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const getRecordMissingFields = useCallback((rec: MortuaryRecord): string[] => {
    const legacySeedIds = new Set(['mor-01', 'mor-02', 'mor-03']);
    const hasDetailKeys = rec.details && Object.keys(rec.details).length > 0;
    if (legacySeedIds.has(rec.id) && !hasDetailKeys) return [];
    return getMortuaryMissingFields(rec.details, {
      referenceNumber: rec.referenceNumber,
      unit: rec.unit,
      responsibleStaff: rec.responsibleStaff,
    });
  }, []);

  const currentFormMissingFields = useMemo(() => {
    const apdCfg = getApdConfigForDisease(diseaseType);
    return getMortuaryMissingFields({
      patientName: patientName.trim(),
      noRm: noRm.trim(),
      birthPlace: birthPlace.trim(),
      birthDate,
      fromRoom,
      roomNote: roomNote.trim(),
      deathTime: deathTime.trim(),
      downTime: downTime.trim(),
      ambulanceService,
      ambulanceNote: ambulanceService === 'Ambulance Luar' ? ambulanceNote.trim() : '',
      deliveryAddress: deliveryAddress.trim(),
      mortuaryOfficerName: mortuaryOfficerName.trim(),
      mortuaryOfficerSignature,
      familyName: familyName.trim(),
      familySignature,
      officerCallTime,
      mobilInArea,
      mobilOutArea,
      diseaseDiagnosis: diseaseDiagnosis.trim(),
      diseaseType,
      apdChecklistTitle: apdCfg?.title ?? '',
      apdItems: dynamicApdItems,
      documentationPhotos,
      securityOfficerName: securityOfficerName.trim(),
      securityOfficerSignature,
    });
  }, [
    patientName,
    noRm,
    birthPlace,
    birthDate,
    fromRoom,
    roomNote,
    deathTime,
    downTime,
    ambulanceService,
    ambulanceNote,
    deliveryAddress,
    mortuaryOfficerName,
    mortuaryOfficerSignature,
    familyName,
    familySignature,
    officerCallTime,
    mobilInArea,
    mobilOutArea,
    diseaseDiagnosis,
    diseaseType,
    dynamicApdItems,
    documentationPhotos,
    securityOfficerName,
    securityOfficerSignature,
  ]);

  const handleNextSlide = () => {
    const missingSlide1: string[] = [];
    if (!patientName.trim()) missingSlide1.push('Nama Pasien');
    if (!noRm.trim()) missingSlide1.push('No. RM');
    if (!birthPlace.trim()) missingSlide1.push('Tempat Lahir');
    if (!birthDate) missingSlide1.push('Tanggal Lahir');
    if (!fromRoom) missingSlide1.push('Dari Ruangan');
    if (!deathTime.trim()) missingSlide1.push('Waktu Meninggal');
    if (!downTime.trim()) missingSlide1.push('Jam Turun');
    if (!ambulanceService) missingSlide1.push('Pelayanan Ambulance');
    if (ambulanceService === 'Ambulance Luar' && !ambulanceNote.trim()) {
      missingSlide1.push('Keterangan Ambulance Luar');
    }
    if (ambulanceService !== 'Tidak Menggunakan Ambulance' && !deliveryAddress.trim()) {
      missingSlide1.push('Alamat Pengantaran');
    }
    if (!mortuaryOfficerName.trim()) missingSlide1.push('Nama Petugas Mortuary');
    if (!mortuaryOfficerSignature) missingSlide1.push('Tanda Tangan Digital Petugas Mortuary');
    if (!familyName.trim()) missingSlide1.push('Nama Keluarga Pasien');
    if (!familySignature) missingSlide1.push('Tanda Tangan Digital Keluarga Pasien');

    if (missingSlide1.length > 0) {
      setError(
        `Harap lengkapi seluruh kolom wajib & tanda tangan digital Slide 1 sebelum lanjut ke Slide 2 (${missingSlide1.join(', ')}).`,
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setError(null);
    setSlide(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCameraCapture = (photo: CompressedCameraPhoto) => {
    setDocumentationPhotos((prev) => [
      ...prev,
      {
        dataUrl: photo.dataUrl,
        fileName: photo.fileName,
        sizeBytes: photo.sizeBytes,
      },
    ]);
  };

  const handleSubmitWizard = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFormSuccess(null);
    setFormWarningNotice(null);

    setSaving(true);
    try {
      const apdCfg = getApdConfigForDisease(diseaseType);
      const detailsPayload: MortuaryFormDetails = {
        patientName: patientName.trim(),
        noRm: noRm.trim(),
        birthPlace: birthPlace.trim(),
        birthDate,
        fromRoom,
        roomNote: roomNote.trim(),
        deathTime: deathTime.trim(),
        downTime: downTime.trim(),
        ambulanceService,
        ambulanceNote: ambulanceService === 'Ambulance Luar' ? ambulanceNote.trim() : '',
        deliveryAddress: deliveryAddress.trim(),
        mortuaryOfficerName: mortuaryOfficerName.trim(),
        mortuaryOfficerSignature,
        familyName: familyName.trim(),
        familySignature,
        officerCallTime,
        mobilInArea,
        mobilOutArea,
        diseaseDiagnosis: diseaseDiagnosis.trim(),
        diseaseType,
        apdChecklistTitle: apdCfg?.title ?? '',
        apdItems: dynamicApdItems,
        documentationPhotos,
        securityOfficerName: securityOfficerName.trim(),
        securityOfficerSignature,
      };

      const missingAfterBuild = getMortuaryMissingFields(detailsPayload, {
        referenceNumber: noRm.trim(),
        unit: fromRoom,
        responsibleStaff: mortuaryOfficerName.trim(),
      });
      const isComplete = missingAfterBuild.length === 0;

      const summaryNotesParts = [
        detailsPayload.patientName ? `Pasien: ${detailsPayload.patientName}` : 'Pasien: Belum Diisi',
        `Pelayanan: ${detailsPayload.ambulanceService}${detailsPayload.ambulanceNote ? ` (${detailsPayload.ambulanceNote})` : ''}`,
        detailsPayload.diseaseDiagnosis ? `Diagnosa: ${detailsPayload.diseaseDiagnosis}` : '',
        detailsPayload.diseaseType ? `Jenis Penyakit: ${detailsPayload.diseaseType}` : '',
      ].filter(Boolean);

      if (editingRecord) {
        const regId = editingRecord.registrationId;
        await erpApi.updateMortuary(token, editingRecord.id, {
          recordTime: downTime.trim() || officerCallTime || editingRecord.recordTime || getNowTimeHHMM(),
          referenceNumber: noRm.trim(),
          unit: fromRoom,
          status: isComplete ? 'Selesai' : 'Dalam Penanganan',
          responsibleStaff: mortuaryOfficerName.trim() || userName,
          notes: summaryNotesParts.join(' · '),
          completionStatus: isComplete ? 'Selesai' : 'Belum Selesai',
          details: detailsPayload,
        });

        resetWizardForm();
        if (isComplete) {
          setFormSuccess(
            `Data ${regId} telah lengkap 100% dan otomatis dihapus dari Warning List di menu Dashboard.`,
          );
        } else {
          setFormWarningNotice(
            `Data ${regId} diperbarui, namun masih ada ${missingAfterBuild.length} kolom belum lengkap sehingga tetap tampil di Warning List Dashboard.`,
          );
        }
      } else {
        const created = await erpApi.createMortuary(token, {
          recordDate: getTodayIso(),
          recordTime: downTime.trim() || officerCallTime || getNowTimeHHMM(),
          referenceNumber: noRm.trim(),
          unit: fromRoom,
          status: isComplete ? 'Selesai' : 'Dalam Penanganan',
          responsibleStaff: mortuaryOfficerName.trim() || userName,
          notes: summaryNotesParts.join(' · '),
          completionStatus: isComplete ? 'Selesai' : 'Belum Selesai',
          details: detailsPayload,
        });

        // Sinkronkan juga ke tabel Checklist APD Mortuary bila jenis penyakit sudah dipilih
        if (dynamicApdItems.length > 0) {
          const apdItemsPayload: MortuaryApdItem[] = dynamicApdItems.map((it) => ({
            item: it.item,
            checked: it.checked,
            note: it.optional ? 'Opsional' : '',
          }));
          await erpApi
            .createMortuaryApdChecklist(token, {
              checkDate: getTodayIso(),
              shift: getCurrentShiftLabel(),
              inspector: securityOfficerName.trim() || userName,
              officerName: mortuaryOfficerName.trim() || userName,
              items: apdItemsPayload,
              notes: `${apdCfg?.title ?? 'Ceklist APD'} · Pasien: ${patientName.trim() || '-'} (No. RM: ${noRm.trim() || '-'}) · Diagnosa: ${diseaseDiagnosis.trim() || '-'}`,
            })
            .catch(() => {});
        }

        resetWizardForm();
        if (isComplete) {
          setFormSuccess(
            `Form Logbook & Informasi Petugas (${created.registrationId}) berhasil disimpan dengan lengkap.`,
          );
        } else {
          setFormWarningNotice(
            `Form ${created.registrationId} tersimpan dengan ${missingAfterBuild.length} kolom belum lengkap dan otomatis masuk ke Warning List di menu Dashboard hingga dilengkapi.`,
          );
        }
      }

      await load();
      await onChecklistChanged?.();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan Form Logbook & Informasi Petugas.');
    } finally {
      setSaving(false);
    }
  };

  // ==================== HISTORY HELPERS ====================
  const filtered = useMemo(() => {
    return records.filter((r) => {
      const q = search.trim().toLowerCase();
      if (
        q &&
        !(r.details?.patientName || '').toLowerCase().includes(q) &&
        !(r.details?.noRm || '').toLowerCase().includes(q) &&
        !(r.referenceNumber || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      const roomValue = r.details?.fromRoom || r.unit;
      if (unitFilter !== 'ALL' && roomValue !== unitFilter) return false;
      if (filterDate && r.recordDate !== filterDate) return false;
      return true;
    });
  }, [records, search, unitFilter, filterDate]);

  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const openEdit = (rec: MortuaryRecord) => {
    setEditing(rec);
    setEditStatus(rec.status ?? 'Menunggu');
    setEditResponsibleStaff(rec.responsibleStaff ?? '');
    setEditCompletionStatus(rec.completionStatus ?? 'Belum Selesai');
    setEditNotes(rec.notes ?? '');
    setEditAttachmentId(rec.attachmentId ?? null);
    setEditAttachmentLabel(rec.attachmentName ?? '');
    setModalOpen(true);
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      try {
        const up = await erpApi.uploadAttachment(token, {
          entityType: 'mortuary',
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          dataBase64: base64,
        });
        setEditAttachmentId(up.id);
        setEditAttachmentLabel(up.fileName);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal mengunggah berkas.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      await erpApi.updateMortuary(token, editing.id, {
        status: editStatus,
        completionStatus: editCompletionStatus,
        notes: editNotes,
        responsibleStaff: editResponsibleStaff,
        attachmentId: editAttachmentId,
      });
      setModalOpen(false);
      setEditing(null);
      setFormSuccess('Catatan mortuary berhasil diperbarui.');
      await load();
      await onChecklistChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui catatan mortuary.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadAttachment = async (attId: string) => {
    try {
      const att = await erpApi.getAttachment(token, attId);
      const a = document.createElement('a');
      a.href = `data:${att.mimeType};base64,${att.dataBase64}`;
      a.download = att.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunduh lampiran.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await erpApi.deleteMortuary(token, deleteTarget.id);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus catatan.');
    }
  };

  const pdfSearchMatches = useMemo(() => {
    const q = pdfSearchQuery.trim().toLowerCase();
    if (!q) return records.slice(0, 8);
    return records
      .filter((r) => {
        const name = (r.details?.patientName || '').toLowerCase();
        const rm = (r.details?.noRm || r.referenceNumber || '').toLowerCase();
        const reg = (r.registrationId || '').toLowerCase();
        return name.includes(q) || rm.includes(q) || reg.includes(q);
      })
      .slice(0, 10);
  }, [records, pdfSearchQuery]);

  const excelMonthOptions = [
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

  const excelYearOptions = useMemo(() => {
    const curYear = new Date().getFullYear();
    const years = new Set<string>([String(curYear - 1), String(curYear), String(curYear + 1)]);
    for (const r of records) {
      const y = (r.recordDate || '').slice(0, 4);
      if (/^\d{4}$/.test(y)) years.add(y);
    }
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [records]);

  const handleSelectPdfPatient = (rec: MortuaryRecord) => {
    setSelectedPdfPatientId(rec.id);
    const labelName = rec.details?.patientName?.trim() || 'Tanpa Nama';
    const labelRm = rec.details?.noRm?.trim() || rec.referenceNumber || '-';
    setPdfSearchQuery(`${labelName} — RM: ${labelRm}`);
    setPdfSearchOpen(false);
    setError(null);
  };

  const handleExportPdfSelected = (targetRecord?: MortuaryRecord) => {
    setError(null);
    let rec = targetRecord ?? records.find((r) => r.id === selectedPdfPatientId);
    if (!rec && pdfSearchQuery.trim()) {
      const q = pdfSearchQuery.trim().toLowerCase();
      const matches = records.filter((r) => {
        const name = (r.details?.patientName || '').toLowerCase();
        const rm = (r.details?.noRm || r.referenceNumber || '').toLowerCase();
        return name.includes(q) || rm.includes(q);
      });
      if (matches.length === 1) {
        rec = matches[0];
      }
    }
    if (!rec) {
      setError('Cari dan pilih data pasien berdasarkan Nama Pasien atau No. RM terlebih dahulu.');
      return;
    }
    exportMortuaryPatientToPdf(rec, userName);
  };

  const handleExportExcelAll = () => {
    setError(null);
    const exportList = records.filter((r) => {
      const recYear = (r.recordDate || '').slice(0, 4);
      const recMonth = (r.recordDate || '').slice(5, 7);
      if (excelYear !== 'ALL' && recYear !== excelYear) return false;
      if (excelMonth !== 'ALL' && recMonth !== excelMonth) return false;
      return true;
    });

    if (exportList.length === 0) {
      setError('Tidak ada data riwayat mortuary pada pilihan bulan dan tahun tersebut.');
      return;
    }

    const monthName =
      excelMonth === 'ALL'
        ? 'Semua Bulan'
        : excelMonthOptions.find((m) => m.value === excelMonth)?.label ?? excelMonth;
    const yearName = excelYear === 'ALL' ? 'Semua Tahun' : excelYear;
    const periodLabel =
      excelMonth === 'ALL' && excelYear === 'ALL'
        ? 'Keseluruhan Data Riwayat Mortuary'
        : `${monthName} ${yearName}`;
    const fileSuffix =
      excelMonth === 'ALL' && excelYear === 'ALL'
        ? 'Lengkap'
        : `${excelYear === 'ALL' ? 'AllYear' : excelYear}-${excelMonth === 'ALL' ? 'AllMonth' : excelMonth}`;

    exportRowsToExcel(
      `Riwayat-Mortuary-GA-${fileSuffix}`,
      `Riwayat Pencatatan Mortuary — ${periodLabel}`,
      [
        'No Registrasi',
        'Tanggal',
        'Nama Pasien',
        'No. RM',
        'Tempat, Tanggal Lahir',
        'Dari Ruangan',
        'Keterangan Ruangan',
        'Waktu Meninggal',
        'Jam Turun',
        'Pelayanan Ambulance',
        'Keterangan Ambulance Luar',
        'Alamat Pengantaran',
        'Jam Pemanggilan Petugas',
        'Mobil in Area',
        'Mobil Out Area',
        'Diagnosa Penyakit',
        'Jenis Penyakit',
        'Ceklist APD',
        'Petugas Mortuary',
        'Nama Keluarga',
        'Petugas Security',
        'Jumlah Foto Dokumentasi',
        'Status',
      ],
      exportList.map((r) => ({
        'No Registrasi': r.registrationId,
        Tanggal: r.recordDate,
        'Nama Pasien': r.details?.patientName || '-',
        'No. RM': r.details?.noRm || r.referenceNumber,
        'Tempat, Tanggal Lahir': [r.details?.birthPlace, r.details?.birthDate].filter(Boolean).join(', ') || '-',
        'Dari Ruangan': r.details?.fromRoom || r.unit,
        'Keterangan Ruangan': r.details?.roomNote || '-',
        'Waktu Meninggal': r.details?.deathTime || '-',
        'Jam Turun': r.details?.downTime || r.recordTime,
        'Pelayanan Ambulance': r.details?.ambulanceService || '-',
        'Keterangan Ambulance Luar': r.details?.ambulanceNote || '-',
        'Alamat Pengantaran': r.details?.deliveryAddress || '-',
        'Jam Pemanggilan Petugas': r.details?.officerCallTime || '-',
        'Mobil in Area': r.details?.mobilInArea || '-',
        'Mobil Out Area': r.details?.mobilOutArea || '-',
        'Diagnosa Penyakit': r.details?.diseaseDiagnosis || '-',
        'Jenis Penyakit': r.details?.diseaseType || '-',
        'Ceklist APD':
          r.details?.apdItems && r.details.apdItems.length > 0
            ? r.details.apdItems.map((i) => `${i.item}: ${i.checked ? 'Ya' : 'Tidak'}`).join('; ')
            : '-',
        'Petugas Mortuary': r.details?.mortuaryOfficerName || r.responsibleStaff,
        'Nama Keluarga': r.details?.familyName || '-',
        'Petugas Security': r.details?.securityOfficerName || '-',
        'Jumlah Foto Dokumentasi': r.details?.documentationPhotos?.length ?? 0,
        Status: r.status,
      })),
      { generatedBy: userName, periodLabel },
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[#0B2C5F] dark:text-white">
              {sectionMode === 'history'
                ? 'Riwayat Pencatatan Mortuary'
                : 'Form Logbook & Informasi Petugas'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {sectionMode === 'history'
                ? 'Arsip lengkap pencatatan logbook layanan jenazah, informasi petugas, serta riwayat Ceklist APD kamar jenazah.'
                : 'Formulir digital data pasien, serah terima, penugasan petugas, dan dokumentasi APD.'}
            </p>
          </div>
          {sectionMode === 'form' && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('mortuary-history')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-raised text-xs font-semibold text-[#0077B6] dark:text-sky-300"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Lihat Riwayat Pencatatan ({records.length})
            </button>
          )}
        </div>

        {/* Panel Export to PDF (Bilah Pencarian Nama Pasien / No. RM) & Export to Excel (Pilihan Bulan & Tahun di atas Export to Excel) */}
        {sectionMode === 'history' && (
          <div className="glass-raised rounded-2xl p-3.5 flex flex-col lg:flex-row lg:items-start justify-between gap-3 border border-white/85 dark:border-sky-400/20">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              {canExportPatientPdf && (
                <>
                  <div className="relative flex-1 min-w-[240px] max-w-md">
                    <Search className="w-4 h-4 text-[#0B2C5F] dark:text-sky-300 absolute left-3 top-1/2 -translate-y-1/2 z-10 pointer-events-none" />
                    <input
                      type="text"
                      aria-label="Cari Nama Pasien atau No. RM"
                      value={pdfSearchQuery}
                      onFocus={() => setPdfSearchOpen(true)}
                      onBlur={() => {
                        window.setTimeout(() => setPdfSearchOpen(false), 160);
                      }}
                      onChange={(e) => {
                        setPdfSearchQuery(e.target.value);
                        setSelectedPdfPatientId('');
                        setPdfSearchOpen(true);
                      }}
                      placeholder="Cari Nama Pasien atau No. RM..."
                      className="w-full pl-9 pr-8 py-2 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700 text-xs font-medium"
                    />
                    {pdfSearchQuery && (
                      <button
                        type="button"
                        aria-label="Hapus pencarian pasien"
                        onClick={() => {
                          setPdfSearchQuery('');
                          setSelectedPdfPatientId('');
                          setPdfSearchOpen(false);
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {pdfSearchOpen && (
                      <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl bg-white/95 dark:bg-[#0B1528]/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-700 shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                        {pdfSearchMatches.length === 0 ? (
                          <div className="px-3 py-3 text-xs text-slate-400 text-center">
                            Data pasien tidak ditemukan.
                          </div>
                        ) : (
                          pdfSearchMatches.map((r) => {
                            const isSelected = r.id === selectedPdfPatientId;
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  handleSelectPdfPatient(r);
                                }}
                                className={`w-full text-left px-3 py-2 text-xs transition-colors flex items-center justify-between gap-2 ${
                                  isSelected
                                    ? 'bg-[#1D63B8]/12 text-[#0D3B7A] dark:text-sky-300'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 dark:text-white truncate">
                                    {r.details?.patientName || 'Tanpa Nama'}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                    No. RM: {r.details?.noRm || r.referenceNumber || '-'} · {r.registrationId}
                                  </div>
                                </div>
                                <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                  {r.recordDate}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleExportPdfSelected()}
                    disabled={!selectedPdfPatientId && !pdfSearchQuery.trim()}
                    className="btn-ocean inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-sm disabled:opacity-45 shrink-0 whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    Export to PDF
                  </button>
                </>
              )}
            </div>

            {/* Pill Dropdown Semua Bulan & Semua Tahun (sejajar pencarian) di atas tombol Export to Excel */}
            <div className="flex flex-col items-stretch sm:items-end gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Pilih bulan Export to Excel"
                  value={excelMonth}
                  onChange={(e) => setExcelMonth(e.target.value)}
                  className="px-3.5 py-2 rounded-full glass-sunken border border-slate-200/80 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <option value="ALL">Semua Bulan</option>
                  {excelMonthOptions.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Pilih tahun Export to Excel"
                  value={excelYear}
                  onChange={(e) => setExcelYear(e.target.value)}
                  className="px-3.5 py-2 rounded-full glass-sunken border border-slate-200/80 dark:border-slate-700 text-xs font-semibold font-mono text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <option value="ALL">Semua Tahun</option>
                  {excelYearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleExportExcelAll}
                className="btn-fresh w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-sm shrink-0 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export to Excel
              </button>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50/90 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 font-medium">
          {error}
        </div>
      )}

      {formSuccess && (
        <div className="p-3 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span className="font-semibold">{formSuccess}</span>
          <button
            type="button"
            onClick={() => setFormSuccess(null)}
            className="text-[11px] font-bold underline"
          >
            Tutup
          </button>
        </div>
      )}

      {formWarningNotice && (
        <div className="p-3.5 rounded-xl bg-amber-50/95 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-xs text-amber-900 dark:text-amber-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">{formWarningNotice}</div>
              <div className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
                Buka menu <strong>Riwayat Pencatatan Mortuary</strong> lalu klik <strong>Lengkapi</strong> untuk mengisi kolom yang masih kosong agar otomatis hilang dari Warning List Dashboard.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFormWarningNotice(null)}
            className="text-[11px] font-bold underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* ==================== SECTION MODE: FORM (2 SLIDES) ATAU MODE LENGKAPI ==================== */}
      {sectionMode === 'form' || editingRecord ? (
        <div className="space-y-4">
          {editingRecord && (
            <div className="rounded-2xl p-4 bg-gradient-to-r from-[#0B2C5F] via-[#0E5A8A] to-[#00A859] text-white shadow-md flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wide">
                    Melengkapi Data Logbook &amp; Informasi Petugas
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white/20 text-[11px] font-mono font-bold">
                    {editingRecord.registrationId}
                  </span>
                  {currentFormMissingFields.length > 0 ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/95 text-slate-950 text-[11px] font-bold">
                      <AlertTriangle className="w-3 h-3" />
                      {currentFormMissingFields.length} kolom belum lengkap
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-400/95 text-slate-950 text-[11px] font-bold">
                      <CheckCircle2 className="w-3 h-3" />
                      Siap Lengkap 100%
                    </span>
                  )}
                </div>
                {currentFormMissingFields.length > 0 && (
                  <p className="text-[11px] text-white/90">
                    Belum terisi: {currentFormMissingFields.join(', ')}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl bg-white/15 p-0.5 border border-white/25">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSlide(1);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                      slide === 1 ? 'bg-white text-[#0B2C5F]' : 'text-white/90 hover:text-white'
                    }`}
                  >
                    Slide 1
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSlide(2);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                      slide === 2 ? 'bg-white text-[#0B2C5F]' : 'text-white/90 hover:text-white'
                    }`}
                  >
                    Slide 2
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetWizardForm();
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-xs font-bold text-white"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Kembali ke Riwayat
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmitWizard} className="space-y-5">
            {/* ==================== SLIDE 1: INFORMASI PASIEN ==================== */}
            {slide === 1 && (
              <div className="glass-raised rounded-2xl p-5 sm:p-6 space-y-6 border border-white/85 dark:border-sky-400/20">
                {/* Header Slide 1 */}
                <div className="flex items-center gap-3 pb-3 border-b border-slate-200/70 dark:border-slate-800">
                  <div className="w-10 h-10 rounded-xl glass-ocean-header flex items-center justify-center text-white shadow-sm shrink-0">
                    <ClipboardCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold text-[#0D3B7A] dark:text-white tracking-tight uppercase">
                      INFORMASI PASIEN
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Lengkapi identitas pasien, pelayanan ambulance, alamat pengantaran, serta serah terima &amp; pengesahan.
                    </p>
                  </div>
                </div>

                {/* Baris 1-4: Informasi Pasien */}
                <div className="space-y-4">
                  {/* Baris 1 (2 kolom): Nama Pasien | No. RM */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Nama Pasien
                      </label>
                      <input
                        type="text"
                        disabled={!formEditable}
                        value={patientName}
                        onChange={(e) => setPatientName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700/70 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        No. RM
                      </label>
                      <input
                        type="text"
                        autoComplete="off"
                        disabled={!formEditable}
                        value={noRm}
                        onChange={(e) => setNoRm(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700/70 text-xs font-mono"
                      />
                    </div>
                  </div>

                  {/* Baris 2 (1 label, 2 kolom input): Tempat, Tanggal Lahir */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                      Tempat, Tanggal Lahir
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        disabled={!formEditable}
                        value={birthPlace}
                        onChange={(e) => setBirthPlace(e.target.value)}
                        placeholder="Tempat Lahir"
                        className="w-full px-3.5 py-2.5 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700/70 text-xs"
                      />
                      <div className="relative">
                        <Calendar className="w-3.5 h-3.5 text-[#0D3B7A] dark:text-[#00A859] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="date"
                          disabled={!formEditable}
                          value={birthDate}
                          onChange={(e) => setBirthDate(e.target.value)}
                          placeholder="dd/mm/yyyy"
                          aria-label="Tanggal Lahir"
                          className="w-full pl-9 pr-3.5 py-2.5 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700/70 text-xs font-mono dark:[color-scheme:dark]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Baris 3 (3 kolom rasio 2:1:1): Dari Ruangan | Waktu Meninggal | Jam Turun */}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Dari Ruangan
                      </label>
                      <select
                        disabled={!formEditable}
                        value={fromRoom}
                        onChange={(e) => setFromRoom(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700/70 text-xs font-medium"
                      >
                        {DARI_RUANGAN_OPTIONS.map((room) => (
                          <option key={room} value={room}>
                            {room}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-1">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Waktu Meninggal
                      </label>
                      <div className="relative">
                        <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-[#00A859] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="time"
                          disabled={!formEditable}
                          value={deathTime}
                          onChange={(e) => setDeathTime(e.target.value)}
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700/70 text-xs font-mono dark:[color-scheme:dark]"
                        />
                      </div>
                    </div>

                    <div className="md:col-span-1">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Jam Turun
                      </label>
                      <div className="relative">
                        <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-[#00A859] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="time"
                          disabled={!formEditable}
                          value={downTime}
                          onChange={(e) => setDownTime(e.target.value)}
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700/70 text-xs font-mono dark:[color-scheme:dark]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Baris 4 (1 kolom sejajar kiri): Keterangan (Optional) */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Keterangan (Optional)
                      </label>
                      <input
                        type="text"
                        disabled={!formEditable}
                        value={roomNote}
                        onChange={(e) => setRoomNote(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700/70 text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* Kartu 2: PELAYANAN AMBULANCE */}
                <div className="rounded-2xl glass-sunken p-4 sm:p-5 space-y-4 border border-white/75 dark:border-slate-700/60">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[#0D3B7A] dark:text-sky-300 uppercase tracking-wide">
                    <Ambulance className="w-4 h-4 text-[#00A859]" />
                    PELAYANAN AMBULANCE
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Pelayanan Ambulance
                      </label>
                      <select
                        disabled={!formEditable}
                        value={ambulanceService}
                        onChange={(e) => {
                          const nextVal = e.target.value as MortuaryFormDetails['ambulanceService'];
                          setAmbulanceService(nextVal);
                          if (nextVal !== 'Ambulance Luar') setAmbulanceNote('');
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white/85 dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 text-xs font-medium"
                      >
                        {AMBULANCE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                        {ambulanceService === 'Ambulance Luar' && (
                          <option value="Ambulance Luar">Ambulance Luar</option>
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Alamat Pengantaran
                      </label>
                      <input
                        type="text"
                        disabled={!formEditable}
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-full bg-white/85 dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 text-xs"
                      />
                    </div>
                  </div>

                  {/* Logika: jika pilih Ambulance Luar (legacy) maka muncul kolom Keterangan */}
                  {ambulanceService === 'Ambulance Luar' && (
                    <div className="pt-1">
                      <label className="block text-xs font-bold text-amber-700 dark:text-amber-300 mb-1.5">
                        Keterangan (Ambulance Luar)
                      </label>
                      <textarea
                        rows={3}
                        disabled={!formEditable}
                        value={ambulanceNote}
                        onChange={(e) => setAmbulanceNote(e.target.value)}
                        placeholder="Tuliskan keterangan penyedia ambulance luar, nomor polisi, nama driver, atau catatan terkait..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white/90 dark:bg-slate-900 border border-amber-300/80 dark:border-amber-700/70 text-xs resize-y"
                      />
                    </div>
                  )}
                </div>

                {/* Kartu 3: SERAH TERIMA & PENGESAHAN */}
                <div className="rounded-2xl glass-sunken p-4 sm:p-5 space-y-4 border border-white/75 dark:border-slate-700/60">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[#0D3B7A] dark:text-sky-300 uppercase tracking-wide">
                    <UserCheck className="w-4 h-4 text-[#1D63B8]" />
                    SERAH TERIMA &amp; PENGESAHAN
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {/* Kolom Kiri: Petugas Mortuary */}
                    <div className="rounded-2xl bg-white dark:bg-slate-900/70 border border-white/90 dark:border-slate-700/70 p-4 space-y-3 shadow-xs">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                          Nama Petugas Mortuary
                        </label>
                        <input
                          type="text"
                          disabled={!formEditable}
                          value={mortuaryOfficerName}
                          onChange={(e) => setMortuaryOfficerName(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <SignaturePad
                        label="Tanda Tangan Digital"
                        value={mortuaryOfficerSignature}
                        onChange={setMortuaryOfficerSignature}
                        disabled={!formEditable}
                        height={130}
                      />
                    </div>

                    {/* Kolom Kanan: Keluarga Pasien */}
                    <div className="rounded-2xl bg-white dark:bg-slate-900/70 border border-white/90 dark:border-slate-700/70 p-4 space-y-3 shadow-xs">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                          2. Nama Keluarga Pasien
                        </label>
                        <input
                          type="text"
                          disabled={!formEditable}
                          value={familyName}
                          onChange={(e) => setFamilyName(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs"
                        />
                      </div>
                      <SignaturePad
                        label="Tanda Tangan Digital"
                        value={familySignature}
                        onChange={setFamilySignature}
                        disabled={!formEditable}
                        height={130}
                      />
                    </div>
                  </div>
                </div>

                {/* Navigasi Slide 1 -> Simpan Sementara atau Lanjut ke Slide 2 */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  {formEditable ? (
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl glass-raised text-xs font-bold text-[#0D3B7A] dark:text-sky-300 border border-[#0E5A8A]/25 hover:brightness-[1.03] disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" />
                      {saving ? 'Menyimpan...' : editingRecord ? 'Simpan Perubahan' : 'Simpan'}
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={handleNextSlide}
                    className="btn-ocean inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-bold shadow-md"
                  >
                    Lanjut ke Slide 2
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* ==================== SLIDE 2: INFORMASI PETUGAS KAMAR JENAZAH, DOKUMENTASI & SECURITY ==================== */}
            {slide === 2 && (
              <div className="glass-raised rounded-2xl p-5 sm:p-6 space-y-6 border border-white/85 dark:border-sky-400/20">
                {/* Header Slide 2 */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/70 dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0D3B7A] to-[#00A859] flex items-center justify-center text-white shadow-sm shrink-0">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-sm sm:text-base font-extrabold text-[#0D3B7A] dark:text-white tracking-tight uppercase">
                        INFORMASI PETUGAS KAMAR JENAZAH, DOKUMENTASI &amp; SECURITY
                      </h2>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Pasien: <span className="font-bold text-slate-800 dark:text-slate-200">{patientName || '-'}</span> · No. RM:{' '}
                        <span className="font-mono font-bold text-[#1D63B8] dark:text-sky-300">{noRm || '-'}</span> ({fromRoom})
                      </p>
                    </div>
                  </div>
                </div>

                {/* Baris 1 (3 kolom sejajar) & Baris 2 (2 kolom sejajar) */}
                <div className="space-y-4">
                  {/* Baris 1: Jam Pemanggilan Petugas | Mobil in Area | Mobil Out Area */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Jam Pemanggilan Petugas
                      </label>
                      <div className="relative">
                        <Clock className="w-4 h-4 text-[#0D3B7A] dark:text-[#00A859] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
                        <input
                          type="time"
                          disabled={!formEditable}
                          value={officerCallTime}
                          onChange={(e) => setOfficerCallTime(e.target.value)}
                          className="w-full pl-9 pr-3.5 py-2.5 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700/70 text-xs font-mono dark:[color-scheme:dark] dark:[&::-webkit-calendar-picker-indicator]:brightness-90 dark:[&::-webkit-calendar-picker-indicator]:sepia dark:[&::-webkit-calendar-picker-indicator]:saturate-[6] dark:[&::-webkit-calendar-picker-indicator]:hue-rotate-[95deg]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Mobil in Area
                      </label>
                      <div className="relative">
                        <Clock className="w-4 h-4 text-[#0D3B7A] dark:text-[#00A859] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
                        <input
                          type="time"
                          disabled={!formEditable}
                          value={mobilInArea}
                          onChange={(e) => setMobilInArea(e.target.value)}
                          className="w-full pl-9 pr-3.5 py-2.5 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700/70 text-xs font-mono dark:[color-scheme:dark] dark:[&::-webkit-calendar-picker-indicator]:brightness-90 dark:[&::-webkit-calendar-picker-indicator]:sepia dark:[&::-webkit-calendar-picker-indicator]:saturate-[6] dark:[&::-webkit-calendar-picker-indicator]:hue-rotate-[95deg]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Mobil Out Area
                      </label>
                      <div className="relative">
                        <Clock className="w-4 h-4 text-[#0D3B7A] dark:text-[#00A859] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
                        <input
                          type="time"
                          disabled={!formEditable}
                          value={mobilOutArea}
                          onChange={(e) => setMobilOutArea(e.target.value)}
                          className="w-full pl-9 pr-3.5 py-2.5 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700/70 text-xs font-mono dark:[color-scheme:dark] dark:[&::-webkit-calendar-picker-indicator]:brightness-90 dark:[&::-webkit-calendar-picker-indicator]:sepia dark:[&::-webkit-calendar-picker-indicator]:saturate-[6] dark:[&::-webkit-calendar-picker-indicator]:hue-rotate-[95deg]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Baris 2: Diagnosa Penyakit | Jenis Penyakit */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Diagnosa Penyakit
                      </label>
                      <input
                        type="text"
                        disabled={!formEditable}
                        value={diseaseDiagnosis}
                        onChange={(e) => setDiseaseDiagnosis(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700/70 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Jenis Penyakit
                      </label>
                      <select
                        disabled={!formEditable}
                        value={diseaseType}
                        onChange={(e) => handleDiseaseTypeChange(e.target.value as MortuaryDiseaseType)}
                        className="w-full px-3.5 py-2.5 rounded-xl glass-sunken border border-slate-200/80 dark:border-slate-700/70 text-xs font-semibold"
                      >
                        <option value="">-- Pilih Jenis Penyakit --</option>
                        {DISEASE_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* SLIDE CEKLIST APD DINAMIS BERDASARKAN JENIS PENYAKIT */}
                {activeApdConfig && (
                  <div
                    className={`rounded-2xl p-4 sm:p-5 space-y-3.5 border transition-all ${
                      activeApdConfig.accent === 'rose'
                        ? 'bg-rose-50/75 dark:bg-rose-950/25 border-rose-300/80 dark:border-rose-700/60'
                        : activeApdConfig.accent === 'amber'
                        ? 'bg-amber-50/75 dark:bg-amber-950/25 border-amber-300/80 dark:border-amber-700/60'
                        : 'bg-emerald-50/75 dark:bg-emerald-950/25 border-emerald-300/80 dark:border-emerald-700/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <ShieldCheck
                            className={`w-4 h-4 ${
                              activeApdConfig.accent === 'rose'
                                ? 'text-rose-600'
                                : activeApdConfig.accent === 'amber'
                                ? 'text-amber-600'
                                : 'text-[#00A859]'
                            }`}
                          />
                          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                            {activeApdConfig.title}
                          </h3>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                          {activeApdConfig.subtitle}
                        </p>
                      </div>

                      <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg bg-white/85 dark:bg-slate-900/75 text-[#0D3B7A] dark:text-sky-300 border border-slate-200/80 dark:border-slate-700">
                        {dynamicApdItems.filter((i) => i.checked).length}/{dynamicApdItems.length} Terceklis
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {dynamicApdItems.map((it, idx) => (
                        <label
                          key={it.item}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                            it.checked
                              ? 'bg-[#00A859]/12 border-[#00A859]/50 text-slate-900 dark:text-white shadow-sm'
                              : 'bg-white/85 dark:bg-slate-900/75 border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              disabled={!formEditable}
                              checked={it.checked}
                              onChange={(e) =>
                                setDynamicApdItems((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, checked: e.target.checked } : row)),
                                )
                              }
                              className="w-4 h-4 rounded border-slate-300 text-[#00A859] focus:ring-[#00A859]"
                            />
                            <span className="font-semibold">
                              {idx + 1}. {it.item}
                            </span>
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                              it.checked
                                ? 'bg-[#00A859] text-white'
                                : it.optional
                                ? 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {it.checked ? 'Digunakan' : it.optional ? 'Opsional' : 'Belum'}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {/* Bukti Dokumentasi (Foto Camera Integrated, auto-compress) */}
                <div className="rounded-2xl glass-sunken p-4 sm:p-5 space-y-3.5 border border-white/75 dark:border-slate-700/60">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-extrabold text-[#0D3B7A] dark:text-sky-300 uppercase tracking-wide">
                        <Camera className="w-4 h-4 text-[#1D63B8]" />
                        Bukti Dokumentasi
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Pengambilan foto langsung melalui kamera terintegrasi dengan kompresi otomatis (auto-compress).
                      </p>
                    </div>

                    {formEditable && (
                      <button
                        type="button"
                        onClick={() => setCameraOpen(true)}
                        className="btn-fresh inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold shadow-sm"
                      >
                        <Camera className="w-4 h-4" />
                        Ambil Foto Kamera
                      </button>
                    )}
                  </div>

                  {documentationPhotos.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/50 dark:bg-slate-900/40 py-6 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
                      Belum ada foto dokumentasi diambil. Klik &ldquo;Ambil Foto Kamera&rdquo; untuk mengambil bukti dokumentasi.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {documentationPhotos.map((photo, idx) => (
                        <div
                          key={`${photo.fileName}-${idx}`}
                          className="relative rounded-xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-sm"
                        >
                          <img
                            src={photo.dataUrl}
                            alt={`Dokumentasi ${idx + 1}`}
                            className="w-full h-28 object-cover"
                          />
                          <div className="px-2 py-1.5 flex items-center justify-between gap-1 text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                            <span className="truncate">{(photo.sizeBytes / 1024).toFixed(0)} KB</span>
                            <span className="text-[#00A859] font-bold">Auto-Compress</span>
                          </div>
                          {formEditable && (
                            <button
                              type="button"
                              onClick={() =>
                                setDocumentationPhotos((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label="Hapus foto dokumentasi"
                              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-rose-600/90 hover:bg-rose-700 text-white flex items-center justify-center shadow"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Nama Petugas Security & Tanda Tangan Digital */}
                <div className="rounded-2xl glass-sunken p-4 sm:p-5 space-y-3 border border-white/75 dark:border-slate-700/60">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[#0D3B7A] dark:text-sky-300 uppercase tracking-wide">
                    <UserCheck className="w-4 h-4 text-[#00A859]" />
                    Pengesahan Petugas Security
                  </div>

                  <div className="rounded-2xl bg-white dark:bg-slate-900/70 border border-white/90 dark:border-slate-700/70 p-4 space-y-3 max-w-2xl shadow-xs">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Nama Petugas Security
                      </label>
                      <input
                        type="text"
                        disabled={!formEditable}
                        value={securityOfficerName}
                        onChange={(e) => setSecurityOfficerName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs"
                      />
                    </div>
                    <SignaturePad
                      label="Tanda Tangan Digital"
                      value={securityOfficerSignature}
                      onChange={setSecurityOfficerSignature}
                      disabled={!formEditable}
                      height={130}
                    />
                  </div>
                </div>

                {/* Navigasi Slide 2: Sebelumnya & Simpan */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSlide(1);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl glass-raised text-xs font-bold text-[#0D3B7A] dark:text-slate-200 hover:brightness-[1.03]"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Sebelumnya
                  </button>

                  {formEditable && (
                    <button
                      type="submit"
                      disabled={saving}
                      className="btn-fresh inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-bold shadow-md disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" />
                      {saving ? 'Menyimpan...' : editingRecord ? 'Simpan & Perbarui' : 'Simpan'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </form>
        </div>
      ) : (
        /* ==================== SECTION MODE: HISTORY (TERPADU LOGBOOK & CEKLIST APD) ==================== */
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="glass-raised rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Total Catatan</div>
                  <div className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-1">{records.length}</div>
                </div>
                <div className="glass-raised rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Dalam Penanganan</div>
                  <div className="text-2xl font-bold font-mono text-[#1D63B8] mt-1">
                    {records.filter((r) => r.status === 'Dalam Penanganan' || r.status === 'Menunggu').length}
                  </div>
                </div>
                <div className="glass-raised rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Siap Serah Terima</div>
                  <div className="text-2xl font-bold font-mono text-amber-600 mt-1">
                    {records.filter((r) => r.status === 'Siap Serah Terima').length}
                  </div>
                </div>
                <div className="glass-raised rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Selesai</div>
                  <div className="text-2xl font-bold font-mono text-[#00A859] mt-1">
                    {records.filter((r) => r.completionStatus === 'Selesai').length}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl p-4 bg-gradient-to-r from-[#0B2C5F] via-[#0E5A8A] to-[#00A859] border border-white/25 shadow-lg shadow-[#0B2C5F]/15 flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-[#0B2C5F] dark:text-sky-300 absolute left-3 top-1/2 -translate-y-1/2 z-10 pointer-events-none" />
                  <input
                    type="text"
                    aria-label="Cari Nama Pasien atau No. RM"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Cari Nama Pasien atau No. RM"
                    className="w-full pl-9 pr-8 py-2 rounded-xl bg-white/95 dark:bg-slate-900/90 text-[#0B2C5F] dark:text-white placeholder:text-[#0B2C5F]/60 dark:placeholder:text-slate-400 border border-white/70 dark:border-slate-700 text-xs font-medium shadow-sm focus:outline-none focus:ring-2 focus:ring-white/60"
                  />
                  {search && (
                    <button
                      type="button"
                      aria-label="Hapus pencarian"
                      onClick={() => {
                        setSearch('');
                        setPage(1);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 text-[#0B2C5F]/65 hover:text-[#0B2C5F] dark:text-slate-400 dark:hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <select
                  aria-label="Filter ruangan mortuary"
                  value={unitFilter}
                  onChange={(e) => {
                    setUnitFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white/95 dark:bg-slate-900/90 text-[#0B2C5F] dark:text-white border border-white/70 dark:border-slate-700 text-xs font-semibold shadow-sm focus:outline-none focus:ring-2 focus:ring-white/60"
                >
                  <option value="ALL">Semua Ruangan</option>
                  {DARI_RUANGAN_OPTIONS.map((room) => (
                    <option key={room} value={room}>
                      {room}
                    </option>
                  ))}
                </select>
                <div className="relative flex items-center">
                  <input
                    type="date"
                    aria-label="Filter tanggal mortuary"
                    value={filterDate}
                    onChange={(e) => {
                      setFilterDate(e.target.value);
                      setPage(1);
                    }}
                    className="px-3 py-2 rounded-xl bg-white/95 dark:bg-slate-900/90 text-[#0B2C5F] dark:text-white border border-white/70 dark:border-slate-700 text-xs font-mono font-semibold shadow-sm focus:outline-none focus:ring-2 focus:ring-white/60"
                  />
                  {filterDate && (
                    <button
                      type="button"
                      aria-label="Reset tanggal"
                      onClick={() => {
                        setFilterDate('');
                        setPage(1);
                      }}
                      className="ml-1.5 p-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white transition-colors"
                      title="Reset tanggal"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-2xl overflow-hidden border border-[#0E5A8A]/25 dark:border-sky-400/25 bg-gradient-to-br from-[#E6F4FA]/95 via-[#EBF9F3]/95 to-[#E1F5EC]/95 dark:from-[#071A36]/92 dark:via-[#08243A]/92 dark:to-[#07292A]/92 shadow-lg shadow-[#0B2C5F]/10">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gradient-to-r from-[#0B2C5F] via-[#0E5A8A] to-[#00A859] text-white border-b border-white/20">
                      <tr>
                        <th className="px-4 py-3.5 font-bold tracking-wide">Tanggal</th>
                        <th className="px-4 py-3.5 font-bold tracking-wide">Nama Pasien</th>
                        <th className="px-4 py-3.5 font-bold tracking-wide">No. RM</th>
                        <th className="px-4 py-3.5 font-bold tracking-wide">Dari Ruangan</th>
                        <th className="px-4 py-3.5 font-bold tracking-wide">Petugas Mortuary</th>
                        <th className="px-4 py-3.5 font-bold tracking-wide">Petugas Security</th>
                        <th className="px-4 py-3.5 font-bold tracking-wide text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#0E5A8A]/12 dark:divide-sky-400/15">
                      {loading ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-[#0B2C5F]/65 dark:text-sky-200/70">
                            Memuat catatan...
                          </td>
                        </tr>
                      ) : paged.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-[#0B2C5F]/65 dark:text-sky-200/70">
                            Tidak ada data yang cocok.
                          </td>
                        </tr>
                      ) : (
                        paged.map((rec) => {
                          const displayRm = rec.details?.noRm?.trim() || rec.referenceNumber?.trim() || '-';
                          const missingCols = getRecordMissingFields(rec);
                          return (
                            <tr
                              key={rec.id}
                              className="even:bg-[#00A859]/[0.05] hover:bg-[#0E5A8A]/[0.09] dark:even:bg-emerald-500/[0.06] dark:hover:bg-sky-400/10 transition-colors"
                            >
                              <td className="px-4 py-3 font-mono font-semibold text-[#0B2C5F] dark:text-sky-200 whitespace-nowrap">
                                {rec.recordDate || '-'}
                              </td>
                              <td className="px-4 py-3 font-semibold text-[#071E42] dark:text-white">
                                <div>{rec.details?.patientName?.trim() || '-'}</div>
                                {missingCols.length > 0 && (
                                  <div
                                    title={`Belum lengkap: ${missingCols.join(', ')}`}
                                    className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-700/60 text-[10px] font-bold"
                                  >
                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                    Belum Lengkap ({missingCols.length} kolom)
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 font-mono font-semibold text-[#0E4D8A] dark:text-emerald-300">
                                {displayRm}
                              </td>
                              <td className="px-4 py-3 font-medium text-[#0B2C5F] dark:text-slate-100">
                                {rec.details?.fromRoom || rec.unit || '-'}
                              </td>
                              <td className="px-4 py-3 text-slate-800 dark:text-slate-200 font-medium">
                                {rec.details?.mortuaryOfficerName || rec.responsibleStaff || '-'}
                              </td>
                              <td className="px-4 py-3 text-slate-800 dark:text-slate-200 font-medium">
                                {rec.details?.securityOfficerName?.trim() || '-'}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {canCompleteForm && missingCols.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => openCompleteForm(rec)}
                                      title="Lengkapi kolom yang belum terisi agar hilang dari Warning List Dashboard"
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold shadow-sm"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                      Lengkapi
                                    </button>
                                  )}
                                  {canExportPatientPdf && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedPdfPatientId(rec.id);
                                        handleExportPdfSelected(rec);
                                      }}
                                      title="Export PDF (2 Sheet) pasien ini"
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0B2C5F]/12 text-[#0B2C5F] dark:bg-sky-400/15 dark:text-sky-200 border border-[#0B2C5F]/25 dark:border-sky-400/30 hover:bg-[#0B2C5F]/20 text-[11px] font-bold"
                                    >
                                      <FileDown className="w-3.5 h-3.5" />
                                      PDF
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setDetailTarget(rec)}
                                    title="Lihat detail lengkap"
                                    className="p-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-[#0E5A8A]/25 dark:border-slate-700 text-[#0B2C5F] dark:text-sky-300 hover:bg-white dark:hover:bg-slate-800"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                  {canCompleteForm && (
                                    <button
                                      type="button"
                                      onClick={() => openCompleteForm(rec)}
                                      aria-label={`Ubah / Lengkapi ${rec.registrationId}`}
                                      title="Edit & lengkapi form logbook"
                                      className="p-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-[#0E5A8A]/25 dark:border-slate-700 text-[#00A859] hover:bg-white dark:hover:bg-slate-800"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {canDelete && (
                                    <button
                                      type="button"
                                      onClick={() => setDeleteTarget(rec)}
                                      aria-label={`Hapus ${rec.registrationId}`}
                                      className="p-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-rose-200 dark:border-rose-800/60 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="px-4 py-3 bg-gradient-to-r from-[#0B2C5F]/[0.08] via-[#0E5A8A]/[0.07] to-[#00A859]/[0.10] border-t border-[#0E5A8A]/15 dark:border-sky-400/15 flex items-center justify-between text-xs font-medium text-[#0B2C5F] dark:text-sky-100">
                  <span>
                    Menampilkan {paged.length} dari {filtered.length} catatan
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => p - 1)}
                      className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-[#0E5A8A]/25 dark:border-slate-700 text-[#0B2C5F] dark:text-sky-200 disabled:opacity-40"
                    >
                      Prev
                    </button>
                    <span className="font-mono font-semibold">
                      {page} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-[#0E5A8A]/25 dark:border-slate-700 text-[#0B2C5F] dark:text-sky-200 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
        </>
      )}

      {/* ==================== MODAL: DETAIL LENGKAP LOGBOOK MORTUARY ==================== */}
      {detailTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 border border-white/80 dark:border-slate-700 p-5 space-y-4 my-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-slate-800">
              <div>
                <div className="text-xs font-mono font-bold text-[#1D63B8] dark:text-sky-400">
                  {detailTarget.registrationId}
                </div>
                <h2 className="text-base font-bold text-[#0B2C5F] dark:text-white">
                  Detail Logbook &amp; Informasi Petugas — {detailTarget.details?.patientName || detailTarget.referenceNumber}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl glass-sunken p-3.5 space-y-1.5">
                <div className="font-extrabold text-[#0D3B7A] dark:text-sky-300 uppercase mb-1">
                  Slide 1 · Informasi Pasien
                </div>
                <div><span className="text-slate-500">Nama Pasien:</span> <strong>{detailTarget.details?.patientName || '-'}</strong></div>
                <div><span className="text-slate-500">No. RM:</span> <strong className="font-mono">{detailTarget.details?.noRm || detailTarget.referenceNumber}</strong></div>
                <div><span className="text-slate-500">TTL:</span> <strong>{[detailTarget.details?.birthPlace, detailTarget.details?.birthDate].filter(Boolean).join(', ') || '-'}</strong></div>
                <div><span className="text-slate-500">Dari Ruangan:</span> <strong>{detailTarget.details?.fromRoom || detailTarget.unit}</strong></div>
                {detailTarget.details?.roomNote && (
                  <div><span className="text-slate-500">Keterangan (Optional):</span> <strong>{detailTarget.details.roomNote}</strong></div>
                )}
                <div><span className="text-slate-500">Waktu Meninggal:</span> <strong>{detailTarget.details?.deathTime || '-'}</strong></div>
                <div><span className="text-slate-500">Jam Turun:</span> <strong>{detailTarget.details?.downTime || detailTarget.recordTime}</strong></div>
                <div><span className="text-slate-500">Pelayanan Ambulance:</span> <strong>{detailTarget.details?.ambulanceService || '-'}</strong></div>
                {detailTarget.details?.ambulanceNote && (
                  <div><span className="text-slate-500">Keterangan Ambulance Luar:</span> <strong>{detailTarget.details.ambulanceNote}</strong></div>
                )}
                <div><span className="text-slate-500">Alamat Pengantaran:</span> <strong>{detailTarget.details?.deliveryAddress || '-'}</strong></div>
              </div>

              <div className="rounded-xl glass-sunken p-3.5 space-y-1.5">
                <div className="font-extrabold text-[#0D3B7A] dark:text-sky-300 uppercase mb-1">
                  Slide 2 · Informasi Petugas Kamar Jenazah
                </div>
                <div><span className="text-slate-500">Jam Pemanggilan Petugas:</span> <strong className="font-mono">{detailTarget.details?.officerCallTime || '-'}</strong></div>
                <div><span className="text-slate-500">Mobil in Area:</span> <strong className="font-mono">{detailTarget.details?.mobilInArea || '-'}</strong></div>
                <div><span className="text-slate-500">Mobil Out Area:</span> <strong className="font-mono">{detailTarget.details?.mobilOutArea || '-'}</strong></div>
                <div><span className="text-slate-500">Diagnosa Penyakit:</span> <strong>{detailTarget.details?.diseaseDiagnosis || '-'}</strong></div>
                <div><span className="text-slate-500">Jenis Penyakit:</span> <strong>{detailTarget.details?.diseaseType || '-'}</strong></div>
                <div><span className="text-slate-500">Petugas Mortuary:</span> <strong>{detailTarget.details?.mortuaryOfficerName || detailTarget.responsibleStaff}</strong></div>
                <div><span className="text-slate-500">Keluarga:</span> <strong>{detailTarget.details?.familyName || '-'}</strong></div>
                <div><span className="text-slate-500">Petugas Security:</span> <strong>{detailTarget.details?.securityOfficerName || '-'}</strong></div>
                {detailTarget.attachmentId && (
                  <div>
                    <button
                      type="button"
                      onClick={() => handleDownloadAttachment(detailTarget.attachmentId!)}
                      className="text-[#1D63B8] hover:underline font-semibold"
                    >
                      Unduh Lampiran: {detailTarget.attachmentName || 'Berkas'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {detailTarget.details?.apdItems && detailTarget.details.apdItems.length > 0 && (
              <div className="rounded-xl glass-sunken p-3.5 space-y-2 text-xs">
                <div className="font-extrabold text-[#0D3B7A] dark:text-sky-300">
                  {detailTarget.details.apdChecklistTitle || 'Ceklist APD'}
                </div>
                <div className="flex flex-wrap gap-2">
                  {detailTarget.details.apdItems.map((it) => (
                    <span
                      key={it.item}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                        it.checked
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-500 border border-slate-200'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      {it.item}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {detailTarget.details?.documentationPhotos && detailTarget.details.documentationPhotos.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-extrabold text-[#0D3B7A] dark:text-sky-300">Bukti Dokumentasi</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {detailTarget.details.documentationPhotos.map((ph, idx) => (
                    <img
                      key={`${ph.fileName}-${idx}`}
                      src={ph.dataUrl}
                      alt={`Dokumentasi ${idx + 1}`}
                      className="w-full h-32 object-cover rounded-xl border border-slate-200 dark:border-slate-700"
                    />
                  ))}
                </div>
              </div>
            )}

            {(detailTarget.details?.mortuaryOfficerSignature ||
              detailTarget.details?.familySignature ||
              detailTarget.details?.securityOfficerSignature) && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {detailTarget.details?.mortuaryOfficerSignature && (
                  <div className="rounded-xl glass-sunken p-2.5 text-center space-y-1">
                    <div className="text-[11px] font-bold text-slate-600">TTD Petugas Mortuary</div>
                    <img
                      src={detailTarget.details.mortuaryOfficerSignature}
                      alt="TTD Petugas Mortuary"
                      className="h-20 mx-auto object-contain"
                    />
                    <div className="text-[11px] font-semibold">{detailTarget.details.mortuaryOfficerName || '-'}</div>
                  </div>
                )}
                {detailTarget.details?.familySignature && (
                  <div className="rounded-xl glass-sunken p-2.5 text-center space-y-1">
                    <div className="text-[11px] font-bold text-slate-600">TTD Keluarga</div>
                    <img
                      src={detailTarget.details.familySignature}
                      alt="TTD Keluarga"
                      className="h-20 mx-auto object-contain"
                    />
                    <div className="text-[11px] font-semibold">{detailTarget.details.familyName || '-'}</div>
                  </div>
                )}
                {detailTarget.details?.securityOfficerSignature && (
                  <div className="rounded-xl glass-sunken p-2.5 text-center space-y-1">
                    <div className="text-[11px] font-bold text-slate-600">TTD Security</div>
                    <img
                      src={detailTarget.details.securityOfficerSignature}
                      alt="TTD Security"
                      className="h-20 mx-auto object-contain"
                    />
                    <div className="text-[11px] font-semibold">{detailTarget.details.securityOfficerName || '-'}</div>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                className="btn-ocean px-4 py-2 rounded-xl text-xs font-semibold"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: EDIT STATUS MORTUARY ==================== */}
      {modalOpen && editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 border border-white/80 dark:border-slate-700 p-5 shadow-xl space-y-4"
          >
            <h2 className="text-base font-bold text-[#0B2C5F] dark:text-white">
              Perbarui {editing.registrationId}
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Status Penanganan</label>
                <select
                  value={editStatus}
                  onChange={(e) => {
                    const v = e.target.value as MortuaryRecord['status'];
                    setEditStatus(v);
                    if (v === 'Selesai') setEditCompletionStatus('Selesai');
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="Menunggu">Menunggu</option>
                  <option value="Dalam Penanganan">Dalam Penanganan</option>
                  <option value="Siap Serah Terima">Siap Serah Terima</option>
                  <option value="Selesai">Selesai</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Status Penyelesaian</label>
                <select
                  value={editCompletionStatus}
                  onChange={(e) => setEditCompletionStatus(e.target.value as 'Belum Selesai' | 'Selesai')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="Belum Selesai">Belum Selesai</option>
                  <option value="Selesai">Selesai</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Petugas Penanggung Jawab</label>
              <input
                type="text"
                required
                value={editResponsibleStaff}
                onChange={(e) => setEditResponsibleStaff(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Catatan</label>
              <textarea
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Lampiran Dokumen (Opsional)</label>
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900">
                <FileUp className="w-4 h-4 text-[#1D63B8]" />
                <span>{editAttachmentLabel || 'Unggah Berkas / Surat Keterangan'}</span>
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => handleFileUpload(e.target.files?.[0])}
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-ocean px-4 py-2 rounded-xl text-xs font-semibold"
              >
                {saving ? 'Menyimpan...' : 'Simpan Catatan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== CAMERA CAPTURE MODAL (INTEGRATED, AUTO-COMPRESS) ==================== */}
      <CameraCaptureModal
        open={cameraOpen}
        title="Bukti Dokumentasi Kamar Jenazah"
        subtitle="Foto langsung dari kamera terintegrasi dengan auto-compress JPEG."
        filePrefix="mortuary_doc"
        onClose={() => setCameraOpen(false)}
        onCapture={handleCameraCapture}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Catatan Mortuary"
        description={`Apakah Anda yakin ingin menghapus catatan ${deleteTarget?.registrationId}? Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Ya, Hapus"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
