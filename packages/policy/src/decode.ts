import { decodeFunctionData, parseAbi, toFunctionSelector } from 'viem';
import type { Intent } from './schema.ts';
import type { Address, Hex, TokenId } from './util.ts';

/** What a transaction's calldata actually does, as far as it can be read without running it. */
export type Action =
  | { kind: 'native-transfer'; to: Address; amount: bigint }
  | { kind: 'erc20-transfer'; token: Address; to: Address; amount: bigint }
  | {
      kind: 'erc20-approve';
      token: Address;
      spender: Address;
      amount: bigint;
      via: 'approve' | 'increaseAllowance' | 'permit2';
    }
  | { kind: 'erc20-transfer-from'; token: Address; from: Address; to: Address; amount: bigint }
  | { kind: 'approval-for-all'; token: Address; operator: Address; approved: boolean }
  | {
      kind: 'swap';
      router: Address;
      selector: Hex;
      /** `null` when the router call is opaque and the value cannot be read from calldata. */
      tokenIn: TokenId | null;
      tokenOut: TokenId | null;
      amountIn: bigint | null;
      /** The least the swap may pay out; the worst price the agent accepts. `null` when opaque. */
      minOut: bigint | null;
      recipient: Address | null;
      opaque: boolean;
    }
  | { kind: 'contract-creation' }
  | {
      kind: 'unknown-call';
      target: Address;
      selector: Hex | null;
      note: string;
      /** A known selector with the wrong shape: a sign of an attack on the decoder. */
      malformed: boolean;
    };

export const SELECTORS = {
  transfer: toFunctionSelector('transfer(address,uint256)'),
  approve: toFunctionSelector('approve(address,uint256)'),
  transferFrom: toFunctionSelector('transferFrom(address,address,uint256)'),
  increaseAllowance: toFunctionSelector('increaseAllowance(address,uint256)'),
  setApprovalForAll: toFunctionSelector('setApprovalForAll(address,bool)'),
  permit2Approve: toFunctionSelector('approve(address,address,uint160,uint48)'),
} as const;

const swapAbi = parseAbi([
  'function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)',
  'function swapExactTokensForETH(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)',
  'function swapExactETHForTokens(uint256 amountOutMin, address[] path, address to, uint256 deadline) payable',
  'function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96) params) payable',
  'function execute(bytes commands, bytes[] inputs, uint256 deadline) payable',
  'function execute(bytes commands, bytes[] inputs) payable',
]);

const SWAP_SELECTORS = new Set<string>(swapAbi.map((fn) => toFunctionSelector(fn)));

/**
 * Split fixed-size calldata into 32-byte words. Returns `null` unless the length is exact:
 * missing or trailing bytes mean the call is not what its selector claims.
 */
function words(data: Hex, count: number): bigint[] | null {
  const body = data.slice(10);
  if (body.length !== count * 64) return null;
  const out: bigint[] = [];
  for (let i = 0; i < count; i++) out.push(BigInt(`0x${body.slice(i * 64, (i + 1) * 64)}`));
  return out;
}

/** An address word must have its top 12 bytes clear. Dirty bits are a known way to confuse decoders. */
function asAddress(word: bigint): Address | null {
  if (word >> 160n !== 0n) return null;
  return `0x${word.toString(16).padStart(40, '0')}`;
}

function lower(address: string): Address {
  return address.toLowerCase() as Address;
}

function malformed(target: Address, selector: Hex, name: string): Action {
  return {
    kind: 'unknown-call',
    target,
    selector,
    note: `calldata has the ${name} selector but the wrong shape`,
    malformed: true,
  };
}

function decodeSwap(router: Address, selector: Hex, data: Hex, value: bigint): Action {
  const base = { kind: 'swap', router, selector } as const;
  try {
    const decoded = decodeFunctionData({ abi: swapAbi, data });
    const args = decoded.args as readonly unknown[];
    switch (decoded.functionName) {
      case 'swapExactTokensForTokens':
      case 'swapExactTokensForETH': {
        const [amountIn, minOut, path, to] = args as [bigint, bigint, readonly string[], string];
        const first = path[0];
        const last = path[path.length - 1];
        if (path.length < 2 || first === undefined || last === undefined) break;
        return {
          ...base,
          tokenIn: lower(first),
          tokenOut: decoded.functionName === 'swapExactTokensForETH' ? 'native' : lower(last),
          amountIn,
          minOut,
          recipient: lower(to),
          opaque: false,
        };
      }
      case 'swapExactETHForTokens': {
        const [minOut, path, to] = args as [bigint, readonly string[], string];
        const last = path[path.length - 1];
        if (path.length < 2 || last === undefined) break;
        return {
          ...base,
          tokenIn: 'native',
          tokenOut: lower(last),
          amountIn: value,
          minOut,
          recipient: lower(to),
          opaque: false,
        };
      }
      case 'exactInputSingle': {
        const [params] = args as [
          {
            tokenIn: string;
            tokenOut: string;
            recipient: string;
            amountIn: bigint;
            amountOutMinimum: bigint;
          },
        ];
        return {
          ...base,
          tokenIn: lower(params.tokenIn),
          tokenOut: lower(params.tokenOut),
          amountIn: params.amountIn,
          minOut: params.amountOutMinimum,
          recipient: lower(params.recipient),
          opaque: false,
        };
      }
      case 'execute':
        // Universal Router: the real actions are packed inside `commands`. Not readable here.
        return {
          ...base,
          tokenIn: null,
          tokenOut: null,
          amountIn: null,
          minOut: null,
          recipient: null,
          opaque: true,
        };
    }
  } catch {
    // fall through to malformed
  }
  return malformed(router, selector, 'swap');
}

/** Read what an intent's calldata does. Never throws; anything unreadable becomes `unknown-call`. */
export function decodeIntent(intent: Pick<Intent, 'to' | 'value' | 'data'>): Action {
  const { to, value, data } = intent;
  if (to === null) return { kind: 'contract-creation' };
  if (data === '0x') return { kind: 'native-transfer', to, amount: value };
  if (data.length < 10) {
    return {
      kind: 'unknown-call',
      target: to,
      selector: null,
      note: 'calldata shorter than a selector',
      malformed: true,
    };
  }
  const selector = data.slice(0, 10) as Hex;

  switch (selector) {
    case SELECTORS.transfer: {
      const w = words(data, 2);
      const dst = w && asAddress(w[0]!);
      if (!w || !dst) return malformed(to, selector, 'transfer');
      return { kind: 'erc20-transfer', token: to, to: dst, amount: w[1]! };
    }
    case SELECTORS.approve:
    case SELECTORS.increaseAllowance: {
      const w = words(data, 2);
      const spender = w && asAddress(w[0]!);
      if (!w || !spender) return malformed(to, selector, 'approve');
      return {
        kind: 'erc20-approve',
        token: to,
        spender,
        amount: w[1]!,
        via: selector === SELECTORS.approve ? 'approve' : 'increaseAllowance',
      };
    }
    case SELECTORS.transferFrom: {
      const w = words(data, 3);
      const src = w && asAddress(w[0]!);
      const dst = w && asAddress(w[1]!);
      if (!w || !src || !dst) return malformed(to, selector, 'transferFrom');
      return { kind: 'erc20-transfer-from', token: to, from: src, to: dst, amount: w[2]! };
    }
    case SELECTORS.setApprovalForAll: {
      const w = words(data, 2);
      const operator = w && asAddress(w[0]!);
      if (!w || !operator || w[1]! > 1n) return malformed(to, selector, 'setApprovalForAll');
      return { kind: 'approval-for-all', token: to, operator, approved: w[1] === 1n };
    }
    case SELECTORS.permit2Approve: {
      const w = words(data, 4);
      const token = w && asAddress(w[0]!);
      const spender = w && asAddress(w[1]!);
      if (!w || !token || !spender || w[2]! >> 160n !== 0n || w[3]! >> 48n !== 0n) {
        return malformed(to, selector, 'Permit2 approve');
      }
      return { kind: 'erc20-approve', token, spender, amount: w[2]!, via: 'permit2' };
    }
  }

  if (SWAP_SELECTORS.has(selector)) return decodeSwap(to, selector, data, value);
  return {
    kind: 'unknown-call',
    target: to,
    selector,
    note: 'function selector not recognised',
    malformed: false,
  };
}
