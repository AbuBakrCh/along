import { expect, test, vi } from 'vitest';
import { cancelAsk, editAsk, postAsk, underMyAsks } from './support/asks';
import {
  accept,
  askToJoin,
  becomeBuddy,
  decline,
  leave,
  remove,
  sentBy,
  withdraw,
} from './support/join-requests';
import { personWithProfile, signedOutPerson, type Person } from './support/people';
import { personWithPicture } from './support/pictures';
import {
  askToJoinSharingLinks,
  bothLinks,
  linksOf,
  myLinks,
  noLinks,
  personWithLinks,
  saveLinks,
  stopSharingWithAsker,
  stopSharingWithBuddies,
} from './support/social-links';
import { setClock } from './support/stand-ins';

// Anyone who posts or joins an Ask needs a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

test('someone can add, change and remove Social Links, and needs none', async () => {
  const ayesha = await personWithProfile();
  expect(await myLinks(ayesha)).toEqual(noLinks);

  await saveLinks(ayesha, {
    facebook_link: 'https://www.facebook.com/ayesha.k',
    instagram_link: 'https://www.instagram.com/ayesha_k',
  });
  expect(await myLinks(ayesha)).toEqual({
    facebook: 'https://www.facebook.com/ayesha.k',
    instagram: 'https://www.instagram.com/ayesha_k',
  });

  await saveLinks(ayesha, { facebook_link: ' ', instagram_link: 'instagram.com/ayesha.new' });
  expect(await myLinks(ayesha)).toEqual({
    facebook: null,
    instagram: 'https://www.instagram.com/ayesha.new',
  });
});

test.for([
  ['facebook.com/ayesha.k', 'https://www.facebook.com/ayesha.k'],
  [' HTTP://M.Facebook.com/Ayesha.K/?mibextid=abc ', 'https://www.facebook.com/Ayesha.K'],
  ['fb.com/ayesha.k', 'https://www.facebook.com/ayesha.k'],
  [
    'https://www.facebook.com/profile.php?mibextid=abc&id=100012345',
    'https://www.facebook.com/profile.php?id=100012345',
  ],
  [
    'https://www.facebook.com/people/Ayesha-Khan/100012345/',
    'https://www.facebook.com/people/Ayesha-Khan/100012345',
  ],
  // What the Facebook app copies.
  ['https://www.facebook.com/share/1AbCdEf/?mibextid=x', 'https://www.facebook.com/share/1AbCdEf'],
])('a Facebook profile can be given as %s', async ([typed, saved]) => {
  const ayesha = await personWithProfile();

  expect(await saveLinks(ayesha, { facebook_link: typed })).toBeNull();

  expect((await myLinks(ayesha)).facebook).toBe(saved);
});

test('an Instagram link is kept without what says who shared it', async () => {
  const ayesha = await personWithProfile();

  await saveLinks(ayesha, { instagram_link: 'https://instagram.com/Ayesha_K/?igsh=abc&utm_source=qr' });

  expect((await myLinks(ayesha)).instagram).toBe('https://www.instagram.com/Ayesha_K');
});

test.for([
  'https://www.instagram.com/ayesha',
  'https://facebook.com.example.com/ayesha',
  'https://facebook.com@example.com/ayesha',
  'https://example.com/facebook.com/ayesha',
  'https://notfacebook.com/ayesha',
  'https://www.facebook.com',
  'https://www.facebook.com/profile.php',
  // Facebook sends these on to somewhere else.
  'https://l.facebook.com/l.php?u=https://example.com',
  'https://www.facebook.com/groups/12345',
  'https://www.facebook.com/people/../groups',
  'https://www.facebook.com/..',
  'javascript:alert(1)//facebook.com/ayesha',
  'ayesha',
])('%s is refused as a Facebook link', async (typed) => {
  const ayesha = await personWithProfile();

  expect(await saveLinks(ayesha, { facebook_link: typed })).toBe(
    'Enter a link to your Facebook profile, such as facebook.com/yourname.',
  );

  expect(await myLinks(ayesha)).toEqual(noLinks);
});

test.for([
  'https://www.facebook.com/ayesha',
  'https://instagram.com.example.com/ayesha',
  'https://instagram.com@example.com/ayesha',
  'https://example.com/instagram.com/ayesha',
  'https://www.instagram.com/',
  'https://www.instagram.com/p/abc123',
  'https://www.instagram.com/..',
  '@ayesha',
])('%s is refused as an Instagram link', async (typed) => {
  const ayesha = await personWithProfile();

  expect(await saveLinks(ayesha, { instagram_link: typed })).toBe(
    'Enter a link to your Instagram profile, such as instagram.com/yourname.',
  );

  expect(await myLinks(ayesha)).toEqual(noLinks);
});

test('only someone themselves and the Asker they chose to share their Social Links with get them', async () => {
  const bilal = await personWithLinks();
  const ayesha = await personWithPicture();
  const hina = await personWithPicture();
  const stranger = await personWithProfile();

  await askToJoinSharingLinks(bilal, await postAsk(ayesha));
  await askToJoin(bilal, await postAsk(hina));

  expect(await linksOf(bilal, bilal)).toEqual(bothLinks);
  expect(await linksOf(bilal, ayesha)).toEqual(bothLinks);
  expect(await linksOf(bilal, hina)).toEqual(noLinks);
  expect(await linksOf(bilal, stranger)).toEqual(noLinks);
});

test('a Buddy’s Social Links stay with the Asker they shared them with, not the other Buddies', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithLinks();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  await accept(ayesha, await askToJoinSharingLinks(bilal, askId)).throwOnError();
  await accept(ayesha, await askToJoin(hina, askId)).throwOnError();

  expect(await linksOf(bilal, ayesha)).toEqual(bothLinks);
  expect(await linksOf(bilal, hina)).toEqual(noLinks);
});

test('someone’s Social Links show as they are now, wherever they shared them', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithLinks();
  await askToJoinSharingLinks(bilal, await postAsk(ayesha));

  await saveLinks(bilal, { instagram_link: 'instagram.com/bilal' });

  expect(await linksOf(bilal, ayesha)).toEqual({
    facebook: null,
    instagram: 'https://www.instagram.com/bilal',
  });
});

test.for(['withdraws', 'is declined', 'leaves', 'is removed'] as const)(
  'an Asker loses the Social Links of someone who %s',
  async (ending) => {
    const ayesha = await personWithPicture();
    const bilal = await personWithLinks();
    const askId = await postAsk(ayesha);
    const joinRequestId = await askToJoinSharingLinks(bilal, askId);
    if (ending === 'leaves' || ending === 'is removed') {
      await accept(ayesha, joinRequestId).throwOnError();
    }
    expect(await linksOf(bilal, ayesha)).toEqual(bothLinks);

    await {
      withdraws: () => withdraw(bilal, joinRequestId),
      'is declined': () => decline(ayesha, joinRequestId),
      leaves: () => leave(bilal, askId),
      'is removed': () => remove(ayesha, joinRequestId),
    }
      [ending]()
      .throwOnError();

    expect(await linksOf(bilal, ayesha)).toEqual(noLinks);
  },
);

test('someone who left and asks again has to choose to share their Social Links again', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithLinks();
  const askId = await postAsk(ayesha);
  await accept(ayesha, await askToJoinSharingLinks(bilal, askId)).throwOnError();
  await leave(bilal, askId).throwOnError();

  await accept(ayesha, await askToJoin(bilal, askId)).throwOnError();

  expect(await linksOf(bilal, ayesha)).toEqual(noLinks);
});

test('an Asker who cancels an Ask loses the Social Links shared with them in it', async () => {
  const ayesha = await personWithPicture();
  const bilal = await personWithLinks();
  const hina = await personWithLinks();
  const askId = await postAsk(ayesha, { buddies_needed: 2 });
  await accept(ayesha, await askToJoinSharingLinks(bilal, askId)).throwOnError();
  await askToJoinSharingLinks(hina, askId);

  await cancelAsk(ayesha, askId).throwOnError();

  expect(await linksOf(bilal, ayesha)).toEqual(noLinks);
  expect(await linksOf(hina, ayesha)).toEqual(noLinks);
});

test('an Asker who chooses to share their Social Links shares them with Buddies, and nobody else', async () => {
  const ayesha = await personWithLinks();
  const bilal = await personWithPicture();
  const hina = await personWithPicture();
  const askId = await postAsk(ayesha, { buddies_needed: 2, shares_links: true });
  await askToJoin(hina, askId);
  const joinRequestId = await askToJoin(bilal, askId);
  expect(await linksOf(ayesha, bilal)).toEqual(noLinks);

  await accept(ayesha, joinRequestId).throwOnError();

  expect(await linksOf(ayesha, bilal)).toEqual(bothLinks);
  expect(await linksOf(ayesha, hina)).toEqual(noLinks);
});

test('an Asker who doesn’t choose keeps their Social Links from Buddies, and can change that', async () => {
  const ayesha = await personWithLinks();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha);
  await becomeBuddy(bilal, askId, ayesha);
  expect(await linksOf(ayesha, bilal)).toEqual(noLinks);

  await editAsk(ayesha, askId, { shares_links: true });
  expect(await linksOf(ayesha, bilal)).toEqual(bothLinks);

  await editAsk(ayesha, askId, { shares_links: false });
  expect(await linksOf(ayesha, bilal)).toEqual(noLinks);
});

test.for(['leaves', 'is removed', 'is in an Ask that is cancelled'] as const)(
  'a Buddy who %s loses the Asker’s Social Links',
  async (ending) => {
    const ayesha = await personWithLinks();
    const bilal = await personWithPicture();
    const askId = await postAsk(ayesha, { shares_links: true });
    const joinRequestId = await becomeBuddy(bilal, askId, ayesha);
    expect(await linksOf(ayesha, bilal)).toEqual(bothLinks);

    await {
      leaves: () => leave(bilal, askId),
      'is removed': () => remove(ayesha, joinRequestId),
      'is in an Ask that is cancelled': () => cancelAsk(ayesha, askId),
    }
      [ending]()
      .throwOnError();

    expect(await linksOf(ayesha, bilal)).toEqual(noLinks);
  },
);

test('only its Asker is told whether an Ask shares their Social Links', async () => {
  const ayesha = await personWithLinks();
  const bilal = await personWithProfile();
  const askId = await postAsk(ayesha, { shares_links: true });
  const told = async (person: Person) =>
    (await person.rpc('get_ask', { ask_id: askId }).single().throwOnError()).data.shares_links;

  expect(await told(ayesha)).toBe(true);
  expect(await told(bilal)).toBeNull();
});

test('an Asker can stop sharing their Social Links with an Ask’s Buddies, who keep their places', async () => {
  const ayesha = await personWithLinks();
  const bilal = await personWithPicture();
  const askId = await postAsk(ayesha, { shares_links: true });
  await becomeBuddy(bilal, askId, ayesha);
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ is_sharing_links: true });

  await stopSharingWithBuddies(ayesha, askId).throwOnError();

  expect(await linksOf(ayesha, bilal)).toEqual(noLinks);
  expect(await underMyAsks(ayesha, askId)).toMatchObject({ is_sharing_links: false });
  expect(await sentBy(bilal)).toMatchObject([{ status: 'Accepted' }]);
  expect(await myLinks(ayesha)).toEqual(bothLinks);
});

test.for(['Waiting', 'Accepted'] as const)(
  'someone whose Join Request is %s can stop sharing their Social Links with its Asker',
  async (status) => {
    const ayesha = await personWithPicture();
    const bilal = await personWithLinks();
    const joinRequestId = await askToJoinSharingLinks(bilal, await postAsk(ayesha));
    if (status === 'Accepted') await accept(ayesha, joinRequestId).throwOnError();
    expect(await sentBy(bilal)).toMatchObject([{ is_sharing_links: true }]);

    await stopSharingWithAsker(bilal, joinRequestId).throwOnError();

    expect(await linksOf(bilal, ayesha)).toEqual(noLinks);
    expect(await sentBy(bilal)).toMatchObject([{ status, is_sharing_links: false }]);
    expect(await myLinks(bilal)).toEqual(bothLinks);
  },
);

test.for(['closed', 'started', 'expired'] as const)(
  'both sides can stop sharing their Social Links after an Ask has %s',
  async (ending) => {
    await setClock('2027-03-01T12:00:00Z');
    const ayesha = await personWithLinks();
    const bilal = await personWithLinks();
    const hina = await personWithLinks();
    const askId = await postAsk(ayesha, {
      shares_links: true,
      buddies_needed: 2,
      ...(ending === 'started' && { kind: 'One-off', starts_at: '2027-03-02T12:00:00Z' }),
    });
    const bilals = await askToJoinSharingLinks(bilal, askId);
    await accept(ayesha, bilals).throwOnError();
    const hinas = await askToJoinSharingLinks(hina, askId);
    if (ending === 'closed') await ayesha.rpc('close_ask', { ask_id: askId }).throwOnError();
    else await setClock('2027-03-20T12:00:00Z');
    expect(await linksOf(ayesha, bilal)).toEqual(bothLinks);
    expect(await linksOf(bilal, ayesha)).toEqual(bothLinks);
    expect(await linksOf(hina, ayesha)).toEqual(bothLinks);
    expect(await underMyAsks(ayesha, askId)).toMatchObject({ is_sharing_links: true });
    for (const person of [bilal, hina]) {
      expect(await sentBy(person)).toMatchObject([{ is_sharing_links: true }]);
    }

    await stopSharingWithBuddies(ayesha, askId).throwOnError();
    await stopSharingWithAsker(bilal, bilals).throwOnError();
    await stopSharingWithAsker(hina, hinas).throwOnError();

    expect(await linksOf(ayesha, bilal)).toEqual(noLinks);
    expect(await linksOf(bilal, ayesha)).toEqual(noLinks);
    expect(await linksOf(hina, ayesha)).toEqual(noLinks);
  },
);

test('only the person sharing their Social Links can stop it', async () => {
  const ayesha = await personWithLinks();
  const bilal = await personWithLinks();
  const askId = await postAsk(ayesha, { shares_links: true });
  const joinRequestId = await askToJoinSharingLinks(bilal, askId);
  await accept(ayesha, joinRequestId).throwOnError();

  for (const [other, id] of [[bilal, askId], [ayesha, crypto.randomUUID()]] as const) {
    const refused = await stopSharingWithBuddies(other, id);
    expect(refused.error?.message).toBe('This Ask isn’t available.');
  }
  for (const [other, id] of [[ayesha, joinRequestId], [bilal, crypto.randomUUID()]] as const) {
    const refused = await stopSharingWithAsker(other, id);
    expect(refused.error?.message).toBe('This Join Request isn’t available.');
  }
  for (const signedOut of [
    await stopSharingWithBuddies(signedOutPerson(), askId),
    await stopSharingWithAsker(signedOutPerson(), joinRequestId),
  ]) {
    expect(signedOut.error?.message).toMatch(/permission denied/);
  }
  expect(await linksOf(ayesha, bilal)).toEqual(bothLinks);
  expect(await linksOf(bilal, ayesha)).toEqual(bothLinks);
});

test('stopping sharing Social Links again changes nothing', async () => {
  const ayesha = await personWithLinks();
  const bilal = await personWithLinks();
  const askId = await postAsk(ayesha, { shares_links: true });
  const joinRequestId = await askToJoinSharingLinks(bilal, askId);
  await accept(ayesha, joinRequestId).throwOnError();

  for (let times = 0; times < 2; times++) {
    await stopSharingWithBuddies(ayesha, askId).throwOnError();
    await stopSharingWithAsker(bilal, joinRequestId).throwOnError();
    expect(await linksOf(ayesha, bilal)).toEqual(noLinks);
    expect(await linksOf(bilal, ayesha)).toEqual(noLinks);
  }
});

test('stopping in one Ask leaves Social Links shared in another', async () => {
  const ayesha = await personWithLinks();
  const bilal = await personWithLinks();
  const [one, other] = [
    await postAsk(ayesha, { shares_links: true }),
    await postAsk(ayesha, { shares_links: true }),
  ];
  const inOne = await askToJoinSharingLinks(bilal, one);
  const inOther = await askToJoinSharingLinks(bilal, other);
  await accept(ayesha, inOne).throwOnError();
  await accept(ayesha, inOther).throwOnError();

  await stopSharingWithBuddies(ayesha, one).throwOnError();
  await stopSharingWithAsker(bilal, inOne).throwOnError();

  expect(await linksOf(ayesha, bilal)).toEqual(bothLinks);
  expect(await linksOf(bilal, ayesha)).toEqual(bothLinks);
  await stopSharingWithBuddies(ayesha, other).throwOnError();
  await stopSharingWithAsker(bilal, inOther).throwOnError();
  expect(await linksOf(ayesha, bilal)).toEqual(noLinks);
  expect(await linksOf(bilal, ayesha)).toEqual(noLinks);
});

test('someone an Ask’s new limits leave out can still stop sharing their Social Links with its Asker', async () => {
  const ayesha = await personWithPicture({ gender: 'Woman' });
  const bilal = await personWithLinks({ gender: 'Man' });
  const askId = await postAsk(ayesha);
  const joinRequestId = await askToJoinSharingLinks(bilal, askId);
  await editAsk(ayesha, askId, { same_gender: true });
  expect(await sentBy(bilal)).toMatchObject([{ ask_id: null, is_sharing_links: true }]);
  expect(await linksOf(bilal, ayesha)).toEqual(bothLinks);

  await stopSharingWithAsker(bilal, joinRequestId).throwOnError();

  expect(await linksOf(bilal, ayesha)).toEqual(noLinks);
});

test('nobody is told they’re sharing Social Links when no one gets them', async () => {
  const ayesha = await personWithLinks();
  const bilal = await personWithLinks();
  // Nobody has joined this one.
  const withoutBuddies = await postAsk(ayesha, { shares_links: true });
  const cancelled = await postAsk(ayesha, { shares_links: true });
  await accept(ayesha, await askToJoinSharingLinks(bilal, cancelled)).throwOnError();
  await cancelAsk(ayesha, cancelled).throwOnError();
  // Neither has a link any more.
  const kept = await postAsk(ayesha, { shares_links: true });
  await accept(ayesha, await askToJoinSharingLinks(bilal, kept)).throwOnError();
  for (const person of [ayesha, bilal]) await saveLinks(person, {});

  for (const askId of [withoutBuddies, cancelled, kept]) {
    expect(await underMyAsks(ayesha, askId)).toMatchObject({ is_sharing_links: false });
  }
  expect((await sentBy(bilal)).map((request) => request.is_sharing_links)).toEqual([false, false]);
});
