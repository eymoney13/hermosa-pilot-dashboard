import { Text, View } from 'react-native';

import type { Status } from '@/api/types';
import { STATUS_FILL, STATUS_ON_FILL } from '@/theme/colors';
import { font } from '@/theme/fonts';
import { neptuneIndex } from '@/utils/format';

/** The Neptune Index in a solid band-coloured square, as in the site's lists. */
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
          fontFamily: font.headingHeavy,
          fontSize: Math.round(size * 0.45),
          color: STATUS_ON_FILL[status],
          fontVariant: ['tabular-nums'],
        }}>
        {neptuneIndex(probability)}
      </Text>
    </View>
  );
}
