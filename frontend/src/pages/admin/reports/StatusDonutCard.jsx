import { useState } from 'react';
import { PieChart } from 'lucide-react';

const DONUT_RADIUS = 54;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

/**
 * Displays assignment status distribution with an interactive SVG donut chart and breakdown bars.
 */
export default function StatusDonutCard({ statusItems, totalAssignments, completedCount }) {
  const [hoveredKey, setHoveredKey] = useState(null);

  const completionPct =
    totalAssignments > 0 ? Math.round((completedCount / totalAssignments) * 100) : 0;

  let cumulativeLength = 0;
  const segments =
    totalAssignments > 0
      ? statusItems
          .filter((item) => item.count > 0)
          .map((item) => {
            const length = (item.count / totalAssignments) * DONUT_CIRCUMFERENCE;
            const segment = {
              ...item,
              length,
              offset: cumulativeLength,
            };
            cumulativeLength += length;
            return segment;
          })
      : [];

  const activeItem = statusItems.find((item) => item.key === hoveredKey) || null;
  const centerValue = activeItem
    ? `${totalAssignments > 0 ? Math.round((activeItem.count / totalAssignments) * 100) : 0}%`
    : `${completionPct}%`;
  const centerLabel = activeItem ? activeItem.label : 'Completed';

  return (
    <div className="h-full bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Assignment Status Breakdown</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Distribution across{' '}
            <span className="font-semibold text-slate-700 tabular-nums">{totalAssignments}</span>{' '}
            assigned document cop{totalAssignments === 1 ? 'y' : 'ies'}
          </p>
        </div>
        <div className="w-9 h-9 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-center text-slate-500 shrink-0">
          <PieChart className="w-4 h-4" />
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-6">
        <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
          <svg
            viewBox="0 0 140 140"
            className="w-full h-full -rotate-90"
            role="img"
            aria-label={`Assignment status donut chart showing ${completionPct}% completed`}
          >
            <circle
              cx="70"
              cy="70"
              r={DONUT_RADIUS}
              fill="none"
              strokeWidth="14"
              className="stroke-slate-100"
            />
            {segments.map((seg) => {
              const isHighlighted = !hoveredKey || hoveredKey === seg.key;
              return (
                <circle
                  key={seg.key}
                  cx="70"
                  cy="70"
                  r={DONUT_RADIUS}
                  fill="none"
                  strokeWidth={hoveredKey === seg.key ? 16 : 14}
                  strokeDasharray={`${seg.length} ${DONUT_CIRCUMFERENCE - seg.length}`}
                  strokeDashoffset={-seg.offset}
                  className={`${seg.strokeClass} transition-all duration-200 cursor-pointer ${
                    isHighlighted ? 'opacity-100' : 'opacity-30'
                  }`}
                  onMouseEnter={() => setHoveredKey(seg.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
            <span className="text-2xl font-bold text-slate-900 tabular-nums leading-none">
              {centerValue}
            </span>
            <span className="text-[11px] font-medium text-slate-500 mt-1 truncate max-w-[84px]">
              {centerLabel}
            </span>
          </div>
        </div>

        <div className="flex-1 w-full space-y-2.5">
          {statusItems.map((item) => {
            const pct =
              totalAssignments > 0 ? Math.round((item.count / totalAssignments) * 100) : 0;
            const isHovered = hoveredKey === item.key;
            return (
              <div
                key={item.key}
                onMouseEnter={() => setHoveredKey(item.key)}
                onMouseLeave={() => setHoveredKey(null)}
                className={`rounded-lg px-2.5 py-2 transition-colors cursor-default ${
                  isHovered ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${item.dotClass}`} />
                    {item.label}
                  </span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {item.count}{' '}
                    <span className="text-slate-400 font-normal">({pct}%)</span>
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${item.barClass}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
