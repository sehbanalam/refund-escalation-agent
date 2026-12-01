import { formatDateTime, formatInr, formatLabel, formatSimilarity } from './format';

describe('formatInr', () => {
  it('formats amounts with the INR symbol and Indian grouping', () => {
    expect(formatInr(1299)).toBe('₹1,299.00');
    expect(formatInr('3400.5')).toBe('₹3,400.50');
  });

  it('returns a dash for missing or invalid amounts', () => {
    expect(formatInr(null)).toBe('—');
    expect(formatInr(undefined)).toBe('—');
    expect(formatInr('not a number')).toBe('—');
  });
});

describe('formatLabel', () => {
  it('turns backend enum values into readable labels', () => {
    expect(formatLabel('approve_refund')).toBe('Approve refund');
    expect(formatLabel('REFUND_APPROVED')).toBe('Refund approved');
  });

  it('returns a dash for empty values', () => {
    expect(formatLabel(null)).toBe('—');
  });
});

describe('formatSimilarity', () => {
  it('renders a vector similarity as a percentage', () => {
    expect(formatSimilarity(0.727045)).toBe('72.7%');
  });
});

describe('formatDateTime', () => {
  it('formats ISO timestamps and tolerates missing values', () => {
    expect(formatDateTime('2026-12-01T04:00:00.000Z')).toContain('2026');
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime('invalid')).toBe('—');
  });
});
