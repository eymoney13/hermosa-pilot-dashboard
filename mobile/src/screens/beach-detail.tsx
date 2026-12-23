import { useAuth } from '@clerk/expo';
import { Stack, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { openBrowserAsync } from 'expo-web-browser';
import { Alert, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import type { BeachDetail, BeachDetailResponse, Day, Driver, Status } from '@/api/types';
import { useApi } from '@/api/use-api';
import { BeachRow, RowDivider } from '@/components/beach-row';
import { Card, CardTitle, Eyebrow } from '@/components/card';
import { LoadError, Loading } from '@/components/load-state';
import { FREE_STAR_LIMIT, useMyBeaches } from '@/state/my-beaches';
import { colors, SCALE_LABELS, SCALE_STEPS, STATUS_FILL, STATUS_ON_FILL, TONE } from '@/theme/colors';
import { font } from '@/theme/fonts';
import { longDate, monthDay, neptuneIndex, percent, STATUS_LABEL, STATUS_SHORT, weekdayShort } from '@/utils/format';

const ADVISORY_URL = 'http://publichealth.lacounty.gov/phcommon/public/eh/water_quality/beach_grades.cfm';
// lib/data.ts ACCURACY_MIN_SAMPLES: below this, no percentage is claimed.
const ACCURACY_MIN_SAMPLES = 5;

// components/sandbox/riskTone.ts riskSummary: the line under the heading.
const RISK_SUMMARY: Record<Status, string> = {
  Good: 'Likely below the swimming limit',
  Moderate: 'May be above the swimming limit',
  Sensitive: 'Likely above the swimming limit',
  Unhealthy: 'Very likely above the swimming limit',
};

/** One beach: today's reading, the next days, why, and how often we've been right. */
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
      <Stack.Screen
        options={{ headerRight: () => <StarButton code={beach.code} name={beach.name} pro={data.entitled} /> }}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.tint} />}>
        <View style={{ gap: 4, paddingHorizontal: 2 }}>
          <Text selectable style={{ fontFamily: font.headingHeavy, fontSize: 26, lineHeight: 31, color: colors.ink }}>
            {beach.name}
          </Text>
          <Text style={{ fontFamily: font.body, fontSize: 14, color: colors.secondaryLabel }}>
            California · {monthDay(beach.predictionDate)}
          </Text>
        </View>

        {beach.spill ? <SpillNotice spill={beach.spill} /> : null}
        <TodayHero beach={beach} />
        <NextDays beach={beach} />

        {beach.summary.length > 0 ? (
          <Card>
            <CardTitle>What we’re seeing</CardTitle>
            <View style={{ gap: 12 }}>
              {beach.summary.map((paragraph, i) => (
                <Text key={i} selectable style={{ fontFamily: font.body, fontSize: 15, lineHeight: 23, color: colors.ink }}>
                  {paragraph}
                </Text>
              ))}
            </View>
          </Card>
        ) : null}

        <Factors beach={beach} />

        {neighbors.north || neighbors.south ? (
          <Card padded={false}>
            <View style={{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: 6 }}>
              <CardTitle>Nearby beaches</CardTitle>
            </View>
            {neighbors.north ? <BeachRow beach={neighbors.north} eyebrow="North" /> : null}
            {neighbors.north && neighbors.south ? <RowDivider /> : null}
            {neighbors.south ? <BeachRow beach={neighbors.south} eyebrow="South" /> : null}
            <View style={{ height: 6 }} />
          </Card>
        ) : null}

        <Accuracy beach={beach} />

        <View style={{ gap: 8, paddingHorizontal: 2, paddingTop: 4 }}>
          <Text style={{ fontFamily: font.body, fontSize: 12, lineHeight: 18, color: colors.secondaryLabel }}>
            Forecasts are estimates based on environmental data. For official beach advisories, check your local or
            state public health agency.
          </Text>
          <Pressable onPress={() => openBrowserAsync(ADVISORY_URL)} accessibilityRole="link" hitSlop={8}>
            <Text style={{ fontFamily: font.semibold, fontSize: 12, color: colors.tint }}>
              LA County beach water quality ↗
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </>
  );
}

/**
 * Adds the beach to My Beaches or takes it off. Saving needs an account, and
 * a free account keeps one beach (as on the site); removing always works.
 */
function StarButton({ code, name, pro }: { code: string; name: string; pro: boolean }) {
  const { has, toggle, starred } = useMyBeaches();
  const { isSignedIn } = useAuth();
  const router = useRouter();
  const on = has(code);
  const onPress = () => {
    if (on) return toggle(code);
    if (!isSignedIn) return router.push('/sign-in');
    if (!pro && starred.length >= FREE_STAR_LIMIT) {
      return Alert.alert('Free accounts can save one beach', 'Remove the beach in My Beaches to save this one instead.');
    }
    toggle(code);
  };
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={on ? `Remove ${name} from My Beaches` : `Add ${name} to My Beaches`}
      style={{ paddingHorizontal: 6 }}>
      <SymbolView name={on ? 'star.fill' : 'star'} size={22} tintColor={on ? '#e0a526' : colors.tint} />
    </Pressable>
  );
}

function SpillNotice({ spill }: { spill: NonNullable<BeachDetail['spill']> }) {
  const tone = TONE.Unhealthy;
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 10,
        alignItems: 'flex-start',
        padding: 14,
        borderRadius: 14,
        borderCurve: 'continuous',
        backgroundColor: tone.bg,
        borderWidth: 1,
        borderColor: '#f1c9c0',
      }}>
      <SymbolView name="exclamationmark.triangle.fill" size={18} tintColor={tone.fg} />
      <Text style={{ flex: 1, fontFamily: font.semibold, fontSize: 14, lineHeight: 20, color: tone.fg }}>
        {spill.tier === 'closure'
          ? `Sewage spill reported at ${spill.place}. Stay out of the water until it reopens.`
          : `Sewage spill reported nearby, at ${spill.place}.`}
      </Text>
    </View>
  );
}

/**
 * Today's Neptune Index, as on the site: a band-coloured tile with the
 * number, the band and what it means beside it, the ten-step scale, and the
 * percentage in small print. No tinted card behind it.
 */
function TodayHero({ beach }: { beach: BeachDetail }) {
  const index = neptuneIndex(beach.probability);
  return (
    <View style={{ gap: 14 }}>
      <Text style={{ fontFamily: font.heading, fontSize: 17, color: colors.ink }}>Neptune Index</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View
          accessibilityLabel={`Neptune Index ${index} of 10`}
          style={{
            width: 84,
            height: 84,
            borderRadius: 16,
            borderCurve: 'continuous',
            backgroundColor: STATUS_FILL[beach.status],
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text style={{ fontFamily: font.headingHeavy, fontSize: 40, lineHeight: 44, color: STATUS_ON_FILL[beach.status] }}>
            {index}
          </Text>
          <Text style={{ fontFamily: font.heading, fontSize: 11, color: STATUS_ON_FILL[beach.status] }}>of 10</Text>
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Eyebrow color={colors.secondaryLabel}>Today</Eyebrow>
          <Text style={{ fontFamily: font.heading, fontSize: 22, lineHeight: 26, color: colors.ink }}>
            {STATUS_LABEL[beach.status]}
          </Text>
          <Text style={{ fontFamily: font.body, fontSize: 14, lineHeight: 20, color: colors.ink }}>
            {RISK_SUMMARY[beach.status]}
          </Text>
        </View>
      </View>
      <Scale index={index} />
      {beach.noRecentSample ? (
        <Text style={{ fontFamily: font.body, fontSize: 13, lineHeight: 19, color: colors.secondaryLabel }}>
          No recent lab sample here, so this rests on weather and ocean conditions.
        </Text>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingBottom: 14,
          borderBottomWidth: 1,
          borderBottomColor: colors.separator,
        }}>
        <Text style={{ fontFamily: font.body, fontSize: 12, color: colors.secondaryLabel }}>
          {percent(beach.probability)} chance of unsafe bacteria
        </Text>
        <Pressable onPress={() => openBrowserAsync(ADVISORY_URL)} accessibilityRole="link" hitSlop={8}>
          <Text style={{ fontFamily: font.semibold, fontSize: 12, color: colors.ink, textDecorationLine: 'underline' }}>
            Advisories ↗
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Ten steps in their band colours; the reading's step is taller, the ones
 *  after it faded. Band names sit under their steps. */
function Scale({ index }: { index: number }) {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, height: 14 }}>
        {SCALE_STEPS.map((band, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: i + 1 === index ? 14 : 8,
              borderRadius: 3,
              backgroundColor: STATUS_FILL[band],
              opacity: i + 1 <= index ? 1 : 0.28,
            }}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {SCALE_LABELS.map((band) => (
          <Text key={band.label} style={{ flex: band.steps, fontFamily: font.semibold, fontSize: 10, color: colors.secondaryLabel }}>
            {band.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Yesterday and the next days, as on the site's Pro forecast. Locked days
 *  show the same two grey bars, so nothing can be read from them. */
function NextDays({ beach }: { beach: BeachDetail }) {
  const yesterday = beach.pastDays.find((d) => d.date === shiftDate(beach.predictionDate, -1));
  const days = [...(yesterday ? [yesterday] : []), ...beach.forecast.slice(0, 3)];
  if (days.length === 0) return null;
  const anyLocked = days.some((d) => d.locked);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={{ fontFamily: font.heading, fontSize: 17, color: colors.ink }}>Pro forecast</Text>
        <Text style={{ fontFamily: font.body, fontSize: 12, color: colors.secondaryLabel }}>
          {yesterday ? 'Yesterday + next 3 days' : 'Next 3 days'}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {days.map((day) => (
          <DayCard key={day.date} day={day} yesterday={day === yesterday} />
        ))}
      </View>
      {anyLocked ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 }}>
          <SymbolView name="lock.fill" size={12} tintColor={colors.secondaryLabel} />
          <Text style={{ fontFamily: font.medium, fontSize: 13, color: colors.secondaryLabel }}>
            Yesterday and the 3-day forecast are included with Neptune Pro.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** The ISO date `days` either side of `iso`. */
function shiftDate(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function DayCard({ day, yesterday }: { day: Day; yesterday: boolean }) {
  const shared = {
    flex: 1,
    gap: 4,
    padding: 10,
    borderRadius: 12,
    borderCurve: 'continuous' as const,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.separator,
  };
  const name = yesterday ? 'Yest.' : weekdayShort(day.date);
  if (day.locked) {
    return (
      <View accessibilityLabel={`${longDate(day.date)}: included with Neptune Pro`} style={shared}>
        <DayHeading name={name} date={day.date} />
        <View style={{ width: 22, height: 20, marginTop: 4, borderRadius: 4, backgroundColor: '#dfe5e3' }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <View style={{ flex: 1, height: 12, borderRadius: 4, backgroundColor: '#dfe5e3' }} />
          <SymbolView name="lock.fill" size={10} tintColor={colors.tertiaryLabel} />
        </View>
      </View>
    );
  }
  const index = neptuneIndex(day.probability);
  return (
    <View accessibilityLabel={`${longDate(day.date)}: Neptune Index ${index} of 10, ${STATUS_LABEL[day.status]}`} style={shared}>
      <DayHeading name={name} date={day.date} />
      <Text style={{ fontFamily: font.heading, fontSize: 22, marginTop: 2, color: colors.ink, fontVariant: ['tabular-nums'] }}>
        {index}
      </Text>
      <Text numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: 11, color: TONE[day.status].fg }}>
        {STATUS_SHORT[day.status]}
      </Text>
    </View>
  );
}

function DayHeading({ name, date }: { name: string; date: string }) {
  return (
    <View>
      <Text numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: 13, color: colors.ink }}>{name}</Text>
      <Text style={{ fontFamily: font.body, fontSize: 11, color: colors.secondaryLabel }}>{monthDay(date)}</Text>
    </View>
  );
}

/** What is pushing today's reading up or down. */
function Factors({ beach }: { beach: BeachDetail }) {
  const drivers: Driver[] =
    beach.drivers.length > 0
      ? beach.drivers.slice(0, 5)
      : beach.factors.map((factor) => ({ factor, direction: 'increasing risk' as const }));
  if (drivers.length === 0) return null;
  return (
    <Card>
      <CardTitle subtitle="These push today’s prediction up or down.">Top contributing factors</CardTitle>
      <View style={{ gap: 14 }}>
        {drivers.map((d) => {
          const up = d.direction === 'increasing risk';
          return (
            <View key={d.factor} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: up ? TONE.Unhealthy.bg : TONE.Good.bg,
                }}>
                <SymbolView
                  name={up ? 'arrow.up' : 'arrow.down'}
                  size={13}
                  weight="bold"
                  tintColor={up ? TONE.Unhealthy.fg : TONE.Good.fg}
                />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontFamily: font.semibold, fontSize: 15, color: colors.ink }}>{d.factor}</Text>
                {d.note ? (
                  <Text style={{ fontFamily: font.body, fontSize: 13, lineHeight: 19, color: colors.secondaryLabel }}>
                    {d.note}
                  </Text>
                ) : (
                  <Text style={{ fontFamily: font.body, fontSize: 13, color: colors.secondaryLabel }}>
                    {up ? 'Raises the risk' : 'Lowers the risk'}
                  </Text>
                )}
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

function Accuracy({ beach }: { beach: BeachDetail }) {
  const { totalSamples, totalMatches, samples } = beach.accuracy;
  if (totalSamples < ACCURACY_MIN_SAMPLES) return null;
  const pct = Math.round((totalMatches / totalSamples) * 100);
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <SymbolView name="target" size={20} tintColor={colors.tint} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: font.semibold, fontSize: 15, color: colors.ink }}>
            Past prediction accuracy: {pct}%
          </Text>
          <Text style={{ fontFamily: font.body, fontSize: 13, color: colors.secondaryLabel }}>
            Based on {totalSamples} lab samples
          </Text>
        </View>
      </View>
      {samples.length > 0 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 }}>
          {samples.map((s) => (
            <View
              key={s.date}
              accessibilityLabel={`${longDate(s.date)}: ${s.match ? 'matched the lab' : 'missed'}`}
              style={{ alignItems: 'center', gap: 4 }}>
              <SymbolView
                name={s.match ? 'checkmark.circle.fill' : 'xmark.circle.fill'}
                size={22}
                tintColor={s.match ? '#4f8a3c' : TONE.Unhealthy.fg}
              />
              <Text style={{ fontFamily: font.body, fontSize: 10, color: colors.secondaryLabel }}>{monthDay(s.date)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}
