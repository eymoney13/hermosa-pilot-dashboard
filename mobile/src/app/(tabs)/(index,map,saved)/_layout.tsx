import { Stack, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable } from 'react-native';

import { colors } from '@/theme/colors';
import { font } from '@/theme/fonts';

// One stack per tab, sharing beach/[slug] and account so they open inside
// whichever tab they were reached from. Each tab's first screen is its anchor.
export const unstable_settings = {
  index: { anchor: 'index' },
  map: { anchor: 'map' },
  saved: { anchor: 'saved' },
};

const TITLES: Record<string, string> = { index: 'Search', map: 'Map', saved: 'My Beaches' };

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
          headerRight: screen === 'saved' ? () => <AccountButton /> : undefined,
        }}
      />
      <Stack.Screen name="beach/[slug]" options={{ title: '' }} />
      <Stack.Screen name="account" options={{ title: 'Account' }} />
    </Stack>
  );
}

function AccountButton() {
  const router = useRouter();
  return (
    <Pressable onPress={() => router.push('/account')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Account">
      <SymbolView name="person.crop.circle" size={24} tintColor={colors.tint} />
    </Pressable>
  );
}
