import type { ClaimStatus, ExpenseType } from '../types';
import { EXPENSE_TYPE_LABELS, STATUS_LABELS } from '../lib/format';
import { IconBriefcase, IconTravel, IconWallet } from './Icons';

export function StatusBadge({ status }: { status: ClaimStatus }) {
  return (
    <span className={`badge badge-${status}`}>
      <span className="badge-dot" aria-hidden="true" />
      {STATUS_LABELS[status] || status}
    </span>
  );
}

export function ExpenseTypeTag({ type, label }: { type: ExpenseType; label?: string }) {
  const Icon = type === 'travel' ? IconTravel : type === 'advance' ? IconWallet : IconBriefcase;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        fontSize: '12.5px',
        color: 'var(--ink-secondary)',
        fontWeight: 500,
      }}
    >
      <Icon size={14} />
      {label || EXPENSE_TYPE_LABELS[type] || type}
    </span>
  );
}
