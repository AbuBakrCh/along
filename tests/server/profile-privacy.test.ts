import { expect, test } from 'vitest';
import { personWithProfile, signedInPerson, signedOutPerson } from './support/people';
import { setClock } from './support/stand-ins';

test('other people get someone’s age, never their date of birth or email', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await personWithProfile({ first_name: 'Ayesha', date_of_birth: '1999-06-15' });
  const bilal = await personWithProfile();

  const seen = await bilal.rpc('get_profile', { person_id: ayesha.id }).single();

  expect(seen.data).toEqual({
    first_name: 'Ayesha',
    age: 27,
    gender: 'Woman',
    neighbourhood: 'Gulberg',
    interests: ['Study', 'Sports'],
    bio: '',
    picture_id: null,
    can_open_picture: false,
    is_verified: false,
    facebook_link: null,
    instagram_link: null,
  });
});

test('someone without a profile gets nobody else’s', async () => {
  const ayesha = await personWithProfile();

  const withoutProfile = await (await signedInPerson()).rpc('get_profile', { person_id: ayesha.id });
  const signedOut = await signedOutPerson().rpc('get_profile', { person_id: ayesha.id });

  expect(withoutProfile.data).toEqual([]);
  expect(signedOut.error?.message).toMatch(/permission denied/);
});

test('nobody can go around the app to read or change profiles', async () => {
  const ayesha = await personWithProfile({ gender: 'Woman' });

  for (const person of [signedOutPerson(), await signedInPerson(), await personWithProfile(), ayesha]) {
    const read = await person.from('profiles').select();
    const changed = await person
      .from('profiles')
      .update({ gender: 'Man', date_of_birth: '1990-01-01' })
      .eq('person_id', ayesha.id);
    const removed = await person.from('profiles').delete().eq('person_id', ayesha.id);

    expect(read.error?.message).toMatch(/permission denied/);
    expect(changed.error?.message).toMatch(/permission denied/);
    expect(removed.error?.message).toMatch(/permission denied/);
  }
});
