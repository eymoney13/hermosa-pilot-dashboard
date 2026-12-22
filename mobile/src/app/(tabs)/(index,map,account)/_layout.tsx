import { Stack } from 'expo-router';

import { colors } from '@/theme/colors';
import { font } from '@/theme/fonts';

// One stack per tab, sharing beach/[slug] so a beach opens inside whichever
// tab it was tapped in. Each tab's first screen is its anchor.
export const unstable_settings = {
  index: { anchor: 'index' },
  map: { anchor: 'map' },
  account: { anchor: 'account' },
};

const TITLES: Record<string, string> = { index: 'Beaches', map: 'Map', account: 'Account' };

export default function TabStackLayout({ segment }: { segment: string }) {
  const screen = segment.match(/\((.*)\)/)?.[1] ?? 'index';
  return (
    <Stack
      screenOptions={{
        headerBackButtonDisplayMode: 'minimal',
        headerTintColor: colors.tint,
        headerShadowVisible: false,
        headerLargeTitleShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        headerTitleStyle: { fontFamily: font.heading, color: colors.ink },
        headerLargeTitleStyle: { fontFamily: font.display, color: colors.ink },
        contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Screen
        name={screen}
        options={{
          title: TITLES[screen],
          headerLargeTitleEnabled: screen !== 'map',
          headerShown: screen !== 'map',
        }}
      />
      <Stack.Screen name="beach/[slug]" options={{ title: '' }} />
    </Stack>
  );
}
