import type { ApiError } from './types.ts';

/** The part of a browser wallet the app uses: ask for the account, and sign plain text. */
export interface Wallet {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

export const walletOf = (): Wallet | null =>
  (globalThis as unknown as { ethereum?: Wallet }).ethereum ?? null;

/** A wallet's own refusal ("User rejected the request") in words for the page. */
export function walletError(error: unknown): ApiError {
  const code = (error as { code?: number } | null)?.code;
  if (code === 4001) return { error: 'You declined in the wallet. Nothing was signed.' };
  if (code === -32002) return { error: 'The wallet already has a request open. Answer it there.' };
  return { error: 'The wallet did not answer. Open it and try again.' };
}
