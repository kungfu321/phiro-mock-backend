import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { cancelJob } from '../../api/jobs';
import { errorMessage, isApiError } from '../../api/client';
import type { JobStatus } from '../../api/types';
import { Alert, Badge, Button, ButtonLink, cx, ProgressBar } from '../../ui';
import { JOB_BAR, JOB_STATUS_LABEL, JOB_TONE } from '../status';
import { isRecordFinished, jobStore, useJobs, type JobRecord } from './jobStore';

/** A hand-typed hash like "#%E0" would make decodeURIComponent throw. */
function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

const timeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium' });

type CancelState = { kind: 'idle' } | { kind: 'pending' } | { kind: 'accepted' } | { kind: 'error'; message: string };

function JobRow({ record, highlighted }: { record: JobRecord; highlighted: boolean }) {
  const [cancel, setCancel] = useState<CancelState>({ kind: 'idle' });
  const job = record.last;
  const status: JobStatus = job?.status ?? 'queued';
  const progress = job?.progress ?? 0;
  const finished = isRecordFinished(record);
  const canCancel = !finished && cancel.kind !== 'pending' && cancel.kind !== 'accepted';

  const onCancel = async () => {
    setCancel({ kind: 'pending' });
    try {
      const updated = await cancelJob(record.id);
      jobStore.update(updated);
      setCancel({ kind: 'accepted' });
    } catch (error) {
      if (isApiError(error) && error.status === 404) jobStore.markGone(record.id);
      setCancel({ kind: 'error', message: errorMessage(error) });
    }
  };

  return (
    <li
      id={record.id}
      className={cx('scroll-mt-24 border bg-surface p-4 sm:p-5', highlighted ? 'border-ink' : 'border-line')}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-base font-semibold">{record.title}</h2>
          <p className="mt-0.5 break-words text-[13px] text-muted">
            <code className="font-mono">{record.id}</code> · requested {timeFormat.format(new Date(record.acceptedAt))}
            {record.productId && (
              <>
                {' · '}
                <Link to={`/products/${record.productId}`} className="underline underline-offset-2 hover:text-ink">
                  View asset
                </Link>
              </>
            )}
          </p>
        </div>
        <Badge tone={JOB_TONE[status]} className="shrink-0">
          {JOB_STATUS_LABEL[status]}
        </Badge>
      </div>

      <div className="my-3.5 flex items-center gap-3">
        <ProgressBar
          value={progress}
          label={`Progress of ${record.title}`}
          valueText={`${progress}% · ${JOB_STATUS_LABEL[status]}`}
          barClassName={JOB_BAR[status]}
          animated={status === 'running'}
        />
        <span className="w-11 shrink-0 text-right text-sm font-semibold tabular-nums">{progress}%</span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div aria-live="polite" className="flex min-w-0 flex-1 basis-56 flex-col gap-1 text-sm">
          {cancel.kind === 'accepted' && (
            <span className="font-medium text-approved">Cancel request accepted by the server.</span>
          )}
          {cancel.kind === 'error' && (
            <span role="alert" className="text-danger">
              {cancel.message}
            </span>
          )}
          {record.gone && (
            <span className="text-muted">
              The server no longer keeps this job (finished jobs expire after 10 minutes). Showing the last known state.
            </span>
          )}
          {job?.error && <span className="text-danger">{job.error}</span>}
        </div>
        {!finished && (
          <Button variant="danger" size="sm" onClick={() => void onCancel()} disabled={!canCancel}>
            {cancel.kind === 'pending' ? 'Cancelling…' : 'Cancel job'}
          </Button>
        )}
      </div>
    </li>
  );
}

export function JobsPage() {
  const jobs = useJobs();
  const { hash } = useLocation();
  const highlightId = safeDecode(hash.replace(/^#/, ''));
  const counts = jobs.reduce<Record<string, number>>((acc, r) => {
    const key = r.gone ? 'expired' : (r.last?.status ?? 'queued');
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});

  useEffect(() => {
    if (highlightId) document.getElementById(highlightId)?.scrollIntoView?.({ block: 'center' });
  }, [highlightId]);

  return (
    <>
      <div className="mb-6 mt-2">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">Background work</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Jobs</h1>
        {jobs.length > 0 && (
          <p className="mt-1.5 text-sm text-muted">
            {(['queued', 'running', 'done', 'cancelled', 'failed'] as const)
              .filter((s) => counts[s])
              .map((s) => `${counts[s]} ${JOB_STATUS_LABEL[s].toLowerCase()}`)
              .concat(counts.expired ? [`${counts.expired} expired`] : [])
              .join(' · ')}
          </p>
        )}
      </div>

      {jobs.length === 0 ? (
        <div className="py-12">
          <Alert>You have not started any jobs yet. Open an asset and choose “Start job” to start one.</Alert>
          <ButtonLink to="/" className="mt-6">
            Browse the library
          </ButtonLink>
        </div>
      ) : (
        <ul aria-label="Jobs" className="m-0 flex max-w-4xl list-none flex-col gap-3 p-0">
          {jobs.map((record) => (
            <JobRow key={record.id} record={record} highlighted={record.id === highlightId} />
          ))}
        </ul>
      )}
    </>
  );
}
