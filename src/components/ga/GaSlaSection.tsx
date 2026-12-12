import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { AuthUser, BagianId, GaDashboardData, SlaRecord } from '../../types/ga';
import { gaApi, ApiError } from '../../utils/api';
import { calculateSlaSummary, canPerformAction } from '../../utils/gaLogic';

interface GaSlaSectionProps {
  data: GaDashboardData;
  authUser: AuthUser;
  token: string;
  selectedBagian: BagianId | 'all';
  onSelectBagian: (bagian: BagianId | 'all') => void;
  onSlaCreated: (record: SlaRecord) => void;
  onSlaUpdated: (record: SlaRecord) => void;
}

export function GaSlaSection({
  data,
  authUser,
  token,
  selectedBagian,
  onSelectBagian,
  onSlaCreated,
  onSlaUpdated,
}: GaSlaSectionProps) {
  const periods = Array.from(new Set(data.sla.map((s) => s.periode)));
  const [selectedPeriode, setSelectedPeriode] = useState<string>('all');
  const [showAddForm, setShowAddForm] = useState(false);

  const [periodeInput, setPeriodeInput] = useState('Nov 2026');
  const [bagianInput, setBagianInput] = useState<BagianId>('security');
  const [indikatorInput, setIndikatorInput] = useState('');
  const [vendorInput, setVendorInput] = useState('');
  const [targetInput, setTargetInput] = useState('95');
  const [capaianInput, setCapaianInput] = useState('96');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const canConfigure = canPerformAction(authUser.role, 'configure_sla');
  const summary = calculateSlaSummary(data.sla, selectedPeriode, selectedBagian);

  const filteredRows = data.sla.filter((row) => {
    const matchPeriode = selectedPeriode === 'all' || row.periode === selectedPeriode;
    const matchBagian = selectedBagian === 'all' || row.bagian === selectedBagian;
    return matchPeriode && matchBagian;
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const created = await gaApi.createSla(token, {
        periode: periodeInput.trim(),
        bagian: bagianInput,
        indikator: indikatorInput.trim(),
        vendor: vendorInput.trim(),
        target: Number(targetInput),
        capaian: Number(capaianInput),
      });
      onSlaCreated(created);
      setIndikatorInput('');
      setVendorInput('');
      setShowAddForm(false);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Gagal menyimpan indikator SLA.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickBump = async (row: SlaRecord, delta: number) => {
    try {
      const updated = await gaApi.updateSla(token, row.id, {
        capaian: Math.min(100, Math.max(0, Number((row.capaian + delta).toFixed(1)))),
      });
      onSlaUpdated(updated);
    } catch {
      // handled silently if unauthorized
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-white dark:bg-[#0B1528] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Monitoring SLA per Periode
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Evaluasi tingkat layanan (Service Level Agreement) seluruh bagian berdasarkan periode
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter Periode SLA"
              value={selectedPeriode}
              onChange={(e) => setSelectedPeriode(e.target.value)}
              className="px-3 py-2 rounded-lg text-xs font-medium bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
            >
              <option value="all">Semua Periode</option>
              {periods.map((p) => (
                <option key={p} value={p}>
                  Periode {p}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Bagian SLA"
              value={selectedBagian}
              onChange={(e) => onSelectBagian(e.target.value as BagianId | 'all')}
              className="px-3 py-2 rounded-lg text-xs font-medium bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
            >
              <option value="all">Semua 9 Bagian</option>
              {data.bagianList.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nama}
                </option>
              ))}
            </select>

            {canConfigure && (
              <button
                type="button"
                onClick={() => setShowAddForm(!showAddForm)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Indikator SLA</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">Rata-rata Capaian</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {summary.rataRataCapaian}%
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">Tercapai</p>
            <p className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
              {summary.tercapai}
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">Mendekati Batas</p>
            <p className="text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
              {summary.mendekatiBatas}
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">Di Bawah Target</p>
            <p className="text-xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400 mt-1">
              {summary.diBawahTarget}
            </p>
          </div>
        </div>

        {showAddForm && canConfigure && (
          <form
            onSubmit={handleCreate}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Tambah Target SLA Periode (Khusus Admin)
            </h3>
            {errorMsg && (
              <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                  Periode
                </label>
                <input
                  type="text"
                  required
                  value={periodeInput}
                  onChange={(e) => setPeriodeInput(e.target.value)}
                  placeholder="Nov 2026"
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                  Bagian
                </label>
                <select
                  value={bagianInput}
                  onChange={(e) => setBagianInput(e.target.value as BagianId)}
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                >
                  {data.bagianList.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nama}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                  Vendor / Pelaksana
                </label>
                <input
                  type="text"
                  value={vendorInput}
                  onChange={(e) => setVendorInput(e.target.value)}
                  placeholder="Nama vendor atau Internal GA"
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                  Indikator SLA
                </label>
                <input
                  type="text"
                  required
                  value={indikatorInput}
                  onChange={(e) => setIndikatorInput(e.target.value)}
                  placeholder="Contoh: Ketepatan waktu pengantaran dokumen"
                  className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    Target (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    required
                    value={targetInput}
                    onChange={(e) => setTargetInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-300 mb-1">
                    Capaian (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    required
                    value={capaianInput}
                    onChange={(e) => setCapaianInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white"
              >
                {saving ? 'Menyimpan...' : 'Simpan SLA'}
              </button>
            </div>
          </form>
        )}

        {/* SLA Table */}
        {filteredRows.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Tidak ada data SLA untuk kombinasi periode dan bagian yang dipilih.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Periode</th>
                  <th className="py-2.5 pr-3 font-medium">Bagian</th>
                  <th className="py-2.5 pr-3 font-medium">Indikator & Vendor</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Target</th>
                  <th className="py-2.5 pr-3 font-medium text-right">Capaian</th>
                  <th className="py-2.5 pr-3 font-medium">Status</th>
                  {canConfigure && <th className="py-2.5 font-medium text-right">Koreksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredRows.map((row) => {
                  const bagianNama =
                    data.bagianList.find((b) => b.id === row.bagian)?.nama ?? row.bagian;
                  const statusTone =
                    row.status === 'Tercapai'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : row.status === 'Mendekati Batas'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400';

                  return (
                    <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                      <td className="py-3 pr-3 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {row.periode}
                      </td>
                      <td className="py-3 pr-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {bagianNama}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {row.indikator}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {row.vendor} · Pembaruan {row.updatedAt}
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {row.target}%
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {row.capaian}%
                      </td>
                      <td className={`py-3 pr-3 text-xs font-semibold whitespace-nowrap ${statusTone}`}>
                        {row.status}
                      </td>
                      {canConfigure && (
                        <td className="py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Kurangi capaian ${row.indikator}`}
                              onClick={() => handleQuickBump(row, -0.5)}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              -0.5
                            </button>
                            <button
                              type="button"
                              aria-label={`Tambah capaian ${row.indikator}`}
                              onClick={() => handleQuickBump(row, 0.5)}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              +0.5
                            </button>
                          </div>
                        </td>
                      )}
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
