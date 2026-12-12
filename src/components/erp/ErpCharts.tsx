import { formatShortIdr } from '../../utils/erpLogic';

export function RevenueBarChart({
  items,
  valueFormatter = formatShortIdr,
}: {
  items: Array<{ label: string; value: number; secondary?: number }>;
  valueFormatter?: (v: number) => string;
}) {
  if (items.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-slate-400">
        Belum ada data transaksi pada periode ini.
      </div>
    );
  }
  const max = Math.max(...items.map((i) => Math.max(i.value, i.secondary ?? 0)), 1);

  return (
    <div className="space-y-2">
      <div className="h-44 flex items-end gap-3 pt-4 pb-1 px-1">
        {items.map((item) => {
          const hPct = Math.max(6, Math.round((item.value / max) * 100));
          const secPct =
            item.secondary !== undefined
              ? Math.max(4, Math.round((item.secondary / max) * 100))
              : null;
          return (
            <div key={item.label} className="flex-1 flex flex-col items-center gap-1.5 min-w-0 h-full justify-end group">
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate max-w-full">
                {valueFormatter(item.value)}
              </span>
              <div className="w-full flex items-end justify-center gap-1 flex-1">
                <div
                  className="w-full max-w-[34px] rounded-t-md bg-blue-600 dark:bg-sky-500 transition-all group-hover:bg-blue-700"
                  style={{ height: `${hPct}%` }}
                  title={`${item.label}: ${valueFormatter(item.value)}`}
                />
                {secPct !== null && (
                  <div
                    className="w-full max-w-[20px] rounded-t-md bg-slate-300 dark:bg-slate-600 transition-all"
                    style={{ height: `${secPct}%` }}
                    title={`Pembanding: ${valueFormatter(item.secondary ?? 0)}`}
                  />
                )}
              </div>
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate max-w-full">
                {item.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DonutStatusChart({
  segments,
  centerValue,
  centerLabel,
}: {
  segments: Array<{ label: string; count: number; color: string }>;
  centerValue: string | number;
  centerLabel: string;
}) {
  const total = segments.reduce((a, b) => a + b.count, 0);
  const r = 38;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative w-28 h-28 shrink-0">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke="currentColor"
            className="text-slate-100 dark:text-slate-800"
            strokeWidth="12"
          />
          {total > 0 &&
            segments.map((seg) => {
              if (seg.count <= 0) return null;
              const dash = (seg.count / total) * circumference;
              const el = (
                <circle
                  key={seg.label}
                  cx="50"
                  cy="50"
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="12"
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += dash;
              return el;
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white leading-none">
            {centerValue}
          </span>
          <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">{centerLabel}</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.count / total) * 100) : 0;
          return (
            <div key={seg.label} className="flex items-center justify-between text-xs gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: seg.color }}
                  aria-hidden="true"
                />
                <span className="text-slate-700 dark:text-slate-300 truncate">{seg.label}</span>
              </div>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white shrink-0">
                {seg.count} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function HorizontalBarBreakdown({
  rows,
  valueFormatter = (v) => String(v),
}: {
  rows: Array<{ label: string; value: number; hint?: string }>;
  valueFormatter?: (v: number) => string;
}) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  if (rows.length === 0) {
    return <p className="text-xs text-slate-400 py-4 text-center">Belum ada data tersedia.</p>;
  }
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.label} className="space-y-1">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
              {r.label}
              {r.hint && <span className="text-slate-400 font-normal"> · {r.hint}</span>}
            </span>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white shrink-0">
              {valueFormatter(r.value)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-blue-600 dark:bg-sky-500 transition-all"
              style={{ width: `${Math.max(4, Math.round((r.value / max) * 100))}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function BudgetVsActualChart({
  divisions,
}: {
  divisions: Array<{
    divisionName: string;
    allocatedAmount: number;
    realizedAmount: number;
    utilizationRate: number;
  }>;
}) {
  if (divisions.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-slate-400">
        Belum ada data alokasi anggaran pada bulan berjalan.
      </div>
    );
  }
  const max = Math.max(
    ...divisions.map((d) => Math.max(d.allocatedAmount, d.realizedAmount)),
    1,
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end gap-4 text-[11px] text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
          Budget (Alokasi)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 dark:bg-sky-500" aria-hidden="true" />
          Actual (Realisasi)
        </span>
      </div>

      <div className="h-48 flex items-end gap-3 pt-4 pb-1 px-1 overflow-x-auto">
        {divisions.map((d) => {
          const budgetPct = Math.max(6, Math.round((d.allocatedAmount / max) * 100));
          const actualPct = Math.max(4, Math.round((d.realizedAmount / max) * 100));
          const isOver = d.realizedAmount > d.allocatedAmount;
          return (
            <div
              key={d.divisionName}
              className="flex-1 min-w-[68px] flex flex-col items-center gap-1.5 h-full justify-end"
            >
              <span className="text-[10px] font-mono tabular-nums font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                {d.utilizationRate}%
              </span>
              <div className="w-full flex items-end justify-center gap-1 flex-1">
                <div
                  className="w-4 sm:w-5 rounded-t-sm bg-slate-300 dark:bg-slate-600 transition-all"
                  style={{ height: `${budgetPct}%` }}
                  title={`${d.divisionName} · Budget: ${formatShortIdr(d.allocatedAmount)}`}
                />
                <div
                  className={`w-4 sm:w-5 rounded-t-sm transition-all ${
                    isOver ? 'bg-red-600 dark:bg-red-500' : 'bg-blue-600 dark:bg-sky-500'
                  }`}
                  style={{ height: `${actualPct}%` }}
                  title={`${d.divisionName} · Realisasi: ${formatShortIdr(d.realizedAmount)}`}
                />
              </div>
              <span
                className="text-[11px] font-medium text-slate-700 dark:text-slate-300 truncate max-w-full text-center"
                title={d.divisionName}
              >
                {d.divisionName}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

