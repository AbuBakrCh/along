import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { FlatList, KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlockedBuddyWarning } from '@/asks/blocked-buddy-warning';
import { usePersonId } from '@/auth/session';
import { hasEnded } from '@/asks/describe-ask';
import { ChatPeople } from '@/chats/chat-people';
import { describeReadOnly } from '@/chats/describe-chat';
import { MessageBubble, OutgoingBubble } from '@/chats/message-bubble';
import { MessageForm } from '@/chats/message-form';
import { SafetyTips } from '@/chats/safety-tips';
import { useChat } from '@/chats/use-chat';
import { Button } from '@/components/button';
import { LoadStatus } from '@/components/load-status';
import { Body, ErrorText, Heading, Note } from '@/components/text';
import { keepQuietAbout } from '@/notifications/phone';
import { useMyProfile } from '@/profile/my-profile';
import { ReportButton } from '@/reports/report-button';
import { colors, fonts } from '@/theme';

/** The chat of the Ask given by its id. */
export default function ChatPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const personId = usePersonId();
  const { profile } = useMyProfile();
  const loaded = useChat(id);
  const { value, outgoing, earlier } = loaded;
  const chat = value?.chat;
  const focused = useIsFocused();

  useEffect(() => {
    if (focused) return keepQuietAbout(id);
  }, [focused, id]);

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView behavior="padding" style={styles.content}>
        <View style={styles.top}>
          <Heading style={styles.title} numberOfLines={2}>
            {chat?.title ?? 'Chat'}
          </Heading>
          <Button label="Back" kind="outline" onPress={() => router.back()} />
        </View>
        <LoadStatus loaded={loaded} />
        {value && !chat && (
          <>
            <Note>
              This chat isn’t available. If something in it was wrong, report the Ask and tell us what
              was said.
            </Note>
            {/* They may have been in it. It's here whatever the reason, so it gives nothing away. */}
            <ReportButton what="ask" id={id} />
          </>
        )}
        {chat && (
          <>
            {/* Gives way while the keyboard is open, so that what they're writing stays in view. */}
            <ScrollView
              keyboardShouldPersistTaps="handled"
              style={styles.about}
              contentContainerStyle={styles.aboutContent}>
              {chat.has_blocked_buddy && <BlockedBuddyWarning />}
              {/* Its Asker could still look it up, but nobody is meeting there now. */}
              {!hasEnded(chat.status) && (
                <Body style={styles.meetingPoint}>
                  {chat.online
                    ? 'This one’s online. Agree the details here.'
                    : `Meet at: ${value.meetingPoint ?? 'Not set yet'}`}
                </Body>
              )}
              <ChatPeople people={value.people.filter((person) => person.person_id !== personId)} />
              {chat.show_safety_tips && <SafetyTips onDismissed={loaded.reload} />}
            </ScrollView>
            {/* Upside down, so that it starts at the newest message and stays there. */}
            <FlatList
              inverted
              data={[...outgoing, ...value.messages]}
              keyExtractor={(message) => ('id' in message ? message.id : message.message_id)}
              renderItem={({ item }) =>
                'id' in item ? (
                  <OutgoingBubble
                    message={item}
                    onRetry={() => loaded.retry(item)}
                    onDiscard={() => loaded.discard(item)}
                  />
                ) : (
                  <MessageBubble message={item} isMine={item.sender_id === personId} />
                )
              }
              ListFooterComponent={
                value.hasMore ? (
                  <>
                    {earlier.error && <ErrorText>{earlier.error}</ErrorText>}
                    <Button
                      label="Show earlier messages"
                      kind="outline"
                      disabled={earlier.busy}
                      onPress={earlier.load}
                    />
                  </>
                ) : undefined
              }
              keyboardShouldPersistTaps="handled"
              style={styles.messages}
              contentContainerStyle={styles.messageList}
            />
            {chat.is_read_only ? (
              <Note>{describeReadOnly(chat, chat.asker_id === personId)}</Note>
            ) : profile?.picture_id ? (
              <MessageForm onSend={loaded.send} />
            ) : (
              <>
                <Body>You need a picture to send a message.</Body>
                <Button label="Add a picture" kind="sun" onPress={() => router.push('/picture')} />
              </>
            )}
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flex: 1, padding: 16, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontSize: 22, lineHeight: 27 },
  meetingPoint: { fontFamily: fonts.bodySemiBold },
  about: { flexGrow: 0 },
  aboutContent: { gap: 12 },
  messages: { flex: 1, minHeight: 80 },
  messageList: { gap: 10 },
});
