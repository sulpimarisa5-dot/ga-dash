import type {
  AccessCardRecord,
  ActivityLogRecord,
  AppSettings,
  AssetCategoryRecord,
  AssetMaintenanceRecord,
  AssetRecord,
  AssetTransferRecord,
  AuditRecord,
  CardHistoryRecord,
  ChecklistDetailItem,
  DashboardAccessRules,
  DatabaseWorksheetOverview,
  DatabaseWorksheetTableData,
  DepartmentRecord,
  DivisionOpsRecord,
  ErpAuthStatus,
  ErpDashboardSummary,
  ErpRole,
  ErpRoleCode,
  ErpUser,
  FacilityTourPhotoAttachment,
  FacilityTourRecord,
  FleetOperationalLogRecord,
  GaBudgetRecord,
  GaLicenseRecord,
  GeneratedReportPayload,
  GoogleAccountRequestRecord,
  HygieneCategoryKey,
  HygieneDispenserItemRecord,
  HygieneLogisticsRecord,
  HygieneLogisticsSource,
  HygieneMonthlyCleaningRecord,
  HygieneMonthlyFormType,
  HygieneRefillLogRecord,
  InspectionRecord,
  LocationRecord,
  MasterItemRecord,
  MonthlyRiskRecord,
  MortuaryApdChecklistRecord,
  MortuaryRecord,
  OperationalChecklistMonitorRecord,
  ParkingCardRecord,
  ParkingTransactionRecord,
  ReportHistoryRecord,
  RolePermissionEntry,
  SlaRecord,
  VehicleCardUsageRecord,
  VehicleHygieneCategory,
  VehicleHygieneCheckState,
  VehicleHygieneLogRecord,
  VehicleHygieneShift,
  VehicleMaintenanceRecord,
  VehicleRecord,
  VehicleTaxRecord,
  VehicleUsageRecord,
  VehicleWashScheduleRecord,
} from '../types/erp';

export class ErpApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function req<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
  timeoutMs = 12000,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const controller = new AbortController();
  const timerId =
    timeoutMs > 0
      ? globalThis.setTimeout(() => controller.abort(), timeoutMs)
      : null;

  try {
    const res = await fetch(url, {
      ...options,
      headers,
      signal: options.signal ?? controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ErpApiError(
        typeof data?.error === 'string' ? data.error : `Permintaan gagal (${res.status})`,
        res.status,
      );
    }
    return data as T;
  } catch (err) {
    if (err instanceof ErpApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ErpApiError('Permintaan melebihi batas waktu. Silakan coba lagi.', 408);
    }
    throw err;
  } finally {
    if (timerId !== null) {
      globalThis.clearTimeout(timerId);
    }
  }
}

export const erpApi = {
  getAuthStatus: () => req<ErpAuthStatus>('/api/erp/auth/status', {}, undefined, 2000),
  getAuthDepartments: () =>
    req<{ departments: Array<{ id: string; code: string; name: string }> }>(
      '/api/erp/auth/departments',
      {},
      undefined,
      4000,
    ),
  claimSuperAdmin: (body: { name: string; email: string; password: string }) =>
    req<{ token: string; user: ErpUser; permissions: RolePermissionEntry[]; recoveryKey?: string }>(
      '/api/erp/auth/claim-super-admin',
      { method: 'POST', body: JSON.stringify(body) },
    ),
  registerStaff: (body: { name: string; email: string; employeeId?: string; departmentId?: string; password: string }) =>
    req<{ token: string; user: ErpUser; permissions: RolePermissionEntry[] }>(
      '/api/erp/auth/register-staff',
      { method: 'POST', body: JSON.stringify(body) },
    ),
  login: (body: { email: string; password: string; portalScope?: 'admin' | 'user'; loginRole?: ErpRoleCode }) =>
    req<{ token: string; user: ErpUser; permissions: RolePermissionEntry[] }>(
      '/api/erp/auth/login',
      { method: 'POST', body: JSON.stringify(body) },
    ),
  manualAccess: (body: { username: string; pin: string; loginRole?: ErpRoleCode }) =>
    req<{
      token?: string;
      user?: ErpUser;
      permissions?: RolePermissionEntry[];
      created?: boolean;
      pendingApproval?: boolean;
      message?: string;
      recoveryKey?: string;
    }>('/api/erp/auth/manual-access', { method: 'POST', body: JSON.stringify(body) }),
  recoverSuperAdmin: (body: { username: string; newPin: string; recoveryKey?: string }) =>
    req<{ token: string; user: ErpUser; permissions: RolePermissionEntry[]; recoveryKey: string }>(
      '/api/erp/auth/recover-super-admin',
      { method: 'POST', body: JSON.stringify(body) },
    ),
  verifyRecoveryKey: (body: { recoveryKey: string }) =>
    req<{ token: string; user: ErpUser; permissions: RolePermissionEntry[] }>(
      '/api/erp/auth/verify-recovery-key',
      { method: 'POST', body: JSON.stringify(body) },
    ),
  googleRegister: (body: { name: string; email: string; pin: string; departmentId?: string }) =>
    req<{ registered: boolean; requestId: string; email: string; adminStatus: string; message: string }>(
      '/api/erp/auth/google-register',
      { method: 'POST', body: JSON.stringify(body) },
    ),
  googleLogin: (body: { email: string; otp?: string; pin?: string }) =>
    req<{ token: string; user: ErpUser; permissions: RolePermissionEntry[]; firstActivation?: boolean }>(
      '/api/erp/auth/google-login',
      { method: 'POST', body: JSON.stringify(body) },
    ),
  googleSso: (body: { accessToken?: string; idToken?: string }) =>
    req<{
      token: string;
      user: ErpUser;
      permissions: RolePermissionEntry[];
      autoProvisioned?: boolean;
      recoveryKey?: string;
    }>('/api/erp/auth/google-sso', { method: 'POST', body: JSON.stringify(body) }),
  getDashboard: (token: string, dateFrom?: string, dateTo?: string, meetingDate?: string) => {
    const params = new URLSearchParams();
    if (dateFrom && dateTo) {
      params.set('dateFrom', dateFrom);
      params.set('dateTo', dateTo);
    }
    if (meetingDate) {
      params.set('meetingDate', meetingDate);
    }
    const qs = params.toString() ? `?${params.toString()}` : '';
    return req<ErpDashboardSummary>(`/api/erp/dashboard${qs}`, {}, token, 8000);
  },
  createFacilityTour: (
    token: string,
    body: {
      area: string;
      divisionScope?: string;
      subDivisionScope?: string;
      responsibleUnit?: string;
      findingTitle: string;
      pic?: string;
      dueDate?: string;
      priority?: 'Rendah' | 'Sedang' | 'Tinggi';
      followUpAction?: string;
      photoAttachmentId?: string | null;
      photoName?: string | null;
      photoAttachments?: FacilityTourPhotoAttachment[];
      signatureData?: string | null;
    },
  ) =>
    req<{ id: string; tourCode: string }>(
      '/api/erp/dashboard/facility-tours',
      { method: 'POST', body: JSON.stringify(body) },
      token,
    ),
  getFacilityTourHistory: (
    token: string,
    options?: { division?: string; status?: 'Selesai' | 'Aktif' | 'Semua' },
  ) => {
    const params = new URLSearchParams();
    if (options?.division) params.set('division', options.division);
    if (options?.status) params.set('status', options.status);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return req<{ items: FacilityTourRecord[] }>(`/api/erp/dashboard/facility-tours/history${qs}`, {}, token);
  },
  updateFacilityTour: (
    token: string,
    id: string,
    body: { status?: 'Temuan Baru' | 'Dalam Proses' | 'Selesai'; followUpAction?: string; dueDate?: string },
  ) =>
    req<{ updated: boolean }>(
      `/api/erp/dashboard/facility-tours/${id}`,
      { method: 'PATCH', body: JSON.stringify(body) },
      token,
    ),
  getOperationalChecklists: (token: string, division?: string, cadence?: string) => {
    const params = new URLSearchParams();
    if (division) params.set('division', division);
    if (cadence) params.set('cadence', cadence);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return req<{ items: OperationalChecklistMonitorRecord[] }>(`/api/erp/operational-checklists${qs}`, {}, token);
  },
  createOperationalChecklist: (
    token: string,
    body: {
      cadence: 'Harian' | 'Mingguan' | 'Bulanan';
      divisionScope: string;
      subDivisionScope?: string;
      title: string;
      pic?: string;
      dueDate?: string;
      items: ChecklistDetailItem[];
    },
  ) =>
    req<{ id: string; checklistCode: string; status: string }>(
      '/api/erp/operational-checklists',
      { method: 'POST', body: JSON.stringify(body) },
      token,
    ),
  updateOperationalChecklist: (
    token: string,
    id: string,
    body: { status?: 'Belum Mulai' | 'Berjalan' | 'Selesai'; completedItems?: number; items?: ChecklistDetailItem[]; pic?: string; dueDate?: string },
  ) =>
    req<{ updated: boolean }>(
      `/api/erp/operational-checklists/${id}`,
      { method: 'PATCH', body: JSON.stringify(body) },
      token,
    ),
  createWorkProgram: (
    token: string,
    body: {
      title: string;
      divisionScope?: string;
      monthPeriod?: string;
      pic?: string;
      targetDate?: string;
      notes?: string;
    },
  ) =>
    req<{ id: string; programCode: string }>(
      '/api/erp/dashboard/work-programs',
      { method: 'POST', body: JSON.stringify(body) },
      token,
    ),
  updateWorkProgram: (
    token: string,
    id: string,
    body: { progressPct?: number; status?: 'Belum Mulai' | 'Berjalan' | 'Selesai'; notes?: string },
  ) =>
    req<{ updated: boolean }>(
      `/api/erp/dashboard/work-programs/${id}`,
      { method: 'PATCH', body: JSON.stringify(body) },
      token,
    ),
  getRisks: (token: string, monthPeriod?: string) => {
    const qs = monthPeriod ? `?monthPeriod=${encodeURIComponent(monthPeriod)}` : '';
    return req<{ monthPeriod: string; risks: MonthlyRiskRecord[] }>(
      `/api/erp/dashboard/risks${qs}`,
      {},
      token,
      6000,
    );
  },
  createRisk: (
    token: string,
    body: {
      divisionScope?: string;
      riskTitle: string;
      riskLevel?: 'Rendah' | 'Sedang' | 'Tinggi' | 'Kritis';
      impact?: string;
      mitigationPlan?: string;
      followUp?: string;
      pic?: string;
      monthPeriod?: string;
    },
  ) =>
    req<{ id: string; riskCode: string; monthPeriod?: string }>(
      '/api/erp/dashboard/risks',
      { method: 'POST', body: JSON.stringify(body) },
      token,
    ),
  updateRisk: (
    token: string,
    id: string,
    body: {
      mitigationStatus?: 'Terbuka' | 'Dalam Mitigasi' | 'Terkendali';
      followUp?: string;
      riskLevel?: 'Rendah' | 'Sedang' | 'Tinggi' | 'Kritis';
    },
  ) =>
    req<{ updated: boolean }>(
      `/api/erp/dashboard/risks/${id}`,
      { method: 'PATCH', body: JSON.stringify(body) },
      token,
    ),
  createMeetingBooking: (
    token: string,
    body: {
      roomId: string;
      bookingDate: string;
      slotLabel: string;
      title?: string;
      organizer?: string;
      divisionScope?: string;
      notes?: string;
      targetRoomName?: string;
    },
  ) =>
    req<{ id: string }>(
      '/api/erp/dashboard/meeting-bookings',
      { method: 'POST', body: JSON.stringify(body) },
      token,
    ),
  deleteMeetingBooking: (token: string, id: string) =>
    req<{ deleted: boolean }>(
      `/api/erp/dashboard/meeting-bookings/${id}`,
      { method: 'DELETE' },
      token,
    ),
  uploadAttachment: (
    token: string,
    body: { entityType: string; entityId?: string; fileName: string; mimeType: string; dataBase64: string },
  ) => req<{ id: string; fileName: string; fileSize: number }>('/api/erp/attachments', { method: 'POST', body: JSON.stringify(body) }, token),
  getAttachment: (token: string, id: string) =>
    req<{ id: string; fileName: string; mimeType: string; dataBase64: string }>(`/api/erp/attachments/${id}`, {}, token),

  // Mortuary
  getMortuary: (token: string) => req<{ records: MortuaryRecord[] }>('/api/erp/mortuary', {}, token),
  createMortuary: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; registrationId: string; isComplete?: boolean; missingFields?: string[] }>(
      '/api/erp/mortuary',
      { method: 'POST', body: JSON.stringify(body) },
      token,
    ),
  updateMortuary: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean; isComplete?: boolean; missingFields?: string[] }>(
      `/api/erp/mortuary/${id}`,
      { method: 'PATCH', body: JSON.stringify(body) },
      token,
    ),
  deleteMortuary: (token: string, id: string) =>
    req<{ deleted: boolean }>(`/api/erp/mortuary/${id}`, { method: 'DELETE' }, token),
  getMortuaryApdChecklists: (token: string) =>
    req<{ records: MortuaryApdChecklistRecord[] }>('/api/erp/mortuary/apd-checklists', {}, token),
  createMortuaryApdChecklist: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; checklistCode: string; score: number; status: string }>(
      '/api/erp/mortuary/apd-checklists',
      { method: 'POST', body: JSON.stringify(body) },
      token,
    ),
  updateMortuaryApdChecklist: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(
      `/api/erp/mortuary/apd-checklists/${id}`,
      { method: 'PATCH', body: JSON.stringify(body) },
      token,
    ),
  deleteMortuaryApdChecklist: (token: string, id: string) =>
    req<{ deleted: boolean }>(`/api/erp/mortuary/apd-checklists/${id}`, { method: 'DELETE' }, token),

  // Assets
  getAssets: (token: string) =>
    req<{ assets: AssetRecord[]; transfers: AssetTransferRecord[]; maintenance: AssetMaintenanceRecord[] }>('/api/erp/assets', {}, token),
  createAsset: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; assetCode: string; qrCode: string }>('/api/erp/assets', { method: 'POST', body: JSON.stringify(body) }, token),
  updateAsset: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/assets/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),
  transferAsset: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ id: string }>(`/api/erp/assets/${id}/transfer`, { method: 'POST', body: JSON.stringify(body) }, token),
  addAssetMaintenance: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ id: string }>(`/api/erp/assets/${id}/maintenance`, { method: 'POST', body: JSON.stringify(body) }, token),

  // Cards
  getParkingCards: (token: string) =>
    req<{ cards: ParkingCardRecord[]; history: CardHistoryRecord[] }>('/api/erp/parking-cards', {}, token),
  createParkingCard: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; cardNumber: string }>('/api/erp/parking-cards', { method: 'POST', body: JSON.stringify(body) }, token),
  actionParkingCard: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/parking-cards/${id}/action`, { method: 'POST', body: JSON.stringify(body) }, token),

  getAccessCards: (token: string) =>
    req<{ cards: AccessCardRecord[]; history: CardHistoryRecord[] }>('/api/erp/access-cards', {}, token),
  createAccessCard: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; cardNumber: string }>('/api/erp/access-cards', { method: 'POST', body: JSON.stringify(body) }, token),
  actionAccessCard: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/access-cards/${id}/action`, { method: 'POST', body: JSON.stringify(body) }, token),

  // Fleet
  getFleet: (token: string) =>
    req<{ vehicles: VehicleRecord[]; usage: VehicleUsageRecord[] }>('/api/erp/fleet', {}, token),
  updateVehicle: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/fleet/vehicles/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),
  createVehicleUsage: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; usageCode: string; distance: number }>('/api/erp/fleet/usage', { method: 'POST', body: JSON.stringify(body) }, token),
  approveVehicleUsage: (token: string, id: string, approvalStatus: string) =>
    req<{ updated: boolean }>(`/api/erp/fleet/usage/${id}`, { method: 'PATCH', body: JSON.stringify({ approvalStatus }) }, token),

  // Maintenance & Tax
  getVehicleMaintenance: (token: string) =>
    req<{ records: VehicleMaintenanceRecord[] }>('/api/erp/vehicle-maintenance', {}, token),
  createVehicleMaintenance: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; maintenanceCode: string }>('/api/erp/vehicle-maintenance', { method: 'POST', body: JSON.stringify(body) }, token),
  updateVehicleMaintenance: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/vehicle-maintenance/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),
  deleteVehicleMaintenance: (token: string, id: string) =>
    req<{ deleted: boolean }>(`/api/erp/vehicle-maintenance/${id}`, { method: 'DELETE' }, token),

  // Vehicle Wash Schedules
  getVehicleWash: (token: string) =>
    req<{ records: VehicleWashScheduleRecord[] }>('/api/erp/vehicle-wash', {}, token),
  createVehicleWash: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; washCode: string }>('/api/erp/vehicle-wash', { method: 'POST', body: JSON.stringify(body) }, token),
  updateVehicleWash: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/vehicle-wash/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),
  deleteVehicleWash: (token: string, id: string) =>
    req<{ deleted: boolean }>(`/api/erp/vehicle-wash/${id}`, { method: 'DELETE' }, token),

  // Vehicle Card Usage (RFID & Elektronik)
  getVehicleCardUsage: (token: string, cardType?: 'RFID' | 'Elektronik') =>
    req<{ records: VehicleCardUsageRecord[] }>(
      cardType ? `/api/erp/vehicle-card-usage?cardType=${encodeURIComponent(cardType)}` : '/api/erp/vehicle-card-usage',
      {},
      token,
    ),
  createVehicleCardUsage: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; recordCode: string }>('/api/erp/vehicle-card-usage', { method: 'POST', body: JSON.stringify(body) }, token),
  updateVehicleCardUsage: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/vehicle-card-usage/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),
  deleteVehicleCardUsage: (token: string, id: string) =>
    req<{ deleted: boolean }>(`/api/erp/vehicle-card-usage/${id}`, { method: 'DELETE' }, token),

  getVehicleTax: (token: string) => req<{ records: VehicleTaxRecord[] }>('/api/erp/vehicle-tax', {}, token),
  createVehicleTax: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; taxCode: string }>('/api/erp/vehicle-tax', { method: 'POST', body: JSON.stringify(body) }, token),
  updateVehicleTax: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/vehicle-tax/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),

  // Parking Revenue
  getParkingRevenue: (token: string) =>
    req<{ transactions: ParkingTransactionRecord[] }>('/api/erp/parking-revenue', {}, token),
  createParkingTransaction: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; txCode: string; netRevenue: number }>('/api/erp/parking-revenue', { method: 'POST', body: JSON.stringify(body) }, token),
  updateParkingTransaction: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/parking-revenue/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),

  // Audits
  getAudits: (token: string) => req<{ audits: AuditRecord[] }>('/api/erp/audits', {}, token),
  createAudit: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; auditCode: string }>('/api/erp/audits', { method: 'POST', body: JSON.stringify(body) }, token),
  updateAudit: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/audits/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),

  // SLA & Inspections
  getSla: (token: string) => req<{ records: SlaRecord[] }>('/api/erp/sla', {}, token),
  createSla: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; slaCode: string; status: string }>('/api/erp/sla', { method: 'POST', body: JSON.stringify(body) }, token),
  updateSla: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean; status: string }>(`/api/erp/sla/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),

  getInspections: (token: string) => req<{ records: InspectionRecord[] }>('/api/erp/inspections', {}, token),
  createInspection: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; inspectionCode: string; score: number }>('/api/erp/inspections', { method: 'POST', body: JSON.stringify(body) }, token),
  updateInspection: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/inspections/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),

  // Reports
  getReportHistory: (token: string) => req<{ history: ReportHistoryRecord[] }>('/api/erp/reports/history', {}, token),
  generateReport: (token: string, body: Record<string, unknown>) =>
    req<GeneratedReportPayload>('/api/erp/reports/generate', { method: 'POST', body: JSON.stringify(body) }, token),

  // Master Data
  getMasterData: (token: string) =>
    req<{
      departments: DepartmentRecord[];
      locations: LocationRecord[];
      assetCategories: AssetCategoryRecord[];
      masterItems: MasterItemRecord[];
    }>('/api/erp/master-data', {}, token),
  createDepartment: (token: string, body: Record<string, unknown>) =>
    req<DepartmentRecord>('/api/erp/master-data/departments', { method: 'POST', body: JSON.stringify(body) }, token),
  deleteDepartment: (token: string, id: string) =>
    req<{ deleted: boolean }>(`/api/erp/master-data/departments/${id}`, { method: 'DELETE' }, token),
  createLocation: (token: string, body: Record<string, unknown>) =>
    req<LocationRecord>('/api/erp/master-data/locations', { method: 'POST', body: JSON.stringify(body) }, token),
  createAssetCategory: (token: string, body: Record<string, unknown>) =>
    req<AssetCategoryRecord>('/api/erp/master-data/asset-categories', { method: 'POST', body: JSON.stringify(body) }, token),
  createMasterItem: (token: string, body: Record<string, unknown>) =>
    req<MasterItemRecord>('/api/erp/master-data/items', { method: 'POST', body: JSON.stringify(body) }, token),
  updateMasterItem: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/master-data/items/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),
  deleteMasterItem: (token: string, id: string) =>
    req<{ deleted: boolean }>(`/api/erp/master-data/items/${id}`, { method: 'DELETE' }, token),

  // Users & RBAC
  getUsersAndRoles: (token: string) =>
    req<{ users: ErpUser[]; roles: ErpRole[] }>('/api/erp/users', {}, token),
  createUser: (token: string, body: Record<string, unknown>) =>
    req<{ id: string }>('/api/erp/users', { method: 'POST', body: JSON.stringify(body) }, token),
  updateUser: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),
  rotateSuperAdminRecoveryKey: (token: string) =>
    req<{ recoveryKey: string }>('/api/erp/users/super-admin-recovery-key', { method: 'POST' }, token),
  getGoogleRequests: (token: string) =>
    req<{ requests: GoogleAccountRequestRecord[] }>('/api/erp/users/google-requests', {}, token),
  approveGoogleRequest: (token: string, id: string) =>
    req<{ approved: boolean; otp: string; expiresAt: string; email: string; name: string }>(
      `/api/erp/users/google-requests/${id}/approve`,
      { method: 'POST' },
      token,
    ),
  rejectGoogleRequest: (token: string, id: string) =>
    req<{ rejected: boolean }>(`/api/erp/users/google-requests/${id}/reject`, { method: 'POST' }, token),
  getRolePermissions: (token: string, roleId: string) =>
    req<{ permissions: RolePermissionEntry[] }>(`/api/erp/roles/${roleId}/permissions`, {}, token),
  saveRolePermissions: (token: string, roleId: string, permissions: RolePermissionEntry[]) =>
    req<{ updated: boolean; permissions?: RolePermissionEntry[] }>(
      `/api/erp/roles/${roleId}/permissions`,
      { method: 'PUT', body: JSON.stringify({ permissions }) },
      token,
    ),

  // Settings, Dashboard Access Rules & Logs
  getDashboardAccessRules: (token: string) =>
    req<{ rules: DashboardAccessRules }>('/api/erp/dashboard-access-rules', {}, token),
  updateDashboardAccessRules: (token: string, rules: DashboardAccessRules) =>
    req<{ updated: boolean; rules: DashboardAccessRules }>(
      '/api/erp/dashboard-access-rules',
      { method: 'PUT', body: JSON.stringify({ rules }) },
      token,
    ),
  getSettings: (token: string) => req<{ settings: AppSettings }>('/api/erp/settings', {}, token),
  updateSettings: (token: string, body: Partial<AppSettings>) =>
    req<{ updated: boolean }>('/api/erp/settings', { method: 'PATCH', body: JSON.stringify(body) }, token),
  getActivityLogs: (token: string, limit = 60) =>
    req<{ logs: ActivityLogRecord[] }>(`/api/erp/activity-logs?limit=${limit}`, {}, token),

  // Divisi Operasional GA
  getDivisionOps: (token: string, division?: string, subModule?: string) => {
    const params = new URLSearchParams();
    if (division) params.set('division', division);
    if (subModule) params.set('subModule', subModule);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return req<{ records: DivisionOpsRecord[] }>(`/api/erp/division-ops${qs}`, {}, token);
  },
  createDivisionOps: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; recordCode: string }>('/api/erp/division-ops', { method: 'POST', body: JSON.stringify(body) }, token),
  updateDivisionOps: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/division-ops/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),
  deleteDivisionOps: (token: string, id: string) =>
    req<{ deleted: boolean }>(`/api/erp/division-ops/${id}`, { method: 'DELETE' }, token),

  // Perizinan
  getLicenses: (token: string) => req<{ records: GaLicenseRecord[] }>('/api/erp/licenses', {}, token),
  createLicense: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; licenseCode: string }>('/api/erp/licenses', { method: 'POST', body: JSON.stringify(body) }, token),
  updateLicense: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/licenses/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),
  deleteLicense: (token: string, id: string) =>
    req<{ deleted: boolean }>(`/api/erp/licenses/${id}`, { method: 'DELETE' }, token),

  // Budget & Anggaran GA
  getBudgets: (token: string) => req<{ records: GaBudgetRecord[] }>('/api/erp/budgets', {}, token),
  createBudget: (token: string, body: Record<string, unknown>) =>
    req<{ id: string; budgetCode: string }>('/api/erp/budgets', { method: 'POST', body: JSON.stringify(body) }, token),
  updateBudget: (token: string, id: string, body: Record<string, unknown>) =>
    req<{ updated: boolean }>(`/api/erp/budgets/${id}`, { method: 'PATCH', body: JSON.stringify(body) }, token),
  deleteBudget: (token: string, id: string) =>
    req<{ deleted: boolean }>(`/api/erp/budgets/${id}`, { method: 'DELETE' }, token),

  // Super Admin Database & Excel Worksheet Explorer + Password Reset
  resetUserPassword: (token: string, id: string, newPin: string) =>
    req<{ updated: boolean }>(`/api/erp/users/${id}/reset-password`, { method: 'POST', body: JSON.stringify({ newPin }) }, token),
  getDatabaseWorksheetOverview: (token: string) =>
    req<DatabaseWorksheetOverview>('/api/erp/database-worksheet/overview', {}, token),
  getDatabaseWorksheetTable: (token: string, tableName: string) =>
    req<DatabaseWorksheetTableData>(`/api/erp/database-worksheet/table/${encodeURIComponent(tableName)}`, {}, token),
  exportAllDatabaseWorksheets: (token: string) =>
    req<{
      sheets: Array<{ sheetName: string; columns: string[]; rows: Array<Record<string, string | number>> }>;
    }>('/api/erp/database-worksheet/export-all', {}, token),
  saveExternalWorksheetLink: (token: string, body: { url: string; name: string }) =>
    req<{ updated: boolean; externalWorksheetUrl: string; externalWorksheetName: string }>(
      '/api/erp/database-worksheet/worksheet-link',
      { method: 'PUT', body: JSON.stringify(body) },
      token,
    ),

  // Vehicle Hygiene Checklists (Synced across Ceklist Transport Hygiene & Hygiene Module)
  getVehicleHygieneLogs: (
    token: string,
    params?: { logDate?: string; month?: string; category?: VehicleHygieneCategory; plateNumber?: string },
  ) => {
    const qs = new URLSearchParams();
    if (params?.month) qs.set('month', params.month);
    else if (params?.logDate) qs.set('logDate', params.logDate);
    if (params?.category) qs.set('category', params.category);
    if (params?.plateNumber) qs.set('plateNumber', params.plateNumber);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return req<{ logs: VehicleHygieneLogRecord[] }>(`/api/erp/vehicle-hygiene${query}`, {}, token);
  },
  saveVehicleHygieneLog: (
    token: string,
    body: {
      logDate: string;
      vehicleCategory: VehicleHygieneCategory;
      plateNumber: string;
      vehicleBrand: string;
      manufactureYear: string;
      monthLabel: string;
      shift: VehicleHygieneShift;
      items: VehicleHygieneCheckState[];
      photoAttachmentId?: string | null;
      photoName?: string;
      signatureData?: string;
      driverParaf?: string;
      staffGaName?: string;
      staffGaSignatureData?: string;
      picName?: string;
      notes?: string;
    },
  ) =>
    req<{ id: string; saved: boolean }>(
      '/api/erp/vehicle-hygiene',
      { method: 'PUT', body: JSON.stringify(body) },
      token,
    ),

  // Fleet Operational Checklists (3-Shift Mobil/Motor Operasional & Ambulance)
  getFleetOperationalLogs: (
    token: string,
    params?: { logDate?: string; month?: string; category?: VehicleHygieneCategory; plateNumber?: string },
  ) => {
    const qs = new URLSearchParams();
    if (params?.month) qs.set('month', params.month);
    else if (params?.logDate) qs.set('logDate', params.logDate);
    if (params?.category) qs.set('category', params.category);
    if (params?.plateNumber) qs.set('plateNumber', params.plateNumber);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return req<{ logs: FleetOperationalLogRecord[] }>(`/api/erp/fleet-operational-checklists${query}`, {}, token);
  },
  saveFleetOperationalLog: (
    token: string,
    body: {
      logDate: string;
      vehicleCategory: VehicleHygieneCategory;
      plateNumber: string;
      vehicleBrand: string;
      manufactureYear: string;
      monthLabel: string;
      shift: VehicleHygieneShift;
      items: VehicleHygieneCheckState[];
      driverParaf?: string;
      staffGaParaf?: string;
      staffGaSignatureData?: string;
      igdParaf?: string;
      picName?: string;
      signatureData?: string;
      notes?: string;
      photoAttachments?: Array<{ attachmentId: string; fileName: string }>;
    },
  ) =>
    req<{ id: string; saved: boolean }>(
      '/api/erp/fleet-operational-checklists',
      { method: 'PUT', body: JSON.stringify(body) },
      token,
    ),

  // Hygiene Monthly Cleaning Forms (Kulkas, Wastafel Sputum, Dispenser)
  getHygieneMonthlyLogs: (token: string, formType?: HygieneMonthlyFormType) => {
    const qs = formType ? `?formType=${encodeURIComponent(formType)}` : '';
    return req<{ logs: HygieneMonthlyCleaningRecord[] }>(`/api/erp/hygiene-monthly-cleaning${qs}`, {}, token);
  },
  createHygieneMonthlyLog: (
    token: string,
    body: {
      formType: HygieneMonthlyFormType;
      location: string;
      cleanDate: string;
      officerName: string;
      signatureData?: string;
      notes?: string;
    },
  ) =>
    req<{ id: string }>(
      '/api/erp/hygiene-monthly-cleaning',
      { method: 'POST', body: JSON.stringify(body) },
      token,
    ),
  deleteHygieneMonthlyLog: (token: string, id: string) =>
    req<{ deleted: boolean }>(`/api/erp/hygiene-monthly-cleaning/${id}`, { method: 'DELETE' }, token),

  // Hygiene Laporan Logistik (Gudang Umum, Gudang Farmasi, Vendor)
  getHygieneLogistics: (token: string, sourceGroup?: HygieneLogisticsSource) => {
    const qs = sourceGroup ? `?sourceGroup=${encodeURIComponent(sourceGroup)}` : '';
    return req<{ records: HygieneLogisticsRecord[] }>(`/api/erp/hygiene-logistics${qs}`, {}, token);
  },
  createHygieneLogistics: (
    token: string,
    body: {
      sourceGroup: HygieneLogisticsSource;
      itemName: string;
      qty: number;
      unit: string;
      area: string;
      reportDate: string;
      officerName: string;
      status?: 'Tersedia' | 'Permintaan' | 'Dikirim' | 'Selesai';
      notes?: string;
    },
  ) =>
    req<{ id: string; recordCode: string }>(
      '/api/erp/hygiene-logistics',
      { method: 'POST', body: JSON.stringify(body) },
      token,
    ),
  updateHygieneLogistics: (
    token: string,
    id: string,
    body: { status?: 'Tersedia' | 'Permintaan' | 'Dikirim' | 'Selesai'; qty?: number; notes?: string },
  ) =>
    req<{ updated: boolean }>(
      `/api/erp/hygiene-logistics/${id}`,
      { method: 'PATCH', body: JSON.stringify(body) },
      token,
    ),
  deleteHygieneLogistics: (token: string, id: string) =>
    req<{ deleted: boolean }>(`/api/erp/hygiene-logistics/${id}`, { method: 'DELETE' }, token),

  // Hygiene Monitoring (Sabun & Sanitizer, Tisu, Pro Bin, Pro Mat, Kebersihan Periodik, Coating & Kristal)
  getHygieneMonitoring: (token: string, category?: HygieneCategoryKey) => {
    const qs = category ? `?category=${encodeURIComponent(category)}` : '';
    return req<{ items: HygieneDispenserItemRecord[]; refillLogs: HygieneRefillLogRecord[] }>(
      `/api/erp/hygiene-monitoring${qs}`,
      {},
      token,
    );
  },
  createHygieneMonitoringItem: (
    token: string,
    body: {
      categoryKey: HygieneCategoryKey;
      area: string;
      productType: string;
      vendor?: string;
      statusIsi: 'Terisi Baik' | 'Hampir Habis' | 'Perlu Isi Ulang';
      stockQty?: number;
      stockUnit?: string;
      minStock?: number;
      officerName?: string;
      notes?: string;
    },
  ) =>
    req<{ id: string; code: string }>(
      '/api/erp/hygiene-monitoring',
      { method: 'POST', body: JSON.stringify(body) },
      token,
    ),
  updateHygieneMonitoringItem: (
    token: string,
    id: string,
    body: {
      statusIsi?: 'Terisi Baik' | 'Hampir Habis' | 'Perlu Isi Ulang';
      stockQty?: number;
      officerName?: string;
      notes?: string;
    },
  ) =>
    req<{ updated: boolean }>(
      `/api/erp/hygiene-monitoring/${id}`,
      { method: 'PATCH', body: JSON.stringify(body) },
      token,
    ),
  refillHygieneMonitoringItem: (
    token: string,
    id: string,
    body: { qtyAdded: number; officerName?: string; notes?: string },
  ) =>
    req<{ id: string; stockQty: number }>(
      `/api/erp/hygiene-monitoring/${id}/refill`,
      { method: 'POST', body: JSON.stringify(body) },
      token,
    ),
  deleteHygieneMonitoringItem: (token: string, id: string) =>
    req<{ deleted: boolean }>(`/api/erp/hygiene-monitoring/${id}`, { method: 'DELETE' }, token),

  // Public Barcode / QR Scan Vehicle Operational & Hygiene Checklist (Tanpa Login, Read-Only)
  getPublicVehicleChecklist: (params: {
    plate?: string;
    barcode?: string;
    category?: string;
    date?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.plate) qs.set('plate', params.plate);
    if (params.barcode) qs.set('barcode', params.barcode);
    if (params.category) qs.set('category', params.category);
    if (params.date) qs.set('date', params.date);
    const queryStr = qs.toString() ? `?${qs.toString()}` : '';
    return req<{
      logDate: string;
      selectedUnit: {
        plateNumber: string;
        brandModel: string;
        year: string;
        category: VehicleHygieneCategory;
        barcodeId: string;
      };
      units: Array<{
        plateNumber: string;
        brandModel: string;
        year: string;
        category: VehicleHygieneCategory;
        barcodeId: string;
      }>;
      recentDates: string[];
      operationalLogs: FleetOperationalLogRecord[];
      hygieneLogs: VehicleHygieneLogRecord[];
      photoPreviews: Record<string, string>;
    }>(`/api/erp/public/vehicle-checklist${queryStr}`);
  },
};
