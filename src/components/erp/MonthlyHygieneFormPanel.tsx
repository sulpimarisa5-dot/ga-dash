import { Download, Plus, QrCode, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  HygieneMonthlyCleaningRecord,
  HygieneMonthlyFormType,
} from '../../types/erp';
import { erpApi } from '../../utils/erpApi';
import { getLocalIsoDate } from '../../utils/erpLogic';
import { exportRowsToExcel } from '../../utils/exportUtils';
import { ChecklistBarcodeModal } from './ChecklistBarcodeModal';
import { SignaturePad } from './SignaturePad';

interface MonthlyHygieneFormPanelProps {
  token: string;
  userName: string;
  formType: HygieneMonthlyFormType;
  canDelete?: boolean;
}

const MONTH_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const FORM_CONFIG: Record<
  HygieneMonthlyFormType,
  {
    headerTitle: string;
    cardTitle: string;
    codeBadge: string;
    dateColumnLabel: string;
    hasLocationHeader: boolean;
    subtitle: string;
    qrSlug: string;
    excelName: string;
  }
> = {
  kulkas: {
    headerTitle: 'FORM PEMBERSIHAN KULKAS',
    cardTitle: 'Kartu Pembersihan Kulkas',
    codeBadge: 'MHKN-HYG-KULKAS',
    dateColumnLabel: 'TANGGAL PEMBERSIHAN',
    hasLocationHeader: true,
    subtitle: 'Checklist Bulanan Kebersihan Kulkas · Terintegrasi dengan Modul Hygiene',
    qrSlug: 'hygiene-kulkas',
    excelName: 'Form_Pembersihan_Kulkas.xlsx',
  },
  'wastafel-sputum': {
    headerTitle: 'FORM PEMBERSIHAN WASTAFEL SPUTUM',
    cardTitle: 'Kartu Pembersihan Wastafel Sputum',
    codeBadge: 'MHKN-HYG-SPUTUM',
    dateColumnLabel: 'TANGGAL PEMBUANGAN',
    hasLocationHeader: false,
    subtitle: 'Checklist Bulanan Kebersihan Wastafel Sputum · Terintegrasi dengan Modul Hygiene',
    qrSlug: 'hygiene-sputum',
    excelName: 'Form_Pembersihan_Wastafel_Sputum.xlsx',
  },
  dispenser: {
    headerTitle: 'FORM PEMBERSIHAN DISPENSER',
    cardTitle: 'Kartu Pembersihan Dispenser',
    codeBadge: 'MHKN-HYG-DISPENSER',
    dateColumnLabel: 'TANGGAL PEMBERSIHAN',
    hasLocationHeader: true,
    subtitle: 'Checklist Bulanan Kebersihan Dispenser Air · Terintegrasi dengan Modul Hygiene',
    qrSlug: 'hygiene-dispenser',
    excelName: 'Form_Pembersihan_Dispenser.xlsx',
  },
};

export function MonthlyHygieneFormPanel({
  token,
  userName,
  formType,
  canDelete = false,
}: MonthlyHygieneFormPanelProps) {
  const cfg = FORM_CONFIG[formType];
  const [logs, setLogs] = useState<HygieneMonthlyCleaningRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [barcodeOpen, setBarcodeOpen] = useState(false);

  const [location, setLocation] = useState('');
  const [cleanDate, setCleanDate] = useState(() => getLocalIsoDate(new Date()));
  const [officerName, setOfficerName] = useState(userName || '');
  const [signatureData, setSignatureData] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpApi.getHygieneMonthlyLogs(token, formType);
      setLogs(res.logs);
    } catch {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [token, formType]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (r) =>
        r.officerName.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q) ||
        r.cleanDate.includes(q) ||
        r.notes.toLowerCase().includes(q),
    );
  }, [logs, search]);

  const activeYear = cleanDate.slice(0, 4) || String(new Date().getFullYear());
  const selectedMonthIndex = Math.max(0, Math.min(11, Number(cleanDate.slice(5, 7) || 1) - 1));

  // Monthly coverage grid for active year
  const monthlyStatusMap = useMemo(() => {
    const map = new Map<number, HygieneMonthlyCleaningRecord>();
    for (const r of logs) {
      if (r.cleanDate.startsWith(`${activeYear}-`)) {
        const mIdx = Number(r.cleanDate.slice(5, 7)) - 1;
        if (mIdx >= 0 && mIdx <= 11 && !map.has(mIdx)) {
          map.set(mIdx, r);
        }
      }
    }
    return map;
  }, [logs, activeYear]);

  const handleSelectMonthTile = (monthIdx: number) => {
    const mm = String(monthIdx + 1).padStart(2, '0');
    const dd = cleanDate.slice(8, 10) || '01';
    setCleanDate(`${activeYear}-${mm}-${dd}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cfg.hasLocationHeader && !location.trim()) {
      setBanner({ type: 'err', text: 'Kolom LOKASI wajib diisi.' });
      return;
    }
    setSubmitting(true);
    setBanner(null);
    try {
      await erpApi.createHygieneMonthlyLog(token, {
        formType,
        location: cfg.hasLocationHeader ? location.trim() : location.trim() || 'Ruang Isolasi / Poli',
        cleanDate,
        officerName: officerName.trim() || userName,
        signatureData,
        notes: notes.trim(),
      });
      setBanner({ type: 'ok', text: `Catatan ${cfg.headerTitle} berhasil ditambahkan.` });
      setNotes('');
      setSignatureData('');
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan data.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await erpApi.deleteHygieneMonthlyLog(token, id);
      await loadData();
    } catch {
      // ignore
    }
  };

  const handleExport = () => {
    const columns = ['NO', 'LOKASI', cfg.dateColumnLabel, 'NAMA DAN PARAF PETUGAS', 'CATATAN'];
    const rows = filteredLogs.map((r, idx) => ({
      NO: idx + 1,
      LOKASI: r.location || '-',
      [cfg.dateColumnLabel]: r.cleanDate,
      'NAMA DAN PARAF PETUGAS': r.officerName,
      CATATAN: r.notes || '-',
    }));
    exportRowsToExcel(cfg.qrSlug, cfg.headerTitle, columns, rows, { generatedBy: userName });
  };

  const activeLocationHeader =
    location.trim() || filteredLogs[0]?.location || 'Unit / Area Pelayanan';
  const latestLog = filteredLogs[0];

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="glass-raised rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">{cfg.headerTitle}</h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{cfg.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search ?? ''}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari lokasi / petugas..."
              className="pl-8 pr-3 py-1.5 rounded-xl glass-sunken text-xs text-slate-800 dark:text-white focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setBarcodeOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl btn-ocean text-xs font-bold"
          >
            <QrCode className="w-3.5 h-3.5" />
            Buatkan Barcode
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-raised text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
        </div>
      </div>

      {/* 1. TOP KARTU PEMBERSIHAN SHEET (Ocean Blue -> Fresh Green iOS Glass) */}
      <div className="glass-raised rounded-3xl overflow-hidden border border-white/75 dark:border-slate-700/80">
        <div
          className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-white"
          style={{
            background: 'linear-gradient(125deg, #0066B2 0%, #0284C7 62%, #00A859 100%)',
          }}
        >
          <div>
            <h5 className="text-base font-extrabold tracking-tight leading-snug">
              {cfg.cardTitle} {activeYear}
            </h5>
            <p className="text-[11px] text-white/85 font-medium">
              Rekap Pembersihan Bulanan · Mayapada Hospital Kuningan
            </p>
          </div>
          <span className="px-3 py-1.5 rounded-xl bg-white/15 backdrop-blur-md border border-white/25 font-mono text-xs font-bold tracking-wide">
            {cfg.codeBadge}
          </span>
        </div>

        <div className="p-5 space-y-5 bg-white/80 dark:bg-[#0B162C]/85">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <img
              src="/assets/aistudio/logo_mayapada_684a4f40.png"
              alt="Mayapada Hospital Kuningan"
              className="h-10 w-auto object-contain bg-white rounded-lg px-2 py-1 border border-slate-100 shadow-xs"
            />
            <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              Total Catatan: {filteredLogs.length}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs border-y border-slate-200/70 dark:border-slate-700/60 py-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Jenis Formulir</span>
              <span className="font-bold text-[#0066B2] dark:text-sky-300">{cfg.headerTitle}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Lokasi Terpilih</span>
              <span className="font-bold text-slate-900 dark:text-white truncate">
                {activeLocationHeader}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Tahun Kontrol</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">{activeYear}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Petugas Terakhir</span>
              <span className="font-bold text-slate-900 dark:text-white truncate">
                {latestLog?.officerName || userName}
              </span>
            </div>
          </div>

          {/* 12-Month Recap Strip matching horizontal monthly card */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-100/90 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                    <th className="px-3 py-2 text-left min-w-[110px]">REKAP {activeYear}</th>
                    {MONTH_ABBR.map((m, i) => (
                      <th
                        key={m}
                        className={`px-2 py-2 ${
                          i === selectedMonthIndex
                            ? 'bg-[#0066B2] text-white'
                            : ''
                        }`}
                      >
                        {m}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-white/75 dark:bg-slate-900/35">
                    <td className="px-3 py-2 text-left font-semibold text-slate-600 dark:text-slate-300">
                      Status
                    </td>
                    {MONTH_ABBR.map((m, i) => {
                      const rec = monthlyStatusMap.get(i);
                      return (
                        <td key={m} className="px-2 py-2 font-mono font-extrabold">
                          {rec ? (
                            <span className="text-[#00A859]" title={`${rec.cleanDate} · ${rec.officerName}`}>
                              B
                            </span>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Chronological Official Cleaning Table */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100/90 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-700 text-[11px] font-extrabold tracking-wider text-slate-700 dark:text-slate-200">
                    <th className="px-4 py-2.5 w-14 border-r border-slate-200 dark:border-slate-700 text-center">
                      NO
                    </th>
                    <th className="px-4 py-2.5 border-r border-slate-200 dark:border-slate-700">
                      {cfg.dateColumnLabel}
                    </th>
                    {cfg.hasLocationHeader && (
                      <th className="px-4 py-2.5 border-r border-slate-200 dark:border-slate-700">
                        LOKASI
                      </th>
                    )}
                    <th className="px-4 py-2.5">NAMA DAN PARAF PETUGAS</th>
                    {canDelete && <th className="px-3 py-2.5 w-14 text-center">AKSI</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={cfg.hasLocationHeader ? (canDelete ? 5 : 4) : canDelete ? 4 : 3}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        Memuat formulir...
                      </td>
                    </tr>
                  ) : filteredLogs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={cfg.hasLocationHeader ? (canDelete ? 5 : 4) : canDelete ? 4 : 3}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        Belum ada catatan pembersihan tercatat.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((row, idx) => (
                      <tr key={row.id} className="hover:bg-sky-50/40 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 text-center font-mono font-bold text-slate-700 dark:text-slate-300 border-r border-slate-200/70 dark:border-slate-700/70 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200/70 dark:border-slate-700/70 tabular-nums">
                          {row.cleanDate}
                        </td>
                        {cfg.hasLocationHeader && (
                          <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-300 border-r border-slate-200/70 dark:border-slate-700/70">
                            {row.location}
                          </td>
                        )}
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-3">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {row.officerName}
                            </span>
                            {row.signatureData && (
                              <img
                                src={row.signatureData}
                                alt={`Paraf ${row.officerName}`}
                                className="h-7 w-20 object-contain bg-white rounded border border-slate-200 px-1"
                              />
                            )}
                          </div>
                          {row.notes && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {row.notes}
                            </p>
                          )}
                        </td>
                        {canDelete && (
                          <td className="px-3 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleDelete(row.id)}
                              className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                              title="Hapus baris"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-2 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-center">
            <div className="py-1.5 bg-[#00A859] text-white">B = Sudah Dibersihkan</div>
            <div className="py-1.5 bg-slate-100 dark:bg-slate-800 text-[#0F2942] dark:text-slate-200">
              — = Belum Terjadwal / Kosong
            </div>
          </div>
        </div>
      </div>

      {/* 2. BOTTOM INPUT PEMBERSIHAN CARD */}
      <form
        onSubmit={handleSubmit}
        className="glass-raised rounded-3xl p-5 space-y-4 border border-white/75 dark:border-slate-700/80"
      >
        <div>
          <p className="text-[11px] font-extrabold text-[#0077B6] dark:text-sky-300">
            Input Pembersihan Bulanan · {cfg.codeBadge}
          </p>
          <h4 className="text-base font-extrabold text-slate-900 dark:text-white leading-snug">
            Pembersihan Bulan {MONTH_ABBR[selectedMonthIndex]} {activeYear}
          </h4>
        </div>

        {/* 12-Month Quick Grid Selector matching reference */}
        <div className="grid grid-cols-6 gap-1.5">
          {MONTH_ABBR.map((m, idx) => {
            const active = idx === selectedMonthIndex;
            const hasDone = monthlyStatusMap.has(idx);
            return (
              <button
                key={m}
                type="button"
                onClick={() => handleSelectMonthTile(idx)}
                className={`py-2 rounded-xl text-xs font-bold transition-all ${
                  active
                    ? 'bg-[#0066B2] text-white shadow-sm'
                    : hasDone
                      ? 'bg-emerald-500/15 border border-emerald-500/35 text-[#008F4B] dark:text-emerald-300'
                      : 'glass-sunken text-slate-600 dark:text-slate-300 hover:border-[#0077B6]/50'
                }`}
              >
                {m}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
              {cfg.hasLocationHeader ? 'LOKASI (Wajib) *' : 'Area / Lokasi (Opsional)'}
            </label>
            <input
              type="text"
              required={cfg.hasLocationHeader}
              value={location ?? ''}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={
                formType === 'kulkas'
                  ? 'Cth: Pantry Poliklinik Lt. 2'
                  : formType === 'dispenser'
                    ? 'Cth: Lobby Utama Lt. 1'
                    : 'Cth: Ruang Isolasi IGD'
              }
              className="w-full px-3 py-2.5 rounded-xl glass-sunken text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0077B6]/40"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
              {cfg.dateColumnLabel}
            </label>
            <input
              type="date"
              value={cleanDate ?? ''}
              onChange={(e) => setCleanDate(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl glass-sunken text-xs font-mono font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0077B6]/40"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
              Nama Lengkap Petugas *
            </label>
            <input
              type="text"
              required
              value={officerName ?? ''}
              onChange={(e) => setOfficerName(e.target.value)}
              placeholder="Nama petugas"
              className="w-full px-3 py-2.5 rounded-xl glass-sunken text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0077B6]/40"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200 mb-1">
              Catatan Kondisi
            </label>
            <input
              type="text"
              value={notes ?? ''}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Kondisi / tindakan..."
              className="w-full px-3 py-2.5 rounded-xl glass-sunken text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0077B6]/40"
            />
          </div>
        </div>

        <SignaturePad
          value={signatureData}
          onChange={setSignatureData}
          label="Coretan Paraf / Tanda Tangan Digital *"
          height={110}
        />

        {banner && (
          <div
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
              banner.type === 'ok'
                ? 'bg-emerald-50/90 text-emerald-700 border border-emerald-200'
                : 'bg-red-50/90 text-red-700 border border-red-200'
            }`}
          >
            {banner.text}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-[#00A859]" />
            <span>Tercatat di Modul Hygiene &amp; Operational Checklist Monitoring</span>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl btn-fresh text-xs font-extrabold disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {submitting ? 'Menyimpan...' : 'Simpan ke Kartu'}
          </button>
        </div>
      </form>

      <ChecklistBarcodeModal
        open={barcodeOpen}
        title={`QR Barcode · ${cfg.headerTitle}`}
        subtitle="Pindai QR untuk membuka formulir pembersihan bulanan"
        codeBadge={cfg.codeBadge}
        categoryBadge={`BULANAN · ${activeYear}`}
        locationLabel={activeLocationHeader}
        subLocationLabel="HYGIENE & SANITASI MAYAPADA HOSPITAL KUNINGAN"
        metaLine={`Periode: ${MONTH_ABBR[selectedMonthIndex]} ${activeYear}`}
        barcodeValue={cfg.codeBadge}
        qrPath={`/?qrChecklist=${cfg.qrSlug}`}
        onClose={() => setBarcodeOpen(false)}
      />
    </div>
  );
}
