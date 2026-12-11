import { useEffect } from 'react';
import { watchJob } from '../../api/jobs';
import { isRecordFinished, jobStore, useJobs } from './jobStore';

/** Follows one job and writes every update into the job store. Renders nothing. */
function WatchOne({ id }: { id: string }) {
  useEffect(
    () =>
      watchJob(id, {
        onUpdate: (job) => jobStore.update(job),
        onGone: () => jobStore.markGone(id),
      }),
    [id],
  );
  return null;
}

/**
 * Mounted once for the whole app, so jobs keep updating while the customer browses
 * the catalog, and the header can show how many are still running.
 */
export function JobWatchers() {
  const active = useJobs().filter((r) => !isRecordFinished(r));
  return (
    <>
      {active.map((r) => (
        <WatchOne key={r.id} id={r.id} />
      ))}
    </>
  );
}
