import { useMemo } from 'react';
import QRCode from 'qrcode';

export function QrCodeSvg({ value, size = 84 }: { value: string; size?: number }) {
  const matrix = useMemo(() => {
    try {
      const qr = QRCode.create(value || 'GA-HUB', { errorCorrectionLevel: 'M' });
      const modules = qr.modules;
      const count = modules.size;
      const cells: Array<{ r: number; c: number }> = [];
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (modules.get(r, c)) {
            cells.push({ r, c });
          }
        }
      }
      return { count, cells };
    } catch {
      return { count: 21, cells: [] as Array<{ r: number; c: number }> };
    }
  }, [value]);

  const total = matrix.count + 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      className="bg-white rounded-lg border border-slate-200 shrink-0 shadow-xs"
      role="img"
      aria-label={`QR Code ${value}`}
    >
      <rect width={total} height={total} fill="#ffffff" />
      {matrix.cells.map((cell) => (
        <rect
          key={`${cell.r}-${cell.c}`}
          x={cell.c + 1}
          y={cell.r + 1}
          width={1}
          height={1}
          fill="#0B162C"
        />
      ))}
    </svg>
  );
}
