import { useLocalSearchParams } from 'expo-router';

import { BeachDetailScreen } from '@/screens/beach-detail';

export default function BeachRoute() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <BeachDetailScreen slug={slug} />;
}
