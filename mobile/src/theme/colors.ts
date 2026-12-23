import type { Status } from '@/api/types';

// The web board's palette (components/sandbox/SandboxDashboard.module.css):
// a light, sea-green look. The app is light-only, like the site.
export const colors = {
  ink: '#173a3c', // headings and body text
  label: '#173a3c',
  secondaryLabel: '#607174',
  tertiaryLabel: '#8a9799',
  separator: '#dce5e2',
  background: '#fbfaf7', // page: warm white, as on the site
  card: '#ffffff',
  fill: '#eef2f0', // pressed rows
  tint: '#2c8487', // teal: buttons, links, the tab bar
  tintDeep: '#246f72',
  chip: '#eef6f5',
  chipBorder: '#cfe3e0',
  chipText: '#1d5557',
  danger: '#a63d36',
  locked: '#f3f5f0',
  lockedText: '#74807c',
  marker: '#053563', // the Neptune mark on the scale
};

// Solid band fills (lib/data.ts PIN_COLOR), for the index squares and map
// pins, so a beach is the same colour on the site and in the app.
export const STATUS_FILL: Record<Status, string> = {
  Good: '#2d8a4e',
  Moderate: '#D5C82E',
  Sensitive: '#EF9F27',
  Unhealthy: '#cc3333',
};

// The number on a fill (lib/data.ts PIN_TEXT).
export const STATUS_ON_FILL: Record<Status, string> = {
  Good: '#ffffff',
  Moderate: '#3f3a05',
  Sensitive: '#3d2402',
  Unhealthy: '#ffffff',
};

// Soft tones for labels (.low / .moderate / .sensitive / .high on the web).
export const TONE: Record<Status, { fg: string; bg: string }> = {
  Good: { fg: '#3c6435', bg: '#edf4e7' },
  Moderate: { fg: '#786016', bg: '#f8f0d7' },
  Sensitive: { fg: '#8f4a0a', bg: '#fcebd8' },
  Unhealthy: { fg: '#a63d36', bg: '#fbece7' },
};

// The ten steps under today's reading, each in its band's fill, with the
// band names under them (the web's scale: "Caution" for sensitive groups).
export const SCALE_STEPS: Status[] = ['Good', 'Good', 'Good', 'Moderate', 'Moderate', 'Sensitive', 'Sensitive', 'Unhealthy', 'Unhealthy', 'Unhealthy'];
export const SCALE_LABELS = [
  { label: 'Good', steps: 3 },
  { label: 'Moderate', steps: 2 },
  { label: 'Caution', steps: 2 },
  { label: 'Unhealthy', steps: 3 },
] as const;
