import { quick } from '@/lib/content';

/**
 * Three ways in, each a tall card with the real command or call inside it. The commands are
 * the documented ones (docs: MCP, SDK, Python).
 */
const ways = [
  {
    tone: 'deep',
    name: 'Claude Code, Codex, Cursor',
    say: 'One MCP server. The agent gets send, and never the key',
    href: '/docs/mcp',
    lines: [
      ['$', 'claude mcp add accuard \\'],
      ['', '  --env ACCUARD_URL=… \\'],
      ['', '  --env ACCUARD_KEY=ac_agt_… \\'],
      ['', '  -- npx -y @accuard/mcp'],
    ],
  },
  {
    tone: 'light',
    name: 'TypeScript SDK',
    say: 'In your agent’s process: read, check, send. Only an allow is signed',
    href: '/docs/sdk',
    lines: [
      ['$', quick.install],
      ['', 'await accuard.read(text, source);'],
      ['', 'await accuard.send(intent);'],
      ['→', 'sent · needs_approval · blocked'],
    ],
  },
  {
    tone: 'paper',
    name: 'Python',
    say: 'A command and a client. Your script holds only an agent key',
    href: '/python',
    lines: [
      ['$', 'pip install accuard'],
      ['$', 'accuard init'],
      ['$', 'accuard up'],
      ['$', 'accuard pending'],
    ],
  },
] as const;

export function Ship() {
  return (
    <section className="x-ship" data-ground="night" aria-labelledby="ship-title">
      <div className="x-light x-light--side" aria-hidden="true">
        <span />
      </div>
      <div className="wrap">
        <h2 id="ship-title">Built for how your agent runs</h2>
        <p className="x-sub">
          The same firewall, installed from
          <br />
          wherever your agent lives
        </p>
        <ul className="x-ways">
          {ways.map((w) => (
            <li key={w.name} data-tone={w.tone}>
              <a href={w.href}>
                <div className="x-term">
                  {w.lines.map(([mark, text], i) => (
                    <p key={i}>
                      <span aria-hidden="true">{mark}</span>
                      {text}
                    </p>
                  ))}
                </div>
                <h3>{w.name}</h3>
                <p>{w.say}</p>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
