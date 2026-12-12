import { Download, History, Plus, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AccessCardRecord,
  CardHistoryRecord,
  DepartmentRecord,
  ErpRoleCode,
  MasterItemRecord,
  ParkingCardRecord,
  RolePermissionEntry,
} from '../../../types/erp';
import { erpApi } from '../../../utils/erpApi';
import { hasModulePermission } from '../../../utils/erpLogic';
import { exportRowsToExcel } from '../../../utils/exportUtils';
import { OperationalChecklistPanel } from '../OperationalChecklistPanel';

interface CardsModuleProps {
  kind: 'parking' | 'access';
  token: string;
  roleCode: ErpRoleCode;
  permissions: RolePermissionEntry[];
  userName: string;
  departments: DepartmentRecord[];
  masterItems: MasterItemRecord[];
  onChecklistChanged?: () => void | Promise<void>;
}

export function CardsModule({
  kind,
  token,
  roleCode,
  permissions,
  userName,
  departments,
  masterItems,
  onChecklistChanged,
}: CardsModuleProps) {
  const moduleKey = kind === 'parking' ? 'parking-cards' : 'access-cards';
  const [parkingCards, setParkingCards] = useState<ParkingCardRecord[]>([]);
  const [accessCards, setAccessCards] = useState<AccessCardRecord[]>([]);
  const [history, setHistory] = useState<CardHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showHistory, setShowHistory] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [actionCard, setActionCard] = useState<(ParkingCardRecord | AccessCardRecord) | null>(null);
  const [actionType, setActionType] = useState<'activate' | 'deactivate' | 'block' | 'lost' | 'return' | 'replace' | 'update_level'>('activate');
  const [actionNotes, setActionNotes] = useState('');
  const [replacementNum, setReplacementNum] = useState('');
  const [newAccessLevel, setNewAccessLevel] = useState('');
  const [newAccessLoc, setNewAccessLoc] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Create form
  const [cardNumber, setCardNumber] = useState('');
  const [holderName, setHolderName] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [cardType, setCardType] = useState('Kartu Member Karyawan');
  const [accessLevel, setAccessLevel] = useState('Level 3 — Area Umum & Kantor GA');
  const [accessLocation, setAccessLocation] = useState('Gedung Utama');
  const [expirationDate, setExpirationDate] = useState('2027-11-30');
  const [notes, setNotes] = useState('');

  const canCreate = hasModulePermission(roleCode, permissions, moduleKey, 'create');
  const canEdit = hasModulePermission(roleCode, permissions, moduleKey, 'edit');

  const cardTypeOptions = masterItems.filter((m) => m.categoryType === 'card_type');
  const accessLevelOptions = masterItems.filter((m) => m.categoryType === 'access_level');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (kind === 'parking') {
        const res = await erpApi.getParkingCards(token);
        setParkingCards(res.cards);
        setHistory(res.history);
      } else {
        const res = await erpApi.getAccessCards(token);
        setAccessCards(res.cards);
        setHistory(res.history);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data kartu.');
    } finally {
      setLoading(false);
    }
  }, [kind, token]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!departmentId && departments[0]) setDepartmentId(departments[0].id);
  }, [departments, departmentId]);

  const rows = kind === 'parking' ? parkingCards : accessCards;

  const filtered = useMemo(() => {
    return rows.filter((c) => {
      const q = search.trim().toLowerCase();
      if (
        q &&
        !c.cardNumber.toLowerCase().includes(q) &&
        !c.holderName.toLowerCase().includes(q) &&
        !c.employeeId.toLowerCase().includes(q) &&
        !c.departmentName.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      return true;
    });
  }, [rows, search, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      if (kind === 'parking') {
        await erpApi.createParkingCard(token, {
          cardNumber,
          holderName,
          employeeId,
          departmentId,
          vehiclePlate,
          cardType,
          expirationDate,
          notes,
        });
      } else {
        await erpApi.createAccessCard(token, {
          cardNumber,
          holderName,
          employeeId,
          departmentId,
          accessLevel,
          accessLocation,
          expirationDate,
          notes,
        });
      }
      setCreateOpen(false);
      setCardNumber('');
      setHolderName('');
      setEmployeeId('');
      setVehiclePlate('');
      setNotes('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menerbitkan kartu.');
    }
  };

  const handleActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionCard) return;
    setError(null);
    try {
      const payload = {
        action: actionType,
        notes: actionNotes,
        replacementCardNumber: replacementNum,
        accessLevel: newAccessLevel,
        accessLocation: newAccessLoc,
      };
      if (kind === 'parking') {
        await erpApi.actionParkingCard(token, actionCard.id, payload);
      } else {
        await erpApi.actionAccessCard(token, actionCard.id, payload);
      }
      setActionCard(null);
      setActionNotes('');
      setReplacementNum('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status kartu.');
    }
  };

  const statusColor = (status: string) => {
    if (status === 'Active') return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300';
    if (status === 'Blocked') return 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300';
    if (status === 'Lost') return 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300';
    if (status === 'Returned') return 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-sky-300';
    return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
  };

  const handleExport = () => {
    if (kind === 'parking') {
      exportRowsToExcel(
        'Laporan-Parking-Card',
        'Laporan Manajemen Kartu Parkir (Parking Card)',
        ['No Kartu', 'Pemegang', 'ID Pegawai', 'Departemen', 'Plat Nomor', 'Tipe Kartu', 'Masa Berlaku', 'Status'],
        (filtered as ParkingCardRecord[]).map((c) => ({
          'No Kartu': c.cardNumber,
          Pemegang: c.holderName,
          'ID Pegawai': c.employeeId,
          Departemen: c.departmentName,
          'Plat Nomor': c.vehiclePlate,
          'Tipe Kartu': c.cardType,
          'Masa Berlaku': c.expirationDate,
          Status: c.status,
        })),
        { generatedBy: userName },
      );
    } else {
      exportRowsToExcel(
        'Laporan-Access-Card',
        'Laporan Manajemen Kartu Akses (Access Card)',
        ['No Kartu', 'Pemegang', 'ID Pegawai', 'Departemen', 'Level Akses', 'Lokasi Akses', 'Masa Berlaku', 'Status'],
        (filtered as AccessCardRecord[]).map((c) => ({
          'No Kartu': c.cardNumber,
          Pemegang: c.holderName,
          'ID Pegawai': c.employeeId,
          Departemen: c.departmentName,
          'Level Akses': c.accessLevel,
          'Lokasi Akses': c.accessLocation,
          'Masa Berlaku': c.expirationDate,
          Status: c.status,
        })),
        { generatedBy: userName },
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {kind === 'parking' ? 'Parking Card Management' : 'Access Card Management'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {kind === 'parking'
              ? 'Registrasi, aktivasi, blokir, pelaporan kartu hilang, dan penggantian kartu parkir.'
              : 'Pengelolaan kartu akses pintu ruangan, level otorisasi area, pengembalian, dan audit riwayat.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHistory((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-xs font-medium"
          >
            <History className="w-3.5 h-3.5" />
            {showHistory ? 'Lihat Daftar Kartu' : `Riwayat (${history.length})`}
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Registrasi Kartu
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Status summary */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {['Active', 'Inactive', 'Blocked', 'Lost', 'Returned'].map((st) => (
          <div key={st} className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-3.5">
            <div className="text-[11px] text-slate-500">{st}</div>
            <div className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-0.5">
              {rows.filter((r) => r.status === st).length}
            </div>
          </div>
        ))}
      </div>

      {!showHistory ? (
        <>
          <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nomor kartu, pemegang, ID pegawai, atau departemen..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
              />
            </div>
            <select
              aria-label="Filter status kartu"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs"
            >
              <option value="ALL">Semua Status</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
              <option value="Blocked">Blocked</option>
              <option value="Lost">Lost</option>
              <option value="Returned">Returned</option>
            </select>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 font-semibold">No. Kartu</th>
                  <th className="px-4 py-3 font-semibold">Pemegang & ID</th>
                  <th className="px-4 py-3 font-semibold">Departemen</th>
                  <th className="px-4 py-3 font-semibold">{kind === 'parking' ? 'Plat & Tipe' : 'Level & Lokasi Akses'}</th>
                  <th className="px-4 py-3 font-semibold">Berlaku s/d</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi Siklus Kartu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">Memuat data kartu...</td></tr>
                ) : filtered.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">Tidak ada kartu sesuai pencarian.</td></tr>
                ) : (
                  filtered.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3 font-mono font-semibold text-blue-600 dark:text-sky-400">{c.cardNumber}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{c.holderName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{c.employeeId}</div>
                      </td>
                      <td className="px-4 py-3">{c.departmentName}</td>
                      <td className="px-4 py-3">
                        {kind === 'parking' ? (
                          <>
                            <div className="font-mono font-semibold">{(c as ParkingCardRecord).vehiclePlate}</div>
                            <div className="text-[11px] text-slate-500">{(c as ParkingCardRecord).cardType}</div>
                          </>
                        ) : (
                          <>
                            <div className="font-medium text-slate-900 dark:text-white">{(c as AccessCardRecord).accessLevel}</div>
                            <div className="text-[11px] text-slate-500">{(c as AccessCardRecord).accessLocation}</div>
                          </>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono">{c.expirationDate}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${statusColor(c.status)}`}>
                          {c.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setActionCard(c);
                              setActionType(c.status === 'Active' ? 'block' : 'activate');
                              if (kind === 'access') {
                                setNewAccessLevel((c as AccessCardRecord).accessLevel ?? '');
                                setNewAccessLoc((c as AccessCardRecord).accessLocation ?? '');
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Kelola Status
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-semibold">Waktu</th>
                <th className="px-4 py-3 font-semibold">Aksi</th>
                <th className="px-4 py-3 font-semibold">Petugas</th>
                <th className="px-4 py-3 font-semibold">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="px-4 py-3 font-mono">{h.createdAt.slice(0, 16).replace('T', ' ')}</td>
                  <td className="px-4 py-3 font-semibold text-blue-600">{h.action}</td>
                  <td className="px-4 py-3">{h.actor}</td>
                  <td className="px-4 py-3">{h.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Card Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleCreate} className="w-full max-w-lg rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Registrasi {kind === 'parking' ? 'Parking Card' : 'Access Card'} Baru
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Nomor Kartu (Opsional)</label>
                <input type="text" value={cardNumber} onChange={(e) => setCardNumber(e.target.value)} placeholder="Otomatis jika kosong" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">ID Pegawai / Vendor</label>
                <input type="text" required value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} placeholder="EMP-2099" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Nama Pemegang Kartu</label>
                <input type="text" required value={holderName} onChange={(e) => setHolderName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Departemen</label>
                <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
            </div>

            {kind === 'parking' ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Plat Nomor Kendaraan</label>
                  <input type="text" required value={vehiclePlate} onChange={(e) => setVehiclePlate(e.target.value)} placeholder="B 1234 ABC" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Tipe Kartu</label>
                  <select value={cardType} onChange={(e) => setCardType(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                    {cardTypeOptions.length > 0
                      ? cardTypeOptions.map((ct) => <option key={ct.id} value={ct.name}>{ct.name}</option>)
                      : <option value="Kartu Member Karyawan">Kartu Member Karyawan</option>}
                  </select>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Level Akses</label>
                  <select value={accessLevel} onChange={(e) => setAccessLevel(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                    {accessLevelOptions.length > 0
                      ? accessLevelOptions.map((al) => <option key={al.id} value={al.name}>{al.name}</option>)
                      : <option value="Level 3 — Area Umum & Kantor GA">Level 3 — Area Umum & Kantor GA</option>}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Lokasi Akses Pintu</label>
                  <input type="text" value={accessLocation} onChange={(e) => setAccessLocation(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Berlaku Sampai</label>
                <input type="date" value={expirationDate} onChange={(e) => setExpirationDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Catatan</label>
                <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Terbitkan & Aktivasi</button>
            </div>
          </form>
        </div>
      )}

      {/* Card Action Modal */}
      {actionCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleActionSubmit} className="w-full max-w-md rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-blue-600" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Tindakan Kartu {actionCard.cardNumber}
              </h2>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Pilih Tindakan</label>
              <select
                value={actionType}
                onChange={(e) => setActionType(e.target.value as typeof actionType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                <option value="activate">Aktivasi Kartu (Active)</option>
                <option value="deactivate">Nonaktifkan Kartu (Inactive)</option>
                <option value="block">Blokir Kartu (Blocked)</option>
                <option value="lost">Laporkan Hilang (Lost)</option>
                <option value="return">Pengembalian Kartu (Returned)</option>
                <option value="replace">Penggantian Kartu Baru (Replace)</option>
                {kind === 'access' && <option value="update_level">Ubah Level & Lokasi Akses</option>}
              </select>
            </div>

            {actionType === 'replace' && (
              <div>
                <label className="block text-xs font-semibold mb-1">Nomor Kartu Pengganti</label>
                <input type="text" required value={replacementNum} onChange={(e) => setReplacementNum(e.target.value)} placeholder="PRK-2026-NEW" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
              </div>
            )}

            {kind === 'access' && actionType === 'update_level' && (
              <>
                <div>
                  <label className="block text-xs font-semibold mb-1">Level Akses Baru</label>
                  <select value={newAccessLevel} onChange={(e) => setNewAccessLevel(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                    {accessLevelOptions.map((al) => <option key={al.id} value={al.name}>{al.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Lokasi Akses Baru</label>
                  <input type="text" value={newAccessLoc} onChange={(e) => setNewAccessLoc(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">Alasan / Catatan Audit</label>
              <input type="text" value={actionNotes} onChange={(e) => setActionNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setActionCard(null)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Terapkan</button>
            </div>
          </form>
        </div>
      )}
      <OperationalChecklistPanel
        token={token}
        userName={userName}
        roleCode={roleCode}
        divisionScope="Pengelolaan Parkir"
        subDivisionScope={kind === 'parking' ? 'Kartu Parkir' : 'Kartu Akses'}
        canCreate={canCreate}
        canEdit={canEdit || (roleCode === 'USER' && canCreate)}
        onChanged={onChecklistChanged}
      />
    </div>
  );
}
