const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

export function formatInr(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined || amount === '') {
    return '—';
  }

  const value = typeof amount === 'number' ? amount : Number(amount);
  return Number.isFinite(value) ? inrFormatter.format(value) : '—';
}

export function formatLabel(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }

  const words = value.replaceAll('_', ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatSimilarity(similarity: number): string {
  return `${(similarity * 100).toFixed(1)}%`;
}

const BADGE_VARIANTS: Record<string, string> = {
  needs_more_info: 'info',
  approve_refund: 'success',
  partial_refund_or_exchange: 'warning',
  deny_refund: 'danger',
  escalate_to_human: 'escalated',
  OPEN: 'info',
  RESOLVED: 'success',
  ESCALATED: 'escalated',
  PENDING: 'info',
  REFUND_APPROVED: 'success',
  PARTIAL_REFUND_OFFERED: 'warning',
  REFUND_DENIED: 'danger',
};

export function badgeClass(value: string): string {
  return `badge badge--${BADGE_VARIANTS[value] ?? 'neutral'}`;
}

export function decisionLabel(decision: string, refundAmountInr: number | null = null): string {
  switch (decision) {
    case 'needs_more_info':
      return 'Clarifying';
    case 'approve_refund':
      return refundAmountInr === null
        ? 'Refund Approved'
        : `Refund Approved ${formatInr(refundAmountInr)}`;
    case 'partial_refund_or_exchange':
      return 'Partial Refund / Exchange';
    case 'deny_refund':
      return 'Refund Denied';
    case 'escalate_to_human':
      return 'Escalated to Specialist';
    default:
      return formatLabel(decision);
  }
}

export function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('en-IN', { timeStyle: 'short' }).format(date);
}
