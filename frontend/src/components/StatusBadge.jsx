import { Lock } from 'lucide-react';
import { getStatusMeta } from '../utils/formatters';

export default function StatusBadge({ status, showLockIcon = false }) {
  const meta = getStatusMeta(status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${meta.className}`}
    >
      {showLockIcon || status === 'locked' ? (
        <Lock className="w-3 h-3 shrink-0" />
      ) : (
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`} />
      )}
      {meta.label}
    </span>
  );
}
