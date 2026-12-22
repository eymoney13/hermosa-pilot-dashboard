import { useAuth, useClerk, useUser } from '@clerk/expo';
import { useRouter } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { openBrowserAsync } from 'expo-web-browser';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { API_URL } from '@/api/client';
import type { MeResponse } from '@/api/types';
import { useApi } from '@/api/use-api';
import { Card } from '@/components/card';
import { colors } from '@/theme/colors';
import { font } from '@/theme/fonts';

const PLAN_LABEL: Record<MeResponse['plan'], string> = {
  free: 'Free',
  pro: 'Pro',
  promo: 'Pro (promotional access)',
  lapsed: 'Pro has ended',
};

/** Who is signed in, their plan, and the site's help and legal pages. */
export function AccountScreen() {
  const { isSignedIn } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const router = useRouter();
  const me = useApi<MeResponse>(isSignedIn ? '/me' : null);
  const page = (path: string) => () => openBrowserAsync(`${API_URL}${path}`);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: 40 }}>
      {isSignedIn ? (
        <Card padded={false}>
          <InfoRow label="Signed in as" value={user?.primaryEmailAddress?.emailAddress ?? '…'} />
          <Divider />
          <InfoRow label="Plan" value={me.data ? PLAN_LABEL[me.data.plan] : me.error ? 'Unavailable' : '…'} />
          <Divider />
          <LinkRow icon="rectangle.portrait.and.arrow.right" title="Sign out" onPress={() => signOut()} />
        </Card>
      ) : (
        <Card>
          <Text style={{ fontFamily: font.headingHeavy, fontSize: 20, color: colors.ink }}>Save your beaches</Text>
          <Text style={{ fontFamily: font.body, fontSize: 15, lineHeight: 22, color: colors.secondaryLabel, marginTop: 6 }}>
            Sign in to use your Neptune account on this phone. Pro on your account unlocks here too.
          </Text>
          <Pressable
            onPress={() => router.push('/sign-in')}
            accessibilityRole="button"
            style={({ pressed }) => ({
              marginTop: 16,
              alignItems: 'center',
              paddingVertical: 14,
              borderRadius: 14,
              borderCurve: 'continuous',
              backgroundColor: pressed ? colors.tintDeep : colors.tint,
            })}>
            <Text style={{ fontFamily: font.bold, fontSize: 16, color: '#ffffff' }}>Sign in or create an account</Text>
          </Pressable>
        </Card>
      )}

      <Section title="About">
        <Card padded={false}>
          <LinkRow icon="questionmark.circle" title="How it works" onPress={page('/california/how-it-works')} external />
          <Divider />
          <LinkRow icon="text.bubble" title="FAQ" onPress={page('/faq')} external />
        </Card>
      </Section>

      <Section title="Legal">
        <Card padded={false}>
          <LinkRow icon="hand.raised" title="Privacy policy" onPress={page('/california/privacy')} external />
          <Divider />
          <LinkRow icon="doc.text" title="Terms of use" onPress={page('/california/terms')} external />
        </Card>
      </Section>
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontFamily: font.heading, fontSize: 12, letterSpacing: 1.2, color: colors.tint, paddingHorizontal: 4 }}>
        {title.toUpperCase()}
      </Text>
      {children}
    </View>
  );
}

function Divider() {
  return <View style={{ height: 1, marginLeft: 52, backgroundColor: colors.separator }} />;
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ paddingHorizontal: 18, paddingVertical: 14, gap: 2 }}>
      <Text style={{ fontFamily: font.medium, fontSize: 12, color: colors.secondaryLabel }}>{label}</Text>
      <Text selectable style={{ fontFamily: font.semibold, fontSize: 16, color: colors.ink }} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function LinkRow({
  icon,
  title,
  onPress,
  external,
}: {
  icon: SFSymbol;
  title: string;
  onPress: () => void;
  external?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={external ? 'link' : 'button'}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        paddingHorizontal: 18,
        paddingVertical: 15,
        backgroundColor: pressed ? colors.fill : 'transparent',
      })}>
      <SymbolView name={icon} size={20} tintColor={colors.tint} />
      <Text style={{ flex: 1, fontFamily: font.medium, fontSize: 16, color: colors.ink }}>{title}</Text>
      <SymbolView name={external ? 'arrow.up.right' : 'chevron.right'} size={12} weight="semibold" tintColor={colors.tertiaryLabel} />
    </Pressable>
  );
}
