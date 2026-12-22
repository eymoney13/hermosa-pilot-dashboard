import { Color } from 'expo-router';
import { Platform } from 'react-native';

import type { Status } from '@/api/types';

/** System colours: these follow light/dark mode and accessibility settings. */
export const colors = {
  label: Platform.select({ ios: Color.ios.label, default: '#000000' })!,
  secondaryLabel: Platform.select({ ios: Color.ios.secondaryLabel, default: '#3c3c43' })!,
  tertiaryLabel: Platform.select({ ios: Color.ios.tertiaryLabel, default: '#8e8e93' })!,
  separator: Platform.select({ ios: Color.ios.separator, default: '#c6c6c8' })!,
  background: Platform.select({ ios: Color.ios.systemGroupedBackground, default: '#f2f2f7' })!,
  card: Platform.select({ ios: Color.ios.secondarySystemGroupedBackground, default: '#ffffff' })!,
  fill: Platform.select({ ios: Color.ios.tertiarySystemFill, default: '#e5e5ea' })!,
  tint: Platform.select({ ios: Color.ios.systemBlue, default: '#007aff' })!,
  danger: Platform.select({ ios: Color.ios.systemRed, default: '#ff3b30' })!,
};

// The web board's tier colours (lib/data.ts RISK_TIERS / STATUS_BAND_TEXT),
// so a beach reads the same colour on the site and in the app.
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
