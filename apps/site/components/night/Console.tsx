'use client';

import { Count } from '@/components/night/motion';
import { Logo } from '@/components/Logo';
import { figures } from '@/components/Proof';
import {
  approvalCard,
  approvalFlow,
  auditLog,
  auditLogMeta,
  brand,
  checks,
  decoderCount,
  outcomes,
  verdictLabel,
  type Verdict,
} from '@/lib/content';

/**
 * The product, drawn as a console. Every figure and row in it is the site's own data: the
 * policy demo's cases (lib/content.ts) and the last public test run (lib/public-check.json).
 */
export type View = 'overview' | 'log' | 'approval';

const side = ['Overview', 'Scan', 'Check', 'Approvals', 'Benchmark'];
const at: Record<View, string> = { overview: 'Overview', log: 'Check', approval: 'Approvals' };
const tone: Record<Verdict, string> = { allow: 'ok', needs_approval: 'hold', block: 'no' };
const count = (v: Verdict) => auditLog.filter((e) => e.verdict === v).length;
const most = Math.max(...auditLog.map((e) => e.reasons.length));
const short: Record<(typeof checks)[number]['name'], string> = {
  Scanner: `${decoderCount} encodings`,
  Provenance: 'Source tracked',
  Simulation: 'Run twice',
  Policy: 'Deny by default',
};

const tileName = (label: string) =>
  /tests/.test(label) ? 'Live tests' : /benchmark/.test(label) ? 'Benchmark' : /median/.test(label) ? 'Median answer' : 'Encodings';

function Tile({ label, children, note, mood }: { label: string; children: React.ReactNode; note: string; mood?: string }) {
  return (
    <div className="n-tile">
      <p className="n-tile__label">{label}</p>
      <p className="n-tile__value">{children}</p>
      <p className="n-tile__note" data-mood={mood}>
        {note}
      </p>
    </div>
  );
}

function Rows({ limit }: { limit?: number }) {
  return (
    <div className="n-rows">
      {auditLog.slice(0, limit).map((e) => (
        <div key={e.id} className="n-row">
          <span className="n-row__title">{e.title}</span>
          <code className="n-row__rule">{e.reasons[0]!.rule}</code>
          <span className="n-row__asks">{e.asks}</span>
          <span className="n-chip" data-tone={tone[e.verdict]}>
            {verdictLabel[e.verdict]}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Console({ view = 'overview' }: { view?: View }) {
  return (
    <div className="n-console">
      <aside className="n-console__side">
        <p className="n-console__brand">
          <Logo size={18} />
          {brand.name}
        </p>
        <ul>
          {side.map((s) => (
            <li key={s} data-on={s === at[view] || undefined}>
              <i aria-hidden="true" />
              {s}
            </li>
          ))}
        </ul>
        <p className="n-console__who">Policy demo</p>
      </aside>

      <div className="n-console__main">
        <div className="n-console__bar">
          <span>{auditLogMeta}</span>
          <b>Docs</b>
        </div>

        {view === 'overview' && (
          <>
            <h4>Overview</h4>
            <div className="n-tiles">
              {figures.map((f) => (
                <Tile key={f.label} label={tileName(f.label)} note={f.label} mood="ok">
                  <Count to={f.value} />
                  {f.unit}
                </Tile>
              ))}
            </div>
            <div className="n-two">
              <div className="n-card">
                <div className="n-card__head">
                  <h5>Rules fired, case by case</h5>
                  <span>{auditLog.length} demo cases</span>
                </div>
                <div className="n-bars">
                  {auditLog.map((e, i) => (
                    <div key={e.id} className="n-bar" data-tone={tone[e.verdict]} title={e.title}>
                      <i style={{ height: `${28 + (e.reasons.length / most) * 72}%`, animationDelay: `${i * 70}ms` }} />
                      <span>{i + 1}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="n-card">
                <div className="n-card__head">
                  <h5>Four checks</h5>
                  <span>Every transaction</span>
                </div>
                <dl className="n-list">
                  {checks.map((c) => (
                    <div key={c.name}>
                      <dt>{c.name}</dt>
                      <dd>{short[c.name]}</dd>
                    </div>
                  ))}
                  <div>
                    <dt>Verdicts</dt>
                    <dd>{outcomes.map((o) => verdictLabel[o.verdict]).join(' · ')}</dd>
                  </div>
                </dl>
              </div>
            </div>
            <div className="n-card">
              <div className="n-card__head">
                <h5>Recent decisions</h5>
                <span>Policy demo</span>
              </div>
              <Rows limit={3} />
            </div>
          </>
        )}

        {view === 'log' && (
          <>
            <h4>Decisions</h4>
            <div className="n-tiles">
              <Tile label="Cases" note="in the policy demo">
                <Count to={auditLog.length} />
              </Tile>
              <Tile label={verdictLabel.allow} note={outcomes[0]!.then} mood="ok">
                <Count to={count('allow')} />
              </Tile>
              <Tile label={verdictLabel.needs_approval} note={outcomes[1]!.then} mood="hold">
                <Count to={count('needs_approval')} />
              </Tile>
              <Tile label={verdictLabel.block} note={outcomes[2]!.then} mood="no">
                <Count to={count('block')} />
              </Tile>
            </div>
            <div className="n-card">
              <div className="n-card__head">
                <h5>Every decision</h5>
                <span>{auditLogMeta}</span>
              </div>
              <Rows limit={7} />
            </div>
          </>
        )}

        {view === 'approval' && (
          <>
            <h4>Approvals</h4>
            <div className="n-tiles n-tiles--3">
              <Tile label="Agent says" note="what it claimed">
                {approvalCard.says}
              </Tile>
              <Tile label="On the fork" note={approvalCard.to} mood="no">
                {approvalCard.happens}
              </Tile>
              <Tile label="Rule" note={verdictLabel.needs_approval} mood="hold">
                <code>{approvalFlow.rule}</code>
              </Tile>
            </div>
            <div className="n-two">
              <div className="n-card">
                <div className="n-card__head">
                  <h5>Why it was held</h5>
                  <span>{verdictLabel.needs_approval}</span>
                </div>
                <p className="n-say">{approvalFlow.reason}</p>
                <dl className="n-list">
                  <div>
                    <dt>Approve</dt>
                    <dd>{approvalFlow.approved}</dd>
                  </div>
                  <div>
                    <dt>Reject</dt>
                    <dd>{approvalFlow.rejected}</dd>
                  </div>
                </dl>
              </div>
              <div className="n-card">
                <div className="n-card__head">
                  <h5>What each verdict does</h5>
                  <span>Three outcomes</span>
                </div>
                <dl className="n-list">
                  {outcomes.map((o) => (
                    <div key={o.verdict}>
                      <dt>
                        <span className="n-chip" data-tone={tone[o.verdict]}>
                          {verdictLabel[o.verdict]}
                        </span>
                      </dt>
                      <dd>{o.then}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
