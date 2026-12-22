import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { colors } from '@/theme/colors';
import { font } from '@/theme/fonts';

/** Full-screen spinner for a first load. */
export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
      <ActivityIndicator color={colors.tint} />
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
      <Text style={{ fontFamily: font.heading, fontSize: 18, color: colors.ink }}>Couldn’t load the forecast</Text>
      <Text selectable style={{ fontFamily: font.body, fontSize: 15, color: colors.secondaryLabel, textAlign: 'center' }}>
        {error.message}
      </Text>
      <Pressable
        onPress={onRetry}
        accessibilityRole="button"
        style={({ pressed }) => ({
          marginTop: 8,
          paddingHorizontal: 22,
          paddingVertical: 12,
          borderRadius: 999,
          backgroundColor: pressed ? colors.tintDeep : colors.tint,
        })}>
        <Text style={{ fontFamily: font.bold, fontSize: 15, color: '#ffffff' }}>Try again</Text>
      </Pressable>
    </View>
  );
}
