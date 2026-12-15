import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="max-w-xl space-y-3">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p>
        <Link href="/" className="underline">
          Back to the home page
        </Link>
      </p>
    </div>
  );
}
