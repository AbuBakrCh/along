import { expect, test, vi } from 'vitest';
import { postAsk } from './support/asks';
import { block } from './support/blocks';
import { readChat, say } from './support/chats';
import { becomeBuddy, leave } from './support/join-requests';
import { phoneOf, saidOn, toldOn } from './support/notifications';
import { personWithPicture } from './support/pictures';
import { setClock } from './support/stand-ins';

vi.setConfig({ testTimeout: 60_000 });

/** An Ask of Ayesha's with Bilal and Sara as Buddies. Ayesha's phone has had nothing yet. */
async function busyChat() {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithPicture();
  const bilal = await personWithPicture({ first_name: 'Bilal' });
  const sara = await personWithPicture({ first_name: 'Sara' });
  const ask = await postAsk(ayesha, { buddies_needed: 3 });
  await becomeBuddy(bilal, ask, ayesha);
  await becomeBuddy(sara, ask, ayesha);
  for (const person of [ayesha, bilal, sara]) await saidOn('', person);
  return { ayesha, bilal, sara, ask, phone: await phoneOf(ayesha) };
}

test('everyone else in a chat is told who wrote, but not what', async () => {
  const { ayesha, bilal, sara, ask, phone } = await busyChat();
  const [bilals, saras] = [await phoneOf(bilal), await phoneOf(sara)];
  await say(bilal, ask, 'Meet at Gate 2');

  const toldTo = (person: { id: string }) => [
    {
      title: 'Beginner tennis',
      body: 'Bilal wrote in the chat.',
      data: { person_id: person.id, kind: 'Message', ask_id: ask },
    },
  ];
  expect(await toldOn(phone, ayesha)).toEqual(toldTo(ayesha));
  expect(await toldOn(saras, sara)).toEqual(toldTo(sara));
  expect(await toldOn(bilals, bilal)).toEqual([]);
});

test('messages sent at the same moment are told of once, with everyone who wrote', async () => {
  const { ayesha, bilal, sara, ask, phone } = await busyChat();
  await Promise.all([say(bilal, ask), say(sara, ask), say(bilal, ask)]);

  expect(await saidOn(phone, ayesha)).toEqual([
    expect.stringMatching(/^(Bilal and Sara|Sara and Bilal) wrote in the chat\.$/),
  ]);
});

test('messages sent while others are being told of add no second notification', async () => {
  const { ayesha, bilal, sara, ask, phone } = await busyChat();
  await Promise.all([say(bilal, ask), saidOn(phone, ayesha), say(sara, ask), saidOn(phone, ayesha)]);

  expect(await saidOn(phone, ayesha)).toHaveLength(1);
});

test('someone hears of a chat again only once they’ve opened it, or an hour has passed', async () => {
  const { ayesha, bilal, sara, ask, phone } = await busyChat();
  await say(bilal, ask);
  await saidOn(phone, ayesha);
  await say(sara, ask);
  expect(await saidOn(phone, ayesha)).toEqual(['Bilal wrote in the chat.']);

  await readChat(ayesha, ask);
  await say(sara, ask);
  expect(await saidOn(phone, ayesha)).toEqual(['Bilal wrote in the chat.', 'Sara wrote in the chat.']);

  await setClock('2027-03-01T13:00:00Z');
  await say(bilal, ask);
  expect(await saidOn(phone, ayesha)).toHaveLength(3);
});

test('someone with the chat open, or who has left, isn’t told', async () => {
  const { ayesha, bilal, sara, ask, phone } = await busyChat();
  const saras = await phoneOf(sara);
  await say(bilal, ask);
  await readChat(ayesha, ask);
  await leave(sara, ask).throwOnError();

  expect(await saidOn(phone, ayesha)).toEqual([]);
  expect(await saidOn(saras, sara)).toEqual([]);
});

test('neither of two Buddies who are blocked is told of the other’s messages', async () => {
  const { ayesha, bilal, sara, ask, phone } = await busyChat();
  const [bilals, saras] = [await phoneOf(bilal), await phoneOf(sara)];
  await say(bilal, ask);
  await block(bilal, sara).throwOnError();
  await say(sara, ask);
  await say(bilal, ask);

  expect(await saidOn(bilals, bilal)).toEqual([]);
  expect(await saidOn(saras, sara)).toEqual([]);
  expect(await saidOn(phone, ayesha)).toEqual(['Bilal and Sara wrote in the chat.']);
});

test('opening a chat counts even if someone they can’t see wrote last', async () => {
  const { ayesha, bilal, sara, ask } = await busyChat();
  const bilals = await phoneOf(bilal);
  await block(bilal, sara).throwOnError();
  await say(ayesha, ask);
  await say(sara, ask);
  await saidOn(bilals, bilal);
  await readChat(bilal, ask);
  await say(ayesha, ask);

  expect(await saidOn(bilals, bilal)).toHaveLength(2);
});
