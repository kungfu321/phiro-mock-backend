/** Shapes returned by the Phiro mock API (see the backend's /docs). */

export type AssetStatus = 'draft' | 'review' | 'approved' | 'archived';

export interface Asset {
  id: string;
  name: string;
  project: string;
  status: AssetStatus;
  created_at: string;
  width: number;
  height: number;
  url: string;
}

export interface AssetPage {
  items: Asset[];
  next_cursor: string | null;
  total: number;
}

export interface Frame {
  index: number;
  angle: number;
  url: string;
  width: number;
  height: number;
}

export interface ProductFrames {
  product_id: string;
  frames: Frame[];
}

export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';

export interface Job {
  job_id: string;
  status: JobStatus;
  progress: number;
  created_at: string;
  error: string | null;
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}
