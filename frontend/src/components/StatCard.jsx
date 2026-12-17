export default function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  tone = 'blue',
  onClick,
  active = false,
}) {
  const toneStyles = {
    blue: {
      icon: 'bg-blue-50 text-blue-700 border-blue-100',
      active: 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/30',
      dot: 'bg-blue-600',
    },
    emerald: {
      icon: 'bg-emerald-50 text-emerald-700 border-emerald-100',
      active: 'border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-50/30',
      dot: 'bg-emerald-600',
    },
    amber: {
      icon: 'bg-amber-50 text-amber-700 border-amber-100',
      active: 'border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/30',
      dot: 'bg-amber-600',
    },
    violet: {
      icon: 'bg-violet-50 text-violet-700 border-violet-100',
      active: 'border-violet-500 ring-2 ring-violet-500/20 bg-violet-50/30',
      dot: 'bg-violet-600',
    },
    slate: {
      icon: 'bg-slate-100 text-slate-700 border-slate-200',
      active: 'border-slate-500 ring-2 ring-slate-500/20 bg-slate-50',
      dot: 'bg-slate-700',
    },
    sky: {
      icon: 'bg-sky-50 text-sky-700 border-sky-100',
      active: 'border-sky-500 ring-2 ring-sky-500/20 bg-sky-50/30',
      dot: 'bg-sky-600',
    },
  }[tone] || {
    icon: 'bg-blue-50 text-blue-700 border-blue-100',
    active: 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/30',
    dot: 'bg-blue-600',
  };

  const baseClass =
    'bg-white rounded-xl border p-5 shadow-sm flex items-start justify-between gap-4 transition-all text-left w-full';
  const stateClass = active
    ? toneStyles.active
    : onClick
    ? 'border-slate-200 hover:border-slate-300 hover:shadow-md cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500'
    : 'border-slate-200';

  const content = (
    <>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          {active ? (
            <span className={`w-2 h-2 rounded-full shrink-0 ${toneStyles.dot}`} aria-hidden="true" />
          ) : null}
          <p className="text-xs font-medium text-slate-500 truncate">{title}</p>
        </div>
        <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{value}</p>
        {subtitle ? <p className="mt-1 text-xs text-slate-500 truncate">{subtitle}</p> : null}
      </div>
      {Icon ? (
        <div
          className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${toneStyles.icon}`}
        >
          <Icon className="w-5 h-5" />
        </div>
      ) : null}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={`${baseClass} ${stateClass}`}
      >
        {content}
      </button>
    );
  }

  return <div className={`${baseClass} ${stateClass}`}>{content}</div>;
}
