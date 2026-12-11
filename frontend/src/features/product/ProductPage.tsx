import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate, useParams } from 'react-router';
import { fetchAsset, fetchFrames } from '../../api/assets';
import { errorMessage, isApiError } from '../../api/client';
import type { Asset } from '../../api/types';
import { NotFound } from '../../components/NotFound';
import { Alert, Badge, Button } from '../../ui';
import { ASSET_STATUS_LABEL, ASSET_TONE } from '../status';
import { JobTrigger } from './JobTrigger';
import { Viewer360 } from './Viewer360';

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' });

export function ProductPage() {
  const { productId = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const passed = (location.state as { asset?: Asset } | null)?.asset;
  const fromCatalog = passed?.id === productId;

  const asset = useQuery({
    queryKey: ['asset', productId],
    queryFn: ({ signal }) => fetchAsset(productId, signal),
    initialData: fromCatalog ? passed : undefined,
    enabled: !fromCatalog,
  });
  const frames = useQuery({
    queryKey: ['frames', productId],
    queryFn: ({ signal }) => fetchFrames(productId, signal),
    staleTime: Infinity,
  });

  if (isApiError(frames.error) && frames.error.status === 404) {
    return <NotFound message={`We could not find asset “${productId}”.`} />;
  }

  const name = asset.data?.name ?? productId;
  const goBack = () => (location.key !== 'default' ? navigate(-1) : navigate('/'));

  return (
    <>
      <div className="mb-4">
        <button type="button" onClick={goBack} className="py-2 text-sm text-muted hover:text-ink">
          ← Back
        </button>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(320px,1fr)] lg:items-start lg:gap-12">
        <div className="lg:sticky lg:top-24">
          {frames.isPending ? (
            <div role="status" className="skeleton grid aspect-square place-items-center text-sm text-muted">
              Loading 360° view…
            </div>
          ) : frames.isError ? (
            <Alert
              tone="error"
              action={
                <Button size="sm" variant="secondary" onClick={() => void frames.refetch()}>
                  Try again
                </Button>
              }
            >
              The 360° view could not be loaded. {errorMessage(frames.error)}
            </Alert>
          ) : (
            <Viewer360 key={productId} frames={frames.data.frames} name={name} />
          )}
        </div>

        <div className="flex flex-col gap-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">
              {asset.data ? asset.data.project : 'Asset'}
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
              {asset.isPending ? 'Loading…' : name}
            </h1>
          </div>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-y border-line py-4 text-sm">
            <div>
              <dt className="text-muted">Asset ID</dt>
              <dd className="font-mono">{productId}</dd>
            </div>
            {asset.data && (
              <>
                <div>
                  <dt className="text-muted">Status</dt>
                  <dd>
                    <Badge tone={ASSET_TONE[asset.data.status]}>{ASSET_STATUS_LABEL[asset.data.status]}</Badge>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Created</dt>
                  <dd>{dateFormat.format(new Date(asset.data.created_at))}</dd>
                </div>
              </>
            )}
            {frames.data && (
              <div>
                <dt className="text-muted">360° view</dt>
                <dd>{frames.data.frames.length} angles</dd>
              </div>
            )}
          </dl>
          {asset.isError && <p className="text-sm text-muted">Asset details are not available right now.</p>}

          <JobTrigger productId={productId} productName={name} />
        </div>
      </div>
    </>
  );
}
