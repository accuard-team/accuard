import { Nav } from '@/components/Nav';

export default function NotFound() {
  return (
    <>
      <Nav />
      <main id="main">
        <section data-ground="night" aria-labelledby="nf-title">
          <div className="wrap">
            <h1 id="nf-title">This page does not exist</h1>
            <p className="lead" style={{ marginTop: 24 }}>
              The address may be mistyped, or the page may have moved.
            </p>
            <p style={{ marginTop: 32 }}>
              <a href="/" className="btn btn--primary">
                Go to the home page
              </a>
            </p>
          </div>
        </section>
      </main>
    </>
  );
}
