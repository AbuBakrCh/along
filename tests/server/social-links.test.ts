import { expect, test, vi } from 'vitest';
import { cancelAsk, editAsk, postAsk } from './support/asks';
import {
  accept,
  askToJoin,
  becomeBuddy,
  decline,
  leave,
  remove,
  withdraw,
} from './support/join-requests';
import { personWithProfile, type Person } from './support/people';
import { personWithPicture } from './support/pictures';
import {
  askToJoinSharingLinks,
  bothLinks,
  linksOf,
  myLinks,
  noLinks,
  personWithLinks,
  saveLinks,
} from './support/social-links';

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
