export type ErpRoleCode = 'SUPER_ADMIN' | 'ADMIN' | 'USER' | 'VIEWER';

export type PermissionFlagKey = 'canView' | 'canCreate' | 'canEdit' | 'canDelete' | 'canApprove';

export interface RoleMatrixSubItem {
  key: string;
  label: string;
}

export interface RoleMatrixGroup {
  number: number;
  id: string;
  label: string;
  moduleKey?: string;
  children?: RoleMatrixSubItem[];
}

export const ROLE_MATRIX_TREE: RoleMatrixGroup[] = [
  {
    number: 1,
    id: 'group-dashboard',
    label: 'Dashboard',
    children: [
      { key: 'dashboard-rapor-kendaraan', label: 'Rapor Kendaraan' },
      { key: 'dashboard-operational-checklist', label: 'Operational Checklist Monitoring' },
      { key: 'dashboard-facility-tour', label: 'Facility Tour Monitoring' },
      { key: 'dashboard-work-program', label: 'Monthly Work Program' },
      { key: 'dashboard-risk-register', label: 'Monthly Risk Register' },
      { key: 'dashboard-meeting-room', label: 'Meeting Room Utilization' },
      { key: 'dashboard-budget-monitoring', label: 'Budget Monitoring' },
      { key: 'dashboard-warning-list', label: 'Warning List' },
    ],
  },
  {
    number: 2,
    id: 'group-mortuary',
    label: 'Pengelolaan Kamar Jenazah (Mortuary)',
    children: [
      { key: 'mortuary', label: 'Form Logbook & Informasi Petugas' },
      { key: 'mortuary-history', label: 'Riwayat Pencatatan Mortuary' },
    ],
  },
  {
    number: 3,
    id: 'group-assets',
    label: 'Aset Non Medis',
    moduleKey: 'assets',
  },
  {
    number: 4,
    id: 'group-parking',
    label: 'Pengelolaan Parkir',
    children: [
      { key: 'parking-cards', label: 'Kartu Parkir' },
      { key: 'access-cards', label: 'Kartu Akses' },
      { key: 'parking-revenue', label: 'Pendapatan Parkir' },
      { key: 'audits', label: 'Audit' },
    ],
  },
  {
    number: 5,
    id: 'group-driver',
    label: 'Driver & Transport',
    children: [
      { key: 'fleet', label: 'Ceklist Kendaraan Operasional' },
      { key: 'vehicle-maintenance', label: 'Perawatan Kendaraan' },
      { key: 'fleet-usage', label: 'Rekap Pemakaian Kendaraan' },
    ],
  },
  {
    number: 6,
    id: 'group-sla',
    label: 'SLA',
    moduleKey: 'sla',
  },
  {
    number: 7,
    id: 'group-security',
    label: 'Security',
    moduleKey: 'security',
  },
  {
    number: 8,
    id: 'group-cleaning',
    label: 'Cleaning Service',
    moduleKey: 'cleaning',
  },
  {
    number: 9,
    id: 'group-linen',
    label: 'Linen & Laundry',
    moduleKey: 'linen',
  },
  {
    number: 10,
    id: 'group-hygiene',
    label: 'Hygiene',
    moduleKey: 'hygiene',
  },
  {
    number: 11,
    id: 'group-perizinan',
    label: 'Perizinan',
    children: [
      { key: 'vehicle-tax', label: 'Perizinan Kendaraan' },
      { key: 'perizinan-outsource', label: 'Perizinan Outsource' },
      { key: 'perizinan-tenant', label: 'Perizinan Tenant' },
    ],
  },
  {
    number: 12,
    id: 'group-budget',
    label: 'Budget',
    moduleKey: 'budget',
  },
];

export const DASHBOARD_MATRIX_KEYS = [
  'dashboard-rapor-kendaraan',
  'dashboard-operational-checklist',
  'dashboard-facility-tour',
  'dashboard-work-program',
  'dashboard-risk-register',
  'dashboard-meeting-room',
  'dashboard-budget-monitoring',
  'dashboard-warning-list',
] as const;

export const ROLE_MATRIX_ALL_KEYS: string[] = ROLE_MATRIX_TREE.flatMap((g) =>
  g.children ? g.children.map((c) => c.key) : g.moduleKey ? [g.moduleKey] : [],
);

export type DashboardOperationalSubMenuId =
  | 'dashboard-facility-tour'
  | 'dashboard-operational-checklist'
  | 'dashboard-work-program'
  | 'dashboard-risk-register'
  | 'dashboard-meeting-room'
  | 'dashboard-budget-monitoring';

export type DashboardSubMenuId =
  | 'dashboard'
  | 'dashboard-rapor-kendaraan'
  | 'dashboard-warning-list'
  | DashboardOperationalSubMenuId;

export const DASHBOARD_SUB_MENU_CATALOG: Array<{
  id: DashboardOperationalSubMenuId;
  label: string;
  description: string;
}> = [
  {
    id: 'dashboard-facility-tour',
    label: 'Facility Tour Monitoring',
    description: 'Rekap temuan pekerjaan aktif, bukti foto temuan, dan pembaruan status tindak lanjut.',
  },
  {
    id: 'dashboard-operational-checklist',
    label: 'Operational Checklist Monitoring',
    description: 'Pemantauan pelaksanaan dan pencapaian checklist aktivitas operasional tim General Affairs (GA) secara berkala.',
  },
  {
    id: 'dashboard-work-program',
    label: 'Monthly Work Program',
    description: 'Program kerja bulan berjalan, persentase progres, dan notifikasi H-7 bulan berikutnya.',
  },
  {
    id: 'dashboard-risk-register',
    label: 'Monthly Risk Register',
    description: 'Daftar risiko GA bulan berjalan, tingkat risiko, rencana mitigasi, dan tindak lanjut.',
  },
  {
    id: 'dashboard-meeting-room',
    label: 'Meeting Room Utilization',
    description: 'Pemakaian dan ketersediaan ruang meeting secara harian (slot waktu terpakai vs tersedia).',
  },
  {
    id: 'dashboard-budget-monitoring',
    label: 'Budget Monitoring',
    description: 'Realisasi anggaran GA bulan berjalan, grafik Budget vs Actual, dan sisa anggaran.',
  },
];

export type ErpMenuId =
  | DashboardSubMenuId
  | 'mortuary'
  | 'mortuary-history'
  | 'assets'
  | 'parking-cards'
  | 'access-cards'
  | 'fleet'
  | 'fleet-usage'
  | 'parking-revenue'
  | 'vehicle-maintenance'
  | 'vehicle-tax'
  | 'audit-parking'
  | 'audit-registration'
  | 'audit-cashier'
  | 'sla'
  | 'inspection-daily'
  | 'inspection-weekly'
  | 'reports'
  | 'master-data'
  | 'users'
  | 'settings'
  | 'dashboard-access'
  | 'database-worksheet'
  | 'div-security-patrol'
  | 'div-security-visitor'
  | 'div-security-cctv'
  | 'div-cleaning-sweeping'
  | 'div-linen-stock'
  | 'div-linen-damage'
  | 'div-linen-storage'
  | 'div-driver-ambulance'
  | 'div-hygiene-kendaraan'
  | 'div-hygiene-periodik'
  | 'div-hygiene-coating'
  | 'div-hygiene-kulkas'
  | 'div-hygiene-sputum'
  | 'div-hygiene-dispenser'
  | 'div-hygiene-logistik'
  | 'div-hygiene-sabun'
  | 'div-hygiene-tisu'
  | 'div-hygiene-probin'
  | 'div-hygiene-promat'
  | 'div-hygiene-b3'
  | 'div-hygiene-pest'
  | 'div-hygiene-audit'
  | 'div-perizinan-track'
  | 'div-perizinan-alarm'
  | 'div-perizinan-sla'
  | 'div-budget-mon'
  | 'div-budget-rab'
  | 'div-budget-verif';

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'approve';

export interface RolePermissionEntry {
  moduleKey: string;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canApprove: boolean;
}

export interface ErpRole {
  id: string;
  code: ErpRoleCode;
  name: string;
  description: string;
}

export interface ErpUser {
  id: string;
  name: string;
  email: string;
  employeeId: string;
  roleId: string;
  roleCode: ErpRoleCode;
  roleName: string;
  departmentId: string | null;
  departmentName: string | null;
  divisionScope?: string | null;
  subDivisionScope?: string | null;
  status: 'Aktif' | 'Nonaktif';
  createdAt: string;
}

export const GA_DIVISION_CATALOG: Array<{
  division: string;
  subDivisions: string[];
}> = [
  {
    division: 'Semua Bagian',
    subDivisions: ['Seluruh Sub-Bagian'],
  },
  {
    division: 'Pengelolaan Kamar Jenazah (Mortuary)',
    subDivisions: ['Registrasi Mortuary', 'Checklist APD'],
  },
  {
    division: 'Aset Non Medis',
    subDivisions: ['Inventaris & Tagging Aset', 'Mutasi & Pemeliharaan'],
  },
  {
    division: 'Pengelolaan Parkir',
    subDivisions: ['Kartu Parkir', 'Kartu Akses', 'Pendapatan Parkir', 'Audit Parkir & Kasir'],
  },
  {
    division: 'SLA',
    subDivisions: ['Rekap SLA', 'Daily Inspection', 'Weekly Inspection'],
  },
  {
    division: 'Perizinan',
    subDivisions: ['Masa Berlaku Izin', 'Alarm Kadaluarsa (K3/B3)', 'SLA Perpanjangan'],
  },
  {
    division: 'Budget',
    subDivisions: ['Alokasi vs Realisasi', 'Pengajuan RAB Perbaikan', 'Verifikasi Mingguan/Bulan'],
  },
  {
    division: 'Security',
    subDivisions: ['Patroli', 'Visitor', 'Laporan CCTV Non Terintegrasi'],
  },
  {
    division: 'Cleaning Service',
    subDivisions: ['Kebersihan & Sweeping'],
  },
  {
    division: 'Linen & Laundry',
    subDivisions: ['Stok Linen & Wash', 'Kerusakan Kain', 'Audit Storage Linen'],
  },
  {
    division: 'Driver & Transport',
    subDivisions: ['Armada & Jadwal Driver', 'Perawatan Kendaraan', 'Pajak & KIR Kendaraan', 'SLA Ambulance'],
  },
  {
    division: 'Hygiene',
    subDivisions: [
      'Kebersihan Kendaraan Operasional',
      'Kebersihan Periodik',
      'Coating & Kristal Periodik',
      'Ceklist Pembersihan Kulkas',
      'Ceklist Pembersihan Wastafel Sputum',
      'Ceklist Pembersihan Dispenser',
      'Laporan Logistik',
      'Sabun & Sanitizer',
      'Tisu',
      'Pro bin',
      'Pro Mat',
      'Limbah B3 & Medis',
      'Pest Control & Uji Lab',
      'Audit Hygiene RS',
    ],
  },
];

export interface ErpAuthStatus {
  superAdminClaimed: boolean;
  envAdminConfigured: boolean;
  hasDbSuperAdmin?: boolean;
  firstManualSuperAdminAvailable?: boolean;
  totalUsers: number;
}

export interface DepartmentRecord {
  id: string;
  code: string;
  name: string;
  headName: string;
}

export interface LocationRecord {
  id: string;
  code: string;
  name: string;
  floor: string;
  building: string;
}

export interface AssetCategoryRecord {
  id: string;
  code: string;
  name: string;
  description: string;
}

export interface MasterItemRecord {
  id: string;
  categoryType:
    | 'staff'
    | 'asset_location'
    | 'parking_type'
    | 'card_type'
    | 'access_level'
    | 'audit_checklist'
    | 'inspection_checklist'
    | 'sla_category'
    | 'service_type'
    | 'tax_type';
  code: string;
  name: string;
  description: string;
  isActive: boolean;
}

export type MortuaryDiseaseType = '' | 'Menular' | 'Tidak Menular' | 'Antraks' | 'Ebola';

export interface MortuaryDocumentationPhoto {
  dataUrl: string;
  fileName: string;
  sizeBytes: number;
}

export interface MortuaryFormDetails {
  patientName: string;
  noRm: string;
  birthPlace: string;
  birthDate: string;
  fromRoom: string;
  roomNote?: string;
  deathTime: string;
  downTime: string;
  ambulanceService:
    | 'Ambulance Rekan MHKN'
    | 'Ambulance MHKN'
    | 'Ambulance Keluarga / Pribadi'
    | 'Tidak Menggunakan Ambulance'
    | 'Ambulance Luar';
  ambulanceNote: string;
  deliveryAddress: string;
  mortuaryOfficerName: string;
  mortuaryOfficerSignature: string;
  familyName: string;
  familySignature: string;
  officerCallTime: string;
  mobilInArea: string;
  mobilOutArea: string;
  diseaseDiagnosis: string;
  diseaseType: MortuaryDiseaseType;
  apdChecklistTitle: string;
  apdItems: Array<{ item: string; checked: boolean; optional?: boolean }>;
  documentationPhotos: MortuaryDocumentationPhoto[];
  securityOfficerName: string;
  securityOfficerSignature: string;
}

export interface MortuaryRecord {
  id: string;
  registrationId: string;
  recordDate: string;
  recordTime: string;
  referenceNumber: string;
  unit: string;
  status: 'Menunggu' | 'Dalam Penanganan' | 'Siap Serah Terima' | 'Selesai';
  responsibleStaff: string;
  notes: string;
  attachmentId: string | null;
  attachmentName?: string | null;
  completionStatus: 'Belum Selesai' | 'Selesai';
  details?: Partial<MortuaryFormDetails>;
  createdAt: string;
}

export interface MortuaryApdItem {
  item: string;
  checked: boolean;
  note?: string;
}

export interface MortuaryApdChecklistRecord {
  id: string;
  checklistCode: string;
  checkDate: string;
  shift: 'Pagi' | 'Siang' | 'Malam';
  inspector: string;
  officerName: string;
  items: MortuaryApdItem[];
  score: number;
  status: 'Lengkap' | 'Perlu Penggantian' | 'Tidak Lengkap';
  notes: string;
  createdAt: string;
}

export interface AssetRecord {
  id: string;
  assetCode: string;
  name: string;
  categoryId: string;
  categoryName: string;
  description: string;
  locationId: string;
  locationName: string;
  departmentId: string;
  departmentName: string;
  purchaseDate: string;
  purchaseValue: number;
  condition: 'Baik' | 'Perlu Perbaikan' | 'Rusak';
  responsiblePerson: string;
  status: 'Aktif' | 'Pemeliharaan' | 'Dipindahkan' | 'Dihapuskan';
  photoUrl: string;
  qrCode: string;
  notes: string;
  createdAt: string;
}

export interface AssetTransferRecord {
  id: string;
  assetId: string;
  assetCode: string;
  assetName: string;
  fromLocation: string;
  toLocation: string;
  fromDepartment: string;
  toDepartment: string;
  transferDate: string;
  transferredBy: string;
  notes: string;
}

export interface AssetMaintenanceRecord {
  id: string;
  assetId: string;
  assetCode: string;
  assetName: string;
  maintenanceDate: string;
  maintenanceType: string;
  vendor: string;
  cost: number;
  status: 'Terjadwal' | 'Proses' | 'Selesai';
  notes: string;
}

export interface ParkingCardRecord {
  id: string;
  cardNumber: string;
  holderName: string;
  employeeId: string;
  departmentId: string;
  departmentName: string;
  vehiclePlate: string;
  cardType: string;
  registrationDate: string;
  activationDate: string | null;
  expirationDate: string;
  status: 'Active' | 'Inactive' | 'Lost' | 'Blocked' | 'Returned';
  responsibleStaff: string;
  notes: string;
}

export interface AccessCardRecord {
  id: string;
  cardNumber: string;
  holderName: string;
  employeeId: string;
  departmentId: string;
  departmentName: string;
  accessLevel: string;
  accessLocation: string;
  registrationDate: string;
  activationDate: string | null;
  expirationDate: string;
  status: 'Active' | 'Inactive' | 'Blocked' | 'Returned' | 'Lost';
  responsibleStaff: string;
  notes: string;
}

export interface CardHistoryRecord {
  id: string;
  cardKind: 'parking' | 'access';
  cardId: string;
  action: string;
  actor: string;
  notes: string;
  createdAt: string;
}

export interface VehicleRecord {
  id: string;
  vehicleCode: string;
  name: string;
  plateNumber: string;
  brand: string;
  model: string;
  vehicleType: string;
  year: number;
  driver: string;
  departmentId: string;
  departmentName: string;
  fuelType: string;
  currentOdometer: number;
  status: 'Available' | 'In Use' | 'Maintenance' | 'Unavailable';
  taxDueDate: string;
  serviceDueDate: string;
  insurance: string;
  notes: string;
}

export interface VehicleUsageRecord {
  id: string;
  usageCode: string;
  vehicleId: string;
  vehicleCode: string;
  vehicleName: string;
  plateNumber: string;
  driver: string;
  requester: string;
  departmentId: string;
  departmentName: string;
  destination: string;
  purpose: string;
  usageDate: string;
  departureTime: string;
  returnTime: string;
  initialOdometer: number;
  finalOdometer: number;
  distance: number;
  fuelLiters: number;
  cost: number;
  approvalStatus: 'Menunggu' | 'Disetujui' | 'Ditolak' | 'Selesai';
  remarks: string;
}

export interface VehicleMaintenanceRecord {
  id: string;
  maintenanceCode: string;
  vehicleId: string;
  vehicleCode: string;
  vehicleName: string;
  plateNumber: string;
  serviceType: string;
  serviceDate: string;
  odometer: number;
  workshop: string;
  serviceCost: number;
  nextServiceDate: string;
  nextServiceOdometer: number;
  status: 'Planned' | 'In Progress' | 'Completed' | 'Overdue';
  invoiceRef: string;
  notes: string;
}

export interface VehicleTaxRecord {
  id: string;
  taxCode: string;
  vehicleId: string;
  vehicleCode: string;
  vehicleName: string;
  plateNumber: string;
  taxType: string;
  dueDate: string;
  amount: number;
  paymentStatus: 'Belum Bayar' | 'Diproses' | 'Lunas';
  paymentDate: string | null;
  paymentEvidence: string;
  pic: string;
  notes: string;
}

export interface VehicleWashScheduleRecord {
  id: string;
  washCode: string;
  vehicleId: string;
  vehicleCode: string;
  vehicleName: string;
  plateNumber: string;
  washDate: string;
  washType: string;
  location: string;
  pic: string;
  status: 'Terjadwal' | 'Selesai' | 'Belum Terlaksana' | 'Tidak Sesuai';
  notes: string;
}

export interface VehicleCardUsageRecord {
  id: string;
  recordCode: string;
  cardType: 'RFID' | 'Elektronik';
  cardNumber: string;
  vehicleId: string;
  vehicleCode: string;
  vehicleName: string;
  plateNumber: string;
  driver: string;
  usageDate: string;
  location: string;
  purpose: string;
  fuelLiters: number;
  amount: number;
  balanceAfter: number;
  status: 'Selesai' | 'Belum Terlaksana' | 'Tidak Sesuai';
  notes: string;
}

export interface ParkingTransactionRecord {
  id: string;
  txCode: string;
  txDate: string;
  shift: 'Pagi' | 'Siang' | 'Malam';
  cashier: string;
  parkingType: string;
  transactionCount: number;
  grossRevenue: number;
  discount: number;
  refund: number;
  netRevenue: number;
  cashPayment: number;
  nonCashPayment: number;
  settlementStatus: 'Settled' | 'Pending' | 'Selisih';
  notes: string;
}

export type AuditType = 'Parking Audit' | 'Registration Audit' | 'Cashier Audit';

export interface AuditChecklistRow {
  id: string;
  auditId: string;
  itemText: string;
  checked: boolean;
  remarks: string;
}

export interface AuditFindingRow {
  id: string;
  auditId: string;
  findingText: string;
  severity: 'Tinggi' | 'Sedang' | 'Rendah';
  status: 'Open' | 'In Progress' | 'Closed';
  correctiveAction: string;
  pic: string;
  dueDate: string;
  closedAt: string | null;
}

export interface AuditRecord {
  id: string;
  auditCode: string;
  auditType: AuditType;
  auditDate: string;
  auditor: string;
  location: string;
  shift: string;
  correctiveAction: string;
  pic: string;
  dueDate: string;
  status: 'Open' | 'In Progress' | 'Closed' | 'Overdue';
  closingDate: string | null;
  evidenceRef: string;
  checklists: AuditChecklistRow[];
  findings: AuditFindingRow[];
}

export interface SlaRecord {
  id: string;
  slaCode: string;
  category: string;
  departmentId: string;
  departmentName: string;
  requestDate: string;
  targetDate: string;
  actualDate: string | null;
  responsiblePerson: string;
  status: 'Tercapai' | 'Terlewat' | 'Menunggu';
  notes: string;
}

export interface InspectionCheckItem {
  item: string;
  passed: boolean;
  note?: string;
}

export interface InspectionRecord {
  id: string;
  inspectionCode: string;
  inspectionType: 'Daily' | 'Weekly';
  inspectionDate: string;
  inspector: string;
  location: string;
  checklist: InspectionCheckItem[];
  findings: string;
  evidenceRef: string;
  correctiveAction: string;
  pic: string;
  dueDate: string;
  status: 'Open' | 'In Progress' | 'Closed' | 'Overdue';
  score: number;
}

export interface ActivityLogRecord {
  id: string;
  userId: string;
  userName: string;
  userRole: string;
  moduleKey: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface ReportHistoryRecord {
  id: string;
  reportCode: string;
  category: string;
  periodType: string;
  dateFrom: string;
  dateTo: string;
  generatedBy: string;
  createdAt: string;
  summaryJson: string;
}

export interface AppSettings {
  companyName: string;
  divisionName: string;
  hospitalAddress: string;
  city: string;
  approvalTitle: string;
  approverName: string;
}

export interface DashboardNotification {
  id: string;
  type: 'service' | 'tax' | 'audit' | 'sla' | 'facility-tour';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  subtitle: string;
  dueDate: string;
  targetMenu: ErpMenuId;
}

export interface FacilityTourPhotoAttachment {
  attachmentId: string;
  fileName: string;
}

export const FACILITY_TOUR_LOCATIONS = [
  'MHKN - Basement',
  'MHKN - Lantai 1',
  'MHKN - Lantai 2',
  'MHKN - Lantai 3',
  'MHKN - Lantai 5',
  'MHKN - Lantai 6',
  'MHKN - Lantai 7',
  'MHKN - Lantai 8',
  'MHKN - Lantai 9',
  'MHKN - Lantai 10',
] as const;

export const FACILITY_TOUR_RESPONSIBLE_UNITS = [
  'Security',
  'HK - Staff GA',
  'HK - Staff Kebersihan',
  'HK - Linen',
  'HK - Asset',
  'HK - Security',
  'Cleaning Service',
  'Driver operasional',
  'Driver ambulance',
] as const;

export interface FacilityTourRecord {
  id: string;
  tourCode: string;
  tourDate: string;
  dueDate: string;
  area: string;
  divisionScope: string;
  subDivisionScope: string;
  responsibleUnit?: string;
  findingTitle: string;
  pic: string;
  priority: 'Rendah' | 'Sedang' | 'Tinggi';
  followUpAction: string;
  photoAttachmentId?: string | null;
  photoName?: string | null;
  photoAttachments?: FacilityTourPhotoAttachment[];
  signatureData?: string | null;
  status: 'Temuan Baru' | 'Dalam Proses' | 'Selesai';
  completedAt?: string | null;
  completedBy?: string;
  updatedAt: string;
}

export interface ChecklistDetailItem {
  item: string;
  checked: boolean;
}

export interface OperationalChecklistMonitorRecord {
  id: string;
  checklistCode: string;
  cadence: 'Harian' | 'Mingguan' | 'Bulanan';
  divisionScope: string;
  subDivisionScope: string;
  title: string;
  pic: string;
  dueDate: string;
  completedItems: number;
  totalItems: number;
  completionRate: number;
  status: 'Belum Mulai' | 'Berjalan' | 'Selesai';
  items?: ChecklistDetailItem[];
}

export interface DashboardSubMenuRuleEntry {
  subMenuId: DashboardOperationalSubMenuId;
  label: string;
  adminAllowed: boolean;
  adminCanCreate: boolean;
  adminCanUpdate: boolean;
  userAllowed: boolean;
  userCanInput: boolean;
}

export interface DashboardUserAccessOverride {
  allowedSubMenu?: DashboardOperationalSubMenuId;
  allowedSubMenus?: DashboardOperationalSubMenuId[];
}

export interface DashboardAccessRules {
  enforceAdminDivisionScope: boolean;
  enforceUserSingleDivision: boolean;
  userDefaultDivisionScope: string;
  userDefaultSubMenu: DashboardOperationalSubMenuId;
  subMenus: DashboardSubMenuRuleEntry[];
  userOverrides: Record<string, DashboardUserAccessOverride>;
}

export interface FleetComplianceAlertItem {
  id: string;
  kind: 'Servis' | 'KIR' | 'Pajak';
  vehicleCode: string;
  vehicleName: string;
  plateNumber: string;
  title: string;
  dueDate: string;
  daysRemaining: number;
  tier: string;
  targetMenu: ErpMenuId;
}

export interface FleetComplianceTileSummary {
  kind: 'Servis' | 'KIR' | 'Pajak';
  title: string;
  vehicleLabel: string;
  plateNumber: string;
  dueDate: string;
  daysRemaining: number;
  statusLabel: string;
  targetMenu: ErpMenuId;
}

export interface DashboardFleetDailyUnitStatus {
  plateNumber: string;
  vehicleLabel: string;
  kind: 'mobil' | 'ambulance' | 'motor';
  column: 1 | 2;
  shifts: {
    P: boolean;
    S: boolean;
    M: boolean;
  };
}

export interface DashboardFleetDailyChecklistSummary {
  date: string;
  pendingVehicleCount: number;
  totalVehicles: number;
  shifts: {
    P: { checkedCount: number; totalCount: number; completed: boolean };
    S: { checkedCount: number; totalCount: number; completed: boolean };
    M: { checkedCount: number; totalCount: number; completed: boolean };
  };
  units: DashboardFleetDailyUnitStatus[];
}

export interface MonthlyWorkProgramRecord {
  id: string;
  programCode: string;
  monthPeriod: string;
  divisionScope: string;
  title: string;
  pic: string;
  targetDate: string;
  progressPct: number;
  status: 'Belum Mulai' | 'Berjalan' | 'Selesai';
  notes: string;
}

export interface MonthlyRiskRecord {
  id: string;
  riskCode: string;
  monthPeriod: string;
  divisionScope: string;
  riskTitle: string;
  riskLevel: 'Rendah' | 'Sedang' | 'Tinggi' | 'Kritis';
  impact: string;
  mitigationPlan: string;
  mitigationStatus: 'Terbuka' | 'Dalam Mitigasi' | 'Terkendali';
  followUp: string;
  pic: string;
}

export interface MeetingRoomSlot {
  slotLabel: string;
  bookingId: string | null;
  status: 'Tersedia' | 'Terpakai';
  title: string;
  organizer: string;
  divisionScope: string;
  notes?: string;
  targetRoomName?: string;
}

export interface MeetingRoomBookingItem {
  id: string;
  bookingDate: string;
  slotLabel: string;
  title: string;
  organizer: string;
  divisionScope: string;
  notes?: string;
  targetRoomName?: string;
}

export interface MeetingRoomUtilizationRoom {
  id: string;
  roomCode: string;
  name: string;
  floor: string;
  capacity: number;
  slots: MeetingRoomSlot[];
  bookings?: MeetingRoomBookingItem[];
}

export interface BudgetMonitoringDivisionRow {
  divisionName: string;
  allocatedAmount: number;
  realizedAmount: number;
  remainingAmount: number;
  utilizationRate: number;
}

export interface ErpDashboardSummary {
  kpis: {
    totalAssets: number;
    totalAssetValue: number;
    totalVehicles: number;
    availableVehicles: number;
    parkingRevenueNet: number;
    parkingRevenuePrev: number;
    auditCompletionRate: number;
    completedAudits: number;
    totalAudits: number;
    upcomingServicesCount: number;
    overdueServicesCount: number;
    upcomingTaxesCount: number;
    overdueTaxesCount: number;
  };
  charts: {
    parkingMonthly: Array<{ label: string; net: number; gross: number; transactions: number }>;
    parkingDaily: Array<{ label: string; net: number; cash: number; nonCash: number }>;
    vehicleStatus: Array<{ label: string; count: number; color: string }>;
    parkingCardStatus: Array<{ label: string; count: number; color: string }>;
    accessCardStatus: Array<{ label: string; count: number; color: string }>;
    auditOverview: {
      completed: number;
      open: number;
      overdue: number;
      inProgress: number;
      progressPercentage: number;
    };
  };
  vehicles: VehicleRecord[];
  upcomingActivities: Array<{
    id: string;
    category: 'Servis Kendaraan' | 'Pajak Kendaraan' | 'Audit' | 'Inspeksi' | 'Batas SLA' | 'Facility Tour';
    title: string;
    subtitle: string;
    dueDate: string;
    severity: 'critical' | 'warning' | 'info';
    targetMenu: ErpMenuId;
  }>;
  recentActivities: ActivityLogRecord[];
  notifications: DashboardNotification[];
  facilityTours: {
    activeItems: FacilityTourRecord[];
    completedItems?: FacilityTourRecord[];
    totalCount: number;
    completedCount: number;
  };
  operationalChecklistMonitor: {
    items: OperationalChecklistMonitorRecord[];
    fleetAlerts: FleetComplianceAlertItem[];
    fleetComplianceSummary?: {
      servis: FleetComplianceTileSummary;
      kir: FleetComplianceTileSummary;
      pajak: FleetComplianceTileSummary;
    };
    fleetDailyStatus?: DashboardFleetDailyChecklistSummary;
  };
  workPrograms: {
    currentMonth: string;
    nextMonth: string;
    isH7Window: boolean;
    daysToNextMonth: number;
    activeItems: MonthlyWorkProgramRecord[];
    completedCount: number;
    nextMonthItems: MonthlyWorkProgramRecord[];
  };
  riskRegister: MonthlyRiskRecord[];
  meetingRooms: {
    selectedDate: string;
    totalSlots: number;
    usedSlots: number;
    availableSlots: number;
    totalRooms?: number;
    usedRooms?: number;
    availableRooms?: number;
    rooms: MeetingRoomUtilizationRoom[];
  };
  budgetMonitoring: {
    currentMonth: string;
    totalBudget: number;
    totalActual: number;
    remainingBudget: number;
    utilizationRate: number;
    divisions: BudgetMonitoringDivisionRow[];
  };
  dashboardAccessRules?: DashboardAccessRules;
  warningList?: DashboardWarningItem[];
}

export interface DashboardWarningItem {
  id: string;
  title: string;
  detail: string;
  category: string;
  ruleLabel: string;
  severity: 'critical' | 'warning';
  dueDate?: string;
  plateNumber?: string;
  targetMenu: ErpMenuId;
}

export type ReportCategory =
  | 'Mortuary'
  | 'Asset'
  | 'Parking Card'
  | 'Access Card'
  | 'Vehicle Usage'
  | 'Parking Revenue'
  | 'Vehicle Maintenance'
  | 'Vehicle Tax'
  | 'Parking Audit'
  | 'Registration Audit'
  | 'Cashier Audit'
  | 'SLA'
  | 'Daily Inspection'
  | 'Weekly Inspection';

export interface GeneratedReportPayload {
  reportCode: string;
  category: ReportCategory;
  periodType: 'Daily' | 'Weekly' | 'Monthly' | 'Yearly' | 'Custom';
  dateFrom: string;
  dateTo: string;
  generatedAt: string;
  generatedBy: string;
  companyName: string;
  hospitalAddress: string;
  kpis: Array<{ label: string; value: string }>;
  chartSeries: Array<{ label: string; value: number }>;
  columns: string[];
  rows: Array<Record<string, string | number>>;
  remarks: string;
  approval: {
    preparedBy: string;
    approverTitle: string;
    approverName: string;
  };
}

export type GaDivisionKey =
  | 'security'
  | 'cleaning'
  | 'linen'
  | 'driver'
  | 'hygiene';

export interface DivisionOpsRecord {
  id: string;
  recordCode: string;
  division: GaDivisionKey;
  subModule: string;
  recordDate: string;
  shift: string;
  area: string;
  title: string;
  pic: string;
  metricValue: string;
  status: 'Normal' | 'Perlu Tindak Lanjut' | 'Urgent' | 'Selesai';
  notes: string;
  createdAt: string;
}

export interface GaLicenseRecord {
  id: string;
  licenseCode: string;
  licenseName: string;
  issuer: string;
  category: string;
  issueDate: string;
  expiryDate: string;
  pic: string;
  renewalStatus: 'Aktif' | 'Proses Perpanjangan' | 'Menunggu Verifikasi' | 'Kadaluarsa';
  slaDays: number;
  notes: string;
  createdAt: string;
}

export interface GaBudgetRecord {
  id: string;
  budgetCode: string;
  divisionName: string;
  period: string;
  category: 'Alokasi Rutin' | 'Pengajuan RAB Perbaikan' | 'Pengadaan Sarana';
  title: string;
  allocatedAmount: number;
  realizedAmount: number;
  requester: string;
  verificationStatus: 'Draft' | 'Menunggu Verifikasi' | 'Disetujui' | 'Ditolak';
  notes: string;
  createdAt: string;
}

export interface GoogleAccountRequestRecord {
  id: string;
  name: string;
  email: string;
  departmentId: string | null;
  departmentName: string | null;
  adminStatus: 'Menunggu Persetujuan' | 'Disetujui' | 'Ditolak';
  otpVerified: boolean;
  otpExpiresAt: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface DatabaseWorksheetTableMeta {
  tableName: string;
  label: string;
  sheetName: string;
  rowCount: number;
}

export interface DatabaseWorksheetOverview {
  databaseName: string;
  engine: string;
  externalWorksheetUrl: string;
  externalWorksheetName: string;
  tables: DatabaseWorksheetTableMeta[];
}

export interface DatabaseWorksheetTableData {
  tableName: string;
  label: string;
  sheetName: string;
  columns: string[];
  rows: Array<Record<string, string | number>>;
}

export type VehicleHygieneCategory = 'Motor' | 'Mobil' | 'Ambulance';
export type VehicleHygieneShift = 'P' | 'S' | 'M';
export type ChecklistInteractionMode = 'view' | 'edit';

export interface SelectedChecklistVehicle {
  plateNumber: string;
  category: VehicleHygieneCategory;
}

export type ChecklistItemStatus = 'B' | 'R' | 'T/A';

export interface VehicleHygieneCheckState {
  key: string;
  section: string;
  label: string;
  checked: boolean;
  status?: ChecklistItemStatus;
  findingNote?: string;
  findingPhotoId?: string;
  findingPhotoName?: string;
}

export interface VehicleHygieneLogRecord {
  id: string;
  logDate: string;
  vehicleCategory: VehicleHygieneCategory;
  plateNumber: string;
  vehicleBrand: string;
  manufactureYear: string;
  monthLabel: string;
  shift: VehicleHygieneShift;
  items: VehicleHygieneCheckState[];
  photoAttachmentId: string | null;
  photoName: string;
  signatureData: string;
  driverParaf?: string;
  staffGaName?: string;
  staffGaSignatureData?: string;
  notes?: string;
  picName: string;
  updatedAt: string;
}

export interface FleetOperationalLogRecord {
  id: string;
  logDate: string;
  vehicleCategory: VehicleHygieneCategory;
  plateNumber: string;
  vehicleBrand: string;
  manufactureYear: string;
  monthLabel: string;
  shift: VehicleHygieneShift;
  items: VehicleHygieneCheckState[];
  driverParaf: string;
  staffGaParaf: string;
  staffGaSignatureData?: string;
  igdParaf: string;
  picName: string;
  signatureData: string;
  notes: string;
  photoAttachments?: Array<{ attachmentId: string; fileName: string }>;
  updatedAt: string;
}

export type HygieneMonthlyFormType = 'kulkas' | 'wastafel-sputum' | 'dispenser';

export interface HygieneMonthlyCleaningRecord {
  id: string;
  formType: HygieneMonthlyFormType;
  location: string;
  cleanDate: string;
  officerName: string;
  signatureData: string;
  notes: string;
  createdAt: string;
}

export type HygieneLogisticsSource = 'Gudang Umum' | 'Gudang Farmasi' | 'Vendor';

export interface HygieneLogisticsRecord {
  id: string;
  recordCode: string;
  sourceGroup: HygieneLogisticsSource;
  itemName: string;
  qty: number;
  unit: string;
  area: string;
  reportDate: string;
  officerName: string;
  status: 'Tersedia' | 'Permintaan' | 'Dikirim' | 'Selesai';
  notes: string;
  createdAt: string;
}

export type HygieneCategoryKey =
  | 'sabun-sanitizer'
  | 'tisu'
  | 'pro-bin'
  | 'pro-mat'
  | 'kebersihan-periodik'
  | 'coating-kristal';

export interface HygieneDispenserItemRecord {
  id: string;
  categoryKey: HygieneCategoryKey;
  code: string;
  area: string;
  productType: string;
  vendor: string;
  statusIsi: 'Terisi Baik' | 'Hampir Habis' | 'Perlu Isi Ulang';
  stockQty: number;
  stockUnit: string;
  minStock: number;
  lastCheckedAt: string;
  officerName: string;
  notes: string;
  updatedAt: string;
}

export interface HygieneRefillLogRecord {
  id: string;
  itemId: string;
  categoryKey: HygieneCategoryKey;
  refillDate: string;
  refillTime: string;
  area: string;
  productType: string;
  vendor: string;
  qtyAdded: number;
  unit: string;
  officerName: string;
  notes: string;
  createdAt: string;
}
