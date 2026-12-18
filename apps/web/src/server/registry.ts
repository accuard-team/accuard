import 'server-only';
import { randomBytes } from 'node:crypto';
import type { Address, Hex } from 'viem';
import type { ChainReader, TokenConfig } from './holder.ts';

/*
 * The agent registry. An owner whose wallet holds the token lists an agent's address under a
 * name, by signing a message that names both. The list is public.
 *
 * What a listing shows: the owner's wallet signed for this agent, and that wallet holds the
 * minimum. What it does not show: how the agent is set up. Nothing here inspects the agent.
 */

export interface Listing {
  agent: Address;
  name: string;
  owner: Address;
  listedAt: number;
  /** What the owner signed, and the signature, so anyone can check the listing themselves. */
  message: string;
  signature: Hex;
}

export interface ListingChallenge {
  owner: Address;
  agent: Address;
  name: string;
  message: string;
  expires: number;
}

export type ListingStatus = 'listed' | 'lapsed' | 'checking';

export class RegistryError extends Error {
  readonly code:
    | 'NO_CHALLENGE'
    | 'EXPIRED'
    | 'BAD_SIGNATURE'
    | 'TAKEN'
    | 'TOO_MANY'
    | 'FULL'
    | 'NOT_FOUND'
    | 'NOT_YOURS'
    | 'CHAIN'
    | 'STARTING';
  constructor(code: RegistryError['code'], message: string) {
    super(message);
    this.name = 'RegistryError';
    this.code = code;
  }
}

/** Letters, digits and plain punctuation: a name cannot carry invisible or direction marks. */
export const LISTING_NAME = /^[\p{L}\p{N}][\p{L}\p{N} .,'&()_-]{0,59}$/u;

const CHALLENGE_MS = 5 * 60_000;
/** An owner's balance is read again after this long, the next time the list is shown. */
const RECHECK_MS = 10 * 60_000;
/** Balance reads started by one request for the list. */
const CHECKS_PER_REQUEST = 10;

export interface RegistryOptions {
  /** Most listings one wallet may hold. */
  maxPerOwner: number;
  maxListings: number;
  /**
   * True when something outside this process keeps the list (see the state endpoints). The
   * registry then refuses to answer until that copy has been loaded, so a restart can never
   * replace the kept list with an empty one.
   */
  kept: boolean;
}

interface Check {
  holds: boolean;
  at: number;
}

export class AgentRegistry {
  readonly options: RegistryOptions;
  readonly #token: TokenConfig;
  readonly #chain: ChainReader;
  readonly #clock: () => number;
  /** By agent address, lower case. Insertion order is listing order. */
  readonly #listings = new Map<string, Listing>();
  /** The last balance read for each owner, lower case. */
  readonly #checks = new Map<string, Check>();
  readonly #checking = new Set<string>();
  #ready: boolean;

  constructor(
    token: TokenConfig,
    chain: ChainReader,
    options: RegistryOptions,
    clock: () => number = Date.now,
  ) {
    this.#token = token;
    this.#chain = chain;
    this.options = options;
    this.#clock = clock;
    this.#ready = !options.kept;
  }

  get ready(): boolean {
    return this.#ready;
  }

  get size(): number {
    return this.#listings.size;
  }

  #requireReady(): void {
    if (!this.#ready) {
      throw new RegistryError('STARTING', 'The registry is starting. Try again in a moment.');
    }
  }

  /** A one-time message for the owner's wallet to sign. It names the agent and its name. */
  challenge(owner: Address, agent: Address, name: string, host: string): ListingChallenge {
    this.#requireReady();
    this.#room(owner, agent);
    const now = this.#clock();
    const message = [
      `${host} asks you to list an agent in the Accuard registry.`,
      '',
      `Agent: ${agent}`,
      `Name: ${name}`,
      `Owner wallet: ${owner}`,
      `Chain: ${this.#token.chainName} (${this.#token.chainId})`,
      `Nonce: ${randomBytes(16).toString('hex')}`,
      `Issued: ${new Date(now).toISOString()}`,
      '',
      'Signing this is free. It sends no transaction and approves nothing.',
    ].join('\n');
    return { owner, agent, name, message, expires: now + CHALLENGE_MS };
  }

  /** Is there room for this owner to list this agent? Throws if not. */
  #room(owner: Address, agent: Address): void {
    const existing = this.#listings.get(agent.toLowerCase());
    if (existing && existing.owner !== owner) {
      throw new RegistryError('TAKEN', 'This agent is already listed by another wallet.');
    }
    if (existing) return; // the same owner may rename its own agent
    if (this.#listings.size >= this.options.maxListings) {
      throw new RegistryError('FULL', 'The registry is full for now.');
    }
    let mine = 0;
    for (const l of this.#listings.values()) if (l.owner === owner) mine++;
    if (mine >= this.options.maxPerOwner) {
      throw new RegistryError(
        'TOO_MANY',
        `One wallet can list ${this.options.maxPerOwner} agents. Remove one first.`,
      );
    }
  }

  /** Check the signature over the challenge and add the listing. */
  async add(challenge: ListingChallenge | null, owner: Address, signature: Hex): Promise<Listing> {
    this.#requireReady();
    const now = this.#clock();
    if (!challenge || challenge.owner !== owner) {
      throw new RegistryError('NO_CHALLENGE', 'Ask for a new message to sign, then sign that one.');
    }
    if (now > challenge.expires) {
      throw new RegistryError('EXPIRED', 'That message has expired. Ask for a new one.');
    }
    let ok: boolean;
    try {
      ok = await this.#chain.signed(owner, challenge.message, signature);
    } catch {
      throw new RegistryError(
        'CHAIN',
        `Could not read ${this.#token.chainName} just now. Try again.`,
      );
    }
    if (!ok) throw new RegistryError('BAD_SIGNATURE', 'That signature is not from this wallet.');
    // Someone else may have listed the agent while the wallet was open.
    this.#room(owner, challenge.agent);
    const listing: Listing = {
      agent: challenge.agent,
      name: challenge.name,
      owner,
      listedAt: now,
      message: challenge.message,
      signature,
    };
    const key = challenge.agent.toLowerCase();
    this.#listings.delete(key);
    this.#listings.set(key, listing);
    // The caller has just shown this wallet holds the minimum.
    this.#checks.set(owner.toLowerCase(), { holds: true, at: now });
    return listing;
  }

  remove(agent: Address, owner: Address): void {
    this.#requireReady();
    const key = agent.toLowerCase();
    const listing = this.#listings.get(key);
    if (!listing) throw new RegistryError('NOT_FOUND', 'This agent is not listed.');
    if (listing.owner !== owner) {
      throw new RegistryError('NOT_YOURS', 'Only the wallet that listed an agent can remove it.');
    }
    this.#listings.delete(key);
  }

  get(agent: string): Listing | undefined {
    this.#requireReady();
    return this.#listings.get(agent.toLowerCase());
  }

  /** Newest first. */
  list(limit: number): Listing[] {
    this.#requireReady();
    return [...this.#listings.values()].reverse().slice(0, limit);
  }

  /**
   * Whether the listing's owner still holds the minimum, from the last read. Never waits for the
   * chain: `refresh` reads stale balances in the background for a later request.
   */
  status(listing: Listing): ListingStatus {
    const check = this.#checks.get(listing.owner.toLowerCase());
    if (!check) return 'checking';
    return check.holds ? 'listed' : 'lapsed';
  }

  /** Start reading the balances that are stale among these listings. Returns the reads. */
  refresh(listings: Listing[]): Promise<void>[] {
    const now = this.#clock();
    const started: Promise<void>[] = [];
    for (const { owner } of listings) {
      if (started.length >= CHECKS_PER_REQUEST) break;
      const key = owner.toLowerCase();
      const check = this.#checks.get(key);
      if ((check && now - check.at <= RECHECK_MS) || this.#checking.has(key)) continue;
      this.#checking.add(key);
      started.push(
        this.#chain
          .balanceOf(owner)
          .then((balance) => {
            this.#checks.set(key, { holds: balance >= this.#token.minBalance, at: this.#clock() });
          })
          .catch(() => {
            // Keep the last read; try again on a later request.
          })
          .finally(() => {
            this.#checking.delete(key);
          }),
      );
    }
    return started;
  }

  /** Everything worth keeping across a restart. */
  dump(): Listing[] {
    this.#requireReady();
    return [...this.#listings.values()];
  }

  /** Load the kept list. Only once, and only before the registry has answered anyone. */
  load(listings: Listing[]): boolean {
    if (this.#ready) return false;
    for (const l of listings.slice(0, this.options.maxListings)) {
      this.#listings.set(l.agent.toLowerCase(), l);
    }
    this.#ready = true;
    return true;
  }
}
