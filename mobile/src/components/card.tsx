import type { ReactNode } from 'react';
import { Text, View, type ViewStyle } from 'react-native';

import { colors } from '@/theme/colors';
import { font } from '@/theme/fonts';

/** A white card on the grey page, as on the site. */
export function Card({ children, padded = true, style }: { children: ReactNode; padded?: boolean; style?: ViewStyle }) {
  return (
    <View
      style={[
        {
          backgroundColor: colors.card,
          borderRadius: 16,
          borderCurve: 'continuous',
          overflow: 'hidden',
          boxShadow: '0 1px 2px rgba(23,58,60,0.06)',
          padding: padded ? 18 : 0,
        },
        style,
      ]}>
      {children}
    </View>
  );
}

/** A card's heading, in Montserrat. */
export function CardTitle({ children, subtitle }: { children: ReactNode; subtitle?: string }) {
  return (
    <View style={{ gap: 4, marginBottom: 12 }}>
      <Text style={{ fontFamily: font.heading, fontSize: 17, color: colors.ink }}>{children}</Text>
      {subtitle ? (
        <Text style={{ fontFamily: font.body, fontSize: 13, lineHeight: 18, color: colors.secondaryLabel }}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

/** Small uppercase label, e.g. "TODAY". */
export function Eyebrow({ children, color = colors.tint }: { children: ReactNode; color?: string }) {
  return (
    <Text style={{ fontFamily: font.heading, fontSize: 11, letterSpacing: 1.4, color }}>
      {typeof children === 'string' ? children.toUpperCase() : children}
    </Text>
  );
}
