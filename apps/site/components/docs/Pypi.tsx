import { Code } from './Code';

/** The Python package: a link to its PyPI page and the command that installs it. */
export function PypiPackage() {
  return (
    <section className="docs-npm" aria-label="accuard on PyPI">
      <div className="docs-npm__head">
        <a className="docs-npm__link" href="https://pypi.org/project/accuard/" rel="noopener">
          <span>accuard on PyPI</span>
        </a>
        <span className="docs-npm__meta">Apache-2.0 · Python 3.9+</span>
      </div>
      <Code title="Install">{`pip install accuard`}</Code>
    </section>
  );
}
