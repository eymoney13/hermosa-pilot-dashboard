import type { Status } from '@/api/types';

// The web board's palette (components/sandbox/SandboxDashboard.module.css):
// a light, sea-green look. The app is light-only, like the site.
export const colors = {
  ink: '#173a3c', // headings and body text
  label: '#173a3c',
  secondaryLabel: '#607174',
  tertiaryLabel: '#8a9799',
  separator: '#dce5e2',
  background: '#f1f3f2', // page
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

// Solid tier fills (lib/data.ts RISK_TIERS), for the percentage squares and
// map pins, so a beach is the same colour on the site and in the app.
export const STATUS_FILL: Record<Status, string> = {
  Normal: '#97C459',
  'Slightly elevated': '#D5C82E',
  'Not recommended': '#E24B4A',
};

export const STATUS_ON_FILL: Record<Status, string> = {
  Normal: '#173404',
  'Slightly elevated': '#3f3a05',
  'Not recommended': '#ffffff',
};

// Soft tones for cards and labels (.low / .moderate / .high on the web).
export const TONE: Record<Status, { fg: string; bg: string }> = {
  Normal: { fg: '#3c6435', bg: '#edf4e7' },
  'Slightly elevated': { fg: '#786016', bg: '#f8f0d7' },
  'Not recommended': { fg: '#a63d36', bg: '#fbece7' },
};

// The scale bar under today's reading: four equal quarters (RISK_TIERS).
export const SCALE = [
  { label: 'Low', color: '#97C459', text: '#2D5A0B' },
  { label: 'Moderate', color: '#D5C82E', text: '#6B5F0E' },
  { label: 'High', color: '#E24B4A', text: '#7A1F1F' },
  { label: 'Very high', color: '#A32D2D', text: '#5A1414' },
] as const;
export const SCALE_TICKS = [0, 30, 50, 75, 100] as const;
