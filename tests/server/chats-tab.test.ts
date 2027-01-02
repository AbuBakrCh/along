import { expect, test, vi } from 'vitest';
import { cancelAsk, postAsk, underMyAsks } from './support/asks';
import { chatFor, chatsOf, messagesFor, peopleIn, readChat, say } from './support/chats';
import { becomeBuddy, leave, tryToJoin } from './support/join-requests';
import { myPictureId, personWithPicture } from './support/pictures';
import { setClock } from './support/stand-ins';

// Everyone here needs a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

test('someone’s chats are listed with the latest message, most recently active first', async () => {
  const ayesha = await personWithPicture({ first_name: 'Ayesha' });
  const bilal = await personWithPicture({ first_name: 'Bilal' });
  await setClock('2027-03-01T12:00:00Z');
  const tennis = await postAsk(ayesha);
  const ielts = await postAsk(bilal, { title: 'IELTS practice', category: 'Study' });
  // No chat yet.
  await postAsk(ayesha);
  await tryToJoin(bilal, tennis);
  expect(await chatsOf(bilal)).toEqual([]);

  await becomeBuddy(ayesha, ielts, bilal);
  await setClock('2027-03-01T13:00:00Z');
  const another = await postAsk(ayesha, { title: 'Chess' });
  await becomeBuddy(bilal, another, ayesha);
  expect(await chatsOf(bilal)).toMatchObject([
    { ask_id: another, title: 'Chess', latest_text: null, is_unread: false },
    { ask_id: ielts, title: 'IELTS practice', category: 'Study', latest_text: null },
  ]);

  await setClock('2027-03-01T14:00:00Z');
  await say(ayesha, ielts, 'Hello');
  await say(bilal, ielts, 'Hi!');
  for (const person of [ayesha, bilal]) {
    expect(await chatsOf(person)).toMatchObject([
      { ask_id: ielts, latest_text: 'Hi!', latest_sender_id: bilal.id, latest_sender_first_name: 'Bilal' },
      { ask_id: another },
    ]);
  }

  await leave(bilal, another).throwOnError();
  expect((await chatsOf(bilal)).map((chat) => chat.ask_id)).toEqual([ielts]);
  await cancelAsk(bilal, ielts).throwOnError();
  expect((await chatsOf(ayesha)).map((chat) => chat.ask_id)).toEqual([ielts, another]);
});

test('a chat is unread while it has messages from others that someone hasn’t read', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  await becomeBuddy(bilal, askId, ayesha);
  await becomeBuddy(hina, askId, ayesha);

  await say(ayesha, askId, 'Hello');
  expect(await chatsOf(ayesha)).toMatchObject([{ is_unread: false }]);
  expect(await chatsOf(bilal)).toMatchObject([{ is_unread: true }]);

  await readChat(bilal, askId);
  expect(await chatsOf(bilal)).toMatchObject([{ is_unread: false }]);
  expect(await chatsOf(hina)).toMatchObject([{ is_unread: true }]);

  const [hello] = await messagesFor(bilal, askId);
  await say(ayesha, askId, 'Anyone?');
  expect(await chatsOf(bilal)).toMatchObject([{ is_unread: true }]);
  await readChat(bilal, askId);
  // A slower phone saying how far it had got doesn't undo that.
  await bilal.rpc('mark_chat_read', { ask_id: askId, up_to: hello.position }).throwOnError();
  expect(await chatsOf(bilal)).toMatchObject([{ is_unread: false }]);
});

test('a long chat arrives a part at a time, newest first', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(await personWithPicture(), askId, ayesha);
  for (const text of ['one', 'two', 'three']) await say(ayesha, askId, text);

  const part = async (before?: number) =>
    (await ayesha.rpc('get_chat_messages', { ask_id: askId, before, page_size: 2 }).throwOnError()).data;

  const newest = await part();
  expect(newest.map(({ text }) => text)).toEqual(['three', 'two']);
  expect((await part(newest[1].position)).map(({ text }) => text)).toEqual(['one']);
});

test('everyone in a chat can see who else is in it, and nobody else can', async () => {
  const ayesha = await personWithPicture({ first_name: 'Ayesha' });
  const bilal = await personWithPicture({ first_name: 'Bilal' });
  const hina = await personWithPicture({ first_name: 'Hina' });
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  await becomeBuddy(hina, askId, ayesha);
  await becomeBuddy(bilal, askId, ayesha);

  for (const person of [ayesha, bilal]) {
    expect(await peopleIn(person, askId)).toEqual([
      {
        person_id: ayesha.id,
        first_name: 'Ayesha',
        picture_id: await myPictureId(ayesha),
        is_verified: false,
      },
      {
        person_id: bilal.id,
        first_name: 'Bilal',
        picture_id: await myPictureId(bilal),
        is_verified: false,
      },
      {
        person_id: hina.id,
        first_name: 'Hina',
        picture_id: await myPictureId(hina),
        is_verified: false,
      },
    ]);
  }

  await leave(hina, askId).throwOnError();
  expect(await peopleIn(hina, askId)).toEqual([]);
  expect(await peopleIn(ayesha, askId)).toHaveLength(2);
});

test('safety tips are shown in every chat until someone has read them once', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const first = await postAsk(ayesha);
  const second = await postAsk(ayesha);
  const online = await postAsk(ayesha, { online: true });
  for (const askId of [first, second, online]) await becomeBuddy(bilal, askId, ayesha);

  for (const askId of [first, second]) {
    expect(await chatFor(bilal, askId)).toMatchObject({ show_safety_tips: true });
  }
  // Nobody meets in person through an Online Ask.
  expect(await chatFor(bilal, online)).toMatchObject({ show_safety_tips: false });

  await bilal.rpc('dismiss_safety_tips').throwOnError();

  for (const askId of [first, second]) {
    expect(await chatFor(bilal, askId)).toMatchObject({ show_safety_tips: false });
    expect(await chatFor(ayesha, askId)).toMatchObject({ show_safety_tips: true });
  }
});

test('an Ask’s page and My Asks say whether the person can open its chat', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  const hasChat = async (person: typeof ayesha) =>
    (await person.rpc('get_ask', { ask_id: askId }).single().throwOnError()).data.has_chat;
  expect(await hasChat(ayesha)).toBe(false);
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ has_chat: false });

  await becomeBuddy(bilal, askId, ayesha);

  expect(await hasChat(ayesha)).toBe(true);
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ has_chat: true });
  expect(await hasChat(bilal)).toBe(true);
  expect(await hasChat(await personWithPicture())).toBe(false);
});
