import { useNavigation } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';

import type { BeachListResponse } from '@/api/types';
import { useApi } from '@/api/use-api';
import { BeachRow } from '@/components/beach-row';
import { LoadError, Loading } from '@/components/load-state';
import { colors } from '@/theme/colors';
import { longDate } from '@/utils/format';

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

  return (
    <FlatList
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colors.background }}
      data={beaches}
      keyExtractor={(b) => b.code}
      renderItem={({ item }) => <BeachRow beach={item} />}
      ItemSeparatorComponent={() => <View style={{ height: 1, marginLeft: 16, backgroundColor: colors.separator }} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      ListHeaderComponent={
        data ? (
          <Text style={{ color: colors.secondaryLabel, fontSize: 13, paddingHorizontal: 16, paddingVertical: 8 }}>
            Forecast for {longDate(data.predictionDate)}
          </Text>
        ) : undefined
      }
      ListEmptyComponent={
        <Text style={{ color: colors.secondaryLabel, fontSize: 15, textAlign: 'center', padding: 32 }}>
          {query ? `No beaches match “${query}”.` : 'No forecasts have been published yet today.'}
        </Text>
      }
    />
  );
}
