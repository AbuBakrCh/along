import { Alert } from 'react-native';

type Confirmation = {
  title: string;
  /** What goes with it. */
  message: string;
  /** The button that changes nothing. */
  keepLabel: string;
  /** The button that goes ahead. */
  label: string;
};

/** Asks someone to confirm something that can't be undone before doing it. */
export function confirm({ title, message, keepLabel, label }: Confirmation, goAhead: () => void) {
  Alert.alert(title, message, [
    { text: keepLabel, style: 'cancel' },
    { text: label, style: 'destructive', onPress: goAhead },
  ]);
}
