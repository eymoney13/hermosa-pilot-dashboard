import { Text, View } from 'react-native';

import type { Status } from '@/api/types';
import { STATUS_FILL, STATUS_ON_FILL } from '@/theme/colors';
import { percent, STATUS_SHORT } from '@/utils/format';

/** A beach's reading as a coloured pill: "44% · Moderate". */
export function StatusBadge({ status, probability }: { status: Status; probability: number }) {
  return (
    <View
      style={{
        backgroundColor: STATUS_FILL[status],
        borderRadius: 8,
        borderCurve: 'continuous',
        paddingHorizontal: 8,
        paddingVertical: 4,
        minWidth: 64,
        alignItems: 'center',
      }}>
      <Text
        style={{ color: STATUS_ON_FILL[status], fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
        {percent(probability)} · {STATUS_SHORT[status]}
      </Text>
    </View>
  );
}
