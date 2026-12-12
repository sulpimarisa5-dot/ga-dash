import { useMemo } from 'react';

// Standard Code 128 bar-space module widths (each 6 digits, Stop pattern 106 has 7 digits)
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

export interface Barcode1DBar {
  x: number;
  width: number;
}

export function encodeCode128B(rawText: string): { totalWidth: number; bars: Barcode1DBar[]; text: string } {
  const sanitized = (rawText || 'MHKN-GA-01')
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, 32) || 'MHKN-GA-01';

  const codes: number[] = [104]; // Start Code B
  let checksum = 104;
  for (let i = 0; i < sanitized.length; i++) {
    const val = sanitized.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(106); // Stop pattern

  const bars: Barcode1DBar[] = [];
  let cursor = 0;
  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code] || CODE128_PATTERNS[0];
    for (let j = 0; j < pattern.length; j++) {
      const w = Number(pattern[j]);
      if (j % 2 === 0) {
        bars.push({ x: cursor, width: w });
      }
      cursor += w;
    }
  }

  return { totalWidth: cursor, bars, text: sanitized };
}

export function Barcode1DSvg({
  value,
  height = 46,
  className = '',
  barHeightClass = 'h-11',
}: {
  value: string;
  height?: number;
  className?: string;
  barHeightClass?: string;
}) {
  const encoded = useMemo(() => encodeCode128B(value), [value]);
  const quietZone = 8;
  const vbWidth = encoded.totalWidth + quietZone * 2;

  return (
    <div className={`w-full flex flex-col items-center gap-0.5 ${className}`}>
      <svg
        viewBox={`0 0 ${vbWidth} ${height}`}
        preserveAspectRatio="none"
        className={`w-full ${barHeightClass} block`}
        role="img"
        aria-label={`Barcode 1D ${encoded.text}`}
      >
        <rect width={vbWidth} height={height} fill="#ffffff" />
        {encoded.bars.map((bar, idx) => (
          <rect
            key={`${bar.x}-${idx}`}
            x={bar.x + quietZone}
            y={0}
            width={bar.width}
            height={height}
            fill="#0B162C"
          />
        ))}
      </svg>
      <span className="font-mono text-[10px] font-semibold tracking-[0.16em] text-slate-600 tabular-nums">
        {encoded.text}
      </span>
    </div>
  );
}
