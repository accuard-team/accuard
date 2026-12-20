import { rpcListFromSetting } from '@accuard/sdk';
import { localBackend, remoteBackend } from './backend.ts';
import type { Backend } from './backend.ts';

export const ROBINHOOD_RPC = 'https://rpc.mainnet.chain.robinhood.com';

/** Pick remote or local mode from environment variables (see main.ts). */
export async function backendFromEnv(env: NodeJS.ProcessEnv): Promise<Backend> {
  const url = env['ACCUARD_URL'];
  const key = env['ACCUARD_KEY'];
  const policy = env['ACCUARD_POLICY'];
  if (url || key) {
    if (!url || !key) throw new Error('remote mode needs both ACCUARD_URL and ACCUARD_KEY');
    if (key.startsWith('ac_own_')) {
      throw new Error('ACCUARD_KEY is an owner key. Give the agent its agent key (ac_agt_...).');
    }
    if (policy) throw new Error('set ACCUARD_URL/ACCUARD_KEY or ACCUARD_POLICY, not both');
    return remoteBackend({ url, key });
  }
  if (policy) {
    return localBackend({
      policy,
      store: env['ACCUARD_STORE'] ?? ':memory:',
      // One RPC, or several separated by commas: the next is tried when one fails or refuses.
      rpcUrl: rpcListFromSetting(env['ACCUARD_RPC_URL'] || ROBINHOOD_RPC),
      ...(env['ACCUARD_FORK_RPC_URL'] ? { forkRpcUrl: env['ACCUARD_FORK_RPC_URL'] } : {}),
    });
  }
  throw new Error('set ACCUARD_URL and ACCUARD_KEY (remote) or ACCUARD_POLICY (local)');
}
