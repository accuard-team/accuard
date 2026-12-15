/**
 * The one place chain settings live.
 *
 * Source: docs.robinhood.com/chain/connecting (checked 2026-12-15). Both public RPCs are
 * rate-limited; Robinhood's docs recommend a provider such as Alchemy for production.
 *
 * `verified` means the RPC was queried and answered with this chain id. Testnet: checked
 * 2026-12-15 (eth_chainId 0xb626 = 46630; an anvil fork of it served eth_simulateV1,
 * debug_traceCall and the ArbSys precompile). Mainnet: checked 2026-12-15 (eth_chainId
 * 0x1237 = 4663).
 */
export interface ChainConfig {
  id: number;
  name: string;
  rpcUrl: string | null;
  explorerUrl: string | null;
  verified: boolean;
}

export const CHAINS = {
  robinhoodMainnet: {
    id: 4663,
    name: 'Robinhood Chain',
    rpcUrl: 'https://rpc.mainnet.chain.robinhood.com',
    explorerUrl: 'https://robinhoodchain.blockscout.com',
    verified: true,
  },
  robinhoodTestnet: {
    id: 46630,
    name: 'Robinhood Chain Testnet',
    rpcUrl: 'https://rpc.testnet.chain.robinhood.com',
    explorerUrl: 'https://explorer.testnet.chain.robinhood.com',
    verified: true,
  },
} as const satisfies Record<string, ChainConfig>;
