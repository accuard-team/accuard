import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applicationUrl,
  contractAddresses,
  problemsWith,
  proofFile,
  proofLocation,
  slugOf,
} from '../../src/lib/project-apply.ts';
import type { ProjectApplication } from '../../src/lib/project-apply.ts';

const POOL = '0x1111111111111111111111111111111111111111';
const good: ProjectApplication = {
  name: 'Example Staking',
  slug: 'example-staking',
  category: 'other',
  website: 'https://staking.example/app',
  description: 'Stake tokens and earn.',
  security: 'security@staking.example',
  contracts: `${POOL} | Staking pool\nstake(uint256 amount) | Stake tokens.`,
};

test('a complete application has no problems and fills the registry form', () => {
  assert.deepEqual(problemsWith(good), []);
  const url = new URL(applicationUrl(good));
  assert.equal(
    url.origin + url.pathname,
    'https://github.com/accuard-team/accuard-registry/issues/new',
  );
  assert.equal(url.searchParams.get('template'), 'apply.yml');
  assert.equal(url.searchParams.get('slug'), 'example-staking');
  assert.equal(url.searchParams.get('category'), 'other');
  // The registry form has no chain question: every listing is for chain 4663.
  assert.equal(url.searchParams.has('chain'), false);
  assert.equal(url.searchParams.get('contracts'), good.contracts);
});

test('the proof file names the slug, the chain and every contract', () => {
  assert.deepEqual(JSON.parse(proofFile(good)), {
    projects: [{ slug: 'example-staking', chainId: 4663, contracts: [POOL] }],
  });
  assert.equal(proofLocation(good.website), 'https://staking.example/.well-known/accuard.json');
  assert.equal(proofLocation('http://staking.example'), null);
  assert.equal(proofLocation('nonsense'), null);
});

test('each missing or malformed field is named', () => {
  const cases: [Partial<ProjectApplication>, RegExp][] = [
    [{ name: 'Uniswаp' }, /name/], // Cyrillic а
    [{ slug: 'Bad Slug' }, /slug/],
    [{ category: '' }, /category/],
    [{ website: 'http://staking.example' }, /https/],
    [{ description: '' }, /description/],
    [{ security: ' ' }, /security contact/],
    [{ contracts: '' }, /at least one contract/],
    [{ contracts: 'stake(uint256) | Stake.' }, /at least one contract/],
    [{ contracts: `0x1234 | Pool` }, /at least one contract/],
    [{ contracts: `${POOL} | Pool\nstake(uint256)` }, /needs a bar/],
    [{ contracts: `stake(uint256) | x\n${POOL} | Pool` }, /first contract line/],
  ];
  for (const [change, expected] of cases) {
    const problems = problemsWith({ ...good, ...change });
    assert.ok(
      problems.some((p) => expected.test(p)),
      `${JSON.stringify(change)} gave ${JSON.stringify(problems)}`,
    );
  }
});

test('a slug is suggested from the name, and addresses are read from the contracts field', () => {
  assert.equal(slugOf('  Example Staking!  v2 '), 'example-staking-v2');
  assert.deepEqual(contractAddresses(`${POOL} | a\nfoo() | b\n\n0xnope | c`), [POOL]);
});
