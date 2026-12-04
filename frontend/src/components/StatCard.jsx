export default function StatCard({ title, value, subtitle, icon: Icon, tone = 'blue' }) {
  const toneClasses = {
    blue: 'bg-blue-50 text-blue-700 border-blue-100',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    amber: 'bg-amber-50 text-amber-700 border-amber-100',
    violet: 'bg-violet-50 text-violet-700 border-violet-100',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
    sky: 'bg-sky-50 text-sky-700 border-sky-100',
  }[tone] || 'bg-blue-50 text-blue-700 border-blue-100';

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 truncate">{title}</p>
        <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{value}</p>
        {subtitle ? <p className="mt-1 text-xs text-slate-500 truncate">{subtitle}</p> : null}
      </div>
      {Icon ? (
        <div className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${toneClasses}`}>
          <Icon className="w-5 h-5" />
        </div>
      ) : null}
    </div>
  );
}
