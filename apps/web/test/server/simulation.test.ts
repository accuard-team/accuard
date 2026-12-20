import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultPolicyText } from '../../src/server/defaultPolicy.ts';
import {
  DEFAULT_FORK_URL,
  FORK_CHAIN_ID,
  SimulationManager,
  redactor,
} from '../../src/server/simulation.ts';

const env = (vars: Record<string, string>) => vars as NodeJS.ProcessEnv;

describe('the fork', () => {
  it('copies Robinhood Chain, and a new workspace has a policy for that chain', () => {
    assert.equal(DEFAULT_FORK_URL, 'https://rpc.mainnet.chain.robinhood.com');
    assert.equal(FORK_CHAIN_ID, 4663);
    for (const available of [true, false]) {
      const policy = JSON.parse(defaultPolicyText(available)) as {
        chainIds: number[];
        simulation: { enabled: boolean };
      };
      assert.deepEqual(policy.chainIds, [4663]);
      assert.equal(policy.simulation.enabled, available);
    }
  });

  it('names only the host of the fork URL in what visitors read', () => {
    const manager = new SimulationManager(
      env({
        ACCUARD_WEB_SIMULATION: '1',
        ACCUARD_WEB_FORK_URL: 'https://chain.example/v2/s3cretKey_abcdef123456',
      }),
    );
    const { reason } = manager.status();
    assert.ok(!reason.includes('s3cretKey_abcdef123456'), reason);
  });
});

describe('redacting the fork URL', () => {
  const KEY = 's3cretKey_abcdef123456';

  it('takes a key in the path out of an error', () => {
    const redact = redactor(`https://chain.example/v2/${KEY}`);
    const text = `anvil exited with code 1: error sending request for url (https://chain.example/v2/${KEY}): 429`;
    const out = redact(text);
    assert.ok(!out.includes(KEY), out);
    assert.match(out, /429/);
  });

  it('takes the key out when it appears alone or in another form of the URL', () => {
    const redact = redactor(`https://chain.example/v2/${KEY}`);
    assert.ok(!redact(`key=${KEY}`).includes(KEY));
    assert.ok(!redact(`HTTP://CHAIN.EXAMPLE/v2/${KEY}/`).includes(KEY));
  });

  it('takes a key in the query, or in the user part, out', () => {
    assert.ok(!redactor(`https://chain.example/rpc?apikey=${KEY}`)(`?apikey=${KEY}`).includes(KEY));
    assert.ok(!redactor(`https://user:${KEY}@chain.example/`)(`as ${KEY}`).includes(KEY));
  });

  it('leaves a text without the URL as it is', () => {
    const redact = redactor('https://rpc.mainnet.chain.robinhood.com');
    assert.equal(redact('execution reverted: not enough'), 'execution reverted: not enough');
  });
});
