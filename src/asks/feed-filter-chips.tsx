import { StyleSheet, View } from 'react-native';
import { Chips } from '@/components/fields';
import { Constants } from '@/server/database.types';
import type { FeedFilters } from '@/server/operations';
import { categories } from '@/theme';

type FeedFilterChipsProps = { value: FeedFilters; onChange: (value: FeedFilters) => void };

const allCategories = 'All';
const anyTime = 'Any time';
const distances = { 'Any distance': undefined, 'Within 5 km': 5, 'Within 10 km': 10 } as const;
type Distance = keyof typeof distances;
const distanceNames = Object.keys(distances) as Distance[];

/** Narrows the Feed. There is none about the Asker, on purpose (ADR-0001). */
export function FeedFilterChips({ value, onChange }: FeedFilterChipsProps) {
  return (
    <View style={styles.filters}>
      <Chips
        single
        oneLine
        label="Category"
        options={[allCategories, ...categories]}
        chosen={[value.only_category ?? allCategories]}
        onPress={(pressed) =>
          onChange({ ...value, only_category: pressed === allCategories ? undefined : pressed })
        }
      />
      <Chips
        single
        oneLine
        label="Distance"
        options={distanceNames}
        chosen={distanceNames.filter((name) => distances[name] === value.within_km)}
        onPress={(pressed) => onChange({ ...value, within_km: distances[pressed] })}
      />
      <Chips
        single
        oneLine
        label="Date"
        options={[anyTime, ...Constants.public.Enums.feed_dates]}
        chosen={[value.dates ?? anyTime]}
        onPress={(pressed) =>
          onChange({ ...value, dates: pressed === anyTime ? undefined : pressed })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { gap: 8 },
});
