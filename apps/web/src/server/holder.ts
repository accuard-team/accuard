import 'server-only';
import { randomBytes } from 'node:crypto';
import {
  createPublicClient,
  fallback,
  formatUnits,
  getAddress,
  http,
  isAddress,
  parseAbi,
  parseUnits,
} from 'viem';
import type { Address, Hex } from 'viem';
import { intFromEnv } from './config.ts';

/*
 * Holder access. A visitor proves they control a wallet by signing a one-time message, and the
 * server reads that wallet's ACRD balance from Robinhood Chain. Nothing is paid and nothing is
 * approved: the signature is over plain text, and the only chain calls are reads.
 *
 * Being a holder never changes a verdict. It only changes how much of the hosted app a
 * workspace may use, and which extras it gets.
 */

export interface TokenConfig {
  symbol: string;
  address: Address;
  chainId: number;
  chainName: string;
  decimals: number;
  /** Where the chain is read: the first that answers, in this order. */
  rpcUrls: string[];
  /** The least a wallet must hold, in the token's smallest unit. */
  minBalance: bigint;
}

/** The ACRD token on Robinhood Chain. */
const DEFAULT_TOKEN = '0x11a467d7e1a7d101ad25e42ca92239dc1878d01a';
const DEFAULT_RPC = 'https://rpc.mainnet.chain.robinhood.com';
const DECIMALS = 18;

export function tokenConfig(env: NodeJS.ProcessEnv = process.env): TokenConfig {
  const address = env['ACCUARD_WEB_TOKEN_ADDRESS'] || DEFAULT_TOKEN;
  if (!isAddress(address)) throw new Error('ACCUARD_WEB_TOKEN_ADDRESS must be an address');
  // One URL or several, separated by commas. The public RPC limits how often it may be asked,
  // so it is only ever the last one tried.
  const given = (env['ACCUARD_WEB_TOKEN_RPC'] ?? '')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean);
  for (const url of given) {
    if (!URL.canParse(url)) throw new Error('ACCUARD_WEB_TOKEN_RPC must be a URL');
    if (!/^https:\/\//.test(url) && env['NODE_ENV'] === 'production') {
      throw new Error('ACCUARD_WEB_TOKEN_RPC must be an https URL');
    }
  }
  const rpcUrls = [...new Set([...given, DEFAULT_RPC])];
  // Whole tokens. The default is one hundred-thousandth of the supply of one billion.
  const min = intFromEnv(env, 'ACCUARD_WEB_HOLDER_MIN', 10_000, 1, 1_000_000_000);
  return {
    symbol: 'ACRD',
    address: getAddress(address),
    chainId: 4663,
    chainName: 'Robinhood Chain',
    decimals: DECIMALS,
    rpcUrls,
    minBalance: parseUnits(String(min), DECIMALS),
  };
}

/** The two things the server asks the chain. Tests pass their own. */
export interface ChainReader {
  balanceOf(owner: Address): Promise<bigint>;
  /** True when `signature` over `message` is the owner's: an account's, or a contract wallet's. */
  signed(owner: Address, message: string, signature: Hex): Promise<boolean>;
}

const ERC20 = parseAbi(['function balanceOf(address) view returns (uint256)']);

export function rpcReader(token: TokenConfig): ChainReader {
  const client = createPublicClient({
    // In order, not by speed: a refusal or a timeout from one moves on to the next.
    transport: fallback(
      token.rpcUrls.map((url) => http(url, { timeout: 10_000, retryCount: 1 })),
      // Each RPC retries once itself; going round the whole list again only adds delay.
      { rank: false, retryCount: 0 },
    ),
  });
  return {
    balanceOf: (owner) =>
      client.readContract({
        address: token.address,
        abi: ERC20,
        functionName: 'balanceOf',
        args: [owner],
      }),
    signed: (owner, message, signature) =>
      client.verifyMessage({ address: owner, message, signature }),
  };
}

export interface Challenge {
  address: Address;
  message: string;
  expires: number;
}

export interface Holder {
  address: Address;
  balance: bigint;
  /** When the balance was last read from the chain. */
  checkedAt: number;
  since: number;
}

/** What a workspace carries for holder access. */
export interface HolderSlot {
  challenge: Challenge | null;
  holder: Holder | null;
  /** A balance re-read in flight, so two requests do not start two. */
  refreshing: boolean;
}

export const emptySlot = (): HolderSlot => ({ challenge: null, holder: null, refreshing: false });

export class HolderError extends Error {
  readonly code: 'NO_CHALLENGE' | 'EXPIRED' | 'BAD_SIGNATURE' | 'TOO_LITTLE' | 'CHAIN';
  readonly balance: bigint | undefined;
  constructor(code: HolderError['code'], message: string, balance?: bigint) {
    super(message);
    this.name = 'HolderError';
    this.code = code;
    this.balance = balance;
  }
}

const CHALLENGE_MS = 5 * 60_000;
/** A holder's balance is read again after this long, the next time the workspace is used. */
const RECHECK_MS = 10 * 60_000;
/** If the chain cannot be read, a holder keeps the status this long after the last good read. */
const GRACE_MS = 60 * 60_000;

export class Holders {
  readonly token: TokenConfig;
  readonly #chain: ChainReader;
  readonly #clock: () => number;

  constructor(token: TokenConfig, chain: ChainReader, clock: () => number = Date.now) {
    this.token = token;
    this.#chain = chain;
    this.#clock = clock;
  }

  /** The words a whole balance is shown in: "12,500 ACRD". */
  amount(units: bigint): string {
    const whole = formatUnits(units, this.token.decimals).split('.')[0]!;
    return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')} ${this.token.symbol}`;
  }

  /** A one-time message for the wallet to sign. It names the site, the wallet and the chain. */
  challenge(slot: HolderSlot, address: Address, host: string): Challenge {
    const now = this.#clock();
    const nonce = randomBytes(16).toString('hex');
    const message = [
      `${host} asks you to show that this wallet holds ${this.token.symbol}.`,
      '',
      `Wallet: ${address}`,
      `Chain: ${this.token.chainName} (${this.token.chainId})`,
      `Nonce: ${nonce}`,
      `Issued: ${new Date(now).toISOString()}`,
      '',
      'Signing this is free. It sends no transaction and approves nothing.',
    ].join('\n');
    slot.challenge = { address, message, expires: now + CHALLENGE_MS };
    return slot.challenge;
  }

  /** Check the signature and the balance. The challenge is used up either way. */
  async verify(slot: HolderSlot, address: Address, signature: Hex): Promise<Holder> {
    const challenge = slot.challenge;
    slot.challenge = null;
    const now = this.#clock();
    if (!challenge || challenge.address !== address) {
      throw new HolderError('NO_CHALLENGE', 'Ask for a new message to sign, then sign that one.');
    }
    if (now > challenge.expires) {
      throw new HolderError('EXPIRED', 'That message has expired. Ask for a new one.');
    }
    let ok: boolean;
    let balance: bigint;
    try {
      ok = await this.#chain.signed(address, challenge.message, signature);
      if (!ok) throw new HolderError('BAD_SIGNATURE', 'That signature is not from this wallet.');
      balance = await this.#chain.balanceOf(address);
    } catch (error) {
      if (error instanceof HolderError) throw error;
      throw new HolderError('CHAIN', `Could not read ${this.token.chainName} just now. Try again.`);
    }
    if (balance < this.token.minBalance) {
      throw new HolderError(
        'TOO_LITTLE',
        `This wallet holds ${this.amount(balance)}. Holder access starts at ${this.amount(this.token.minBalance)}.`,
        balance,
      );
    }
    slot.holder = { address, balance, checkedAt: now, since: now };
    return slot.holder;
  }

  leave(slot: HolderSlot): void {
    slot.holder = null;
    slot.challenge = null;
  }

  /**
   * The workspace's holder, if it still counts. Never waits for the chain: a balance older than
   * ten minutes is read again in the background and takes effect on a later request.
   */
  current(slot: HolderSlot): Holder | null {
    const holder = slot.holder;
    if (!holder) return null;
    const age = this.#clock() - holder.checkedAt;
    if (age > GRACE_MS) {
      slot.holder = null;
      return null;
    }
    if (age > RECHECK_MS && !slot.refreshing) void this.refresh(slot);
    return holder;
  }

  /** Read the balance again. A wallet that sold below the minimum stops being a holder. */
  async refresh(slot: HolderSlot): Promise<void> {
    const holder = slot.holder;
    if (!holder || slot.refreshing) return;
    slot.refreshing = true;
    try {
      const balance = await this.#chain.balanceOf(holder.address);
      // The workspace may have left, or signed in as another wallet, while this was in flight.
      if (slot.holder !== holder) return;
      if (balance < this.token.minBalance) slot.holder = null;
      else slot.holder = { ...holder, balance, checkedAt: this.#clock() };
    } catch {
      // Keep the last good read; `current` drops it once the grace time has passed.
    } finally {
      slot.refreshing = false;
    }
  }
}
