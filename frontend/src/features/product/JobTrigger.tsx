import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router';
import { createJob } from '../../api/jobs';
import { errorMessage } from '../../api/client';
import { Alert, Button } from '../../ui';
import { jobStore, useJobs } from '../jobs/jobStore';
import { JOB_STATUS_LABEL } from '../status';

interface Props {
  productId: string;
  productName: string;
}

/**
 * Starts the backend's long-running job for this asset. The button is disabled
 * from the click until the backend answers 202 with a job id; the accepted job then shows
 * here at once and is followed live on the Jobs page.
 */
export function JobTrigger({ productId, productName }: Props) {
  const jobs = useJobs().filter((job) => job.productId === productId);
  const title = `Job · ${productName}`;
  const mutation = useMutation({
    mutationFn: () => createJob(title),
    onSuccess: ({ job_id }) => {
      jobStore.add({ id: job_id, title, productId, acceptedAt: new Date().toISOString() });
    },
  });
  const accepted = mutation.isSuccess ? jobs.find((job) => job.id === mutation.data.job_id) : undefined;

  return (
    <section
      aria-labelledby="job-heading"
      className="flex flex-col items-start gap-3 border border-line bg-surface p-5"
    >
      <h2 id="job-heading" className="text-lg font-semibold">
        Long-running job
      </h2>
      <p className="text-sm text-muted">
        Starts a job on the server for this asset. It takes about a minute, so you can keep working while it runs.
      </p>
      <Button onClick={() => mutation.mutate()} disabled={mutation.isPending} aria-busy={mutation.isPending}>
        {mutation.isPending ? 'Sending request…' : 'Start job'}
      </Button>

      <div aria-live="polite" className="w-full empty:hidden">
        {mutation.isError && <Alert tone="error">The request was not accepted. {errorMessage(mutation.error)}</Alert>}
        {accepted && (
          <Alert tone="success">
            Accepted by the server as <code className="font-mono text-[13px]">{accepted.id}</code> (
            {accepted.last ? JOB_STATUS_LABEL[accepted.last.status].toLowerCase() : 'queued'}
            {accepted.last?.status === 'running' ? `, ${accepted.last.progress}%` : ''}).{' '}
            <Link to={`/jobs#${accepted.id}`} className="font-medium text-approved underline">
              Follow its progress
            </Link>
          </Alert>
        )}
      </div>

      <Link
        to="/jobs"
        className="text-sm font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-ink"
      >
        All jobs{jobs.length > 0 ? ` (${jobs.length} for this asset)` : ''} →
      </Link>
    </section>
  );
}
