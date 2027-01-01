import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Button } from '@/components/button';
import { fieldStyles } from '@/components/fields';
import { colors } from '@/theme';

/** Where someone writes a message. */
export function MessageForm({ onSend }: { onSend: (text: string) => void }) {
  const [text, setText] = useState('');

  function send() {
    onSend(text.trim());
    setText('');
  }

  return (
    <View style={styles.form}>
      <TextInput
        aria-label="Message"
        testID="chat-message"
        placeholder="Message"
        placeholderTextColor={colors.mute}
        value={text}
        onChangeText={setText}
        maxLength={1000}
        multiline
        style={[fieldStyles.box, fieldStyles.text, styles.field]}
      />
      <Button label="Send" disabled={text.trim() === ''} onPress={send} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  field: { flex: 1, maxHeight: 130 },
});
