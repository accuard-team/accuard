/**
 * Build and sign the canonical stock-token registry.
 *
 *   node scripts/registry.ts keygen <private-key.pem>
 *       Make an Ed25519 key. Keep the file out of the repo. Prints the public key to put in
 *       `policy.stocks.registryKeys`.
 *
 *   node scripts/registry.ts build --key <private-key.pem> --out <registry.json>
 *                                  [--assets <assets.json>] [--feeds <feeds.json>]
 *       Read Robinhood's public asset list and Chainlink's Robinhood feed directory (from the
 *       network, or from saved copies), and write the signed registry.
 *
 *   node scripts/registry.ts verify <registry.json> <public-key-hex>
 *
 * Sources:
 *   https://api.robinhood.com/rhj/assets  (no auth; every listed token, its address and ISIN)
 *   https://reference-data-directory.vercel.app/feeds-robinhood-mainnet.json  (Chainlink)
 */
import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { StockRegistry, registryPayloadSchema, registrySigningBytes } from '../src/registry.ts';
import type { RegistryPayload } from '../src/registry.ts';

const ASSETS_URL = 'https://api.robinhood.com/rhj/assets';
const FEEDS_URL = 'https://reference-data-directory.vercel.app/feeds-robinhood-mainnet.json';
const CHAIN_ID = 4663;
/**
 * Places under comprehensive US sanctions, as the signer reads them. Robinhood Chain's terms bar
 * anyone "located, resident, or organized in any jurisdiction subject to comprehensive sanctions"
 * but do not list them, and Robinhood publishes no stock-token country list. This needs legal
 * review before anyone relies on it.
 */
const RESTRICTED = ['CU', 'IR', 'KP', 'SY'];

async function getJson(source: string | undefined, url: string): Promise<unknown> {
  if (source) return JSON.parse(readFileSync(source, 'utf8'));
  const res = await fetch(url, { headers: { 'user-agent': 'accuard-dev' } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

interface Asset {
  tokenSymbol: string;
  tokenName: string;
  isin?: string;
  status: string;
  tokenDecimals: number;
  deployments: { contractAddress: string; chainId: number }[];
  tradingCapabilities: Record<'market' | 'extended' | 'overnight', { whole: string }>;
}

interface Feed {
  name: string;
  proxyAddress: string;
  decimals: number;
  feedType?: string;
}

/** "Robinhood TSLA / USD", "Robinhood DELL-USD", "Robinhood TSLA (24/7)" -> symbol and kind. */
function stockFeed(feed: Feed): { symbol: string; allDay: boolean } | null {
  const m = /^Robinhood ([A-Z][A-Z0-9.]*)(?: \(24\/7\)| ?[-/] ?USD)$/.exec(feed.name.trim());
  if (!m || feed.decimals !== 8) return null;
  return { symbol: m[1]!, allDay: feed.feedType === '247Price' || feed.name.includes('(24/7)') };
}

async function build(args: { key: string; out: string; assets?: string; feeds?: string }) {
  const assetsRaw = (await getJson(args.assets, ASSETS_URL)) as { assets: Asset[] };
  const feedsRaw = (await getJson(args.feeds, FEEDS_URL)) as Feed[];

  const feeds = new Map<string, { feed: string | null; feed247: string | null }>();
  for (const f of feedsRaw) {
    const s = stockFeed(f);
    if (!s) continue;
    const entry = feeds.get(s.symbol) ?? { feed: null, feed247: null };
    if (s.allDay) entry.feed247 = f.proxyAddress;
    else entry.feed = f.proxyAddress;
    feeds.set(s.symbol, entry);
  }

  const tokens: RegistryPayload['tokens'] = [];
  const skipped: string[] = [];
  for (const a of assetsRaw.assets) {
    const d = a.deployments.find((x) => x.chainId === CHAIN_ID);
    if (!d || a.status !== 'ASSET_STATUS_ACTIVE' || a.tokenDecimals !== 18) {
      skipped.push(a.tokenSymbol);
      continue;
    }
    const tradable = (k: 'market' | 'extended' | 'overnight') =>
      a.tradingCapabilities[k]?.whole === 'TRADING_STATUS_TRADABLE';
    const f = feeds.get(a.tokenSymbol) ?? { feed: null, feed247: null };
    tokens.push({
      symbol: a.tokenSymbol,
      name: a.tokenName,
      isin: a.isin || null,
      address: d.contractAddress.toLowerCase() as `0x${string}`,
      feed: f.feed ? (f.feed.toLowerCase() as `0x${string}`) : null,
      feed247: f.feed247 ? (f.feed247.toLowerCase() as `0x${string}`) : null,
      tradable: {
        regular: tradable('market'),
        extended: tradable('extended'),
        overnight: tradable('overnight'),
      },
    });
  }
  tokens.sort((x, y) => x.symbol.localeCompare(y.symbol));

  const payload = registryPayloadSchema.parse({
    format: 'stock-registry/1',
    chainId: CHAIN_ID,
    issuedAt: new Date().toISOString(),
    sources: [ASSETS_URL, FEEDS_URL],
    restrictedJurisdictions: RESTRICTED,
    tokens,
  });
  const key = createPrivateKey(readFileSync(args.key));
  const publicKey = Buffer.from(key.export({ format: 'jwk' }).x ?? '', 'base64url').toString('hex');
  const signature = sign(null, registrySigningBytes(payload), key).toString('hex');
  const signed = { payload, signatures: [{ alg: 'ed25519', publicKey, signature }] };
  // Check the file loads before writing it.
  const loaded = StockRegistry.load(JSON.parse(JSON.stringify(signed)), [publicKey]);
  writeFileSync(args.out, `${JSON.stringify(signed, null, 2)}\n`);
  const withFeed = tokens.filter((t) => t.feed || t.feed247).length;
  console.log(
    `wrote ${args.out}: ${loaded.size} tokens (${withFeed} with a Chainlink feed), signed by ${publicKey}`,
  );
  if (skipped.length)
    console.log(`skipped (inactive, other chain or not 18 decimals): ${skipped.join(', ')}`);
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'keygen') {
  const path = rest[0];
  if (!path) throw new Error('usage: keygen <private-key.pem>');
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  writeFileSync(path, privateKey.export({ format: 'pem', type: 'pkcs8' }), {
    mode: 0o600,
    flag: 'wx',
  });
  const raw = Buffer.from(publicKey.export({ format: 'jwk' }).x ?? '', 'base64url').toString('hex');
  console.log(`private key: ${path}\npublic key (put in policy.stocks.registryKeys): ${raw}`);
} else if (command === 'build') {
  const { values } = parseArgs({
    args: rest,
    options: {
      key: { type: 'string' },
      out: { type: 'string' },
      assets: { type: 'string' },
      feeds: { type: 'string' },
    },
  });
  if (!values.key || !values.out)
    throw new Error('usage: build --key <pem> --out <json> [--assets f] [--feeds f]');
  await build(values as { key: string; out: string; assets?: string; feeds?: string });
} else if (command === 'verify') {
  const [file, key] = rest;
  if (!file || !key) throw new Error('usage: verify <registry.json> <public-key-hex>');
  const registry = StockRegistry.load(JSON.parse(readFileSync(file, 'utf8')), [key]);
  console.log(
    `ok: ${registry.size} tokens for chain ${registry.chainId}, issued ${registry.issuedAt}`,
  );
} else {
  console.error('commands: keygen, build, verify (see the top of this file)');
  process.exitCode = 1;
}
