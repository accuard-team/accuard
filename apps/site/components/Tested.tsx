import report from '@/lib/public-check.json';
import { links } from '@/lib/content';

/**
 * The results of scripts/public-check.mjs: tests run from outside against the live app, the way a
 * visitor would use it. Rerun the script and rebuild to refresh them.
 */
const ranAt = new Date(report.ranAt);
const when = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
}).format(ranAt);
const host = new URL(report.target).host;
const allPassed = report.passed === report.total;

export function Tested() {
  return (
    <section id="tested" data-ground="paper" aria-labelledby="tested-title">
      <div className="wrap">
        <div className="section-head">
          <h2 id="tested-title">Tested in public</h2>
          <p className="lead">
            We ran {report.total} tests against the live app at {host}, from outside, the way you
            would use it: no access to the server, nothing mocked.
          </p>
        </div>

        <div className="tested__sum" data-ok={allPassed ? '' : undefined}>
          <p className="tested__score">
            <strong>
              {report.passed}/{report.total}
            </strong>{' '}
            passed
          </p>
          <p className="mute">
            Last run {when} UTC, in {Math.round(report.durationMs / 1000)} seconds.
          </p>
          {links.app && (
            <a href={links.app} className="btn btn--primary btn--sm">
              Try it yourself
            </a>
          )}
        </div>

        <div className="tested__groups">
          {report.groups.map((g) => {
            const ok = g.tests.filter((t) => t.ok).length;
            return (
              <details
                key={g.name}
                className="tested__group"
                data-ok={ok === g.tests.length ? '' : undefined}
              >
                <summary>
                  <span className="tested__count">
                    {ok}/{g.tests.length}
                  </span>
                  <span className="tested__name">{g.name}</span>
                  <span className="tested__more" aria-hidden="true" />
                </summary>
                <ul>
                  {g.tests.map((t) => (
                    <li key={t.name} data-ok={t.ok ? '' : undefined}>
                      <span className="tested__mark" aria-label={t.ok ? 'Passed' : 'Failed'}>
                        {t.ok ? '✓' : '✕'}
                      </span>
                      <span>
                        {t.name}
                        {t.note && <small className="mute">{t.note}</small>}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      </div>
    </section>
  );
}
