import crypto from 'node:crypto';
import { Router } from 'express';
import type {
  ChecklistDetailItem,
  DashboardAccessRules,
  ErpDashboardSummary,
  ErpRoleCode,
  FacilityTourPhotoAttachment,
  HygieneCategoryKey,
  HygieneLogisticsSource,
  HygieneMonthlyFormType,
  VehicleHygieneCategory,
  VehicleHygieneShift,
} from '../../src/types/erp';
import {
  calculateAuditSummary,
  canAccessDashboardSubMenu,
  canMutateDashboardSubMenu,
  classifyMaintenanceReminder,
  classifyTaxReminder,
  diffDaysFromDate,
  filterActiveFacilityTours,
  filterActiveWorkPrograms,
  getDefaultDashboardAccessRules,
  getLocalIsoDate,
  getMonthTurnoverInfo,
  getMortuaryMissingFields,
  getVehicleHygieneShiftStatus,
  hasModulePermission,
  matchesDivisionOrSubScope,
  matchesFacilityTourDivisionMenu,
  normalizeDashboardAccessRules,
  normalizeFacilityTourDivisionScope,
  resolveEffectiveUserDivision,
  syncDerivedModulePermissions,
} from '../../src/utils/erpLogic';
import { FLEET_HYGIENE_UNITS } from '../../src/utils/vehicleHygieneTemplates';
import {
  getPermissionsForRole,
  requireErpAuth,
  requirePermission,
  signErpToken,
  type ErpAuthRequest,
} from '../auth';
import {
  getDb,
  hashPassword,
  logActivity,
  syncDashboardWarningListTable,
  verifyPassword,
} from '../db';

export const erpCoreRouter = Router();

const SAFE_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const SAFE_ATTACHMENT_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

function readDashboardAccessRules(db: ReturnType<typeof getDb>): DashboardAccessRules {
  try {
    const row = db
      .prepare("SELECT value FROM app_settings WHERE key = 'dashboardAccessRules'")
      .get() as { value: string } | undefined;
    if (!row?.value) return getDefaultDashboardAccessRules();
    return normalizeDashboardAccessRules(JSON.parse(row.value));
  } catch {
    return getDefaultDashboardAccessRules();
  }
}

const DIVISION_TO_MODULE_KEYS: Record<string, string[]> = {
  'Driver & Transport': ['fleet', 'vehicle-maintenance', 'vehicle-tax'],
  'Pengelolaan Kamar Jenazah (Mortuary)': ['mortuary'],
  'Aset Non Medis': ['assets'],
  'Pengelolaan Parkir': ['parking-cards', 'access-cards', 'parking-revenue', 'audits'],
  SLA: ['sla', 'inspections'],
  Perizinan: ['perizinan'],
  Budget: ['budget'],
  Security: ['security'],
  'Cleaning Service': ['cleaning'],
  'Linen & Laundry': ['linen'],
  Hygiene: ['hygiene'],
};

function canMutateSideOperationalChecklist(
  _db: ReturnType<typeof getDb>,
  user: NonNullable<ErpAuthRequest['erpUser']>,
  divisionScope: string,
  action: 'create' | 'update',
  rules: DashboardAccessRules,
): boolean {
  if (user.roleCode === 'SUPER_ADMIN') return true;
  if (user.roleCode === 'VIEWER') return false;
  const perms = getPermissionsForRole(user.roleId);
  if (canMutateDashboardSubMenu(user.roleCode, user.sub, 'dashboard-operational-checklist', action, rules, perms)) {
    return true;
  }
  const modKeys = DIVISION_TO_MODULE_KEYS[divisionScope] ?? ['division-ops'];
  const permAction = action === 'create' ? 'create' : 'edit';
  return modKeys.some(
    (key) =>
      hasModulePermission(user.roleCode, perms, key, permAction) ||
      (user.roleCode === 'USER' && hasModulePermission(user.roleCode, perms, key, 'create')),
  );
}

function canMutateSideDashboardMonitoring(
  user: NonNullable<ErpAuthRequest['erpUser']>,
  divisionScope: string,
  subMenuId: 'dashboard-facility-tour' | 'dashboard-work-program' | 'dashboard-risk-register',
  action: 'create' | 'update',
  rules: DashboardAccessRules,
): boolean {
  if (user.roleCode === 'SUPER_ADMIN') return true;
  if (user.roleCode === 'VIEWER') return false;
  const perms = getPermissionsForRole(user.roleId);
  if (canMutateDashboardSubMenu(user.roleCode, user.sub, subMenuId, action, rules, perms)) {
    return true;
  }
  const effectiveDiv = resolveEffectiveUserDivision(user.roleCode, user.divisionScope, rules);
  if (
    effectiveDiv !== 'Semua Bagian' &&
    effectiveDiv.toLowerCase() !== divisionScope.toLowerCase()
  ) {
    return false;
  }
  const modKeys = DIVISION_TO_MODULE_KEYS[divisionScope] ?? ['division-ops'];
  if (user.roleCode === 'ADMIN') {
    const permAction = action === 'create' ? 'create' : 'edit';
    return modKeys.some((key) => hasModulePermission(user.roleCode, perms, key, permAction));
  }
  if (user.roleCode === 'USER' && action === 'create' && subMenuId === 'dashboard-facility-tour') {
    return modKeys.some((key) => hasModulePermission(user.roleCode, perms, key, 'create'));
  }
  return false;
}

function parseChecklistItemsJson(rawJson: string | null | undefined): ChecklistDetailItem[] {
  try {
    const raw = JSON.parse(rawJson || '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x) => x && typeof x.item === 'string' && x.item.trim().length > 0)
      .map((x) => ({ item: String(x.item), checked: Boolean(x.checked) }));
  } catch {
    return [];
  }
}

function storeSuperAdminRecoveryKey(db: ReturnType<typeof getDb>): string {
  const recoveryKey = `GA-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const { hash, salt } = hashPassword(recoveryKey);
  const upsert = db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  );
  upsert.run('superAdminRecoveryHash', hash);
  upsert.run('superAdminRecoverySalt', salt);
  return recoveryKey;
}

function isManualSuperAdminClaimed(db: ReturnType<typeof getDb>): boolean {
  const settingRow = db
    .prepare("SELECT value FROM app_settings WHERE key = 'manualSuperAdminClaimed'")
    .get() as { value: string } | undefined;
  if (settingRow?.value === '1') return true;

  const manualClaimLog = db
    .prepare(
      `SELECT 1 AS ok FROM activity_logs
       WHERE action IN ('CLAIM_SUPER_ADMIN', 'CLAIM_FIRST_MANUAL_SUPER_ADMIN', 'RECOVER_SUPER_ADMIN')
       LIMIT 1`,
    )
    .get() as { ok: number } | undefined;
  if (manualClaimLog) return true;

  const manualSuperAdminUser = db
    .prepare(
      `SELECT 1 AS ok FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE r.code = 'SUPER_ADMIN'
         AND u.status = 'Aktif'
         AND LOWER(u.email) NOT LIKE '%@gmail.com'
       LIMIT 1`,
    )
    .get() as { ok: number } | undefined;
  return Boolean(manualSuperAdminUser);
}

function markManualSuperAdminClaimed(db: ReturnType<typeof getDb>): void {
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ('manualSuperAdminClaimed', '1', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`,
  ).run();
}

// 1. Auth Status
erpCoreRouter.get('/auth/status', (_req, res) => {
  const db = getDb();
  const envConfigured = Boolean(
    process.env.GA_ADMIN_PASSCODE && process.env.GA_ADMIN_PASSCODE.trim().length > 0,
  );
  const superAdminCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE r.code = 'SUPER_ADMIN' AND u.status = 'Aktif'`,
      )
      .get() as { c: number }
  ).c;
  const totalUsers = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
  const firstManualSuperAdminAvailable = !envConfigured && !isManualSuperAdminClaimed(db);

  res.json({
    superAdminClaimed: envConfigured || superAdminCount > 0,
    envAdminConfigured: envConfigured,
    hasDbSuperAdmin: superAdminCount > 0,
    firstManualSuperAdminAvailable,
    totalUsers,
  });
});

// 1b. Public Departments list for User registration form
erpCoreRouter.get('/auth/departments', (_req, res) => {
  const db = getDb();
  const departments = db
    .prepare('SELECT id, code, name FROM departments ORDER BY name ASC')
    .all() as Array<{ id: string; code: string; name: string }>;
  res.json({ departments });
});

// 2. First-run Super Admin Claim
erpCoreRouter.post('/auth/claim-super-admin', (req, res) => {
  const envPasscode = process.env.GA_ADMIN_PASSCODE?.trim();
  if (envPasscode) {
    res.status(409).json({ error: 'Super Admin sudah dikelola melalui konfigurasi server.' });
    return;
  }

  const db = getDb();
  const existingCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE r.code = 'SUPER_ADMIN'`,
      )
      .get() as { c: number }
  ).c;
  if (existingCount > 0) {
    res.status(409).json({ error: 'Akun Super Admin sudah diaktivasi sebelumnya.' });
    return;
  }

  const name = typeof req.body?.name === 'string' && req.body.name.trim().length >= 2
    ? req.body.name.trim()
    : 'Kepala Divisi GA';
  const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(rawEmail)) {
    res.status(400).json({ error: 'Masukkan alamat Gmail atau email yang valid.' });
    return;
  }
  const email = rawEmail;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (password.length < 6) {
    res.status(400).json({ error: 'Kata sandi Super Admin minimal 6 karakter.' });
    return;
  }

  const { hash, salt } = hashPassword(password);
  const id = 'usr-superadmin-01';
  db.prepare(
    `INSERT INTO users (id, name, email, employee_id, role_id, department_id, status, password_hash, password_salt)
     VALUES (?, ?, ?, 'GA-001', 'role-super-admin', 'dept-ga', 'Aktif', ?, ?)`,
  ).run(id, name, email, hash, salt);

  logActivity(db, {
    userId: id,
    userName: name,
    userRole: 'SUPER_ADMIN',
    moduleKey: 'users',
    action: 'CLAIM_SUPER_ADMIN',
    entityType: 'user',
    entityId: id,
    details: `Aktivasi perdana akun Super Admin (${email})`,
  });

  const recoveryKey = storeSuperAdminRecoveryKey(db);
  markManualSuperAdminClaimed(db);

  const permissions = getPermissionsForRole('role-super-admin');
  const token = signErpToken({
    sub: id,
    name,
    email,
    roleId: 'role-super-admin',
    roleCode: 'SUPER_ADMIN',
    roleName: 'Super Admin',
    departmentId: 'dept-ga',
    divisionScope: 'Semua Bagian',
    subDivisionScope: 'Seluruh Sub-Bagian',
  });

  res.status(201).json({
    token,
    recoveryKey,
    user: {
      id,
      name,
      email,
      employeeId: 'GA-001',
      roleId: 'role-super-admin',
      roleCode: 'SUPER_ADMIN' as ErpRoleCode,
      roleName: 'Super Admin',
      departmentId: 'dept-ga',
      departmentName: 'General Affairs',
      divisionScope: 'Semua Bagian',
      subDivisionScope: 'Seluruh Sub-Bagian',
      status: 'Aktif' as const,
      createdAt: new Date().toISOString(),
    },
    permissions,
  });
});

// 3. Self-register lowest-privilege User account
erpCoreRouter.post('/auth/register-staff', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId.trim() : 'USR-NEW';
  const departmentId = typeof req.body?.departmentId === 'string' && req.body.departmentId ? req.body.departmentId : 'dept-ga';

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (name.length < 2 || !emailRegex.test(email) || password.length < 6) {
    res.status(400).json({ error: 'Nama (min 2 huruf), alamat Gmail/email valid, dan kata sandi (min 6 karakter) wajib diisi.' });
    return;
  }

  const db = getDb();
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (exists) {
    res.status(409).json({ error: 'Email tersebut sudah terdaftar.' });
    return;
  }

  const dept = db.prepare('SELECT id, name FROM departments WHERE id = ?').get(departmentId) as
    | { id: string; name: string }
    | undefined;
  const resolvedDeptId = dept ? dept.id : 'dept-ga';
  const resolvedDeptName = dept ? dept.name : 'General Affairs';

  const { hash, salt } = hashPassword(password);
  const id = `usr-${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(
    `INSERT INTO users (id, name, email, employee_id, role_id, department_id, status, password_hash, password_salt)
     VALUES (?, ?, ?, ?, 'role-user', ?, 'Aktif', ?, ?)`,
  ).run(id, name, email, employeeId || 'USR-NEW', resolvedDeptId, hash, salt);

  logActivity(db, {
    userId: id,
    userName: name,
    userRole: 'USER',
    moduleKey: 'users',
    action: 'REGISTER',
    entityType: 'user',
    entityId: id,
    details: `Registrasi akun User GA (${email})`,
  });

  const permissions = getPermissionsForRole('role-user');
  const token = signErpToken({
    sub: id,
    name,
    email,
    roleId: 'role-user',
    roleCode: 'USER',
    roleName: 'User',
    departmentId: resolvedDeptId,
    divisionScope: 'Semua Bagian',
    subDivisionScope: 'Seluruh Sub-Bagian',
  });

  res.status(201).json({
    token,
    user: {
      id,
      name,
      email,
      employeeId: employeeId || 'USR-NEW',
      roleId: 'role-user',
      roleCode: 'USER' as ErpRoleCode,
      roleName: 'User',
      departmentId: resolvedDeptId,
      departmentName: resolvedDeptName,
      divisionScope: 'Semua Bagian',
      subDivisionScope: 'Seluruh Sub-Bagian',
      status: 'Aktif' as const,
      createdAt: new Date().toISOString(),
    },
    permissions,
  });
});

// 4. Login (4 canonical roles: SUPER_ADMIN, ADMIN, USER, VIEWER)
erpCoreRouter.post('/auth/login', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const portalScope = req.body?.portalScope === 'admin' || req.body?.portalScope === 'user' ? req.body.portalScope : undefined;
  const loginRole: ErpRoleCode | undefined =
    req.body?.loginRole === 'SUPER_ADMIN' ||
    req.body?.loginRole === 'ADMIN' ||
    req.body?.loginRole === 'USER' ||
    req.body?.loginRole === 'VIEWER'
      ? req.body.loginRole
      : undefined;
  if (!email || !password) {
    res.status(400).json({ error: 'Alamat Gmail/email dan kata sandi wajib diisi.' });
    return;
  }

  const envPasscode = process.env.GA_ADMIN_PASSCODE?.trim();
  const db = getDb();

  if (envPasscode && portalScope !== 'user' && email === 'superadmin.ga@mayapada.co.id') {
    const pBuf = Buffer.from(password);
    const eBuf = Buffer.from(envPasscode);
    if (pBuf.length === eBuf.length && crypto.timingSafeEqual(pBuf, eBuf)) {
      if (loginRole && loginRole !== 'SUPER_ADMIN') {
        res.status(403).json({
          error: 'Akun ini terdaftar dengan peran Super Admin. Silakan pilih aturan login Super Admin.',
        });
        return;
      }
      const permissions = getPermissionsForRole('role-super-admin');
      const token = signErpToken({
        sub: 'usr-env-superadmin',
        name: 'Super Admin GA',
        email,
        roleId: 'role-super-admin',
        roleCode: 'SUPER_ADMIN',
        roleName: 'Super Admin',
        departmentId: 'dept-ga',
      });
      res.json({
        token,
        user: {
          id: 'usr-env-superadmin',
          name: 'Super Admin GA',
          email,
          employeeId: 'GA-001',
          roleId: 'role-super-admin',
          roleCode: 'SUPER_ADMIN',
          roleName: 'Super Admin',
          departmentId: 'dept-ga',
          departmentName: 'General Affairs',
          status: 'Aktif',
          createdAt: new Date().toISOString(),
        },
        permissions,
      });
      return;
    }
  }

  const user = db
    .prepare(
      `SELECT u.*, r.code AS role_code, r.name AS role_name, d.name AS department_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.email = ?`,
    )
    .get(email) as
    | {
        id: string;
        name: string;
        email: string;
        employee_id: string;
        role_id: string;
        role_code: ErpRoleCode;
        role_name: string;
        department_id: string | null;
        department_name: string | null;
        division_scope: string | null;
        sub_division_scope: string | null;
        status: 'Aktif' | 'Nonaktif';
        password_hash: string;
        password_salt: string;
        created_at: string;
      }
    | undefined;

  if (!user || !verifyPassword(password, user.password_hash, user.password_salt)) {
    res.status(401).json({ error: 'Alamat Gmail/email atau kata sandi tidak sesuai.' });
    return;
  }

  if (user.status !== 'Aktif') {
    res.status(403).json({ error: 'Akun Anda berstatus Nonaktif. Hubungi Super Admin atau Admin GA.' });
    return;
  }

  if (loginRole && user.role_code !== loginRole) {
    res.status(403).json({
      error: `Akun ini memiliki peran ${user.role_name}. Silakan pilih aturan login ${user.role_name}.`,
    });
    return;
  }
  if (portalScope === 'admin' && user.role_code === 'USER') {
    res.status(403).json({
      error: 'Akun ini terdaftar sebagai User. Silakan masuk menggunakan peran User.',
    });
    return;
  }
  if (portalScope === 'user' && user.role_code !== 'USER') {
    res.status(403).json({
      error: `Akun ini memiliki peran ${user.role_name}. Silakan masuk sesuai peran ${user.role_name}.`,
    });
    return;
  }

  const divScope = user.division_scope || 'Semua Bagian';
  const subDivScope = user.sub_division_scope || 'Seluruh Sub-Bagian';
  const permissions = getPermissionsForRole(user.role_id);
  const token = signErpToken({
    sub: user.id,
    name: user.name,
    email: user.email,
    roleId: user.role_id,
    roleCode: user.role_code,
    roleName: user.role_name,
    departmentId: user.department_id,
    divisionScope: divScope,
    subDivisionScope: subDivScope,
  });

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      employeeId: user.employee_id,
      roleId: user.role_id,
      roleCode: user.role_code,
      roleName: user.role_name,
      departmentId: user.department_id,
      departmentName: user.department_name,
      divisionScope: divScope,
      subDivisionScope: subDivScope,
      status: user.status,
      createdAt: user.created_at,
    },
    permissions,
  });
});

// 4b. Unified Manual Access (4 canonical roles: SUPER_ADMIN, ADMIN, USER, VIEWER)
erpCoreRouter.post('/auth/manual-access', (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const pin = typeof req.body?.pin === 'string' ? req.body.pin : '';
  const rawLoginRole = req.body?.loginRole;
  const loginRole: ErpRoleCode | undefined =
    rawLoginRole === 'SUPER_ADMIN' ||
    rawLoginRole === 'ADMIN' ||
    rawLoginRole === 'USER' ||
    rawLoginRole === 'VIEWER'
      ? rawLoginRole
      : undefined;

  if (typeof rawLoginRole === 'string' && !loginRole) {
    res.status(400).json({ error: 'Aturan login hanya terdiri dari Super Admin, Admin, User, atau Viewer.' });
    return;
  }

  if (username.length < 2 || pin.length < 4) {
    res.status(400).json({ error: 'Nama Pengguna (min. 2 karakter) dan Pin (min. 4 karakter) wajib diisi.' });
    return;
  }

  const lookup = username.toLowerCase();
  const envPasscode = process.env.GA_ADMIN_PASSCODE?.trim();
  const db = getDb();

  if (envPasscode && (lookup === 'superadmin.ga@mayapada.co.id' || lookup === 'super admin ga')) {
    const pBuf = Buffer.from(pin);
    const eBuf = Buffer.from(envPasscode);
    if (pBuf.length === eBuf.length && crypto.timingSafeEqual(pBuf, eBuf)) {
      if (loginRole && loginRole !== 'SUPER_ADMIN') {
        res.status(403).json({
          error: 'Akun ini adalah Super Admin. Pilih peran login Super Admin.',
        });
        return;
      }
      const permissions = getPermissionsForRole('role-super-admin');
      const token = signErpToken({
        sub: 'usr-env-superadmin',
        name: 'Super Admin GA',
        email: 'superadmin.ga@mayapada.co.id',
        roleId: 'role-super-admin',
        roleCode: 'SUPER_ADMIN',
        roleName: 'Super Admin',
        departmentId: 'dept-ga',
      });
      res.json({
        token,
        created: false,
        user: {
          id: 'usr-env-superadmin',
          name: 'Super Admin GA',
          email: 'superadmin.ga@mayapada.co.id',
          employeeId: 'GA-001',
          roleId: 'role-super-admin',
          roleCode: 'SUPER_ADMIN',
          roleName: 'Super Admin',
          departmentId: 'dept-ga',
          departmentName: 'General Affairs',
          status: 'Aktif',
          createdAt: new Date().toISOString(),
        },
        permissions,
      });
      return;
    }
  }

  const candidates = db
    .prepare(
      `SELECT u.*, r.code AS role_code, r.name AS role_name, d.name AS department_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE LOWER(u.email) = ? OR LOWER(u.name) = ?
       ORDER BY (LOWER(u.email) = ?) DESC, (u.status = 'Aktif') DESC, (r.code = 'SUPER_ADMIN') DESC`,
    )
    .all(lookup, lookup, lookup) as Array<{
    id: string;
    name: string;
    email: string;
    employee_id: string;
    role_id: string;
    role_code: ErpRoleCode;
    role_name: string;
    department_id: string | null;
    department_name: string | null;
    status: 'Aktif' | 'Nonaktif';
    division_scope: string | null;
    sub_division_scope: string | null;
    password_hash: string;
    password_salt: string;
    created_at: string;
  }>;

  if (candidates.length > 0) {
    const matched = candidates.find((c) => verifyPassword(pin, c.password_hash, c.password_salt));
    if (matched) {
      if (matched.status !== 'Aktif') {
        res.status(403).json({
          error: 'Akun Anda masih menunggu persetujuan Admin atau berstatus Nonaktif. Hubungi Admin / Super Admin.',
        });
        return;
      }
      if (loginRole && matched.role_code !== loginRole) {
        res.status(403).json({
          error: `Akun ini terdaftar dengan peran ${matched.role_name}. Silakan pilih aturan login ${matched.role_name}.`,
        });
        return;
      }
      const divScope = matched.division_scope || 'Semua Bagian';
      const subDivScope = matched.sub_division_scope || 'Seluruh Sub-Bagian';
      const permissions = getPermissionsForRole(matched.role_id);
      const token = signErpToken({
        sub: matched.id,
        name: matched.name,
        email: matched.email,
        roleId: matched.role_id,
        roleCode: matched.role_code,
        roleName: matched.role_name,
        departmentId: matched.department_id,
        divisionScope: divScope,
        subDivisionScope: subDivScope,
      });
      res.json({
        token,
        created: false,
        pendingApproval: false,
        user: {
          id: matched.id,
          name: matched.name,
          email: matched.email,
          employeeId: matched.employee_id,
          roleId: matched.role_id,
          roleCode: matched.role_code,
          roleName: matched.role_name,
          departmentId: matched.department_id,
          departmentName: matched.department_name,
          divisionScope: divScope,
          subDivisionScope: subDivScope,
          status: matched.status,
          createdAt: matched.created_at,
        },
        permissions,
      });
      return;
    }

    // One-time atomic activation: if the user enters an existing Google-SSO-only Super Admin
    // before any manual Super Admin PIN has ever been claimed, bind this PIN and lock the claim.
    const googleSuperAdminCandidate = candidates.find(
      (c) => c.role_code === 'SUPER_ADMIN' && c.status === 'Aktif',
    );
    if (
      googleSuperAdminCandidate &&
      !envPasscode &&
      (!loginRole || loginRole === 'SUPER_ADMIN')
    ) {
      let claimed = false;
      let recoveryKey: string | undefined;
      db.exec('BEGIN IMMEDIATE');
      try {
        if (!isManualSuperAdminClaimed(db)) {
          const { hash, salt } = hashPassword(pin);
          db.prepare(
            `UPDATE users
             SET password_hash = ?, password_salt = ?, updated_at = datetime('now')
             WHERE id = ?`,
          ).run(hash, salt, googleSuperAdminCandidate.id);
          markManualSuperAdminClaimed(db);
          recoveryKey = storeSuperAdminRecoveryKey(db);
          logActivity(db, {
            userId: googleSuperAdminCandidate.id,
            userName: googleSuperAdminCandidate.name,
            userRole: 'SUPER_ADMIN',
            moduleKey: 'users',
            action: 'CLAIM_FIRST_MANUAL_SUPER_ADMIN',
            entityType: 'user',
            entityId: googleSuperAdminCandidate.id,
            details: `Aktivasi PIN login manual perdana Super Admin (${googleSuperAdminCandidate.name})`,
          });
          claimed = true;
        }
        db.exec('COMMIT');
      } catch (txErr) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore rollback error
        }
        throw txErr;
      }

      if (claimed) {
        const divScope = googleSuperAdminCandidate.division_scope || 'Semua Bagian';
        const subDivScope = googleSuperAdminCandidate.sub_division_scope || 'Seluruh Sub-Bagian';
        const permissions = getPermissionsForRole(googleSuperAdminCandidate.role_id);
        const token = signErpToken({
          sub: googleSuperAdminCandidate.id,
          name: googleSuperAdminCandidate.name,
          email: googleSuperAdminCandidate.email,
          roleId: googleSuperAdminCandidate.role_id,
          roleCode: 'SUPER_ADMIN',
          roleName: 'Super Admin',
          departmentId: googleSuperAdminCandidate.department_id,
          divisionScope: divScope,
          subDivisionScope: subDivScope,
        });
        res.json({
          token,
          created: false,
          pendingApproval: false,
          recoveryKey,
          user: {
            id: googleSuperAdminCandidate.id,
            name: googleSuperAdminCandidate.name,
            email: googleSuperAdminCandidate.email,
            employeeId: googleSuperAdminCandidate.employee_id,
            roleId: googleSuperAdminCandidate.role_id,
            roleCode: 'SUPER_ADMIN' as ErpRoleCode,
            roleName: 'Super Admin',
            departmentId: googleSuperAdminCandidate.department_id,
            departmentName: googleSuperAdminCandidate.department_name,
            divisionScope: divScope,
            subDivisionScope: subDivScope,
            status: 'Aktif' as const,
            createdAt: googleSuperAdminCandidate.created_at,
          },
          permissions,
        });
        return;
      }
    }

    res.status(401).json({ error: 'Nama Pengguna atau Pin tidak sesuai.' });
    return;
  }

  // Create new account inside an atomic transaction:
  // First manual account activates directly as SUPER_ADMIN (Aktif) and locks one-time bootstrap;
  // all subsequent new manual accounts are created as pending USER (Nonaktif).
  const safeSlug = lookup.replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '') || 'user';
  const resolvedEmail = lookup.includes('@')
    ? lookup
    : `${safeSlug}.${crypto.randomUUID().slice(0, 4)}@mayapada.ga`;
  const resolvedName = username.includes('@') ? username.split('@')[0] : username;
  const { hash, salt } = hashPassword(pin);

  let isFirstManualSuperAdmin = false;
  let userId = '';
  let roleId = 'role-user';
  let roleCode: ErpRoleCode = 'USER';
  let roleName = 'User';
  let employeeId = 'USR-GA';
  let recoveryKey: string | undefined;
  let rejectedPrivilegedRole = false;

  db.exec('BEGIN IMMEDIATE');
  try {
    const totalSuperAdminCount = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM users u
           JOIN roles r ON u.role_id = r.id
           WHERE r.code = 'SUPER_ADMIN'`,
        )
        .get() as { c: number }
    ).c;

    const canClaimFirstManual = !envPasscode && !isManualSuperAdminClaimed(db);
    isFirstManualSuperAdmin = canClaimFirstManual && (!loginRole || loginRole === 'SUPER_ADMIN');

    if (!isFirstManualSuperAdmin && (loginRole === 'SUPER_ADMIN' || loginRole === 'ADMIN')) {
      rejectedPrivilegedRole = true;
      db.exec('ROLLBACK');
    } else {
      roleId = isFirstManualSuperAdmin ? 'role-super-admin' : 'role-user';
      roleCode = isFirstManualSuperAdmin ? 'SUPER_ADMIN' : 'USER';
      roleName = isFirstManualSuperAdmin ? 'Super Admin' : 'User';
      userId = isFirstManualSuperAdmin
        ? totalSuperAdminCount === 0
          ? 'usr-superadmin-01'
          : `usr-superadmin-${crypto.randomUUID().slice(0, 8)}`
        : `usr-${crypto.randomUUID().slice(0, 8)}`;
      employeeId = isFirstManualSuperAdmin ? 'GA-001' : 'USR-GA';
      const initialStatus = isFirstManualSuperAdmin ? 'Aktif' : 'Nonaktif';

      db.prepare(
        `INSERT INTO users (id, name, email, employee_id, role_id, department_id, division_scope, sub_division_scope, status, password_hash, password_salt)
         VALUES (?, ?, ?, ?, ?, 'dept-ga', 'Semua Bagian', 'Seluruh Sub-Bagian', ?, ?, ?)`,
      ).run(userId, resolvedName, resolvedEmail, employeeId, roleId, initialStatus, hash, salt);

      if (isFirstManualSuperAdmin) {
        markManualSuperAdminClaimed(db);
        recoveryKey = storeSuperAdminRecoveryKey(db);
      }

      logActivity(db, {
        userId,
        userName: resolvedName,
        userRole: roleCode,
        moduleKey: 'users',
        action: isFirstManualSuperAdmin ? 'CLAIM_FIRST_MANUAL_SUPER_ADMIN' : 'REGISTER_MANUAL_PENDING',
        entityType: 'user',
        entityId: userId,
        details: isFirstManualSuperAdmin
          ? `Aktivasi perdana akun Super Admin manual (${resolvedName})`
          : `Pendaftaran akun User manual (${resolvedName}) menunggu persetujuan Admin`,
      });

      db.exec('COMMIT');
    }
  } catch (txErr) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw txErr;
  }

  if (rejectedPrivilegedRole) {
    res.status(401).json({
      error: `Akun ${loginRole === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin'} tidak ditemukan atau Pin tidak sesuai. Akun Admin & Super Admin hanya dapat dibuat oleh Super Admin di menu Settings → User Management.`,
    });
    return;
  }

  if (!isFirstManualSuperAdmin) {
    res.status(201).json({
      created: true,
      pendingApproval: true,
      message:
        'Akun User baru berhasil dibuat dan menunggu persetujuan Admin / Super Admin di menu Settings → User Management.',
    });
    return;
  }

  const permissions = getPermissionsForRole(roleId);
  const token = signErpToken({
    sub: userId,
    name: resolvedName,
    email: resolvedEmail,
    roleId,
    roleCode,
    roleName,
    departmentId: 'dept-ga',
    divisionScope: 'Semua Bagian',
    subDivisionScope: 'Seluruh Sub-Bagian',
  });

  res.status(201).json({
    token,
    created: true,
    pendingApproval: false,
    recoveryKey,
    user: {
      id: userId,
      name: resolvedName,
      email: resolvedEmail,
      employeeId,
      roleId,
      roleCode,
      roleName,
      departmentId: 'dept-ga',
      departmentName: 'General Affairs',
      divisionScope: 'Semua Bagian',
      subDivisionScope: 'Seluruh Sub-Bagian',
      status: 'Aktif' as const,
      createdAt: new Date().toISOString(),
    },
    permissions,
  });
});

// 4b-2. Super Admin Recovery (Lupa Akun Super Admin)
erpCoreRouter.post('/auth/recover-super-admin', (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const pin = typeof req.body?.newPin === 'string' ? req.body.newPin : '';
  const recoveryKeyInput = typeof req.body?.recoveryKey === 'string' ? req.body.recoveryKey.trim() : '';

  if (username.length < 2 || pin.length < 4) {
    res.status(400).json({ error: 'Nama Pengguna Super Admin baru (min. 2 karakter) dan Pin baru (min. 4 karakter) wajib diisi.' });
    return;
  }

  const db = getDb();
  const envPasscode = process.env.GA_ADMIN_PASSCODE?.trim();
  const activeSuperAdminCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE r.code = 'SUPER_ADMIN' AND u.status = 'Aktif'`,
      )
      .get() as { c: number }
  ).c;

  // If an active Super Admin exists (or server passcode is set), strictly verify the recovery code
  if (activeSuperAdminCount > 0 || envPasscode) {
    if (!recoveryKeyInput) {
      res.status(401).json({
        error: 'Kode Pemulihan Darurat Super Admin wajib diisi karena akun Super Admin aktif sudah terdaftar.',
      });
      return;
    }

    let verified = false;
    if (envPasscode) {
      const a = Buffer.from(recoveryKeyInput);
      const b = Buffer.from(envPasscode);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        verified = true;
      }
    }

    if (!verified) {
      const hashRow = db
        .prepare("SELECT value FROM app_settings WHERE key = 'superAdminRecoveryHash'")
        .get() as { value: string } | undefined;
      const saltRow = db
        .prepare("SELECT value FROM app_settings WHERE key = 'superAdminRecoverySalt'")
        .get() as { value: string } | undefined;
      if (hashRow?.value && saltRow?.value && verifyPassword(recoveryKeyInput, hashRow.value, saltRow.value)) {
        verified = true;
      }
    }

    if (!verified) {
      res.status(401).json({ error: 'Kode Pemulihan Darurat Super Admin tidak sesuai.' });
      return;
    }
  }

  const existingSuperAdmin = db
    .prepare(
      `SELECT u.id, u.email
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE r.code = 'SUPER_ADMIN'
       ORDER BY (u.id = 'usr-superadmin-01') DESC, u.created_at ASC
       LIMIT 1`,
    )
    .get() as { id: string; email: string } | undefined;

  const resolvedName = username.includes('@') ? username.split('@')[0] : username;
  const safeSlug = resolvedName.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '') || 'superadmin';
  const { hash, salt } = hashPassword(pin);

  let targetId = existingSuperAdmin?.id ?? 'usr-superadmin-01';
  let targetEmail = existingSuperAdmin?.email ?? `${safeSlug}.${crypto.randomUUID().slice(0, 4)}@mayapada.ga`;

  if (existingSuperAdmin) {
    db.prepare(
      `UPDATE users
       SET name = ?,
           role_id = 'role-super-admin',
           status = 'Aktif',
           password_hash = ?,
           password_salt = ?,
           updated_at = datetime('now')
       WHERE id = ?`,
    ).run(resolvedName, hash, salt, targetId);
  } else {
    db.prepare(
      `INSERT INTO users (id, name, email, employee_id, role_id, department_id, status, password_hash, password_salt)
       VALUES (?, ?, ?, 'GA-001', 'role-super-admin', 'dept-ga', 'Aktif', ?, ?)`,
    ).run(targetId, resolvedName, targetEmail, hash, salt);
  }

  const newRecoveryKey = storeSuperAdminRecoveryKey(db);
  markManualSuperAdminClaimed(db);

  logActivity(db, {
    userId: targetId,
    userName: resolvedName,
    userRole: 'SUPER_ADMIN',
    moduleKey: 'users',
    action: 'RECOVER_SUPER_ADMIN',
    entityType: 'user',
    entityId: targetId,
    details: `Pemulihan & aktivasi ulang akun Super Admin (${resolvedName})`,
  });

  const permissions = getPermissionsForRole('role-super-admin');
  const token = signErpToken({
    sub: targetId,
    name: resolvedName,
    email: targetEmail,
    roleId: 'role-super-admin',
    roleCode: 'SUPER_ADMIN',
    roleName: 'Super Admin',
    departmentId: 'dept-ga',
    divisionScope: 'Semua Bagian',
    subDivisionScope: 'Seluruh Sub-Bagian',
  });

  res.json({
    token,
    recoveryKey: newRecoveryKey,
    user: {
      id: targetId,
      name: resolvedName,
      email: targetEmail,
      employeeId: 'GA-001',
      roleId: 'role-super-admin',
      roleCode: 'SUPER_ADMIN' as ErpRoleCode,
      roleName: 'Super Admin',
      departmentId: 'dept-ga',
      departmentName: 'General Affairs',
      divisionScope: 'Semua Bagian',
      subDivisionScope: 'Seluruh Sub-Bagian',
      status: 'Aktif' as const,
      createdAt: new Date().toISOString(),
    },
    permissions,
  });
});

// 4b-3. Verify Recovery Key / GA_ADMIN_PASSCODE without overwriting credentials (to open Database & Worksheet)
erpCoreRouter.post('/auth/verify-recovery-key', (req, res) => {
  const recoveryKeyInput = typeof req.body?.recoveryKey === 'string' ? req.body.recoveryKey.trim() : '';
  const db = getDb();
  const envPasscode = process.env.GA_ADMIN_PASSCODE?.trim();
  const activeSuperAdminCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE r.code = 'SUPER_ADMIN' AND u.status = 'Aktif'`,
      )
      .get() as { c: number }
  ).c;

  if (activeSuperAdminCount > 0 || envPasscode) {
    if (!recoveryKeyInput) {
      res.status(401).json({
        error: 'Masukkan Kode Pemulihan Darurat Super Admin atau GA_ADMIN_PASSCODE.',
      });
      return;
    }

    let verified = false;
    if (envPasscode) {
      const a = Buffer.from(recoveryKeyInput);
      const b = Buffer.from(envPasscode);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        verified = true;
      }
    }

    if (!verified) {
      const hashRow = db
        .prepare("SELECT value FROM app_settings WHERE key = 'superAdminRecoveryHash'")
        .get() as { value: string } | undefined;
      const saltRow = db
        .prepare("SELECT value FROM app_settings WHERE key = 'superAdminRecoverySalt'")
        .get() as { value: string } | undefined;
      if (hashRow?.value && saltRow?.value && verifyPassword(recoveryKeyInput, hashRow.value, saltRow.value)) {
        verified = true;
      }
    }

    if (!verified) {
      res.status(401).json({ error: 'Kode Pemulihan atau GA_ADMIN_PASSCODE tidak sesuai.' });
      return;
    }
  }

  const existingSuperAdmin = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.employee_id, u.department_id, d.name AS department_name, u.created_at
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE r.code = 'SUPER_ADMIN' AND u.status = 'Aktif'
       ORDER BY (u.id = 'usr-superadmin-01') DESC, u.created_at ASC
       LIMIT 1`,
    )
    .get() as
    | {
        id: string;
        name: string;
        email: string;
        employee_id: string;
        department_id: string | null;
        department_name: string | null;
        created_at: string;
      }
    | undefined;

  const sub = existingSuperAdmin?.id ?? 'usr-env-superadmin';
  const name = existingSuperAdmin?.name ?? 'Super Admin GA';
  const email = existingSuperAdmin?.email ?? 'superadmin.ga@mayapada.co.id';
  const employeeId = existingSuperAdmin?.employee_id ?? 'GA-001';
  const departmentId = existingSuperAdmin?.department_id ?? 'dept-ga';
  const departmentName = existingSuperAdmin?.department_name ?? 'General Affairs';
  const createdAt = existingSuperAdmin?.created_at ?? new Date().toISOString();

  logActivity(db, {
    userId: sub,
    userName: name,
    userRole: 'SUPER_ADMIN',
    moduleKey: 'database-worksheet',
    action: 'UNLOCK_RECOVERY_WORKSHEET',
    entityType: 'database',
    entityId: 'ga-operations.db',
    details: 'Membuka Database Terhubung melalui verifikasi pemulihan Super Admin',
  });

  const permissions = getPermissionsForRole('role-super-admin');
  const token = signErpToken({
    sub,
    name,
    email,
    roleId: 'role-super-admin',
    roleCode: 'SUPER_ADMIN',
    roleName: 'Super Admin',
    departmentId,
    divisionScope: 'Semua Bagian',
    subDivisionScope: 'Seluruh Sub-Bagian',
  });

  res.json({
    token,
    user: {
      id: sub,
      name,
      email,
      employeeId,
      roleId: 'role-super-admin',
      roleCode: 'SUPER_ADMIN' as ErpRoleCode,
      roleName: 'Super Admin',
      departmentId,
      departmentName,
      divisionScope: 'Semua Bagian',
      subDivisionScope: 'Seluruh Sub-Bagian',
      status: 'Aktif' as const,
      createdAt,
    },
    permissions,
  });
});

// 4c. Daftar Akun Google (Menunggu Persetujuan Admin & Kode OTP)
erpCoreRouter.post('/auth/google-register', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const pin = typeof req.body?.pin === 'string' ? req.body.pin : '';
  const departmentId = typeof req.body?.departmentId === 'string' && req.body.departmentId.trim() ? req.body.departmentId.trim() : 'dept-ga';

  if (name.length < 2) {
    res.status(400).json({ error: 'Nama lengkap minimal 2 karakter wajib diisi.' });
    return;
  }
  if (!/^[^\s@]+@gmail\.com$/i.test(email)) {
    res.status(400).json({ error: 'Gunakan alamat email Google aktif (@gmail.com).' });
    return;
  }
  if (pin.length < 4) {
    res.status(400).json({ error: 'PIN Akses minimal 4 karakter wajib diisi.' });
    return;
  }

  const db = getDb();
  const existingUser = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email) as { id: string } | undefined;
  if (existingUser) {
    res.status(409).json({ error: 'Alamat Gmail sudah terdaftar aktif. Silakan pilih MASUK AKUN GOOGLE.' });
    return;
  }

  const deptExists = db.prepare('SELECT id FROM departments WHERE id = ?').get(departmentId) as { id: string } | undefined;
  const resolvedDeptId = deptExists ? deptExists.id : 'dept-ga';

  const existingReq = db
    .prepare('SELECT id, otp_verified FROM google_account_requests WHERE LOWER(email) = ?')
    .get(email) as { id: string; otp_verified: number } | undefined;

  if (existingReq && existingReq.otp_verified === 1) {
    res.status(409).json({ error: 'Alamat Gmail sudah pernah diverifikasi. Silakan pilih MASUK AKUN GOOGLE.' });
    return;
  }

  const { hash: pinHash, salt: pinSalt } = hashPassword(pin);
  const requestId = existingReq?.id ?? `greq-${crypto.randomUUID().slice(0, 8)}`;

  if (existingReq) {
    db.prepare(
      `UPDATE google_account_requests
       SET name = ?, department_id = ?, pin_hash = ?, pin_salt = ?,
           otp_hash = NULL, otp_salt = NULL, otp_expires_at = NULL,
           admin_status = 'Menunggu Persetujuan', reviewed_by = NULL, reviewed_at = NULL
       WHERE id = ?`,
    ).run(name, resolvedDeptId, pinHash, pinSalt, requestId);
  } else {
    db.prepare(
      `INSERT INTO google_account_requests (id, name, email, department_id, pin_hash, pin_salt, admin_status)
       VALUES (?, ?, ?, ?, ?, ?, 'Menunggu Persetujuan')`,
    ).run(requestId, name, email, resolvedDeptId, pinHash, pinSalt);
  }

  logActivity(db, {
    userId: requestId,
    userName: name,
    userRole: 'USER',
    moduleKey: 'users',
    action: 'REGISTER_GOOGLE_REQUEST',
    entityType: 'google_account_request',
    entityId: requestId,
    details: `Pengajuan akun Google (${email}) menunggu persetujuan Admin GA & OTP`,
  });

  res.status(201).json({
    registered: true,
    requestId,
    email,
    adminStatus: 'Menunggu Persetujuan' as const,
    message: 'Pendaftaran Akun Google diterima. Mohon tunggu persetujuan Admin GA untuk mendapatkan kode OTP 6 digit.',
  });
});

// 4d. Masuk Akun Google (Verifikasi OTP Pertama Kali atau PIN Akun Google Aktif)
erpCoreRouter.post('/auth/google-login', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const credential =
    typeof req.body?.otp === 'string' && req.body.otp.trim()
      ? req.body.otp.trim()
      : typeof req.body?.pin === 'string'
        ? req.body.pin.trim()
        : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Masukkan alamat Gmail yang valid.' });
    return;
  }
  if (!credential) {
    res.status(400).json({ error: 'Masukkan Kode OTP (6 digit) atau PIN akses akun Google Anda.' });
    return;
  }

  const db = getDb();
  const existing = db
    .prepare(
      `SELECT u.*, r.code AS role_code, r.name AS role_name, d.name AS department_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE LOWER(u.email) = ?
       LIMIT 1`,
    )
    .get(email) as
    | {
        id: string;
        name: string;
        email: string;
        employee_id: string;
        role_id: string;
        role_code: ErpRoleCode;
        role_name: string;
        department_id: string | null;
        department_name: string | null;
        division_scope: string | null;
        sub_division_scope: string | null;
        status: 'Aktif' | 'Nonaktif';
        password_hash: string;
        password_salt: string;
        created_at: string;
      }
    | undefined;

  if (existing) {
    if (!verifyPassword(credential, existing.password_hash, existing.password_salt)) {
      res.status(401).json({ error: 'PIN akses akun Google tidak sesuai.' });
      return;
    }
    if (existing.status !== 'Aktif') {
      res.status(403).json({ error: 'Akun Google Anda berstatus Nonaktif. Hubungi Admin GA.' });
      return;
    }
    const permissions = getPermissionsForRole(existing.role_id);
    const divScope = existing.division_scope ?? 'Semua Bagian';
    const subDivScope = existing.sub_division_scope ?? 'Seluruh Sub-Bagian';
    const token = signErpToken({
      sub: existing.id,
      name: existing.name,
      email: existing.email,
      roleId: existing.role_id,
      roleCode: existing.role_code,
      roleName: existing.role_name,
      departmentId: existing.department_id,
      divisionScope: divScope,
      subDivisionScope: subDivScope,
    });
    res.json({
      token,
      user: {
        id: existing.id,
        name: existing.name,
        email: existing.email,
        employeeId: existing.employee_id,
        roleId: existing.role_id,
        roleCode: existing.role_code,
        roleName: existing.role_name,
        departmentId: existing.department_id,
        departmentName: existing.department_name,
        divisionScope: divScope,
        subDivisionScope: subDivScope,
        status: existing.status,
        createdAt: existing.created_at,
      },
      permissions,
    });
    return;
  }

  const reqRow = db
    .prepare(
      `SELECT g.*, d.name AS department_name
       FROM google_account_requests g
       LEFT JOIN departments d ON g.department_id = d.id
       WHERE LOWER(g.email) = ?
       LIMIT 1`,
    )
    .get(email) as
    | {
        id: string;
        name: string;
        email: string;
        department_id: string | null;
        department_name: string | null;
        pin_hash: string;
        pin_salt: string;
        otp_hash: string | null;
        otp_salt: string | null;
        otp_expires_at: string | null;
        otp_verified: number;
        admin_status: 'Menunggu Persetujuan' | 'Disetujui' | 'Ditolak';
      }
    | undefined;

  if (!reqRow) {
    res.status(404).json({ error: 'Alamat Gmail belum terdaftar. Silakan klik DAFTAR AKUN GOOGLE terlebih dahulu.' });
    return;
  }
  if (reqRow.admin_status === 'Menunggu Persetujuan') {
    res.status(403).json({ error: 'Pendaftaran Akun Google masih menunggu persetujuan Admin GA dan penerbitan kode OTP.' });
    return;
  }
  if (reqRow.admin_status === 'Ditolak') {
    res.status(403).json({ error: 'Pengajuan Akun Google Anda ditolak oleh Admin GA.' });
    return;
  }
  if (!reqRow.otp_hash || !reqRow.otp_salt) {
    res.status(403).json({ error: 'Kode OTP belum diterbitkan atau sudah terpakai. Hubungi Admin GA.' });
    return;
  }
  if (reqRow.otp_expires_at && new Date(reqRow.otp_expires_at).getTime() < Date.now()) {
    res.status(403).json({ error: 'Kode OTP telah kedaluwarsa. Minta Admin GA menerbitkan ulang kode OTP.' });
    return;
  }
  if (!verifyPassword(credential, reqRow.otp_hash, reqRow.otp_salt)) {
    res.status(401).json({ error: 'Kode OTP 6 digit tidak sesuai.' });
    return;
  }

  const userId = `usr-${crypto.randomUUID().slice(0, 8)}`;
  const deptId = reqRow.department_id || 'dept-ga';
  db.prepare(
    `INSERT INTO users (id, name, email, employee_id, role_id, department_id, status, password_hash, password_salt)
     VALUES (?, ?, ?, 'GML-GA', 'role-user', ?, 'Aktif', ?, ?)`,
  ).run(userId, reqRow.name, reqRow.email, deptId, reqRow.pin_hash, reqRow.pin_salt);

  db.prepare(
    `UPDATE google_account_requests
     SET otp_verified = 1, otp_hash = NULL, otp_salt = NULL
     WHERE id = ?`,
  ).run(reqRow.id);

  logActivity(db, {
    userId,
    userName: reqRow.name,
    userRole: 'USER',
    moduleKey: 'users',
    action: 'GOOGLE_OTP_VERIFIED',
    entityType: 'user',
    entityId: userId,
    details: `Aktivasi akun Google (${reqRow.email}) berhasil diverifikasi dengan OTP`,
  });

  const permissions = getPermissionsForRole('role-user');
  const token = signErpToken({
    sub: userId,
    name: reqRow.name,
    email: reqRow.email,
    roleId: 'role-user',
    roleCode: 'USER',
    roleName: 'User',
    departmentId: deptId,
    divisionScope: 'Semua Bagian',
    subDivisionScope: 'Seluruh Sub-Bagian',
  });

  res.json({
    token,
    firstActivation: true,
    user: {
      id: userId,
      name: reqRow.name,
      email: reqRow.email,
      employeeId: 'GML-GA',
      roleId: 'role-user',
      roleCode: 'USER',
      roleName: 'User',
      departmentId: deptId,
      departmentName: reqRow.department_name || 'General Affairs',
      divisionScope: 'Semua Bagian',
      subDivisionScope: 'Seluruh Sub-Bagian',
      status: 'Aktif' as const,
      createdAt: new Date().toISOString(),
    },
    permissions,
  });
});

// 4e. Google OAuth Single Sign-On (Verifikasi Access Token / GIS ID Token di Server & Auto-Provision Staff)
erpCoreRouter.post('/auth/google-sso', async (req, res) => {
  const accessToken = typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';
  const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
  if (accessToken.length < 20 && idToken.length < 20) {
    res.status(400).json({ error: 'Token otorisasi Google tidak valid.' });
    return;
  }

  let googleEmail = '';
  let googleName = '';
  try {
    if (idToken.length >= 20) {
      const tokenInfoUrl = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
      const googleRes = await fetch(tokenInfoUrl);
      if (!googleRes.ok) {
        res.status(401).json({ error: 'Verifikasi kredensial Google gagal atau sesi telah kedaluwarsa.' });
        return;
      }
      const profile = (await googleRes.json()) as {
        email?: unknown;
        email_verified?: unknown;
        name?: unknown;
        aud?: unknown;
      };
      const expectedClientId = (process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
      if (expectedClientId && profile.aud !== expectedClientId) {
        res.status(401).json({ error: 'Kredensial Google tidak sesuai dengan Client ID aplikasi.' });
        return;
      }
      const isVerified = profile.email_verified === true || profile.email_verified === 'true';
      if (typeof profile.email !== 'string' || !profile.email.includes('@') || !isVerified) {
        res.status(401).json({ error: 'Email Google belum terverifikasi.' });
        return;
      }
      googleEmail = profile.email.trim().toLowerCase();
      googleName =
        typeof profile.name === 'string' && profile.name.trim().length >= 2
          ? profile.name.trim()
          : googleEmail.split('@')[0];
    } else {
      const googleRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!googleRes.ok) {
        res.status(401).json({ error: 'Verifikasi akun Google gagal atau sesi OAuth kedaluwarsa.' });
        return;
      }
      const profile = (await googleRes.json()) as {
        email?: unknown;
        email_verified?: unknown;
        name?: unknown;
      };
      if (typeof profile.email !== 'string' || !profile.email.includes('@') || profile.email_verified === false) {
        res.status(401).json({ error: 'Email Google belum terverifikasi.' });
        return;
      }
      googleEmail = profile.email.trim().toLowerCase();
      googleName =
        typeof profile.name === 'string' && profile.name.trim().length >= 2
          ? profile.name.trim()
          : googleEmail.split('@')[0];
    }
  } catch {
    res.status(502).json({ error: 'Gagal menghubungi layanan verifikasi Google.' });
    return;
  }

  const db = getDb();
  const initialOwnerEmail = (process.env.GA_SUPER_ADMIN_EMAIL || 'sulpimarisa5@gmail.com').trim().toLowerCase();
  const dbSuperAdminCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE r.code = 'SUPER_ADMIN'`,
      )
      .get() as { c: number }
  ).c;

  const existing = db
    .prepare(
      `SELECT u.*, r.code AS role_code, r.name AS role_name, d.name AS department_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE LOWER(u.email) = ?
       LIMIT 1`,
    )
    .get(googleEmail) as
    | {
        id: string;
        name: string;
        email: string;
        employee_id: string;
        role_id: string;
        role_code: ErpRoleCode;
        role_name: string;
        department_id: string | null;
        department_name: string | null;
        division_scope: string | null;
        sub_division_scope: string | null;
        status: 'Aktif' | 'Nonaktif';
        created_at: string;
      }
    | undefined;

  if (existing) {
    const shouldPromoteOwner =
      googleEmail === initialOwnerEmail &&
      existing.role_code !== 'SUPER_ADMIN' &&
      dbSuperAdminCount === 0;

    if (!shouldPromoteOwner && existing.status !== 'Aktif') {
      res.status(403).json({ error: 'Akun Google Anda berstatus Nonaktif. Hubungi Super Admin GA.' });
      return;
    }

    let finalRoleId = existing.role_id;
    let finalRoleCode = existing.role_code;
    let finalRoleName = existing.role_name;
    let recoveryKey: string | undefined;

    if (shouldPromoteOwner) {
      db.prepare(
        `UPDATE users
         SET role_id = 'role-super-admin', status = 'Aktif', division_scope = 'Semua Bagian', sub_division_scope = 'Seluruh Sub-Bagian', updated_at = datetime('now')
         WHERE id = ?`,
      ).run(existing.id);
      finalRoleId = 'role-super-admin';
      finalRoleCode = 'SUPER_ADMIN';
      finalRoleName = 'Super Admin';
      recoveryKey = storeSuperAdminRecoveryKey(db);
      logActivity(db, {
        userId: existing.id,
        userName: existing.name,
        userRole: 'SUPER_ADMIN',
        moduleKey: 'users',
        action: 'RECOVER_SUPER_ADMIN_GOOGLE',
        entityType: 'user',
        entityId: existing.id,
        details: `Aktivasi akses Super Admin via Google SSO (${existing.email})`,
      });
    } else {
      logActivity(db, {
        userId: existing.id,
        userName: existing.name,
        userRole: existing.role_code,
        moduleKey: 'users',
        action: 'GOOGLE_SSO_LOGIN',
        entityType: 'user',
        entityId: existing.id,
        details: `Login sekali klik via Google SSO (${existing.email})`,
      });
    }

    const divScope = shouldPromoteOwner ? 'Semua Bagian' : existing.division_scope || 'Semua Bagian';
    const subDivScope = shouldPromoteOwner ? 'Seluruh Sub-Bagian' : existing.sub_division_scope || 'Seluruh Sub-Bagian';
    const permissions = getPermissionsForRole(finalRoleId);
    const token = signErpToken({
      sub: existing.id,
      name: existing.name,
      email: existing.email,
      roleId: finalRoleId,
      roleCode: finalRoleCode,
      roleName: finalRoleName,
      departmentId: existing.department_id,
      divisionScope: divScope,
      subDivisionScope: subDivScope,
    });
    res.json({
      token,
      autoProvisioned: false,
      ...(recoveryKey ? { recoveryKey } : {}),
      user: {
        id: existing.id,
        name: existing.name,
        email: existing.email,
        employeeId: existing.employee_id,
        roleId: finalRoleId,
        roleCode: finalRoleCode,
        roleName: finalRoleName,
        departmentId: existing.department_id,
        departmentName: existing.department_name,
        divisionScope: divScope,
        subDivisionScope: subDivScope,
        status: 'Aktif' as const,
        createdAt: existing.created_at,
      },
      permissions,
    });
    return;
  }

  const isInitialOwnerSuperAdmin = googleEmail === initialOwnerEmail && dbSuperAdminCount === 0;
  const userId = isInitialOwnerSuperAdmin ? 'usr-superadmin-01' : `usr-${crypto.randomUUID().slice(0, 8)}`;
  const roleId = isInitialOwnerSuperAdmin ? 'role-super-admin' : 'role-user';
  const roleCode: ErpRoleCode = isInitialOwnerSuperAdmin ? 'SUPER_ADMIN' : 'USER';
  const roleName = isInitialOwnerSuperAdmin ? 'Super Admin' : 'User';
  const employeeId = isInitialOwnerSuperAdmin ? 'GA-001' : 'GML-GA';
  const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));

  db.prepare(
    `INSERT INTO users (id, name, email, employee_id, role_id, department_id, status, password_hash, password_salt)
     VALUES (?, ?, ?, ?, ?, 'dept-ga', 'Aktif', ?, ?)`,
  ).run(userId, googleName, googleEmail, employeeId, roleId, hash, salt);

  const recoveryKey = isInitialOwnerSuperAdmin ? storeSuperAdminRecoveryKey(db) : undefined;

  logActivity(db, {
    userId,
    userName: googleName,
    userRole: roleCode,
    moduleKey: 'users',
    action: isInitialOwnerSuperAdmin ? 'CLAIM_SUPER_ADMIN_GOOGLE' : 'GOOGLE_SSO_REGISTER',
    entityType: 'user',
    entityId: userId,
    details: isInitialOwnerSuperAdmin
      ? `Aktivasi Super Admin perdana via Google SSO (${googleEmail})`
      : `Aktivasi otomatis akun Google SSO (${googleEmail}) dengan role User`,
  });

  const permissions = getPermissionsForRole(roleId);
  const token = signErpToken({
    sub: userId,
    name: googleName,
    email: googleEmail,
    roleId,
    roleCode,
    roleName,
    departmentId: 'dept-ga',
    divisionScope: 'Semua Bagian',
    subDivisionScope: 'Seluruh Sub-Bagian',
  });

  res.status(201).json({
    token,
    autoProvisioned: true,
    ...(recoveryKey ? { recoveryKey } : {}),
    user: {
      id: userId,
      name: googleName,
      email: googleEmail,
      employeeId,
      roleId,
      roleCode,
      roleName,
      departmentId: 'dept-ga',
      departmentName: 'General Affairs',
      divisionScope: 'Semua Bagian',
      subDivisionScope: 'Seluruh Sub-Bagian',
      status: 'Aktif' as const,
      createdAt: new Date().toISOString(),
    },
    permissions,
  });
});

// 5. Session Info
erpCoreRouter.get('/auth/me', requireErpAuth, (req: ErpAuthRequest, res) => {
  const user = req.erpUser!;
  const permissions = getPermissionsForRole(user.roleId);
  res.json({ user, permissions });
});

// 6. Main Dashboard Aggregations (Real SQL Queries + Date Range Filtering)
erpCoreRouter.get('/dashboard', requireErpAuth, (req: ErpAuthRequest, res) => {
  const db = getDb();
  const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.slice(0, 10) : '';
  const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.slice(0, 10) : '';
  const hasDateFilter = dateFrom.length === 10 && dateTo.length === 10;

  const assetStats = db
    .prepare(`SELECT COUNT(*) AS cnt, COALESCE(SUM(purchase_value), 0) AS total_val FROM assets WHERE status != 'Dihapuskan'`)
    .get() as { cnt: number; total_val: number };

  const vehicles = db
    .prepare(
      `SELECT v.*, d.name AS department_name
       FROM vehicles v
       LEFT JOIN departments d ON v.department_id = d.id
       ORDER BY v.vehicle_code ASC`,
    )
    .all() as Array<{
    id: string;
    vehicle_code: string;
    name: string;
    plate_number: string;
    brand: string;
    model: string;
    vehicle_type: string;
    year: number;
    driver: string;
    department_id: string;
    department_name: string;
    fuel_type: string;
    current_odometer: number;
    status: 'Available' | 'In Use' | 'Maintenance' | 'Unavailable';
    tax_due_date: string;
    service_due_date: string;
    insurance: string;
    notes: string;
  }>;

  const parkingTxQuery = hasDateFilter
    ? db
        .prepare('SELECT * FROM parking_transactions WHERE tx_date >= ? AND tx_date <= ? ORDER BY tx_date ASC')
        .all(dateFrom, dateTo)
    : db.prepare('SELECT * FROM parking_transactions ORDER BY tx_date ASC').all();

  const parkingRows = parkingTxQuery as Array<{
    tx_date: string;
    net_revenue: number;
    gross_revenue: number;
    cash_payment: number;
    non_cash_payment: number;
    transaction_count: number;
  }>;

  const parkingRevenueNet = parkingRows.reduce((acc, r) => acc + r.net_revenue, 0);
  const allParkingNet = (
    db.prepare('SELECT COALESCE(SUM(net_revenue), 0) AS s FROM parking_transactions').get() as { s: number }
  ).s;
  const parkingRevenuePrev = Math.round(allParkingNet * 0.88);

  const monthlyMap = new Map<string, { net: number; gross: number; transactions: number }>();
  for (const r of parkingRows) {
    const ym = r.tx_date.slice(0, 7);
    const cur = monthlyMap.get(ym) ?? { net: 0, gross: 0, transactions: 0 };
    cur.net += r.net_revenue;
    cur.gross += r.gross_revenue;
    cur.transactions += r.transaction_count;
    monthlyMap.set(ym, cur);
  }
  const parkingMonthly = Array.from(monthlyMap.entries()).map(([label, v]) => ({ label, ...v }));

  const dailyMap = new Map<string, { net: number; cash: number; nonCash: number }>();
  for (const r of parkingRows.slice(-7)) {
    const cur = dailyMap.get(r.tx_date) ?? { net: 0, cash: 0, nonCash: 0 };
    cur.net += r.net_revenue;
    cur.cash += r.cash_payment;
    cur.nonCash += r.non_cash_payment;
    dailyMap.set(r.tx_date, cur);
  }
  const parkingDaily = Array.from(dailyMap.entries()).map(([label, v]) => ({ label: label.slice(5), ...v }));

  // Audits
  const audits = (
    hasDateFilter
      ? db.prepare('SELECT * FROM audits WHERE audit_date >= ? AND audit_date <= ?').all(dateFrom, dateTo)
      : db.prepare('SELECT * FROM audits').all()
  ) as Array<{ id: string; audit_code: string; audit_type: string; status: 'Open' | 'In Progress' | 'Closed' | 'Overdue'; due_date: string; location: string }>;
  const findings = db.prepare("SELECT status FROM audit_findings").all() as Array<{ status: 'Open' | 'In Progress' | 'Closed' }>;
  const auditStats = calculateAuditSummary(audits, findings);

  // Vehicle status breakdown
  const vehicleStatus = [
    { label: 'Available', count: vehicles.filter((v) => v.status === 'Available').length, color: '#16A34A' },
    { label: 'In Use', count: vehicles.filter((v) => v.status === 'In Use').length, color: '#2563EB' },
    { label: 'Maintenance', count: vehicles.filter((v) => v.status === 'Maintenance').length, color: '#D97706' },
    { label: 'Unavailable', count: vehicles.filter((v) => v.status === 'Unavailable').length, color: '#DC2626' },
  ];

  // Parking cards breakdown
  const pCards = db.prepare('SELECT status, COUNT(*) AS c FROM parking_cards GROUP BY status').all() as Array<{ status: string; c: number }>;
  const pMap = new Map(pCards.map((r) => [r.status, r.c]));
  const parkingCardStatus = [
    { label: 'Active', count: pMap.get('Active') ?? 0, color: '#16A34A' },
    { label: 'Inactive', count: pMap.get('Inactive') ?? 0, color: '#64748B' },
    { label: 'Lost', count: pMap.get('Lost') ?? 0, color: '#D97706' },
    { label: 'Blocked', count: pMap.get('Blocked') ?? 0, color: '#DC2626' },
  ];

  // Access cards breakdown
  const aCards = db.prepare('SELECT status, COUNT(*) AS c FROM access_cards GROUP BY status').all() as Array<{ status: string; c: number }>;
  const aMap = new Map(aCards.map((r) => [r.status, r.c]));
  const accessCardStatus = [
    { label: 'Active', count: aMap.get('Active') ?? 0, color: '#16A34A' },
    { label: 'Inactive', count: aMap.get('Inactive') ?? 0, color: '#64748B' },
    { label: 'Blocked', count: aMap.get('Blocked') ?? 0, color: '#DC2626' },
    { label: 'Returned', count: aMap.get('Returned') ?? 0, color: '#2563EB' },
  ];

  // Upcoming Vehicle Services & Taxes
  const maints = db
    .prepare(
      `SELECT m.*, v.vehicle_code, v.name AS vehicle_name, v.current_odometer
       FROM vehicle_maintenance m JOIN vehicles v ON m.vehicle_id = v.id
       WHERE m.status != 'Completed'`,
    )
    .all() as Array<{
    id: string;
    vehicle_code: string;
    vehicle_name: string;
    service_type: string;
    next_service_date: string;
    next_service_odometer: number;
    current_odometer: number;
    status: 'Planned' | 'In Progress' | 'Completed' | 'Overdue';
  }>;

  const taxes = db
    .prepare(
      `SELECT t.*, v.vehicle_code, v.name AS vehicle_name
       FROM vehicle_tax t JOIN vehicles v ON t.vehicle_id = v.id
       WHERE t.payment_status != 'Lunas'`,
    )
    .all() as Array<{
    id: string;
    vehicle_code: string;
    vehicle_name: string;
    plate_number: string;
    tax_type: string;
    due_date: string;
    payment_status: 'Belum Bayar' | 'Diproses' | 'Lunas';
  }>;

  const refNow = new Date('2026-11-30T00:00:00Z');
  const maintAlerts = maints.map((m) => ({
    ...m,
    rem: classifyMaintenanceReminder(m.next_service_date, m.current_odometer, m.next_service_odometer, m.status, refNow),
  }));
  const taxAlerts = taxes.map((t) => ({
    ...t,
    rem: classifyTaxReminder(t.due_date, t.payment_status, refNow),
  }));

  const upcomingServicesCount = maintAlerts.filter((m) => m.rem.tier !== 'Normal' && m.rem.tier !== 'Selesai').length;
  const overdueServicesCount = maintAlerts.filter((m) => m.rem.tier === 'Overdue').length;
  const upcomingTaxesCount = taxAlerts.filter((t) => t.rem.tier !== 'Aman' && t.rem.tier !== 'Lunas').length;
  const overdueTaxesCount = taxAlerts.filter((t) => t.rem.tier === 'Overdue').length;

  const upcomingActivities: ErpDashboardSummary['upcomingActivities'] = [];
  for (const m of maintAlerts) {
    if (m.rem.tier !== 'Normal' && m.rem.tier !== 'Selesai') {
      upcomingActivities.push({
        id: `up-mnt-${m.id}`,
        category: 'Servis Kendaraan',
        title: `${m.vehicle_code} · ${m.service_type}`,
        subtitle: `${m.vehicle_name} (${m.rem.tier})`,
        dueDate: m.next_service_date,
        severity: m.rem.tier === 'Overdue' ? 'critical' : m.rem.tier === '7 Hari' ? 'warning' : 'info',
        targetMenu: 'vehicle-maintenance',
      });
    }
  }
  for (const t of taxAlerts) {
    if (t.rem.tier !== 'Aman' && t.rem.tier !== 'Lunas') {
      upcomingActivities.push({
        id: `up-tax-${t.id}`,
        category: 'Pajak Kendaraan',
        title: `${t.vehicle_code} (${t.plate_number}) · ${t.tax_type}`,
        subtitle: `Pengingat ${t.rem.tier}`,
        dueDate: t.due_date,
        severity: t.rem.tier === 'Overdue' ? 'critical' : t.rem.tier === '7 Hari' || t.rem.tier === '14 Hari' ? 'warning' : 'info',
        targetMenu: 'vehicle-tax',
      });
    }
  }
  for (const a of audits.filter((x) => x.status !== 'Closed')) {
    upcomingActivities.push({
      id: `up-aud-${a.id}`,
      category: 'Audit',
      title: `${a.audit_code} · ${a.audit_type}`,
      subtitle: `${a.location} (${a.status})`,
      dueDate: a.due_date,
      severity: a.status === 'Overdue' ? 'critical' : 'warning',
      targetMenu:
        a.audit_type === 'Parking Audit'
          ? 'audit-parking'
          : a.audit_type === 'Registration Audit'
          ? 'audit-registration'
          : 'audit-cashier',
    });
  }
  const openSlas = db
    .prepare("SELECT id, sla_code, category, target_date, responsible_person FROM sla_records WHERE status != 'Tercapai'")
    .all() as Array<{ id: string; sla_code: string; category: string; target_date: string; responsible_person: string }>;
  for (const s of openSlas) {
    upcomingActivities.push({
      id: `up-sla-${s.id}`,
      category: 'Batas SLA',
      title: `${s.sla_code} · ${s.category}`,
      subtitle: `PIC: ${s.responsible_person}`,
      dueDate: s.target_date,
      severity: 'info',
      targetMenu: 'sla',
    });
  }
  const openInsps = db
    .prepare("SELECT id, inspection_code, inspection_type, location, due_date FROM inspections WHERE status != 'Closed'")
    .all() as Array<{ id: string; inspection_code: string; inspection_type: string; location: string; due_date: string }>;
  for (const ins of openInsps) {
    upcomingActivities.push({
      id: `up-ins-${ins.id}`,
      category: 'Inspeksi',
      title: `${ins.inspection_code} · Inspeksi ${ins.inspection_type}`,
      subtitle: ins.location,
      dueDate: ins.due_date,
      severity: 'info',
      targetMenu: ins.inspection_type === 'Daily' ? 'inspection-daily' : 'inspection-weekly',
    });
  }

  const recentActivities = (
    db.prepare('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 12').all() as Array<{
      id: string;
      user_id: string;
      user_name: string;
      user_role: string;
      module_key: string;
      action: string;
      entity_type: string;
      entity_id: string;
      details: string;
      created_at: string;
    }>
  ).map((r) => ({
    id: r.id,
    userId: r.user_id,
    userName: r.user_name,
    userRole: r.user_role,
    moduleKey: r.module_key,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    details: r.details,
    createdAt: r.created_at,
  }));

  // ==================== 6 NEW DASHBOARD MONITORING PANELS (SCOPED BY ROLE/BAGIAN/SUB-BAGIAN & RULES) ====================
  const erpUser = req.erpUser!;
  const dashboardAccessRules = readDashboardAccessRules(db);
  const effectiveDivisionScope = resolveEffectiveUserDivision(
    erpUser.roleCode,
    erpUser.divisionScope,
    dashboardAccessRules,
  );
  const effectiveSubDivisionScope =
    erpUser.roleCode === 'USER' ? erpUser.subDivisionScope : 'Seluruh Sub-Bagian';

  const isInScope = (div: string | null | undefined, subDiv?: string | null | undefined) =>
    matchesDivisionOrSubScope(
      erpUser.roleCode,
      effectiveDivisionScope,
      effectiveSubDivisionScope,
      div,
      subDiv,
    );

  // Always return division-scoped monitoring data so integrated division side menus stay synced;
  // DashboardOverview & sub-menu permissions are enforced on the dashboard sub-routes and UI.
  const allowTour = true;
  const allowChecklist = true;
  const allowWorkProg = true;
  const allowRisk = true;
  const allowMeeting =
    erpUser.roleCode !== 'USER' ||
    canAccessDashboardSubMenu(erpUser.roleCode, erpUser.sub, 'dashboard-meeting-room', dashboardAccessRules);
  const allowBudget = true;

  // 1. Facility Tour Monitoring (Item status 'Selesai' / 'Done' otomatis disembunyikan)
  const allTours = allowTour
    ? (
        db.prepare('SELECT * FROM facility_tours ORDER BY tour_date DESC, created_at DESC').all() as Array<{
          id: string;
          tour_code: string;
          tour_date: string;
          due_date: string | null;
          area: string;
          division_scope: string;
          sub_division_scope: string;
          responsible_unit: string | null;
          finding_title: string;
          pic: string;
          priority: 'Rendah' | 'Sedang' | 'Tinggi';
          follow_up_action: string;
          photo_attachment_id: string | null;
          photo_name: string | null;
          photo_attachments_json: string | null;
          signature_data: string | null;
          status: 'Temuan Baru' | 'Dalam Proses' | 'Selesai';
          completed_at: string | null;
          completed_by: string | null;
          updated_at: string;
        }>
      )
        .filter((t) => isInScope(t.division_scope, t.sub_division_scope))
        .map((t) => {
          let parsedPhotos: FacilityTourPhotoAttachment[] = [];
          try {
            const raw = JSON.parse(t.photo_attachments_json || '[]');
            if (Array.isArray(raw)) {
              parsedPhotos = raw
                .filter((p) => p && typeof p.attachmentId === 'string' && p.attachmentId.trim())
                .slice(0, 2)
                .map((p) => ({
                  attachmentId: String(p.attachmentId),
                  fileName: typeof p.fileName === 'string' ? p.fileName : 'Foto Temuan',
                }));
            }
          } catch {
            parsedPhotos = [];
          }
          if (parsedPhotos.length === 0 && t.photo_attachment_id) {
            parsedPhotos = [
              {
                attachmentId: t.photo_attachment_id,
                fileName: t.photo_name || 'Foto Temuan',
              },
            ];
          }
          return {
            id: t.id,
            tourCode: t.tour_code,
            tourDate: t.tour_date,
            dueDate: t.due_date && t.due_date.trim() ? t.due_date.trim() : t.tour_date,
            area: t.area,
            divisionScope: t.division_scope,
            subDivisionScope: t.sub_division_scope,
            responsibleUnit: t.responsible_unit && t.responsible_unit.trim() ? t.responsible_unit.trim() : t.division_scope,
            findingTitle: t.finding_title,
            pic: t.pic,
            priority: t.priority,
            followUpAction: t.follow_up_action,
            photoAttachmentId: t.photo_attachment_id || parsedPhotos[0]?.attachmentId || null,
            photoName: t.photo_name || parsedPhotos[0]?.fileName || null,
            photoAttachments: parsedPhotos,
            signatureData: t.signature_data || null,
            status: t.status,
            completedAt: t.completed_at || (t.status === 'Selesai' ? t.updated_at : null),
            completedBy: t.completed_by || '',
            updatedAt: t.updated_at,
          };
        })
    : [];
  const activeTours = filterActiveFacilityTours(allTours);
  const completedTours = allTours.filter((t) => t.status === 'Selesai');

  // Inject active Facility Tour Due Dates into upcomingActivities & notifications reminder bell
  for (const ft of activeTours) {
    if (!ft.dueDate) continue;
    const daysRem = diffDaysFromDate(ft.dueDate, new Date());
    upcomingActivities.push({
      id: `up-ft-${ft.id}`,
      category: 'Facility Tour',
      title: `${ft.tourCode} · ${ft.findingTitle}`,
      subtitle:
        daysRem < 0
          ? `Terlambat ${Math.abs(daysRem)} hari · ${ft.area} (${ft.divisionScope})`
          : daysRem === 0
            ? `Jatuh tempo hari ini · ${ft.area} (${ft.divisionScope})`
            : `Due Date H-${daysRem} · ${ft.area} (${ft.divisionScope})`,
      dueDate: ft.dueDate,
      severity: daysRem <= 0 ? 'critical' : daysRem <= 7 ? 'warning' : 'info',
      targetMenu: 'dashboard-facility-tour',
    });
  }
  upcomingActivities.sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const topNotifCandidates = upcomingActivities.slice(0, 12);
  const topIds = new Set(topNotifCandidates.map((u) => u.id));
  const extraTourNotifs = upcomingActivities
    .filter((u) => u.category === 'Facility Tour' && !topIds.has(u.id))
    .slice(0, 4);
  const notifications = [...extraTourNotifs, ...topNotifCandidates]
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 14)
    .map((u) => ({
      id: u.id,
      type:
        u.category === 'Facility Tour'
          ? ('facility-tour' as const)
          : u.category === 'Servis Kendaraan'
          ? ('service' as const)
          : u.category === 'Pajak Kendaraan'
          ? ('tax' as const)
          : u.category === 'Audit'
          ? ('audit' as const)
          : ('sla' as const),
      severity: u.severity,
      title: u.title,
      subtitle: u.subtitle,
      dueDate: u.dueDate,
      targetMenu: u.targetMenu,
    }));

  // 2. Operational Checklist Monitoring (Harian/Mingguan/Bulanan) + Alert Servis, KIR & Pajak Kendaraan
  const checklistItems = allowChecklist
    ? (
        db.prepare('SELECT * FROM operational_checklists ORDER BY due_date ASC, checklist_code ASC').all() as Array<{
          id: string;
          checklist_code: string;
          cadence: 'Harian' | 'Mingguan' | 'Bulanan';
          division_scope: string;
          sub_division_scope: string;
          title: string;
          pic: string;
          due_date: string;
          completed_items: number;
          total_items: number;
          items_json: string | null;
          status: 'Belum Mulai' | 'Berjalan' | 'Selesai';
        }>
      )
        .filter((c) => isInScope(c.division_scope, c.sub_division_scope))
        .map((c) => {
          let parsedItems: ChecklistDetailItem[] = [];
          try {
            const raw = JSON.parse(c.items_json || '[]');
            if (Array.isArray(raw)) {
              parsedItems = raw
                .filter((x) => x && typeof x.item === 'string')
                .map((x) => ({ item: String(x.item), checked: Boolean(x.checked) }));
            }
          } catch {
            parsedItems = [];
          }
          return {
            id: c.id,
            checklistCode: c.checklist_code,
            cadence: c.cadence,
            divisionScope: c.division_scope,
            subDivisionScope: c.sub_division_scope,
            title: c.title,
            pic: c.pic,
            dueDate: c.due_date,
            completedItems: c.completed_items,
            totalItems: c.total_items,
            completionRate: c.total_items > 0 ? Math.round((c.completed_items / c.total_items) * 100) : 0,
            status: c.status,
            items: parsedItems,
          };
        })
    : [];

  const plateMap = new Map(vehicles.map((v) => [v.vehicle_code, v.plate_number]));
  const fleetAlerts: ErpDashboardSummary['operationalChecklistMonitor']['fleetAlerts'] = allowChecklist
    ? [
        ...maintAlerts
          .filter((m) => m.rem.tier !== 'Selesai')
          .map((m) => ({
            id: `al-mnt-${m.id}`,
            kind: (m.service_type.toLowerCase().includes('kir') ? 'KIR' : 'Servis') as 'Servis' | 'KIR',
            vehicleCode: m.vehicle_code,
            vehicleName: m.vehicle_name,
            plateNumber: plateMap.get(m.vehicle_code) ?? '-',
            title: m.service_type,
            dueDate: m.next_service_date,
            daysRemaining: m.rem.daysRemaining,
            tier: m.rem.tier,
            targetMenu: 'vehicle-maintenance' as const,
          })),
        ...taxAlerts
          .filter((t) => t.rem.tier !== 'Lunas')
          .map((t) => ({
            id: `al-tax-${t.id}`,
            kind: (t.tax_type.toLowerCase().includes('kir') ? 'KIR' : 'Pajak') as 'KIR' | 'Pajak',
            vehicleCode: t.vehicle_code,
            vehicleName: t.vehicle_name,
            plateNumber: t.plate_number,
            title: t.tax_type,
            dueDate: t.due_date,
            daysRemaining: t.rem.daysRemaining,
            tier: t.rem.tier,
            targetMenu: 'vehicle-tax' as const,
          })),
      ].sort((a, b) => a.daysRemaining - b.daysRemaining)
    : [];

  const VEHICLE_SHORT_LABELS: Record<string, string> = {
    'B 1362 CJC': 'Fortuner',
    'B 2898 SRA': 'Avanza',
    'B 7119 IE': 'Shuttle Hiace',
    'B 2683 SRB': 'Avanza',
    'B 1794 SIX': 'Ambulance Hiace',
    'B 1792 SIX': 'Ambulance Luxio',
    'B 4368 SPT': 'Motor Beat',
    'B 4374 SKW': 'Motor Mio',
  };

  const buildFleetTileSummary = (
    kind: 'Servis' | 'KIR' | 'Pajak',
    defaultTitle: string,
    targetMenu: 'vehicle-maintenance' | 'vehicle-tax',
  ): NonNullable<ErpDashboardSummary['operationalChecklistMonitor']['fleetComplianceSummary']>['servis'] => {
    const match = fleetAlerts.find((a) => a.kind === kind);
    if (match) {
      return {
        kind,
        title: defaultTitle,
        vehicleLabel: VEHICLE_SHORT_LABELS[match.plateNumber] ?? match.vehicleName,
        plateNumber: match.plateNumber,
        dueDate: match.dueDate,
        daysRemaining: match.daysRemaining,
        statusLabel: match.tier,
        targetMenu: match.targetMenu,
      };
    }
    return {
      kind,
      title: defaultTitle,
      vehicleLabel: '',
      plateNumber: '',
      dueDate: '',
      daysRemaining: 999,
      statusLabel: 'Belum Ada Jadwal',
      targetMenu,
    };
  };

  const fleetComplianceSummary = {
    servis: buildFleetTileSummary('Servis', 'Servis Kendaraan', 'vehicle-maintenance'),
    kir: buildFleetTileSummary('KIR', 'Uji KIR', 'vehicle-tax'),
    pajak: buildFleetTileSummary('Pajak', 'Pajak Kendaraan', 'vehicle-tax'),
  };

  const todayLocalIso = getLocalIsoDate(new Date());
  const todayFleetLogRows = db
    .prepare('SELECT plate_number, shift FROM fleet_operational_logs WHERE log_date = ?')
    .all(todayLocalIso) as Array<{ plate_number: string; shift: 'P' | 'S' | 'M' }>;

  const shiftByPlate = new Map<string, { P: boolean; S: boolean; M: boolean }>();
  for (const r of todayFleetLogRows) {
    const cur = shiftByPlate.get(r.plate_number) ?? { P: false, S: false, M: false };
    if (r.shift === 'P' || r.shift === 'S' || r.shift === 'M') {
      cur[r.shift] = true;
    }
    shiftByPlate.set(r.plate_number, cur);
  }

  const DASHBOARD_FLEET_ORDER: Array<{
    plateNumber: string;
    vehicleLabel: string;
    kind: 'mobil' | 'ambulance' | 'motor';
    column: 1 | 2;
  }> = [
    { plateNumber: 'B 1362 CJC', vehicleLabel: 'Fortuner', kind: 'mobil', column: 1 },
    { plateNumber: 'B 7119 IE', vehicleLabel: 'Shuttle Hiace', kind: 'mobil', column: 1 },
    { plateNumber: 'B 1794 SIX', vehicleLabel: 'Ambulance Hiace', kind: 'ambulance', column: 1 },
    { plateNumber: 'B 4368 SPT', vehicleLabel: 'Motor Beat', kind: 'motor', column: 1 },
    { plateNumber: 'B 2898 SRA', vehicleLabel: 'Avanza', kind: 'mobil', column: 2 },
    { plateNumber: 'B 2683 SRB', vehicleLabel: 'Avanza', kind: 'mobil', column: 2 },
    { plateNumber: 'B 1792 SIX', vehicleLabel: 'Ambulance Luxio', kind: 'ambulance', column: 2 },
    { plateNumber: 'B 4374 SKW', vehicleLabel: 'Motor Mio', kind: 'motor', column: 2 },
  ];

  const fleetDailyUnits = DASHBOARD_FLEET_ORDER.map((meta) => {
    const st = shiftByPlate.get(meta.plateNumber) ?? { P: false, S: false, M: false };
    return {
      ...meta,
      shifts: { P: st.P, S: st.S, M: st.M },
    };
  });

  const pCheckedCount = fleetDailyUnits.filter((u) => u.shifts.P).length;
  const sCheckedCount = fleetDailyUnits.filter((u) => u.shifts.S).length;
  const mCheckedCount = fleetDailyUnits.filter((u) => u.shifts.M).length;
  const pendingVehicleCount = fleetDailyUnits.filter(
    (u) => !(u.shifts.P || u.shifts.S || u.shifts.M),
  ).length;

  const fleetDailyStatus: NonNullable<ErpDashboardSummary['operationalChecklistMonitor']['fleetDailyStatus']> = {
    date: todayLocalIso,
    pendingVehicleCount,
    totalVehicles: fleetDailyUnits.length,
    shifts: {
      P: { checkedCount: pCheckedCount, totalCount: fleetDailyUnits.length, completed: pCheckedCount === fleetDailyUnits.length },
      S: { checkedCount: sCheckedCount, totalCount: fleetDailyUnits.length, completed: sCheckedCount === fleetDailyUnits.length },
      M: { checkedCount: mCheckedCount, totalCount: fleetDailyUnits.length, completed: mCheckedCount === fleetDailyUnits.length },
    },
    units: fleetDailyUnits,
  };

  // 3. Monthly Work Program (program selesai otomatis hilang + panel H-7 bulan berikutnya)
  const monthInfo = getMonthTurnoverInfo(new Date());
  const allWorkPrograms = allowWorkProg
    ? (
        db
          .prepare('SELECT * FROM monthly_work_programs WHERE month_period IN (?, ?) ORDER BY target_date ASC')
          .all(monthInfo.currentMonth, monthInfo.nextMonth) as Array<{
          id: string;
          program_code: string;
          month_period: string;
          division_scope: string;
          title: string;
          pic: string;
          target_date: string;
          progress_pct: number;
          status: 'Belum Mulai' | 'Berjalan' | 'Selesai';
          notes: string;
        }>
      )
        .filter((w) => isInScope(w.division_scope))
        .map((w) => ({
          id: w.id,
          programCode: w.program_code,
          monthPeriod: w.month_period,
          divisionScope: w.division_scope,
          title: w.title,
          pic: w.pic,
          targetDate: w.target_date,
          progressPct: w.progress_pct,
          status: w.status,
          notes: w.notes,
        }))
    : [];
  const currentMonthPrograms = allWorkPrograms.filter((w) => w.monthPeriod === monthInfo.currentMonth);
  const activeWorkPrograms = filterActiveWorkPrograms(currentMonthPrograms);
  const nextMonthPrograms = allWorkPrograms.filter((w) => w.monthPeriod === monthInfo.nextMonth);

  // 4. Monthly Risk Register
  const riskRegister = allowRisk
    ? (
        db
          .prepare('SELECT * FROM monthly_risk_register WHERE month_period = ? ORDER BY CASE risk_level WHEN \'Kritis\' THEN 0 WHEN \'Tinggi\' THEN 1 WHEN \'Sedang\' THEN 2 ELSE 3 END ASC')
          .all(monthInfo.currentMonth) as Array<{
          id: string;
          risk_code: string;
          month_period: string;
          division_scope: string;
          risk_title: string;
          risk_level: 'Rendah' | 'Sedang' | 'Tinggi' | 'Kritis';
          impact: string;
          mitigation_plan: string;
          mitigation_status: 'Terbuka' | 'Dalam Mitigasi' | 'Terkendali';
          follow_up: string;
          pic: string;
        }>
      )
        .filter((r) => isInScope(r.division_scope))
        .map((r) => ({
          id: r.id,
          riskCode: r.risk_code,
          monthPeriod: r.month_period,
          divisionScope: r.division_scope,
          riskTitle: r.risk_title,
          riskLevel: r.risk_level,
          impact: r.impact,
          mitigationPlan: r.mitigation_plan,
          mitigationStatus: r.mitigation_status,
          followUp: r.follow_up,
          pic: r.pic,
        }))
    : [];

  // 5. Meeting Room Utilization (harian: slot terpakai vs tersedia)
  const meetingDate =
    typeof req.query.meetingDate === 'string' && req.query.meetingDate.length >= 10
      ? req.query.meetingDate.slice(0, 10)
      : new Date().toISOString().slice(0, 10);
  const DAILY_MEETING_SLOTS = ['08:00-10:00', '10:00-12:00', '13:00-15:00', '15:00-17:00'];
  const roomRows = allowMeeting
    ? (db.prepare('SELECT * FROM meeting_rooms ORDER BY room_code ASC').all() as Array<{
        id: string;
        room_code: string;
        name: string;
        floor: string;
        capacity: number;
      }>)
    : [];
  const bookingRows = allowMeeting
    ? (db
        .prepare("SELECT * FROM meeting_room_bookings WHERE booking_date = ? AND status = 'Terpakai' ORDER BY slot_label ASC, created_at ASC")
        .all(meetingDate) as Array<{
        id: string;
        room_id: string;
        booking_date: string;
        slot_label: string;
        title: string;
        organizer: string;
        division_scope: string;
        notes?: string;
        target_room_name?: string;
      }>)
    : [];

  let usedSlotsCount = 0;
  let usedRoomsCount = 0;
  const physicalRoomRows = roomRows.filter((rm) => rm.id !== 'mr-waiting');
  const roomsUtilization = roomRows.map((rm) => {
    const roomBookings = bookingRows.filter((b) => b.room_id === rm.id);
    const isPhysicalRoom = rm.id !== 'mr-waiting';
    if (isPhysicalRoom && roomBookings.length > 0) usedRoomsCount += 1;
    const slots = DAILY_MEETING_SLOTS.map((slotLabel) => {
      const booking = roomBookings.find((b) => b.slot_label === slotLabel);
      if (isPhysicalRoom && booking) usedSlotsCount += 1;
      return {
        slotLabel,
        bookingId: booking?.id ?? null,
        status: booking ? ('Terpakai' as const) : ('Tersedia' as const),
        title: booking?.title ?? '',
        organizer: booking?.organizer ?? '',
        divisionScope: booking?.division_scope ?? '',
        notes: booking?.notes ?? '',
        targetRoomName: booking?.target_room_name ?? '',
      };
    });
    return {
      id: rm.id,
      roomCode: rm.room_code,
      name: rm.name,
      floor: rm.floor,
      capacity: rm.capacity,
      slots,
      bookings: roomBookings.map((b) => ({
        id: b.id,
        bookingDate: b.booking_date,
        slotLabel: b.slot_label,
        title: b.title,
        organizer: b.organizer,
        divisionScope: b.division_scope,
        notes: b.notes ?? '',
        targetRoomName: b.target_room_name ?? '',
      })),
    };
  });
  const totalRoomSlots = physicalRoomRows.length * DAILY_MEETING_SLOTS.length;
  const totalRoomsCount = physicalRoomRows.length;
  const availableRoomsCount = Math.max(0, totalRoomsCount - usedRoomsCount);

  // 6. Budget Monitoring (Bulan Berjalan: Budget vs Actual & Sisa Anggaran)
  const budgetRows = allowBudget
    ? (
        db
          .prepare('SELECT division_name, period, allocated_amount, realized_amount FROM ga_budgets WHERE period = ?')
          .all(monthInfo.currentMonth) as Array<{
          division_name: string;
          period: string;
          allocated_amount: number;
          realized_amount: number;
        }>
      ).filter((b) => isInScope(b.division_name))
    : [];

  const budgetByDivMap = new Map<string, { allocated: number; realized: number }>();
  for (const b of budgetRows) {
    const cur = budgetByDivMap.get(b.division_name) ?? { allocated: 0, realized: 0 };
    cur.allocated += Number(b.allocated_amount) || 0;
    cur.realized += Number(b.realized_amount) || 0;
    budgetByDivMap.set(b.division_name, cur);
  }
  const budgetDivisions = Array.from(budgetByDivMap.entries()).map(([divisionName, val]) => ({
    divisionName,
    allocatedAmount: val.allocated,
    realizedAmount: val.realized,
    remainingAmount: Math.max(0, val.allocated - val.realized),
    utilizationRate: val.allocated > 0 ? Math.round((val.realized / val.allocated) * 100) : 0,
  }));
  const totalMonthlyBudget = budgetDivisions.reduce((s, d) => s + d.allocatedAmount, 0);
  const totalMonthlyActual = budgetDivisions.reduce((s, d) => s + d.realizedAmount, 0);

  // 7. Warning List: Notifikasi otomatis untuk seluruh pekerjaan di menu Driver & Transport yang Belum Terlaksana atau Tidak Sesuai
  const warningList: NonNullable<ErpDashboardSummary['warningList']> = [];

  // 7.0 Ceklist Kendaraan Operasional shift berjalan yang belum terlaksana
  const currentHour = refNow.getHours();
  const activeShiftCode: 'P' | 'S' | 'M' = currentHour >= 7 && currentHour < 14 ? 'P' : currentHour >= 14 && currentHour < 21 ? 'S' : 'M';
  const activeShiftName = activeShiftCode === 'P' ? 'Pagi (07.00–14.00)' : activeShiftCode === 'S' ? 'Siang (14.00–21.00)' : 'Malam (21.00–07.00)';
  const uncheckedUnitsOnShift = fleetDailyUnits.filter((u) => !u.shifts[activeShiftCode]);
  if (uncheckedUnitsOnShift.length > 0) {
    const samplePlates = uncheckedUnitsOnShift
      .slice(0, 4)
      .map((u) => u.plateNumber)
      .join(', ');
    const moreSuffix = uncheckedUnitsOnShift.length > 4 ? ` +${uncheckedUnitsOnShift.length - 4} unit lainnya` : '';
    warningList.push({
      id: `warn-ops-pending-${todayLocalIso}-${activeShiftCode}`,
      title: `${uncheckedUnitsOnShift.length} Kendaraan Belum Diceklis — Shift ${activeShiftName}`,
      detail: `Ceklist Kendaraan Operasional belum terlaksana untuk: ${samplePlates}${moreSuffix}`,
      category: 'Ceklist Kendaraan Operasional',
      ruleLabel: 'Belum Terlaksana',
      severity: 'warning',
      dueDate: todayLocalIso,
      targetMenu: 'fleet',
    });
  }

  // 7a. Servis Kendaraan (Perawatan Kendaraan) yang Belum Terlaksana / Overdue
  for (const m of maintAlerts) {
    if (m.status !== 'Completed') {
      const isOverdue = m.status === 'Overdue' || m.rem.tier === 'Overdue' || m.rem.daysRemaining < 0;
      const plate = plateMap.get(m.vehicle_code) ?? '-';
      warningList.push({
        id: `warn-srv-${m.id}`,
        title: `Servis Kendaraan ${plate} ${isOverdue ? 'Melewati Jadwal' : 'Belum Terlaksana'}`,
        detail: `${m.vehicle_name} · ${m.service_type} · Jadwal: ${m.next_service_date}`,
        category: 'Perawatan · Servis Kendaraan',
        ruleLabel: isOverdue ? 'Belum Terlaksana (Overdue)' : 'Belum Terlaksana',
        severity: isOverdue ? 'critical' : 'warning',
        dueDate: m.next_service_date,
        plateNumber: plate,
        targetMenu: 'vehicle-maintenance',
      });
    }
  }

  // 7b. Jadwal Pencucian Kendaraan (Perawatan Kendaraan) yang Belum Terlaksana / Tidak Sesuai
  const pendingWashRows = db
    .prepare(
      `SELECT w.id, w.wash_code, w.wash_date, w.wash_type, w.location, w.pic, w.status, w.notes, v.plate_number, v.name AS vehicle_name
       FROM vehicle_wash_schedules w JOIN vehicles v ON w.vehicle_id = v.id
       WHERE w.status != 'Selesai'
       ORDER BY w.wash_date ASC LIMIT 20`,
    )
    .all() as Array<{
    id: string;
    wash_code: string;
    wash_date: string;
    wash_type: string;
    location: string;
    pic: string;
    status: string;
    notes: string;
    plate_number: string;
    vehicle_name: string;
  }>;
  for (const w of pendingWashRows) {
    const isNonCompliant = w.status === 'Tidak Sesuai';
    const isOverdue = !isNonCompliant && Boolean(w.wash_date && diffDaysFromDate(w.wash_date, refNow) < 0);
    warningList.push({
      id: `warn-wash-${w.id}`,
      title: `Jadwal Pencucian Kendaraan ${w.plate_number} ${isNonCompliant ? 'Tidak Sesuai' : 'Belum Terlaksana'}`,
      detail: `${w.vehicle_name} · ${w.wash_type}${w.location ? ` (${w.location})` : ''} · Tanggal: ${w.wash_date}${w.notes ? ` · ${w.notes}` : ''}`,
      category: 'Perawatan · Pencucian Kendaraan',
      ruleLabel: isNonCompliant ? 'Tidak Sesuai' : isOverdue ? 'Belum Terlaksana (Terlambat)' : 'Belum Terlaksana',
      severity: isNonCompliant || isOverdue ? 'critical' : 'warning',
      dueDate: w.wash_date,
      plateNumber: w.plate_number,
      targetMenu: 'vehicle-maintenance',
    });
  }

  // 7c. Ceklist Kendaraan Operasional (3 Shift) yang memiliki temuan "Tidak Sesuai" (Tidak Ada / Tidak Baik)
  const recentOpsLogs = db
    .prepare(
      `SELECT id, plate_number, vehicle_category, log_date, shift, driver_paraf, items_json
       FROM fleet_operational_logs
       WHERE log_date >= date('now', '-7 days')
       ORDER BY log_date DESC, updated_at DESC LIMIT 30`,
    )
    .all() as Array<{
    id: string;
    plate_number: string;
    vehicle_category: string;
    log_date: string;
    shift: string;
    driver_paraf: string;
    items_json: string;
  }>;
  for (const log of recentOpsLogs) {
    let failedCount = 0;
    try {
      const parsed = JSON.parse(log.items_json || '{}') as Record<string, { status?: string }>;
      for (const entry of Object.values(parsed)) {
        if (entry?.status === 'tidak_sesuai') failedCount += 1;
      }
    } catch {
      failedCount = 0;
    }
    if (failedCount > 0) {
      const shiftLabel = log.shift === 'P' ? 'Pagi' : log.shift === 'S' ? 'Siang' : 'Malam';
      warningList.push({
        id: `warn-ops-nc-${log.id}`,
        title: `Ceklist Operasional ${log.plate_number} (Shift ${shiftLabel}) Tidak Sesuai`,
        detail: `${log.vehicle_category} · ${failedCount} item bertanda Tidak Baik / Tidak Ada · Tanggal: ${log.log_date}${log.driver_paraf ? ` · Petugas: ${log.driver_paraf}` : ''}`,
        category: 'Ceklist Kendaraan Operasional',
        ruleLabel: `${failedCount} Item Tidak Sesuai`,
        severity: 'critical',
        dueDate: log.log_date,
        plateNumber: log.plate_number,
        targetMenu: 'fleet',
      });
    }
  }

  // 7d. Ceklist Kebersihan Kendaraan yang memiliki temuan "Tidak Sesuai" (Kotor / Perlu Perbaikan)
  const recentHygieneLogs = db
    .prepare(
      `SELECT id, plate_number, vehicle_category, log_date, shift, driver_paraf, items_json
       FROM vehicle_hygiene_logs
       WHERE log_date >= date('now', '-7 days')
       ORDER BY log_date DESC, updated_at DESC LIMIT 30`,
    )
    .all() as Array<{
    id: string;
    plate_number: string;
    vehicle_category: string;
    log_date: string;
    shift: string;
    driver_paraf: string;
    items_json: string;
  }>;
  for (const hlog of recentHygieneLogs) {
    let failedCount = 0;
    try {
      const parsed = JSON.parse(hlog.items_json || '{}') as Record<string, { status?: string }>;
      for (const entry of Object.values(parsed)) {
        if (entry?.status === 'tidak_sesuai') failedCount += 1;
      }
    } catch {
      failedCount = 0;
    }
    if (failedCount > 0) {
      const shiftLabel = hlog.shift === 'P' ? 'Pagi' : hlog.shift === 'S' ? 'Siang' : 'Malam';
      warningList.push({
        id: `warn-hyg-nc-${hlog.id}`,
        title: `Ceklist Kebersihan ${hlog.plate_number} (Shift ${shiftLabel}) Tidak Sesuai`,
        detail: `${hlog.vehicle_category} · ${failedCount} item kebersihan tidak sesuai standar · Tanggal: ${hlog.log_date}`,
        category: 'Ceklist Kebersihan Armada',
        ruleLabel: `${failedCount} Item Tidak Sesuai`,
        severity: 'critical',
        dueDate: hlog.log_date,
        plateNumber: hlog.plate_number,
        targetMenu: 'fleet',
      });
    }
  }

  // 7e. Pemakaian Kartu RFID & Kartu Elektronik yang Belum Terlaksana / Tidak Sesuai
  const cardIssueRows = db
    .prepare(
      `SELECT c.id, c.record_code, c.card_type, c.card_number, c.driver, c.usage_date, c.location, c.purpose, c.status, c.notes, v.plate_number, v.name AS vehicle_name
       FROM vehicle_card_usage c JOIN vehicles v ON c.vehicle_id = v.id
       WHERE c.status IN ('Belum Terlaksana', 'Tidak Sesuai')
       ORDER BY c.usage_date DESC LIMIT 20`,
    )
    .all() as Array<{
    id: string;
    record_code: string;
    card_type: string;
    card_number: string;
    driver: string;
    usage_date: string;
    location: string;
    purpose: string;
    status: string;
    notes: string;
    plate_number: string;
    vehicle_name: string;
  }>;
  for (const c of cardIssueRows) {
    const isNonCompliant = c.status === 'Tidak Sesuai';
    warningList.push({
      id: `warn-card-${c.id}`,
      title: `Pemakaian Kartu ${c.card_type} ${c.plate_number} ${c.status}`,
      detail: `${c.vehicle_name}${c.card_number ? ` · Kartu: ${c.card_number}` : ''}${c.driver ? ` · Driver: ${c.driver}` : ''}${c.purpose ? ` · ${c.purpose}` : ''} · ${c.usage_date}`,
      category: `Rekap · Kartu ${c.card_type}`,
      ruleLabel: c.status,
      severity: isNonCompliant ? 'critical' : 'warning',
      dueDate: c.usage_date,
      plateNumber: c.plate_number,
      targetMenu: 'fleet-usage',
    });
  }

  // 7f. Rekap Pemakaian Kendaraan (Trip) yang Menunggu / Ditolak
  const pendingUsageRows = db
    .prepare(
      `SELECT u.id, u.usage_code, u.driver, u.destination, u.usage_date, u.approval_status, v.plate_number, v.name AS vehicle_name
       FROM vehicle_usage u JOIN vehicles v ON u.vehicle_id = v.id
       WHERE u.approval_status IN ('Menunggu', 'Ditolak')
       ORDER BY u.usage_date DESC LIMIT 15`,
    )
    .all() as Array<{
    id: string;
    usage_code: string;
    driver: string;
    destination: string;
    usage_date: string;
    approval_status: string;
    plate_number: string;
    vehicle_name: string;
  }>;
  for (const u of pendingUsageRows) {
    const isRejected = u.approval_status === 'Ditolak';
    warningList.push({
      id: `warn-usg-${u.id}`,
      title: `Pemakaian Kendaraan ${u.plate_number} (${u.usage_code}) ${isRejected ? 'Tidak Sesuai / Ditolak' : 'Belum Terlaksana'}`,
      detail: `${u.vehicle_name} · Driver: ${u.driver} · Tujuan: ${u.destination} · ${u.usage_date}`,
      category: 'Rekap Pemakaian Kendaraan',
      ruleLabel: isRejected ? 'Tidak Sesuai' : 'Belum Terlaksana',
      severity: isRejected ? 'critical' : 'warning',
      dueDate: u.usage_date,
      plateNumber: u.plate_number,
      targetMenu: 'fleet-usage',
    });
  }

  // 7g. Pajak & Uji KIR Kendaraan yang Belum Bayar / Overdue
  for (const t of taxAlerts) {
    if (t.payment_status !== 'Lunas') {
      const isOverdue = t.rem.tier === 'Overdue' || t.rem.daysRemaining < 0;
      const kindLabel = t.tax_type.toLowerCase().includes('kir') ? 'Uji KIR' : 'Pajak Kendaraan';
      warningList.push({
        id: `warn-tax-${t.id}`,
        title: `${kindLabel} ${t.plate_number} ${isOverdue ? 'Terlambat / Belum Bayar' : 'Belum Terlaksana'}`,
        detail: `${t.vehicle_name} · ${t.tax_type} · Jatuh Tempo: ${t.due_date} · Status: ${t.payment_status}`,
        category: 'Perizinan Kendaraan',
        ruleLabel: isOverdue ? 'Overdue' : t.payment_status,
        severity: isOverdue ? 'critical' : 'warning',
        dueDate: t.due_date,
        plateNumber: t.plate_number,
        targetMenu: 'vehicle-tax',
      });
    }
  }

  // 7h. Pengelolaan Kamar Jenazah (Mortuary) — Form Logbook & Informasi Petugas Belum Lengkap
  const mortuaryRows = db
    .prepare(
      `SELECT id, registration_id, record_date, reference_number, unit, responsible_staff, detail_json
       FROM mortuary_records
       ORDER BY record_date DESC, created_at DESC`,
    )
    .all() as Array<{
    id: string;
    registration_id: string;
    record_date: string;
    reference_number: string;
    unit: string;
    responsible_staff: string;
    detail_json: string;
  }>;
  const legacyMortuarySeedIds = new Set(['mor-01', 'mor-02', 'mor-03']);
  for (const m of mortuaryRows) {
    let parsedDetails: Record<string, unknown> = {};
    try {
      const raw = typeof m.detail_json === 'string' && m.detail_json.trim() ? m.detail_json : '{}';
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') parsedDetails = obj as Record<string, unknown>;
    } catch {
      parsedDetails = {};
    }
    if (legacyMortuarySeedIds.has(m.id) && Object.keys(parsedDetails).length === 0) {
      continue;
    }
    const missing = getMortuaryMissingFields(parsedDetails, {
      referenceNumber: m.reference_number,
      unit: m.unit,
      responsibleStaff: m.responsible_staff,
    });
    if (missing.length > 0) {
      const patientName =
        typeof parsedDetails.patientName === 'string' && parsedDetails.patientName.trim()
          ? parsedDetails.patientName.trim()
          : '';
      const roomLabel =
        typeof parsedDetails.fromRoom === 'string' && parsedDetails.fromRoom.trim()
          ? parsedDetails.fromRoom.trim()
          : m.unit || '-';
      const previewMissing = missing.slice(0, 5).join(', ');
      const suffix = missing.length > 5 ? `, +${missing.length - 5} kolom lainnya` : '';
      warningList.push({
        id: `warn-mor-${m.id}`,
        title: `Form Logbook Mortuary ${m.registration_id}${patientName ? ` (${patientName})` : ''} Belum Lengkap`,
        detail: `${missing.length} kolom belum diisi: ${previewMissing}${suffix} · Ruangan: ${roomLabel}`,
        category: 'Pengelolaan Kamar Jenazah (Mortuary)',
        ruleLabel: `Belum Lengkap (${missing.length})`,
        severity: 'critical',
        dueDate: m.record_date,
        targetMenu: 'mortuary-history',
      });
    }
  }

  syncDashboardWarningListTable(db, warningList);

  const payload: ErpDashboardSummary = {
    kpis: {
      totalAssets: assetStats.cnt,
      totalAssetValue: assetStats.total_val,
      totalVehicles: vehicles.length,
      availableVehicles: vehicles.filter((v) => v.status === 'Available').length,
      parkingRevenueNet,
      parkingRevenuePrev,
      auditCompletionRate: auditStats.completionRate,
      completedAudits: auditStats.completedAudits,
      totalAudits: auditStats.totalAudits,
      upcomingServicesCount,
      overdueServicesCount,
      upcomingTaxesCount,
      overdueTaxesCount,
    },
    charts: {
      parkingMonthly,
      parkingDaily,
      vehicleStatus,
      parkingCardStatus,
      accessCardStatus,
      auditOverview: {
        completed: auditStats.completedAudits,
        open: auditStats.openAudits,
        overdue: auditStats.overdueAudits,
        inProgress: auditStats.inProgressAudits,
        progressPercentage: auditStats.completionRate,
      },
    },
    vehicles: vehicles.map((v) => ({
      id: v.id,
      vehicleCode: v.vehicle_code,
      name: v.name,
      plateNumber: v.plate_number,
      brand: v.brand,
      model: v.model,
      vehicleType: v.vehicle_type,
      year: v.year,
      driver: v.driver,
      departmentId: v.department_id,
      departmentName: v.department_name || 'General Affairs',
      fuelType: v.fuel_type,
      currentOdometer: v.current_odometer,
      status: v.status,
      taxDueDate: v.tax_due_date,
      serviceDueDate: v.service_due_date,
      insurance: v.insurance,
      notes: v.notes,
    })),
    upcomingActivities: upcomingActivities.slice(0, 12),
    recentActivities,
    notifications,
    facilityTours: {
      activeItems: activeTours,
      completedItems: completedTours,
      totalCount: allTours.length,
      completedCount: completedTours.length,
    },
    operationalChecklistMonitor: {
      items: checklistItems,
      fleetAlerts,
      fleetComplianceSummary,
      fleetDailyStatus,
    },
    workPrograms: {
      currentMonth: monthInfo.currentMonth,
      nextMonth: monthInfo.nextMonth,
      isH7Window: monthInfo.isH7Window,
      daysToNextMonth: monthInfo.daysToNextMonth,
      activeItems: activeWorkPrograms,
      completedCount: currentMonthPrograms.length - activeWorkPrograms.length,
      nextMonthItems: nextMonthPrograms,
    },
    riskRegister,
    meetingRooms: {
      selectedDate: meetingDate,
      totalSlots: totalRoomSlots,
      usedSlots: usedSlotsCount,
      availableSlots: Math.max(0, totalRoomSlots - usedSlotsCount),
      totalRooms: totalRoomsCount,
      usedRooms: usedRoomsCount,
      availableRooms: availableRoomsCount,
      rooms: roomsUtilization,
    },
    budgetMonitoring: {
      currentMonth: monthInfo.currentMonth,
      totalBudget: totalMonthlyBudget,
      totalActual: totalMonthlyActual,
      remainingBudget: Math.max(0, totalMonthlyBudget - totalMonthlyActual),
      utilizationRate: totalMonthlyBudget > 0 ? Math.round((totalMonthlyActual / totalMonthlyBudget) * 100) : 0,
      divisions: budgetDivisions,
    },
    dashboardAccessRules,
    warningList,
  };

  res.json(payload);
});

// 6b. Dashboard Monitoring Mutations (Facility Tour, Checklist, Work Program, Risk Register, Meeting Rooms)
erpCoreRouter.get('/dashboard/facility-tours/history', requireErpAuth, (req: ErpAuthRequest, res) => {
  const user = req.erpUser!;
  const db = getDb();
  const rules = readDashboardAccessRules(db);
  const effectiveDiv = resolveEffectiveUserDivision(user.roleCode, user.divisionScope, rules);
  const effectiveSubDiv = user.roleCode === 'USER' ? user.subDivisionScope : 'Seluruh Sub-Bagian';
  const divisionFilter = typeof req.query.division === 'string' ? req.query.division.trim() : '';
  const statusFilter =
    req.query.status === 'Semua' || req.query.status === 'Aktif' ? req.query.status : 'Selesai';

  const rows = db
    .prepare(
      'SELECT * FROM facility_tours ORDER BY COALESCE(completed_at, updated_at) DESC, tour_date DESC',
    )
    .all() as Array<{
    id: string;
    tour_code: string;
    tour_date: string;
    due_date: string | null;
    area: string;
    division_scope: string;
    sub_division_scope: string;
    responsible_unit: string | null;
    finding_title: string;
    pic: string;
    priority: 'Rendah' | 'Sedang' | 'Tinggi';
    follow_up_action: string;
    photo_attachment_id: string | null;
    photo_name: string | null;
    photo_attachments_json: string | null;
    signature_data: string | null;
    status: 'Temuan Baru' | 'Dalam Proses' | 'Selesai';
    completed_at: string | null;
    completed_by: string | null;
    updated_at: string;
  }>;

  const items = rows
    .filter((t) =>
      matchesDivisionOrSubScope(
        user.roleCode,
        effectiveDiv,
        effectiveSubDiv,
        t.division_scope,
        t.sub_division_scope,
      ),
    )
    .filter((t) => {
      if (statusFilter === 'Selesai') return t.status === 'Selesai';
      if (statusFilter === 'Aktif') return t.status !== 'Selesai';
      return true;
    })
    .map((t) => {
      let parsedPhotos: FacilityTourPhotoAttachment[] = [];
      try {
        const raw = JSON.parse(t.photo_attachments_json || '[]');
        if (Array.isArray(raw)) {
          parsedPhotos = raw
            .filter((p) => p && typeof p.attachmentId === 'string' && p.attachmentId.trim())
            .slice(0, 2)
            .map((p) => ({
              attachmentId: String(p.attachmentId),
              fileName: typeof p.fileName === 'string' ? p.fileName : 'Foto Temuan',
            }));
        }
      } catch {
        parsedPhotos = [];
      }
      if (parsedPhotos.length === 0 && t.photo_attachment_id) {
        parsedPhotos = [{ attachmentId: t.photo_attachment_id, fileName: t.photo_name || 'Foto Temuan' }];
      }
      return {
        id: t.id,
        tourCode: t.tour_code,
        tourDate: t.tour_date,
        dueDate: t.due_date && t.due_date.trim() ? t.due_date.trim() : t.tour_date,
        area: t.area,
        divisionScope: t.division_scope,
        subDivisionScope: t.sub_division_scope,
        responsibleUnit:
          t.responsible_unit && t.responsible_unit.trim() ? t.responsible_unit.trim() : t.division_scope,
        findingTitle: t.finding_title,
        pic: t.pic,
        priority: t.priority,
        followUpAction: t.follow_up_action,
        photoAttachmentId: t.photo_attachment_id || parsedPhotos[0]?.attachmentId || null,
        photoName: t.photo_name || parsedPhotos[0]?.fileName || null,
        photoAttachments: parsedPhotos,
        signatureData: t.signature_data || null,
        status: t.status,
        completedAt: t.completed_at || (t.status === 'Selesai' ? t.updated_at : null),
        completedBy: t.completed_by || '',
        updatedAt: t.updated_at,
      };
    })
    .filter((t) => !divisionFilter || matchesFacilityTourDivisionMenu(t, divisionFilter));

  res.json({ items });
});

erpCoreRouter.post('/dashboard/facility-tours', requireErpAuth, (req: ErpAuthRequest, res) => {
  const {
    area,
    divisionScope,
    subDivisionScope,
    responsibleUnit,
    findingTitle,
    pic,
    dueDate,
    priority,
    followUpAction,
    photoAttachmentId,
    photoName,
    photoAttachments,
    signatureData,
  } = req.body ?? {};
  if (typeof area !== 'string' || !area.trim() || typeof findingTitle !== 'string' || !findingTitle.trim()) {
    res.status(400).json({ error: 'Lokasi temuan dan uraian temuan pekerjaan wajib diisi.' });
    return;
  }
  const user = req.erpUser!;
  const db = getDb();
  const rules = readDashboardAccessRules(db);
  const effectiveDiv = resolveEffectiveUserDivision(user.roleCode, user.divisionScope, rules);
  const rawResponsible =
    typeof responsibleUnit === 'string' && responsibleUnit.trim()
      ? responsibleUnit.trim()
      : typeof divisionScope === 'string' && divisionScope.trim()
        ? divisionScope.trim()
        : 'Security';
  const normalizedFromUnit = normalizeFacilityTourDivisionScope(rawResponsible);
  const divScope =
    user.roleCode === 'SUPER_ADMIN'
      ? normalizedFromUnit
      : effectiveDiv !== 'Semua Bagian'
        ? effectiveDiv
        : normalizedFromUnit;
  if (!canMutateSideDashboardMonitoring(user, divScope, 'dashboard-facility-tour', 'create', rules)) {
    res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk menginput temuan Facility Tour.' });
    return;
  }
  const subScope =
    user.roleCode === 'USER' && user.subDivisionScope && user.subDivisionScope !== 'Seluruh Sub-Bagian'
      ? user.subDivisionScope
      : String(subDivisionScope || '');

  const rawPhotoList: Array<{ attachmentId: string; fileName?: string }> = [];
  if (Array.isArray(photoAttachments)) {
    for (const p of photoAttachments.slice(0, 2)) {
      if (p && typeof p.attachmentId === 'string' && p.attachmentId.trim()) {
        rawPhotoList.push({
          attachmentId: p.attachmentId.trim(),
          fileName: typeof p.fileName === 'string' ? p.fileName.trim() : undefined,
        });
      }
    }
  } else if (typeof photoAttachmentId === 'string' && photoAttachmentId.trim()) {
    rawPhotoList.push({
      attachmentId: photoAttachmentId.trim(),
      fileName: typeof photoName === 'string' ? photoName.trim() : undefined,
    });
  }

  const verifiedPhotos: FacilityTourPhotoAttachment[] = [];
  for (const p of rawPhotoList.slice(0, 2)) {
    const attRow = db
      .prepare('SELECT id, file_name, mime_type, file_size FROM attachments WHERE id = ?')
      .get(p.attachmentId) as { id: string; file_name: string; mime_type: string; file_size: number } | undefined;
    if (!attRow || !SAFE_IMAGE_MIMES.has(attRow.mime_type.toLowerCase())) {
      res.status(400).json({ error: 'Bukti foto temuan harus berupa berkas gambar valid (PNG, JPG, WEBP).' });
      return;
    }
    if (attRow.file_size > 2_097_152) {
      res.status(413).json({ error: 'Ukuran setiap foto bukti Facility Tour maksimal 2 MB.' });
      return;
    }
    verifiedPhotos.push({
      attachmentId: attRow.id,
      fileName: (p.fileName || attRow.file_name).slice(0, 140),
    });
  }

  const verifiedAttachmentId = verifiedPhotos[0]?.attachmentId ?? null;
  const verifiedPhotoName = verifiedPhotos[0]?.fileName ?? '';
  const cleanSignatureData =
    typeof signatureData === 'string' && signatureData.startsWith('data:image/png;base64,') && signatureData.length <= 600_000
      ? signatureData
      : '';

  const todayIso = getLocalIsoDate(new Date());
  const defaultDue = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const normalizedDueDate =
    typeof dueDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dueDate.trim())
      ? dueDate.trim().slice(0, 10)
      : defaultDue;

  const id = `ft-${crypto.randomUUID().slice(0, 8)}`;
  const code = `FT-${new Date().toISOString().slice(2, 7).replace('-', '')}-${String(crypto.randomInt(10, 99))}`;
  const validPriority = priority === 'Rendah' || priority === 'Tinggi' ? priority : 'Sedang';
  const resolvedPic =
    typeof pic === 'string' && pic.trim() ? pic.trim() : rawResponsible || user.name;
  db.prepare(
    `INSERT INTO facility_tours (id, tour_code, tour_date, due_date, area, division_scope, sub_division_scope, responsible_unit, finding_title, pic, priority, follow_up_action, photo_attachment_id, photo_name, photo_attachments_json, signature_data, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Temuan Baru')`,
  ).run(
    id,
    code,
    todayIso,
    normalizedDueDate,
    area.trim(),
    divScope,
    subScope,
    rawResponsible,
    findingTitle.trim(),
    resolvedPic,
    validPriority,
    typeof followUpAction === 'string' ? followUpAction.trim() : '',
    verifiedAttachmentId,
    verifiedPhotoName,
    JSON.stringify(verifiedPhotos),
    cleanSignatureData,
  );
  for (const vp of verifiedPhotos) {
    db.prepare('UPDATE attachments SET entity_id = ? WHERE id = ?').run(id, vp.attachmentId);
  }
  logActivity(db, {
    userId: user.sub,
    userName: user.name,
    userRole: user.roleCode,
    moduleKey: 'dashboard',
    action: 'CREATE_FACILITY_TOUR',
    entityType: 'facility_tour',
    entityId: code,
    details: `Temuan baru Facility Tour: ${findingTitle.trim()} (${rawResponsible}, Due Date: ${normalizedDueDate})${verifiedPhotos.length > 0 ? ` (${verifiedPhotos.length} foto bukti)` : ''}`,
  });
  res.status(201).json({ id, tourCode: code });
});

erpCoreRouter.patch('/dashboard/facility-tours/:id', requireErpAuth, (req: ErpAuthRequest, res) => {
  const user = req.erpUser!;
  const db = getDb();
  const rules = readDashboardAccessRules(db);
  const existing = db
    .prepare(
      'SELECT id, tour_code, tour_date, area, division_scope, sub_division_scope, responsible_unit, finding_title, follow_up_action FROM facility_tours WHERE id = ?',
    )
    .get(req.params.id) as
    | {
        id: string;
        tour_code: string;
        tour_date: string;
        area: string;
        division_scope: string;
        sub_division_scope: string;
        responsible_unit: string | null;
        finding_title: string;
        follow_up_action: string;
      }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Temuan Facility Tour tidak ditemukan.' });
    return;
  }
  if (
    user.roleCode === 'USER' ||
    !canMutateSideDashboardMonitoring(user, existing.division_scope, 'dashboard-facility-tour', 'update', rules)
  ) {
    res.status(403).json({ error: 'Anda tidak memiliki hak untuk mengubah status temuan Facility Tour.' });
    return;
  }
  const effectiveDiv = resolveEffectiveUserDivision(user.roleCode, user.divisionScope, rules);
  if (!matchesDivisionOrSubScope(user.roleCode, effectiveDiv, user.subDivisionScope, existing.division_scope, existing.sub_division_scope)) {
    res.status(403).json({ error: `Admin hanya dapat mengelola data bagian ${effectiveDiv}.` });
    return;
  }

  const { status, followUpAction, dueDate } = req.body ?? {};
  const normalizedStatus =
    status === 'Done' ? 'Selesai' : status === 'Sedang Pengerjaan' ? 'Dalam Proses' : status;
  const validStatus = ['Temuan Baru', 'Dalam Proses', 'Selesai'].includes(normalizedStatus) ? normalizedStatus : null;
  const validDueDate =
    typeof dueDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dueDate.trim()) ? dueDate.trim().slice(0, 10) : null;
  const nextFollowUp = typeof followUpAction === 'string' ? followUpAction.trim() : null;

  db.prepare(
    `UPDATE facility_tours
     SET status = COALESCE(?, status),
         follow_up_action = COALESCE(?, follow_up_action),
         due_date = COALESCE(?, due_date),
         completed_at = CASE WHEN ? = 'Selesai' THEN datetime('now') ELSE completed_at END,
         completed_by = CASE WHEN ? = 'Selesai' THEN ? ELSE completed_by END,
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(validStatus, nextFollowUp, validDueDate, validStatus, validStatus, user.name, existing.id);

  // Sync completion record into ga_division_ops database for division menus
  if (validStatus === 'Selesai') {
    const divKeyMap: Record<string, { div: string; subModule: string }> = {
      Security: { div: 'security', subModule: 'Patroli' },
      'Cleaning Service': { div: 'cleaning', subModule: 'Kebersihan & Sweeping' },
      'Linen & Laundry': { div: 'linen', subModule: 'Stok Linen & Wash' },
      'Driver & Transport': { div: 'driver', subModule: 'SLA Ambulance' },
      Hygiene: { div: 'hygiene', subModule: 'Audit Hygiene RS' },
    };
    const mapped = divKeyMap[existing.division_scope];
    if (mapped) {
      const syncCode = `FT-${existing.tour_code}`;
      const existingSync = db
        .prepare('SELECT id FROM ga_division_ops WHERE record_code = ?')
        .get(syncCode) as { id: string } | undefined;
      if (!existingSync) {
        db.prepare(
          `INSERT INTO ga_division_ops (id, record_code, division, sub_module, record_date, shift, area, title, pic, metric_value, status, notes)
           VALUES (?, ?, ?, ?, ?, 'Pagi', ?, ?, ?, 'Facility Tour Selesai', 'Selesai', ?)`,
        ).run(
          `dops-${crypto.randomUUID().slice(0, 8)}`,
          syncCode,
          mapped.div,
          existing.sub_division_scope || mapped.subModule,
          getLocalIsoDate(new Date()),
          existing.area,
          `[Facility Tour] ${existing.finding_title}`,
          existing.responsible_unit || existing.division_scope,
          nextFollowUp ?? existing.follow_up_action ?? 'Penyelesaian temuan Facility Tour',
        );
      }
    }
  }

  logActivity(db, {
    userId: user.sub,
    userName: user.name,
    userRole: user.roleCode,
    moduleKey: 'dashboard',
    action: 'UPDATE_FACILITY_TOUR',
    entityType: 'facility_tour',
    entityId: existing.tour_code,
    details: `Update status Facility Tour ${existing.tour_code} -> ${validStatus ?? 'Tindak Lanjut'}`,
  });
  res.json({ updated: true });
});

// Operational Checklists (Synced across Dashboard Operational Checklist Monitoring & Side Dashboard Division Menus)
erpCoreRouter.get('/operational-checklists', requireErpAuth, (req: ErpAuthRequest, res) => {
  const user = req.erpUser!;
  const db = getDb();
  const rules = readDashboardAccessRules(db);
  const effectiveDiv = resolveEffectiveUserDivision(user.roleCode, user.divisionScope, rules);
  const effectiveSubDiv = user.roleCode === 'USER' ? user.subDivisionScope : 'Seluruh Sub-Bagian';
  const divisionFilter = typeof req.query.division === 'string' ? req.query.division.trim() : '';
  const cadenceFilter = typeof req.query.cadence === 'string' ? req.query.cadence.trim() : '';

  const rows = (
    db.prepare('SELECT * FROM operational_checklists ORDER BY due_date DESC, checklist_code ASC').all() as Array<{
      id: string;
      checklist_code: string;
      cadence: 'Harian' | 'Mingguan' | 'Bulanan';
      division_scope: string;
      sub_division_scope: string;
      title: string;
      pic: string;
      due_date: string;
      completed_items: number;
      total_items: number;
      items_json: string | null;
      status: 'Belum Mulai' | 'Berjalan' | 'Selesai';
    }>
  )
    .filter((c) => {
      if (divisionFilter && c.division_scope.toLowerCase() !== divisionFilter.toLowerCase()) return false;
      if (cadenceFilter && c.cadence !== cadenceFilter) return false;
      if (user.roleCode === 'USER' && divisionFilter) {
        // Side-menu view for USER within their division or matching scope
        return (
          effectiveDiv === 'Semua Bagian' ||
          effectiveDiv.toLowerCase() === c.division_scope.toLowerCase() ||
          matchesDivisionOrSubScope(user.roleCode, effectiveDiv, effectiveSubDiv, c.division_scope, c.sub_division_scope)
        );
      }
      return matchesDivisionOrSubScope(user.roleCode, effectiveDiv, effectiveSubDiv, c.division_scope, c.sub_division_scope);
    })
    .map((c) => {
      const parsedItems = parseChecklistItemsJson(c.items_json);
      return {
        id: c.id,
        checklistCode: c.checklist_code,
        cadence: c.cadence,
        divisionScope: c.division_scope,
        subDivisionScope: c.sub_division_scope,
        title: c.title,
        pic: c.pic,
        dueDate: c.due_date,
        completedItems: c.completed_items,
        totalItems: c.total_items,
        completionRate: c.total_items > 0 ? Math.round((c.completed_items / c.total_items) * 100) : 0,
        status: c.status,
        items: parsedItems,
      };
    });

  res.json({ items: rows });
});

erpCoreRouter.post('/operational-checklists', requireErpAuth, (req: ErpAuthRequest, res) => {
  const { cadence, divisionScope, subDivisionScope, title, pic, dueDate, items } = req.body ?? {};
  if (typeof title !== 'string' || !title.trim()) {
    res.status(400).json({ error: 'Judul checklist operasional wajib diisi.' });
    return;
  }
  const validCadence: 'Harian' | 'Mingguan' | 'Bulanan' =
    cadence === 'Mingguan' || cadence === 'Bulanan' ? cadence : 'Harian';
  const user = req.erpUser!;
  const db = getDb();
  const rules = readDashboardAccessRules(db);
  const effectiveDiv = resolveEffectiveUserDivision(user.roleCode, user.divisionScope, rules);
  const targetDivision =
    user.roleCode === 'SUPER_ADMIN'
      ? String(divisionScope || 'Driver & Transport')
      : effectiveDiv !== 'Semua Bagian'
        ? effectiveDiv
        : String(divisionScope || 'Driver & Transport');

  if (!canMutateSideOperationalChecklist(db, user, targetDivision, 'create', rules)) {
    res.status(403).json({ error: 'Anda tidak memiliki hak untuk mengisi atau membuat checklist operasional.' });
    return;
  }

  const sanitizedItems: ChecklistDetailItem[] = Array.isArray(items)
    ? items
        .filter((x) => x && typeof x.item === 'string' && x.item.trim().length > 0)
        .slice(0, 40)
        .map((x) => ({ item: String(x.item).trim().slice(0, 180), checked: Boolean(x.checked) }))
    : [];

  if (sanitizedItems.length === 0) {
    res.status(400).json({ error: 'Minimal terdapat 1 poin isian checklist.' });
    return;
  }

  const completedItems = sanitizedItems.filter((x) => x.checked).length;
  const totalItems = sanitizedItems.length;
  const status = completedItems >= totalItems ? 'Selesai' : completedItems > 0 ? 'Berjalan' : 'Belum Mulai';
  const todayIso = new Date().toISOString().slice(0, 10);
  const normalizedDueDate =
    typeof dueDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dueDate.trim()) ? dueDate.trim().slice(0, 10) : todayIso;
  const prefix = validCadence === 'Harian' ? 'DLY' : validCadence === 'Mingguan' ? 'WKL' : 'MTH';
  const id = `ochk-${crypto.randomUUID().slice(0, 8)}`;
  const code = `CHK-${prefix}-${String(crypto.randomInt(100, 999))}`;

  db.prepare(
    `INSERT INTO operational_checklists (id, checklist_code, cadence, division_scope, sub_division_scope, title, pic, due_date, completed_items, total_items, items_json, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
  ).run(
    id,
    code,
    validCadence,
    targetDivision,
    typeof subDivisionScope === 'string' ? subDivisionScope.trim() : '',
    title.trim().slice(0, 180),
    typeof pic === 'string' && pic.trim() ? pic.trim() : user.name,
    normalizedDueDate,
    completedItems,
    totalItems,
    JSON.stringify(sanitizedItems),
    status,
  );

  logActivity(db, {
    userId: user.sub,
    userName: user.name,
    userRole: user.roleCode,
    moduleKey: 'operational-checklist',
    action: 'CREATE_OPERATIONAL_CHECKLIST',
    entityType: 'operational_checklist',
    entityId: code,
    details: `Isian checklist baru (${validCadence} · ${targetDivision}): ${title.trim()} (${completedItems}/${totalItems})`,
  });

  res.status(201).json({ id, checklistCode: code, status });
});

function handleUpdateOperationalChecklist(req: ErpAuthRequest, res: import('express').Response): void {
  const user = req.erpUser!;
  const db = getDb();
  const rules = readDashboardAccessRules(db);
  const row = db
    .prepare('SELECT id, checklist_code, division_scope, sub_division_scope, total_items, items_json FROM operational_checklists WHERE id = ?')
    .get(req.params.id) as
    | { id: string; checklist_code: string; division_scope: string; sub_division_scope: string; total_items: number; items_json: string | null }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Checklist operasional tidak ditemukan.' });
    return;
  }
  if (!canMutateSideOperationalChecklist(db, user, row.division_scope, 'update', rules)) {
    res.status(403).json({ error: 'Anda tidak memiliki hak untuk memperbarui Operational Checklist.' });
    return;
  }
  const effectiveDiv = resolveEffectiveUserDivision(user.roleCode, user.divisionScope, rules);
  if (
    user.roleCode !== 'SUPER_ADMIN' &&
    effectiveDiv !== 'Semua Bagian' &&
    effectiveDiv.toLowerCase() !== row.division_scope.toLowerCase() &&
    !matchesDivisionOrSubScope(user.roleCode, effectiveDiv, user.subDivisionScope, row.division_scope, row.sub_division_scope)
  ) {
    res.status(403).json({ error: `Akses Anda hanya mencakup bagian ${effectiveDiv}.` });
    return;
  }

  const { status, completedItems, items, pic, dueDate } = req.body ?? {};
  let nextItemsJson: string | null = null;
  let nextCompleted: number | null = null;
  let nextTotal: number | null = null;
  let nextStatus: string | null = null;

  if (Array.isArray(items) && items.length > 0) {
    const sanitized: ChecklistDetailItem[] = items
      .filter((x) => x && typeof x.item === 'string' && x.item.trim().length > 0)
      .slice(0, 40)
      .map((x) => ({ item: String(x.item).trim().slice(0, 180), checked: Boolean(x.checked) }));
    if (sanitized.length > 0) {
      nextItemsJson = JSON.stringify(sanitized);
      nextTotal = sanitized.length;
      nextCompleted = sanitized.filter((x) => x.checked).length;
      nextStatus = nextCompleted >= nextTotal ? 'Selesai' : nextCompleted > 0 ? 'Berjalan' : 'Belum Mulai';
    }
  } else {
    if (status === 'Selesai') {
      try {
        const parsed = JSON.parse(row.items_json || '[]');
        if (Array.isArray(parsed) && parsed.length > 0) {
          const allDone = parsed.map((x) => ({ item: String(x.item || ''), checked: true }));
          nextItemsJson = JSON.stringify(allDone);
        }
      } catch {
        nextItemsJson = null;
      }
    }
    nextCompleted =
      status === 'Selesai'
        ? row.total_items
        : typeof completedItems === 'number'
          ? Math.max(0, Math.min(row.total_items, Math.round(completedItems)))
          : null;
    nextStatus = ['Belum Mulai', 'Berjalan', 'Selesai'].includes(status)
      ? status
      : nextCompleted !== null && nextCompleted >= row.total_items
        ? 'Selesai'
        : null;
  }

  const nextPic = typeof pic === 'string' && pic.trim() ? pic.trim() : null;
  const nextDue =
    typeof dueDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dueDate.trim()) ? dueDate.trim().slice(0, 10) : null;

  db.prepare(
    `UPDATE operational_checklists
     SET status = COALESCE(?, status),
         completed_items = COALESCE(?, completed_items),
         total_items = COALESCE(?, total_items),
         items_json = COALESCE(?, items_json),
         pic = COALESCE(?, pic),
         due_date = COALESCE(?, due_date),
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(nextStatus, nextCompleted, nextTotal, nextItemsJson, nextPic, nextDue, row.id);
  res.json({ updated: true });
}

erpCoreRouter.patch('/operational-checklists/:id', requireErpAuth, handleUpdateOperationalChecklist);
erpCoreRouter.patch('/dashboard/operational-checklists/:id', requireErpAuth, handleUpdateOperationalChecklist);

erpCoreRouter.post('/dashboard/work-programs', requireErpAuth, (req: ErpAuthRequest, res) => {
  const { title, divisionScope, monthPeriod, pic, targetDate, notes } = req.body ?? {};
  if (typeof title !== 'string' || !title.trim()) {
    res.status(400).json({ error: 'Judul program kerja wajib diisi.' });
    return;
  }
  const user = req.erpUser!;
  const db = getDb();
  const rules = readDashboardAccessRules(db);
  const effectiveDiv = resolveEffectiveUserDivision(user.roleCode, user.divisionScope, rules);
  const divScope =
    user.roleCode === 'SUPER_ADMIN'
      ? String(divisionScope || 'Security')
      : effectiveDiv !== 'Semua Bagian'
        ? effectiveDiv
        : String(divisionScope || 'Security');
  if (!canMutateSideDashboardMonitoring(user, divScope, 'dashboard-work-program', 'create', rules)) {
    res.status(403).json({ error: 'Anda tidak memiliki hak untuk menambah program kerja bulanan.' });
    return;
  }

  const monthInfo = getMonthTurnoverInfo(new Date());
  const period = typeof monthPeriod === 'string' && /^\d{4}-\d{2}$/.test(monthPeriod) ? monthPeriod : monthInfo.currentMonth;
  const id = `wp-${crypto.randomUUID().slice(0, 8)}`;
  const code = `PRG-${period.slice(2).replace('-', '')}-${String(crypto.randomInt(10, 99))}`;
  db.prepare(
    `INSERT INTO monthly_work_programs (id, program_code, month_period, division_scope, title, pic, target_date, progress_pct, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'Belum Mulai', ?)`,
  ).run(
    id,
    code,
    period,
    divScope,
    title.trim(),
    typeof pic === 'string' && pic.trim() ? pic.trim() : user.name,
    typeof targetDate === 'string' && targetDate ? targetDate.slice(0, 10) : `${period}-25`,
    typeof notes === 'string' ? notes.trim() : '',
  );
  logActivity(db, {
    userId: user.sub,
    userName: user.name,
    userRole: user.roleCode,
    moduleKey: 'dashboard',
    action: 'CREATE_WORK_PROGRAM',
    entityType: 'work_program',
    entityId: code,
    details: `Program kerja baru (${period}): ${title.trim()}`,
  });
  res.status(201).json({ id, programCode: code });
});

erpCoreRouter.patch('/dashboard/work-programs/:id', requireErpAuth, (req: ErpAuthRequest, res) => {
  const user = req.erpUser!;
  const db = getDb();
  const rules = readDashboardAccessRules(db);
  const row = db.prepare('SELECT id, program_code, division_scope, progress_pct FROM monthly_work_programs WHERE id = ?').get(req.params.id) as
    | { id: string; program_code: string; division_scope: string; progress_pct: number }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Program kerja tidak ditemukan.' });
    return;
  }
  if (
    user.roleCode === 'USER' ||
    user.roleCode === 'VIEWER' ||
    !canMutateSideDashboardMonitoring(user, row.division_scope, 'dashboard-work-program', 'update', rules)
  ) {
    res.status(403).json({ error: 'Anda tidak memiliki hak untuk mengubah progres/status program kerja.' });
    return;
  }
  const effectiveDiv = resolveEffectiveUserDivision(user.roleCode, user.divisionScope, rules);
  if (!matchesDivisionOrSubScope(user.roleCode, effectiveDiv, user.subDivisionScope, row.division_scope)) {
    res.status(403).json({ error: `Admin hanya dapat mengelola program kerja bagian ${effectiveDiv}.` });
    return;
  }
  const { progressPct, status, notes } = req.body ?? {};
  const normalizedWpStatus =
    status === 'Belum Pengerjaan'
      ? 'Belum Mulai'
      : status === 'Sedang Pengerjaan'
        ? 'Berjalan'
        : status;
  const nextPct =
    normalizedWpStatus === 'Selesai'
      ? 100
      : normalizedWpStatus === 'Belum Mulai'
        ? 0
        : typeof progressPct === 'number'
          ? Math.max(0, Math.min(100, Math.round(progressPct)))
          : normalizedWpStatus === 'Berjalan' && row.progress_pct === 0
            ? 50
            : null;
  const resolvedStatus =
    nextPct !== null && nextPct >= 100
      ? 'Selesai'
      : ['Belum Mulai', 'Berjalan', 'Selesai'].includes(normalizedWpStatus)
        ? normalizedWpStatus
        : nextPct !== null && nextPct > 0
          ? 'Berjalan'
          : null;

  db.prepare(
    `UPDATE monthly_work_programs
     SET progress_pct = COALESCE(?, progress_pct),
         status = COALESCE(?, status),
         notes = COALESCE(?, notes),
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(nextPct, resolvedStatus, typeof notes === 'string' ? notes.trim() : null, row.id);

  logActivity(db, {
    userId: user.sub,
    userName: user.name,
    userRole: user.roleCode,
    moduleKey: 'dashboard',
    action: 'UPDATE_WORK_PROGRAM',
    entityType: 'work_program',
    entityId: row.program_code,
    details: `Update program kerja ${row.program_code} (${nextPct ?? row.progress_pct}% · ${resolvedStatus ?? 'Berjalan'})`,
  });
  res.json({ updated: true });
});

erpCoreRouter.get('/dashboard/risks', requireErpAuth, (req: ErpAuthRequest, res) => {
  const user = req.erpUser!;
  const db = getDb();
  const rules = readDashboardAccessRules(db);
  const perms = getPermissionsForRole(user.roleCode);
  if (!canAccessDashboardSubMenu(user.roleCode, user.sub, 'dashboard-risk-register', rules, perms)) {
    res.status(403).json({ error: 'Anda tidak memiliki akses ke Daftar Risiko Operasional.' });
    return;
  }
  const monthInfo = getMonthTurnoverInfo(new Date());
  const rawPeriod = typeof req.query.monthPeriod === 'string' ? req.query.monthPeriod.trim() : '';
  const targetPeriod = /^\d{4}-\d{2}$/.test(rawPeriod) ? rawPeriod : monthInfo.currentMonth;
  const effectiveDiv = resolveEffectiveUserDivision(user.roleCode, user.divisionScope, rules);
  const effectiveSubDiv = user.roleCode === 'USER' ? user.subDivisionScope : 'Seluruh Sub-Bagian';
  const rows = (
    db
      .prepare(
        `SELECT * FROM monthly_risk_register
         WHERE month_period = ?
         ORDER BY CASE risk_level WHEN 'Kritis' THEN 0 WHEN 'Tinggi' THEN 1 WHEN 'Sedang' THEN 2 ELSE 3 END ASC`,
      )
      .all(targetPeriod) as Array<{
      id: string;
      risk_code: string;
      month_period: string;
      division_scope: string;
      risk_title: string;
      risk_level: 'Rendah' | 'Sedang' | 'Tinggi' | 'Kritis';
      impact: string;
      mitigation_plan: string;
      mitigation_status: 'Terbuka' | 'Dalam Mitigasi' | 'Terkendali';
      follow_up: string;
      pic: string;
    }>
  )
    .filter((r) => matchesDivisionOrSubScope(user.roleCode, effectiveDiv, effectiveSubDiv, r.division_scope))
    .map((r) => ({
      id: r.id,
      riskCode: r.risk_code,
      monthPeriod: r.month_period,
      divisionScope: r.division_scope,
      riskTitle: r.risk_title,
      riskLevel: r.risk_level,
      impact: r.impact,
      mitigationPlan: r.mitigation_plan,
      mitigationStatus: r.mitigation_status,
      followUp: r.follow_up,
      pic: r.pic,
    }));
  res.json({ monthPeriod: targetPeriod, risks: rows });
});

erpCoreRouter.post('/dashboard/risks', requireErpAuth, (req: ErpAuthRequest, res) => {
  const { divisionScope, riskTitle, riskLevel, impact, mitigationPlan, followUp, pic, monthPeriod } =
    req.body ?? {};
  if (typeof riskTitle !== 'string' || !riskTitle.trim()) {
    res.status(400).json({ error: 'Judul risiko GA wajib diisi.' });
    return;
  }
  const user = req.erpUser!;
  const db = getDb();
  const rules = readDashboardAccessRules(db);
  const effectiveDiv = resolveEffectiveUserDivision(user.roleCode, user.divisionScope, rules);
  const divScope =
    user.roleCode === 'SUPER_ADMIN'
      ? String(divisionScope || 'Security')
      : effectiveDiv !== 'Semua Bagian'
        ? effectiveDiv
        : String(divisionScope || 'Security');
  if (!canMutateSideDashboardMonitoring(user, divScope, 'dashboard-risk-register', 'create', rules)) {
    res.status(403).json({ error: 'Anda tidak memiliki hak untuk mencatat risiko operasional.' });
    return;
  }
  const monthInfo = getMonthTurnoverInfo(new Date());
  const targetPeriod =
    typeof monthPeriod === 'string' && /^\d{4}-\d{2}$/.test(monthPeriod.trim())
      ? monthPeriod.trim()
      : monthInfo.currentMonth;
  const id = `rsk-${crypto.randomUUID().slice(0, 8)}`;
  const code = `RSK-${targetPeriod.slice(2).replace('-', '')}-${String(crypto.randomInt(10, 99))}`;
  const validLevel = ['Rendah', 'Sedang', 'Tinggi', 'Kritis'].includes(riskLevel) ? riskLevel : 'Sedang';
  db.prepare(
    `INSERT INTO monthly_risk_register (id, risk_code, month_period, division_scope, risk_title, risk_level, impact, mitigation_plan, mitigation_status, follow_up, pic)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Terbuka', ?, ?)`,
  ).run(
    id,
    code,
    targetPeriod,
    divScope,
    riskTitle.trim(),
    validLevel,
    typeof impact === 'string' ? impact.trim() : '',
    typeof mitigationPlan === 'string' ? mitigationPlan.trim() : '',
    typeof followUp === 'string' ? followUp.trim() : '',
    typeof pic === 'string' && pic.trim() ? pic.trim() : user.name,
  );
  logActivity(db, {
    userId: user.sub,
    userName: user.name,
    userRole: user.roleCode,
    moduleKey: 'dashboard',
    action: 'CREATE_RISK_REGISTER',
    entityType: 'risk',
    entityId: code,
    details: `Registrasi risiko baru (${targetPeriod}): ${riskTitle.trim()} (${validLevel})`,
  });
  res.status(201).json({ id, riskCode: code, monthPeriod: targetPeriod });
});

erpCoreRouter.patch('/dashboard/risks/:id', requireErpAuth, (req: ErpAuthRequest, res) => {
  const user = req.erpUser!;
  const db = getDb();
  const rules = readDashboardAccessRules(db);
  const row = db.prepare('SELECT id, risk_code, division_scope FROM monthly_risk_register WHERE id = ?').get(req.params.id) as
    | { id: string; risk_code: string; division_scope: string }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Data risiko tidak ditemukan.' });
    return;
  }
  if (
    user.roleCode === 'USER' ||
    user.roleCode === 'VIEWER' ||
    !canMutateSideDashboardMonitoring(user, row.division_scope, 'dashboard-risk-register', 'update', rules)
  ) {
    res.status(403).json({ error: 'Anda tidak memiliki hak untuk mengubah status mitigasi risiko.' });
    return;
  }
  const effectiveDiv = resolveEffectiveUserDivision(user.roleCode, user.divisionScope, rules);
  if (!matchesDivisionOrSubScope(user.roleCode, effectiveDiv, user.subDivisionScope, row.division_scope)) {
    res.status(403).json({ error: `Admin hanya dapat mengelola risiko bagian ${effectiveDiv}.` });
    return;
  }
  const { mitigationStatus, followUp, riskLevel } = req.body ?? {};
  db.prepare(
    `UPDATE monthly_risk_register
     SET mitigation_status = COALESCE(?, mitigation_status),
         follow_up = COALESCE(?, follow_up),
         risk_level = COALESCE(?, risk_level),
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(
    ['Terbuka', 'Dalam Mitigasi', 'Terkendali'].includes(mitigationStatus) ? mitigationStatus : null,
    typeof followUp === 'string' ? followUp.trim() : null,
    ['Rendah', 'Sedang', 'Tinggi', 'Kritis'].includes(riskLevel) ? riskLevel : null,
    row.id,
  );
  res.json({ updated: true });
});

erpCoreRouter.post('/dashboard/meeting-bookings', requireErpAuth, (req: ErpAuthRequest, res) => {
  const { roomId, bookingDate, slotLabel, title, organizer, divisionScope, notes, targetRoomName } = req.body ?? {};
  if (typeof roomId !== 'string' || typeof slotLabel !== 'string' || !slotLabel.trim()) {
    res.status(400).json({ error: 'Ruangan dan jam pemakaian wajib diisi.' });
    return;
  }
  const user = req.erpUser!;
  const db = getDb();
  const rules = readDashboardAccessRules(db);
  const perms = getPermissionsForRole(user.roleId);
  if (!canMutateDashboardSubMenu(user.roleCode, user.sub, 'dashboard-meeting-room', 'create', rules, perms)) {
    res.status(403).json({ error: 'Anda tidak memiliki hak untuk memesan ruang meeting.' });
    return;
  }
  const dateStr = typeof bookingDate === 'string' && bookingDate.length >= 10 ? bookingDate.slice(0, 10) : new Date().toISOString().slice(0, 10);
  const cleanSlot = slotLabel.trim().slice(0, 60);
  const cleanOrganizer = typeof organizer === 'string' && organizer.trim() ? organizer.trim().slice(0, 100) : user.name;
  const cleanTitle =
    typeof title === 'string' && title.trim()
      ? title.trim().slice(0, 140)
      : `Rapat ${cleanOrganizer}`;
  const cleanBagian =
    typeof divisionScope === 'string' && divisionScope.trim()
      ? divisionScope.trim().slice(0, 100)
      : 'General Affairs';
  const cleanNotes = typeof notes === 'string' ? notes.trim().slice(0, 500) : '';
  const cleanTargetRoom = typeof targetRoomName === 'string' ? targetRoomName.trim().slice(0, 140) : '';

  const room = db.prepare('SELECT id, name FROM meeting_rooms WHERE id = ?').get(roomId) as { id: string; name: string } | undefined;
  if (!room) {
    res.status(404).json({ error: 'Ruang meeting tidak ditemukan.' });
    return;
  }
  if (roomId !== 'mr-waiting') {
    const conflict = db
      .prepare("SELECT id FROM meeting_room_bookings WHERE room_id = ? AND booking_date = ? AND slot_label = ? AND status = 'Terpakai'")
      .get(roomId, dateStr, cleanSlot) as { id: string } | undefined;
    if (conflict) {
      res.status(409).json({ error: `Jadwal jam ${cleanSlot} pada ${room.name} di tanggal ${dateStr} sudah terpakai.` });
      return;
    }
  }
  const id = `mrb-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO meeting_room_bookings (id, room_id, booking_date, slot_label, title, organizer, division_scope, notes, target_room_name, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Terpakai')`,
  ).run(id, roomId, dateStr, cleanSlot, cleanTitle, cleanOrganizer, cleanBagian, cleanNotes, cleanTargetRoom);
  logActivity(db, {
    userId: user.sub,
    userName: user.name,
    userRole: user.roleCode,
    moduleKey: 'dashboard',
    action: 'BOOK_MEETING_ROOM',
    entityType: 'meeting_room',
    entityId: id,
    details: `Reservasi ${cleanTargetRoom ? `${room.name} → ${cleanTargetRoom}` : room.name} (${dateStr} ${cleanSlot}) · ${cleanOrganizer} (${cleanBagian})${cleanNotes ? ` · Catatan: ${cleanNotes}` : ''}`,
  });
  res.status(201).json({ id });
});

erpCoreRouter.delete('/dashboard/meeting-bookings/:id', requireErpAuth, (req: ErpAuthRequest, res) => {
  const user = req.erpUser!;
  const db = getDb();
  const rules = readDashboardAccessRules(db);
  const perms = getPermissionsForRole(user.roleId);
  if (
    user.roleCode === 'USER' ||
    user.roleCode === 'VIEWER' ||
    !canMutateDashboardSubMenu(user.roleCode, user.sub, 'dashboard-meeting-room', 'update', rules, perms)
  ) {
    res.status(403).json({ error: 'Hanya Super Admin atau Admin yang dapat membatalkan reservasi ruang meeting.' });
    return;
  }
  const booking = db.prepare('SELECT id, division_scope FROM meeting_room_bookings WHERE id = ?').get(req.params.id) as
    | { id: string; division_scope: string }
    | undefined;
  if (!booking) {
    res.status(404).json({ error: 'Reservasi tidak ditemukan.' });
    return;
  }
  const effectiveDiv = resolveEffectiveUserDivision(user.roleCode, user.divisionScope, rules);
  if (!matchesDivisionOrSubScope(user.roleCode, effectiveDiv, user.subDivisionScope, booking.division_scope)) {
    res.status(403).json({ error: `Admin hanya dapat membatalkan reservasi bagian ${effectiveDiv}.` });
    return;
  }
  db.prepare('DELETE FROM meeting_room_bookings WHERE id = ?').run(req.params.id);
  res.json({ deleted: true });
});

// 7. Attachments Upload & Download
erpCoreRouter.post('/attachments', requireErpAuth, (req: ErpAuthRequest, res) => {
  const { entityType, entityId, fileName, mimeType, dataBase64 } = req.body ?? {};
  if (typeof fileName !== 'string' || typeof dataBase64 !== 'string' || !dataBase64.length) {
    res.status(400).json({ error: 'Berkas lampiran tidak valid.' });
    return;
  }
  const cleanBase64 = dataBase64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
    res.status(400).json({ error: 'Format isi berkas lampiran tidak valid.' });
    return;
  }
  const fileSize = Math.round((cleanBase64.length * 3) / 4);
  const isImageOnlyEntity = entityType === 'facility_tour' || entityType === 'vehicle_hygiene';
  if (isImageOnlyEntity && fileSize > 2_097_152) {
    res.status(413).json({ error: 'Ukuran foto bukti maksimal 2 MB.' });
    return;
  }
  if (cleanBase64.length > 3_000_000) {
    res.status(413).json({ error: 'Ukuran berkas maksimal 2 MB.' });
    return;
  }
  const cleanMime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : 'application/octet-stream';
  if (isImageOnlyEntity) {
    if (!SAFE_IMAGE_MIMES.has(cleanMime)) {
      res.status(400).json({ error: 'Bukti foto harus berformat PNG, JPG/JPEG, atau WEBP.' });
      return;
    }
  } else if (!SAFE_ATTACHMENT_MIMES.has(cleanMime)) {
    res.status(400).json({ error: 'Tipe berkas lampiran tidak diizinkan.' });
    return;
  }

  const db = getDb();
  const id = `att-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO attachments (id, entity_type, entity_id, file_name, mime_type, file_size, data_base64, uploaded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    typeof entityType === 'string' ? entityType : 'general',
    typeof entityId === 'string' ? entityId : '',
    fileName.trim().slice(0, 140),
    cleanMime,
    fileSize,
    cleanBase64,
    req.erpUser!.name,
  );
  res.status(201).json({ id, fileName, fileSize });
});

erpCoreRouter.get('/attachments/:id', requireErpAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare('SELECT * FROM attachments WHERE id = ?').get(req.params.id) as
    | { id: string; file_name: string; mime_type: string; data_base64: string }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Lampiran tidak ditemukan.' });
    return;
  }
  res.json({
    id: row.id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    dataBase64: row.data_base64,
  });
});

// 8. Master Data Bundle & CRUD
erpCoreRouter.get('/master-data', requireErpAuth, (_req, res) => {
  const db = getDb();
  const departments = db.prepare('SELECT id, code, name, head_name AS headName FROM departments ORDER BY name ASC').all();
  const locations = db.prepare('SELECT id, code, name, floor, building FROM locations ORDER BY name ASC').all();
  const assetCategories = db.prepare('SELECT id, code, name, description FROM asset_categories ORDER BY name ASC').all();
  const masterItems = (
    db.prepare('SELECT * FROM master_items ORDER BY category_type ASC, name ASC').all() as Array<{
      id: string;
      category_type: string;
      code: string;
      name: string;
      description: string;
      is_active: number;
    }>
  ).map((m) => ({
    id: m.id,
    categoryType: m.category_type,
    code: m.code,
    name: m.name,
    description: m.description,
    isActive: Boolean(m.is_active),
  }));

  res.json({ departments, locations, assetCategories, masterItems });
});

erpCoreRouter.post('/master-data/departments', requireErpAuth, requirePermission('master-data', 'create'), (req: ErpAuthRequest, res) => {
  const { code, name, headName } = req.body ?? {};
  if (typeof code !== 'string' || typeof name !== 'string' || !code.trim() || !name.trim()) {
    res.status(400).json({ error: 'Kode dan nama departemen wajib diisi.' });
    return;
  }
  const db = getDb();
  const id = `dept-${crypto.randomUUID().slice(0, 6)}`;
  db.prepare('INSERT INTO departments (id, code, name, head_name) VALUES (?, ?, ?, ?)').run(
    id,
    code.trim().toUpperCase(),
    name.trim(),
    typeof headName === 'string' ? headName.trim() : '',
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'master-data',
    action: 'CREATE',
    entityType: 'department',
    entityId: id,
    details: `Menambahkan departemen ${name.trim()}`,
  });
  res.status(201).json({ id, code: code.trim().toUpperCase(), name: name.trim(), headName: headName ?? '' });
});

erpCoreRouter.delete('/master-data/departments/:id', requireErpAuth, requirePermission('master-data', 'delete'), (req, res) => {
  const db = getDb();
  try {
    db.prepare('DELETE FROM departments WHERE id = ?').run(req.params.id);
    res.json({ deleted: true });
  } catch {
    res.status(409).json({ error: 'Departemen masih digunakan oleh data aktif.' });
  }
});

erpCoreRouter.post('/master-data/locations', requireErpAuth, requirePermission('master-data', 'create'), (req: ErpAuthRequest, res) => {
  const { code, name, floor, building } = req.body ?? {};
  if (typeof code !== 'string' || typeof name !== 'string' || !code.trim() || !name.trim()) {
    res.status(400).json({ error: 'Kode dan nama lokasi wajib diisi.' });
    return;
  }
  const db = getDb();
  const id = `loc-${crypto.randomUUID().slice(0, 6)}`;
  db.prepare('INSERT INTO locations (id, code, name, floor, building) VALUES (?, ?, ?, ?, ?)').run(
    id,
    code.trim().toUpperCase(),
    name.trim(),
    typeof floor === 'string' ? floor.trim() : '',
    typeof building === 'string' && building.trim() ? building.trim() : 'Gedung Utama',
  );
  res.status(201).json({ id, code: code.trim().toUpperCase(), name: name.trim(), floor: floor ?? '', building: building || 'Gedung Utama' });
});

erpCoreRouter.post('/master-data/asset-categories', requireErpAuth, requirePermission('master-data', 'create'), (req, res) => {
  const { code, name, description } = req.body ?? {};
  if (typeof code !== 'string' || typeof name !== 'string' || !code.trim() || !name.trim()) {
    res.status(400).json({ error: 'Kode dan nama kategori aset wajib diisi.' });
    return;
  }
  const db = getDb();
  const id = `cat-${crypto.randomUUID().slice(0, 6)}`;
  db.prepare('INSERT INTO asset_categories (id, code, name, description) VALUES (?, ?, ?, ?)').run(
    id,
    code.trim().toUpperCase(),
    name.trim(),
    typeof description === 'string' ? description.trim() : '',
  );
  res.status(201).json({ id, code: code.trim().toUpperCase(), name: name.trim(), description: description ?? '' });
});

erpCoreRouter.post('/master-data/items', requireErpAuth, requirePermission('master-data', 'create'), (req: ErpAuthRequest, res) => {
  const { categoryType, code, name, description } = req.body ?? {};
  if (typeof categoryType !== 'string' || typeof code !== 'string' || typeof name !== 'string') {
    res.status(400).json({ error: 'Tipe, kode, dan nama master item wajib diisi.' });
    return;
  }
  const db = getDb();
  const id = `mst-${crypto.randomUUID().slice(0, 6)}`;
  db.prepare(
    'INSERT INTO master_items (id, category_type, code, name, description, is_active) VALUES (?, ?, ?, ?, ?, 1)',
  ).run(id, categoryType, code.trim().toUpperCase(), name.trim(), typeof description === 'string' ? description.trim() : '');
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'master-data',
    action: 'CREATE',
    entityType: 'master_item',
    entityId: id,
    details: `Menambahkan master data ${categoryType}: ${name.trim()}`,
  });
  res.status(201).json({ id, categoryType, code: code.trim().toUpperCase(), name: name.trim(), description: description ?? '', isActive: true });
});

erpCoreRouter.patch('/master-data/items/:id', requireErpAuth, requirePermission('master-data', 'edit'), (req, res) => {
  const { name, description, isActive } = req.body ?? {};
  const db = getDb();
  db.prepare(
    'UPDATE master_items SET name = COALESCE(?, name), description = COALESCE(?, description), is_active = COALESCE(?, is_active) WHERE id = ?',
  ).run(
    typeof name === 'string' ? name.trim() : null,
    typeof description === 'string' ? description.trim() : null,
    typeof isActive === 'boolean' ? (isActive ? 1 : 0) : null,
    req.params.id,
  );
  res.json({ updated: true });
});

erpCoreRouter.delete('/master-data/items/:id', requireErpAuth, requirePermission('master-data', 'delete'), (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM master_items WHERE id = ?').run(req.params.id);
  res.json({ deleted: true });
});

// 9. User Management, Roles & Permissions Matrix
erpCoreRouter.get('/users', requireErpAuth, requirePermission('users', 'view'), (_req, res) => {
  const db = getDb();
  const users = (
    db
      .prepare(
        `SELECT u.id, u.name, u.email, u.employee_id, u.role_id, r.code AS role_code, r.name AS role_name,
                u.department_id, d.name AS department_name, u.division_scope, u.sub_division_scope, u.status, u.created_at
         FROM users u
         JOIN roles r ON u.role_id = r.id
         LEFT JOIN departments d ON u.department_id = d.id
         ORDER BY u.created_at DESC`,
      )
      .all() as Array<{
      id: string;
      name: string;
      email: string;
      employee_id: string;
      role_id: string;
      role_code: ErpRoleCode;
      role_name: string;
      department_id: string | null;
      department_name: string | null;
      division_scope: string | null;
      sub_division_scope: string | null;
      status: 'Aktif' | 'Nonaktif';
      created_at: string;
    }>
  ).map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    employeeId: u.employee_id,
    roleId: u.role_id,
    roleCode: u.role_code,
    roleName: u.role_name,
    departmentId: u.department_id,
    departmentName: u.department_name,
    divisionScope: u.division_scope || 'Semua Bagian',
    subDivisionScope: u.sub_division_scope || 'Seluruh Sub-Bagian',
    status: u.status,
    createdAt: u.created_at,
  }));

  const roles = db
    .prepare(
      `SELECT id, code, name, description FROM roles
       ORDER BY CASE code
         WHEN 'SUPER_ADMIN' THEN 1
         WHEN 'ADMIN' THEN 2
         WHEN 'USER' THEN 3
         WHEN 'VIEWER' THEN 4
         ELSE 5
       END ASC`,
    )
    .all();
  res.json({ users, roles });
});

erpCoreRouter.post('/users', requireErpAuth, requirePermission('users', 'create'), (req: ErpAuthRequest, res) => {
  const { name, email, employeeId, roleId, departmentId, divisionScope, subDivisionScope, password } = req.body ?? {};
  if (typeof name !== 'string' || typeof email !== 'string' || typeof roleId !== 'string' || typeof password !== 'string' || password.length < 6) {
    res.status(400).json({ error: 'Nama, email, role, dan kata sandi minimal 6 karakter wajib diisi.' });
    return;
  }
  const db = getDb();
  const validRole = db.prepare('SELECT id, code FROM roles WHERE id = ?').get(roleId) as
    | { id: string; code: ErpRoleCode }
    | undefined;
  if (!validRole) {
    res.status(400).json({ error: 'Role tidak valid. Tersedia Super Admin, Admin, User, dan Viewer.' });
    return;
  }
  if (validRole.code === 'SUPER_ADMIN' && req.erpUser!.roleCode !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat membuat akun Super Admin.' });
    return;
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail)) {
    res.status(409).json({ error: 'Email sudah digunakan oleh pengguna lain.' });
    return;
  }

  const resolvedDivisionScope =
    validRole.code === 'SUPER_ADMIN'
      ? 'Semua Bagian'
      : typeof divisionScope === 'string' && divisionScope.trim()
        ? divisionScope.trim()
        : validRole.code === 'VIEWER'
          ? 'Semua Bagian'
          : 'Security';
  const resolvedSubScope =
    validRole.code === 'USER'
      ? typeof subDivisionScope === 'string' && subDivisionScope.trim()
        ? subDivisionScope.trim()
        : 'Patroli'
      : 'Seluruh Sub-Bagian';

  const { hash, salt } = hashPassword(password);
  const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO users (id, name, email, employee_id, role_id, department_id, division_scope, sub_division_scope, status, password_hash, password_salt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Aktif', ?, ?)`,
  ).run(
    id,
    name.trim(),
    normalizedEmail,
    typeof employeeId === 'string' ? employeeId.trim() : '',
    roleId,
    departmentId || 'dept-ga',
    resolvedDivisionScope,
    resolvedSubScope,
    hash,
    salt,
  );

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'users',
    action: 'CREATE',
    entityType: 'user',
    entityId: id,
    details: `Menambahkan pengguna ${name.trim()} (${normalizedEmail}) · Bagian: ${resolvedDivisionScope} (${resolvedSubScope})`,
  });
  res.status(201).json({ id });
});

erpCoreRouter.patch('/users/:id', requireErpAuth, requirePermission('users', 'edit'), (req: ErpAuthRequest, res) => {
  const { name, employeeId, roleId, departmentId, divisionScope, subDivisionScope, status } = req.body ?? {};
  const db = getDb();

  const targetUser = db
    .prepare(
      `SELECT u.id, u.status, r.code AS role_code
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ?`,
    )
    .get(req.params.id) as { id: string; status: string; role_code: ErpRoleCode } | undefined;

  if (!targetUser) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }

  let effectiveRoleCode: ErpRoleCode = targetUser.role_code;
  if (typeof roleId === 'string') {
    const nextRole = db.prepare('SELECT id, code FROM roles WHERE id = ?').get(roleId) as
      | { id: string; code: ErpRoleCode }
      | undefined;
    if (!nextRole) {
      res.status(400).json({ error: 'Role tidak valid. Tersedia Super Admin, Admin, User, dan Viewer.' });
      return;
    }
    if ((nextRole.code === 'SUPER_ADMIN' || targetUser.role_code === 'SUPER_ADMIN') && req.erpUser!.roleCode !== 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Hanya Super Admin yang dapat mengubah akun Super Admin.' });
      return;
    }
    effectiveRoleCode = nextRole.code;
  }

  if (
    targetUser.role_code === 'SUPER_ADMIN' &&
    targetUser.status === 'Aktif' &&
    (status === 'Nonaktif' || (typeof roleId === 'string' && roleId !== 'role-super-admin'))
  ) {
    const otherActiveAdmins = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM users u
           JOIN roles r ON u.role_id = r.id
           WHERE r.code = 'SUPER_ADMIN' AND u.status = 'Aktif' AND u.id != ?`,
        )
        .get(targetUser.id) as { c: number }
    ).c;
    if (otherActiveAdmins === 0) {
      res.status(400).json({
        error: 'Tidak dapat menonaktifkan atau menurunkan peran satu-satunya Super Admin aktif.',
      });
      return;
    }
  }

  const nextDivScope =
    effectiveRoleCode === 'SUPER_ADMIN'
      ? 'Semua Bagian'
      : typeof divisionScope === 'string' && divisionScope.trim()
        ? divisionScope.trim()
        : null;
  const nextSubScope =
    effectiveRoleCode === 'SUPER_ADMIN'
      ? 'Seluruh Sub-Bagian'
      : effectiveRoleCode === 'ADMIN'
        ? 'Seluruh Sub-Bagian'
        : typeof subDivisionScope === 'string' && subDivisionScope.trim()
          ? subDivisionScope.trim()
          : null;

  db.prepare(
    `UPDATE users
     SET name = COALESCE(?, name),
         employee_id = COALESCE(?, employee_id),
         role_id = COALESCE(?, role_id),
         department_id = COALESCE(?, department_id),
         division_scope = COALESCE(?, division_scope),
         sub_division_scope = COALESCE(?, sub_division_scope),
         status = COALESCE(?, status),
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(
    typeof name === 'string' ? name.trim() : null,
    typeof employeeId === 'string' ? employeeId.trim() : null,
    typeof roleId === 'string' ? roleId : null,
    typeof departmentId === 'string' ? departmentId : null,
    nextDivScope,
    nextSubScope,
    status === 'Aktif' || status === 'Nonaktif' ? status : null,
    req.params.id,
  );
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'users',
    action: 'UPDATE',
    entityType: 'user',
    entityId: String(req.params.id),
    details: `Memperbarui profil / status / role pengguna`,
  });
  res.json({ updated: true });
});

erpCoreRouter.post('/users/super-admin-recovery-key', requireErpAuth, (req: ErpAuthRequest, res) => {
  if (req.erpUser!.roleCode !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat menerbitkan kode pemulihan darurat.' });
    return;
  }
  const db = getDb();
  const recoveryKey = storeSuperAdminRecoveryKey(db);
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'users',
    action: 'ROTATE_RECOVERY_KEY',
    entityType: 'user',
    entityId: req.erpUser!.sub,
    details: 'Menerbitkan Kode Pemulihan Darurat Super Admin baru',
  });
  res.json({ recoveryKey });
});

erpCoreRouter.get('/users/google-requests', requireErpAuth, requirePermission('users', 'view'), (_req, res) => {
  const db = getDb();
  const requests = (
    db
      .prepare(
        `SELECT g.id, g.name, g.email, g.department_id, d.name AS department_name,
                g.admin_status, g.otp_verified, g.otp_expires_at, g.reviewed_by, g.reviewed_at, g.created_at
         FROM google_account_requests g
         LEFT JOIN departments d ON g.department_id = d.id
         ORDER BY
           CASE g.admin_status WHEN 'Menunggu Persetujuan' THEN 0 WHEN 'Disetujui' THEN 1 ELSE 2 END ASC,
           g.created_at DESC`,
      )
      .all() as Array<{
      id: string;
      name: string;
      email: string;
      department_id: string | null;
      department_name: string | null;
      admin_status: 'Menunggu Persetujuan' | 'Disetujui' | 'Ditolak';
      otp_verified: number;
      otp_expires_at: string | null;
      reviewed_by: string | null;
      reviewed_at: string | null;
      created_at: string;
    }>
  ).map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    departmentId: r.department_id,
    departmentName: r.department_name,
    adminStatus: r.admin_status,
    otpVerified: Boolean(r.otp_verified),
    otpExpiresAt: r.otp_expires_at,
    reviewedBy: r.reviewed_by,
    reviewedAt: r.reviewed_at,
    createdAt: r.created_at,
  }));

  res.json({ requests });
});

erpCoreRouter.post('/users/google-requests/:id/approve', requireErpAuth, requirePermission('users', 'edit'), (req: ErpAuthRequest, res) => {
  const db = getDb();
  const row = db
    .prepare('SELECT id, name, email, otp_verified FROM google_account_requests WHERE id = ?')
    .get(req.params.id) as { id: string; name: string; email: string; otp_verified: number } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Pengajuan Akun Google tidak ditemukan.' });
    return;
  }
  if (row.otp_verified === 1) {
    res.status(409).json({ error: 'Akun Google ini sudah terverifikasi dan aktif.' });
    return;
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  const { hash: otpHash, salt: otpSalt } = hashPassword(otp);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  db.prepare(
    `UPDATE google_account_requests
     SET admin_status = 'Disetujui',
         otp_hash = ?,
         otp_salt = ?,
         otp_expires_at = ?,
         reviewed_by = ?,
         reviewed_at = datetime('now')
     WHERE id = ?`,
  ).run(otpHash, otpSalt, expiresAt, req.erpUser!.name, row.id);

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'users',
    action: 'APPROVE_GOOGLE_REQUEST',
    entityType: 'google_account_request',
    entityId: row.id,
    details: `Menyetujui pengajuan akun Google ${row.email} dan menerbitkan kode OTP 6 digit`,
  });

  res.json({ approved: true, otp, expiresAt, email: row.email, name: row.name });
});

erpCoreRouter.post('/users/google-requests/:id/reject', requireErpAuth, requirePermission('users', 'edit'), (req: ErpAuthRequest, res) => {
  const db = getDb();
  const row = db
    .prepare('SELECT id, email FROM google_account_requests WHERE id = ?')
    .get(req.params.id) as { id: string; email: string } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Pengajuan Akun Google tidak ditemukan.' });
    return;
  }

  db.prepare(
    `UPDATE google_account_requests
     SET admin_status = 'Ditolak',
         otp_hash = NULL,
         otp_salt = NULL,
         otp_expires_at = NULL,
         reviewed_by = ?,
         reviewed_at = datetime('now')
     WHERE id = ?`,
  ).run(req.erpUser!.name, row.id);

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'users',
    action: 'REJECT_GOOGLE_REQUEST',
    entityType: 'google_account_request',
    entityId: row.id,
    details: `Menolak pengajuan akun Google ${row.email}`,
  });

  res.json({ rejected: true });
});

erpCoreRouter.get('/roles/:roleId/permissions', requireErpAuth, requirePermission('users', 'view'), (req, res) => {
  const db = getDb();
  const roleRow = db.prepare('SELECT id, code FROM roles WHERE id = ?').get(String(req.params.roleId)) as
    | { id: string; code: ErpRoleCode }
    | undefined;
  if (!roleRow) {
    res.status(404).json({ error: 'Role tidak ditemukan.' });
    return;
  }
  const rawPerms = getPermissionsForRole(roleRow.id);
  const perms = syncDerivedModulePermissions(roleRow.code, rawPerms);
  res.json({ permissions: perms });
});

erpCoreRouter.put('/roles/:roleId/permissions', requireErpAuth, requirePermission('users', 'edit'), (req: ErpAuthRequest, res) => {
  const { permissions } = req.body ?? {};
  if (!Array.isArray(permissions)) {
    res.status(400).json({ error: 'Daftar izin modul tidak valid.' });
    return;
  }
  const db = getDb();
  const roleRow = db.prepare('SELECT id, code, name FROM roles WHERE id = ?').get(String(req.params.roleId)) as
    | { id: string; code: ErpRoleCode; name: string }
    | undefined;
  if (!roleRow) {
    res.status(404).json({ error: 'Role tidak ditemukan.' });
    return;
  }
  if (roleRow.code === 'SUPER_ADMIN' && req.erpUser!.roleCode !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat mengelola hak akses Super Admin.' });
    return;
  }

  // Merge existing non-matrix system permissions (e.g. reports, users, settings, master-data)
  // so saving the 12-module matrix never wipes system keys
  const existing = getPermissionsForRole(roleRow.id);
  const incomingMap = new Map<string, typeof existing[number]>();
  for (const e of existing) incomingMap.set(e.moduleKey, e);
  for (const p of permissions) {
    if (typeof p?.moduleKey === 'string') {
      incomingMap.set(p.moduleKey, {
        moduleKey: p.moduleKey,
        canView: Boolean(p.canView),
        canCreate: Boolean(p.canCreate),
        canEdit: Boolean(p.canEdit),
        canDelete: Boolean(p.canDelete),
        canApprove: Boolean(p.canApprove),
      });
    }
  }

  const normalized = syncDerivedModulePermissions(roleRow.code, Array.from(incomingMap.values()));

  const stmt = db.prepare(
    `INSERT INTO permissions (id, role_id, module_key, can_view, can_create, can_edit, can_delete, can_approve, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(role_id, module_key) DO UPDATE SET
       can_view = excluded.can_view,
       can_create = excluded.can_create,
       can_edit = excluded.can_edit,
       can_delete = excluded.can_delete,
       can_approve = excluded.can_approve,
       updated_at = datetime('now')`,
  );
  for (const p of normalized) {
    stmt.run(
      `perm-${roleRow.id}-${p.moduleKey}`,
      roleRow.id,
      p.moduleKey,
      p.canView ? 1 : 0,
      p.canCreate ? 1 : 0,
      p.canEdit ? 1 : 0,
      p.canDelete ? 1 : 0,
      p.canApprove ? 1 : 0,
    );
  }
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'users',
    action: 'UPDATE_PERMISSIONS',
    entityType: 'role',
    entityId: roleRow.id,
    details: `Memperbarui matriks hak akses role ${roleRow.name}`,
  });
  res.json({ updated: true, permissions: normalized });
});

// 10. Settings, Dashboard Access Rules & Activity Logs
erpCoreRouter.get('/dashboard-access-rules', requireErpAuth, (_req, res) => {
  const db = getDb();
  res.json({ rules: readDashboardAccessRules(db) });
});

erpCoreRouter.put('/dashboard-access-rules', requireErpAuth, (req: ErpAuthRequest, res) => {
  if (req.erpUser!.roleCode !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat mengubah aturan hak akses sub-menu Dashboard.' });
    return;
  }
  const rawRules = req.body?.rules ?? req.body;
  const normalized = normalizeDashboardAccessRules(rawRules);
  const db = getDb();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ('dashboardAccessRules', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  ).run(JSON.stringify(normalized));

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'settings',
    action: 'UPDATE_DASHBOARD_ACCESS_RULES',
    entityType: 'dashboard_access_rules',
    entityId: 'dashboardAccessRules',
    details: 'Super Admin memperbarui aturan hak akses sub-menu Dashboard (Role & Bagian)',
  });

  res.json({ updated: true, rules: normalized });
});

erpCoreRouter.get('/settings', requireErpAuth, (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{ key: string; value: string }>;
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({ settings });
});

erpCoreRouter.patch('/settings', requireErpAuth, requirePermission('settings', 'edit'), (req: ErpAuthRequest, res) => {
  const db = getDb();
  const allowedKeys = ['companyName', 'divisionName', 'hospitalAddress', 'city', 'approvalTitle', 'approverName'];
  const upsert = db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  );
  for (const k of allowedKeys) {
    if (typeof req.body?.[k] === 'string') {
      upsert.run(k, req.body[k].trim());
    }
  }
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'settings',
    action: 'UPDATE',
    entityType: 'settings',
    entityId: 'app',
    details: 'Memperbarui pengaturan organisasi & profil laporan',
  });
  res.json({ updated: true });
});

erpCoreRouter.get('/activity-logs', requireErpAuth, (req, res) => {
  const db = getDb();
  const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 50));
  const rows = (
    db.prepare('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT ?').all(limit) as Array<{
      id: string;
      user_id: string;
      user_name: string;
      user_role: string;
      module_key: string;
      action: string;
      entity_type: string;
      entity_id: string;
      details: string;
      created_at: string;
    }>
  ).map((r) => ({
    id: r.id,
    userId: r.user_id,
    userName: r.user_name,
    userRole: r.user_role,
    moduleKey: r.module_key,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    details: r.details,
    createdAt: r.created_at,
  }));
  res.json({ logs: rows });
});

// 10b. Ceklist Transport Hygiene (Terintegrasi antara Operational Checklist & Modul Hygiene)
erpCoreRouter.get('/vehicle-hygiene', requireErpAuth, (req, res) => {
  const db = getDb();
  const monthParam =
    typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : '';
  const logDate =
    typeof req.query.logDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.logDate)
      ? req.query.logDate
      : getLocalIsoDate(new Date());
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const plateNumber = typeof req.query.plateNumber === 'string' ? req.query.plateNumber : '';

  const rows = (
    (monthParam
      ? db
          .prepare('SELECT * FROM vehicle_hygiene_logs WHERE log_date LIKE ? ORDER BY log_date ASC, updated_at DESC')
          .all(`${monthParam}-%`)
      : db
          .prepare('SELECT * FROM vehicle_hygiene_logs WHERE log_date = ? ORDER BY updated_at DESC')
          .all(logDate)) as Array<{
      id: string;
      log_date: string;
      vehicle_category: VehicleHygieneCategory;
      plate_number: string;
      vehicle_brand: string;
      manufacture_year: string;
      month_label: string;
      shift: VehicleHygieneShift;
      items_json: string;
      photo_attachment_id: string | null;
      photo_name: string;
      signature_data: string;
      driver_paraf: string;
      staff_ga_name: string;
      staff_ga_signature_data: string;
      notes: string;
      pic_name: string;
      updated_at: string;
    }>
  )
    .filter((r) => {
      if (category && r.vehicle_category !== category) return false;
      if (plateNumber && r.plate_number !== plateNumber) return false;
      return true;
    })
    .map((r) => {
      let items = [];
      try {
        const parsed = JSON.parse(r.items_json || '[]');
        if (Array.isArray(parsed)) items = parsed;
      } catch {
        items = [];
      }
      return {
        id: r.id,
        logDate: r.log_date,
        vehicleCategory: r.vehicle_category,
        plateNumber: r.plate_number,
        vehicleBrand: r.vehicle_brand,
        manufactureYear: r.manufacture_year,
        monthLabel: r.month_label,
        shift: r.shift,
        items,
        photoAttachmentId: r.photo_attachment_id,
        photoName: r.photo_name,
        signatureData: r.signature_data,
        driverParaf: r.driver_paraf || '',
        staffGaName: r.staff_ga_name || '',
        staffGaSignatureData: r.staff_ga_signature_data || '',
        notes: r.notes || '',
        picName: r.pic_name,
        updatedAt: r.updated_at,
      };
    });

  res.json({ logs: rows });
});

erpCoreRouter.put('/vehicle-hygiene', requireErpAuth, (req: ErpAuthRequest, res) => {
  const {
    logDate,
    vehicleCategory,
    plateNumber,
    vehicleBrand,
    manufactureYear,
    monthLabel,
    shift,
    items,
    photoAttachmentId,
    photoName,
    signatureData,
    driverParaf,
    staffGaName,
    staffGaSignatureData,
    picName,
    notes,
  } = req.body ?? {};

  const validCategory: VehicleHygieneCategory | null =
    vehicleCategory === 'Motor' || vehicleCategory === 'Mobil' || vehicleCategory === 'Ambulance'
      ? vehicleCategory
      : null;
  const validShift: VehicleHygieneShift | null = shift === 'P' || shift === 'S' || shift === 'M' ? shift : null;
  if (!validCategory || !validShift || typeof plateNumber !== 'string' || !plateNumber.trim()) {
    res.status(400).json({ error: 'Kategori kendaraan, nomor polisi, dan shift (P/S/M) wajib valid.' });
    return;
  }

  const targetDate =
    typeof logDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(logDate) ? logDate : getLocalIsoDate(new Date());
  const todayStr = getLocalIsoDate(new Date());
  if (targetDate < todayStr) {
    res.status(403).json({ error: `Tanggal ${targetDate} sudah terlewat dan terkunci.` });
    return;
  }

  const db = getDb();
  let verifiedAttachmentId: string | null = null;
  let verifiedPhotoName = '';
  if (typeof photoAttachmentId === 'string' && photoAttachmentId.trim()) {
    const attRow = db
      .prepare('SELECT id, file_name, mime_type, file_size FROM attachments WHERE id = ?')
      .get(photoAttachmentId.trim()) as { id: string; file_name: string; mime_type: string; file_size: number } | undefined;
    if (!attRow || !SAFE_IMAGE_MIMES.has(attRow.mime_type.toLowerCase())) {
      res.status(400).json({ error: 'Bukti foto kebersihan kendaraan harus berupa gambar valid (PNG, JPG, WEBP).' });
      return;
    }
    if (attRow.file_size > 2_097_152) {
      res.status(413).json({ error: 'Ukuran foto kebersihan kendaraan maksimal 2 MB.' });
      return;
    }
    verifiedAttachmentId = attRow.id;
    verifiedPhotoName = typeof photoName === 'string' && photoName.trim() ? photoName.trim().slice(0, 140) : attRow.file_name;
  }

  const cleanItems = Array.isArray(items)
    ? items.slice(0, 120).map((it) => {
        const status =
          it?.status === 'B' || it?.status === 'R' || it?.status === 'T/A'
            ? (it.status as 'B' | 'R' | 'T/A')
            : it?.checked
              ? ('B' as const)
              : undefined;
        const findingNote = typeof it?.findingNote === 'string' ? it.findingNote.trim().slice(0, 300) : '';
        const findingPhotoId = typeof it?.findingPhotoId === 'string' ? it.findingPhotoId.trim().slice(0, 120) : '';
        const findingPhotoName = typeof it?.findingPhotoName === 'string' ? it.findingPhotoName.trim().slice(0, 160) : '';
        return {
          key: String(it?.key || '').slice(0, 80),
          section: String(it?.section || '').slice(0, 80),
          label: String(it?.label || '').slice(0, 180),
          checked: status ? status === 'B' : Boolean(it?.checked),
          ...(status ? { status } : {}),
          ...(findingNote ? { findingNote } : {}),
          ...(findingPhotoId ? { findingPhotoId } : {}),
          ...(findingPhotoName ? { findingPhotoName } : {}),
        };
      })
    : [];
  const cleanSig =
    typeof signatureData === 'string' && signatureData.startsWith('data:image/png;base64,') && signatureData.length <= 600_000
      ? signatureData
      : '';
  const cleanStaffGaSig =
    typeof staffGaSignatureData === 'string' &&
    staffGaSignatureData.startsWith('data:image/png;base64,') &&
    staffGaSignatureData.length <= 600_000
      ? staffGaSignatureData
      : '';
  const cleanDriverParaf = typeof driverParaf === 'string' ? driverParaf.trim().slice(0, 80) : '';
  const cleanStaffGaName = typeof staffGaName === 'string' ? staffGaName.trim().slice(0, 80) : '';
  const cleanNotes = typeof notes === 'string' ? notes.trim().slice(0, 500) : '';
  const resolvedPicName =
    typeof picName === 'string' && picName.trim()
      ? picName.trim().slice(0, 80)
      : cleanDriverParaf || req.erpUser!.name;

  const existing = db
    .prepare(
      `SELECT id FROM vehicle_hygiene_logs WHERE log_date = ? AND vehicle_category = ? AND plate_number = ? AND shift = ?`,
    )
    .get(targetDate, validCategory, plateNumber.trim(), validShift) as { id: string } | undefined;

  const id = existing?.id ?? `vhyg-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO vehicle_hygiene_logs
      (id, log_date, vehicle_category, plate_number, vehicle_brand, manufacture_year, month_label, shift, items_json, photo_attachment_id, photo_name, signature_data, driver_paraf, staff_ga_name, staff_ga_signature_data, notes, pic_name, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(log_date, vehicle_category, plate_number, shift) DO UPDATE SET
       vehicle_brand = excluded.vehicle_brand,
       manufacture_year = excluded.manufacture_year,
       month_label = excluded.month_label,
       items_json = excluded.items_json,
       photo_attachment_id = COALESCE(excluded.photo_attachment_id, vehicle_hygiene_logs.photo_attachment_id),
       photo_name = CASE WHEN excluded.photo_attachment_id IS NOT NULL THEN excluded.photo_name ELSE vehicle_hygiene_logs.photo_name END,
       signature_data = CASE WHEN LENGTH(excluded.signature_data) > 0 THEN excluded.signature_data ELSE vehicle_hygiene_logs.signature_data END,
       driver_paraf = CASE WHEN LENGTH(excluded.driver_paraf) > 0 THEN excluded.driver_paraf ELSE vehicle_hygiene_logs.driver_paraf END,
       staff_ga_name = CASE WHEN LENGTH(excluded.staff_ga_name) > 0 THEN excluded.staff_ga_name ELSE vehicle_hygiene_logs.staff_ga_name END,
       staff_ga_signature_data = CASE WHEN LENGTH(excluded.staff_ga_signature_data) > 0 THEN excluded.staff_ga_signature_data ELSE vehicle_hygiene_logs.staff_ga_signature_data END,
       notes = excluded.notes,
       pic_name = excluded.pic_name,
       updated_at = datetime('now')`,
  ).run(
    id,
    targetDate,
    validCategory,
    plateNumber.trim(),
    typeof vehicleBrand === 'string' ? vehicleBrand.trim().slice(0, 80) : '',
    typeof manufactureYear === 'string' ? manufactureYear.trim().slice(0, 20) : '',
    typeof monthLabel === 'string' ? monthLabel.trim().slice(0, 30) : '',
    validShift,
    JSON.stringify(cleanItems),
    verifiedAttachmentId,
    verifiedPhotoName,
    cleanSig,
    cleanDriverParaf,
    cleanStaffGaName,
    cleanStaffGaSig,
    cleanNotes,
    resolvedPicName,
  );

  if (verifiedAttachmentId) {
    db.prepare('UPDATE attachments SET entity_id = ? WHERE id = ?').run(id, verifiedAttachmentId);
  }

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'hygiene',
    action: 'SAVE_VEHICLE_HYGIENE',
    entityType: 'vehicle_hygiene',
    entityId: `${plateNumber.trim()}-${validShift}`,
    details: `Simpan ceklis kebersihan ${validCategory} ${plateNumber.trim()} shift ${validShift} (${targetDate})`,
  });

  res.json({ id, saved: true });
});

// 10b-2. Ceklist Kendaraan Operasional & Ambulance 3 Shift (Terintegrasi Dashboard Daily & Driver & Transport)
erpCoreRouter.get('/fleet-operational-checklists', requireErpAuth, (req, res) => {
  const db = getDb();
  const monthParam =
    typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : '';
  const logDate =
    typeof req.query.logDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.logDate)
      ? req.query.logDate
      : getLocalIsoDate(new Date());
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const plateNumber = typeof req.query.plateNumber === 'string' ? req.query.plateNumber : '';

  const rows = (
    (monthParam
      ? db
          .prepare('SELECT * FROM fleet_operational_logs WHERE log_date LIKE ? ORDER BY log_date ASC, updated_at DESC')
          .all(`${monthParam}-%`)
      : db
          .prepare('SELECT * FROM fleet_operational_logs WHERE log_date = ? ORDER BY updated_at DESC')
          .all(logDate)) as Array<{
      id: string;
      log_date: string;
      vehicle_category: VehicleHygieneCategory;
      plate_number: string;
      vehicle_brand: string;
      manufacture_year: string;
      month_label: string;
      shift: VehicleHygieneShift;
      items_json: string;
      driver_paraf: string;
      staff_ga_paraf: string;
      staff_ga_signature_data: string;
      igd_paraf: string;
      pic_name: string;
      signature_data: string;
      notes: string;
      photo_attachments_json: string;
      updated_at: string;
    }>
  )
    .filter((r) => {
      if (category && r.vehicle_category !== category) return false;
      if (plateNumber && r.plate_number !== plateNumber) return false;
      return true;
    })
    .map((r) => {
      let items = [];
      try {
        const parsed = JSON.parse(r.items_json || '[]');
        if (Array.isArray(parsed)) items = parsed;
      } catch {
        items = [];
      }
      let photoAttachments: Array<{ attachmentId: string; fileName: string }> = [];
      try {
        const parsedPhotos = JSON.parse(r.photo_attachments_json || '[]');
        if (Array.isArray(parsedPhotos)) {
          photoAttachments = parsedPhotos
            .filter(
              (p): p is { attachmentId: string; fileName: string } =>
                Boolean(p && typeof p.attachmentId === 'string' && p.attachmentId.trim()),
            )
            .slice(0, 2)
            .map((p) => ({
              attachmentId: p.attachmentId.trim(),
              fileName: typeof p.fileName === 'string' ? p.fileName.trim() : 'Lampiran Foto',
            }));
        }
      } catch {
        photoAttachments = [];
      }
      return {
        id: r.id,
        logDate: r.log_date,
        vehicleCategory: r.vehicle_category,
        plateNumber: r.plate_number,
        vehicleBrand: r.vehicle_brand,
        manufactureYear: r.manufacture_year,
        monthLabel: r.month_label,
        shift: r.shift,
        items,
        driverParaf: r.driver_paraf,
        staffGaParaf: r.staff_ga_paraf,
        staffGaSignatureData: r.staff_ga_signature_data || '',
        igdParaf: r.igd_paraf,
        picName: r.pic_name,
        signatureData: r.signature_data,
        notes: r.notes,
        photoAttachments,
        updatedAt: r.updated_at,
      };
    });

  res.json({ logs: rows });
});

// 10b-3. Public Read-Only Barcode/QR Vehicle Operational & Hygiene Checklist Viewer (Tanpa Login)
erpCoreRouter.get('/public/vehicle-checklist', (req, res) => {
  const db = getDb();
  const rawPlate = typeof req.query.plate === 'string' ? req.query.plate.trim().slice(0, 48) : '';
  const rawBarcode =
    typeof req.query.barcode === 'string' ? req.query.barcode.trim().slice(0, 64) : '';
  const rawCat = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const validCategory: VehicleHygieneCategory | '' =
    rawCat === 'Motor' || rawCat === 'Mobil' || rawCat === 'Ambulance' ? rawCat : '';
  const targetDate =
    typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : getLocalIsoDate(new Date());

  const allUnits = [
    ...FLEET_HYGIENE_UNITS.Mobil,
    ...FLEET_HYGIENE_UNITS.Ambulance,
    ...FLEET_HYGIENE_UNITS.Motor,
  ];

  const normalizedPlate = rawPlate.toUpperCase();
  const normalizedBarcode = rawBarcode.toUpperCase();
  const compactToken = (val: string) => val.replace(/[^A-Z0-9]/g, '');
  const matchedUnit =
    (normalizedBarcode
      ? allUnits.find(
          (u) =>
            u.barcodeId.toUpperCase() === normalizedBarcode ||
            compactToken(u.barcodeId.toUpperCase()) === compactToken(normalizedBarcode) ||
            u.plateNumber.toUpperCase() === normalizedBarcode ||
            compactToken(u.plateNumber.toUpperCase()) === compactToken(normalizedBarcode),
        )
      : undefined) ??
    (normalizedPlate
      ? allUnits.find(
          (u) =>
            u.plateNumber.toUpperCase() === normalizedPlate ||
            u.barcodeId.toUpperCase() === normalizedPlate ||
            compactToken(u.plateNumber.toUpperCase()) === compactToken(normalizedPlate),
        )
      : undefined) ??
    (validCategory ? allUnits.find((u) => u.category === validCategory) : undefined) ??
    allUnits[0];

  const resolvedPlate = matchedUnit ? matchedUnit.plateNumber : rawPlate;
  const resolvedCategory: VehicleHygieneCategory = matchedUnit
    ? matchedUnit.category
    : validCategory || 'Mobil';

  const opsRows = (
    db
      .prepare(
        `SELECT id, log_date, vehicle_category, plate_number, vehicle_brand, manufacture_year, month_label, shift,
                items_json, driver_paraf, staff_ga_paraf, staff_ga_signature_data, igd_paraf, pic_name, signature_data,
                notes, photo_attachments_json, updated_at
         FROM fleet_operational_logs
         WHERE log_date = ? AND UPPER(plate_number) = UPPER(?)
         ORDER BY updated_at DESC`,
      )
      .all(targetDate, resolvedPlate) as Array<Record<string, unknown>>
  ).map((r) => {
    let items: Array<Record<string, unknown>> = [];
    try {
      const parsed = JSON.parse(String(r.items_json || '[]'));
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      items = [];
    }
    let photoAttachments: Array<{ attachmentId: string; fileName: string }> = [];
    try {
      const parsedPhotos = JSON.parse(String(r.photo_attachments_json || '[]'));
      if (Array.isArray(parsedPhotos)) {
        photoAttachments = parsedPhotos
          .filter(
            (p): p is { attachmentId: string; fileName: string } =>
              Boolean(p && typeof p.attachmentId === 'string' && p.attachmentId.trim()),
          )
          .slice(0, 4)
          .map((p) => ({
            attachmentId: p.attachmentId.trim(),
            fileName: typeof p.fileName === 'string' ? p.fileName.trim() : 'Lampiran Foto',
          }));
      }
    } catch {
      photoAttachments = [];
    }
    return {
      id: String(r.id),
      logDate: String(r.log_date),
      vehicleCategory: String(r.vehicle_category) as VehicleHygieneCategory,
      plateNumber: String(r.plate_number),
      vehicleBrand: String(r.vehicle_brand || ''),
      manufactureYear: String(r.manufacture_year || ''),
      monthLabel: String(r.month_label || ''),
      shift: String(r.shift) as VehicleHygieneShift,
      items,
      driverParaf: String(r.driver_paraf || ''),
      staffGaParaf: String(r.staff_ga_paraf || ''),
      staffGaSignatureData: String(r.staff_ga_signature_data || ''),
      igdParaf: String(r.igd_paraf || ''),
      picName: String(r.pic_name || ''),
      signatureData: String(r.signature_data || ''),
      notes: String(r.notes || ''),
      photoAttachments,
      updatedAt: String(r.updated_at || ''),
    };
  });

  const hygRows = (
    db
      .prepare(
        `SELECT id, log_date, vehicle_category, plate_number, vehicle_brand, manufacture_year, month_label, shift,
                items_json, photo_attachment_id, photo_name, signature_data, driver_paraf, staff_ga_name,
                staff_ga_signature_data, notes, pic_name, updated_at
         FROM vehicle_hygiene_logs
         WHERE log_date = ? AND UPPER(plate_number) = UPPER(?)
         ORDER BY updated_at DESC`,
      )
      .all(targetDate, resolvedPlate) as Array<Record<string, unknown>>
  ).map((r) => {
    let items: Array<Record<string, unknown>> = [];
    try {
      const parsed = JSON.parse(String(r.items_json || '[]'));
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      items = [];
    }
    return {
      id: String(r.id),
      logDate: String(r.log_date),
      vehicleCategory: String(r.vehicle_category) as VehicleHygieneCategory,
      plateNumber: String(r.plate_number),
      vehicleBrand: String(r.vehicle_brand || ''),
      manufactureYear: String(r.manufacture_year || ''),
      monthLabel: String(r.month_label || ''),
      shift: String(r.shift) as VehicleHygieneShift,
      items,
      photoAttachmentId: r.photo_attachment_id ? String(r.photo_attachment_id) : null,
      photoName: String(r.photo_name || ''),
      signatureData: String(r.signature_data || ''),
      driverParaf: String(r.driver_paraf || ''),
      staffGaName: String(r.staff_ga_name || ''),
      staffGaSignatureData: String(r.staff_ga_signature_data || ''),
      notes: String(r.notes || ''),
      picName: String(r.pic_name || ''),
      updatedAt: String(r.updated_at || ''),
    };
  });

  // Collect only attachment IDs explicitly referenced by the returned vehicle checklist logs
  const allowedAttachmentIds = new Set<string>();
  for (const log of opsRows) {
    for (const p of log.photoAttachments) {
      if (p.attachmentId) allowedAttachmentIds.add(p.attachmentId);
    }
    for (const it of log.items) {
      if (typeof it?.findingPhotoId === 'string' && it.findingPhotoId.trim()) {
        allowedAttachmentIds.add(it.findingPhotoId.trim());
      }
    }
  }
  for (const log of hygRows) {
    if (log.photoAttachmentId) allowedAttachmentIds.add(log.photoAttachmentId);
    for (const it of log.items) {
      if (typeof it?.findingPhotoId === 'string' && it.findingPhotoId.trim()) {
        allowedAttachmentIds.add(it.findingPhotoId.trim());
      }
    }
  }

  const photoPreviews: Record<string, string> = {};
  if (allowedAttachmentIds.size > 0) {
    const stmt = db.prepare('SELECT id, mime_type, data_base64 FROM attachments WHERE id = ?');
    for (const attId of allowedAttachmentIds) {
      const att = stmt.get(attId) as { id: string; mime_type: string; data_base64: string } | undefined;
      if (att && SAFE_IMAGE_MIMES.has(att.mime_type.toLowerCase()) && att.data_base64) {
        photoPreviews[att.id] = `data:${att.mime_type};base64,${att.data_base64}`;
      }
    }
  }

  const recentDatesRows = db
    .prepare(
      `SELECT DISTINCT log_date FROM (
         SELECT log_date FROM fleet_operational_logs WHERE UPPER(plate_number) = UPPER(?)
         UNION
         SELECT log_date FROM vehicle_hygiene_logs WHERE UPPER(plate_number) = UPPER(?)
       ) ORDER BY log_date DESC LIMIT 14`,
    )
    .all(resolvedPlate, resolvedPlate) as Array<{ log_date: string }>;

  res.json({
    logDate: targetDate,
    selectedUnit: matchedUnit ?? {
      plateNumber: resolvedPlate,
      brandModel: resolvedCategory,
      year: '-',
      category: resolvedCategory,
      barcodeId: `MHKN-OPS-${resolvedPlate.replace(/[^A-Z0-9]+/gi, '-')}`,
    },
    units: allUnits,
    recentDates: recentDatesRows.map((d) => d.log_date),
    operationalLogs: opsRows,
    hygieneLogs: hygRows,
    photoPreviews,
  });
});

erpCoreRouter.put('/fleet-operational-checklists', requireErpAuth, (req: ErpAuthRequest, res) => {
  const {
    logDate,
    vehicleCategory,
    plateNumber,
    vehicleBrand,
    manufactureYear,
    monthLabel,
    shift,
    items,
    driverParaf,
    staffGaParaf,
    staffGaSignatureData,
    igdParaf,
    picName,
    signatureData,
    notes,
    photoAttachments,
  } = req.body ?? {};

  const validCategory: VehicleHygieneCategory | null =
    vehicleCategory === 'Motor' || vehicleCategory === 'Mobil' || vehicleCategory === 'Ambulance'
      ? vehicleCategory
      : null;
  const validShift: VehicleHygieneShift | null = shift === 'P' || shift === 'S' || shift === 'M' ? shift : null;
  if (!validCategory || !validShift || typeof plateNumber !== 'string' || !plateNumber.trim()) {
    res.status(400).json({ error: 'Kategori kendaraan, nomor polisi, dan shift (P/S/M) wajib valid.' });
    return;
  }

  const targetDate =
    typeof logDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(logDate) ? logDate : getLocalIsoDate(new Date());
  const todayStr = getLocalIsoDate(new Date());
  if (targetDate < todayStr) {
    res.status(403).json({ error: `Tanggal ${targetDate} sudah terlewat dan terkunci.` });
    return;
  }

  const cleanItems = Array.isArray(items)
    ? items.slice(0, 120).map((it) => {
        const status =
          it?.status === 'B' || it?.status === 'R' || it?.status === 'T/A'
            ? (it.status as 'B' | 'R' | 'T/A')
            : it?.checked
              ? ('B' as const)
              : undefined;
        const findingNote = typeof it?.findingNote === 'string' ? it.findingNote.trim().slice(0, 300) : '';
        const findingPhotoId = typeof it?.findingPhotoId === 'string' ? it.findingPhotoId.trim().slice(0, 120) : '';
        const findingPhotoName = typeof it?.findingPhotoName === 'string' ? it.findingPhotoName.trim().slice(0, 160) : '';
        return {
          key: String(it?.key || '').slice(0, 80),
          section: String(it?.section || '').slice(0, 80),
          label: String(it?.label || '').slice(0, 180),
          checked: status ? status === 'B' : Boolean(it?.checked),
          ...(status ? { status } : {}),
          ...(findingNote ? { findingNote } : {}),
          ...(findingPhotoId ? { findingPhotoId } : {}),
          ...(findingPhotoName ? { findingPhotoName } : {}),
        };
      })
    : [];
  const cleanSig =
    typeof signatureData === 'string' && signatureData.startsWith('data:image/png;base64,') && signatureData.length <= 600_000
      ? signatureData
      : '';
  const cleanStaffGaSig =
    typeof staffGaSignatureData === 'string' &&
    staffGaSignatureData.startsWith('data:image/png;base64,') &&
    staffGaSignatureData.length <= 600_000
      ? staffGaSignatureData
      : '';
  const cleanPhotos = Array.isArray(photoAttachments)
    ? photoAttachments
        .filter(
          (p): p is { attachmentId: string; fileName?: string } =>
            Boolean(p && typeof p.attachmentId === 'string' && p.attachmentId.trim()),
        )
        .slice(0, 2)
        .map((p) => ({
          attachmentId: p.attachmentId.trim().slice(0, 120),
          fileName: typeof p.fileName === 'string' ? p.fileName.trim().slice(0, 180) : 'Lampiran Foto',
        }))
    : [];

  const db = getDb();
  const existing = db
    .prepare(
      `SELECT id FROM fleet_operational_logs WHERE log_date = ? AND vehicle_category = ? AND plate_number = ? AND shift = ?`,
    )
    .get(targetDate, validCategory, plateNumber.trim(), validShift) as { id: string } | undefined;
  const id = existing?.id ?? `fops-${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(
    `INSERT INTO fleet_operational_logs
      (id, log_date, vehicle_category, plate_number, vehicle_brand, manufacture_year, month_label, shift, items_json, driver_paraf, staff_ga_paraf, staff_ga_signature_data, igd_paraf, pic_name, signature_data, notes, photo_attachments_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(log_date, vehicle_category, plate_number, shift) DO UPDATE SET
       vehicle_brand = excluded.vehicle_brand,
       manufacture_year = excluded.manufacture_year,
       month_label = excluded.month_label,
       items_json = excluded.items_json,
       driver_paraf = CASE WHEN LENGTH(excluded.driver_paraf) > 0 THEN excluded.driver_paraf ELSE fleet_operational_logs.driver_paraf END,
       staff_ga_paraf = CASE WHEN LENGTH(excluded.staff_ga_paraf) > 0 THEN excluded.staff_ga_paraf ELSE fleet_operational_logs.staff_ga_paraf END,
       staff_ga_signature_data = CASE WHEN LENGTH(excluded.staff_ga_signature_data) > 0 THEN excluded.staff_ga_signature_data ELSE fleet_operational_logs.staff_ga_signature_data END,
       igd_paraf = CASE WHEN LENGTH(excluded.igd_paraf) > 0 THEN excluded.igd_paraf ELSE fleet_operational_logs.igd_paraf END,
       pic_name = excluded.pic_name,
       signature_data = CASE WHEN LENGTH(excluded.signature_data) > 0 THEN excluded.signature_data ELSE fleet_operational_logs.signature_data END,
       notes = excluded.notes,
       photo_attachments_json = excluded.photo_attachments_json,
       updated_at = datetime('now')`,
  ).run(
    id,
    targetDate,
    validCategory,
    plateNumber.trim(),
    typeof vehicleBrand === 'string' ? vehicleBrand.trim().slice(0, 80) : '',
    typeof manufactureYear === 'string' ? manufactureYear.trim().slice(0, 20) : '',
    typeof monthLabel === 'string' ? monthLabel.trim().slice(0, 30) : '',
    validShift,
    JSON.stringify(cleanItems),
    typeof driverParaf === 'string' ? driverParaf.trim().slice(0, 80) : '',
    typeof staffGaParaf === 'string' ? staffGaParaf.trim().slice(0, 80) : '',
    cleanStaffGaSig,
    typeof igdParaf === 'string' ? igdParaf.trim().slice(0, 80) : '',
    typeof picName === 'string' && picName.trim() ? picName.trim().slice(0, 80) : req.erpUser!.name,
    cleanSig,
    typeof notes === 'string' ? notes.trim().slice(0, 500) : '',
    JSON.stringify(cleanPhotos),
  );

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'fleet',
    action: 'SAVE_FLEET_OPERATIONAL_CHECKLIST',
    entityType: 'fleet_operational',
    entityId: `${plateNumber.trim()}-${validShift}`,
    details: `Simpan ceklis operasional ${validCategory} ${plateNumber.trim()} shift ${validShift} (${targetDate})`,
  });

  res.json({ id, saved: true });
});

// 10c. Hygiene Monitoring (Sabun & Sanitizer, Tisu, Pro Bin, Pro Mat, Periodik, Coating)
const VALID_HYG_CATS = new Set<HygieneCategoryKey>([
  'sabun-sanitizer',
  'tisu',
  'pro-bin',
  'pro-mat',
  'kebersihan-periodik',
  'coating-kristal',
]);

erpCoreRouter.get('/hygiene-monitoring', requireErpAuth, (req, res) => {
  const db = getDb();
  const cat = typeof req.query.category === 'string' ? req.query.category : '';
  const items = (
    db
      .prepare('SELECT * FROM hygiene_dispenser_items ORDER BY code ASC')
      .all() as Array<{
      id: string;
      category_key: HygieneCategoryKey;
      code: string;
      area: string;
      product_type: string;
      vendor: string;
      status_isi: 'Terisi Baik' | 'Hampir Habis' | 'Perlu Isi Ulang';
      stock_qty: number;
      stock_unit: string;
      min_stock: number;
      last_checked_at: string;
      officer_name: string;
      notes: string;
      updated_at: string;
    }>
  )
    .filter((i) => (!cat || i.category_key === cat))
    .map((i) => ({
      id: i.id,
      categoryKey: i.category_key,
      code: i.code,
      area: i.area,
      productType: i.product_type,
      vendor: i.vendor,
      statusIsi: i.status_isi,
      stockQty: i.stock_qty,
      stockUnit: i.stock_unit,
      minStock: i.min_stock,
      lastCheckedAt: i.last_checked_at,
      officerName: i.officer_name,
      notes: i.notes,
      updatedAt: i.updated_at,
    }));

  const logs = (
    db
      .prepare('SELECT * FROM hygiene_refill_logs ORDER BY refill_date DESC, refill_time DESC, created_at DESC LIMIT 120')
      .all() as Array<{
      id: string;
      item_id: string;
      category_key: HygieneCategoryKey;
      refill_date: string;
      refill_time: string;
      area: string;
      product_type: string;
      vendor: string;
      qty_added: number;
      unit: string;
      officer_name: string;
      notes: string;
      created_at: string;
    }>
  )
    .filter((l) => (!cat || l.category_key === cat))
    .map((l) => ({
      id: l.id,
      itemId: l.item_id,
      categoryKey: l.category_key,
      refillDate: l.refill_date,
      refillTime: l.refill_time,
      area: l.area,
      productType: l.product_type,
      vendor: l.vendor,
      qtyAdded: l.qty_added,
      unit: l.unit,
      officerName: l.officer_name,
      notes: l.notes,
      createdAt: l.created_at,
    }));

  res.json({ items, refillLogs: logs });
});

erpCoreRouter.post('/hygiene-monitoring', requireErpAuth, (req: ErpAuthRequest, res) => {
  const { categoryKey, area, productType, vendor, statusIsi, stockQty, stockUnit, minStock, officerName, notes } = req.body ?? {};
  if (!VALID_HYG_CATS.has(categoryKey)) {
    res.status(400).json({ error: 'Kategori Hygiene tidak valid.' });
    return;
  }
  if (typeof area !== 'string' || !area.trim() || typeof productType !== 'string' || !productType.trim()) {
    res.status(400).json({ error: 'Lokasi/Area dan Jenis Produk wajib diisi.' });
    return;
  }
  const db = getDb();
  const id = `hyg-${crypto.randomUUID().slice(0, 8)}`;
  const prefix =
    categoryKey === 'sabun-sanitizer'
      ? 'SBN'
      : categoryKey === 'tisu'
        ? 'TIS'
        : categoryKey === 'pro-bin'
          ? 'PBN'
          : categoryKey === 'pro-mat'
            ? 'PMT'
            : categoryKey === 'kebersihan-periodik'
              ? 'PRD'
              : 'CTG';
  const code = `${prefix}-${String(crypto.randomInt(100, 999))}`;
  const validStatus =
    statusIsi === 'Hampir Habis' || statusIsi === 'Perlu Isi Ulang' ? statusIsi : 'Terisi Baik';
  const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
  db.prepare(
    `INSERT INTO hygiene_dispenser_items
      (id, category_key, code, area, product_type, vendor, status_isi, stock_qty, stock_unit, min_stock, last_checked_at, officer_name, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    categoryKey,
    code,
    area.trim().slice(0, 120),
    productType.trim().slice(0, 100),
    typeof vendor === 'string' && vendor.trim() ? vendor.trim().slice(0, 80) : 'Hoffman',
    validStatus,
    Math.max(0, Number(stockQty) || 0),
    typeof stockUnit === 'string' && stockUnit.trim() ? stockUnit.trim().slice(0, 40) : 'Unit',
    Math.max(0, Number(minStock) || 2),
    nowStr,
    typeof officerName === 'string' && officerName.trim() ? officerName.trim() : req.erpUser!.name,
    typeof notes === 'string' ? notes.trim() : '',
  );
  res.status(201).json({ id, code });
});

erpCoreRouter.patch('/hygiene-monitoring/:id', requireErpAuth, (req: ErpAuthRequest, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM hygiene_dispenser_items WHERE id = ?').get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Titik pengecekan Hygiene tidak ditemukan.' });
    return;
  }
  const { statusIsi, stockQty, officerName, notes } = req.body ?? {};
  const validStatus =
    statusIsi === 'Terisi Baik' || statusIsi === 'Hampir Habis' || statusIsi === 'Perlu Isi Ulang'
      ? statusIsi
      : null;
  const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
  db.prepare(
    `UPDATE hygiene_dispenser_items
     SET status_isi = COALESCE(?, status_isi),
         stock_qty = COALESCE(?, stock_qty),
         officer_name = COALESCE(?, officer_name),
         notes = COALESCE(?, notes),
         last_checked_at = ?,
         updated_at = datetime('now')
     WHERE id = ?`,
  ).run(
    validStatus,
    typeof stockQty === 'number' ? Math.max(0, stockQty) : null,
    typeof officerName === 'string' && officerName.trim() ? officerName.trim() : req.erpUser!.name,
    typeof notes === 'string' ? notes.trim() : null,
    nowStr,
    req.params.id,
  );
  res.json({ updated: true });
});

erpCoreRouter.post('/hygiene-monitoring/:id/refill', requireErpAuth, (req: ErpAuthRequest, res) => {
  const db = getDb();
  const item = db.prepare('SELECT * FROM hygiene_dispenser_items WHERE id = ?').get(req.params.id) as
    | {
        id: string;
        category_key: HygieneCategoryKey;
        area: string;
        product_type: string;
        vendor: string;
        stock_qty: number;
        stock_unit: string;
      }
    | undefined;
  if (!item) {
    res.status(404).json({ error: 'Unit Hygiene tidak ditemukan.' });
    return;
  }
  const qtyAdded = Math.max(1, Number(req.body?.qtyAdded) || 1);
  const officerName =
    typeof req.body?.officerName === 'string' && req.body.officerName.trim()
      ? req.body.officerName.trim()
      : req.erpUser!.name;
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : 'Pengisian ulang rutin';
  const now = new Date();
  const refillDate = getLocalIsoDate(now);
  const refillTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const nowStr = `${refillDate} ${refillTime}`;
  const logId = `hrf-${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(
    `INSERT INTO hygiene_refill_logs
      (id, item_id, category_key, refill_date, refill_time, area, product_type, vendor, qty_added, unit, officer_name, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(logId, item.id, item.category_key, refillDate, refillTime, item.area, item.product_type, item.vendor, qtyAdded, item.stock_unit, officerName, notes);

  const nextQty = item.stock_qty + qtyAdded;
  db.prepare(
    `UPDATE hygiene_dispenser_items
     SET stock_qty = ?, status_isi = 'Terisi Baik', last_checked_at = ?, officer_name = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(nextQty, nowStr, officerName, item.id);

  res.status(201).json({ id: logId, stockQty: nextQty });
});

erpCoreRouter.delete('/hygiene-monitoring/:id', requireErpAuth, (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM hygiene_dispenser_items WHERE id = ?').get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Data tidak ditemukan.' });
    return;
  }
  db.prepare('DELETE FROM hygiene_dispenser_items WHERE id = ?').run(req.params.id);
  res.json({ deleted: true });
});

// 10d. Hygiene Monthly Cleaning Forms (Kulkas, Wastafel Sputum, Dispenser - Terintegrasi Ceklist Monthly & Hygiene)
const VALID_MONTHLY_FORMS = new Set<HygieneMonthlyFormType>(['kulkas', 'wastafel-sputum', 'dispenser']);

erpCoreRouter.get('/hygiene-monthly-cleaning', requireErpAuth, (req, res) => {
  const db = getDb();
  const formType = typeof req.query.formType === 'string' ? req.query.formType : '';
  const rows = (
    db
      .prepare('SELECT * FROM hygiene_monthly_cleaning_logs ORDER BY clean_date DESC, created_at DESC LIMIT 300')
      .all() as Array<{
      id: string;
      form_type: HygieneMonthlyFormType;
      location: string;
      clean_date: string;
      officer_name: string;
      signature_data: string;
      notes: string;
      created_at: string;
    }>
  )
    .filter((r) => !formType || r.form_type === formType)
    .map((r) => ({
      id: r.id,
      formType: r.form_type,
      location: r.location,
      cleanDate: r.clean_date,
      officerName: r.officer_name,
      signatureData: r.signature_data,
      notes: r.notes,
      createdAt: r.created_at,
    }));
  res.json({ logs: rows });
});

erpCoreRouter.post('/hygiene-monthly-cleaning', requireErpAuth, (req: ErpAuthRequest, res) => {
  const { formType, location, cleanDate, officerName, signatureData, notes } = req.body ?? {};
  if (!VALID_MONTHLY_FORMS.has(formType)) {
    res.status(400).json({ error: 'Jenis form pembersihan bulanan tidak valid.' });
    return;
  }
  const cleanOfficer =
    typeof officerName === 'string' && officerName.trim() ? officerName.trim().slice(0, 80) : req.erpUser!.name;
  const normalizedDate =
    typeof cleanDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cleanDate.trim())
      ? cleanDate.trim()
      : getLocalIsoDate(new Date());
  const cleanLoc = typeof location === 'string' ? location.trim().slice(0, 140) : '';
  if (formType !== 'wastafel-sputum' && !cleanLoc) {
    res.status(400).json({ error: 'Lokasi wajib diisi untuk formulir ini.' });
    return;
  }
  const cleanSig =
    typeof signatureData === 'string' && signatureData.startsWith('data:image/png;base64,') && signatureData.length <= 600_000
      ? signatureData
      : '';
  const id = `hmc-${crypto.randomUUID().slice(0, 8)}`;
  const db = getDb();
  db.prepare(
    `INSERT INTO hygiene_monthly_cleaning_logs (id, form_type, location, clean_date, officer_name, signature_data, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    formType,
    cleanLoc,
    normalizedDate,
    cleanOfficer,
    cleanSig,
    typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
  );
  res.status(201).json({ id });
});

erpCoreRouter.delete('/hygiene-monthly-cleaning/:id', requireErpAuth, (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM hygiene_monthly_cleaning_logs WHERE id = ?').get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Catatan pembersihan tidak ditemukan.' });
    return;
  }
  db.prepare('DELETE FROM hygiene_monthly_cleaning_logs WHERE id = ?').run(req.params.id);
  res.json({ deleted: true });
});

// 10e. Hygiene Laporan Logistik (Gudang Umum, Gudang Farmasi, Vendor)
const VALID_LOGISTICS_SOURCES = new Set<HygieneLogisticsSource>(['Gudang Umum', 'Gudang Farmasi', 'Vendor']);

erpCoreRouter.get('/hygiene-logistics', requireErpAuth, (req, res) => {
  const db = getDb();
  const sourceGroup = typeof req.query.sourceGroup === 'string' ? req.query.sourceGroup : '';
  const rows = (
    db
      .prepare('SELECT * FROM hygiene_logistics_logs ORDER BY report_date DESC, created_at DESC LIMIT 300')
      .all() as Array<{
      id: string;
      record_code: string;
      source_group: HygieneLogisticsSource;
      item_name: string;
      qty: number;
      unit: string;
      area: string;
      report_date: string;
      officer_name: string;
      status: 'Tersedia' | 'Permintaan' | 'Dikirim' | 'Selesai';
      notes: string;
      created_at: string;
    }>
  )
    .filter((r) => !sourceGroup || r.source_group === sourceGroup)
    .map((r) => ({
      id: r.id,
      recordCode: r.record_code,
      sourceGroup: r.source_group,
      itemName: r.item_name,
      qty: r.qty,
      unit: r.unit,
      area: r.area,
      reportDate: r.report_date,
      officerName: r.officer_name,
      status: r.status,
      notes: r.notes,
      createdAt: r.created_at,
    }));
  res.json({ records: rows });
});

erpCoreRouter.post('/hygiene-logistics', requireErpAuth, (req: ErpAuthRequest, res) => {
  const { sourceGroup, itemName, qty, unit, area, reportDate, officerName, status, notes } = req.body ?? {};
  if (!VALID_LOGISTICS_SOURCES.has(sourceGroup)) {
    res.status(400).json({ error: 'Sumber logistik (Gudang Umum / Gudang Farmasi / Vendor) tidak valid.' });
    return;
  }
  if (typeof itemName !== 'string' || !itemName.trim()) {
    res.status(400).json({ error: 'Nama item logistik wajib dipilih.' });
    return;
  }
  const db = getDb();
  const id = `hlg-${crypto.randomUUID().slice(0, 8)}`;
  const code = `LOG-HYG-${String(crypto.randomInt(100, 999))}`;
  const validStatus =
    status === 'Tersedia' || status === 'Dikirim' || status === 'Selesai' ? status : 'Permintaan';
  const normalizedDate =
    typeof reportDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(reportDate.trim())
      ? reportDate.trim()
      : getLocalIsoDate(new Date());
  db.prepare(
    `INSERT INTO hygiene_logistics_logs (id, record_code, source_group, item_name, qty, unit, area, report_date, officer_name, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    code,
    sourceGroup,
    itemName.trim().slice(0, 80),
    Math.max(0, Number(qty) || 0),
    typeof unit === 'string' && unit.trim() ? unit.trim().slice(0, 30) : 'Pcs',
    typeof area === 'string' ? area.trim().slice(0, 120) : '',
    normalizedDate,
    typeof officerName === 'string' && officerName.trim() ? officerName.trim().slice(0, 80) : req.erpUser!.name,
    validStatus,
    typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
  );
  res.status(201).json({ id, recordCode: code });
});

erpCoreRouter.patch('/hygiene-logistics/:id', requireErpAuth, (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM hygiene_logistics_logs WHERE id = ?').get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Data logistik tidak ditemukan.' });
    return;
  }
  const { status, qty, notes } = req.body ?? {};
  const validStatus =
    status === 'Tersedia' || status === 'Permintaan' || status === 'Dikirim' || status === 'Selesai' ? status : null;
  db.prepare(
    `UPDATE hygiene_logistics_logs
     SET status = COALESCE(?, status),
         qty = COALESCE(?, qty),
         notes = COALESCE(?, notes)
     WHERE id = ?`,
  ).run(
    validStatus,
    typeof qty === 'number' ? Math.max(0, qty) : null,
    typeof notes === 'string' ? notes.trim().slice(0, 400) : null,
    req.params.id,
  );
  res.json({ updated: true });
});

erpCoreRouter.delete('/hygiene-logistics/:id', requireErpAuth, (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM hygiene_logistics_logs WHERE id = ?').get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Data logistik tidak ditemukan.' });
    return;
  }
  db.prepare('DELETE FROM hygiene_logistics_logs WHERE id = ?').run(req.params.id);
  res.json({ deleted: true });
});

// 11. Super Admin User Password / PIN Reset + Database & Excel Worksheet Explorer
erpCoreRouter.post('/users/:id/reset-password', requireErpAuth, (req: ErpAuthRequest, res) => {
  if (req.erpUser!.roleCode !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat mengatur ulang kata sandi / PIN pengguna.' });
    return;
  }
  const newPin = typeof req.body?.newPin === 'string' ? req.body.newPin : '';
  if (newPin.length < 4) {
    res.status(400).json({ error: 'PIN / Kata sandi baru minimal 4 karakter.' });
    return;
  }
  const db = getDb();
  const target = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(req.params.id) as
    | { id: string; name: string; email: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'Akun pengguna tidak ditemukan di database.' });
    return;
  }
  const { hash, salt } = hashPassword(newPin);
  db.prepare(
    `UPDATE users SET password_hash = ?, password_salt = ?, updated_at = datetime('now') WHERE id = ?`,
  ).run(hash, salt, target.id);

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'users',
    action: 'RESET_PASSWORD',
    entityType: 'user',
    entityId: target.id,
    details: `Reset PIN/Kata Sandi akun ${target.name} (${target.email})`,
  });

  res.json({ updated: true });
});

interface WorksheetTableSpec {
  tableName: string;
  label: string;
  sheetName: string;
  countSql: string;
  selectSql: string;
}

const WORKSHEET_TABLES: WorksheetTableSpec[] = [
  {
    tableName: 'users',
    label: 'Akun Pengguna & Role',
    sheetName: 'Users',
    countSql: 'SELECT COUNT(*) AS c FROM users',
    selectSql: `SELECT u.id, u.name AS Nama, u.email AS Email, u.employee_id AS ID_Pegawai, r.name AS Role, COALESCE(d.name, '-') AS Departemen, u.status AS Status, u.created_at AS Dibuat
                FROM users u
                JOIN roles r ON u.role_id = r.id
                LEFT JOIN departments d ON u.department_id = d.id
                ORDER BY u.created_at DESC`,
  },
  {
    tableName: 'roles',
    label: 'Daftar Role RBAC',
    sheetName: 'Roles',
    countSql: 'SELECT COUNT(*) AS c FROM roles',
    selectSql: 'SELECT id, code AS Kode, name AS Nama_Role, description AS Deskripsi FROM roles ORDER BY id ASC',
  },
  {
    tableName: 'departments',
    label: 'Departemen RS',
    sheetName: 'Departemen',
    countSql: 'SELECT COUNT(*) AS c FROM departments',
    selectSql: 'SELECT id, code AS Kode, name AS Nama_Departemen, head_name AS Kepala_Unit FROM departments ORDER BY name ASC',
  },
  {
    tableName: 'locations',
    label: 'Lokasi Gedung',
    sheetName: 'Lokasi',
    countSql: 'SELECT COUNT(*) AS c FROM locations',
    selectSql: 'SELECT id, code AS Kode, name AS Nama_Lokasi, floor AS Lantai, building AS Gedung FROM locations ORDER BY code ASC',
  },
  {
    tableName: 'assets',
    label: 'Inventaris Aset GA',
    sheetName: 'Assets',
    countSql: 'SELECT COUNT(*) AS c FROM assets',
    selectSql: `SELECT a.asset_code AS Kode_Aset, a.name AS Nama_Aset, c.name AS Kategori, l.name AS Lokasi, d.name AS Departemen, a.purchase_date AS Tgl_Beli, a.purchase_value AS Nilai_Perolehan, a.condition AS Kondisi, a.responsible_person AS PIC, a.status AS Status
                FROM assets a
                LEFT JOIN asset_categories c ON a.category_id = c.id
                LEFT JOIN locations l ON a.location_id = l.id
                LEFT JOIN departments d ON a.department_id = d.id
                ORDER BY a.asset_code ASC`,
  },
  {
    tableName: 'vehicles',
    label: 'Armada 9 Kendaraan',
    sheetName: 'Fleet',
    countSql: 'SELECT COUNT(*) AS c FROM vehicles',
    selectSql: 'SELECT vehicle_code AS Kode, name AS Nama_Kendaraan, plate_number AS Plat_Nomor, brand AS Merek, model AS Model, vehicle_type AS Tipe, driver AS Driver, current_odometer AS Odometer, status AS Status, tax_due_date AS Jatuh_Tempo_Pajak, service_due_date AS Jatuh_Tempo_Servis FROM vehicles ORDER BY vehicle_code ASC',
  },
  {
    tableName: 'parking_cards',
    label: 'Kartu Parkir',
    sheetName: 'ParkingCards',
    countSql: 'SELECT COUNT(*) AS c FROM parking_cards',
    selectSql: 'SELECT card_number AS No_Kartu, holder_name AS Pemegang, employee_id AS ID_Pegawai, vehicle_plate AS Plat, card_type AS Tipe, registration_date AS Tgl_Daftar, expiration_date AS Kadaluarsa, status AS Status FROM parking_cards ORDER BY card_number ASC',
  },
  {
    tableName: 'access_cards',
    label: 'Kartu Akses',
    sheetName: 'AccessCards',
    countSql: 'SELECT COUNT(*) AS c FROM access_cards',
    selectSql: 'SELECT card_number AS No_Kartu, holder_name AS Pemegang, employee_id AS ID_Pegawai, access_level AS Level_Akses, access_location AS Area, registration_date AS Tgl_Daftar, expiration_date AS Kadaluarsa, status AS Status FROM access_cards ORDER BY card_number ASC',
  },
  {
    tableName: 'parking_transactions',
    label: 'Pendapatan Parkir',
    sheetName: 'ParkingRevenue',
    countSql: 'SELECT COUNT(*) AS c FROM parking_transactions',
    selectSql: 'SELECT tx_code AS Kode_Tx, tx_date AS Tanggal, shift AS Shift, cashier AS Kasir, parking_type AS Tipe_Parkir, transaction_count AS Jml_Tx, gross_revenue AS Gross, net_revenue AS Net, settlement_status AS Settlement FROM parking_transactions ORDER BY tx_date DESC',
  },
  {
    tableName: 'warning_list',
    label: 'Database Warning List (Dashboard)',
    sheetName: 'WarningList',
    countSql: 'SELECT COUNT(*) AS c FROM warning_list',
    selectSql: 'SELECT category AS Kategori, title AS Judul, detail AS Keterangan, rule_label AS Status_Aturan, severity AS Tingkat, due_date AS Tanggal, plate_number AS No_Polisi, updated_at AS Diperbarui FROM warning_list ORDER BY updated_at DESC',
  },
  {
    tableName: 'mortuary_records',
    label: 'Mortuary (Jenazah)',
    sheetName: 'Mortuary',
    countSql: 'SELECT COUNT(*) AS c FROM mortuary_records',
    selectSql: 'SELECT registration_id AS No_Reg, record_date AS Tanggal, record_time AS Jam, reference_number AS Referensi, unit AS Unit, status AS Status, responsible_staff AS Petugas, completion_status AS Penyelesaian FROM mortuary_records ORDER BY record_date DESC',
  },
  {
    tableName: 'mortuary_apd_checklists',
    label: 'Checklist APD Mortuary',
    sheetName: 'ChecklistAPD',
    countSql: 'SELECT COUNT(*) AS c FROM mortuary_apd_checklists',
    selectSql: 'SELECT checklist_code AS Kode, check_date AS Tanggal, shift AS Shift, inspector AS Pemeriksa, officer_name AS Petugas_Jaga, score AS Skor, status AS Status, notes AS Catatan FROM mortuary_apd_checklists ORDER BY check_date DESC',
  },
  {
    tableName: 'audits',
    label: 'Audit Center',
    sheetName: 'Audits',
    countSql: 'SELECT COUNT(*) AS c FROM audits',
    selectSql: 'SELECT audit_code AS Kode_Audit, audit_type AS Tipe, audit_date AS Tanggal, auditor AS Auditor, location AS Lokasi, shift AS Shift, pic AS PIC, due_date AS Batas_Waktu, status AS Status FROM audits ORDER BY audit_date DESC',
  },
  {
    tableName: 'inspections',
    label: 'Inspeksi Daily & Weekly',
    sheetName: 'Inspections',
    countSql: 'SELECT COUNT(*) AS c FROM inspections',
    selectSql: 'SELECT inspection_code AS Kode, inspection_type AS Tipe, inspection_date AS Tanggal, inspector AS Inspektor, location AS Lokasi, score AS Skor, status AS Status, due_date AS Tenggat FROM inspections ORDER BY inspection_date DESC',
  },
  {
    tableName: 'sla_records',
    label: 'Rekap SLA GA',
    sheetName: 'SLA',
    countSql: 'SELECT COUNT(*) AS c FROM sla_records',
    selectSql: "SELECT sla_code AS Kode_SLA, category AS Kategori, request_date AS Tgl_Permintaan, target_date AS Target, COALESCE(actual_date, '-') AS Realisasi, responsible_person AS PIC, status AS Status FROM sla_records ORDER BY request_date DESC",
  },
  {
    tableName: 'ga_division_ops',
    label: 'Operasional Divisi GA',
    sheetName: 'DivisionOps',
    countSql: 'SELECT COUNT(*) AS c FROM ga_division_ops',
    selectSql: 'SELECT record_code AS Kode, division AS Divisi, sub_module AS Sub_Modul, record_date AS Tanggal, shift AS Shift, area AS Area, title AS Judul, pic AS PIC, metric_value AS Nilai, status AS Status FROM ga_division_ops ORDER BY record_date DESC',
  },
  {
    tableName: 'vehicle_hygiene_logs',
    label: 'Ceklis Kebersihan Kendaraan',
    sheetName: 'KebersihanKendaraan',
    countSql: 'SELECT COUNT(*) AS c FROM vehicle_hygiene_logs',
    selectSql: 'SELECT log_date AS Tanggal, vehicle_category AS Kategori, plate_number AS No_Polisi, vehicle_brand AS Merk, shift AS Shift, pic_name AS Petugas, updated_at AS Diperbarui FROM vehicle_hygiene_logs ORDER BY log_date DESC',
  },
  {
    tableName: 'fleet_operational_logs',
    label: 'Ceklis Kendaraan Operasional & Ambulance',
    sheetName: 'CeklisArmada',
    countSql: 'SELECT COUNT(*) AS c FROM fleet_operational_logs',
    selectSql: 'SELECT log_date AS Tanggal, vehicle_category AS Kategori, plate_number AS No_Polisi, shift AS Shift, pic_name AS Petugas, updated_at AS Diperbarui FROM fleet_operational_logs ORDER BY log_date DESC',
  },
  {
    tableName: 'hygiene_dispenser_items',
    label: 'Monitoring Dispenser & Hygiene',
    sheetName: 'HygieneDispenser',
    countSql: 'SELECT COUNT(*) AS c FROM hygiene_dispenser_items',
    selectSql: 'SELECT code AS Kode, category_key AS Kategori, area AS Lokasi, product_type AS Jenis_Produk, vendor AS Vendor, status_isi AS Status_Isi, stock_qty AS Stok, stock_unit AS Satuan, officer_name AS Petugas, last_checked_at AS Terakhir_Dicek FROM hygiene_dispenser_items ORDER BY code ASC',
  },
  {
    tableName: 'hygiene_monthly_cleaning_logs',
    label: 'Ceklist Monthly Pembersihan Hygiene',
    sheetName: 'CeklistMonthlyHygiene',
    countSql: 'SELECT COUNT(*) AS c FROM hygiene_monthly_cleaning_logs',
    selectSql: 'SELECT form_type AS Jenis_Form, location AS Lokasi, clean_date AS Tanggal, officer_name AS Petugas, notes AS Catatan FROM hygiene_monthly_cleaning_logs ORDER BY clean_date DESC',
  },
  {
    tableName: 'hygiene_logistics_logs',
    label: 'Laporan Logistik Hygiene',
    sheetName: 'LaporanLogistikHygiene',
    countSql: 'SELECT COUNT(*) AS c FROM hygiene_logistics_logs',
    selectSql: 'SELECT record_code AS Kode, source_group AS Sumber, item_name AS Item, qty AS Qty, unit AS Satuan, area AS Area, report_date AS Tanggal, officer_name AS Petugas, status AS Status FROM hygiene_logistics_logs ORDER BY report_date DESC',
  },
  {
    tableName: 'ga_licenses',
    label: 'Perizinan & Legal GA',
    sheetName: 'Perizinan',
    countSql: 'SELECT COUNT(*) AS c FROM ga_licenses',
    selectSql: 'SELECT license_code AS Kode_Izin, license_name AS Nama_Izin, issuer AS Penerbit, category AS Kategori, issue_date AS Tgl_Terbit, expiry_date AS Kadaluarsa, pic AS PIC, renewal_status AS Status FROM ga_licenses ORDER BY expiry_date ASC',
  },
  {
    tableName: 'ga_budgets',
    label: 'Budget & Anggaran GA',
    sheetName: 'BudgetGA',
    countSql: 'SELECT COUNT(*) AS c FROM ga_budgets',
    selectSql: 'SELECT budget_code AS Kode_Budget, division_name AS Divisi, period AS Periode, category AS Kategori, title AS Judul, allocated_amount AS Alokasi, realized_amount AS Realisasi, verification_status AS Status FROM ga_budgets ORDER BY created_at DESC',
  },
  {
    tableName: 'app_settings',
    label: 'Konfigurasi & Link Spreadsheet',
    sheetName: 'Settings',
    countSql: "SELECT COUNT(*) AS c FROM app_settings WHERE key NOT IN ('superAdminRecoveryHash', 'superAdminRecoverySalt')",
    selectSql: "SELECT key AS Kunci, value AS Nilai, updated_at AS Diperbarui FROM app_settings WHERE key NOT IN ('superAdminRecoveryHash', 'superAdminRecoverySalt') ORDER BY key ASC",
  },
];

function queryWorksheetTable(db: ReturnType<typeof getDb>, spec: WorksheetTableSpec) {
  const rows = db.prepare(spec.selectSql).all() as Array<Record<string, string | number>>;
  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  return {
    tableName: spec.tableName,
    label: spec.label,
    sheetName: spec.sheetName,
    columns,
    rows,
  };
}

erpCoreRouter.get('/database-worksheet/overview', requireErpAuth, (req: ErpAuthRequest, res) => {
  if (req.erpUser!.roleCode !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat mengakses Database Terhubung.' });
    return;
  }
  const db = getDb();
  const tables = WORKSHEET_TABLES.map((spec) => ({
    tableName: spec.tableName,
    label: spec.label,
    sheetName: spec.sheetName,
    rowCount: (db.prepare(spec.countSql).get() as { c: number }).c,
  }));

  const urlRow = db
    .prepare("SELECT value FROM app_settings WHERE key = 'externalWorksheetUrl'")
    .get() as { value: string } | undefined;
  const nameRow = db
    .prepare("SELECT value FROM app_settings WHERE key = 'externalWorksheetName'")
    .get() as { value: string } | undefined;

  res.json({
    databaseName: 'ga-operations.db',
    engine: 'SQLite Relational Database',
    externalWorksheetUrl: urlRow?.value ?? '',
    externalWorksheetName: nameRow?.value ?? 'Master Database GA Mayapada Kuningan',
    tables,
  });
});

erpCoreRouter.get('/database-worksheet/table/:tableName', requireErpAuth, (req: ErpAuthRequest, res) => {
  if (req.erpUser!.roleCode !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat mengakses Database Terhubung.' });
    return;
  }
  const spec = WORKSHEET_TABLES.find((t) => t.tableName === req.params.tableName);
  if (!spec) {
    res.status(404).json({ error: 'Tabel database tidak ditemukan.' });
    return;
  }
  const db = getDb();
  res.json(queryWorksheetTable(db, spec));
});

erpCoreRouter.get('/database-worksheet/export-all', requireErpAuth, (req: ErpAuthRequest, res) => {
  if (req.erpUser!.roleCode !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat mengekspor seluruh tabel database.' });
    return;
  }
  const db = getDb();
  const sheets = WORKSHEET_TABLES.map((spec) => {
    const data = queryWorksheetTable(db, spec);
    return {
      sheetName: data.sheetName,
      columns: data.columns.length > 0 ? data.columns : ['Info'],
      rows: data.rows.length > 0 ? data.rows : [{ Info: 'Belum ada data pada tabel ini' }],
    };
  });
  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'database-worksheet',
    action: 'EXPORT_WORKBOOK',
    entityType: 'database',
    entityId: 'ga-operations.db',
    details: 'Mengekspor seluruh database ke Workbook Excel multi-worksheet (.xls)',
  });
  res.json({ sheets });
});

erpCoreRouter.put('/database-worksheet/worksheet-link', requireErpAuth, (req: ErpAuthRequest, res) => {
  if (req.erpUser!.roleCode !== 'SUPER_ADMIN') {
    res.status(403).json({ error: 'Hanya Super Admin yang dapat menyimpan tautan Excel / Worksheet.' });
    return;
  }
  const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : 'Worksheet GA Operations';

  if (rawUrl.length > 0) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        res.status(400).json({ error: 'Tautan Worksheet harus menggunakan protokol https:// atau http://.' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'Format tautan Excel / Google Sheets / Worksheet tidak valid.' });
      return;
    }
  }

  const db = getDb();
  const upsert = db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
  );
  upsert.run('externalWorksheetUrl', rawUrl);
  upsert.run('externalWorksheetName', rawName || 'Worksheet GA Operations');

  logActivity(db, {
    userId: req.erpUser!.sub,
    userName: req.erpUser!.name,
    userRole: req.erpUser!.roleCode,
    moduleKey: 'database-worksheet',
    action: 'UPDATE_WORKSHEET_LINK',
    entityType: 'settings',
    entityId: 'externalWorksheetUrl',
    details: rawUrl ? `Menghubungkan tautan worksheet eksternal (${rawName})` : 'Menghapus tautan worksheet eksternal',
  });

  res.json({
    updated: true,
    externalWorksheetUrl: rawUrl,
    externalWorksheetName: rawName || 'Worksheet GA Operations',
  });
});
