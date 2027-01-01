import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PersonPicture } from '@/components/person-picture';
import { colors, fonts } from '@/theme';

type PersonRowProps = {
  personId: string;
  firstName: string;
  age: number;
  pictureId: string | null;
  /** Shown under their name. */
  children?: ReactNode;
};

/** Someone's picture, first name and age. Opens their profile. */
export function PersonRow({ personId, firstName, age, pictureId, children }: PersonRowProps) {
  return (
    <Pressable
      role="button"
      accessibilityHint="Opens their profile"
      onPress={() => router.push({ pathname: '/person/[id]', params: { id: personId } })}
      style={styles.row}>
      <PersonPicture firstName={firstName} pictureId={pictureId} size={46} />
      <View style={styles.words}>
        <Text style={styles.name}>
          {firstName}, {age}
        </Text>
        {children}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  words: { flex: 1 },
  name: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
});
