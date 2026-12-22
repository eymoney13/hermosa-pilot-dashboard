import { Stack } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { openBrowserAsync } from 'expo-web-browser';
import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import type { BeachDetail, BeachDetailResponse, Day } from '@/api/types';
import { useApi } from '@/api/use-api';
import { BeachRow } from '@/components/beach-row';
import { LoadError, Loading } from '@/components/load-state';
import { colors, STATUS_FILL, STATUS_ON_FILL } from '@/theme/colors';
import { longDate, monthDay, percent, STATUS_LABEL, weekdayShort } from '@/utils/format';

const ADVISORY_URL = 'http://publichealth.lacounty.gov/phcommon/public/eh/water_quality/beach_grades.cfm';
// lib/data.ts ACCURACY_MIN_SAMPLES: below this, no percentage is claimed.
const ACCURACY_MIN_SAMPLES = 5;

/** One beach: today's reading, the days around it, why, and how often we've been right. */
export function BeachDetailScreen({ slug }: { slug: string }) {
  const { data, error, loading, refreshing, refresh } = useApi<BeachDetailResponse>(
    `/beaches/${encodeURIComponent(slug)}`,
  );

  if (loading) return <Loading />;
  if (error && !data) return <LoadError error={error} onRetry={refresh} />;
  if (!data) return null;
  const { beach, neighbors } = data;

  return (
    <>
      <Stack.Screen options={{ title: beach.name }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={{ padding: 16, gap: 24, paddingBottom: 48 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        <Today beach={beach} />
        <DayStrip beach={beach} />

        {beach.summary.length > 0 ? (
          <Section title="What we’re seeing">
            <Card>
              <View style={{ gap: 10 }}>
                {beach.summary.map((paragraph, i) => (
                  <Text key={i} selectable style={{ color: colors.label, fontSize: 16, lineHeight: 23 }}>
                    {paragraph}
                  </Text>
                ))}
              </View>
            </Card>
          </Section>
        ) : null}

        {beach.factors.length > 0 ? (
          <Section title="Top contributing factors">
            <Card>
              <View style={{ gap: 8 }}>
                {beach.factors.map((factor, i) => (
                  <Text key={factor} style={{ color: colors.label, fontSize: 16 }}>
                    {i + 1}. {factor}
                  </Text>
                ))}
              </View>
            </Card>
          </Section>
        ) : null}

        <AccuracySection beach={beach} />

        {beach.locked ? (
          <Card>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <SymbolView name="lock.fill" size={18} tintColor={colors.secondaryLabel as string} />
              <Text style={{ flex: 1, color: colors.secondaryLabel, fontSize: 15, lineHeight: 21 }}>
                The 3-day forecast, past days and the full breakdown are included with Neptune Pro.
              </Text>
            </View>
          </Card>
        ) : null}

        {neighbors.north || neighbors.south ? (
          <Section title="Nearby beaches">
            <View style={{ borderRadius: 12, borderCurve: 'continuous', overflow: 'hidden' }}>
              {neighbors.north ? <BeachRow beach={neighbors.north} /> : null}
              {neighbors.north && neighbors.south ? (
                <View style={{ height: 1, marginLeft: 16, backgroundColor: colors.separator }} />
              ) : null}
              {neighbors.south ? <BeachRow beach={neighbors.south} /> : null}
            </View>
          </Section>
        ) : null}

        <View style={{ gap: 6 }}>
          <Text style={{ color: colors.secondaryLabel, fontSize: 13, lineHeight: 18 }}>
            Neptune is a forecast, not an official advisory. For closures and posted warnings, check the county
            health department.
          </Text>
          <Pressable onPress={() => openBrowserAsync(ADVISORY_URL)} accessibilityRole="link" hitSlop={8}>
            <Text style={{ color: colors.tint, fontSize: 13 }}>LA County beach water quality</Text>
          </Pressable>
        </View>
      </ScrollView>
    </>
  );
}

function Today({ beach }: { beach: BeachDetail }) {
  return (
    <View style={{ gap: 12 }}>
      {beach.spill ? (
        <View
          style={{
            flexDirection: 'row',
            gap: 10,
            alignItems: 'center',
            padding: 12,
            borderRadius: 12,
            borderCurve: 'continuous',
            backgroundColor: STATUS_FILL['Not recommended'],
          }}>
          <SymbolView name="exclamationmark.triangle.fill" size={18} tintColor="#ffffff" />
          <Text style={{ flex: 1, color: '#ffffff', fontSize: 15, fontWeight: '600' }}>
            {beach.spill.tier === 'closure'
              ? `Sewage spill reported at ${beach.spill.place}. Stay out of the water.`
              : `Sewage spill reported nearby, at ${beach.spill.place}.`}
          </Text>
        </View>
      ) : null}
      <Card>
        <View style={{ gap: 8 }}>
          <Text style={{ color: colors.secondaryLabel, fontSize: 15, fontWeight: '600' }}>
            Today · {longDate(beach.predictionDate)}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View
              style={{
                backgroundColor: STATUS_FILL[beach.status],
                borderRadius: 14,
                borderCurve: 'continuous',
                paddingHorizontal: 14,
                paddingVertical: 8,
              }}>
              <Text
                style={{
                  color: STATUS_ON_FILL[beach.status],
                  fontSize: 34,
                  fontWeight: '700',
                  fontVariant: ['tabular-nums'],
                }}>
                {percent(beach.probability)}
              </Text>
            </View>
            <Text style={{ flex: 1, color: colors.label, fontSize: 20, fontWeight: '600' }}>
              {STATUS_LABEL[beach.status]}
            </Text>
          </View>
          <Text style={{ color: colors.secondaryLabel, fontSize: 13, lineHeight: 18 }}>
            Our estimated chance that bacteria exceed the EPA safe-swimming limit.
            {beach.noRecentSample ? ' No recent lab sample here, so this rests on weather and ocean conditions.' : ''}
          </Text>
        </View>
      </Card>
    </View>
  );
}

/** Past days, today and the forecast, side by side. Locked days show a lock. */
function DayStrip({ beach }: { beach: BeachDetail }) {
  const today: Day = { date: beach.predictionDate, probability: beach.probability, status: beach.status };
  const days: { day: Day; isToday: boolean }[] = [
    ...beach.pastDays.map((day) => ({ day, isToday: false })),
    { day: today, isToday: true },
    ...beach.forecast.map((day) => ({ day, isToday: false })),
  ];
  if (days.length <= 1) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {days.map(({ day, isToday }) => (
        <View
          key={day.date}
          accessibilityLabel={
            day.locked
              ? `${longDate(day.date)}: included with Pro`
              : `${longDate(day.date)}: ${percent(day.probability)}, ${STATUS_LABEL[day.status]}`
          }
          style={{
            width: 64,
            alignItems: 'center',
            gap: 6,
            paddingVertical: 10,
            borderRadius: 12,
            borderCurve: 'continuous',
            backgroundColor: colors.card,
            borderWidth: isToday ? 2 : 0,
            borderColor: colors.tint,
          }}>
          <Text style={{ color: colors.secondaryLabel, fontSize: 12, fontWeight: '600' }}>
            {isToday ? 'Today' : weekdayShort(day.date)}
          </Text>
          <Text style={{ color: colors.tertiaryLabel, fontSize: 11 }}>{monthDay(day.date)}</Text>
          {day.locked ? (
            <View style={{ height: 26, justifyContent: 'center' }}>
              <SymbolView name="lock.fill" size={14} tintColor={colors.tertiaryLabel as string} />
            </View>
          ) : (
            <View
              style={{
                height: 26,
                minWidth: 44,
                borderRadius: 7,
                justifyContent: 'center',
                alignItems: 'center',
                backgroundColor: STATUS_FILL[day.status],
              }}>
              <Text
                style={{
                  color: STATUS_ON_FILL[day.status],
                  fontSize: 13,
                  fontWeight: '700',
                  fontVariant: ['tabular-nums'],
                }}>
                {percent(day.probability)}
              </Text>
            </View>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

function AccuracySection({ beach }: { beach: BeachDetail }) {
  const { totalSamples, totalMatches, samples } = beach.accuracy;
  if (totalSamples < ACCURACY_MIN_SAMPLES) return null;
  const pct = Math.round((totalMatches / totalSamples) * 100);
  return (
    <Section title="Past prediction accuracy">
      <Card>
        <View style={{ gap: 10 }}>
          <Text style={{ color: colors.label, fontSize: 16, lineHeight: 22 }}>
            Matched the lab result{' '}
            <Text style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>{pct}%</Text> of the time, across{' '}
            {totalSamples} lab samples.
          </Text>
          {samples.length > 0 ? (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {samples.map((s) => (
                <View
                  key={s.date}
                  accessibilityLabel={`${longDate(s.date)}: ${s.match ? 'matched' : 'missed'}`}
                  style={{ alignItems: 'center', gap: 4 }}>
                  <SymbolView
                    name={s.match ? 'checkmark.circle.fill' : 'xmark.circle.fill'}
                    size={22}
                    tintColor={s.match ? '#3B8A1E' : (colors.danger as string)}
                  />
                  <Text style={{ color: colors.tertiaryLabel, fontSize: 11 }}>{monthDay(s.date)}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </Card>
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.label, fontSize: 20, fontWeight: '700' }}>{title}</Text>
      {children}
    </View>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <View style={{ backgroundColor: colors.card, borderRadius: 12, borderCurve: 'continuous', padding: 16 }}>
      {children}
    </View>
  );
}
