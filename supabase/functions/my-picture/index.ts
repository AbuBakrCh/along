import { createClient } from '@supabase/supabase-js';
import { makeCopies } from './copies.ts';

// Adds, changes or removes the signed-in person's picture. Who may see one is
// decided by the database (supabase/migrations).

const sizes = ['small', 'full'] as const;
const largestUpload = 10 * 1024 * 1024;

/** Something the person can put right. The app shows them the message as it is. */
class Refusal extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** Has full access, so only ever touch the signed-in person's picture with it. */
const server = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const pictures = server.storage.from('pictures');

Deno.serve(async (request) => {
  try {
    const personId = await signedInPerson(request);
    if (request.method === 'POST') await setPicture(personId, await readPicture(request));
    else if (request.method === 'DELETE') await removePicture(personId);
    else throw new Refusal(405, 'Something went wrong. Try again.');
    await deleteUnusedPictures();
    return Response.json({});
  } catch (error) {
    if (error instanceof Refusal) {
      return Response.json({ message: error.message }, { status: error.status });
    }
    console.error(error);
    return Response.json({ message: 'Something went wrong. Try again.' }, { status: 500 });
  }
});

async function signedInPerson(request: Request) {
  const token = request.headers.get('Authorization')?.replace(/^Bearer /, '');
  const { data } = await server.auth.getUser(token ?? '');
  if (!data.user) throw new Refusal(401, 'Sign in first.');
  return data.user.id;
}

async function readPicture(request: Request) {
  // Read whole before refusing, or the phone may never get the answer.
  const picture = new Uint8Array(await request.arrayBuffer());
  if (picture.length > largestUpload) {
    throw new Refusal(413, 'That picture is too big. Try another.');
  }
  return picture;
}

async function setPicture(personId: string, picture: Uint8Array) {
  let copies: ReturnType<typeof makeCopies>;
  try {
    copies = makeCopies(picture);
  } catch (error) {
    console.warn(error);
    throw new Refusal(400, 'That picture couldn’t be read. Try another.');
  }

  // A new id each time, so a phone never shows an old picture it has kept. If
  // anything below fails, the database has these files deleted later. Deleting
  // them here could break a picture that was set but whose reply was lost.
  const pictureId: string = await change('start_picture', { person_id: personId });
  for (const size of sizes) {
    const { error } = await pictures.upload(fileName(size, pictureId), copies[size], {
      contentType: 'image/jpeg',
      // Checked every time, as someone may lose the right to see it.
      cacheControl: '0',
    });
    if (error) throw error;
  }
  await change('set_picture', { person_id: personId, picture_id: pictureId });
}

async function removePicture(personId: string) {
  await change('set_picture', { person_id: personId });
}

async function change(
  operation: 'start_picture' | 'set_picture',
  details: { person_id: string; picture_id?: string },
) {
  const { data, error } = await server.rpc(operation, details);
  // P0001 is a message the database wrote for the person.
  if (error?.code === 'P0001') throw new Refusal(400, error.message);
  if (error) throw error;
  return data;
}

/**
 * Includes any that couldn't be deleted earlier. A failure is left for next
 * time: the person's change is already made, and nobody can get these files.
 */
async function deleteUnusedPictures() {
  try {
    const { data } = await server.rpc('get_pictures_to_delete').throwOnError();
    const pictureIds: string[] = data ?? [];
    if (pictureIds.length === 0) return;
    await deleteFiles(pictureIds);
    await server.rpc('forget_deleted_pictures', { picture_ids: pictureIds }).throwOnError();
  } catch (error) {
    console.error('Couldn’t delete unused pictures', error);
  }
}

async function deleteFiles(pictureIds: string[]) {
  const files = pictureIds.flatMap((id) => sizes.map((size) => fileName(size, id)));
  const { error } = await pictures.remove(files);
  if (error) throw error;
}

function fileName(size: (typeof sizes)[number], pictureId: string) {
  return `${size}/${pictureId}.jpg`;
}
