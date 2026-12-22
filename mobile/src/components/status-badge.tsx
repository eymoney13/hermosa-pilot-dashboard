import { Text, View } from 'react-native';

import type { Status } from '@/api/types';
import { STATUS_FILL, STATUS_ON_FILL } from '@/theme/colors';
import { font } from '@/theme/fonts';
import { percent } from '@/utils/format';

/** The percentage in a solid tier-coloured square, as in the site's lists. */
export function ReadingSquare({ status, probability, size = 40 }: { status: Status; probability: number; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 7,
        borderCurve: 'continuous',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: STATUS_FILL[status],
      }}>
      <Text
        style={{
          fontFamily: font.bold,
          fontSize: size >= 40 ? 13 : 11,
          color: STATUS_ON_FILL[status],
          fontVariant: ['tabular-nums'],
        }}>
        {percent(probability)}
      </Text>
    </View>
  );
}
