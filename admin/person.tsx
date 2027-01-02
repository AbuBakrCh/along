import { useEffect, useState } from 'react';
import { describeDateAndTime } from '@/asks/describe-ask';
import { Constants } from '@/server/database.types';
import type { Gender } from '@/server/operations';
import { useAction } from '@/use-action';
import { ActionForm, typed } from './action-form';
import {
  banPerson,
  correctDetails,
  getPerson,
  liftRestriction,
  suspendPerson,
  type AdminAction,
  type FoundPerson,
  type RestrictedPerson,
} from './operations';

const shownToThem =
  'They’ll see this, so don’t say who reported them or anything that gives it away.';

type PersonProps = {
  idOrEmail: string;
  /** The report that whatever is done to them is for, which it closes. */
  reportId?: string;
  /** Anything that changes each time the page looks everything up again, so that this does too. */
  loaded: unknown;
  /** Looks everything up again. */
  onChange: () => void;
};

/** Someone's details, what keeps them out and what admins have done, with everything that can be done. */
export function Person({ idOrEmail, reportId, loaded, onChange }: PersonProps) {
  // Undefined until it's known, and null if there's no such person.
  const [person, setPerson] = useState<FoundPerson | null>();
  const { error, run } = useAction();

  useEffect(
    () => void run(async () => setPerson(await getPerson(idOrEmail))),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- not each time `run` is made anew
    [idOrEmail, loaded],
  );

  if (error) return <p role="alert">{error}</p>;
  if (person === undefined) return <p>Loading…</p>;
  if (person === null) return <p>There’s nobody with that email address or id.</p>;
  return (
    <section className="found" aria-label={nameOf(person)}>
      <h3>{nameOf(person)}</h3>
      <p>{person.email ?? 'They’ve deleted their account.'}</p>
      <p>
        <small>{person.person_id}</small>
      </p>
      {person.date_of_birth && (
        <p>
          {person.gender}, born {describeDate(person.date_of_birth)}
        </p>
      )}
      {person.state === 'Allowed' ? <p>Can use Along.</p> : <Restriction of={person} />}
      <PersonActions person={person} reportId={reportId} onChange={onChange} />
      <h3>What admins have done</h3>
      {person.actions.length === 0 && <p>Nothing</p>}
      {person.actions.map((action, index) => (
        <PastAction key={index} action={action} />
      ))}
    </section>
  );
}

/** What to call someone, even if they have no name. */
export const nameOf = ({ first_name, email }: Pick<RestrictedPerson, 'first_name' | 'email'>) =>
  first_name ?? (email ? 'No profile yet' : 'Deleted account');

/** A date without a time, such as a date of birth. */
const describeDate = (date: string) =>
  new Date(date).toLocaleDateString('en-GB', { timeZone: 'UTC', dateStyle: 'long' });

/** What keeps someone out, and until when. */
export function Restriction({ of }: { of: Omit<RestrictedPerson, 'person_id'> }) {
  return (
    <>
      <p>
        <strong className="overdue">
          {of.state}
          {of.ends_at && ` until ${describeDateAndTime(new Date(of.ends_at))}`}
        </strong>
        {of.started_at && `, since ${describeDateAndTime(new Date(of.started_at))}`}
      </p>
      <p className="written">They’re told: {of.reason}</p>
      {of.note && <p className="written">Private note: {of.note}</p>}
    </>
  );
}

function PastAction({ action }: { action: AdminAction }) {
  const { gender, date_of_birth: born } = action.changes ?? {};
  return (
    <div className="past">
      <p>
        <b>{action.action}</b>, {describeDateAndTime(new Date(action.done_at))}, by{' '}
        {action.admin_email ?? `an admin who has deleted their account (${action.admin_id})`}
      </p>
      {action.ask_id && (
        <p>
          <small>Ask {action.ask_id}</small>
        </p>
      )}
      {gender && (
        <p>
          Gender: {gender.from} to {gender.to}
        </p>
      )}
      {born && (
        <p>
          Date of birth: {describeDate(born.from)} to {describeDate(born.to)}
        </p>
      )}
      <p className="written">Reason: {action.reason ?? 'none was asked for then'}</p>
      {action.note && <p className="written">Private note: {action.note}</p>}
    </div>
  );
}

type Form = 'suspend' | 'ban' | 'lift' | 'correct';

function PersonActions({
  person,
  reportId,
  onChange,
}: Pick<PersonProps, 'reportId' | 'onChange'> & { person: FoundPerson }) {
  const [form, setForm] = useState<Form>();
  const id = person.person_id;
  const button = (which: Form, label: string, isDanger = false) => (
    <button className={isDanger ? 'danger' : undefined} onClick={() => setForm(which)}>
      {label}
    </button>
  );
  // Even if they gave up, as it may have failed because things aren't as shown.
  const onClose = () => {
    setForm(undefined);
    onChange();
  };
  const liftLabel = person.state === 'Banned' ? 'Lift ban' : 'Lift suspension';
  const alsoCloses = reportId && <p>This also closes this report, but no other.</p>;

  if (form === 'suspend') {
    return (
      <ActionForm
        onClose={onClose}
        label="Suspend"
        warning="They lose access at once, and their Asks leave the Feed. They keep their places in other people’s Asks."
        reasonHint={shownToThem}
        hasNote
        onDo={(fields) =>
          suspendPerson(id, {
            days: Number(typed(fields, 'days')),
            reason: typed(fields, 'reason'),
            note: typed(fields, 'note'),
            reportId,
          })
        }>
        {alsoCloses}
        {person.state === 'Suspended' && <p>This takes the place of the suspension they have.</p>}
        <label>
          Days, from 1 to 365
          <input name="days" type="number" required min={1} max={365} defaultValue={7} />
        </label>
      </ActionForm>
    );
  }
  if (form === 'ban') {
    return (
      <ActionForm
        onClose={onClose}
        label="Ban"
        warning="They lose access at once, until an admin lifts it. It also cancels their Asks, even removed ones, ends their places in other people’s Asks and withdraws their waiting Join Requests. One-off Asks of theirs that have started stay as they are. Lifting the ban doesn’t bring any of this back, and an Ask it cancels can’t be restored."
        reasonHint={shownToThem}
        hasNote
        onDo={(fields) =>
          banPerson(id, { reason: typed(fields, 'reason'), note: typed(fields, 'note'), reportId })
        }>
        {alsoCloses}
      </ActionForm>
    );
  }
  if (form === 'lift') {
    return (
      <ActionForm
        onClose={onClose}
        label={liftLabel}
        warning={
          person.state === 'Banned'
            ? 'They can use Along again at once. The Asks and places that the ban ended don’t come back.'
            : undefined
        }
        onDo={(fields) => liftRestriction(id, typed(fields, 'reason'))}
      />
    );
  }
  if (form === 'correct') {
    return (
      <ActionForm
        onClose={onClose}
        label="Correct details"
        warning="A new gender cancels their own Same-gender Asks that haven’t started. Either change ends their places in unfinished Asks whose limits they no longer fit, and withdraws their waiting Join Requests to those. Changing it back doesn’t undo any of this."
        hasNote
        onDo={(fields) => {
          const changed = (name: string, now: string | null) =>
            typed(fields, name) === now ? undefined : typed(fields, name);
          return correctDetails(id, {
            reason: typed(fields, 'reason'),
            date_of_birth: changed('date_of_birth', person.date_of_birth),
            gender: changed('gender', person.gender) as Gender | undefined,
            note: typed(fields, 'note'),
            reportId,
          });
        }}>
        {alsoCloses}
        <label>
          Date of birth
          <input
            name="date_of_birth"
            type="date"
            required
            defaultValue={person.date_of_birth ?? undefined}
          />
        </label>
        <label>
          Gender
          <select name="gender" defaultValue={person.gender ?? undefined}>
            {Constants.public.Enums.gender.map((gender) => (
              <option key={gender}>{gender}</option>
            ))}
          </select>
        </label>
      </ActionForm>
    );
  }

  return (
    <>
      {person.is_admin && (
        <p>An admin, so they can’t be suspended or banned unless they stop being one.</p>
      )}
      <p className="actions">
        {person.state !== 'Allowed' && button('lift', liftLabel)}
        {person.date_of_birth && button('correct', 'Correct details')}
        {!person.is_admin && person.state !== 'Banned' && (
          <>
            {button('suspend', person.state === 'Suspended' ? 'Change suspension' : 'Suspend', true)}
            {button('ban', 'Ban', true)}
          </>
        )}
      </p>
    </>
  );
}

/** Shows a person only once asked to. */
export function PersonOnRequest({ label, ...props }: PersonProps & { label: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <p className="actions">
        <button aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
          {isOpen ? 'Hide person' : label}
        </button>
      </p>
      {isOpen && <Person {...props} />}
    </>
  );
}

/** Finds anyone by their whole email address or their id. */
export function FindPerson(props: Pick<PersonProps, 'loaded' | 'onChange'>) {
  const [sought, setSought] = useState<string>();
  return (
    <>
      <h2>Find a person</h2>
      <form
        className="find"
        onSubmit={(event) => {
          event.preventDefault();
          setSought(typed(new FormData(event.currentTarget), 'id_or_email').trim());
        }}>
        <label>
          Email address or id
          <input name="id_or_email" required autoComplete="off" />
        </label>
        <button>Find</button>
      </form>
      {sought && (
        <article>
          <Person key={sought} idOrEmail={sought} {...props} />
        </article>
      )}
    </>
  );
}
