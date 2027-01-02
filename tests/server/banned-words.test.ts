import { expect, test, vi } from 'vitest';
import { askDetails, editAsk, meetingPointFor, postAsk } from './support/asks';
import type { Person } from './support/people';
import { personWithPicture } from './support/pictures';
import { banWord, madeUpWord } from './support/stand-ins';

// Askers need a picture, and the first one the server makes is slow.
vi.setConfig({ testTimeout: 60_000 });

const fields = [
  ['title', 'what you want company for'],
  ['details', 'the details'],
  ['meeting_point', 'the meeting point'],
] as const;

/** What someone is told when they save an Ask with these details, or undefined if it's saved. */
async function refusal(asker: Person, askId: string, details: Parameters<typeof askDetails>[0]) {
  const edited = await asker.rpc('edit_ask', { ask_id: askId, ...askDetails(details) });
  return edited.error?.message;
}

test('an Ask with a banned word is refused when posted or edited, saying which and where', async () => {
  const word = await banWord();
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha, { meeting_point: 'Outside gate 4' });
  const before = (await ayesha.rpc('get_my_asks')).data;

  for (const [field, name] of fields) {
    const broken = askDetails({ [field]: `Tennis, ${word} and tea` });
    const message = `Asks can’t include “${word}”. Please change ${name}.`;
    expect((await ayesha.rpc('post_ask', broken)).error?.message).toBe(message);
    expect(await refusal(ayesha, askId, broken)).toBe(message);
  }

  expect((await ayesha.rpc('get_my_asks')).data).toEqual(before);
  expect(await meetingPointFor(ayesha, askId)).toBe('Outside gate 4');
});

test('a word banned later doesn’t stop an Ask that has it being renewed, edited elsewhere or closed', async () => {
  const ayesha = await personWithPicture();
  const word = madeUpWord();
  const texts = { title: `${word} club`, details: `About ${word}`, meeting_point: `${word} cafe` };
  const askId = await postAsk(ayesha, texts);
  const toCancel = await postAsk(ayesha, texts);
  await banWord(word);

  await ayesha.rpc('renew_ask', { ask_id: askId }).throwOnError();
  await editAsk(ayesha, askId, { ...texts, buddies_needed: 3, same_gender: true });
  await editAsk(ayesha, askId, { ...texts, title: ` ${word} club `, meeting_point: ` ${word} cafe ` });
  expect(await meetingPointFor(ayesha, askId)).toBe(texts.meeting_point);
  for (const [field, name] of fields) {
    const changed = { ...texts, [field]: `${texts[field]} 2` };
    expect(await refusal(ayesha, askId, changed)).toBe(
      `Asks can’t include “${word}”. Please change ${name}.`,
    );
  }

  await ayesha.rpc('close_ask', { ask_id: askId }).throwOnError();
  await ayesha.rpc('cancel_ask', { ask_id: toCancel }).throwOnError();
});

test('an edit can take out the meeting point, and one left on an Online Ask isn’t checked', async () => {
  const word = await banWord();
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha, { meeting_point: 'Outside gate 4' });

  await editAsk(ayesha, askId, { meeting_point: ' ' });
  expect(await meetingPointFor(ayesha, askId)).toBeNull();

  await editAsk(ayesha, askId, { meeting_point: 'Outside gate 4' });
  await editAsk(ayesha, askId, { online: true, neighbourhood: undefined, meeting_point: word });
  expect(await meetingPointFor(ayesha, askId)).toBeNull();
});

test('simple disguises of a banned word are caught', async () => {
  const word = await banWord();
  const ending = word.slice('zalisto'.length);
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);

  for (const disguised of [
    word.toUpperCase(),
    `ZaLiStO${ending}`,
    `"${word}"!!!`,
    `tea/${word},tea`,
    `${word}2nite`,
    `z.a.l.i.s.t.o.${ending}`,
    `za-listo${ending}`,
    `z_a_l_i_s_t_o_${ending}`,
    `za🎾listo${ending}`,
    [...word].join(' '),
    [...word].join(' - '),
    [...word].join('\n'),
    `zzaaalistooo${ending}`,
    `z4l1st0${ending}`,
    `za1i5to${ending}`,
    `z@li$+o${ending}`,
    `zal!sto${ending}!`,
    `za|isto${ending}`,
    `za*isto${ending}`,
    `z*l#sto${ending}`,
    `zálïstö${ending}`,
    `zalistø${ending}`,
    // Cyrillic а and о, Greek ι, then bold, circled and wide letters.
    `zаlistо${ending}`,
    `zalιsto${ending}`,
    `𝐳𝐚𝐥𝐢𝐬𝐭𝐨${ending}`,
    `ⓩⓐⓛⓘⓢⓣⓞ${ending}`,
    `🆉🅰🅻🅸🆂🆃🅾${ending}`,
    `ｚａｌｉｓｔｏ${ending}`,
    // A zero-width space, a soft hyphen, and a zero-width joiner.
    `za\u200bli\u00adst\u200do${ending}`,
  ]) {
    const message = await refusal(ayesha, askId, { details: `Come for ${disguised} later` });
    expect(message ?? 'Saved', disguised).toMatch(/^Asks can’t include “.+”\. Please change/);
  }
});

test('a word isn’t refused for containing a banned word, or for joining up with the next', async () => {
  const word = await banWord();
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);

  for (const details of [
    `${word}y`,
    `un${word}`,
    `${word.slice(0, 4)} ${word.slice(4)}`,
    `${word.slice(0, -1)} ${word.slice(-1)}`,
    word.replace('a', ''),
  ]) {
    await editAsk(ayesha, askId, { details });
  }
});

test('ordinary words, names and places are allowed', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);

  for (const details of [
    'Scunthorpe, Essex, Sussex, Middlesex, Penistone and Cockermouth',
    'A class to assist with assessment, analysis and a passive bass',
    'Mocktails or a cocktail, grapes, shiitake mushrooms and hot chocolate',
    'Reading Dickens, then Moby Dick, with Dick and Alan Cumming',
    'With Dixit, Dikshit, Shital, Assad, Bassam, Fakhar, Randi and Titu from Sukkur, Cox’s Bazar or Swat',
    'Wankhede Stadium, then an al fresco lunch. Push it, class hit, pass it',
    'I got 3 A*s and an A*A*A, so the R&B, Q&A and AT&T C# meetup is at 7',
    'House T-175 or B-008, flat 5A55, call 0300 7175455, 8pm, 18+, Rs 80085',
    'L U M S, U E T, G C U and F A S T students, or a D H A walk',
    'Date to be decided. Single players welcome. It’s hot, so bring water',
    'A sexual health walk, sex education talk and breast cancer fundraiser',
    'Looking for a partner for doubles, or a date that suits everyone',
    'Looking for a gift for my girlfriend. Bring your wife or husband',
    'Women only, same gender please. Gay, lesbian, bi, trans and queer people welcome',
    'Birdwatching: blue tits, great tits, cocks and hens, a Maine Coon and a donkey',
    'Netflix, chill evening in. No strings attached. Bellringing! Hooker needed for rugby',
    'Paint stripper, hoes and a fire-retardant mat. Niger and Nigeria match',
    'Save the date: me and Ali are going. It’s hot. Men and women welcome\nRoll call: girls at 5',
    'Save the date – me too. It’s hot (men and women welcome)',
    'Same-sex partners welcome. We have sex education class, then my Dick Francis book club',
    'Looking for a wife’s birthday gift, then the hot women\'s cricket final',
    'Meet near SH17, or plot SH-17. Campsite with electric hookup. Threesome golf. Is Jack off today?',
    'Beginner tennis. Outside gate 4. Interstellar tonight. Lol',
    'آئیں ٹینس کھیلیں، سب خوش آمدید',
  ]) {
    expect(await refusal(ayesha, askId, { details }), details).toBeUndefined();
  }
});

test('offensive, dating and sexual words are on the list', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);

  for (const [details, found] of [
    ['You b!tch', 'b1tch'],
    ['Piss off!', 'piss off'],
    ['Looking for a girlfriend', 'looking for a girlfriend'],
    ['Maybe friends-with-benefits?', 'friends with benefits'],
    ['Netflix & chill', 'netflix and chill'],
    ['Casual   s3x', 'casual sex'],
  ] as const) {
    expect(await refusal(ayesha, askId, { details })).toBe(
      `Asks can’t include “${found}”. Please change the details.`,
    );
  }
});

test('long, odd text is checked quickly', async () => {
  const ayesha = await personWithPicture();
  const askId = await postAsk(ayesha);

  for (const odd of ['a', 'f u ', 'b*c ', '!1|', '1a', 'ﷺ', 'e\u0301', 'looking for a ']) {
    const started = performance.now();
    await editAsk(ayesha, askId, { details: odd.repeat(1000 / odd.length) });
    expect(performance.now() - started, odd).toBeLessThan(3000);
  }
});

test('nobody can read the list', async () => {
  const ayesha = await personWithPicture();

  for (const schema of ['public', 'rules'] as const) {
    const list = await ayesha.schema(schema as 'public').from('banned_words' as never).select();
    expect(list.data).toBeNull();
    expect(list.error).not.toBeNull();
  }
});
