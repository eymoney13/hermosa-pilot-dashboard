import { useNavigation } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';

import type { BeachListResponse, BeachSummary } from '@/api/types';
import { useApi } from '@/api/use-api';
import { BeachRow, RowDivider } from '@/components/beach-row';
import { LoadError, Loading } from '@/components/load-state';
import { colors } from '@/theme/colors';
import { font } from '@/theme/fonts';
import { monthDay } from '@/utils/format';

const RADIUS = 16;

/** Every beach with today's reading, searchable by name. */
export function BeachList() {
  const { data, error, loading, refreshing, refresh } = useApi<BeachListResponse>('/beaches');
  const [query, setQuery] = useState('');
  const navigation = useNavigation();

  useEffect(() => {
    navigation.setOptions({
      headerSearchBarOptions: {
        placeholder: 'Search beaches',
        autoCapitalize: 'none',
        tintColor: colors.tint,
        onChangeText: (event: { nativeEvent: { text: string } }) => setQuery(event.nativeEvent.text),
        onCancelButtonPress: () => setQuery(''),
      },
    });
  }, [navigation]);

  const beaches = useMemo(() => {
    const all = data?.beaches ?? [];
    const q = query.trim().toLowerCase();
    return q ? all.filter((b) => b.name.toLowerCase().includes(q)) : all;
  }, [data, query]);

  if (loading) return <Loading />;
  if (error && !data) return <LoadError error={error} onRetry={refresh} />;

  const last = beaches.length - 1;
  return (
    <FlatList
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
      data={beaches}
      keyExtractor={(b) => b.code}
      renderItem={({ item, index }) => <ListRow beach={item} first={index === 0} last={index === last} />}
      ItemSeparatorComponent={Separator}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.tint} />}
      ListHeaderComponent={
        data ? (
          <View style={{ paddingTop: 4, paddingBottom: 12, gap: 2 }}>
            <Text style={{ fontFamily: font.heading, fontSize: 17, color: colors.ink }}>Today’s forecast</Text>
            <Text style={{ fontFamily: font.medium, fontSize: 13, color: colors.secondaryLabel }}>
              {monthDay(data.predictionDate)} · {data.beaches.length} California beaches
            </Text>
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        <Text style={{ fontFamily: font.body, fontSize: 15, color: colors.secondaryLabel, textAlign: 'center', padding: 32 }}>
          {query ? `No beaches match “${query}”.` : 'No forecasts have been published yet today.'}
        </Text>
      }
    />
  );
}

// Each row is its own view, so the card's rounded corners go on the first
// and last rows rather than on a wrapper (FlatList has none to round).
function ListRow({ beach, first, last }: { beach: BeachSummary; first: boolean; last: boolean }) {
  return (
    <View
      style={{
        overflow: 'hidden',
        borderTopLeftRadius: first ? RADIUS : 0,
        borderTopRightRadius: first ? RADIUS : 0,
        borderBottomLeftRadius: last ? RADIUS : 0,
        borderBottomRightRadius: last ? RADIUS : 0,
        borderCurve: 'continuous',
        backgroundColor: colors.card,
      }}>
      <BeachRow beach={beach} />
    </View>
  );
}

function Separator() {
  return (
    <View style={{ backgroundColor: colors.card }}>
      <RowDivider />
    </View>
  );
}
