import { useEffect, useState, type ReactNode } from 'react';
import { describeAges, describeMoment, describeWhen } from '@/asks/describe-ask';
import { ActionForm, typed } from './action-form';
import {
  dismissReport,
  getOpenReports,
  getPicture,
  getRemovedAsks,
  getRestrictedPeople,
  removeAsk,
  restoreAsk,
  type DescribedAsk,
  type Report,
} from './operations';
import { FindPerson, PersonOnRequest, Restriction } from './person';
import { useAction } from '@/use-action';

const load = async () => {
  const [open, removed, restricted] = await Promise.all([
    getOpenReports(),
    getRemovedAsks(),
    getRestrictedPeople(),
  ]);
  return { open, removed, restricted };
};

/** Every open report, oldest first, anyone an admin looks for, and whoever and whatever is kept out. */
export function Reports() {
  const [value, setValue] = useState<Awaited<ReturnType<typeof load>>>();
  const { busy, error, run } = useAction();
  const reload = () => run(async () => setValue(await load()));

  // eslint-disable-next-line react-hooks/exhaustive-deps -- only once
  useEffect(() => void reload(), []);

  const people = { loaded: value, onChange: reload };
  return (
    <>
      <p>
        <button disabled={busy} onClick={reload}>
          Refresh
        </button>
      </p>
      {error && <p role="alert">{error}</p>}
      {!value && !error && <p>Loading…</p>}
      {value && (
        <>
          <FindPerson {...people} />
          <h2>Open reports ({value.open.length})</h2>
          {value.open.length === 0 && <p>Nothing to review.</p>}
          {value.open.map((report) => (
            <ReportCard key={report.report_id} report={report}>
              <AskActions
                askId={report.ask_id}
                state={report.ask_state}
                reportId={report.report_id}
                onChange={reload}
              />
              <PersonOnRequest
                label={`See or act on ${report.author.first_name}`}
                idOrEmail={report.author_id}
                reportId={report.report_id}
                {...people}
              />
            </ReportCard>
          ))}
          <h2>Suspended and banned people ({value.restricted.length})</h2>
          {value.restricted.map((person) => (
            <article key={person.person_id}>
              <p>
                <b>{person.first_name ?? (person.email ? 'No profile' : 'Deleted account')}</b>{' '}
                {person.email}
              </p>
              <Restriction of={person} />
              <PersonOnRequest label="See or act on them" idOrEmail={person.person_id} {...people} />
            </article>
          ))}
          <h2>Removed Asks ({value.removed.length})</h2>
          {value.removed.map(({ ask, ask_id, removed_at }) => (
            <article key={ask_id}>
              <p>Removed {describeMoment(new Date(removed_at))}</p>
              <Ask ask={ask} />
              <AskActions askId={ask_id} state="Removed" onChange={reload} />
            </article>
          ))}
        </>
      )}
    </>
  );
}

type Form = 'dismiss' | 'remove' | 'restore';

type AskActionsProps = {
  askId: string;
  /** Null if the Ask is deleted, or there's none. */
  state: Report['ask_state'] | null;
  /** The report it's under, if any. */
  reportId?: string;
  /** Looks everything up again. */
  onChange: () => void;
};

/** What can be done about an Ask, or the report it's under. */
function AskActions({ askId, state, reportId, onChange }: AskActionsProps) {
  const [form, setForm] = useState<Form>();
  // Even if they gave up, as it may have failed because another admin was first.
  const onClose = () => {
    setForm(undefined);
    onChange();
  };
  const restoreLabel = state === 'Hidden' ? 'Show Ask again' : 'Restore Ask';

  if (form === 'dismiss' && reportId) {
    return (
      <ActionForm
        label="Dismiss report"
        onDo={(fields) => dismissReport(reportId, typed(fields, 'reason'))}
        onClose={onClose}
      />
    );
  }
  if (form === 'remove') {
    return (
      <ActionForm
        label="Remove Ask"
        warning="It ends for everyone in it, and every report of it is closed. You can restore it."
        onDo={(fields) => removeAsk(askId, typed(fields, 'reason'))}
        onClose={onClose}
      />
    );
  }
  if (form === 'restore') {
    return (
      <ActionForm
        label={restoreLabel}
        warning="Every report of it is closed."
        onDo={(fields) => restoreAsk(askId, typed(fields, 'reason'))}
        onClose={onClose}
      />
    );
  }
  return (
    <p className="actions">
      {reportId && <button onClick={() => setForm('dismiss')}>Dismiss report</button>}
      {state && state !== 'Visible' && (
        <button onClick={() => setForm('restore')}>{restoreLabel}</button>
      )}
      {state && state !== 'Removed' && (
        <button className="danger" onClick={() => setForm('remove')}>
          Remove Ask
        </button>
      )}
    </p>
  );
}

const askStates = {
  Hidden: 'Hidden, as three people reported it',
  Removed: 'Removed',
  Visible: 'Visible',
};

/** What was reported, as it was then, and what's around it. */
function ReportCard({ report, children }: { report: Report; children: ReactNode }) {
  const { author, ask, messages } = report;
  return (
    <article>
      <p>
        <strong>
          {report.kind}: {report.reason}
        </strong>
        {report.is_overdue && <strong className="overdue"> Waiting more than 24 hours</strong>}
      </p>
      <p>
        Reported {describeMoment(new Date(report.reported_at))} by{' '}
        {report.reporter_first_name ?? 'someone who has left Along'}
      </p>
      {report.details && <blockquote>{report.details}</blockquote>}
      {messages && (
        <section>
          <h3>In the chat</h3>
          {messages.map((message) => (
            <p
              key={message.message_id}
              className={message.message_id === report.message_id ? 'reported' : undefined}>
              <b>{message.sender_first_name}</b> {message.text}{' '}
              <small>{describeMoment(new Date(message.sent_at))}</small>
            </p>
          ))}
        </section>
      )}
      {ask && (
        <section>
          <h3>The Ask{report.kind === 'Ask' && ' when it was reported'}</h3>
          <Ask ask={ask} />
          <p>Now: {report.ask_state ? askStates[report.ask_state] : 'Deleted'}</p>
        </section>
      )}
      {report.edited_ask && (
        <section>
          <h3>The Ask now, as it has been edited since</h3>
          <Ask ask={report.edited_ask} />
        </section>
      )}
      {report.shared_asks && (
        <section>
          <h3>Asks they’ve both been in</h3>
          {report.shared_asks.length === 0 && <p>None</p>}
          {report.shared_asks.map((shared) => (
            <Ask key={shared.ask_id} ask={shared} />
          ))}
        </section>
      )}
      <section>
        <h3>{report.kind === 'Profile' ? 'The profile when it was reported' : 'Who wrote it'}</h3>
        <div className="person">
          {report.picture_id ? <Picture pictureId={report.picture_id} /> : <p>No picture</p>}
          <div>
            <p>
              <b>
                {author.first_name}, {author.age}
              </b>
              {author.is_verified && ' (phone number verified)'}
            </p>
            <p>
              {author.gender}, {author.neighbourhood}
            </p>
            <p>Into {author.interests.join(', ')}</p>
            {author.bio && <p className="written">{author.bio}</p>}
          </div>
        </div>
      </section>
      {children}
    </article>
  );
}

function Ask({ ask }: { ask: DescribedAsk }) {
  const facts = [
    `${ask.kind === 'Ongoing' ? '' : 'Starts '}${describeWhen({ kind: ask.kind, starts_at: ask.starts_at ?? '' })}`,
    ask.online ? 'Online' : ask.neighbourhood,
    `Buddies needed: ${ask.buddies_needed}`,
    ask.who_pays && `Cost: ${ask.who_pays}`,
    describeAges(ask) && `Ages: ${describeAges(ask)}`,
    ask.same_gender && 'Same gender only',
    ask.verified_only && 'Blue check needed',
  ].filter(Boolean);
  return (
    <>
      <p>
        <b>{ask.title}</b> ({ask.category}), by {ask.asker_first_name}
      </p>
      <p>{facts.join(' · ')}</p>
      {ask.details && <p className="written">{ask.details}</p>}
    </>
  );
}

/** Only ever the small copy: full-size ones are for people in the same Ask. */
function Picture({ pictureId }: { pictureId: string }) {
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let made: string | undefined;
    let isGone = false;
    getPicture(pictureId).then(
      (picture) => {
        if (isGone) return;
        made = URL.createObjectURL(picture);
        setUrl(made);
      },
      () => setFailed(true),
    );
    return () => {
      isGone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [pictureId]);

  if (failed) return <p>The picture couldn’t be loaded.</p>;
  return <img src={url} alt="Their picture when this was reported" width={160} height={160} />;
}
