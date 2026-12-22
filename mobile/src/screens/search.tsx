import { useNavigation } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import type { BeachListResponse, BeachSummary } from '@/api/types';
import { useApi } from '@/api/use-api';
import { BeachRow, RowDivider } from '@/components/beach-row';
import { Card } from '@/components/card';
import { LoadError, Loading } from '@/components/load-state';
import { useLocation } from '@/hooks/use-location';
import { colors } from '@/theme/colors';
import { font } from '@/theme/fonts';
import { monthDay } from '@/utils/format';
import { FALLBACK_CENTER, FALLBACK_PLACE, milesAway, milesBetween } from '@/utils/geo';

const NEARBY_COUNT = 8;
const MAX_RESULTS = 50;

/** The Search tab: a search bar, and today's beaches nearest the reader. */
export function SearchScreen() {
  const { data, error, loading, refreshing, refresh } = useApi<BeachListResponse>('/beaches');
  const location = useLocation();
  const [query, setQuery] = useState('');
  const navigation = useNavigation();

  useEffect(() => {
    navigation.setOptions({
      headerSearchBarOptions: {
        placeholder: 'Search by beach name',
        autoCapitalize: 'none',
        tintColor: colors.tint,
        hideWhenScrolling: false,
        onChangeText: (event: { nativeEvent: { text: string } }) => setQuery(event.nativeEvent.text),
        onCancelButtonPress: () => setQuery(''),
      },
    });
  }, [navigation]);

  const origin = location.state.kind === 'ready' ? location.state.coords : FALLBACK_CENTER;
  const nearby = useMemo(
    () =>
      (data?.beaches ?? [])
        .map((beach) => ({ beach, miles: milesBetween(origin, beach) }))
        .sort((a, b) => a.miles - b.miles)
        .slice(0, NEARBY_COUNT),
    [data, origin],
  );
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return (data?.beaches ?? []).filter((b) => b.name.toLowerCase().includes(q)).slice(0, MAX_RESULTS);
  }, [data, query]);

  if (loading) return <Loading />;
  if (error && !data) return <LoadError error={error} onRetry={refresh} />;
  if (!data) return null;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.tint} />}>
      {results ? (
        <>
          <Heading title={`${results.length === MAX_RESULTS ? `${MAX_RESULTS}+` : results.length} results`} />
          {results.length > 0 ? (
            <RowCard beaches={results.map((beach) => ({ beach }))} />
          ) : (
            <Text style={{ fontFamily: font.body, fontSize: 15, color: colors.secondaryLabel, textAlign: 'center', padding: 24 }}>
              No beaches match “{query.trim()}”.
            </Text>
          )}
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
            <Heading title="Beaches near me" subtitle={`Today’s forecast · ${monthDay(data.predictionDate)}`} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingBottom: 2 }}>
              <SymbolView
                name={location.state.kind === 'ready' ? 'location.fill' : 'mappin.and.ellipse'}
                size={12}
                tintColor={colors.secondaryLabel}
              />
              <Text style={{ fontFamily: font.medium, fontSize: 12, color: colors.secondaryLabel }}>
                {location.state.kind === 'ready' ? 'Near you' : `Near ${FALLBACK_PLACE}`}
              </Text>
            </View>
          </View>
          <RowCard beaches={nearby.map(({ beach, miles }) => ({ beach, meta: milesAway(miles) }))} />
          <LocationPrompt state={location.state} onRequest={location.request} />
          <Text style={{ fontFamily: font.body, fontSize: 13, lineHeight: 19, color: colors.secondaryLabel, textAlign: 'center', paddingTop: 8 }}>
            Search above for any of {data.beaches.length} California beaches.
          </Text>
        </>
      )}
    </ScrollView>
  );
}

function Heading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={{ gap: 2, flexShrink: 1 }}>
      <Text style={{ fontFamily: font.heading, fontSize: 18, color: colors.ink }}>{title}</Text>
      {subtitle ? <Text style={{ fontFamily: font.medium, fontSize: 13, color: colors.secondaryLabel }}>{subtitle}</Text> : null}
    </View>
  );
}

function RowCard({ beaches }: { beaches: { beach: BeachSummary; meta?: string }[] }) {
  return (
    <Card padded={false}>
      {beaches.map(({ beach, meta }, i) => (
        <View key={beach.code}>
          {i > 0 ? <RowDivider /> : null}
          <BeachRow beach={beach} meta={meta} />
        </View>
      ))}
    </Card>
  );
}

/** Asks for location when "near me" is still the fallback centre. */
function LocationPrompt({ state, onRequest }: { state: ReturnType<typeof useLocation>['state']; onRequest: () => void }) {
  if (state.kind === 'ready' || state.kind === 'loading' || state.kind === 'unavailable') return null;
  const locating = state.kind === 'locating';
  const settings = state.kind === 'denied' && !state.canAsk;
  const label = locating
    ? 'Finding beaches near you…'
    : settings
      ? 'Turn on location in Settings'
      : state.kind === 'failed'
        ? 'Couldn’t find your location. Try again'
        : 'Use my location';
  return (
    <Pressable
      onPress={settings ? () => Linking.openSettings() : onRequest}
      disabled={locating}
      accessibilityRole="button"
      accessibilityState={{ busy: locating }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 12,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: colors.chipBorder,
        backgroundColor: pressed ? '#e1f0ee' : colors.chip,
      })}>
      {locating ? (
        <ActivityIndicator size="small" color={colors.tint} />
      ) : (
        <SymbolView name="location.fill" size={14} tintColor={colors.tint} />
      )}
      <Text style={{ fontFamily: font.semibold, fontSize: 14, color: colors.chipText }}>{label}</Text>
    </Pressable>
  );
}
