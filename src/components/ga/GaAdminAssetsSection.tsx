import { CheckCircle2, FileBadge2, Package, Plus, Users, Wallet } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type {
  AsetRecord,
  AuthUser,
  BagianId,
  BudgetRecord,
  GaDashboardData,
  IjinRecord,
} from '../../types/ga';
import { gaApi } from '../../utils/api';
import { calculateBudgetSummary, canPerformAction, formatRupiah } from '../../utils/gaLogic';

interface GaAdminAssetsSectionProps {
  data: GaDashboardData;
  authUser: AuthUser;
  token: string;
  onAsetCreated: (record: AsetRecord) => void;
  onIjinCreated: (record: IjinRecord) => void;
  onBudgetCreated: (record: BudgetRecord) => void;
  onBudgetUpdated: (record: BudgetRecord) => void;
}

export function GaAdminAssetsSection({
  data,
  authUser,
  token,
  onAsetCreated,
  onIjinCreated,
  onBudgetCreated,
  onBudgetUpdated,
}: GaAdminAssetsSectionProps) {
  const [activeSub, setActiveSub] = useState<'aset' | 'ijin' | 'budget'>('budget');
  const canApproveBudget = canPerformAction(authUser.role, 'approve_budget');
  const canManageAssets = canPerformAction(authUser.role, 'manage_aset_ijin');

  // Aset form
  const [asetKode, setAsetKode] = useState('');
  const [asetNama, setAsetNama] = useState('');
  const [asetBagian, setAsetBagian] = useState<BagianId>('aset');
  const [asetLokasi, setAsetLokasi] = useState('');

  // Ijin form
  const [ijinNama, setIjinNama] = useState('');
  const [ijinInstansi, setIjinInstansi] = useState('');
  const [ijinNomor, setIjinNomor] = useState('');
  const [ijinBerlaku, setIjinBerlaku] = useState('2028-01-01');

  // Budget form
  const [bdgBagian, setBdgBagian] = useState<BagianId>('security');
  const [bdgPos, setBdgPos] = useState('');
  const [bdgPagu, setBdgPagu] = useState('25000000');

  const budgetSum = calculateBudgetSummary(data.budget);

  const handleAddAset = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const created = await gaApi.createAset(token, {
        kode: asetKode,
        nama: asetNama,
        bagian: asetBagian,
        lokasi: asetLokasi,
        kondisi: 'Baik',
      });
      onAsetCreated(created);
      setAsetKode('');
      setAsetNama('');
      setAsetLokasi('');
    } catch {
      // ignore
    }
  };

  const handleAddIjin = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const created = await gaApi.createIjin(token, {
        namaIjin: ijinNama,
        instansiPenerbit: ijinInstansi,
        nomorDokumen: ijinNomor,
        berlakuHingga: ijinBerlaku,
        status: 'Aktif',
      });
      onIjinCreated(created);
      setIjinNama('');
      setIjinInstansi('');
      setIjinNomor('');
    } catch {
      // ignore
    }
  };

  const handleAddBudget = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const created = await gaApi.createBudget(token, {
        bagian: bdgBagian,
        posAnggaran: bdgPos,
        periode: 'Nov 2026',
        pagu: Number(bdgPagu),
        realisasi: 0,
      });
      onBudgetCreated(created);
      setBdgPos('');
    } catch {
      // ignore
    }
  };

  const handleApproveBudget = async (id: string) => {
    try {
      const updated = await gaApi.updateBudget(token, id, { status: 'Disetujui' });
      onBudgetUpdated(updated);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Pengelolaan Aset, Ijin & Budget GA
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Unit administratif divisi GA: inventaris aset non-medis, legalitas izin RS, dan serapan anggaran
            </p>
          </div>

          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setActiveSub('budget')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                activeSub === 'budget'
                  ? 'bg-white dark:bg-sky-600 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Budget</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSub('aset')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                activeSub === 'aset'
                  ? 'bg-white dark:bg-sky-600 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Aset</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSub('ijin')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                activeSub === 'ijin'
                  ? 'bg-white dark:bg-sky-600 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <FileBadge2 className="w-3.5 h-3.5" />
              <span>Ijin</span>
            </button>
          </div>
        </div>

        {/* BUDGET TAB */}
        {activeSub === 'budget' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Total Pagu GA</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {formatRupiah(budgetSum.totalPagu)}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Total Realisasi</p>
                <p className="text-lg font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400 mt-1">
                  {formatRupiah(budgetSum.totalRealisasi)}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Sisa & Serapan</p>
                <p className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                  {budgetSum.persentaseSerapan}% · {formatRupiah(budgetSum.sisaAnggaran)}
                </p>
              </div>
            </div>

            {canApproveBudget && (
              <form
                onSubmit={handleAddBudget}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
              >
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    Bagian
                  </label>
                  <select
                    value={bdgBagian}
                    onChange={(e) => setBdgBagian(e.target.value as BagianId)}
                    className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  >
                    {data.bagianList.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.nama}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    Pos Anggaran Baru
                  </label>
                  <input
                    type="text"
                    required
                    value={bdgPos}
                    onChange={(e) => setBdgPos(e.target.value)}
                    placeholder="Contoh: Perawatan Taman & Area Drop-off"
                    className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    required
                    value={bdgPagu}
                    onChange={(e) => setBdgPagu(e.target.value)}
                    aria-label="Nilai Pagu (Rp)"
                    className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white shrink-0 inline-flex items-center gap-1"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Ajukan</span>
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Bagian</th>
                    <th className="py-2 pr-3 font-medium">Pos Anggaran</th>
                    <th className="py-2 pr-3 font-medium text-right">Pagu</th>
                    <th className="py-2 pr-3 font-medium text-right">Realisasi</th>
                    <th className="py-2 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {data.budget.map((b) => {
                    const bagianNama =
                      data.bagianList.find((x) => x.id === b.bagian)?.nama ?? b.bagian;
                    return (
                      <tr key={b.id}>
                        <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {bagianNama}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300">
                          <div>{b.posAnggaran}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            Periode {b.periode}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatRupiah(b.pagu)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {formatRupiah(b.realisasi)}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          {b.status === 'Menunggu Persetujuan' && canApproveBudget ? (
                            <button
                              type="button"
                              onClick={() => handleApproveBudget(b.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Setujui</span>
                            </button>
                          ) : (
                            <span
                              className={`text-xs font-semibold ${
                                b.status === 'Disetujui'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {b.status}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ASET TAB */}
        {activeSub === 'aset' && (
          <div className="space-y-4">
            {canManageAssets && (
              <form
                onSubmit={handleAddAset}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
              >
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    Kode Aset
                  </label>
                  <input
                    type="text"
                    required
                    value={asetKode}
                    onChange={(e) => setAsetKode(e.target.value)}
                    placeholder="GA-KNG-0501"
                    className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    Nama Aset Non-Medis
                  </label>
                  <input
                    type="text"
                    required
                    value={asetNama}
                    onChange={(e) => setAsetNama(e.target.value)}
                    placeholder="Contoh: HT Motorola XiR P3688"
                    className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    Lokasi
                  </label>
                  <input
                    type="text"
                    required
                    value={asetLokasi}
                    onChange={(e) => setAsetLokasi(e.target.value)}
                    placeholder="Pos Security Lt. 1"
                    className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex gap-2">
                  <select
                    value={asetBagian}
                    onChange={(e) => setAsetBagian(e.target.value as BagianId)}
                    aria-label="Bagian Pemegang Aset"
                    className="w-full px-2.5 py-2 rounded-lg text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  >
                    {data.bagianList.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.nama}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white shrink-0"
                  >
                    Tambah
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Kode</th>
                    <th className="py-2 pr-3 font-medium">Nama Aset</th>
                    <th className="py-2 pr-3 font-medium">Bagian</th>
                    <th className="py-2 pr-3 font-medium">Lokasi</th>
                    <th className="py-2 font-medium">Kondisi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {data.aset.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-sky-600 dark:text-sky-400 whitespace-nowrap">
                        {a.kode}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                        {a.nama}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {data.bagianList.find((b) => b.id === a.bagian)?.nama ?? a.bagian}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{a.lokasi}</td>
                      <td
                        className={`py-2.5 text-xs font-semibold whitespace-nowrap ${
                          a.kondisi === 'Baik'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {a.kondisi}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* IJIN TAB */}
        {activeSub === 'ijin' && (
          <div className="space-y-4">
            {canManageAssets && (
              <form
                onSubmit={handleAddIjin}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
              >
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    Nama Dokumen Perizinan
                  </label>
                  <input
                    type="text"
                    required
                    value={ijinNama}
                    onChange={(e) => setIjinNama(e.target.value)}
                    placeholder="Contoh: Izin Operasional Genset"
                    className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    Instansi Penerbit
                  </label>
                  <input
                    type="text"
                    required
                    value={ijinInstansi}
                    onChange={(e) => setIjinInstansi(e.target.value)}
                    placeholder="Disnakertrans DKI"
                    className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    No. Dokumen
                  </label>
                  <input
                    type="text"
                    required
                    value={ijinNomor}
                    onChange={(e) => setIjinNomor(e.target.value)}
                    placeholder="SK-102/2026"
                    className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="date"
                    required
                    value={ijinBerlaku}
                    onChange={(e) => setIjinBerlaku(e.target.value)}
                    aria-label="Berlaku hingga"
                    className="w-full px-2.5 py-2 rounded-lg text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white shrink-0"
                  >
                    Simpan
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Nama Ijin</th>
                    <th className="py-2 pr-3 font-medium">Instansi</th>
                    <th className="py-2 pr-3 font-medium">Nomor Dokumen</th>
                    <th className="py-2 pr-3 font-medium">Berlaku Hingga</th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {data.ijin.map((i) => (
                    <tr key={i.id}>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white">
                        {i.namaIjin}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                        {i.instansiPenerbit}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {i.nomorDokumen}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {i.berlakuHingga}
                      </td>
                      <td
                        className={`py-2.5 text-xs font-semibold whitespace-nowrap ${
                          i.status === 'Aktif'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {i.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Admin-only Account Roster */}
      {authUser.role === 'ADMIN' && data.users && data.users.length > 0 && (
        <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-sky-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Daftar Akun Terdaftar di Portal GA ({data.users.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.users.map((u) => (
              <div
                key={u.id}
                className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs"
              >
                <div className="font-semibold text-slate-900 dark:text-white">{u.name}</div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5">{u.email}</div>
                <div className="mt-1.5 font-medium text-sky-600 dark:text-sky-400">
                  {u.role} · {u.assignedBagian === 'all' ? 'Semua Bagian' : u.assignedBagian}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
