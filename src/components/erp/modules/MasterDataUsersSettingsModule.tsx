import { CheckCircle2, Info, KeyRound, Lock, Plus, RotateCcw, Save, Shield, ShieldCheck, Trash2, UserPlus, XCircle } from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActivityLogRecord,
  AppSettings,
  AssetCategoryRecord,
  DashboardAccessRules,
  DashboardOperationalSubMenuId,
  DepartmentRecord,
  ErpMenuId,
  ErpRole,
  ErpRoleCode,
  ErpUser,
  GoogleAccountRequestRecord,
  LocationRecord,
  MasterItemRecord,
  PermissionFlagKey,
  RolePermissionEntry,
} from '../../../types/erp';
import {
  DASHBOARD_SUB_MENU_CATALOG,
  GA_DIVISION_CATALOG,
  ROLE_MATRIX_ALL_KEYS,
  ROLE_MATRIX_TREE,
} from '../../../types/erp';
import { erpApi } from '../../../utils/erpApi';
import {
  ROLE_MATRIX_LOGIC_RULES,
  applyPermissionToggle,
  getDefaultDashboardAccessRules,
  getDefaultPermissionForRoleModule,
  hasModulePermission,
  isFlagEditableForRole,
  syncDerivedModulePermissions,
} from '../../../utils/erpLogic';

// ==================== MASTER DATA MODULE ====================
interface MasterDataModuleProps {
  token: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
  departments: DepartmentRecord[];
  locations: LocationRecord[];
  assetCategories: AssetCategoryRecord[];
  masterItems: MasterItemRecord[];
  onRefreshMasterData: () => Promise<void>;
  onNavigateFleet: (menu: ErpMenuId) => void;
}

const MASTER_TABS: Array<{ id: string; label: string }> = [
  { id: 'departments', label: 'Departemen' },
  { id: 'locations', label: 'Lokasi' },
  { id: 'asset_categories', label: 'Kategori Aset' },
  { id: 'staff', label: 'Staf GA' },
  { id: 'asset_location', label: 'Lokasi Aset' },
  { id: 'parking_type', label: 'Tipe Parkir' },
  { id: 'card_type', label: 'Tipe Kartu' },
  { id: 'access_level', label: 'Level Akses' },
  { id: 'audit_checklist', label: 'Checklist Audit' },
  { id: 'inspection_checklist', label: 'Checklist Inspeksi' },
  { id: 'sla_category', label: 'Kategori SLA' },
  { id: 'service_type', label: 'Jenis Servis' },
  { id: 'tax_type', label: 'Jenis Pajak' },
];

export function MasterDataModule({
  token,
  roleCode,
  permissions,
  departments,
  locations,
  assetCategories,
  masterItems,
  onRefreshMasterData,
  onNavigateFleet,
}: MasterDataModuleProps) {
  const [activeTab, setActiveTab] = useState('departments');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [extra, setExtra] = useState('');
  const [error, setError] = useState<string | null>(null);

  const canCreate = hasModulePermission(roleCode, permissions, 'master-data', 'create');
  const canDelete = hasModulePermission(roleCode, permissions, 'master-data', 'delete');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      if (activeTab === 'departments') {
        await erpApi.createDepartment(token, { code, name, headName: extra });
      } else if (activeTab === 'locations') {
        await erpApi.createLocation(token, { code, name, floor: extra, building: 'Gedung Utama' });
      } else if (activeTab === 'asset_categories') {
        await erpApi.createAssetCategory(token, { code, name, description: extra });
      } else {
        await erpApi.createMasterItem(token, { categoryType: activeTab, code, name, description: extra });
      }
      setCode('');
      setName('');
      setExtra('');
      await onRefreshMasterData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah master data.');
    }
  };

  const handleDeleteDept = async (id: string) => {
    try {
      await erpApi.deleteDepartment(token, id);
      await onRefreshMasterData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Departemen tidak dapat dihapus.');
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      await erpApi.deleteMasterItem(token, id);
      await onRefreshMasterData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus master item.');
    }
  };

  const currentItems = masterItems.filter((m) => m.categoryType === activeTab);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Master Data Referensi GA</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola seluruh parameter referensi sistem: Departemen, Lokasi, Kategori, Tipe Kartu, Checklist, SLA, Servis & Pajak.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateFleet('fleet')}
          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-xs font-semibold text-blue-600"
        >
          Kelola 9 Master Kendaraan →
        </button>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

      <div className="flex flex-wrap gap-1.5">
        {MASTER_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              activeTab === t.id
                ? 'bg-blue-600 text-white'
                : 'bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {canCreate && (
        <form onSubmit={handleAdd} className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold mb-1">Kode</label>
            <input type="text" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="KODE-01" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Nama / Label</label>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Keterangan / Lantai / Kepala</label>
            <input type="text" value={extra} onChange={(e) => setExtra(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <button type="submit" className="py-2 px-4 rounded-lg bg-blue-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5">
            <Plus className="w-3.5 h-3.5" />
            Tambah Data
          </button>
        </form>
      )}

      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="px-4 py-3 font-semibold">Kode</th>
              <th className="px-4 py-3 font-semibold">Nama</th>
              <th className="px-4 py-3 font-semibold">Detail / Deskripsi</th>
              <th className="px-4 py-3 font-semibold text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {activeTab === 'departments' &&
              departments.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3 font-mono font-semibold text-blue-600">{d.code}</td>
                  <td className="px-4 py-3 font-semibold">{d.name}</td>
                  <td className="px-4 py-3 text-slate-500">Kepala Unit: {d.headName || '-'}</td>
                  <td className="px-4 py-3 text-right">
                    {canDelete && (
                      <button type="button" onClick={() => handleDeleteDept(d.id)} className="p-1.5 rounded text-red-600 hover:bg-red-50">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            {activeTab === 'locations' &&
              locations.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 font-mono font-semibold text-blue-600">{l.code}</td>
                  <td className="px-4 py-3 font-semibold">{l.name}</td>
                  <td className="px-4 py-3 text-slate-500">{l.floor} · {l.building}</td>
                  <td className="px-4 py-3 text-right text-slate-400">Aktif</td>
                </tr>
              ))}
            {activeTab === 'asset_categories' &&
              assetCategories.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-mono font-semibold text-blue-600">{c.code}</td>
                  <td className="px-4 py-3 font-semibold">{c.name}</td>
                  <td className="px-4 py-3 text-slate-500">{c.description}</td>
                  <td className="px-4 py-3 text-right text-slate-400">Aktif</td>
                </tr>
              ))}
            {!['departments', 'locations', 'asset_categories'].includes(activeTab) &&
              currentItems.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3 font-mono font-semibold text-blue-600">{m.code}</td>
                  <td className="px-4 py-3 font-semibold">{m.name}</td>
                  <td className="px-4 py-3 text-slate-500">{m.description}</td>
                  <td className="px-4 py-3 text-right">
                    {canDelete && (
                      <button type="button" onClick={() => handleDeleteItem(m.id)} className="p-1.5 rounded text-red-600 hover:bg-red-50">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ==================== USER MANAGEMENT & RBAC MODULE ====================
interface UserManagementModuleProps {
  token: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
  departments: DepartmentRecord[];
}

const PERMISSION_COLUMNS: Array<{ key: PermissionFlagKey; label: string }> = [
  { key: 'canView', label: 'View' },
  { key: 'canCreate', label: 'Create' },
  { key: 'canEdit', label: 'Edit' },
  { key: 'canDelete', label: 'Delete' },
  { key: 'canApprove', label: 'Approval' },
];

const FALLBACK_ROLES: ErpRole[] = [
  { id: 'role-super-admin', code: 'SUPER_ADMIN', name: 'Super Admin', description: 'Akses penuh seluruh sistem' },
  { id: 'role-admin', code: 'ADMIN', name: 'Admin', description: 'Pengelola operasional divisi' },
  { id: 'role-user', code: 'USER', name: 'User', description: 'Pelaksana operasional lapangan' },
  { id: 'role-viewer', code: 'VIEWER', name: 'Viewer', description: 'Akses baca saja (Read-Only)' },
];

function IndeterminateCheckbox({
  checked,
  indeterminate = false,
  disabled = false,
  onChange,
  title,
  ariaLabel,
  className = '',
}: {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  onChange: () => void;
  title?: string;
  ariaLabel: string;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = indeterminate && !checked;
    }
  }, [indeterminate, checked]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={onChange}
      title={title}
      aria-label={ariaLabel}
      className={`h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 ${
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
      } ${className}`}
    />
  );
}

export function UserManagementModule({
  token,
  roleCode,
  permissions,
  departments,
}: UserManagementModuleProps) {
  const [users, setUsers] = useState<ErpUser[]>([]);
  const [roles, setRoles] = useState<ErpRole[]>([]);
  const [googleRequests, setGoogleRequests] = useState<GoogleAccountRequestRecord[]>([]);
  const [issuedOtpBanner, setIssuedOtpBanner] = useState<{ email: string; name: string; otp: string } | null>(null);
  const [rotatedRecoveryKey, setRotatedRecoveryKey] = useState<string | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState('role-admin');
  const [rolePerms, setRolePerms] = useState<RolePermissionEntry[]>([]);
  const [savingPerms, setSavingPerms] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create user state
  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uEmpId, setUEmpId] = useState('');
  const [uRoleId, setURoleId] = useState('role-user');
  const [uDeptId, setUDeptId] = useState('');
  const [uDivScope, setUDivScope] = useState('Semua Bagian');
  const [uSubDivScope, setUSubDivScope] = useState('Seluruh Sub-Bagian');
  const [uPassword, setUPassword] = useState('');

  const canCreate = hasModulePermission(roleCode, permissions, 'users', 'create');
  const canEdit = hasModulePermission(roleCode, permissions, 'users', 'edit');

  const load = useCallback(async () => {
    try {
      const [res, gRes] = await Promise.all([
        erpApi.getUsersAndRoles(token),
        erpApi.getGoogleRequests(token).catch(() => ({ requests: [] as GoogleAccountRequestRecord[] })),
      ]);
      setUsers(res.users);
      setRoles(res.roles);
      setGoogleRequests(gRes.requests);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar pengguna.');
    }
  }, [token]);

  const loadPerms = useCallback(
    async (rid: string) => {
      try {
        const res = await erpApi.getRolePermissions(token, rid);
        setRolePerms(res.permissions);
      } catch {
        // ignore
      }
    },
    [token],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadPerms(selectedRoleId);
  }, [selectedRoleId, loadPerms]);

  useEffect(() => {
    if (!uDeptId && departments[0]) setUDeptId(departments[0].id);
  }, [departments, uDeptId]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await erpApi.createUser(token, {
        name: uName,
        email: uEmail,
        employeeId: uEmpId,
        roleId: uRoleId,
        departmentId: uDeptId,
        divisionScope: uDivScope,
        subDivisionScope: uSubDivScope,
        password: uPassword,
      });
      setCreateOpen(false);
      setUName('');
      setUEmail('');
      setUEmpId('');
      setUDivScope('Semua Bagian');
      setUSubDivScope('Seluruh Sub-Bagian');
      setUPassword('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambahkan pengguna.');
    }
  };

  const handleToggleUserStatus = async (u: ErpUser) => {
    try {
      await erpApi.updateUser(token, u.id, { status: u.status === 'Aktif' ? 'Nonaktif' : 'Aktif' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status pengguna.');
    }
  };

  const handleChangeUserRole = async (u: ErpUser, nextRoleId: string) => {
    try {
      await erpApi.updateUser(token, u.id, { roleId: nextRoleId });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah role pengguna.');
    }
  };

  const handleChangeUserDivisionScope = async (u: ErpUser, nextDiv: string) => {
    const subs = GA_DIVISION_CATALOG.find((d) => d.division === nextDiv)?.subDivisions ?? ['Seluruh Sub-Bagian'];
    try {
      await erpApi.updateUser(token, u.id, {
        divisionScope: nextDiv,
        subDivisionScope: nextDiv === 'Semua Bagian' ? 'Seluruh Sub-Bagian' : subs[0] ?? 'Seluruh Sub-Bagian',
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah cakupan bagian pengguna.');
    }
  };

  const handleChangeUserSubDivisionScope = async (u: ErpUser, nextSub: string) => {
    try {
      await erpApi.updateUser(token, u.id, { subDivisionScope: nextSub });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah cakupan sub-bagian pengguna.');
    }
  };

  const availableRoles = roles.length > 0 ? roles : FALLBACK_ROLES;

  const selectedRoleCode: ErpRoleCode = useMemo(() => {
    const found = availableRoles.find((r) => r.id === selectedRoleId);
    if (found) return found.code;
    if (selectedRoleId === 'role-super-admin') return 'SUPER_ADMIN';
    if (selectedRoleId === 'role-user') return 'USER';
    if (selectedRoleId === 'role-viewer') return 'VIEWER';
    return 'ADMIN';
  }, [availableRoles, selectedRoleId]);

  const activeRoleRule = ROLE_MATRIX_LOGIC_RULES[selectedRoleCode];
  const canModifySelectedRole =
    canEdit &&
    !activeRoleRule.lockedFullAccess &&
    (selectedRoleCode !== 'SUPER_ADMIN' || roleCode === 'SUPER_ADMIN');

  const permByKey = useMemo(() => {
    const map = new Map<string, RolePermissionEntry>();
    for (const p of rolePerms) {
      map.set(p.moduleKey, p);
    }
    for (const key of ROLE_MATRIX_ALL_KEYS) {
      if (!map.has(key)) {
        map.set(key, getDefaultPermissionForRoleModule(selectedRoleCode, key));
      }
    }
    return map;
  }, [rolePerms, selectedRoleCode]);

  const updateMatrixEntries = (updater: (currentMap: Map<string, RolePermissionEntry>) => void) => {
    setRolePerms((prev) => {
      const map = new Map<string, RolePermissionEntry>();
      for (const p of prev) map.set(p.moduleKey, p);
      for (const key of ROLE_MATRIX_ALL_KEYS) {
        if (!map.has(key)) {
          map.set(key, getDefaultPermissionForRoleModule(selectedRoleCode, key));
        }
      }
      updater(map);
      return syncDerivedModulePermissions(selectedRoleCode, Array.from(map.values()));
    });
  };

  const togglePermFlag = (moduleKey: string, flag: PermissionFlagKey) => {
    if (!canModifySelectedRole || !isFlagEditableForRole(selectedRoleCode, flag)) return;
    setSavedMsg(null);
    updateMatrixEntries((map) => {
      const current = map.get(moduleKey) ?? getDefaultPermissionForRoleModule(selectedRoleCode, moduleKey);
      map.set(moduleKey, applyPermissionToggle(selectedRoleCode, current, flag));
    });
  };

  const toggleGroupFlag = (childKeys: string[], flag: PermissionFlagKey) => {
    if (!canModifySelectedRole || !isFlagEditableForRole(selectedRoleCode, flag)) return;
    setSavedMsg(null);
    const allChecked = childKeys.every((k) => Boolean(permByKey.get(k)?.[flag]));
    const nextVal = !allChecked;
    updateMatrixEntries((map) => {
      for (const k of childKeys) {
        const current = map.get(k) ?? getDefaultPermissionForRoleModule(selectedRoleCode, k);
        map.set(k, applyPermissionToggle(selectedRoleCode, current, flag, nextVal));
      }
    });
  };

  const toggleColumnFlag = (flag: PermissionFlagKey) => {
    if (!canModifySelectedRole || !isFlagEditableForRole(selectedRoleCode, flag)) return;
    setSavedMsg(null);
    const allChecked = ROLE_MATRIX_ALL_KEYS.every((k) => Boolean(permByKey.get(k)?.[flag]));
    const nextVal = !allChecked;
    updateMatrixEntries((map) => {
      for (const k of ROLE_MATRIX_ALL_KEYS) {
        const current = map.get(k) ?? getDefaultPermissionForRoleModule(selectedRoleCode, k);
        map.set(k, applyPermissionToggle(selectedRoleCode, current, flag, nextVal));
      }
    });
  };

  const handleResetRoleDefaults = () => {
    if (!canModifySelectedRole) return;
    setError(null);
    setRolePerms((prev) => {
      const map = new Map<string, RolePermissionEntry>();
      for (const p of prev) map.set(p.moduleKey, p);
      for (const key of ROLE_MATRIX_ALL_KEYS) {
        map.set(key, getDefaultPermissionForRoleModule(selectedRoleCode, key));
      }
      return syncDerivedModulePermissions(selectedRoleCode, Array.from(map.values()));
    });
    setSavedMsg(`Matriks ${activeRoleRule.label} dikembalikan ke pengaturan standar. Klik "Simpan Hak Akses" untuk menerapkan.`);
  };

  const handleSavePermissions = async () => {
    if (!canModifySelectedRole) return;
    setError(null);
    setSavedMsg(null);
    setSavingPerms(true);
    try {
      const normalizedPayload = syncDerivedModulePermissions(
        selectedRoleCode,
        Array.from(permByKey.values()),
      );
      const res = await erpApi.saveRolePermissions(token, selectedRoleId, normalizedPayload);
      if (res.permissions) {
        setRolePerms(res.permissions);
      }
      setSavedMsg(`Matriks hak akses role ${activeRoleRule.label} berhasil disimpan.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan hak akses.');
    } finally {
      setSavingPerms(false);
    }
  };

  const handleApproveGoogleRequest = async (reqItem: GoogleAccountRequestRecord) => {
    setError(null);
    setSavedMsg(null);
    try {
      const res = await erpApi.approveGoogleRequest(token, reqItem.id);
      setIssuedOtpBanner({ email: res.email, name: res.name, otp: res.otp });
      setSavedMsg(`Pengajuan ${res.email} disetujui. Kode OTP 6 digit telah diterbitkan.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyetujui pengajuan akun Google.');
    }
  };

  const handleRejectGoogleRequest = async (reqItem: GoogleAccountRequestRecord) => {
    setError(null);
    setSavedMsg(null);
    try {
      await erpApi.rejectGoogleRequest(token, reqItem.id);
      setSavedMsg(`Pengajuan ${reqItem.email} ditolak.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menolak pengajuan akun Google.');
    }
  };

  const handleRotateRecoveryKey = async () => {
    setError(null);
    setSavedMsg(null);
    try {
      const res = await erpApi.rotateSuperAdminRecoveryKey(token);
      setRotatedRecoveryKey(res.recoveryKey);
      setSavedMsg('Kode Pemulihan Darurat Super Admin baru telah diterbitkan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menerbitkan kode pemulihan.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">User Management &amp; Hak Akses</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola akun pengguna dan matriks izin akses per modul.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {roleCode === 'SUPER_ADMIN' && (
            <button
              type="button"
              onClick={handleRotateRecoveryKey}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Kode Pemulihan Super Admin
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Tambah Pengguna
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}
      {savedMsg && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">{savedMsg}</div>}

      {rotatedRecoveryKey && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-950 dark:text-amber-100">
            <p className="font-bold">Kode Pemulihan Darurat Super Admin</p>
            <p className="text-[11px] text-amber-800 dark:text-amber-300">
              Simpan kode ini untuk memulihkan akun Super Admin melalui menu &ldquo;Lupa Akun Super Admin?&rdquo; di halaman login.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 font-mono text-sm font-bold text-amber-900 dark:text-amber-200">
              {rotatedRecoveryKey}
            </span>
            <button
              type="button"
              onClick={() => setRotatedRecoveryKey(null)}
              className="px-2.5 py-1.5 rounded-lg border border-amber-300 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {issuedOtpBanner && (
        <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <KeyRound className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
            <div className="text-xs text-blue-950 dark:text-blue-100 space-y-0.5">
              <p className="font-bold">
                Kode OTP Akun Google untuk {issuedOtpBanner.name} ({issuedOtpBanner.email})
              </p>
              <p className="text-[11px] text-blue-700 dark:text-blue-300">
                Berikan kode OTP 6 digit ini kepada pengguna untuk verifikasi masuk pertama kali melalui menu MASUK AKUN GOOGLE.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              data-testid="issued-google-otp"
              className="px-3.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-300 font-mono text-base font-bold tracking-[0.25em] text-blue-700 dark:text-blue-300"
            >
              {issuedOtpBanner.otp}
            </span>
            <button
              type="button"
              onClick={() => setIssuedOtpBanner(null)}
              className="px-2.5 py-1.5 rounded-lg border border-blue-200 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Pending Google Account Requests */}
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Persetujuan Pendaftaran Akun Google &amp; Kode OTP
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Pendaftar akun Google / manual baru wajib disetujui Admin / Super Admin sebelum dapat masuk.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            Menunggu: {googleRequests.filter((r) => r.adminStatus === 'Menunggu Persetujuan').length}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Nama Pendaftar</th>
                <th className="px-3 py-2.5 font-semibold">Alamat Gmail</th>
                <th className="px-3 py-2.5 font-semibold">Departemen</th>
                <th className="px-3 py-2.5 font-semibold">Status Persetujuan</th>
                <th className="px-3 py-2.5 font-semibold">Verifikasi OTP</th>
                <th className="px-3 py-2.5 font-semibold text-right">Aksi Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {googleRequests.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-slate-400">
                    Belum ada pengajuan pendaftaran akun Google.
                  </td>
                </tr>
              ) : (
                googleRequests.map((reqItem) => (
                  <tr key={reqItem.id}>
                    <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white">{reqItem.name}</td>
                    <td className="px-3 py-2.5 font-mono">{reqItem.email}</td>
                    <td className="px-3 py-2.5">{reqItem.departmentName ?? 'General Affairs'}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          reqItem.adminStatus === 'Disetujui'
                            ? 'bg-emerald-50 text-emerald-700'
                            : reqItem.adminStatus === 'Ditolak'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {reqItem.adminStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                      {reqItem.otpVerified
                        ? 'Terverifikasi & Aktif'
                        : reqItem.adminStatus === 'Disetujui'
                          ? 'Menunggu Input OTP User'
                          : 'Belum Diterbitkan'}
                    </td>
                    <td className="px-3 py-2.5 text-right space-x-1.5">
                      {canEdit && !reqItem.otpVerified && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleApproveGoogleRequest(reqItem)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {reqItem.adminStatus === 'Disetujui' ? 'Terbitkan Ulang OTP' : 'Setujui & Terbitkan OTP'}
                          </button>
                          {reqItem.adminStatus !== 'Ditolak' && (
                            <button
                              type="button"
                              onClick={() => handleRejectGoogleRequest(reqItem)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-200 text-red-600 hover:bg-red-50 text-[11px] font-semibold"
                            >
                              <XCircle className="w-3 h-3" />
                              Tolak
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Users Table */}
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="px-4 py-3 font-semibold">Nama & ID</th>
              <th className="px-4 py-3 font-semibold">Email</th>
              <th className="px-4 py-3 font-semibold">Role</th>
              <th className="px-4 py-3 font-semibold">Bagian (Division)</th>
              <th className="px-4 py-3 font-semibold">Sub-Bagian</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {users.map((u) => {
              const curDiv = u.divisionScope || 'Semua Bagian';
              const subOpts = GA_DIVISION_CATALOG.find((d) => d.division === curDiv)?.subDivisions ?? ['Seluruh Sub-Bagian'];
              return (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-white">{u.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">{u.employeeId}</div>
                  </td>
                  <td className="px-4 py-3 font-mono">{u.email}</td>
                  <td className="px-4 py-3">
                    {canEdit ? (
                      <select
                        aria-label={`Role ${u.name}`}
                        value={u.roleId ?? ''}
                        onChange={(e) => handleChangeUserRole(u, e.target.value)}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
                      >
                        {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    ) : (
                      u.roleName
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {canEdit && u.roleCode !== 'SUPER_ADMIN' ? (
                      <select
                        aria-label={`Bagian ${u.name}`}
                        value={
                          u.roleCode === 'USER' && curDiv === 'Semua Bagian'
                            ? 'Driver & Transport'
                            : curDiv
                        }
                        onChange={(e) => handleChangeUserDivisionScope(u, e.target.value)}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs max-w-[180px]"
                      >
                        {GA_DIVISION_CATALOG.filter(
                          (d) => u.roleCode !== 'USER' || d.division !== 'Semua Bagian',
                        ).map((d) => (
                          <option key={d.division} value={d.division}>
                            {d.division}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-slate-600 dark:text-slate-300">
                        {u.roleCode === 'SUPER_ADMIN' ? 'Semua Bagian' : curDiv}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {canEdit && u.roleCode === 'USER' ? (
                      <select
                        aria-label={`Sub-Bagian ${u.name}`}
                        value={u.subDivisionScope || 'Seluruh Sub-Bagian'}
                        onChange={(e) => handleChangeUserSubDivisionScope(u, e.target.value)}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs max-w-[180px]"
                      >
                        <option value="Seluruh Sub-Bagian">Seluruh Sub-Bagian</option>
                        {subOpts
                          .filter((s) => s !== 'Seluruh Sub-Bagian')
                          .map((sub) => (
                            <option key={sub} value={sub}>
                              {sub}
                            </option>
                          ))}
                      </select>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400">
                        {u.roleCode === 'SUPER_ADMIN'
                          ? 'Seluruh Sub-Bagian'
                          : u.roleCode === 'ADMIN'
                            ? 'Semua Sub-Bagian di Bagiannya'
                            : u.roleCode === 'VIEWER'
                              ? 'Seluruh Sub-Bagian (Read-Only)'
                              : u.subDivisionScope || 'Seluruh Sub-Bagian'}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${u.status === 'Aktif' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                      {u.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleToggleUserStatus(u)}
                        className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-50"
                      >
                        {u.status === 'Aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Role Permission Matrix */}
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-blue-600 shrink-0" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                ATURAN LOGIKA MATRIKS AKSES PER ROLE
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Pilih role (Super Admin, Admin, User, Viewer) dan atur ceklist izin View, Create, Edit, Delete, serta Approval untuk 12 modul utama &amp; sub-modul.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <span>Role:</span>
              <select
                aria-label="Pilih role untuk edit hak akses"
                value={selectedRoleId}
                onChange={(e) => {
                  setSavedMsg(null);
                  setError(null);
                  setSelectedRoleId(e.target.value);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white"
              >
                {availableRoles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            {canModifySelectedRole && (
              <button
                type="button"
                onClick={handleResetRoleDefaults}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Standar
              </button>
            )}
            {canModifySelectedRole && (
              <button
                type="button"
                disabled={savingPerms}
                onClick={handleSavePermissions}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold"
              >
                <Save className="w-3.5 h-3.5" />
                {savingPerms ? 'Menyimpan...' : 'Simpan Hak Akses'}
              </button>
            )}
          </div>
        </div>

        {/* Active Role Logic Guardrail Summary */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${activeRoleRule.badgeClass}`}
              >
                {activeRoleRule.lockedFullAccess ? (
                  <Lock className="w-3 h-3" />
                ) : (
                  <ShieldCheck className="w-3 h-3" />
                )}
                Role Aktif: {activeRoleRule.label}
              </span>
              <span className="text-[11px] text-slate-600 dark:text-slate-300">
                {activeRoleRule.summary}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/80 dark:border-slate-800">
            <span className="inline-flex items-center gap-1">
              <Info className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <strong className="text-slate-700 dark:text-slate-200">Aturan Otomatis:</strong> Mengaktifkan{' '}
              <em>Create / Edit / Delete / Approval</em> otomatis mengaktifkan <em>View</em>; menonaktifkan{' '}
              <em>View</em> menonaktifkan seluruh aksi pada modul tersebut.
            </span>
          </div>
        </div>

        {/* Hierarchical 12-Section Matrix Table */}
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-bold text-slate-800 dark:text-slate-100 min-w-[280px]">
                  Modul &amp; Sub-Modul (12 Grup)
                </th>
                {PERMISSION_COLUMNS.map((col) => {
                  const editable = canModifySelectedRole && isFlagEditableForRole(selectedRoleCode, col.key);
                  const checkedCount = ROLE_MATRIX_ALL_KEYS.filter((k) => Boolean(permByKey.get(k)?.[col.key])).length;
                  const allChecked = checkedCount === ROLE_MATRIX_ALL_KEYS.length;
                  const someChecked = checkedCount > 0 && !allChecked;
                  const lockedOff = !activeRoleRule.lockedFullAccess && !isFlagEditableForRole(selectedRoleCode, col.key);

                  return (
                    <th key={col.key} className="px-3 py-2.5 font-bold text-center min-w-[92px]">
                      <div className="flex flex-col items-center gap-1">
                        <span className="inline-flex items-center gap-1 text-slate-800 dark:text-slate-100">
                          {col.label}
                          {(activeRoleRule.lockedFullAccess || lockedOff) && (
                            <Lock
                              className="w-3 h-3 text-slate-400"
                              aria-label={`Kolom ${col.label} terkunci untuk ${activeRoleRule.label}`}
                            />
                          )}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <IndeterminateCheckbox
                            checked={allChecked}
                            indeterminate={someChecked}
                            disabled={!editable}
                            onChange={() => toggleColumnFlag(col.key)}
                            ariaLabel={`Pilih semua ${col.label} untuk role ${activeRoleRule.label}`}
                            title={
                              activeRoleRule.lockedFullAccess
                                ? 'Super Admin selalu memiliki akses penuh.'
                                : lockedOff
                                  ? `Izin ${col.label} dikunci nonaktif untuk role ${activeRoleRule.label}.`
                                  : `Pilih / batalkan semua ${col.label}`
                            }
                          />
                          <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                            {checkedCount}/{ROLE_MATRIX_ALL_KEYS.length}
                          </span>
                        </div>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ROLE_MATRIX_TREE.map((group) => {
                if (group.children && group.children.length > 0) {
                  const childKeys = group.children.map((c) => c.key);
                  return (
                    <Fragment key={group.id}>
                      {/* Parent Group Header Row */}
                      <tr className="bg-slate-50/90 dark:bg-slate-900/50">
                        <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-sky-300 text-[11px] font-bold shrink-0">
                              {group.number}
                            </span>
                            <span>{group.label}</span>
                            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                              ({group.children.length} sub-modul)
                            </span>
                          </div>
                        </td>
                        {PERMISSION_COLUMNS.map((col) => {
                          const editable = canModifySelectedRole && isFlagEditableForRole(selectedRoleCode, col.key);
                          const count = childKeys.filter((k) => Boolean(permByKey.get(k)?.[col.key])).length;
                          const allChecked = count === childKeys.length;
                          const someChecked = count > 0 && !allChecked;
                          const lockedOff =
                            !activeRoleRule.lockedFullAccess && !isFlagEditableForRole(selectedRoleCode, col.key);

                          return (
                            <td key={col.key} className="px-3 py-2.5 text-center">
                              <IndeterminateCheckbox
                                checked={allChecked}
                                indeterminate={someChecked}
                                disabled={!editable}
                                onChange={() => toggleGroupFlag(childKeys, col.key)}
                                ariaLabel={`Toggle ${col.label} untuk seluruh grup ${group.label}`}
                                title={
                                  activeRoleRule.lockedFullAccess
                                    ? 'Super Admin selalu memiliki akses penuh.'
                                    : lockedOff
                                      ? `Izin ${col.label} dikunci nonaktif untuk role ${activeRoleRule.label}.`
                                      : `Aktifkan / nonaktifkan ${col.label} untuk seluruh ${group.label}`
                                }
                              />
                            </td>
                          );
                        })}
                      </tr>

                      {/* Child Sub-Module Rows */}
                      {group.children.map((child) => {
                        const entry =
                          permByKey.get(child.key) ?? getDefaultPermissionForRoleModule(selectedRoleCode, child.key);
                        return (
                          <tr
                            key={child.key}
                            className="hover:bg-blue-50/40 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="pl-11 pr-4 py-2 text-slate-700 dark:text-slate-200 font-medium">
                              <div className="flex items-center gap-2">
                                <span className="text-slate-400 select-none">
                                  {group.number === 1 ? '–' : '·'}
                                </span>
                                <span>{child.label}</span>
                              </div>
                            </td>
                            {PERMISSION_COLUMNS.map((col) => {
                              const editable =
                                canModifySelectedRole && isFlagEditableForRole(selectedRoleCode, col.key);
                              const lockedOff =
                                !activeRoleRule.lockedFullAccess &&
                                !isFlagEditableForRole(selectedRoleCode, col.key);

                              return (
                                <td key={col.key} className="px-3 py-2 text-center">
                                  <IndeterminateCheckbox
                                    checked={Boolean(entry[col.key])}
                                    disabled={!editable}
                                    onChange={() => togglePermFlag(child.key, col.key)}
                                    ariaLabel={`${col.label} untuk ${group.label} - ${child.label}`}
                                    title={
                                      activeRoleRule.lockedFullAccess
                                        ? 'Super Admin selalu memiliki akses penuh.'
                                        : lockedOff
                                          ? `Izin ${col.label} dikunci nonaktif untuk role ${activeRoleRule.label}.`
                                          : `${col.label} · ${child.label}`
                                    }
                                  />
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </Fragment>
                  );
                }

                // Standalone Module Row (2, 3, 6, 7, 8, 9, 10, 11, 12)
                const mKey = group.moduleKey ?? group.id;
                const entry = permByKey.get(mKey) ?? getDefaultPermissionForRoleModule(selectedRoleCode, mKey);

                return (
                  <tr key={group.id} className="hover:bg-blue-50/40 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-bold shrink-0">
                          {group.number}
                        </span>
                        <span>{group.label}</span>
                      </div>
                    </td>
                    {PERMISSION_COLUMNS.map((col) => {
                      const editable = canModifySelectedRole && isFlagEditableForRole(selectedRoleCode, col.key);
                      const lockedOff =
                        !activeRoleRule.lockedFullAccess && !isFlagEditableForRole(selectedRoleCode, col.key);

                      return (
                        <td key={col.key} className="px-3 py-2.5 text-center">
                          <IndeterminateCheckbox
                            checked={Boolean(entry[col.key])}
                            disabled={!editable}
                            onChange={() => togglePermFlag(mKey, col.key)}
                            ariaLabel={`${col.label} untuk ${group.label}`}
                            title={
                              activeRoleRule.lockedFullAccess
                                ? 'Super Admin selalu memiliki akses penuh.'
                                : lockedOff
                                  ? `Izin ${col.label} dikunci nonaktif untuk role ${activeRoleRule.label}.`
                                  : `${col.label} · ${group.label}`
                            }
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create User Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleCreateUser} className="w-full max-w-md rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Tambah Akun Pengguna GA</h2>
            <div>
              <label className="block text-xs font-semibold mb-1">Nama Lengkap</label>
              <input type="text" required value={uName} onChange={(e) => setUName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Alamat Gmail / Email</label>
                <input type="email" required value={uEmail} onChange={(e) => setUEmail(e.target.value)} placeholder="nama.anda@gmail.com" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">ID Pegawai</label>
                <input type="text" value={uEmpId} onChange={(e) => setUEmpId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Role</label>
                <select value={uRoleId} onChange={(e) => setURoleId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                  {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Departemen</label>
                <select value={uDeptId} onChange={(e) => setUDeptId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Cakupan Bagian</label>
                <select
                  value={uRoleId === 'role-user' && uDivScope === 'Semua Bagian' ? 'Driver & Transport' : uDivScope}
                  onChange={(e) => {
                    const next = e.target.value;
                    setUDivScope(next);
                    const subs = GA_DIVISION_CATALOG.find((d) => d.division === next)?.subDivisions ?? ['Seluruh Sub-Bagian'];
                    setUSubDivScope(next === 'Semua Bagian' ? 'Seluruh Sub-Bagian' : subs[0] ?? 'Seluruh Sub-Bagian');
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  {GA_DIVISION_CATALOG.filter(
                    (d) => uRoleId !== 'role-user' || d.division !== 'Semua Bagian',
                  ).map((d) => (
                    <option key={d.division} value={d.division}>
                      {d.division}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Cakupan Sub-Bagian</label>
                <select
                  value={uSubDivScope}
                  onChange={(e) => setUSubDivScope(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="Seluruh Sub-Bagian">Seluruh Sub-Bagian</option>
                  {(GA_DIVISION_CATALOG.find((d) => d.division === uDivScope)?.subDivisions ?? [])
                    .filter((s) => s !== 'Seluruh Sub-Bagian')
                    .map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Kata Sandi Awal (min. 6 karakter)</label>
              <input type="password" required minLength={6} value={uPassword} onChange={(e) => setUPassword(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Simpan Pengguna</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ==================== SETTINGS & AUDIT TRAIL MODULE ====================
interface SettingsModuleProps {
  token: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
}

export function SettingsModule({ token, roleCode, permissions }: SettingsModuleProps) {
  const [settings, setSettings] = useState<AppSettings>({
    companyName: '',
    divisionName: '',
    hospitalAddress: '',
    city: '',
    approvalTitle: '',
    approverName: '',
  });
  const [logs, setLogs] = useState<ActivityLogRecord[]>([]);
  const [saved, setSaved] = useState(false);
  const canEdit = hasModulePermission(roleCode, permissions, 'settings', 'edit');

  useEffect(() => {
    erpApi
      .getSettings(token)
      .then((r) =>
        setSettings((prev) => ({
          ...prev,
          ...(r.settings ?? {}),
          companyName: r.settings?.companyName ?? prev.companyName ?? '',
          divisionName: r.settings?.divisionName ?? prev.divisionName ?? '',
          hospitalAddress: r.settings?.hospitalAddress ?? prev.hospitalAddress ?? '',
          city: r.settings?.city ?? prev.city ?? '',
          approvalTitle: r.settings?.approvalTitle ?? prev.approvalTitle ?? '',
          approverName: r.settings?.approverName ?? prev.approverName ?? '',
        })),
      )
      .catch(() => {});
    erpApi.getActivityLogs(token, 60).then((r) => setLogs(r.logs ?? [])).catch(() => {});
  }, [token]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    await erpApi.updateSettings(token, settings);
    setSaved(true);
    const refreshed = await erpApi.getActivityLogs(token, 60);
    setLogs(refreshed.logs);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Pengaturan Sistem & Jejak Audit</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Konfigurasi profil rumah sakit untuk kop laporan resmi serta log aktivitas seluruh pengguna.
        </p>
      </div>

      {saved && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">
          Pengaturan organisasi dan format pengesahan laporan berhasil disimpan.
        </div>
      )}

      <form onSubmit={handleSave} className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Nama Organisasi / Rumah Sakit</label>
            <input type="text" disabled={!canEdit} value={settings.companyName ?? ''} onChange={(e) => setSettings({ ...settings, companyName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Nama Divisi</label>
            <input type="text" disabled={!canEdit} value={settings.divisionName ?? ''} onChange={(e) => setSettings({ ...settings, divisionName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold mb-1">Alamat Lengkap</label>
            <input type="text" disabled={!canEdit} value={settings.hospitalAddress ?? ''} onChange={(e) => setSettings({ ...settings, hospitalAddress: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Jabatan Penyetuju Laporan</label>
            <input type="text" disabled={!canEdit} value={settings.approvalTitle ?? ''} onChange={(e) => setSettings({ ...settings, approvalTitle: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Nama Penyetuju Laporan</label>
            <input type="text" disabled={!canEdit} value={settings.approverName ?? ''} onChange={(e) => setSettings({ ...settings, approverName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs" />
          </div>
        </div>
        {canEdit && (
          <div className="flex justify-end">
            <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">
              <Save className="w-3.5 h-3.5" />
              Simpan Pengaturan
            </button>
          </div>
        )}
      </form>

      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
          Activity Log / Audit Trail ({logs.length} Entri Terbaru)
        </h2>
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-3 py-2 font-semibold">Waktu</th>
                <th className="px-3 py-2 font-semibold">Pengguna & Role</th>
                <th className="px-3 py-2 font-semibold">Modul & Aksi</th>
                <th className="px-3 py-2 font-semibold">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-3 py-2 font-mono text-slate-500 whitespace-nowrap">{l.createdAt.slice(0, 19).replace('T', ' ')}</td>
                  <td className="px-3 py-2">{l.userName} ({l.userRole})</td>
                  <td className="px-3 py-2 font-mono text-blue-600">{l.moduleKey} · {l.action}</td>
                  <td className="px-3 py-2">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ==================== DASHBOARD ACCESS RULES SETTINGS (SUPER ADMIN ONLY) ====================
interface DashboardAccessSettingsModuleProps {
  token: string;
  roleCode: ErpRoleCode;
  onRulesUpdated: (rules: DashboardAccessRules) => void;
}

const SINGLE_DIVISION_CHOICES = GA_DIVISION_CATALOG.filter((d) => d.division !== 'Semua Bagian').map(
  (d) => d.division,
);

export function DashboardAccessSettingsModule({
  token,
  roleCode,
  onRulesUpdated,
}: DashboardAccessSettingsModuleProps) {
  const [rules, setRules] = useState<DashboardAccessRules>(() => getDefaultDashboardAccessRules());
  const [users, setUsers] = useState<ErpUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rulesRes, usersRes] = await Promise.all([
        erpApi.getDashboardAccessRules(token),
        erpApi.getUsersAndRoles(token),
      ]);
      setRules(rulesRes.rules);
      setUsers(usersRes.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengaturan hak akses dashboard.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (roleCode === 'SUPER_ADMIN') {
      loadData();
    }
  }, [roleCode, loadData]);

  if (roleCode !== 'SUPER_ADMIN') {
    return (
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-red-200 dark:border-red-900/50 p-8 text-center space-y-2">
        <div className="text-base font-bold text-red-600">Akses Terbatas</div>
        <p className="text-xs text-slate-500">
          Hanya Super Admin yang dapat mengubah aturan hak akses sub-menu Dashboard.
        </p>
      </div>
    );
  }

  const handleToggleSubMenuFlag = (
    subMenuId: DashboardOperationalSubMenuId,
    field: 'adminAllowed' | 'adminCanCreate' | 'adminCanUpdate' | 'userAllowed' | 'userCanInput',
  ) => {
    setRules((prev) => ({
      ...prev,
      subMenus: prev.subMenus.map((entry) =>
        entry.subMenuId === subMenuId ? { ...entry, [field]: !entry[field] } : entry,
      ),
    }));
  };

  const handleUserSingleSubMenuChange = (userId: string, value: string) => {
    setRules((prev) => {
      const nextOverrides = { ...prev.userOverrides };
      if (!value) {
        delete nextOverrides[userId];
      } else {
        nextOverrides[userId] = {
          ...(nextOverrides[userId] ?? {}),
          allowedSubMenu: value as DashboardOperationalSubMenuId,
        };
      }
      return { ...prev, userOverrides: nextOverrides };
    });
  };

  const handleAdminSubMenusToggle = (userId: string, subMenuId: DashboardOperationalSubMenuId) => {
    setRules((prev) => {
      const nextOverrides = { ...prev.userOverrides };
      const current = nextOverrides[userId]?.allowedSubMenus ?? [];
      const updated = current.includes(subMenuId)
        ? current.filter((id) => id !== subMenuId)
        : [...current, subMenuId];
      if (updated.length === 0) {
        const rest = { ...(nextOverrides[userId] ?? {}) };
        delete rest.allowedSubMenus;
        if (!rest.allowedSubMenu) delete nextOverrides[userId];
        else nextOverrides[userId] = rest;
      } else {
        nextOverrides[userId] = { ...(nextOverrides[userId] ?? {}), allowedSubMenus: updated };
      }
      return { ...prev, userOverrides: nextOverrides };
    });
  };

  const handleChangeAccountDivision = async (u: ErpUser, nextDivision: string) => {
    setError(null);
    setNotice(null);
    try {
      const subs =
        GA_DIVISION_CATALOG.find((d) => d.division === nextDivision)?.subDivisions ?? ['Seluruh Sub-Bagian'];
      await erpApi.updateUser(token, u.id, {
        divisionScope: nextDivision,
        subDivisionScope: nextDivision === 'Semua Bagian' ? 'Seluruh Sub-Bagian' : subs[0] ?? 'Seluruh Sub-Bagian',
      });
      await loadData();
      setNotice(`Bagian untuk ${u.name} diperbarui ke ${nextDivision}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui bagian akun.');
    }
  };

  const handleSaveRules = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await erpApi.updateDashboardAccessRules(token, rules);
      setRules(res.rules);
      onRulesUpdated(res.rules);
      setNotice('Aturan hak akses sub-menu Dashboard berhasil disimpan & langsung diterapkan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan aturan hak akses Dashboard.');
    } finally {
      setSaving(false);
    }
  };

  const nonSuperUsers = users.filter((u) => u.roleCode !== 'SUPER_ADMIN');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-sky-400" />
            Aturan Hak Akses Sub-Menu Dashboard
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Atur izin akses seluruh sub-menu Dashboard untuk Super Admin, Admin (sesuai Bagian), dan User (hanya 1 Bagian &amp; 1 Sub-Menu).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => {
              setRules(getDefaultDashboardAccessRules());
              setNotice('Draf direset ke pengaturan standar. Klik Simpan untuk menerapkan.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Standar
          </button>
          <button
            type="button"
            disabled={saving || loading}
            onClick={handleSaveRules}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Menyimpan...' : 'Simpan Aturan Akses'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Ringkasan 3 Aturan Peran */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-blue-200 dark:border-sky-900 p-4 space-y-1">
          <div className="text-xs font-bold text-blue-700 dark:text-sky-400">Super Admin</div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            Mengakses seluruh 6 sub-menu Dashboard dan semua Bagian secara penuh (tidak dapat dibatasi).
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4 space-y-1">
          <div className="text-xs font-bold text-slate-900 dark:text-white">Admin Bagian</div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            Mengakses sub-menu Dashboard yang diaktifkan di bawah, tersaring otomatis sesuai Bagian masing-masing.
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4 space-y-1">
          <div className="text-xs font-bold text-slate-900 dark:text-white">User</div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            Dibatasi pada 1 Bagian saja dan 1 Sub-Menu Dashboard yang ditugaskan oleh Super Admin.
          </p>
        </div>
      </div>

      {/* Kebijakan Pembatasan Umum */}
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">Kebijakan Umum Pembatasan Bagian &amp; Sub-Menu</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(rules.enforceAdminDivisionScope)}
              onChange={(e) =>
                setRules((prev) => ({ ...prev, enforceAdminDivisionScope: e.target.checked }))
              }
              className="mt-0.5 rounded border-slate-300 text-blue-600"
            />
            <div className="text-xs space-y-0.5">
              <div className="font-semibold text-slate-900 dark:text-white">
                Batasi Admin sesuai Bagian masing-masing
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Admin hanya dapat melihat, menginput, dan mengubah data Dashboard milik Bagian yang ditetapkan pada akunnya.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(rules.enforceUserSingleDivision)}
              onChange={(e) =>
                setRules((prev) => ({ ...prev, enforceUserSingleDivision: e.target.checked }))
              }
              className="mt-0.5 rounded border-slate-300 text-blue-600"
            />
            <div className="text-xs space-y-0.5">
              <div className="font-semibold text-slate-900 dark:text-white">
                Batasi User pada 1 Sub-Menu &amp; 1 Bagian saja
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                User otomatis diarahkan ke 1 sub-menu Dashboard dan hanya melihat data 1 Bagian yang ditugaskan.
              </p>
            </div>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Sub-Menu Dashboard Default untuk User (1 Sub-Menu)
            </label>
            <select
              value={rules.userDefaultSubMenu ?? 'dashboard-facility-tour'}
              onChange={(e) =>
                setRules((prev) => ({
                  ...prev,
                  userDefaultSubMenu: e.target.value as DashboardOperationalSubMenuId,
                }))
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
            >
              {DASHBOARD_SUB_MENU_CATALOG.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Bagian Fallback Default untuk User (Jika Akun Belum Dipilih Bagian)
            </label>
            <select
              value={rules.userDefaultDivisionScope ?? 'Driver & Transport'}
              onChange={(e) =>
                setRules((prev) => ({ ...prev, userDefaultDivisionScope: e.target.value }))
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
            >
              {SINGLE_DIVISION_CHOICES.map((div) => (
                <option key={div} value={div}>
                  {div}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Matriks Hak Akses 6 Sub-Menu Dashboard */}
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Matriks Izin 6 Sub-Menu Dashboard (Admin &amp; User)
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Super Admin selalu memiliki izin penuh pada keenam sub-menu.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Sub-Menu Dashboard</th>
                <th className="px-3 py-2.5 font-semibold text-center">Admin: Lihat</th>
                <th className="px-3 py-2.5 font-semibold text-center">Admin: Input</th>
                <th className="px-3 py-2.5 font-semibold text-center">Admin: Ubah Status</th>
                <th className="px-3 py-2.5 font-semibold text-center">User: Akses Sub-Menu</th>
                <th className="px-3 py-2.5 font-semibold text-center">User: Input Terbatas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rules.subMenus.map((row) => (
                <tr key={row.subMenuId}>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-900 dark:text-white">{row.label}</div>
                    <div className="text-[10px] font-mono text-slate-400">{row.subMenuId}</div>
                  </td>
                  {(['adminAllowed', 'adminCanCreate', 'adminCanUpdate', 'userAllowed', 'userCanInput'] as const).map(
                    (field) => (
                      <td key={field} className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          aria-label={`${row.label} ${field}`}
                          checked={Boolean(row[field])}
                          onChange={() => handleToggleSubMenuFlag(row.subMenuId, field)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Penetapan Bagian & Sub-Menu Khusus per Akun */}
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Penetapan Bagian &amp; Sub-Menu Dashboard per Akun (Admin &amp; User)
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Tentukan Bagian (1 Bagian untuk User, atau Bagian kelolaan Admin) dan sub-menu Dashboard khusus per pengguna.
          </p>
        </div>

        {loading ? (
          <p className="text-xs text-slate-400 py-4">Memuat daftar akun pengguna...</p>
        ) : nonSuperUsers.length === 0 ? (
          <p className="text-xs text-slate-400 py-4">
            Belum ada akun Admin atau User terdaftar. Tambahkan akun melalui tab User Management.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Pengguna</th>
                  <th className="px-3 py-2.5 font-semibold">Peran</th>
                  <th className="px-3 py-2.5 font-semibold">Bagian (Division)</th>
                  <th className="px-3 py-2.5 font-semibold">Sub-Menu Dashboard yang Diizinkan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {nonSuperUsers.map((u) => {
                  const ov = rules.userOverrides[u.id] ?? {};
                  const curDiv =
                    u.roleCode === 'USER' && (!u.divisionScope || u.divisionScope === 'Semua Bagian')
                      ? rules.userDefaultDivisionScope
                      : u.divisionScope || 'Semua Bagian';
                  return (
                    <tr key={u.id}>
                      <td className="px-3 py-3 align-top">
                        <div className="font-semibold text-slate-900 dark:text-white">{u.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">{u.email}</div>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold">
                          {u.roleName}
                        </span>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <select
                          aria-label={`Tetapkan bagian ${u.name}`}
                          value={curDiv}
                          onChange={(e) => handleChangeAccountDivision(u, e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs max-w-[200px]"
                        >
                          {GA_DIVISION_CATALOG.filter(
                            (d) =>
                              u.roleCode !== 'USER' ||
                              !rules.enforceUserSingleDivision ||
                              d.division !== 'Semua Bagian',
                          ).map((d) => (
                            <option key={d.division} value={d.division}>
                              {d.division}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-3 align-top">
                        {u.roleCode === 'USER' ? (
                          <select
                            aria-label={`Sub-menu dashboard ${u.name}`}
                            value={ov.allowedSubMenu ?? ''}
                            onChange={(e) => handleUserSingleSubMenuChange(u.id, e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs w-full max-w-[260px]"
                          >
                            <option value="">
                              Ikuti Default ({DASHBOARD_SUB_MENU_CATALOG.find((c) => c.id === rules.userDefaultSubMenu)?.label})
                            </option>
                            {DASHBOARD_SUB_MENU_CATALOG.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.label} (1 Sub-Menu)
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="space-y-1">
                            <div className="text-[10px] text-slate-400">
                              {(ov.allowedSubMenus?.length ?? 0) === 0
                                ? 'Mengikuti Matriks Global Admin (centang di bawah untuk khusus)'
                                : `Khusus ${ov.allowedSubMenus!.length} sub-menu terpilih:`}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {DASHBOARD_SUB_MENU_CATALOG.map((item) => {
                                const checked = ov.allowedSubMenus?.includes(item.id) ?? false;
                                return (
                                  <label
                                    key={item.id}
                                    className="inline-flex items-center gap-1 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => handleAdminSubMenusToggle(u.id, item.id)}
                                      className="rounded border-slate-300 text-blue-600"
                                    />
                                    <span>{item.label}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

