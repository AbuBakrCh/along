import { useState, type ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WithBlueCheck } from '@/components/blue-check';
import { Heading } from '@/components/text';
import { colors } from '@/theme';

type TabScreenProps = {
  title: string;
  /** Whether the title is the name of someone with the blue check. */
  isVerified?: boolean;
  children: ReactNode;
  /** Runs when the person pulls the screen down. */
  onRefresh?: () => Promise<void>;
  /** A button that stays above the content, in the bottom corner. */
  floating?: ReactNode;
};

/** The frame shared by all four tabs: a title, then whatever the tab shows. */
export function TabScreen({
  title,
  isVerified = false,
  children,
  onRefresh,
  floating,
}: TabScreenProps) {
  const [refreshing, setRefreshing] = useState(false);

  async function refresh() {
    setRefreshing(true);
    await onRefresh?.();
    setRefreshing(false);
  }

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, floating !== undefined && styles.aboveFloating]}
        refreshControl={
          onRefresh && <RefreshControl refreshing={refreshing} onRefresh={refresh} />
        }>
        <WithBlueCheck isVerified={isVerified} size={24}>
          <Heading>{title}</Heading>
        </WithBlueCheck>
        {children}
      </ScrollView>
      {floating && <View style={styles.floating}>{floating}</View>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 14 },
  aboveFloating: { paddingBottom: 90 },
  floating: { position: 'absolute', right: 16, bottom: 16 },
});
