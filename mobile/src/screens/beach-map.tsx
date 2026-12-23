import { router } from 'expo-router';
import { AppleMaps } from 'expo-maps';
import { useMemo } from 'react';
import { Text, View } from 'react-native';

import type { BeachListResponse } from '@/api/types';
import { useApi } from '@/api/use-api';
import { LoadError, Loading } from '@/components/load-state';
import { colors, STATUS_FILL } from '@/theme/colors';
import { neptuneIndex, STATUS_SHORT } from '@/utils/format';

// The web map's opening view when it can't locate the reader (South Bay).
const START = { latitude: 33.895, longitude: -118.42 };

/** Every beach on Apple Maps, coloured by today's reading. Tap a pin to open it. */
export function BeachMap() {
  const { data, error, loading, refresh } = useApi<BeachListResponse>('/beaches');

  const markers = useMemo(
    () =>
      (data?.beaches ?? [])
        .filter((b) => Number.isFinite(b.latitude) && Number.isFinite(b.longitude))
        .map((b) => ({
          id: b.slug,
          coordinates: { latitude: b.latitude, longitude: b.longitude },
          title: `${b.name} · ${neptuneIndex(b.probability)}/10 ${STATUS_SHORT[b.status]}`,
          tintColor: STATUS_FILL[b.status],
        })),
    [data],
  );

  if (process.env.EXPO_OS !== 'ios') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
        <Text style={{ color: colors.secondaryLabel }}>The map is available on iPhone.</Text>
      </View>
    );
  }
  if (loading) return <Loading />;
  if (error && !data) return <LoadError error={error} onRetry={refresh} />;

  return (
    <AppleMaps.View
      style={{ flex: 1 }}
      cameraPosition={{ coordinates: START, zoom: 10 }}
      markers={markers}
      uiSettings={{ compassEnabled: true, scaleBarEnabled: true }}
      // iOS 18+. On iOS 17 a tap shows the pin's title instead.
      onMarkerClick={(marker) => {
        if (marker.id) router.push({ pathname: '/beach/[slug]', params: { slug: marker.id } });
      }}
    />
  );
}
