import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { test } from 'node:test';
import {
  PolicyEngine,
  ProjectRegistry,
  RegistryError,
  SqliteStore,
  hashIntent,
  intentSchema,
  parsePolicy,
  registrySigningBytes,
} from '../src/index.ts';
import type { SimulationOk } from '../src/index.ts';
import {
  ALICE,
  CHAIN,
  STRANGER,
  UNKNOWN_CONTRACT,
  USDC,
  USDC_UNIT,
  basePolicy,
  codes,
  data,
  intent,
  sendUsdc,
} from './helpers.ts';

const NOW = 1_800_000_000_000;
const HASH = `0x${'ab'.repeat(32)}`;
const STAKE = data.stake(1n).slice(0, 10);

const keys = generateKeyPairSync('ed25519');
const PUBLIC = Buffer.from(keys.publicKey.export({ format: 'jwk' }).x!, 'base64url').toString(
  'hex',
);

function payload(project: Record<string, unknown> = {}, top: Record<string, unknown> = {}) {
  return {
    format: 'project-registry/1',
    chainId: CHAIN,
    sequence: 1,
    issuedAt: new Date(NOW - 86_400_000).toISOString(),
    expiresAt: new Date(NOW + 86_400_000).toISOString(),
    projects: [
      {
        slug: 'example-staking',
        name: 'Example Staking',
        category: 'other',
        website: 'https://staking.example',
        tier: 'reviewed',
        status: 'active',
        contracts: [
          {
            address: UNKNOWN_CONTRACT,
            label: 'Staking pool',
            codeHash: HASH,
            implementation: null,
            implementationCodeHash: null,
            functions: [
              { selector: STAKE, signature: 'stake(uint256)', description: 'Stake tokens.' },
            ],
          },
        ],
        ...project,
      },
    ],
    ...top,
  };
}

function signed(p: unknown, key = keys.privateKey, publicKey = PUBLIC) {
  return {
    payload: p,
    signatures: [
      {
        alg: 'ed25519',
        publicKey,
        signature: sign(null, registrySigningBytes(p), key).toString('hex'),
      },
    ],
  };
}

function engineWith(
  registry: unknown,
  projects: Record<string, unknown> = {},
  policy: Record<string, unknown> = {},
  clock = () => NOW,
) {
  return new PolicyEngine({
    policy: parsePolicy({
      ...basePolicy(),
      ...policy,
      projects: {
        enabled: true,
        registryKeys: [PUBLIC],
        minTier: 'reviewed',
        categories: [],
        projects: [],
        ...projects,
      },
    }),
    store: new SqliteStore(':memory:'),
    clock,
    projectRegistry: registry,
  });
}

const stake = () => intent({ to: UNKNOWN_CONTRACT, data: data.stake(1n) });

test('projects: a listed contract may be called through a declared function', () => {
  const d = engineWith(signed(payload())).evaluate(stake());
  assert.ok(!codes(d).includes('CONTRACT_NOT_ALLOWED'));
  assert.ok(!codes(d).includes('SELECTOR_NOT_LISTED'));
});

test('projects: off by default, and off means the listing counts for nothing', () => {
  const off = new PolicyEngine({
    policy: parsePolicy(basePolicy()),
    store: new SqliteStore(':memory:'),
    clock: () => NOW,
    projectRegistry: signed(payload()),
  });
  assert.equal(off.projectRegistry, null);
  assert.ok(codes(off.evaluate(stake())).includes('CONTRACT_NOT_ALLOWED'));
});

test('projects: a function the listing does not declare is blocked', () => {
  const d = engineWith(signed(payload())).evaluate(
    intent({ to: UNKNOWN_CONTRACT, data: data.claimReward() }),
  );
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('SELECTOR_NOT_LISTED'));
  assert.match(d.reasons.find((r) => r.code === 'SELECTOR_NOT_LISTED')!.message, /Example Staking/);
});

test('projects: a listing does not make the contract a trusted recipient', () => {
  const d = engineWith(signed(payload())).evaluate(
    intent({ to: USDC, data: data.transfer(UNKNOWN_CONTRACT, USDC_UNIT) }),
  );
  assert.equal(d.decision, 'block');
  assert.ok(codes(d).includes('ADDRESS_NOT_ALLOWED'));
});

test('projects: suspended, below the tier, or outside the filter is not allowed', () => {
  const cases: [Record<string, unknown>, Record<string, unknown>][] = [
    [{ status: 'suspended' }, {}],
    [{ tier: 'listed' }, {}],
    [{}, { categories: ['dex'] }],
    [{}, { projects: ['someone-else'] }],
  ];
  for (const [project, filter] of cases) {
    const d = engineWith(signed(payload(project)), filter).evaluate(stake());
    assert.ok(codes(d).includes('CONTRACT_NOT_ALLOWED'), JSON.stringify([project, filter]));
  }
  // The same listings pass once the owner's filter accepts them.
  const ok: [Record<string, unknown>, Record<string, unknown>][] = [
    [{ tier: 'listed' }, { minTier: 'listed' }],
    [{}, { categories: ['other'] }],
    [{}, { projects: ['example-staking'] }],
  ];
  for (const [project, filter] of ok) {
    const d = engineWith(signed(payload(project)), filter).evaluate(stake());
    assert.ok(!codes(d).includes('CONTRACT_NOT_ALLOWED'), JSON.stringify([project, filter]));
  }
});

test('projects: an expired snapshot fails closed and says so', () => {
  let now = NOW;
  const engine = engineWith(signed(payload()), {}, {}, () => now);
  assert.ok(!codes(engine.evaluate(stake())).includes('CONTRACT_NOT_ALLOWED'));
  now = NOW + 2 * 86_400_000;
  const d = engine.evaluate(stake());
  assert.equal(d.decision, 'block');
  assert.match(d.reasons.find((r) => r.code === 'CONTRACT_NOT_ALLOWED')!.message, /has expired/);
});

test('projects: the owner allowlist still wins over the registry', () => {
  const d = engineWith(
    signed(payload()),
    {},
    {
      contractAllowlist: {
        enabled: true,
        contracts: [{ address: UNKNOWN_CONTRACT, label: 'mine', selectors: ['0x12345678'] }],
      },
    },
  ).evaluate(stake());
  assert.ok(codes(d).includes('SELECTOR_NOT_ALLOWED'));
});

test('projects: a registry for another chain, or one nobody trusted signed, is refused', () => {
  assert.throws(() => engineWith(signed(payload({}, { chainId: 1 }))), RegistryError);
  const other = generateKeyPairSync('ed25519');
  const otherPublic = Buffer.from(
    other.publicKey.export({ format: 'jwk' }).x!,
    'base64url',
  ).toString('hex');
  assert.throws(
    () => engineWith(signed(payload(), other.privateKey, otherPublic)),
    /not signed by a trusted key/,
  );
  const tampered = signed(payload());
  (tampered.payload as { sequence: number }).sequence = 2;
  assert.throws(() => engineWith(tampered), /not signed by a trusted key/);
});

test('projects: the same contract or slug twice is refused', () => {
  const p = payload();
  p.projects.push({ ...p.projects[0]!, slug: 'copycat' });
  assert.throws(() => ProjectRegistry.load(signed(p), [PUBLIC]), /contract listed twice/);
  const q = payload();
  q.projects.push({
    ...q.projects[0]!,
    contracts: [{ ...q.projects[0]!.contracts[0]!, address: ALICE }],
  });
  assert.throws(() => ProjectRegistry.load(signed(q), [PUBLIC]), /project listed twice/);
});

test('projects: identify names a contract whatever its status', () => {
  const registry = ProjectRegistry.load(signed(payload({ status: 'suspended' })), [PUBLIC]);
  assert.equal(registry.identify(UNKNOWN_CONTRACT)?.project.name, 'Example Staking');
  assert.equal(registry.size, 1);
});

test('projects: a listed contract is a known callee in a simulation; an unlisted one is not', () => {
  const engine = engineWith(
    signed(payload()),
    {},
    {
      simulation: {
        enabled: true,
        onFailure: 'block',
        maxLossPercent: 100,
        unknownCallees: 'needs_approval',
        allowedCallees: [],
        resolvesUndetermined: true,
      },
    },
  );
  const raw = sendUsdc(ALICE, 1n);
  const simulation = (callees: SimulationOk['callees']): SimulationOk => ({
    status: 'ok',
    intentHash: hashIntent(intentSchema.parse(raw)),
    reverted: false,
    revertReason: null,
    blockNumber: 100n,
    gasUsed: 50_000n,
    native: { before: 10n ** 18n, after: 10n ** 18n - 1000n, gasCost: 1000n },
    tokens: [{ token: USDC, before: 1000n * USDC_UNIT, after: 999n * USDC_UNIT }],
    transfersOut: [{ token: USDC, to: ALICE, amount: USDC_UNIT }],
    transfersIn: [],
    nftTransfersOut: [],
    approvals: [],
    operatorApprovals: [],
    callees,
    durationMs: 5,
  });
  const listed = engine.evaluate(raw, { simulation: simulation([USDC, UNKNOWN_CONTRACT]) });
  assert.ok(!codes(listed).includes('UNKNOWN_CALLEE'));
  const unlisted = engine.evaluate(raw, { simulation: simulation([USDC, STRANGER]) });
  assert.deepEqual(codes(unlisted), ['UNKNOWN_CALLEE']);
});
