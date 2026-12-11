import { ButtonLink } from '../ui';

export function NotFound({ message = 'This page does not exist.' }: { message?: string }) {
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-semibold">Not found</h1>
      <p className="mt-2 text-muted">{message}</p>
      <ButtonLink to="/" className="mt-6">
        Back to the library
      </ButtonLink>
    </div>
  );
}
