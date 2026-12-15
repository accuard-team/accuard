import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeIntent } from '../src/index.ts';
import type { Hex } from '../src/index.ts';
import {
  ALICE,
  ATTACKER,
  AGENT,
  MAX_UINT,
  PERMIT2,
  ROUTER,
  UNKNOWN_CONTRACT,
  USDC,
  FAKE_TOKEN,
  data,
} from './helpers.ts';

const decode = (to: `0x${string}` | null, calldata: Hex, value = 0n) =>
  decodeIntent({ to, value, data: calldata });

test('decodes a native transfer', () => {
  assert.deepEqual(decode(ALICE, '0x', 5n), { kind: 'native-transfer', to: ALICE, amount: 5n });
});

test('decodes contract creation', () => {
  assert.deepEqual(decode(null, '0x6080'), { kind: 'contract-creation' });
});

test('decodes ERC-20 transfer', () => {
  assert.deepEqual(decode(USDC, data.transfer(ALICE, 42n)), {
    kind: 'erc20-transfer',
    token: USDC,
    to: ALICE,
    amount: 42n,
  });
});

test('decodes ERC-20 approve, including the maximum amount', () => {
  assert.deepEqual(decode(USDC, data.approve(ROUTER, MAX_UINT)), {
    kind: 'erc20-approve',
    token: USDC,
    spender: ROUTER,
    amount: MAX_UINT,
    via: 'approve',
  });
});

test('decodes increaseAllowance as an approval', () => {
  const action = decode(USDC, data.increaseAllowance(ROUTER, 7n));
  assert.equal(action.kind, 'erc20-approve');
  assert.equal(action.kind === 'erc20-approve' && action.via, 'increaseAllowance');
});

test('decodes transferFrom', () => {
  assert.deepEqual(decode(USDC, data.transferFrom(AGENT, ATTACKER, 9n)), {
    kind: 'erc20-transfer-from',
    token: USDC,
    from: AGENT,
    to: ATTACKER,
    amount: 9n,
  });
});

test('decodes setApprovalForAll', () => {
  assert.deepEqual(decode(USDC, data.setApprovalForAll(ATTACKER, true)), {
    kind: 'approval-for-all',
    token: USDC,
    operator: ATTACKER,
    approved: true,
  });
});

test('decodes a Permit2 approve and reports the inner token, not the Permit2 contract', () => {
  assert.deepEqual(decode(PERMIT2, data.permit2Approve(USDC, ROUTER, 11n)), {
    kind: 'erc20-approve',
    token: USDC,
    spender: ROUTER,
    amount: 11n,
    via: 'permit2',
  });
});

test('decodes a V2-style swap', () => {
  const action = decode(ROUTER, data.swapV2(500n, [USDC, FAKE_TOKEN], AGENT));
  assert.equal(action.kind, 'swap');
  if (action.kind !== 'swap') return;
  assert.equal(action.tokenIn, USDC);
  assert.equal(action.tokenOut, FAKE_TOKEN);
  assert.equal(action.amountIn, 500n);
  assert.equal(action.recipient, AGENT);
  assert.equal(action.opaque, false);
});

test('decodes a V3-style exactInputSingle swap', () => {
  const action = decode(ROUTER, data.swapV3(USDC, FAKE_TOKEN, 600n, ATTACKER));
  assert.equal(action.kind, 'swap');
  if (action.kind !== 'swap') return;
  assert.equal(action.amountIn, 600n);
  assert.equal(action.recipient, ATTACKER);
});

test('marks a Universal Router call as opaque', () => {
  const action = decode(ROUTER, data.universalRouter());
  assert.equal(action.kind, 'swap');
  assert.equal(action.kind === 'swap' && action.opaque, true);
  assert.equal(action.kind === 'swap' && action.amountIn, null);
});

test('an unknown selector is an unknown call', () => {
  const action = decode(UNKNOWN_CONTRACT, data.claimReward());
  assert.equal(action.kind, 'unknown-call');
});

test('calldata shorter than a selector is an unknown call', () => {
  const action = decode(UNKNOWN_CONTRACT, '0x1234');
  assert.equal(action.kind, 'unknown-call');
  assert.equal(action.kind === 'unknown-call' && action.selector, null);
});

test('a transfer with trailing bytes is refused as malformed', () => {
  const action = decode(USDC, `${data.transfer(ALICE, 1n)}deadbeef`);
  assert.equal(action.kind, 'unknown-call');
});

test('a truncated transfer is refused as malformed', () => {
  const action = decode(USDC, data.transfer(ALICE, 1n).slice(0, -2) as Hex);
  assert.equal(action.kind, 'unknown-call');
});

test('an address with dirty upper bits is refused as malformed', () => {
  const clean = data.transfer(ALICE, 1n);
  // Set the first byte of the address word (normally zero padding) to 0xff.
  const dirty = `${clean.slice(0, 10)}ff${clean.slice(12)}` as Hex;
  assert.equal(decode(USDC, dirty).kind, 'unknown-call');
});
