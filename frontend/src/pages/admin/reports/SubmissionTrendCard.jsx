import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';

function buildLast14UtcDays(trendRows = []) {
  const countsByDate = new Map(trendRows.map((row) => [row._id, row.count || 0]));
  const now = new Date();
  const baseUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  const days = [];
  for (let offset = 13; offset >= 0; offset -= 1) {
    const dt = new Date(baseUtc - offset * 24 * 60 * 60 * 1000);
    const isoDate = dt.toISOString().slice(0, 10);
    const shortLabel = dt.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    const compactLabel = `${dt.getUTCMonth() + 1}/${dt.getUTCDate()}`;
    days.push({
      isoDate,
      shortLabel,
      compactLabel,
      count: countsByDate.get(isoDate) || 0,
    });
  }
  return days;
}

/**
 * Displays a complete 14-day daily PDF submission bar chart with gridlines and hover tooltips.
 */
export default function SubmissionTrendCard({ submissionTrend = [] }) {
  const [hoveredDate, setHoveredDate] = useState(null);

  const days = useMemo(() => buildLast14UtcDays(submissionTrend), [submissionTrend]);
  const totalSubmissions14d = useMemo(
    () => days.reduce((sum, day) => sum + day.count, 0),
    [days]
  );
  const peakCount = useMemo(
    () => Math.max(0, ...days.map((day) => day.count)),
    [days]
  );
  const activeDays = useMemo(
    () => days.filter((day) => day.count > 0).length,
    [days]
  );

  const scaleMax = Math.max(1, peakCount);
  const midTick = scaleMax > 1 ? Math.ceil(scaleMax / 2) : null;

  return (
    <div className="h-full bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Submissions (Last 14 Days)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Daily final PDF completions (UTC calendar days)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
            <span className="text-slate-500">14d Total:</span>
            <span className="font-semibold text-slate-900 tabular-nums">{totalSubmissions14d}</span>
            <span className="text-slate-300">•</span>
            <span className="text-slate-500">Peak:</span>
            <span className="font-semibold text-slate-900 tabular-nums">{peakCount}/day</span>
            <span className="text-slate-300">•</span>
            <span className="text-slate-500">Active:</span>
            <span className="font-semibold text-slate-900 tabular-nums">{activeDays}d</span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-center text-slate-500 shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
        </div>
      </div>

      {totalSubmissions14d === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center py-8 px-4 rounded-xl bg-slate-50/70 border border-dashed border-slate-200 text-center">
          <BarChart3 className="w-7 h-7 text-slate-300 mb-2" />
          <p className="text-sm font-medium text-slate-600">No submissions in the past 14 days</p>
          <p className="text-xs text-slate-400 mt-0.5">
            Daily completion volume will chart here automatically once staff submit PDFs.
          </p>
        </div>
      ) : (
        <div className="relative pt-4">
          {/* Chart grid with Y-axis labels */}
          <div className="flex gap-2.5">
            <div className="flex flex-col justify-between h-36 text-[10px] font-medium text-slate-400 tabular-nums select-none w-5 text-right shrink-0">
              <span>{scaleMax}</span>
              <span>{midTick ?? ''}</span>
              <span>0</span>
            </div>

            <div className="flex-1 min-w-0">
              <div className="relative h-36">
                {/* Horizontal dashed gridlines */}
                <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                  <div className="border-t border-dashed border-slate-200/80" />
                  <div className="border-t border-dashed border-slate-200/80" />
                  <div className="border-t border-slate-200" />
                </div>

                {/* 14-day bars */}
                <div className="relative z-10 grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1 sm:gap-1.5 items-end h-full">
                  {days.map((day) => {
                    const heightPct =
                      day.count > 0 ? Math.max(10, Math.round((day.count / scaleMax) * 100)) : 0;
                    const isHovered = hoveredDate === day.isoDate;
                    return (
                      <div
                        key={day.isoDate}
                        className="relative h-full flex flex-col justify-end items-center"
                        onMouseEnter={() => setHoveredDate(day.isoDate)}
                        onMouseLeave={() => setHoveredDate(null)}
                      >
                        {isHovered ? (
                          <div className="absolute -top-7 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-md bg-slate-900 text-white text-[11px] font-medium px-2 py-0.5 shadow-md pointer-events-none">
                            {day.shortLabel}:{' '}
                            <span className="font-semibold tabular-nums">{day.count}</span>
                          </div>
                        ) : null}

                        <div className="w-full h-full flex items-end justify-center">
                          {day.count > 0 ? (
                            <div
                              className={`w-full max-w-[24px] rounded-t-md transition-all duration-200 ${
                                isHovered
                                  ? 'bg-brand-700 shadow-sm'
                                  : 'bg-gradient-to-t from-brand-600 to-brand-500'
                              }`}
                              style={{ height: `${heightPct}%` }}
                            />
                          ) : (
                            <div className="w-full max-w-[20px] h-[3px] rounded-full bg-slate-200/80" />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* X-axis date labels */}
              <div className="mt-2 grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1 sm:gap-1.5">
                {days.map((day, idx) => {
                  const isHovered = hoveredDate === day.isoDate;
                  const showLabel = idx === 0 || idx === 6 || idx === 13 || idx % 3 === 0;
                  return (
                    <span
                      key={day.isoDate}
                      className={`text-center text-[10px] tabular-nums whitespace-nowrap ${
                        isHovered
                          ? 'text-slate-900 font-semibold'
                          : showLabel
                            ? 'text-slate-500'
                            : 'text-transparent sm:text-slate-400/70'
                      }`}
                    >
                      {day.compactLabel}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
