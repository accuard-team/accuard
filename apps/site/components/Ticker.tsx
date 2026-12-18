import { Verdict } from '@/components/Verdict';
import { auditLog } from '@/lib/content';

/** The policy demo's decisions, passing by. The second row is a copy that closes the loop. */
export function Ticker() {
  const row = (hidden: boolean) => (
    <ul className="ticker__row" aria-hidden={hidden || undefined}>
      {auditLog.map((e) => (
        <li key={e.id}>
          <Verdict v={e.verdict} />
          <span>{e.title}</span>
          <span className="mono">{e.reasons[0]!.rule}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="ticker" data-ground="night" role="group" aria-label="Decisions from the policy demo">
      {row(false)}
      {row(true)}
    </div>
  );
}
