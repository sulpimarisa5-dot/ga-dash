import { CheckCircle2, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface SignaturePadProps {
  value: string;
  onChange: (dataUrl: string) => void;
  disabled?: boolean;
  label?: string;
  height?: number;
}

export function SignaturePad({
  value,
  onChange,
  disabled = false,
  label = 'Tanda Tangan Digital',
  height = 132,
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(Boolean(value));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const rectWidth = canvas.clientWidth || 440;
    canvas.width = Math.round(rectWidth * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#0F172A';

    ctx.clearRect(0, 0, rectWidth, height);

    if (value && value.startsWith('data:image/')) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, rectWidth, height);
        ctx.drawImage(img, 0, 0, rectWidth, height);
      };
      img.src = value;
      setHasStroke(true);
    } else {
      setHasStroke(false);
    }
  }, [value, height]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getPoint(e);
    ctx.strokeStyle = document.documentElement.classList.contains('dark') ? '#E2E8F0' : '#0F172A';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    drawingRef.current = true;
    setHasStroke(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || disabled) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const finishStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    onChange(canvas.toDataURL('image/png'));
  };

  const handleClear = () => {
    if (disabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasStroke(false);
    onChange('');
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">{label}</label>
        <div className="flex items-center gap-2">
          {hasStroke && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#00A859]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Tertandatangani
            </span>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={handleClear}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg glass-raised text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-red-600 disabled:opacity-50"
          >
            <RotateCcw className="w-3 h-3" />
            Ulangi
          </button>
        </div>
      </div>

      <div
        className={`relative rounded-xl bg-[#F1F5F9] dark:bg-slate-900/80 border border-slate-200/85 dark:border-slate-700/75 overflow-hidden ${
          disabled ? 'opacity-65 cursor-not-allowed' : ''
        }`}
      >
        <canvas
          ref={canvasRef}
          style={{ height: `${height}px` }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className={`w-full block touch-none ${disabled ? 'pointer-events-none' : 'cursor-crosshair'}`}
        />
        {!hasStroke && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-slate-400 dark:text-slate-500">
            {disabled ? 'Tanda tangan terkunci' : 'Bubuhkan tanda tangan digital di area ini'}
          </div>
        )}
      </div>
    </div>
  );
}
