import { useAuth } from '@clerk/expo';
import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import type { BeachListResponse } from '@/api/types';
import { useApi } from '@/api/use-api';
import { BeachRow, RowDivider } from '@/components/beach-row';
import { Card } from '@/components/card';
import { LoadError, Loading } from '@/components/load-state';
import { FREE_STAR_LIMIT, useMyBeaches } from '@/state/my-beaches';
import { colors } from '@/theme/colors';
import { font } from '@/theme/fonts';
import { monthDay } from '@/utils/format';

/** The My Beaches tab: every starred beach with today's reading, in the order starred. */
export function MyBeachesScreen() {
  const { data, error, loading, refreshing, refresh } = useApi<BeachListResponse>('/beaches');
  const { starred, toggle } = useMyBeaches();
  const { isSignedIn } = useAuth();
  const router = useRouter();

  if (loading) return <Loading />;
  if (error && !data) return <LoadError error={error} onRetry={refresh} />;
  if (!data) return null;

  // Stars for beaches no longer on the board are skipped. A reader whose Pro
  // ended keeps their stars; only the first shows until they're Pro again.
  const all = starred.flatMap((code) => data.beaches.filter((b) => b.code === code));
  const rows = data.entitled ? all : all.slice(0, FREE_STAR_LIMIT);
  const hidden = all.length - rows.length;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40, flexGrow: 1 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.tint} />}>
      {rows.length === 0 ? (
        <Card style={{ alignItems: 'center', paddingVertical: 32, paddingHorizontal: 24, gap: 10 }}>
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: 28,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.chip,
            }}>
            <SymbolView name="star" size={26} tintColor={colors.tint} />
          </View>
          <Text style={{ fontFamily: font.heading, fontSize: 18, color: colors.ink, textAlign: 'center' }}>
            No beaches saved yet
          </Text>
          <Text style={{ fontFamily: font.body, fontSize: 15, lineHeight: 22, color: colors.secondaryLabel, textAlign: 'center' }}>
            Tap the star on any beach and it will show up here, with today’s reading, every time you open Neptune.
            {isSignedIn ? '' : ' You’ll need a free account to save beaches.'}
          </Text>
          <Pressable
            onPress={() => router.navigate('/')}
            accessibilityRole="button"
            style={({ pressed }) => ({
              marginTop: 8,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingHorizontal: 22,
              paddingVertical: 13,
              borderRadius: 999,
              backgroundColor: pressed ? colors.tintDeep : colors.tint,
            })}>
            <SymbolView name="magnifyingglass" size={15} weight="semibold" tintColor="#ffffff" />
            <Text style={{ fontFamily: font.bold, fontSize: 15, color: '#ffffff' }}>Find a beach</Text>
          </Pressable>
        </Card>
      ) : (
        <>
          <View style={{ gap: 2 }}>
            <Text style={{ fontFamily: font.heading, fontSize: 18, color: colors.ink }}>Today’s readings</Text>
            <Text style={{ fontFamily: font.medium, fontSize: 13, color: colors.secondaryLabel }}>
              {monthDay(data.predictionDate)} · tap the star to remove a beach
            </Text>
          </View>
          <Card padded={false}>
            {rows.map((beach, i) => (
              <View key={beach.code}>
                {i > 0 ? <RowDivider /> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <BeachRow beach={beach} />
                  </View>
                  <Pressable
                    onPress={() => toggle(beach.code)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${beach.name} from My Beaches`}
                    hitSlop={8}
                    style={{ paddingHorizontal: 14, alignSelf: 'stretch', justifyContent: 'center' }}>
                    <SymbolView name="star.fill" size={20} tintColor="#e0a526" />
                  </Pressable>
                </View>
              </View>
            ))}
          </Card>
          {hidden > 0 ? (
            <Text style={{ fontFamily: font.body, fontSize: 13, lineHeight: 19, color: colors.secondaryLabel, paddingHorizontal: 4 }}>
              Free accounts show one saved beach. You have {hidden} more saved, which show while your account has Pro.
            </Text>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}
