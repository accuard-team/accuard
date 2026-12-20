import { getAddress, isAddress, verifyMessage } from 'viem';
import type { Address, Hex } from 'viem';

/*
 * Dashboard keys. A wallet signs one fixed message; the key is the message's variable parts and
 * the signature. Nothing is stored to issue one.
 *
 *   agent  given to an agent's firewall: it can add decisions to the wallet's dashboard, and
 *          nothing else. It cannot read them back.
 *   owner  made in the browser to open the dashboard: it can read, erase and revoke. Short-lived.
 *
 * This file runs in the browser (to make keys) and on the server (to check them).
 */

export type KeyUse = 'agent' | 'owner';

export const DASHBOARD_KEY_PREFIX = 'acd1.';
export const KEY_TTL_SECONDS: Record<KeyUse, number> = {
  agent: 90 * 86_400,
  owner: 86_400,
};
const SKEW_SECONDS = 600;
const MAX_KEY_CHARS = 1024;

const USE_LINE: Record<KeyUse, string> = {
  agent: 'Use: agent. It can add firewall decisions to this wallet’s dashboard, and nothing else.',
  owner: 'Use: owner. It opens this wallet’s dashboard in this browser for one day.',
};

/** The exact text the wallet signs. `address` in its checksummed form, `issuedAt` in unix seconds. */
export function dashboardKeyMessage(address: string, use: KeyUse, issuedAt: number): string {
  return [
    'Accuard dashboard key',
    '',
    `Wallet: ${address}`,
    USE_LINE[use],
    `Issued: ${new Date(issuedAt * 1000).toISOString()}`,
    '',
    'Signing this is free. It sends no transaction and approves nothing.',
  ].join('\n');
}

export function encodeDashboardKey(key: {
  address: string;
  use: KeyUse;
  issuedAt: number;
  signature: string;
}): string {
  const json = JSON.stringify({ a: key.address, u: key.use, t: key.issuedAt, s: key.signature });
  return (
    DASHBOARD_KEY_PREFIX + btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  );
}

export type KeyCheck =
  { ok: true; address: Address; use: KeyUse; issuedAt: number } | { ok: false; why: string };

/** Check a key's shape, age and signature. Accounts only: a contract wallet cannot sign a key. */
export async function readDashboardKey(token: string, now: number): Promise<KeyCheck> {
  const bad: KeyCheck = { ok: false, why: 'The key is not valid.' };
  if (!token.startsWith(DASHBOARD_KEY_PREFIX) || token.length > MAX_KEY_CHARS) return bad;
  let parsed: unknown;
  try {
    const b64 = token.slice(DASHBOARD_KEY_PREFIX.length).replace(/-/g, '+').replace(/_/g, '/');
    parsed = JSON.parse(atob(b64));
  } catch {
    return bad;
  }
  if (typeof parsed !== 'object' || parsed === null) return bad;
  const { a, u, t, s } = parsed as Record<string, unknown>;
  if (typeof a !== 'string' || !isAddress(a)) return bad;
  if (u !== 'agent' && u !== 'owner') return bad;
  if (typeof t !== 'number' || !Number.isInteger(t) || t <= 0) return bad;
  if (typeof s !== 'string' || !/^0x[0-9a-fA-F]{130}$/.test(s)) return bad;
  if (t > now + SKEW_SECONDS) return bad;
  if (now - t > KEY_TTL_SECONDS[u]) {
    return { ok: false, why: 'The key has expired. Sign a new one.' };
  }
  const address = getAddress(a);
  try {
    const signed = await verifyMessage({
      address,
      message: dashboardKeyMessage(address, u, t),
      signature: s as Hex,
    });
    return signed ? { ok: true, address, use: u, issuedAt: t } : bad;
  } catch {
    return bad;
  }
}
