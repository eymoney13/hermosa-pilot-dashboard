import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { colors } from '@/theme/colors';

/** Full-screen spinner for a first load. */
export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
      <ActivityIndicator />
    </View>
  );
}

/** Full-screen error with a way to try again. */
export function LoadError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        padding: 32,
        backgroundColor: colors.background,
      }}>
      <Text style={{ color: colors.label, fontSize: 17, fontWeight: '600' }}>Couldn’t load the forecast</Text>
      <Text selectable style={{ color: colors.secondaryLabel, fontSize: 15, textAlign: 'center' }}>
        {error.message}
      </Text>
      <Pressable onPress={onRetry} accessibilityRole="button" hitSlop={12}>
        <Text style={{ color: colors.tint, fontSize: 17 }}>Try again</Text>
      </Pressable>
    </View>
  );
}
