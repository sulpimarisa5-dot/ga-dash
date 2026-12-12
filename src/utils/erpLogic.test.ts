import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPermissionToggle,
  calculateAuditSummary,
  calculateDistance,
  calculateNetRevenue,
  calculateSlaCompliance,
  canAccessDashboardSubMenu,
  canMutateDashboardSubMenu,
  canUseChecklistInputMode,
  classifyMaintenanceReminder,
  classifyTaxReminder,
  deriveSlaStatus,
  filterActiveFacilityTours,
  filterActiveWorkPrograms,
  formatIdShortDate,
  formatIndonesianMonthYear,
  formatIsoToDdMmYyyy,
  getAllowedDashboardMenus,
  getCurrentTransportationShift,
  getDefaultDashboardAccessRules,
  getDefaultPermissionForRoleModule,
  getMonthTurnoverInfo,
  getOperationalPendingShiftReminders,
  getPendingShiftReminders,
  getTransportationShiftBadgeState,
  getTransportationShiftPhase,
  getVehicleHygieneShiftStatus,
  hasGranularModulePermission,
  hasModulePermission,
  isFlagEditableForRole,
  isMeetingBookingActiveNow,
  isMeetingRoomUsedForDate,
  mapFleetKindToCategory,
  matchesDivisionOrSubScope,
  matchesFacilityTourDivisionMenu,
  normalizeDashboardAccessRules,
  normalizeFacilityTourDivisionScope,
  parseTimeRangeMinutes,
  resolveChecklistInteractionMode,
  resolveDefaultDashboardMenu,
  resolveEffectiveUserDivision,
  ROLE_MATRIX_LOGIC_RULES,
  SLA_SIX_UNITS,
  syncDerivedModulePermissions,
  validateChecklistSubmission,
} from './erpLogic';
import { buildChecklistExportPivotRows } from './exportUtils';
import {
  AMBULANCE_HYGIENE_TEMPLATE,
  AMBULANCE_OPERATIONAL_TEMPLATE,
  FLEET_HYGIENE_UNITS,
  getOperationalStatusLabels,
  getVehiclePatentBarcode,
  MOBIL_HYGIENE_TEMPLATE,
  MOBIL_OPERATIONAL_TEMPLATE,
  MOTOR_HYGIENE_TEMPLATE,
  MOTOR_OPERATIONAL_TEMPLATE,
} from './vehicleHygieneTemplates';
import {
  DASHBOARD_MATRIX_KEYS,
  ROLE_MATRIX_ALL_KEYS,
  ROLE_MATRIX_TREE,
  type RolePermissionEntry,
  type SlaRecord,
} from '../types/erp';

test('calculateDistance computes non-negative trip distance', () => {
  assert.equal(calculateDistance(12450, 12525), 75);
  assert.equal(calculateDistance(15000, 14900), 0);
});

test('calculateNetRevenue subtracts discount and refund cleanly', () => {
  assert.equal(calculateNetRevenue(5_000_000, 250_000, 100_000), 4_650_000);
  assert.equal(calculateNetRevenue(100_000, 80_000, 50_000), 0);
});

test('classifyMaintenanceReminder evaluates 30/14/7 day and overdue thresholds', () => {
  const ref = new Date('2026-11-30T00:00:00Z');
  assert.equal(
    classifyMaintenanceReminder('2026-11-28', 42000, 45000, 'Planned', ref).tier,
    'Overdue',
  );
  assert.equal(
    classifyMaintenanceReminder('2026-12-05', 42000, 45000, 'Planned', ref).tier,
    '7 Hari',
  );
  assert.equal(
    classifyMaintenanceReminder('2026-12-12', 42000, 45000, 'Planned', ref).tier,
    '14 Hari',
  );
  assert.equal(
    classifyMaintenanceReminder('2026-12-25', 42000, 45000, 'Planned', ref).tier,
    '30 Hari',
  );
  assert.equal(
    classifyMaintenanceReminder('2027-02-01', 44800, 45000, 'Planned', ref).tier,
    '7 Hari',
  );
  assert.equal(
    classifyMaintenanceReminder('2026-11-28', 45000, 45000, 'Completed', ref).tier,
    'Selesai',
  );
});

test('classifyTaxReminder evaluates 90/60/30/14/7 day and overdue thresholds', () => {
  const ref = new Date('2026-11-30T00:00:00Z');
  assert.equal(classifyTaxReminder('2026-11-29', 'Belum Bayar', ref).tier, 'Overdue');
  assert.equal(classifyTaxReminder('2026-12-06', 'Belum Bayar', ref).tier, '7 Hari');
  assert.equal(classifyTaxReminder('2026-12-13', 'Belum Bayar', ref).tier, '14 Hari');
  assert.equal(classifyTaxReminder('2026-12-28', 'Belum Bayar', ref).tier, '30 Hari');
  assert.equal(classifyTaxReminder('2027-01-20', 'Belum Bayar', ref).tier, '60 Hari');
  assert.equal(classifyTaxReminder('2027-02-20', 'Belum Bayar', ref).tier, '90 Hari');
  assert.equal(classifyTaxReminder('2026-11-29', 'Lunas', ref).tier, 'Lunas');
});

test('deriveSlaStatus and calculateSlaCompliance calculate target adherence', () => {
  const ref = new Date('2026-11-30T00:00:00Z');
  assert.equal(deriveSlaStatus('2026-11-20', '2026-11-25', '2026-11-24', ref), 'Tercapai');
  assert.equal(deriveSlaStatus('2026-11-20', '2026-11-25', '2026-11-27', ref), 'Terlewat');
  assert.equal(deriveSlaStatus('2026-11-28', '2026-12-03', null, ref), 'Menunggu');

  const rows: SlaRecord[] = [
    {
      id: '1',
      slaCode: 'SLA-01',
      category: 'Kebersihan',
      departmentId: 'd1',
      departmentName: 'Cleaning',
      requestDate: '2026-11-20',
      targetDate: '2026-11-22',
      actualDate: '2026-11-22',
      responsiblePerson: 'Rina',
      status: 'Tercapai',
      notes: '',
    },
    {
      id: '2',
      slaCode: 'SLA-02',
      category: 'Fleet',
      departmentId: 'd2',
      departmentName: 'Driver',
      requestDate: '2026-11-21',
      targetDate: '2026-11-23',
      actualDate: '2026-11-25',
      responsiblePerson: 'Dedi',
      status: 'Terlewat',
      notes: '',
    },
    {
      id: '3',
      slaCode: 'SLA-03',
      category: 'Asset',
      departmentId: 'd3',
      departmentName: 'Aset',
      requestDate: '2026-11-29',
      targetDate: '2026-12-04',
      actualDate: null,
      responsiblePerson: 'Tia',
      status: 'Menunggu',
      notes: '',
    },
  ];

  const summary = calculateSlaCompliance(rows);
  assert.equal(summary.achieved, 1);
  assert.equal(summary.missed, 1);
  assert.equal(summary.pending, 1);
  assert.equal(summary.percentage, 50);
});

test('calculateAuditSummary and hasModulePermission enforce metrics and RBAC', () => {
  const auditStats = calculateAuditSummary(
    [{ status: 'Closed' }, { status: 'Closed' }, { status: 'Open' }, { status: 'Overdue' }],
    [{ status: 'Closed' }, { status: 'Open' }, { status: 'In Progress' }],
  );
  assert.equal(auditStats.completionRate, 50);
  assert.equal(auditStats.overdueAudits, 1);
  assert.equal(auditStats.openFindings, 2);
  assert.equal(auditStats.correctiveProgress, 33);

  const staffPerms: RolePermissionEntry[] = [
    {
      moduleKey: 'fleet',
      canView: true,
      canCreate: true,
      canEdit: false,
      canDelete: false,
      canApprove: false,
    },
  ];

  assert.equal(hasModulePermission('USER', staffPerms, 'fleet', 'view'), true);
  assert.equal(hasModulePermission('USER', staffPerms, 'fleet', 'create'), true);
  assert.equal(hasModulePermission('USER', staffPerms, 'fleet', 'delete'), false);
  assert.equal(hasModulePermission('SUPER_ADMIN', staffPerms, 'users', 'delete'), true);
});

test('filterActiveFacilityTours and filterActiveWorkPrograms hide completed items automatically', () => {
  const activeTours = filterActiveFacilityTours([
    { id: '1', status: 'Temuan Baru' },
    { id: '2', status: 'Dalam Proses' },
    { id: '3', status: 'Selesai' },
    { id: '4', status: 'Done' },
  ]);
  assert.deepEqual(
    activeTours.map((t) => t.id),
    ['1', '2'],
  );

  const activePrograms = filterActiveWorkPrograms([
    { id: 'p1', status: 'Belum Mulai', progressPct: 0 },
    { id: 'p2', status: 'Berjalan', progressPct: 50 },
    { id: 'p3', status: 'Selesai', progressPct: 100 },
    { id: 'p4', status: 'Berjalan', progressPct: 100 },
    { id: 'p5', status: 'Done', progressPct: 80 },
  ]);
  assert.deepEqual(
    activePrograms.map((p) => p.id),
    ['p1', 'p2'],
  );
});

test('getMonthTurnoverInfo triggers H-7 window within 7 days of month turnover', () => {
  const h7Active = getMonthTurnoverInfo(new Date('2026-12-25T00:00:00Z'));
  assert.equal(h7Active.currentMonth, '2026-12');
  assert.equal(h7Active.nextMonth, '2027-01');
  assert.equal(h7Active.daysToNextMonth, 7);
  assert.equal(h7Active.isH7Window, true);

  const beforeWindow = getMonthTurnoverInfo(new Date('2026-12-03T00:00:00Z'));
  assert.equal(beforeWindow.daysToNextMonth, 29);
  assert.equal(beforeWindow.isH7Window, false);
});

test('matchesDivisionOrSubScope enforces Super Admin, Admin division, and User sub-division boundaries', () => {
  assert.equal(matchesDivisionOrSubScope('SUPER_ADMIN', 'Security', 'Patroli', 'Hygiene', 'Limbah B3 & Medis'), true);
  assert.equal(matchesDivisionOrSubScope('ADMIN', 'Security', 'Seluruh Sub-Bagian', 'Security', 'Visitor'), true);
  assert.equal(matchesDivisionOrSubScope('ADMIN', 'Security', 'Seluruh Sub-Bagian', 'Hygiene', 'Limbah B3 & Medis'), false);
  assert.equal(matchesDivisionOrSubScope('USER', 'Security', 'Patroli', 'Security', 'Patroli'), true);
  assert.equal(matchesDivisionOrSubScope('USER', 'Security', 'Patroli', 'Security', 'Visitor'), false);
});

test('dashboard access rules enforce full Super Admin, Admin division scope, and User single sub-menu & single division', () => {
  const rules = getDefaultDashboardAccessRules();

  // Super Admin accesses overview + Rapor Kendaraan + all 6 operational sub-menus
  const superMenus = getAllowedDashboardMenus('SUPER_ADMIN', 'usr-superadmin-01', rules);
  assert.equal(superMenus.length, 8);
  assert.equal(canAccessDashboardSubMenu('SUPER_ADMIN', 'usr-superadmin-01', 'dashboard-rapor-kendaraan', rules), true);
  assert.equal(resolveEffectiveUserDivision('SUPER_ADMIN', 'Security', rules), 'Semua Bagian');
  assert.equal(canMutateDashboardSubMenu('SUPER_ADMIN', 'usr-superadmin-01', 'dashboard-work-program', 'update', rules), true);

  // Admin accesses allowed dashboard sub-menus strictly within assigned division
  const adminRules = normalizeDashboardAccessRules({
    ...rules,
    subMenus: rules.subMenus.map((s) =>
      s.subMenuId === 'dashboard-budget-monitoring' ? { ...s, adminAllowed: false } : s,
    ),
  });
  assert.equal(resolveEffectiveUserDivision('ADMIN', 'Security', adminRules), 'Security');
  assert.equal(canAccessDashboardSubMenu('ADMIN', 'usr-adm-1', 'dashboard-facility-tour', adminRules), true);
  assert.equal(canAccessDashboardSubMenu('ADMIN', 'usr-adm-1', 'dashboard-budget-monitoring', adminRules), false);

  // User strictly restricted to 1 sub-menu & 1 division (even if profile says 'Semua Bagian')
  assert.equal(resolveEffectiveUserDivision('USER', 'Semua Bagian', rules), 'Driver & Transport');
  assert.equal(resolveEffectiveUserDivision('USER', 'Security', rules), 'Security');
  const userMenus = getAllowedDashboardMenus('USER', 'usr-driver-1', rules);
  assert.deepEqual(userMenus, ['dashboard-operational-checklist']);
  assert.equal(resolveDefaultDashboardMenu('USER', 'usr-driver-1', rules), 'dashboard-operational-checklist');
  assert.equal(canAccessDashboardSubMenu('USER', 'usr-driver-1', 'dashboard', rules), false);
  assert.equal(canAccessDashboardSubMenu('USER', 'usr-driver-1', 'dashboard-facility-tour', rules), false);
  assert.equal(canAccessDashboardSubMenu('USER', 'usr-driver-1', 'dashboard-operational-checklist', rules), true);

  // Per-user override changes USER single allowed sub-menu cleanly
  const overridden = normalizeDashboardAccessRules({
    ...rules,
    userOverrides: {
      'usr-sec-1': { allowedSubMenu: 'dashboard-facility-tour' },
    },
  });
  assert.deepEqual(getAllowedDashboardMenus('USER', 'usr-sec-1', overridden), ['dashboard-facility-tour']);
  assert.equal(resolveDefaultDashboardMenu('USER', 'usr-sec-1', overridden), 'dashboard-facility-tour');
});

test('getVehicleHygieneShiftStatus locks expired shifts and past dates accurately', () => {
  // Local time 14:30 on 2026-12-05 -> P (06-12) locked, S (12-17) active & unlocked, M (17-06) unlocked
  const afternoon = new Date(2026, 11, 5, 14, 30, 0);
  const pAfternoon = getVehicleHygieneShiftStatus('P', '2026-12-05', afternoon);
  const sAfternoon = getVehicleHygieneShiftStatus('S', '2026-12-05', afternoon);
  const mAfternoon = getVehicleHygieneShiftStatus('M', '2026-12-05', afternoon);
  assert.equal(pAfternoon.locked, true);
  assert.equal(pAfternoon.isActive, false);
  assert.equal(sAfternoon.locked, false);
  assert.equal(sAfternoon.isActive, true);
  assert.equal(mAfternoon.locked, false);
  assert.equal(mAfternoon.isActive, false);

  // Local time 18:00 on 2026-12-05 -> P & S locked, M active
  const evening = new Date(2026, 11, 5, 18, 0, 0);
  assert.equal(getVehicleHygieneShiftStatus('P', '2026-12-05', evening).locked, true);
  assert.equal(getVehicleHygieneShiftStatus('S', '2026-12-05', evening).locked, true);
  assert.equal(getVehicleHygieneShiftStatus('M', '2026-12-05', evening).locked, false);
  assert.equal(getVehicleHygieneShiftStatus('M', '2026-12-05', evening).isActive, true);

  // Past date is always locked for all shifts
  assert.equal(getVehicleHygieneShiftStatus('M', '2026-12-04', afternoon).locked, true);
});

test('getPendingShiftReminders flags unsubmitted 3 shifts with red alert and respects SLA_SIX_UNITS & templates', () => {
  const afternoon = new Date(2026, 11, 5, 14, 30, 0);
  const reminders = getPendingShiftReminders(['P'], '2026-12-05', afternoon);
  assert.equal(reminders.length, 3);
  assert.equal(reminders[0].submitted, true);
  assert.equal(reminders[0].needsRedAlert, false);
  assert.equal(reminders[1].shift, 'S');
  assert.equal(reminders[1].needsRedAlert, true);
  assert.equal(reminders[2].shift, 'M');
  assert.equal(reminders[2].needsRedAlert, true);

  assert.deepEqual([...SLA_SIX_UNITS], [
    'Cleaning Service',
    'Security',
    'Driver',
    'Hygiene',
    'Linen',
    'Aset Non Medis',
  ]);

  const ambItemsCount = AMBULANCE_OPERATIONAL_TEMPLATE.reduce((acc, s) => acc + s.items.length, 0);
  assert.ok(ambItemsCount >= 35);
  const mobilItemLabels = MOBIL_HYGIENE_TEMPLATE.flatMap((s) => s.items.map((i) => i.label));
  assert.ok(mobilItemLabels.includes('1. Kaca - sisi depan'));
  assert.ok(mobilItemLabels.includes('5. Stir'));
  assert.ok(mobilItemLabels.includes('10. Tuas persneling'));
});

test('formatIdShortDate formats ISO dates in Indonesian short format cleanly', () => {
  assert.equal(formatIdShortDate('2026-12-15'), '15 Des 2026');
  assert.equal(formatIdShortDate('2026-05-03T10:20:00Z'), '3 Mei 2026');
  assert.equal(formatIdShortDate('2026-08-17'), '17 Agu 2026');
  assert.equal(formatIdShortDate(''), '-');
  assert.equal(formatIdShortDate(null), '-');
});

test('normalizeFacilityTourDivisionScope and matchesFacilityTourDivisionMenu map all 9 responsible units accurately', () => {
  assert.equal(normalizeFacilityTourDivisionScope('Security'), 'Security');
  assert.equal(normalizeFacilityTourDivisionScope('HK - Security'), 'Security');
  assert.equal(normalizeFacilityTourDivisionScope('HK - Staff GA'), 'General Affairs');
  assert.equal(normalizeFacilityTourDivisionScope('HK - Staff Kebersihan'), 'Cleaning Service');
  assert.equal(normalizeFacilityTourDivisionScope('Cleaning Service'), 'Cleaning Service');
  assert.equal(normalizeFacilityTourDivisionScope('HK - Linen'), 'Linen & Laundry');
  assert.equal(normalizeFacilityTourDivisionScope('HK - Asset'), 'Aset Non Medis');
  assert.equal(normalizeFacilityTourDivisionScope('Driver operasional'), 'Driver & Transport');
  assert.equal(normalizeFacilityTourDivisionScope('Driver ambulance'), 'Driver & Transport');

  assert.equal(
    matchesFacilityTourDivisionMenu(
      { divisionScope: 'Cleaning Service', responsibleUnit: 'HK - Staff Kebersihan' },
      'Hygiene',
    ),
    true,
  );
  assert.equal(
    matchesFacilityTourDivisionMenu(
      { divisionScope: 'Cleaning Service', responsibleUnit: 'HK - Staff Kebersihan' },
      'Cleaning Service',
    ),
    true,
  );
  assert.equal(
    matchesFacilityTourDivisionMenu(
      { divisionScope: 'Linen & Laundry', responsibleUnit: 'HK - Linen' },
      'Linen & Laundry',
    ),
    true,
  );
  assert.equal(
    matchesFacilityTourDivisionMenu(
      { divisionScope: 'Linen & Laundry', responsibleUnit: 'HK - Linen' },
      'Security',
    ),
    false,
  );
});

test('formatIndonesianMonthYear and all 5 daily vehicle checklist templates match exact specifications', () => {
  assert.equal(formatIndonesianMonthYear('2027-01'), 'Januari 2027');
  assert.equal(formatIndonesianMonthYear('2026-12'), 'Desember 2026');
  assert.equal(formatIndonesianMonthYear(''), '-');

  // 1. Ceklis Kebersihan Mobil Operasional (42 items)
  assert.equal(
    MOBIL_HYGIENE_TEMPLATE.reduce((acc, s) => acc + s.items.length, 0),
    42,
  );
  // 2. Ceklis Kebersihan Motor Operasional (19 items)
  assert.equal(
    MOTOR_HYGIENE_TEMPLATE.reduce((acc, s) => acc + s.items.length, 0),
    19,
  );
  // 3. Ceklis Kebersihan Ambulance (AREA DALAM 11 + AREA LUAR 7 = 18 items)
  assert.deepEqual(
    AMBULANCE_HYGIENE_TEMPLATE.map((s) => s.section),
    ['AREA DALAM', 'AREA LUAR'],
  );
  assert.equal(
    AMBULANCE_HYGIENE_TEMPLATE.reduce((acc, s) => acc + s.items.length, 0),
    18,
  );
  // 4. Ceklis Kendaraan Ambulance Operasional (40 items)
  assert.equal(
    AMBULANCE_OPERATIONAL_TEMPLATE.reduce((acc, s) => acc + s.items.length, 0),
    40,
  );
  // 5a. Ceklis Kendaraan Mobil Operasional (46 items)
  assert.equal(
    MOBIL_OPERATIONAL_TEMPLATE.reduce((acc, s) => acc + s.items.length, 0),
    46,
  );
  // 5b. Ceklis Kendaraan Motor Operasional (30 items)
  assert.deepEqual(
    MOTOR_OPERATIONAL_TEMPLATE.map((s) => s.section),
    ['KETERSEDIAAN ASSET', 'TES FUNGSI', 'PENGECEKAN', 'APD'],
  );
  assert.equal(
    MOTOR_OPERATIONAL_TEMPLATE.reduce((acc, s) => acc + s.items.length, 0),
    30,
  );
});

test('ROLE_MATRIX_TREE defines exact 12-module hierarchy and 23 leaf keys', () => {
  assert.equal(ROLE_MATRIX_TREE.length, 12);
  assert.deepEqual(
    ROLE_MATRIX_TREE.map((g) => g.label),
    [
      'Dashboard',
      'Pengelolaan Kamar Jenazah (Mortuary)',
      'Aset Non Medis',
      'Pengelolaan Parkir',
      'Driver & Transport',
      'SLA',
      'Security',
      'Cleaning Service',
      'Linen & Laundry',
      'Hygiene',
      'Perizinan',
      'Budget',
    ],
  );
  assert.equal(ROLE_MATRIX_TREE[0].children?.length, 7);
  assert.equal(DASHBOARD_MATRIX_KEYS.length, 7);
  assert.equal(ROLE_MATRIX_TREE[3].children?.length, 4);
  assert.equal(ROLE_MATRIX_TREE[4].children?.length, 3);
  assert.equal(ROLE_MATRIX_ALL_KEYS.length, 23);
});

test('Role Access Matrix rules enforce 4-role guardrails and View dependency', () => {
  // Super Admin is locked to full access across all flags
  assert.equal(ROLE_MATRIX_LOGIC_RULES.SUPER_ADMIN.lockedFullAccess, true);
  assert.equal(isFlagEditableForRole('SUPER_ADMIN', 'canView'), false);
  const superAfterToggle = applyPermissionToggle(
    'SUPER_ADMIN',
    getDefaultPermissionForRoleModule('SUPER_ADMIN', 'assets'),
    'canView',
    false,
  );
  assert.equal(superAfterToggle.canView, true);
  assert.equal(superAfterToggle.canDelete, true);
  assert.equal(superAfterToggle.canApprove, true);

  // Admin can toggle all 5 flags; enabling Create/Approval auto-enables View; disabling View clears all
  assert.equal(isFlagEditableForRole('ADMIN', 'canDelete'), true);
  assert.equal(isFlagEditableForRole('ADMIN', 'canApprove'), true);
  const adminOff: RolePermissionEntry = {
    moduleKey: 'assets',
    canView: false,
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canApprove: false,
  };
  const adminApproved = applyPermissionToggle('ADMIN', adminOff, 'canApprove', true);
  assert.equal(adminApproved.canView, true);
  assert.equal(adminApproved.canApprove, true);
  const adminCleared = applyPermissionToggle('ADMIN', adminApproved, 'canView', false);
  assert.equal(adminCleared.canView, false);
  assert.equal(adminCleared.canApprove, false);

  // User can edit View/Create/Edit, never Delete/Approval
  assert.equal(isFlagEditableForRole('USER', 'canEdit'), true);
  assert.equal(isFlagEditableForRole('USER', 'canDelete'), false);
  assert.equal(isFlagEditableForRole('USER', 'canApprove'), false);
  const userTriedDelete = applyPermissionToggle(
    'USER',
    getDefaultPermissionForRoleModule('USER', 'security'),
    'canDelete',
    true,
  );
  assert.equal(userTriedDelete.canDelete, false);
  assert.equal(userTriedDelete.canApprove, false);

  // Viewer is strictly read-only (only canView editable)
  assert.equal(isFlagEditableForRole('VIEWER', 'canView'), true);
  assert.equal(isFlagEditableForRole('VIEWER', 'canCreate'), false);
  assert.equal(isFlagEditableForRole('VIEWER', 'canEdit'), false);
  const viewerTriedCreate = applyPermissionToggle(
    'VIEWER',
    getDefaultPermissionForRoleModule('VIEWER', 'budget'),
    'canCreate',
    true,
  );
  assert.equal(viewerTriedCreate.canView, true);
  assert.equal(viewerTriedCreate.canCreate, false);
  assert.equal(hasModulePermission('VIEWER', [viewerTriedCreate], 'budget', 'view'), true);
  assert.equal(hasModulePermission('VIEWER', [viewerTriedCreate], 'budget', 'create'), false);
});

test('syncDerivedModulePermissions and granular dashboard/division checks stay consistent', () => {
  const customAdmin = syncDerivedModulePermissions('ADMIN', [
    {
      moduleKey: 'dashboard-rapor-kendaraan',
      canView: true,
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canApprove: false,
    },
    {
      moduleKey: 'security',
      canView: true,
      canCreate: true,
      canEdit: true,
      canDelete: false,
      canApprove: true,
    },
    {
      moduleKey: 'hygiene',
      canView: false,
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canApprove: false,
    },
  ]);

  const derivedDash = customAdmin.find((p) => p.moduleKey === 'dashboard');
  const derivedDivOps = customAdmin.find((p) => p.moduleKey === 'division-ops');
  assert.equal(derivedDash?.canView, true);
  assert.equal(derivedDivOps?.canView, true);

  assert.equal(hasGranularModulePermission('ADMIN', customAdmin, 'security', 'create', 'division-ops'), true);
  assert.equal(hasGranularModulePermission('ADMIN', customAdmin, 'hygiene', 'view', 'division-ops'), false);

  // Viewer dashboard menus respect matrix canView and strictly block mutations
  const viewerPerms = syncDerivedModulePermissions('VIEWER', [
    ...DASHBOARD_MATRIX_KEYS.map((key) => ({
      moduleKey: key,
      canView: key === 'dashboard-budget-monitoring' || key === 'dashboard-rapor-kendaraan',
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canApprove: false,
    })),
  ]);
  const rules = getDefaultDashboardAccessRules();
  const viewerMenus = getAllowedDashboardMenus('VIEWER', 'usr-viewer-1', rules, viewerPerms);
  assert.ok(viewerMenus.includes('dashboard-rapor-kendaraan'));
  assert.ok(viewerMenus.includes('dashboard-budget-monitoring'));
  assert.ok(!viewerMenus.includes('dashboard-facility-tour'));
  assert.equal(
    canMutateDashboardSubMenu('VIEWER', 'usr-viewer-1', 'dashboard-budget-monitoring', 'create', rules, viewerPerms),
    false,
  );
});

test('parseTimeRangeMinutes, isMeetingBookingActiveNow, and isMeetingRoomUsedForDate evaluate live room occupancy', () => {
  assert.deepEqual(parseTimeRangeMinutes('09.00 - 11.00'), { startMinutes: 540, endMinutes: 660 });
  assert.deepEqual(parseTimeRangeMinutes('09:30-10:45'), { startMinutes: 570, endMinutes: 645 });
  assert.equal(parseTimeRangeMinutes('14.00 - 12.00'), null);
  assert.equal(parseTimeRangeMinutes('invalid'), null);

  const nowAt10 = new Date(2026, 11, 8, 10, 0, 0); // 2026-12-08 10:00 local
  assert.equal(isMeetingBookingActiveNow('2026-12-08', '09.00 - 11.00', nowAt10), true);
  assert.equal(isMeetingBookingActiveNow('2026-12-08', '13.00 - 15.00', nowAt10), false);
  assert.equal(isMeetingBookingActiveNow('2026-12-09', '09.00 - 11.00', nowAt10), false);

  // On today's date, only active-now bookings mark the room as Terpakai
  assert.equal(
    isMeetingRoomUsedForDate([{ bookingDate: '2026-12-08', slotLabel: '09.00 - 11.00' }], '2026-12-08', nowAt10),
    true,
  );
  assert.equal(
    isMeetingRoomUsedForDate([{ bookingDate: '2026-12-08', slotLabel: '13.00 - 15.00' }], '2026-12-08', nowAt10),
    false,
  );

  // On future/past date, any booking marks the room as Terpakai
  assert.equal(
    isMeetingRoomUsedForDate([{ bookingDate: '2026-12-09', slotLabel: '13.00 - 15.00' }], '2026-12-09', nowAt10),
    true,
  );
  assert.equal(isMeetingRoomUsedForDate([], '2026-12-09', nowAt10), false);
});

test('getCurrentTransportationShift and getTransportationShiftBadgeState follow 07-14, 14-21, 21-07 windows', () => {
  const morning = new Date(2026, 11, 8, 9, 30, 0);
  const afternoon = new Date(2026, 11, 8, 15, 0, 0);
  const night = new Date(2026, 11, 8, 22, 15, 0);
  const earlyNight = new Date(2026, 11, 9, 3, 0, 0);

  assert.equal(getCurrentTransportationShift(morning), 'P');
  assert.equal(getCurrentTransportationShift(afternoon), 'S');
  assert.equal(getCurrentTransportationShift(night), 'M');
  assert.equal(getCurrentTransportationShift(earlyNight), 'M');

  // During Pagi (09:30): P active, S & M upcoming
  assert.equal(getTransportationShiftPhase('P', morning), 'active');
  assert.equal(getTransportationShiftPhase('S', morning), 'upcoming');
  assert.equal(getTransportationShiftPhase('M', morning), 'upcoming');

  // Checked vehicle on Pagi -> P done (green), S & M upcoming (gray)
  assert.equal(getTransportationShiftBadgeState('P', true, 'P', morning), 'done');
  assert.equal(getTransportationShiftBadgeState('S', false, 'P', morning), 'upcoming');
  assert.equal(getTransportationShiftBadgeState('M', false, 'P', morning), 'upcoming');

  // Unchecked vehicle on Pagi -> P pending (red), S & M upcoming (gray)
  assert.equal(getTransportationShiftBadgeState('P', false, 'P', morning), 'pending');

  // During Siang (15:00): P elapsed (red if unchecked), S active (red if unchecked), M upcoming (gray)
  assert.equal(getTransportationShiftBadgeState('P', false, 'S', afternoon), 'pending');
  assert.equal(getTransportationShiftBadgeState('S', false, 'S', afternoon), 'pending');
  assert.equal(getTransportationShiftBadgeState('M', false, 'S', afternoon), 'upcoming');
});

test('Kartu Pemeriksaan Mobil metadata, operational status labels, and strict mandatory validation', () => {
  const fortuner = FLEET_HYGIENE_UNITS.Mobil.find((u) => u.plateNumber === 'B 1362 CJC');
  assert.ok(fortuner);
  assert.equal(fortuner.brandModel, 'Toyota Fortuner');
  assert.equal(fortuner.year, '2015');

  assert.equal(MOBIL_OPERATIONAL_TEMPLATE.length, 4);
  assert.equal(MOBIL_OPERATIONAL_TEMPLATE[0].section, 'PEMERIKSAAN KETERSEDIAAN ASSET');
  assert.equal(MOBIL_OPERATIONAL_TEMPLATE[0].items.length, 14);
  assert.equal(MOBIL_OPERATIONAL_TEMPLATE[1].section, 'TES FUNGSI');
  assert.equal(MOBIL_OPERATIONAL_TEMPLATE[1].items.length, 13);
  assert.equal(MOBIL_OPERATIONAL_TEMPLATE[2].section, 'PENGECEKAN');
  assert.equal(MOBIL_OPERATIONAL_TEMPLATE[2].items.length, 5);
  assert.equal(MOBIL_OPERATIONAL_TEMPLATE[3].section, 'PENGECEKAN LAINNYA');
  assert.equal(MOBIL_OPERATIONAL_TEMPLATE[3].items.length, 14);

  // Permanent patent barcodes per vehicle plate
  assert.equal(fortuner.barcodeId, 'MHKN-OPS-B-1362-CJC');
  assert.equal(getVehiclePatentBarcode('B 1362 CJC'), 'MHKN-OPS-B-1362-CJC');
  assert.equal(getVehiclePatentBarcode('B 7119 IE'), 'MHKN-OPS-B-7119-IE');
  assert.equal(getVehiclePatentBarcode('B 1794 SIX'), 'MHKN-OPS-B-1794-SIX');
  assert.equal(getVehiclePatentBarcode('B 4368 SPT'), 'MHKN-OPS-B-4368-SPT');

  assert.deepEqual(getOperationalStatusLabels('PEMERIKSAAN KETERSEDIAAN ASSET'), {
    positiveCode: 'B',
    positiveLabel: 'Ada',
    negativeCode: 'T/A',
    negativeLabel: 'Tidak Ada',
  });
  assert.deepEqual(getOperationalStatusLabels('TES FUNGSI'), {
    positiveCode: 'B',
    positiveLabel: 'Baik',
    negativeCode: 'R',
    negativeLabel: 'Tidak Baik',
  });
  assert.equal(formatIsoToDdMmYyyy('2026-12-09'), '09/12/2026');

  // Pending shift reminders use 07:00-14:00, 14:00-21:00, 21:00-07:00
  const reminders = getOperationalPendingShiftReminders([], '2026-12-09', new Date(2026, 11, 9, 15, 0, 0));
  assert.equal(reminders.filter((r) => !r.submitted).length, 3);
  assert.equal(reminders[0].windowLabel, '07:00 - 14:00');
  assert.equal(reminders[1].windowLabel, '14:00 - 21:00');
  assert.equal(reminders[2].windowLabel, '21:00 - 07:00');

  // Strict mandatory validation blocks partial checks, missing finding note/photo, or missing signatures
  const incomplete = validateChecklistSubmission(
    [
      { key: 'a', status: 'B' },
      { key: 'b', status: undefined },
    ],
    'data:image/png;base64,abc',
    'data:image/png;base64,def',
  );
  assert.equal(incomplete.valid, false);
  assert.equal(incomplete.unfilledKeys.length, 1);

  const missingFindingEvidence = validateChecklistSubmission(
    [
      { key: 'a', status: 'B' },
      { key: 'b', status: 'R', findingNote: '', findingPhotoId: '' },
    ],
    'data:image/png;base64,abc',
    'data:image/png;base64,def',
  );
  assert.equal(missingFindingEvidence.valid, false);
  assert.equal(missingFindingEvidence.missingFindingNoteKeys.length, 1);
  assert.equal(missingFindingEvidence.missingFindingPhotoKeys.length, 1);

  const validComplete = validateChecklistSubmission(
    [
      { key: 'a', status: 'B' },
      { key: 'b', status: 'T/A', findingNote: 'Dongkrak dipinjam bengkel', findingPhotoId: 'att-123' },
    ],
    'data:image/png;base64,abc',
    'data:image/png;base64,def',
  );
  assert.equal(validComplete.valid, true);
  assert.equal(validComplete.errorMessage, null);
});

test('checklist Melihat/Mengisi mode role access and direct vehicle category mapping', () => {
  assert.equal(canUseChecklistInputMode('SUPER_ADMIN'), true);
  assert.equal(canUseChecklistInputMode('ADMIN'), true);
  assert.equal(canUseChecklistInputMode('USER'), true);
  assert.equal(canUseChecklistInputMode('VIEWER'), false);

  assert.equal(resolveChecklistInteractionMode('SUPER_ADMIN', 'edit'), 'edit');
  assert.equal(resolveChecklistInteractionMode('SUPER_ADMIN', 'view'), 'view');
  assert.equal(resolveChecklistInteractionMode('ADMIN', 'edit'), 'edit');
  assert.equal(resolveChecklistInteractionMode('USER', 'edit'), 'edit');
  assert.equal(resolveChecklistInteractionMode('VIEWER', 'edit'), 'view');
  assert.equal(resolveChecklistInteractionMode('VIEWER', 'view'), 'view');

  assert.equal(mapFleetKindToCategory('mobil'), 'Mobil');
  assert.equal(mapFleetKindToCategory('motor'), 'Motor');
  assert.equal(mapFleetKindToCategory('ambulance'), 'Ambulance');
});

test('buildChecklistExportPivotRows combines P/S/M shifts into 3 separate shift columns for PDF and Excel', () => {
  const sampleLogs = [
    {
      logDate: '2026-12-09',
      shift: 'P' as const,
      vehicleCategory: 'Mobil' as const,
      plateNumber: 'B 1362 CJC',
      vehicleBrand: 'Toyota Fortuner',
      manufactureYear: '2015',
      picName: 'Budi',
      staffGaName: 'Rina',
      items: [
        {
          key: 'asset_stnk',
          section: 'PEMERIKSAAN KETERSEDIAAN ASSET',
          label: 'STNK',
          checked: true,
          status: 'B' as const,
        },
        {
          key: 'fn_lampu',
          section: 'TES FUNGSI',
          label: 'Lampu Utama',
          checked: true,
          status: 'B' as const,
        },
      ],
    },
    {
      logDate: '2026-12-09',
      shift: 'S' as const,
      vehicleCategory: 'Mobil' as const,
      plateNumber: 'B 1362 CJC',
      vehicleBrand: 'Toyota Fortuner',
      manufactureYear: '2015',
      picName: 'Andi',
      staffGaName: 'Rina',
      items: [
        {
          key: 'asset_stnk',
          section: 'PEMERIKSAAN KETERSEDIAAN ASSET',
          label: 'STNK',
          checked: false,
          status: 'T/A' as const,
          findingNote: 'STNK di meja administrasi',
          findingPhotoId: 'att-99',
        },
        {
          key: 'fn_lampu',
          section: 'TES FUNGSI',
          label: 'Lampu Utama',
          checked: false,
          status: 'R' as const,
          findingNote: 'Lampu kiri redup',
        },
      ],
    },
    {
      logDate: '2026-12-09',
      shift: 'M' as const,
      vehicleCategory: 'Mobil' as const,
      plateNumber: 'B 1362 CJC',
      vehicleBrand: 'Toyota Fortuner',
      manufactureYear: '2015',
      picName: 'Dedi',
      staffGaName: 'Siti',
      items: [
        {
          key: 'asset_stnk',
          section: 'PEMERIKSAAN KETERSEDIAAN ASSET',
          label: 'STNK',
          checked: true,
          status: 'B' as const,
        },
      ],
    },
  ];

  const fullRows = buildChecklistExportPivotRows(sampleLogs, 'full');
  assert.equal(fullRows.length, 2);
  const stnkRow = fullRows.find((r) => r.label === 'STNK');
  assert.ok(stnkRow);
  assert.equal(stnkRow.displayDate, '09/12/2026');
  assert.equal(stnkRow.shiftP, 'Ada');
  assert.equal(stnkRow.shiftS, 'Tidak Ada');
  assert.equal(stnkRow.shiftM, 'Ada');
  assert.equal(stnkRow.photoStatus, 'Terlampir (Kamera)');
  assert.ok(stnkRow.findingNotes.includes('[Siang] STNK di meja administrasi'));
  assert.ok(stnkRow.drivers.includes('Pagi: Budi'));
  assert.ok(stnkRow.drivers.includes('Malam: Dedi'));

  const compactRows = buildChecklistExportPivotRows(sampleLogs, 'compact');
  const lampRow = compactRows.find((r) => r.label === 'Lampu Utama');
  assert.ok(lampRow);
  assert.equal(lampRow.shiftP, 'Baik');
  assert.equal(lampRow.shiftS, 'Tidak Baik');
  assert.equal(lampRow.shiftM, '-');
  assert.ok(lampRow.findingNotes.includes('[S] Lampu kiri redup'));
  assert.ok(lampRow.drivers.includes('P: Budi'));
});




