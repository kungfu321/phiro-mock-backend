import type { AssetStatus, JobStatus } from '../api/types';
import type { Tone } from '../ui';

/** How the API's statuses are named and coloured on screen. */

export const ASSET_STATUS_LABEL: Record<AssetStatus, string> = {
  draft: 'Draft',
  review: 'In review',
  approved: 'Approved',
  archived: 'Archived',
};

export const ASSET_TONE: Record<AssetStatus, Tone> = {
  draft: 'draft',
  review: 'review',
  approved: 'approved',
  archived: 'archived',
};

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  queued: 'Queued',
  running: 'In progress',
  done: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export const JOB_TONE: Record<JobStatus, Tone> = {
  queued: 'draft',
  running: 'accent',
  done: 'approved',
  failed: 'danger',
  cancelled: 'danger',
};

/** Fill colour of a job's progress bar. */
export const JOB_BAR: Record<JobStatus, string> = {
  queued: 'bg-draft',
  running: 'bg-accent',
  done: 'bg-approved',
  failed: 'bg-danger',
  cancelled: 'bg-danger',
};
