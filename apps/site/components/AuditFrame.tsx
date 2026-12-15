'use client';

import { useState } from 'react';
import { Verdict } from '@/components/Verdict';
import { auditLog, auditLogMeta } from '@/lib/content';

/**
 * The product, on the first screen: the audit log of the policy demo. Every row is a real
 * decision; choosing one opens it and replays how it was reached.
 */
export function AuditFrame() {
  const [openId, setOpenId] = useState('lie');
  const [played, setPlayed] = useState(false);
  const entry = auditLog.find((e) => e.id === openId) ?? auditLog[0]!;

  return (
    <div className="frame" data-ui>
      <div className="frame__bar">
        <span>
          <strong>Audit log</strong> · demo policy
        </span>
        <Verdict v="allow" label={auditLogMeta} />
      </div>
      <div className="frame__body">
        <div className="log" role="listbox" aria-label="Decisions">
          {auditLog.map((e) => (
            <button
              key={e.id}
              type="button"
              role="option"
              aria-selected={e.id === entry.id}
              className="log__row"
              onClick={() => {
                setOpenId(e.id);
                setPlayed(true);
              }}
            >
              <Verdict v={e.verdict} label={false} />
              <span className="log__title">{e.title}</span>
              <span className="log__rule mono">{e.reasons[0]!.rule}</span>
            </button>
          ))}
        </div>

        <div
          className="open"
          key={entry.id}
          data-played={played ? '' : undefined}
          aria-live="polite"
        >
          <h3>{entry.title}</h3>
          <dl className="open__facts">
            {entry.says && (
              <>
                <dt>Agent says</dt>
                <dd>“{entry.says}”</dd>
              </>
            )}
            {entry.asks && (
              <>
                <dt>Transaction asks</dt>
                <dd className="mono">{entry.asks}</dd>
              </>
            )}
          </dl>
          <p className="open__verdict">
            <Verdict v={entry.verdict} />
          </p>
          <ul className="open__reasons">
            {entry.reasons.map((r, i) => (
              <li key={r.rule} style={{ ['--i' as string]: i }}>
                <span className="mono">{r.rule}</span>
                <span>{r.message}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
