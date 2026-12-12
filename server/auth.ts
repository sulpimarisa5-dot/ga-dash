import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { ErpRoleCode, PermissionAction, RolePermissionEntry } from '../src/types/erp';
import { getDb } from './db';

const SESSION_SECRET =
  process.env.GA_SESSION_SECRET && process.env.GA_SESSION_SECRET.trim().length > 0
    ? process.env.GA_SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

export interface ErpTokenPayload {
  sub: string;
  name: string;
  email: string;
  roleId: string;
  roleCode: ErpRoleCode;
  roleName: string;
  departmentId: string | null;
  divisionScope?: string | null;
  subDivisionScope?: string | null;
  exp: number;
}

export interface ErpAuthRequest extends Request {
  erpUser?: ErpTokenPayload;
}

export function signErpToken(payload: Omit<ErpTokenPayload, 'exp'>): string {
  const fullPayload: ErpTokenPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyErpToken(token: string): ErpTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as ErpTokenPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getPermissionsForRole(roleId: string): RolePermissionEntry[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT module_key, can_view, can_create, can_edit, can_delete, can_approve
       FROM permissions WHERE role_id = ?`,
    )
    .all(roleId) as Array<{
    module_key: string;
    can_view: number;
    can_create: number;
    can_edit: number;
    can_delete: number;
    can_approve: number;
  }>;

  return rows.map((r) => ({
    moduleKey: r.module_key,
    canView: Boolean(r.can_view),
    canCreate: Boolean(r.can_create),
    canEdit: Boolean(r.can_edit),
    canDelete: Boolean(r.can_delete),
    canApprove: Boolean(r.can_approve),
  }));
}

export function requireErpAuth(req: ErpAuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autentikasi GA Operations diperlukan.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyErpToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi login tidak valid atau telah kedaluwarsa.' });
    return;
  }

  // Verify user is still active in DB and sync latest role/scope (unless env Super Admin)
  if (payload.sub !== 'usr-env-superadmin') {
    const db = getDb();
    const userRow = db
      .prepare(
        `SELECT u.status, u.role_id, u.division_scope, u.sub_division_scope, r.code AS role_code, r.name AS role_name
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.id = ?`,
      )
      .get(payload.sub) as
      | {
          status: string;
          role_id: string;
          division_scope: string | null;
          sub_division_scope: string | null;
          role_code: ErpRoleCode;
          role_name: string;
        }
      | undefined;
    if (!userRow || userRow.status !== 'Aktif') {
      res.status(401).json({ error: 'Akun pengguna tidak aktif atau tidak ditemukan.' });
      return;
    }
    payload.roleId = userRow.role_id;
    payload.roleCode = userRow.role_code;
    payload.roleName = userRow.role_name;
    payload.divisionScope = userRow.division_scope || 'Semua Bagian';
    payload.subDivisionScope = userRow.sub_division_scope || 'Seluruh Sub-Bagian';
  } else {
    payload.divisionScope = 'Semua Bagian';
    payload.subDivisionScope = 'Seluruh Sub-Bagian';
  }

  req.erpUser = payload;
  next();
}

export function hasServerModulePermission(
  user: ErpTokenPayload,
  moduleKey: string,
  action: PermissionAction,
  fallbackModuleKey?: string,
): boolean {
  if (user.roleCode === 'SUPER_ADMIN') return true;
  if (user.roleCode === 'VIEWER' && action !== 'view') return false;
  if (user.roleCode === 'USER' && (action === 'delete' || action === 'approve')) return false;

  const perms = getPermissionsForRole(user.roleId);
  const mod =
    perms.find((p) => p.moduleKey === moduleKey) ??
    (fallbackModuleKey ? perms.find((p) => p.moduleKey === fallbackModuleKey) : undefined);

  if (!mod || !mod.canView) return false;
  if (action === 'view') return mod.canView;
  if (action === 'create') return mod.canCreate;
  if (action === 'edit') return mod.canEdit;
  if (action === 'delete') return mod.canDelete;
  if (action === 'approve') return mod.canApprove;
  return false;
}

export function requirePermission(moduleKey: string, action: PermissionAction, fallbackModuleKey?: string) {
  return (req: ErpAuthRequest, res: Response, next: NextFunction): void => {
    const user = req.erpUser;
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    if (!hasServerModulePermission(user, moduleKey, action, fallbackModuleKey)) {
      res.status(403).json({
        error: `Peran ${user.roleName} tidak memiliki izin (${action}) pada modul ${moduleKey}.`,
      });
      return;
    }
    next();
  };
}
