import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { amIAdmin } from './operations';
import { Reports } from './reports';
import { server, signIn, signOut } from './server';
import { useAction } from '@/use-action';

/** Everything on the page is for admins. The server gives anyone else nothing to show. */
function Page() {
  // Undefined until it's known, and null if nobody is signed in.
  const [email, setEmail] = useState<string | null>();
  const { busy, error, run } = useAction();

  useEffect(() => {
    const { data } = server.auth.onAuthStateChange((_event, session) => {
      setEmail(session ? (session.user.email ?? '') : null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (email === undefined) return null;
  return (
    <>
      <header>
        <h1>Along admin</h1>
        {email !== null && (
          <button disabled={busy} onClick={() => run(signOut)}>
            Sign out
          </button>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
      {email === null ? (
        <button className="main" disabled={busy} onClick={() => run(signIn)}>
          Continue with Google
        </button>
      ) : (
        <ForAdmins key={email} email={email} />
      )}
    </>
  );
}

function ForAdmins({ email }: { email: string }) {
  const [isAdmin, setIsAdmin] = useState<boolean>();
  const { error, run } = useAction();

  // eslint-disable-next-line react-hooks/exhaustive-deps -- only once
  useEffect(() => void run(async () => setIsAdmin(await amIAdmin())), []);

  if (error) return <p role="alert">{error}</p>;
  if (isAdmin === undefined) return <p>Loading…</p>;
  if (!isAdmin) return <p>{email} isn’t an admin, so there’s nothing for you here.</p>;
  return <Reports />;
}

createRoot(document.getElementById('page')!).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
