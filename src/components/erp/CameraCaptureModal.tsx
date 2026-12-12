import { useEffect, useRef, useState } from 'react';
import { Camera, Check, RefreshCw, RotateCcw, ShieldAlert, X } from 'lucide-react';
import {
  compressImageFileToJpeg,
  compressVideoFrameToJpeg,
  type CompressedCameraPhoto,
} from '../../utils/imageCompress';

interface CameraCaptureModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  filePrefix?: string;
  onClose: () => void;
  onCapture: (photo: CompressedCameraPhoto) => void | Promise<void>;
}

export function CameraCaptureModal({
  open,
  title = 'Ambil Foto Bukti Temuan (Kamera)',
  subtitle = 'Pengambilan bukti hanya melalui kamera langsung dengan kompresi otomatis.',
  filePrefix = 'temuan',
  onClose,
  onCapture,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [captured, setCaptured] = useState<CompressedCameraPhoto | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const stopStream = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraReady(false);
  };

  useEffect(() => {
    if (!open || captured) {
      stopStream();
      return;
    }

    let cancelled = false;
    const startCamera = async () => {
      setCameraError(null);
      setCameraReady(false);
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Akses kamera langsung browser tidak tersedia di perangkat/frame ini. Gunakan tombol Kamera Perangkat di bawah.',
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
      } catch {
        if (!cancelled) {
          setCameraError(
            'Izin kamera tidak aktif atau kamera tidak terdeteksi. Aktifkan izin kamera atau gunakan Kamera Perangkat di bawah.',
          );
        }
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [open, facingMode, captured]);

  useEffect(() => {
    if (!open) {
      setCaptured(null);
      setCameraError(null);
      setSubmitting(false);
    }
  }, [open]);

  if (!open) return null;

  const handleSnap = () => {
    if (!videoRef.current || !cameraReady) return;
    try {
      const photo = compressVideoFrameToJpeg(videoRef.current, filePrefix, 1280);
      stopStream();
      setCaptured(photo);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Gagal mengambil foto dari kamera.');
    }
  };

  const handleDeviceCameraFallback = async (file: File | null) => {
    if (!file) return;
    setCameraError(null);
    try {
      const photo = await compressImageFileToJpeg(file, filePrefix, 1280);
      stopStream();
      setCaptured(photo);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Gagal memproses foto kamera.');
    }
  };

  const handleConfirm = async () => {
    if (!captured) return;
    setSubmitting(true);
    try {
      await onCapture(captured);
      setCaptured(null);
      onClose();
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Gagal mengunggah foto bukti.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-lg rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-white/60 dark:border-slate-700/80 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0D3B7A] via-[#1D63B8] to-[#00A859] px-5 py-3.5 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Camera className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{title}</div>
              <div className="text-[11px] text-white/85 truncate">{subtitle}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors shrink-0"
            aria-label="Tutup kamera"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Viewport */}
        <div className="p-4 space-y-3">
          <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-200/70 dark:border-slate-700 flex items-center justify-center">
            {captured ? (
              <img
                src={captured.dataUrl}
                alt="Hasil foto kamera terkompresi"
                className="w-full h-full object-contain bg-slate-950"
              />
            ) : (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={`w-full h-full object-cover ${cameraReady ? 'opacity-100' : 'opacity-0'}`}
                />
                {!cameraReady && !cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-white/80 gap-2 text-xs">
                    <Camera className="w-8 h-8 animate-pulse text-[#00A859]" />
                    <span>Mengaktifkan kamera langsung...</span>
                  </div>
                )}
                {cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center gap-2.5 bg-slate-950/90 text-slate-200">
                    <ShieldAlert className="w-8 h-8 text-amber-400" />
                    <div className="text-xs leading-relaxed max-w-sm">{cameraError}</div>
                  </div>
                )}
              </>
            )}

            {captured && (
              <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-[11px] font-medium backdrop-blur-md border border-white/15 tabular-nums">
                Auto-Compress · {(captured.sizeBytes / 1024).toFixed(0)} KB · {captured.width}×{captured.height}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60 rounded-xl px-3 py-2">
            <span>Mode Kamera Langsung (Non-Galeri) · Foto otomatis dikompresi ke JPEG hemat ruang.</span>
          </div>

          {/* Controls */}
          {!captured ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Balik Kamera
                </button>
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => {
                    void handleDeviceCameraFallback(e.target.files?.[0] ?? null);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                {cameraError && (
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1D63B8] hover:bg-[#0D3B7A] text-white text-xs font-semibold shadow-sm"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Kamera Perangkat
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={!cameraReady}
                onClick={handleSnap}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0D3B7A] to-[#00A859] hover:brightness-105 text-white text-xs font-bold shadow-md disabled:opacity-45"
              >
                <Camera className="w-4 h-4" />
                Jepret Foto
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setCaptured(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Ulangi Foto
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirm}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#00A859] to-[#059669] hover:brightness-105 text-white text-xs font-bold shadow-md disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                {submitting ? 'Mengunggah...' : 'Gunakan Foto Bukti'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
