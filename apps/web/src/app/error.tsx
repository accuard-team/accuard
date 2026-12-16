'use client';

/** Shown instead of a crashed page. Never shows the error's message or stack. */
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section data-ground="night" className="band band--head">
      <div role="alert" className="wrap grid gap-6">
        <h1>Something went wrong</h1>
        <p className="lead">The page could not be shown. Nothing was signed or sent.</p>
        <p>
          <button type="button" onClick={reset} className="btn btn--primary">
            Try again
          </button>
        </p>
      </div>
    </section>
  );
}
