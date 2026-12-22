import { useAuth, useClerk, useUser } from '@clerk/expo';
import { Link } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { API_URL } from '@/api/client';
import type { MeResponse } from '@/api/types';
import { useApi } from '@/api/use-api';
import { colors } from '@/theme/colors';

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
  const me = useApi<MeResponse>(isSignedIn ? '/me' : null);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, gap: 24 }}>
      <Group>
        {isSignedIn ? (
          <>
            <Row label="Signed in as" value={user?.primaryEmailAddress?.emailAddress ?? '…'} />
            <Divider />
            <Row label="Plan" value={me.data ? PLAN_LABEL[me.data.plan] : me.error ? 'Unavailable' : '…'} />
            <Divider />
            <ActionRow title="Sign out" onPress={() => signOut()} />
          </>
        ) : (
          <Link href="/sign-in" asChild>
            <Pressable accessibilityRole="button" style={{ padding: 16 }}>
              <Text style={{ color: colors.tint, fontSize: 17 }}>Sign in or create an account</Text>
            </Pressable>
          </Link>
        )}
      </Group>

      <Group>
        <ActionRow title="How it works" onPress={() => openBrowserAsync(`${API_URL}/california/how-it-works`)} />
        <Divider />
        <ActionRow title="FAQ" onPress={() => openBrowserAsync(`${API_URL}/faq`)} />
        <Divider />
        <ActionRow title="Privacy policy" onPress={() => openBrowserAsync(`${API_URL}/california/privacy`)} />
        <Divider />
        <ActionRow title="Terms of use" onPress={() => openBrowserAsync(`${API_URL}/california/terms`)} />
      </Group>
    </ScrollView>
  );
}

function Group({ children }: { children: ReactNode }) {
  return (
    <View style={{ backgroundColor: colors.card, borderRadius: 12, borderCurve: 'continuous', overflow: 'hidden' }}>
      {children}
    </View>
  );
}

function Divider() {
  return <View style={{ height: 1, marginLeft: 16, backgroundColor: colors.separator }} />;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, padding: 16 }}>
      <Text style={{ color: colors.label, fontSize: 17 }}>{label}</Text>
      <Text selectable style={{ color: colors.secondaryLabel, fontSize: 17, flexShrink: 1 }} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function ActionRow({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({ padding: 16, backgroundColor: pressed ? colors.fill : 'transparent' })}>
      <Text style={{ color: colors.tint, fontSize: 17 }}>{title}</Text>
    </Pressable>
  );
}
