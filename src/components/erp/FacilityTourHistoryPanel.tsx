import {
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  History,
  Image as ImageIcon,
  Search,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FacilityTourPhotoAttachment, FacilityTourRecord } from '../../types/erp';
import { erpApi } from '../../utils/erpApi';
import { exportRowsToExcel, exportRowsToPdf } from '../../utils/exportUtils';

interface FacilityTourHistoryPanelProps {
  token: string;
  divisionFilter?: string;
  title?: string;
  subtitle?: string;
  userName?: string;
  itemsOverride?: FacilityTourRecord[];
  refreshSignal?: number;
}

const ALLOWED_PHOTO_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

export function FacilityTourHistoryPanel({
  token,
  divisionFilter,
  title = 'Riwayat Penyelesaian Pekerjaan Facility Tour',
  subtitle,
  userName = 'GA Operations',
  itemsOverride,
  refreshSignal = 0,
}: FacilityTourHistoryPanelProps) {
  const [items, setItems] = useState<FacilityTourRecord[]>(itemsOverride ?? []);
  const [loading, setLoading] = useState(!itemsOverride);
  const [statusFilter, setStatusFilter] = useState<'Selesai' | 'Semua'>('Selesai');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyPhotoId, setBusyPhotoId] = useState<string | null>(null);
  const [viewingPhoto, setViewingPhoto] = useState<{
    tourCode: string;
    title: string;
    photos: Array<{ fileName: string; dataUrl: string }>;
  } | null>(null);

  const loadHistory = useCallback(async () => {
    if (itemsOverride) {
      setItems(itemsOverride);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await erpApi.getFacilityTourHistory(token, {
        division: divisionFilter,
        status: statusFilter,
      });
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat riwayat penyelesaian Facility Tour.');
    } finally {
      setLoading(false);
    }
  }, [token, divisionFilter, statusFilter, itemsOverride]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, refreshSignal]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter === 'Selesai' && item.status !== 'Selesai') return false;
      if (!q) return true;
      return (
        item.tourCode.toLowerCase().includes(q) ||
        item.area.toLowerCase().includes(q) ||
        (item.responsibleUnit || item.divisionScope).toLowerCase().includes(q) ||
        item.findingTitle.toLowerCase().includes(q) ||
        item.followUpAction.toLowerCase().includes(q)
      );
    });
  }, [items, statusFilter, search]);

  const buildExportPayload = () => {
    const columns = [
      'Kode Tour',
      'Tanggal Catat',
      'Lokasi Temuan',
      'Penanggung Jawab',
      'Uraian Temuan',
      'Action Plan',
      'Due Date',
      'Status',
      'Diselesaikan',
    ];
    const rows = filtered.map((r) => ({
      'Kode Tour': r.tourCode,
      'Tanggal Catat': r.tourDate,
      'Lokasi Temuan': r.area,
      'Penanggung Jawab': r.responsibleUnit || r.divisionScope,
      'Uraian Temuan': r.findingTitle,
      'Action Plan': r.followUpAction || '-',
      'Due Date': r.dueDate || '-',
      Status: r.status,
      Diselesaikan: r.completedAt
        ? `${r.completedAt.slice(0, 10)}${r.completedBy ? ` (${r.completedBy})` : ''}`
        : r.status === 'Selesai'
          ? r.updatedAt.slice(0, 10)
          : '-',
    }));
    return { columns, rows };
  };

  const handleExportExcel = () => {
    const { columns, rows } = buildExportPayload();
    const divSlug = (divisionFilter || 'Semua_Bagian').replace(/[^a-zA-Z0-9]+/g, '_');
    exportRowsToExcel(
      `Riwayat-Facility-Tour-${divSlug}`,
      `${title}${divisionFilter ? ` (${divisionFilter})` : ''}`,
      columns,
      rows,
      {
        companyName: 'Mayapada Hospital Kuningan — GA Operations',
        periodLabel: statusFilter === 'Selesai' ? 'Status Selesai' : 'Semua Status',
        generatedBy: userName,
      },
    );
  };

  const handleExportPdf = () => {
    const { columns, rows } = buildExportPayload();
    const divSlug = (divisionFilter || 'Semua_Bagian').replace(/[^a-zA-Z0-9]+/g, '_');
    exportRowsToPdf(
      `Riwayat-Facility-Tour-${divSlug}`,
      `${title}${divisionFilter ? ` — ${divisionFilter}` : ''}`,
      columns,
      rows,
      {
        companyName: 'Mayapada Hospital Kuningan — General Affairs',
        subtitle: `Filter: ${statusFilter}${divisionFilter ? ` · Bagian: ${divisionFilter}` : ''}`,
        generatedBy: userName,
      },
    );
  };

  const handleOpenPhoto = async (item: FacilityTourRecord) => {
    const refs: FacilityTourPhotoAttachment[] =
      item.photoAttachments && item.photoAttachments.length > 0
        ? item.photoAttachments
        : item.photoAttachmentId
          ? [{ attachmentId: item.photoAttachmentId, fileName: item.photoName || 'Foto Bukti' }]
          : [];
    if (refs.length === 0) return;
    setBusyPhotoId(item.id);
    setError(null);
    try {
      const loaded = await Promise.all(
        refs.map(async (ref) => {
          const att = await erpApi.getAttachment(token, ref.attachmentId);
          const mime = att.mimeType.toLowerCase();
          if (!ALLOWED_PHOTO_MIMES.has(mime)) {
            throw new Error('Format foto tidak didukung.');
          }
          return {
            fileName: att.fileName || ref.fileName,
            dataUrl: `data:${mime};base64,${att.dataBase64}`,
          };
        }),
      );
      setViewingPhoto({ tourCode: item.tourCode, title: item.findingTitle, photos: loaded });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat foto lampiran.');
    } finally {
      setBusyPhotoId(null);
    }
  };

  return (
    <section className="glass-raised rounded-2xl p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-[#00A859] dark:text-emerald-300 flex items-center justify-center shrink-0">
            <History className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {subtitle ||
                `Arsip temuan Facility Tour${divisionFilter ? ` bagian ${divisionFilter}` : ''} yang terintegrasi ke database modul operasional.`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="btn-fresh inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="btn-ocean inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode tour, lokasi, temuan, PJ..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl glass-sunken text-xs"
          />
        </div>

        {!itemsOverride && (
          <div className="inline-flex rounded-xl glass-sunken p-1 gap-1">
            {(['Selesai', 'Semua'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                  statusFilter === st
                    ? 'glass-pill-active'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {st === 'Selesai' ? 'Riwayat Selesai' : 'Semua Temuan'}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/90 dark:bg-slate-900/75 border-b border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-300">
            <tr>
              <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Kode & Tanggal</th>
              <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Lokasi</th>
              <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Penanggung Jawab</th>
              <th className="px-3 py-2.5 font-semibold">Uraian Temuan & Action Plan</th>
              <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Due Date</th>
              <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Penyelesaian</th>
              <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">Bukti</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                  Memuat riwayat Facility Tour...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                  Belum ada riwayat pekerjaan Facility Tour pada filter ini.
                </td>
              </tr>
            ) : (
              filtered.map((item) => {
                const photoCount =
                  item.photoAttachments && item.photoAttachments.length > 0
                    ? item.photoAttachments.length
                    : item.photoAttachmentId
                      ? 1
                      : 0;
                return (
                  <tr key={item.id} className="hover:bg-white/40 dark:hover:bg-slate-900/40">
                    <td className="px-3 py-2.5 whitespace-nowrap align-top">
                      <div className="font-mono font-bold text-[#0077B6] dark:text-sky-400">
                        {item.tourCode}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">{item.tourDate}</div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap align-top font-medium text-slate-800 dark:text-slate-200">
                      {item.area}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap align-top">
                      <span className="inline-flex px-2 py-0.5 rounded-lg bg-[#0077B6]/10 text-[#0077B6] dark:text-sky-300 text-[11px] font-semibold">
                        {item.responsibleUnit || item.divisionScope}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 max-w-md align-top">
                      <div className="font-semibold text-slate-900 dark:text-white">{item.findingTitle}</div>
                      {item.followUpAction && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                          Action Plan: {item.followUpAction}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap align-top font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {item.dueDate || '-'}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap align-top">
                      {item.status === 'Selesai' ? (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-[#00A859] dark:text-emerald-300 text-[11px] font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            Selesai
                          </span>
                          <div className="text-[10px] font-mono text-slate-400">
                            {(item.completedAt || item.updatedAt || '').slice(0, 10)}
                            {item.completedBy ? ` · ${item.completedBy}` : ''}
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
                          {item.status}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap align-top">
                      {photoCount > 0 ? (
                        <button
                          type="button"
                          disabled={busyPhotoId === item.id}
                          onClick={() => handleOpenPhoto(item)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg glass-sunken text-[11px] font-semibold text-[#0077B6] dark:text-sky-300 hover:brightness-105"
                        >
                          <ImageIcon className="w-3 h-3" />
                          {busyPhotoId === item.id ? 'Memuat...' : `Foto (${photoCount})`}
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">-</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {viewingPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl rounded-2xl glass-raised bg-white/95 dark:bg-[#0B1528]/95 p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-mono font-bold text-[#0077B6] dark:text-sky-400">
                  {viewingPhoto.tourCode}
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {viewingPhoto.title}
                </h4>
              </div>
              <button
                type="button"
                aria-label="Tutup foto bukti"
                onClick={() => setViewingPhoto(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className={`grid gap-3 ${
                viewingPhoto.photos.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {viewingPhoto.photos.map((ph, idx) => (
                <div key={`${ph.fileName}-${idx}`} className="glass-sunken rounded-xl p-2 space-y-1.5">
                  <div className="rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-900 flex items-center justify-center max-h-64">
                    <img
                      src={ph.dataUrl}
                      alt={`Foto ${idx + 1} ${viewingPhoto.tourCode}`}
                      className="max-h-60 w-auto object-contain"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate px-1">
                    {ph.fileName}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
