import { Link } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, Text, View } from 'react-native';

import type { BeachSummary } from '@/api/types';
import { StatusBadge } from '@/components/status-badge';
import { colors } from '@/theme/colors';

/** One beach in a list; opens its detail screen. */
export function BeachRow({ beach }: { beach: BeachSummary }) {
  return (
    <Link href={{ pathname: '/beach/[slug]', params: { slug: beach.slug } }} asChild>
      <Pressable
        accessibilityHint="Opens this beach's forecast"
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 16,
          paddingVertical: 12,
          backgroundColor: pressed ? colors.fill : colors.card,
        })}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: colors.label, fontSize: 17 }} numberOfLines={2}>
            {beach.name}
          </Text>
          {beach.spill ? (
            <Text style={{ color: colors.danger, fontSize: 13, fontWeight: '600' }}>
              {beach.spill === 'closure' ? 'Sewage spill reported' : 'Sewage spill nearby'}
            </Text>
          ) : null}
        </View>
        <StatusBadge status={beach.status} probability={beach.probability} />
        <SymbolView name="chevron.right" size={13} tintColor={colors.tertiaryLabel as string} />
      </Pressable>
    </Link>
  );
}
