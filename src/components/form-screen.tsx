import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WithBlueCheck } from '@/components/blue-check';
import { Heading } from '@/components/text';
import { colors } from '@/theme';

type FormScreenProps = {
  title: string;
  /** Whether the title is the name of someone with the blue check. */
  isVerified?: boolean;
  children: ReactNode;
};

/** A full-screen form that stays clear of the keyboard. */
export function FormScreen({ title, isVerified = false, children }: FormScreenProps) {
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <WithBlueCheck isVerified={isVerified} size={24}>
            <Heading>{title}</Heading>
          </WithBlueCheck>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  content: { padding: 20, gap: 16 },
});
