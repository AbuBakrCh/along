import { expect, test } from 'vitest';
import { personWithProfile, profileDetails, signedInPerson } from './support/people';
import { setClock } from './support/stand-ins';

test('someone who creates a profile gets it back', async () => {
  await setClock('2027-03-01T12:00:00Z');
  const ayesha = await signedInPerson();

  const created = await ayesha.rpc('create_my_profile', {
    first_name: '  Ayesha ',
    date_of_birth: '1999-06-15',
    gender: 'Woman',
    neighbourhood: 'Gulberg',
    interests: ['Sports', 'Study'],
  });

  expect(created.error).toBeNull();
  const profile = await ayesha.rpc('get_my_profile').maybeSingle();
  expect(profile.data).toEqual({
    first_name: 'Ayesha',
    date_of_birth: '1999-06-15',
    age: 27,
    gender: 'Woman',
    neighbourhood: 'Gulberg',
    interests: ['Study', 'Sports'],
    bio: '',
    picture_id: null,
    phone_number: null,
    facebook_link: null,
    instagram_link: null,
  });
});

test('someone who hasn’t created a profile has none', async () => {
  const ayesha = await signedInPerson();

  const profile = await ayesha.rpc('get_my_profile').maybeSingle();

  expect(profile.error).toBeNull();
  expect(profile.data).toBeNull();
});

test('someone is refused until their 18th birthday begins in Lahore', async () => {
  const details = profileDetails({ date_of_birth: '2009-03-02' });
  const ayesha = await signedInPerson();

  await setClock('2027-03-01T18:59:00Z');
  const dayBefore = await ayesha.rpc('create_my_profile', details);
  expect(dayBefore.error?.message).toBe('You need to be 18 or older to use Along.');
  expect((await ayesha.rpc('get_my_profile')).data).toEqual([]);

  await setClock('2027-03-01T19:00:00Z');
  const birthday = await ayesha.rpc('create_my_profile', details);
  expect(birthday.error).toBeNull();
  expect((await ayesha.rpc('get_my_profile').single()).data?.age).toBe(18);
});

test.for([
  ['no first name', { first_name: ' \n ' }, 'Enter your first name.'],
  ['a very long first name', { first_name: 'A'.repeat(51) }, 'Use 50 characters or fewer for your first name.'],
  ['an impossible date of birth', { date_of_birth: '1850-01-01' }, 'Enter your real date of birth.'],
  ['an endless date of birth', { date_of_birth: '-infinity' }, 'Enter your real date of birth.'],
  ['a neighbourhood that isn’t listed', { neighbourhood: 'Karachi' }, 'Choose a neighbourhood from the list.'],
  ['no interests', { interests: [] }, 'Choose at least one interest.'],
] as const)('a profile with %s is refused', async ([, details, message]) => {
  const ayesha = await signedInPerson();

  const created = await ayesha.rpc('create_my_profile', profileDetails({ ...details } as object));

  expect(created.error?.message).toBe(message);
  expect((await ayesha.rpc('get_my_profile')).data).toEqual([]);
});

test.for([
  ['gender', { gender: 'Robot' }],
  ['interest', { interests: ['Study', 'Dating'] }],
])('a profile with a made-up %s is refused', async ([, details]) => {
  const ayesha = await signedInPerson();

  const created = await ayesha.rpc('create_my_profile', profileDetails(details as object));

  expect(created.error?.message).toMatch(/invalid input value for enum/);
  expect((await ayesha.rpc('get_my_profile')).data).toEqual([]);
});

test('someone can’t replace their profile by creating another', async () => {
  const ayesha = await personWithProfile({ gender: 'Woman', date_of_birth: '1999-06-15' });

  const again = await ayesha.rpc(
    'create_my_profile',
    profileDetails({ gender: 'Man', date_of_birth: '1990-01-01' }),
  );

  expect(again.error?.message).toBe('You already have a profile.');
  const profile = await ayesha.rpc('get_my_profile').single();
  expect(profile.data).toMatchObject({ gender: 'Woman', date_of_birth: '1999-06-15' });
});

test('someone can edit their first name, neighbourhood, interests and bio, and nothing else', async () => {
  const ayesha = await personWithProfile({ gender: 'Woman', date_of_birth: '1999-06-15' });

  const edited = await ayesha.rpc('update_my_profile', {
    first_name: 'Aisha',
    neighbourhood: 'Johar Town',
    interests: ['Trips'],
    bio: ' Film nerd. ',
  });

  expect(edited.error).toBeNull();
  const profile = await ayesha.rpc('get_my_profile').single();
  expect(profile.data).toMatchObject({
    first_name: 'Aisha',
    date_of_birth: '1999-06-15',
    gender: 'Woman',
    neighbourhood: 'Johar Town',
    interests: ['Trips'],
    bio: 'Film nerd.',
  });
});

const edits = {
  first_name: 'Aisha',
  neighbourhood: 'Gulberg',
  interests: ['Study' as const],
  bio: '',
};

test.for([
  ['gender', { gender: 'Man' }],
  ['date of birth', { date_of_birth: '1990-01-01' }],
] as const)('the server refuses to change a %s', async ([, change]) => {
  const ayesha = await personWithProfile({ gender: 'Woman', date_of_birth: '1999-06-15' });

  const edited = await ayesha.rpc('update_my_profile', { ...edits, ...change });

  expect(edited.error?.message).toMatch(/Could not find the function/);
  const profile = await ayesha.rpc('get_my_profile').single();
  expect(profile.data).toMatchObject({
    first_name: 'Ayesha',
    gender: 'Woman',
    date_of_birth: '1999-06-15',
  });
});

test('edits follow the same rules as a new profile', async () => {
  const ayesha = await personWithProfile();

  const noName = await ayesha.rpc('update_my_profile', { ...edits, first_name: ' ' });
  const longBio = await ayesha.rpc('update_my_profile', { ...edits, bio: 'a'.repeat(301) });

  expect(noName.error?.message).toBe('Enter your first name.');
  expect(longBio.error?.message).toBe('Use 300 characters or fewer for your bio.');
  expect((await ayesha.rpc('get_my_profile').single()).data?.first_name).toBe('Ayesha');
});

test('someone without a profile has nothing to edit', async () => {
  const ayesha = await signedInPerson();

  const edited = await ayesha.rpc('update_my_profile', {
    first_name: 'Ayesha',
    neighbourhood: 'Gulberg',
    interests: ['Study'],
    bio: '',
  });

  expect(edited.error?.message).toBe('Create your profile first.');
});

test('someone creating a profile gets the Lahore neighbourhoods with their map positions', async () => {
  const ayesha = await signedInPerson();

  const { data } = await ayesha.rpc('get_neighbourhoods');

  const gulberg = data?.find(({ name }) => name === 'Gulberg');
  expect(gulberg?.latitude).toBeCloseTo(31.51, 1);
  expect(gulberg?.longitude).toBeCloseTo(74.35, 1);
  // A mistyped position would put a neighbourhood outside Lahore District.
  for (const { latitude, longitude } of data!) {
    expect(latitude).toBeGreaterThan(31.2);
    expect(latitude).toBeLessThan(31.75);
    expect(longitude).toBeGreaterThan(74.0);
    expect(longitude).toBeLessThan(74.7);
  }
});
