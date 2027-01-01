import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { OpensProfile } from '@/components/opens-profile';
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
    <OpensProfile personId={personId} style={styles.row}>
      <PersonPicture firstName={firstName} pictureId={pictureId} size={46} />
      <View style={styles.words}>
        <Text style={styles.name}>
          {firstName}, {age}
        </Text>
        {children}
      </View>
    </OpensProfile>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  words: { flex: 1 },
  name: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.ink },
});
