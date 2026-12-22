import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, Text, View } from 'react-native';

import type { BeachSummary } from '@/api/types';
import { ReadingSquare } from '@/components/status-badge';
import { colors, TONE } from '@/theme/colors';
import { font } from '@/theme/fonts';
import { STATUS_SHORT } from '@/utils/format';

/**
 * One beach in a list, like the site's "Beaches near me" rows: the
 * percentage in a coloured square, the name, and the risk in words.
 * `eyebrow` puts a small label above the name (e.g. "North"); `meta` a
 * grey line under it (e.g. "1.3 mi away").
 */
export function BeachRow({ beach, eyebrow, meta }: { beach: BeachSummary; eyebrow?: string; meta?: string }) {
  const router = useRouter();
  const tone = TONE[beach.status];
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityHint="Opens this beach's forecast"
      onPress={() => router.push({ pathname: '/beach/[slug]', params: { slug: beach.slug } })}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 14,
        paddingVertical: 12,
        backgroundColor: pressed ? colors.fill : colors.card,
      })}>
      <ReadingSquare status={beach.status} probability={beach.probability} />
      <View style={{ flex: 1, gap: 2 }}>
        {eyebrow ? (
          <Text style={{ fontFamily: font.heading, fontSize: 11, letterSpacing: 1, color: colors.tint }}>
            {eyebrow.toUpperCase()}
          </Text>
        ) : null}
        <Text style={{ fontFamily: font.semibold, fontSize: 15, color: colors.ink }} numberOfLines={2}>
          {beach.name}
        </Text>
        {meta ? <Text style={{ fontFamily: font.body, fontSize: 12, color: colors.secondaryLabel }}>{meta}</Text> : null}
        {beach.spill ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <SymbolView name="exclamationmark.triangle.fill" size={11} tintColor={colors.danger} />
            <Text style={{ fontFamily: font.semibold, fontSize: 12, color: colors.danger }}>
              {beach.spill === 'closure' ? 'Sewage spill reported' : 'Sewage spill nearby'}
            </Text>
          </View>
        ) : null}
      </View>
      <Text style={{ fontFamily: font.semibold, fontSize: 12, color: tone.fg }}>
        {STATUS_SHORT[beach.status]} risk
      </Text>
      <SymbolView name="chevron.right" size={12} weight="semibold" tintColor={tone.fg} />
    </Pressable>
  );
}

/** A hairline between rows, inset past the square. */
export function RowDivider() {
  return <View style={{ height: 1, marginLeft: 66, backgroundColor: colors.separator }} />;
}
