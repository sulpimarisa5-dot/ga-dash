import {
  Barcode,
  Check,
  ClipboardCheck,
  Copy,
  Download,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useState } from 'react';
import { Barcode1DSvg, encodeCode128B } from './Barcode1DSvg';
import { QrCodeSvg } from './QrCodeSvg';

interface ChecklistBarcodeModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  qrPath: string;
  codeBadge?: string;
  categoryBadge?: string;
  locationLabel?: string;
  subLocationLabel?: string;
  metaLine?: string;
  barcodeValue?: string;
  directButtonLabel?: string;
  onClose: () => void;
  onOpenDirect?: () => void;
}

function deriveCodeFromPath(qrPath: string, title: string, fallback?: string): string {
  if (fallback && fallback.trim()) return fallback.trim();
  try {
    const queryIdx = qrPath.indexOf('?');
    if (queryIdx !== -1) {
      const params = new URLSearchParams(qrPath.slice(queryIdx));
      const plate = params.get('plate');
      if (plate) return plate.toUpperCase();
      const slug = params.get('qrChecklist');
      if (slug) return slug.toUpperCase();
    }
  } catch {
    // ignore
  }
  return title
    .replace(/^QR Barcode\s*·?\s*/i, '')
    .trim()
    .slice(0, 24)
    .toUpperCase();
}

export function ChecklistBarcodeModal({
  open,
  title,
  subtitle,
  qrPath,
  codeBadge,
  categoryBadge,
  locationLabel,
  subLocationLabel,
  metaLine,
  barcodeValue,
  directButtonLabel = 'Buka Kartu Ceklist',
  onClose,
  onOpenDirect,
}: ChecklistBarcodeModalProps) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  if (!open) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const fullUrl = qrPath.startsWith('http')
    ? qrPath
    : `${origin}${qrPath.startsWith('/') ? qrPath : `/${qrPath}`}`;

  const resolvedCode = deriveCodeFromPath(qrPath, title, codeBadge);
  const resolvedCategoryBadge = categoryBadge || 'GA OPERATIONS';
  const resolvedLocation = locationLabel || title.replace(/^QR Barcode\s*·?\s*/i, '');
  const resolvedSubLocation = subLocationLabel || 'Mayapada Hospital Kuningan';
  const resolvedMeta = metaLine || subtitle || 'Scan QR / Barcode untuk isi ceklist';
  const resolvedBarcodeText = (
    barcodeValue || `MHKN-GA-${resolvedCode.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}`
  ).toUpperCase();

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleOpenChecklist = () => {
    if (onOpenDirect) {
      onOpenDirect();
      return;
    }
    onClose();
    if (typeof window !== 'undefined') {
      window.location.assign(fullUrl);
    }
  };

  const handleDownloadStickerPng = async () => {
    setDownloading(true);
    try {
      const width = 920;
      const height = 560;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Crisp rounded white card background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);

      // Border frame
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, width - 4, height - 4);

      // Top Ocean Blue + Fresh Green gradient banner
      const grad = ctx.createLinearGradient(0, 0, width, 96);
      grad.addColorStop(0, '#0066B2');
      grad.addColorStop(0.56, '#0284C7');
      grad.addColorStop(1, '#00A859');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, 94);

      // Header text
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 26px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('LABEL BARCODE CEKLIST · MHKN', 42, 57);

      ctx.textAlign = 'right';
      ctx.font = 'bold 21px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText(resolvedCategoryBadge, width - 42, 56);
      ctx.textAlign = 'left';

      // Left metadata column
      ctx.fillStyle = '#0B162C';
      ctx.font = 'bold 46px "JetBrains Mono", monospace';
      ctx.fillText(resolvedCode.slice(0, 18), 42, 168);

      ctx.fillStyle = '#0066B2';
      ctx.font = 'bold 24px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(resolvedLocation.slice(0, 34), 42, 212);

      ctx.fillStyle = '#475569';
      ctx.font = '600 20px "DM Sans", system-ui, sans-serif';
      ctx.fillText(resolvedSubLocation.slice(0, 40), 42, 248);

      ctx.fillStyle = '#64748B';
      ctx.font = '500 18px "JetBrains Mono", monospace';
      ctx.fillText(resolvedMeta.slice(0, 44), 42, 294);

      // QR Code on right
      const qrDataUrl = await QRCode.toDataURL(fullUrl, {
        width: 210,
        margin: 1,
        color: { dark: '#0B162C', light: '#FFFFFF' },
      });
      const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = qrDataUrl;
      });

      const qrBoxX = width - 266;
      const qrBoxY = 122;
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.strokeRect(qrBoxX - 8, qrBoxY - 8, 216, 216);
      ctx.drawImage(qrImg, qrBoxX, qrBoxY, 200, 200);

      ctx.fillStyle = '#475569';
      ctx.font = '600 16px "DM Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Scan Tanpa Login', qrBoxX + 100, qrBoxY + 234);
      ctx.textAlign = 'left';

      // Divider line above 1D barcode
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(42, 382);
      ctx.lineTo(width - 42, 382);
      ctx.stroke();

      // 1D Code-128B Barcode
      const encoded = encodeCode128B(resolvedBarcodeText);
      const barcodeMarginX = 64;
      const availW = width - barcodeMarginX * 2;
      const moduleW = availW / encoded.totalWidth;
      const barY = 404;
      const barH = 92;
      ctx.fillStyle = '#0B162C';
      for (const bar of encoded.bars) {
        ctx.fillRect(barcodeMarginX + bar.x * moduleW, barY, bar.width * moduleW, barH);
      }

      ctx.fillStyle = '#334155';
      ctx.font = '600 19px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(encoded.text, width / 2, 526);
      ctx.textAlign = 'left';

      const link = document.createElement('a');
      link.download = `Stiker-Barcode-${resolvedCode.replace(/[^A-Za-z0-9]+/g, '-')}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-4 print:bg-white print:p-0">
      <div className="glass-raised rounded-2xl sm:rounded-3xl max-w-[430px] w-full max-h-[calc(100vh-1.5rem)] overflow-y-auto p-3.5 sm:p-4 space-y-2.5 border border-white/80 dark:border-slate-700/80 shadow-[0_24px_60px_-14px_rgba(0,68,124,0.38)] print:max-h-none print:overflow-visible print:shadow-none print:border-slate-300">
        {/* Top iOS Glass Modal Header */}
        <div className="flex items-center justify-between gap-2.5 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl glass-sunken flex items-center justify-center shrink-0 text-[#0066B2] dark:text-sky-300">
              <Barcode className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-[#00A859] tracking-wide leading-tight">
                Label Barcode &amp; QR Ceklist GA
              </p>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white leading-tight truncate">
                {resolvedCode} — {resolvedLocation}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl glass-sunken text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition-colors shrink-0"
            aria-label="Tutup Barcode"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Printable Crisp White + Ocean Blue + Fresh Green Sticker Card */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_10px_24px_-10px_rgba(11,22,44,0.18)] overflow-hidden">
          {/* Top Gradient Band (Ocean Blue -> Fresh Green) */}
          <div
            className="px-3.5 py-2 flex items-center justify-between gap-2 text-white"
            style={{
              background: 'linear-gradient(125deg, #0066B2 0%, #0284C7 56%, #00A859 100%)',
            }}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-white" />
              <span className="text-[10px] font-extrabold tracking-wider uppercase truncate">
                LABEL BARCODE CEKLIST · MHKN
              </span>
            </div>
            <span className="text-[10px] font-bold text-white/95 shrink-0 font-mono">
              {resolvedCategoryBadge}
            </span>
          </div>

          {/* Middle Two-Column Body */}
          <div className="p-3 sm:p-3.5 space-y-2.5">
            <div className="grid grid-cols-[1fr_auto] gap-2.5 items-center">
              <div className="min-w-0 space-y-0.5">
                <p className="text-lg font-mono font-extrabold tracking-tight text-[#0B162C] leading-tight truncate">
                  {resolvedCode}
                </p>
                <p className="text-[11px] font-extrabold text-[#0066B2] uppercase tracking-wide leading-snug truncate">
                  {resolvedLocation}
                </p>
                <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide leading-snug">
                  {resolvedSubLocation}
                </p>
                <p className="text-[10px] font-mono text-slate-600 pt-1 tabular-nums leading-snug">
                  {resolvedMeta}
                </p>
              </div>

              <div className="flex flex-col items-center gap-0.5 shrink-0">
                <div className="p-1 rounded-xl bg-white border border-slate-200 shadow-xs">
                  <QrCodeSvg value={fullUrl} size={74} />
                </div>
                <span className="text-[9px] font-semibold text-slate-500">
                  Scan Tanpa Login
                </span>
              </div>
            </div>

            {/* Bottom 1D Code-128 Barcode */}
            <div className="pt-2 border-t border-slate-100">
              <Barcode1DSvg value={resolvedBarcodeText} barHeightClass="h-8" />
            </div>
          </div>
        </div>

        {/* Helper Copy & Direct URL */}
        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug print:hidden">
          Tempelkan label ini pada kartu kendaraan / unit terkait. Viewer dapat memindai{' '}
          <strong className="text-slate-900 dark:text-white">Barcode 1D atau QR Code</strong> untuk
          langsung melihat data ceklist harian kendaraan &amp; kebersihan kendaraan{' '}
          <strong className="text-slate-900 dark:text-white">
            {resolvedCode}
          </strong>{' '}
          tanpa perlu login portal.
        </p>

        <div className="glass-sunken rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 print:hidden">
          <span className="text-[10px] font-mono text-slate-600 dark:text-slate-300 truncate">
            {fullUrl}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg glass-raised text-[10px] font-semibold text-[#0077B6] shrink-0"
          >
            {copied ? <Check className="w-3 h-3 text-[#00A859]" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Tersalin' : 'Salin Link'}
          </button>
        </div>

        {/* Footer 3 Action Buttons */}
        <div className="space-y-1.5 pt-0.5 print:hidden">
          <button
            type="button"
            onClick={handleOpenChecklist}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-extrabold text-[#008F4B] dark:text-emerald-300 transition-colors"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            {directButtonLabel}
          </button>

          <div className="grid grid-cols-[auto_1fr] gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl glass-raised text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-[#0077B6]"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadStickerPng}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl btn-ocean text-xs font-bold disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              {downloading ? 'Menyiapkan PNG...' : 'Unduh Stiker PNG'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
