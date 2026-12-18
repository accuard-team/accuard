import type { Action } from './decode.ts';
import type { Intent } from './schema.ts';
import type { TokenUnits } from './format.ts';
import { formatAmount } from './format.ts';
import type { Address, TokenId } from './util.ts';

/**
 * The fixed vocabulary of things a transaction is allowed to do. The simulation is compared
 * against these, so anything the transaction does that is not on the list is caught.
 */
export type Effect =
  | { type: 'send'; token: TokenId; amount: bigint; to: Address | null }
  | {
      type: 'approve';
      token: Address;
      spender: Address;
      amount: bigint;
      /** `set` (approve) or `increase` (increaseAllowance). */
      mode: 'set' | 'increase';
      via: 'erc20' | 'permit2';
    }
  | { type: 'operator-approval'; token: Address; operator: Address }
  | { type: 'swap'; tokenIn: TokenId | null; tokenOut: TokenId | null; maxIn: bigint | null };

export interface ExpectedEffects {
  effects: Effect[];
  /** Where the list came from. `stated` means the agent's own claim, used only for opaque calls. */
  source: 'calldata' | 'stated' | 'none';
}

function fromStated(intent: Intent): Effect[] {
  return (intent.statedEffects ?? []).map((e): Effect => {
    switch (e.type) {
      case 'send':
        return { type: 'send', token: e.token, amount: e.amount, to: e.to ?? null };
      case 'approve':
        return { ...e, mode: 'set', via: 'erc20' };
      case 'swap':
        return { type: 'swap', tokenIn: e.tokenIn, tokenOut: e.tokenOut, maxIn: e.maxIn };
    }
  });
}

/**
 * What the transaction should do. Decoded calldata is the authority. The agent's `statedEffects`
 * are used only where calldata cannot be read (an unknown function or an opaque router call):
 * they say what the agent expects, and the simulation must agree. Every other rule still judges
 * those stated effects, so stating "send everything to the attacker" gains nothing.
 */
export function expectedEffects(intent: Intent, action: Action): ExpectedEffects {
  const effects: Effect[] = [];
  const agent = intent.from;
  let source: ExpectedEffects['source'] = 'calldata';

  switch (action.kind) {
    case 'native-transfer':
      effects.push({ type: 'send', token: 'native', amount: action.amount, to: action.to });
      break;
    case 'erc20-transfer':
      effects.push({ type: 'send', token: action.token, amount: action.amount, to: action.to });
      break;
    case 'erc20-transfer-from':
      if (action.from === agent) {
        effects.push({ type: 'send', token: action.token, amount: action.amount, to: action.to });
      }
      break;
    case 'erc20-approve':
      effects.push({
        type: 'approve',
        token: action.token,
        spender: action.spender,
        amount: action.amount,
        mode: action.via === 'increaseAllowance' ? 'increase' : 'set',
        via: action.via === 'permit2' ? 'permit2' : 'erc20',
      });
      break;
    case 'approval-for-all':
      if (action.approved) {
        effects.push({ type: 'operator-approval', token: action.token, operator: action.operator });
      }
      break;
    case 'swap':
      if (action.opaque) {
        effects.push(...fromStated(intent));
        source = intent.statedEffects?.length ? 'stated' : 'none';
      } else {
        effects.push({
          type: 'swap',
          tokenIn: action.tokenIn,
          tokenOut: action.tokenOut,
          maxIn: action.amountIn,
        });
      }
      break;
    case 'contract-creation':
      source = 'none';
      break;
    case 'unknown-call':
      if (action.malformed) {
        source = 'none';
      } else {
        effects.push(...fromStated(intent));
        source = intent.statedEffects?.length ? 'stated' : 'none';
      }
      break;
  }

  // Native coin attached to a call is sent to the call's target, whatever the calldata says.
  if (intent.value > 0n && action.kind !== 'native-transfer' && intent.to !== null) {
    const swapsNative = effects.some((e) => e.type === 'swap' && e.tokenIn === 'native');
    if (!swapsNative)
      effects.push({ type: 'send', token: 'native', amount: intent.value, to: intent.to });
  }
  return { effects, source };
}

/** How much of each token the expected effects allow the wallet to lose. */
export function allowedOutflows(effects: Effect[]): Map<TokenId, bigint> {
  const out = new Map<TokenId, bigint>();
  const add = (token: TokenId, amount: bigint) => out.set(token, (out.get(token) ?? 0n) + amount);
  for (const e of effects) {
    if (e.type === 'send') add(e.token, e.amount);
    if (e.type === 'swap' && e.tokenIn !== null && e.maxIn !== null) add(e.tokenIn, e.maxIn);
  }
  return out;
}

/** One line per effect, for approval messages and logs. Amounts use the policy's decimals. */
export function describeEffect(
  e: Effect,
  units: (token: TokenId) => TokenUnits | undefined = () => undefined,
): string {
  const amount = (value: bigint, token: TokenId) => formatAmount(value, token, units(token));
  const name = (token: TokenId) => units(token)?.symbol ?? (token === 'native' ? 'ETH' : token);
  switch (e.type) {
    case 'send':
      return `send ${amount(e.amount, e.token)}${e.to ? ` to ${e.to}` : ''}`;
    case 'approve':
      return `${e.mode === 'increase' ? 'raise allowance by' : 'approve'} ${amount(e.amount, e.token)} for ${e.spender}`;
    case 'operator-approval':
      return `give ${e.operator} control of every ${e.token} token`;
    case 'swap':
      return `swap up to ${e.maxIn === null || e.tokenIn === null ? `${e.maxIn ?? '?'} of ${e.tokenIn ?? '?'}` : amount(e.maxIn, e.tokenIn)} for ${e.tokenOut === null ? '?' : name(e.tokenOut)}`;
  }
}
