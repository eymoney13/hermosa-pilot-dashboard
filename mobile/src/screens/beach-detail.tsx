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
import { colors, SCALE, SCALE_TICKS, TONE } from '@/theme/colors';
import { font } from '@/theme/fonts';
import { longDate, monthDay, percent, STATUS_SHORT, weekdayShort } from '@/utils/format';

const ADVISORY_URL = 'http://publichealth.lacounty.gov/phcommon/public/eh/water_quality/beach_grades.cfm';
// lib/data.ts ACCURACY_MIN_SAMPLES: below this, no percentage is claimed.
const ACCURACY_MIN_SAMPLES = 5;

// components/sandbox/riskTone.ts riskSummary: the line under the heading.
const RISK_SUMMARY: Record<Status, string> = {
  Normal: 'Likely below the swimming limit',
  'Slightly elevated': 'May be elevated, likely still below the limit',
  'Not recommended': 'Likely above the swimming limit',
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
  const tone = TONE['Not recommended'];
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

/** Today's reading on a card tinted by its band, with the scale underneath. */
function TodayHero({ beach }: { beach: BeachDetail }) {
  const tone = TONE[beach.status];
  return (
    <View style={{ backgroundColor: tone.bg, borderRadius: 16, borderCurve: 'continuous', padding: 20, gap: 14 }}>
      <Eyebrow color={tone.fg}>Today</Eyebrow>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text
          style={{ flex: 1, fontFamily: font.headingSemi, fontSize: 34, lineHeight: 39, letterSpacing: -1, color: tone.fg }}>
          {STATUS_SHORT[beach.status]} risk
        </Text>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontFamily: font.bold, fontSize: 28, color: tone.fg, fontVariant: ['tabular-nums'] }}>
            {percent(beach.probability)}
          </Text>
          <Text style={{ fontFamily: font.medium, fontSize: 11, lineHeight: 14, color: tone.fg, textAlign: 'right' }}>
            chance of unsafe{'\n'}bacteria levels
          </Text>
        </View>
      </View>
      <Text style={{ fontFamily: font.body, fontSize: 16, lineHeight: 24, color: tone.fg }}>
        {RISK_SUMMARY[beach.status]}
        {beach.noRecentSample ? '. No recent lab sample here, so this rests on weather and ocean conditions.' : ''}
      </Text>
      <Scale probability={beach.probability} />
      <Text style={{ fontFamily: font.body, fontSize: 12, lineHeight: 18, color: tone.fg }}>
        Neptune model prediction. Always follow official beach advisories.
      </Text>
    </View>
  );
}

// Where a probability sits on the bar: its tier's quarter, then how far
// through the tier's range (components/sandbox/SandboxBeachDetail.tsx).
function scalePosition(probability: number): number {
  const pct = Math.max(0, Math.min(1, probability)) * 100;
  const i = Math.max(0, [30, 50, 75, Infinity].findIndex((max) => pct < max));
  const low = SCALE_TICKS[i];
  const high = SCALE_TICKS[i + 1];
  return (i + Math.min(1, (pct - low) / (high - low))) * 25;
}

function Scale({ probability }: { probability: number }) {
  const left = scalePosition(probability);
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ gap: 6 }}>
      <View style={{ height: 22, justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', height: 8, borderRadius: 999, overflow: 'hidden', gap: 2 }}>
          {SCALE.map((tier) => (
            <View key={tier.label} style={{ flex: 1, backgroundColor: tier.color }} />
          ))}
        </View>
        <View
          style={{
            position: 'absolute',
            left: `${left}%`,
            width: 22,
            height: 22,
            marginLeft: -11,
            borderRadius: 11,
            backgroundColor: '#ffffff',
            borderWidth: 2.5,
            borderColor: colors.marker,
            boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
          }}
        />
      </View>
      <View style={{ flexDirection: 'row' }}>
        {SCALE.map((tier) => (
          <Text
            key={tier.label}
            style={{ flex: 1, textAlign: 'center', fontFamily: font.semibold, fontSize: 11, color: tier.text }}>
            {tier.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** The forecast days after today, as cards. Locked days show a blank reading. */
function NextDays({ beach }: { beach: BeachDetail }) {
  if (beach.forecast.length === 0) return null;
  const anyLocked = beach.forecast.some((d) => d.locked);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {beach.forecast.map((day) => (
          <DayCard key={day.date} day={day} />
        ))}
      </View>
      {anyLocked ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 }}>
          <SymbolView name="lock.fill" size={12} tintColor={colors.secondaryLabel} />
          <Text style={{ fontFamily: font.medium, fontSize: 13, color: colors.secondaryLabel }}>
            The 3-day forecast is included with Neptune Pro.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function DayCard({ day }: { day: Day }) {
  const shared = {
    flex: 1,
    gap: 6,
    padding: 12,
    borderRadius: 12,
    borderCurve: 'continuous' as const,
  };
  if (day.locked) {
    return (
      <View
        accessibilityLabel={`${longDate(day.date)}: included with Neptune Pro`}
        style={{ ...shared, backgroundColor: colors.card, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.separator }}>
        <DayHeading date={day.date} color={colors.ink} />
        <Text style={{ fontFamily: font.bold, fontSize: 20, color: colors.separator }}>––%</Text>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.locked }} />
      </View>
    );
  }
  const tone = TONE[day.status];
  return (
    <View
      accessibilityLabel={`${longDate(day.date)}: ${percent(day.probability)}, ${STATUS_SHORT[day.status]} risk`}
      style={{ ...shared, backgroundColor: tone.bg }}>
      <DayHeading date={day.date} color={tone.fg} />
      <Text style={{ fontFamily: font.bold, fontSize: 20, color: tone.fg, fontVariant: ['tabular-nums'] }}>
        {percent(day.probability)}
      </Text>
      <Text style={{ fontFamily: font.semibold, fontSize: 12, color: tone.fg }}>{STATUS_SHORT[day.status]} risk</Text>
    </View>
  );
}

function DayHeading({ date, color }: { date: string; color: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
      <Text style={{ fontFamily: font.bold, fontSize: 15, color }}>{weekdayShort(date)}</Text>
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
                  backgroundColor: up ? TONE['Not recommended'].bg : TONE.Normal.bg,
                }}>
                <SymbolView
                  name={up ? 'arrow.up' : 'arrow.down'}
                  size={13}
                  weight="bold"
                  tintColor={up ? TONE['Not recommended'].fg : TONE.Normal.fg}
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
                tintColor={s.match ? '#4f8a3c' : TONE['Not recommended'].fg}
              />
              <Text style={{ fontFamily: font.body, fontSize: 10, color: colors.secondaryLabel }}>{monthDay(s.date)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}
