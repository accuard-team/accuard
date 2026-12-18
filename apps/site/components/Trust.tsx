import { figures } from '@/components/Proof';
import { hero } from '@/lib/content';
import report from '@/lib/public-check.json';

/**
 * One sentence of proof, and where Accuard runs. The numbers are the ones the last public test
 * run produced (lib/public-check.json); the lists are the integrations the docs describe.
 */
const agents = ['Claude Code', 'Codex', 'Cursor', 'Vercel AI SDK'];
const runtimes = ['TypeScript', 'Python', 'HTTP API', 'MCP'];
const bench = figures.find((f) => /benchmark/.test(f.label));

export function Trust() {
  return (
    <section className="x-trust" data-ground="night" aria-labelledby="trust-title">
      <div className="wrap">
        <h2 id="trust-title" className="x-say">
          Passed{' '}
          <u>
            {report.passed} of {report.total}
          </u>{' '}
          live tests.{' '}
          <span>
            {bench ? `${bench.value} benchmark cases run, every must-catch attack caught. ` : ''}
            {hero.fact}
          </span>
        </h2>
        <div className="x-with">
          <div>
            <p>Agents:</p>
            <ul>
              {agents.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
          <div>
            <p>Runs from:</p>
            <ul>
              {runtimes.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
