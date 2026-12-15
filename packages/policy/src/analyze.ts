import type { Action } from './decode.ts';
import type { Intent } from './schema.ts';
import type { Address, TokenId } from './util.ts';

/** An amount of one token that this transaction puts at risk. */
export interface Exposure {
  token: TokenId;
  amount: bigint;
  counterparty: Address;
  /** `simulated`: seen in the fork simulation but not visible in the calldata. */
  kind: 'transfer' | 'approval' | 'swap-in' | 'call-value' | 'simulated';
}

export interface Analysis {
  exposures: Exposure[];
  /** Every address that would receive funds or spending rights. Never includes the agent itself. */
  counterparties: Address[];
  /** ERC-20 (or NFT) contracts the transaction moves, approves or receives. */
  tokensTouched: Address[];
  /** Reasons the amount at risk cannot be known from calldata alone. */
  undetermined: Undetermined[];
  /** The token and amount the calldata is mainly about, for checking the agent's own description. */
  primary: { token: TokenId; amount: bigint } | null;
  /** Value that ends up with, or becomes spendable by, each address other than the agent. */
  flows: Flow[];
  /** Addresses given rights over an amount that cannot be bounded (e.g. operator approval). */
  unboundedTo: Address[];
}

/**
 * Something calldata cannot tell us. `resolvable` means a successful simulation shows what really
 * happens, so the limits can be applied to that instead.
 */
export interface Undetermined {
  why: string;
  resolvable: boolean;
}

export interface Flow {
  to: Address;
  token: TokenId;
  amount: bigint;
}

/** Turn a decoded action into the facts the rules need. Pure: no I/O, no policy. */
export function analyze(intent: Intent, action: Action): Analysis {
  const agent = intent.from;
  const exposures: Exposure[] = [];
  const counterparties = new Set<Address>();
  const tokens = new Set<Address>();
  const undetermined: Undetermined[] = [];
  const flows: Flow[] = [];
  const unboundedTo: Address[] = [];
  let primary: Analysis['primary'] = null;

  const addParty = (address: Address) => {
    if (address !== agent) counterparties.add(address);
  };

  // Native coin attached to the transaction is at risk whatever the calldata says.
  if (intent.value > 0n && intent.to !== null) {
    exposures.push({
      token: 'native',
      amount: intent.value,
      counterparty: intent.to,
      kind: action.kind === 'native-transfer' ? 'transfer' : 'call-value',
    });
    addParty(intent.to);
  }

  switch (action.kind) {
    case 'native-transfer':
      addParty(action.to);
      primary = { token: 'native', amount: action.amount };
      break;
    case 'erc20-transfer':
      tokens.add(action.token);
      addParty(action.to);
      exposures.push({
        token: action.token,
        amount: action.amount,
        counterparty: action.to,
        kind: 'transfer',
      });
      primary = { token: action.token, amount: action.amount };
      break;
    case 'erc20-approve':
      tokens.add(action.token);
      addParty(action.spender);
      exposures.push({
        token: action.token,
        amount: action.amount,
        counterparty: action.spender,
        kind: 'approval',
      });
      primary = { token: action.token, amount: action.amount };
      break;
    case 'erc20-transfer-from':
      tokens.add(action.token);
      addParty(action.to);
      // Only the agent's own balance counts as spend. Pulling from a third party costs it nothing.
      if (action.from === agent) {
        exposures.push({
          token: action.token,
          amount: action.amount,
          counterparty: action.to,
          kind: 'transfer',
        });
      }
      primary = { token: action.token, amount: action.amount };
      break;
    case 'approval-for-all':
      tokens.add(action.token);
      if (action.approved) {
        addParty(action.operator);
        if (action.operator !== agent) unboundedTo.push(action.operator);
        undetermined.push({
          why: 'operator approval covers every token in the collection',
          resolvable: false,
        });
      }
      break;
    case 'swap':
      if (action.tokenIn !== null && action.tokenIn !== 'native') tokens.add(action.tokenIn);
      if (action.tokenOut !== null && action.tokenOut !== 'native') tokens.add(action.tokenOut);
      if (action.recipient !== null) addParty(action.recipient);
      if (action.opaque || action.tokenIn === null || action.amountIn === null) {
        undetermined.push({
          why: 'router call packs its actions where calldata decoding cannot read them',
          resolvable: true,
        });
      } else {
        // Native input is already counted through `intent.value` above.
        if (action.tokenIn !== 'native') {
          exposures.push({
            token: action.tokenIn,
            amount: action.amountIn,
            counterparty: action.router,
            kind: 'swap-in',
          });
        }
        primary = { token: action.tokenIn, amount: action.amountIn };
        // A swap that pays out to someone else hands them the whole input's worth.
        if (action.recipient !== null && action.recipient !== agent) {
          flows.push({ to: action.recipient, token: action.tokenIn, amount: action.amountIn });
        }
      }
      break;
    case 'contract-creation':
      undetermined.push({ why: 'contract creation runs arbitrary code', resolvable: false });
      break;
    case 'unknown-call':
      undetermined.push({ why: action.note, resolvable: !action.malformed });
      break;
  }

  for (const e of exposures) {
    if (e.counterparty !== agent)
      flows.push({ to: e.counterparty, token: e.token, amount: e.amount });
  }

  return {
    exposures,
    counterparties: [...counterparties],
    tokensTouched: [...tokens],
    undetermined,
    primary,
    flows,
    unboundedTo,
  };
}

/** Add up exposures per token, so two movements of one token in one transaction count together. */
export function totalsByToken(exposures: Exposure[]): Map<TokenId, bigint> {
  const totals = new Map<TokenId, bigint>();
  for (const e of exposures) totals.set(e.token, (totals.get(e.token) ?? 0n) + e.amount);
  return totals;
}
