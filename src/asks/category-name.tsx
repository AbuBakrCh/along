import { StyleSheet, Text, View } from 'react-native';
import { Kite } from '@/components/kite';
import { colors, fonts, type Category } from '@/theme';

/** A Category's kite and name. */
export function CategoryName({ category }: { category: Category }) {
  return (
    <View style={styles.row}>
      <Kite category={category} size={22} />
      <Text style={styles.name}>{category}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  name: { fontFamily: fonts.bodySemiBold, fontSize: 14, color: colors.ink },
});
