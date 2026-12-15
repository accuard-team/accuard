'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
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
  const list = useRef<HTMLDivElement>(null);

  // A listbox: arrows, Home and End move the selection, and the row follows the focus.
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const at = auditLog.findIndex((x) => x.id === entry.id);
    const to =
      e.key === 'ArrowDown'
        ? Math.min(auditLog.length - 1, at + 1)
        : e.key === 'ArrowUp'
          ? Math.max(0, at - 1)
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? auditLog.length - 1
              : -1;
    if (to < 0) return;
    e.preventDefault();
    setOpenId(auditLog[to]!.id);
    setPlayed(true);
    list.current?.querySelectorAll<HTMLButtonElement>('.log__row')[to]?.focus();
  }

  return (
    <div className="frame" data-ui>
      <div className="frame__bar">
        <span>
          <strong>Audit log</strong> · demo policy
        </span>
        <Verdict v="allow" label={auditLogMeta} />
      </div>
      <div className="frame__body">
        <div ref={list} className="log" role="listbox" aria-label="Decisions" onKeyDown={onKeyDown}>
          {auditLog.map((e) => (
            <button
              key={e.id}
              type="button"
              role="option"
              aria-selected={e.id === entry.id}
              tabIndex={e.id === entry.id ? 0 : -1}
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
