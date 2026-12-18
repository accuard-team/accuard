import Link from 'next/link';

export default function NotFound() {
  return (
    <section data-ground="night" className="band band--head">
      <div className="wrap grid gap-6">
        <h1>Page not found</h1>
        <p>
          <Link href="/" className="btn btn--quiet">
            Back to the home page
          </Link>
        </p>
      </div>
    </section>
  );
}
