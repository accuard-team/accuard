import { brand } from '@/lib/content';

/*
 * The home page's step-by-step guides: how one payment goes through, and one guide for each way
 * to install. Every command, flag, variable and package name here comes from the packages
 * themselves (python/README.md and cli.py, apps/api/README.md and init.ts, the docs pages for the
 * SDK, MCP server and HTTP API, and integrations/diel-cloud/README.md and SKILL.md). Text in
 * backticks is set in the mono face.
 */

export type GuideCode = { title: string; code: string; term?: boolean };

export type GuideStep = {
  title: string;
  text: string;
  code?: GuideCode;
  /** Show the four checks under the text. */
  checks?: boolean;
  /** Show the three verdicts under the text. */
  verdicts?: boolean;
};

export type Guide = {
  /** The hash is `#guide-<id>`. */
  id: 'how' | 'python' | 'sdk' | 'mcp' | 'api' | 'diel';
  tab: string;
  /** A few words under the tab's name. */
  hint: string;
  title: string;
  lead: string;
  needs?: string[];
  steps: GuideStep[];
  /** The closing note: where to try it first. */
  last?: string;
  more: { href: string; label: string };
};

const testnetFirst =
  'Test it on testnet first: testnet ETH is free, and holds, blocks and approvals work there as they do on mainnet.';

export const guides: Guide[] = [
  {
    id: 'how',
    tab: 'How it works',
    hint: 'One payment, end to end',
    title: 'What happens to one payment',
    lead: `The agent keeps its brain; ${brand.name} keeps the key. Here is everything between “the agent wants to pay” and money moving.`,
    steps: [
      {
        title: 'The agent reads something',
        text: 'A reply on X, a web page, a tool’s output. It passes the text to Accuard with where it came from.',
        code: {
          title: 'agent.ts',
          code: `// All outside text goes through read.
await accuard.read(post, 'x.com/@someone');`,
        },
      },
      {
        title: 'The text is decoded and its addresses marked',
        text: 'Base64, Morse, Braille, hidden Unicode and a dozen more encodings are unwrapped first. Every address in the text becomes untrusted, and stays so until you list it or approve a payment to it. If the text reads as an attack, every payment waits for you for the next 10 minutes.',
      },
      {
        title: 'The agent asks for a payment',
        text: 'It describes the transaction: chain, recipient, value and calldata. Its reason, and any amount it names, are claims. They are checked against the calldata, never trusted.',
        code: {
          title: 'An intent',
          code: `{
  chainId: 46630,
  from: '0x…agent wallet',
  to: '0x…recipient',
  value: '1000000000000000',   // in wei, as a string
  data: '0x',
  reason: 'hosting bill',      // a claim
}`,
        },
      },
      {
        title: 'Four checks run',
        text: 'Each one stands alone, and the agent cannot talk any of them round. One block blocks.',
        checks: true,
      },
      {
        title: 'One verdict',
        text: 'Every rule has had its say. The strictest answer wins.',
        verdicts: true,
      },
      {
        title: 'You answer a hold',
        text: 'You see what the agent says beside what will really happen, worked out from the calldata and the simulation. Approving takes the owner key. The agent’s key cannot approve, so a hijacked agent cannot approve itself.',
        code: {
          title: 'Approval card',
          code: `Agent says:   Claim 12 USDC reward
Will happen:  Wallet LOSES 499 USDC (to 0xbad…)`,
        },
      },
      {
        title: 'Only then is it signed',
        text: 'Accuard signs exactly the fields it judged: chain, recipient, value and calldata. An approval lasts 10 minutes and works once.',
      },
      {
        title: 'Everything is written down',
        text: 'Every decision, approval and send goes into a hash-chained audit log. Change one entry and the chain no longer checks.',
      },
    ],
    more: { href: '/docs/how-it-works', label: 'How it works, in full' },
  },
  {
    id: 'python',
    tab: 'Python',
    hint: 'pip install accuard',
    title: 'Install for Python',
    lead: 'A command and a client. Your script holds only an agent key; the server that holds the wallet runs on your machine.',
    needs: [
      'Python 3.9 or later, for the client.',
      'Node 24 or later and Foundry (getfoundry.sh), on the machine that runs the server.',
      'At least 0.01 testnet ETH, from faucet.testnet.chain.robinhood.com.',
    ],
    steps: [
      {
        title: 'Install',
        text: 'The client has no dependencies.',
        code: { title: 'Terminal', term: true, code: 'pip install accuard' },
      },
      {
        title: 'Make a wallet and start the server',
        text: '`init` makes a testnet wallet, a cautious policy and two keys in `~/.accuard/testnet`: `agent.env` for the agent and `owner.env` for you. The first time, it also installs the server, which takes about 20 seconds.',
        code: {
          title: 'Your terminal',
          term: true,
          code: `accuard init   # wallet, policy, keys
accuard up     # leave it running`,
        },
      },
      {
        title: 'Fund the wallet',
        text: 'Send at least 0.01 testnet ETH to the address `init` printed; `status` shows the balance. With less, a 0.001 ETH payment is blocked: one payment may not take more than 25% of the wallet.',
        code: {
          title: 'Agent’s terminal',
          term: true,
          code: `source ~/.accuard/testnet/agent.env
accuard status`,
        },
      },
      {
        title: 'The agent pays',
        text: 'The address is new, so the payment waits for you, with a decision number.',
        code: {
          title: 'Agent’s terminal',
          term: true,
          code: `accuard send --to 0x… --value 0.001 --reason "hosting bill"`,
        },
      },
      {
        title: 'You answer',
        text: 'Use the number `send` printed; 12 is only an example.',
        code: {
          title: 'Your terminal',
          term: true,
          code: `source ~/.accuard/testnet/owner.env
accuard pending
accuard approve 12   # or: reject 12`,
        },
      },
      {
        title: 'The agent sends it',
        text: '`wait` waits for your answer, then sends. `accuard execute 12` sends at once. An approval lasts 10 minutes and works once.',
        code: { title: 'Agent’s terminal', term: true, code: 'accuard wait 12' },
      },
    ],
    last: `${testnetFirst} For mainnet: \`accuard init --network mainnet --real-funds\`, with limits of 0.001 ETH a payment and 0.003 ETH a day to start.`,
    more: { href: '/python', label: 'The Python page' },
  },
  {
    id: 'sdk',
    tab: 'TypeScript SDK',
    hint: '@accuard/sdk',
    title: 'Install the TypeScript SDK',
    lead: 'The firewall inside your agent’s process. The agent gets `send`, never the key.',
    needs: [
      'Node 24 or later.',
      'Foundry (getfoundry.sh), for the private copy of the chain that simulation runs on.',
      'Testnet ETH in the agent’s wallet.',
    ],
    steps: [
      {
        title: 'Install',
        text: 'The SDK, the simulator that starts the private chain copy, and viem.',
        code: {
          title: 'Terminal',
          term: true,
          code: 'npm install @accuard/sdk @accuard/simulator viem',
        },
      },
      {
        title: 'Write your policy',
        text: 'Start from the example: which tokens the agent may move, how much, and to whom. Set `agentAddress` to the agent’s wallet. Amounts are in the token’s smallest unit. With `"mode": "shadow"` it only logs what it would decide.',
        code: {
          title: 'Terminal',
          term: true,
          code: 'cp node_modules/@accuard/policy/policy.example.json policy.json',
        },
      },
      {
        title: 'Create it',
        text: 'Accuard holds the signer. The account must match the policy’s `agentAddress`.',
        code: {
          title: 'agent.ts',
          code: `import { Accuard } from '@accuard/sdk';
import { startAnvil } from '@accuard/simulator';
import { privateKeyToAccount } from 'viem/accounts';

const rpc = 'https://rpc.testnet.chain.robinhood.com';
const fork = await startAnvil({ forkUrl: rpc });

const accuard = await Accuard.create({
  policy: 'policy.json',
  store: 'accuard.db',
  rpcUrl: rpc,
  forkRpcUrl: fork.url,
  account: privateKeyToAccount(process.env.AGENT_KEY),
});`,
        },
      },
      {
        title: 'Read, then send',
        text: 'Pass all outside text through `read`. `send` judges the transaction and signs it only on allow.',
        code: {
          title: 'agent.ts',
          code: `await accuard.read(post, 'x.com/@someone');

const result = await accuard.send(intent);
// 'sent' | 'needs_approval' | 'blocked' | 'failed'`,
        },
      },
      {
        title: 'Answer holds, away from the agent',
        text: 'Wire approval to something only you can reach. Never give the agent a way to call `approve`. `sendApproved` sends once; a second call is refused.',
        code: {
          title: 'Owner side',
          code: `if (result.status === 'needs_approval') {
  // Show result.decision.card to the owner first.
  accuard.approve(result.seq, 'owner@telegram');
  await accuard.sendApproved(result.seq);
}`,
        },
      },
    ],
    last: testnetFirst,
    more: { href: '/docs/sdk', label: 'SDK reference' },
  },
  {
    id: 'mcp',
    tab: 'Claude Code · MCP',
    hint: '@accuard/mcp',
    title: 'Connect Claude Code, Codex or Cursor',
    lead: 'The firewall as an MCP server. The coding tool pays through its tools and gets no way to approve.',
    needs: [
      'Node 24 or later.',
      'An Accuard server where the wallet lives, such as `accuard up` or the HTTP API, and its agent key (`ac_agt_…`).',
    ],
    steps: [
      {
        title: 'Keep the wallet on the server',
        text: 'Coding tools can read files and environment variables on their machine. Give the tool only the server’s address and the agent key, from `agent.env`. Never the wallet key or the owner key: the MCP server refuses to start with an owner key.',
      },
      {
        title: 'Add the server',
        text: 'Codex takes the same command as `codex mcp add`. Cursor and Claude Desktop take it in `mcp.json`.',
        code: {
          title: 'Terminal',
          term: true,
          code: `claude mcp add accuard \\
  --env ACCUARD_URL=https://accuard.example.com \\
  --env ACCUARD_KEY=ac_agt_… \\
  -- npx -y @accuard/mcp`,
        },
      },
      {
        title: 'Check it works',
        text: 'This prints the version. Then run `/mcp` in Claude Code to see it connected.',
        code: { title: 'Terminal', term: true, code: 'npx -y @accuard/mcp --version' },
      },
      {
        title: 'Ask it to pay',
        text: 'The agent calls `send_transaction`. A held payment answers `waiting_for_owner` with a `seq`. You approve it with the owner key, and the agent calls `send_approved` within 10 minutes. It is sent once, exactly as approved.',
      },
    ],
    last: testnetFirst,
    more: { href: '/docs/mcp', label: 'MCP reference' },
  },
  {
    id: 'api',
    tab: 'HTTP API',
    hint: '@accuard/api',
    title: 'Run the server, use it over HTTP',
    lead: 'For an agent in another process or another language. Separate keys for the agent and for you.',
    needs: [
      'Node 24 or later and Foundry (getfoundry.sh), on the server’s machine.',
      'At least 0.01 testnet ETH, from faucet.testnet.chain.robinhood.com.',
    ],
    steps: [
      {
        title: 'Make a wallet, a policy and keys',
        text: 'In a folder only you can read: `wallet.env` for the server, `agent.env` for the agent, `owner.env` for you.',
        code: {
          title: 'Terminal',
          term: true,
          code: 'npx -y -p @accuard/api accuard-api-init --dir ~/.accuard/testnet',
        },
      },
      {
        title: 'Start the server',
        text: 'It listens on `127.0.0.1:8787`. Put TLS in front of it before anyone reaches it over a network: keys travel in a header.',
        code: {
          title: 'Terminal',
          term: true,
          code: `set -a; . ~/.accuard/testnet/wallet.env; set +a
npx -y -p @accuard/api accuard-api ~/.accuard/testnet/config.json`,
        },
      },
      {
        title: 'The agent sends',
        text: 'Fund the wallet first. Big numbers travel as strings.',
        code: {
          title: 'Agent’s terminal',
          term: true,
          code: `source ~/.accuard/testnet/agent.env
curl -s "$ACCUARD_URL/v1/send" \\
  -H "Authorization: Bearer $ACCUARD_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"intent":{"chainId":46630,"from":"0x…","to":"0x…",
       "value":"1000000000000000","data":"0x"}}'`,
        },
      },
      {
        title: 'You approve',
        text: 'If the answer is `needs_approval`, approve its `seq` with the owner key. The agent’s key is refused here.',
        code: {
          title: 'Your terminal',
          term: true,
          code: `source ~/.accuard/testnet/owner.env
curl -s -X POST "$ACCUARD_URL/v1/approvals/42" \\
  -H "Authorization: Bearer $ACCUARD_OWNER_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"approved":true,"approver":"owner"}'`,
        },
      },
      {
        title: 'The agent executes it',
        text: 'Within 10 minutes. It is sent once.',
        code: {
          title: 'Agent’s terminal',
          term: true,
          code: `curl -s -X POST "$ACCUARD_URL/v1/execute/42" \\
  -H "Authorization: Bearer $ACCUARD_KEY"`,
        },
      },
    ],
    last: testnetFirst,
    more: { href: '/docs/http-api', label: 'HTTP API reference' },
  },
  {
    id: 'diel',
    tab: 'Diel Cloud',
    hint: 'The accuard-pay skill',
    title: 'Pay from a Diel Cloud run',
    lead: 'A skill pack. The run gets the agent key; your server keeps the wallet.',
    needs: [
      'A Diel Cloud fork on GitHub.',
      'An Accuard server the run can reach over https. Runs happen on GitHub’s machines, so `127.0.0.1` will not do.',
      'The `ACCUARD_URL` and `ACCUARD_KEY` from that server’s `agent.env`.',
    ],
    steps: [
      {
        title: 'Install the pack',
        text: 'In your fork. The skill is installed disabled and runs only when you start it.',
        code: {
          title: 'Terminal',
          term: true,
          code: 'bin/install-skill-pack accuard-team/accuard-diel-cloud',
        },
      },
      {
        title: 'Add two repository secrets',
        text: 'Paste each value when asked. Never add `owner.env` or `wallet.env`.',
        code: {
          title: 'Terminal',
          term: true,
          code: `gh secret set ACCUARD_URL
gh secret set ACCUARD_KEY`,
        },
      },
      {
        title: 'Let the run see them',
        text: 'Diel Cloud passes on only the secrets it lists. Add this right after the opening `{` of the `ALL_SECRETS` line in both `.github/workflows/diel-cloud.yml` and `.github/workflows/messages.yml`.',
        code: {
          title: 'ALL_SECRETS',
          term: true,
          code: `"ACCUARD_KEY":\${{ toJSON(secrets.ACCUARD_KEY) }},"ACCUARD_URL":\${{ toJSON(secrets.ACCUARD_URL) }},`,
        },
      },
      {
        title: 'Start a payment',
        text: 'One payment per run. With no task, it reports the wallet and what is waiting.',
        code: {
          title: 'Terminal',
          term: true,
          code: `gh workflow run diel-cloud.yml -f skill=accuard-pay \\
  -f var="0.001 ETH to 0x… for the hosting bill"`,
        },
      },
      {
        title: 'Approve, then run it again',
        text: 'A held payment ends the run, and the notification brings its decision number a minute or two later. Approve within 10 minutes, then start the skill with `decision <number>` within 10 minutes of approving. It sends exactly what you approved.',
        code: {
          title: 'Your terminal',
          term: true,
          code: `accuard approve 12
gh workflow run diel-cloud.yml -f skill=accuard-pay -f var="decision 12"`,
        },
      },
    ],
    last: `${testnetFirst} With \`EGRESS_MODE=enforce\`, put your server’s host on the run’s egress allowlist.`,
    more: {
      href: 'https://github.com/accuard-team/accuard-diel-cloud',
      label: 'The skill pack on GitHub',
    },
  },
];
