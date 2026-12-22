import type { Status } from '@/api/types';

// The web board's wording (lib/data.ts TIER_LABEL / STATUS_LABEL).
export const STATUS_LABEL: Record<Status, string> = {
  Normal: 'Low bacteria levels',
  'Slightly elevated': 'Moderate bacteria levels',
  'Not recommended': 'High bacteria levels',
};

export const STATUS_SHORT: Record<Status, string> = {
  Normal: 'Low',
  'Slightly elevated': 'Moderate',
  'Not recommended': 'High',
};

/** 0-1 probability as a whole percent, e.g. 0.4407 → "44%". */
export function percent(probability: number): string {
  return `${Math.round(Math.max(0, Math.min(1, probability)) * 100)}%`;
}

// ISO dates are calendar days on the California coast, not instants: read
// them at noon UTC so no time zone can move them to a neighbouring day.
function day(iso: string): Date {
  return new Date(`${iso}T12:00:00Z`);
}

/** "Monday, December 21" */
export function longDate(iso: string): string {
  return day(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

/** "Mon" */
export function weekdayShort(iso: string): string {
  return day(iso).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
}

/** "Dec 21" */
export function monthDay(iso: string): string {
  return day(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}
