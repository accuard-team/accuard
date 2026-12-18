import type { Address, Hex, Intent, Simulation, SimulationOk } from '@accuard/policy';
import {
  createPublicClient,
  decodeFunctionResult,
  encodeFunctionData,
  http,
  parseAbi,
  toEventSelector,
  toHex,
} from 'viem';
import type { PublicClient } from 'viem';
import { BALANCE_READER_CODE } from './readerCode.ts';

export interface SimulatorOptions {
  /**
   * RPC URL of a node that supports `eth_simulateV1` and `debug_traceCall`. Use a private anvil
   * fork (see startAnvil): a public node would learn every transaction the agent considers.
   */
  rpcUrl: string;
  /** The whole simulation must finish within this time. Default 2000 ms. */
  timeoutMs?: number;
  /** Gas limit for the simulated transaction. Default 30 million or what the block allows. */
  gasLimit?: bigint;
}

const readerAbi = parseAbi([
  'struct Query { uint8 kind; address target; address a; address b; address c; }',
  'function read(Query[] queries) view returns (bool[] ok, uint256[] values)',
]);

const QUERY = {
  native: 0,
  balanceOf: 1,
  allowance: 2,
  approvedForAll: 3,
  permit2Allowance: 4,
} as const;

const TOPIC = {
  transfer: toEventSelector('Transfer(address,address,uint256)'),
  approval: toEventSelector('Approval(address,address,uint256)'),
  approvalForAll: toEventSelector('ApprovalForAll(address,address,bool)'),
  permit2Approval: toEventSelector('Approval(address,address,address,uint160,uint48)'),
};

/** Where eth_simulateV1 reports native value transfers (`traceTransfers`). */
const NATIVE_TRANSFER_EMITTER = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
/** Scratch addresses that exist only inside the simulation. */
const READER: Address = '0x00000000000000000000000000000000ae615eed';
const READ_CALLER: Address = '0x00000000000000000000000000000000ae615eee';
const READER_GAS = 3_000_000n;

interface RawLog {
  address: string;
  topics: string[];
  data: string;
}

interface SimCall {
  status: Hex;
  gasUsed: Hex;
  returnData: Hex;
  logs: RawLog[];
  error?: { code: number; message: string; data?: Hex };
}

interface SimBlock {
  number: Hex;
  baseFeePerGas?: Hex;
  calls: SimCall[];
}

interface CallFrame {
  type?: string;
  to?: string;
  error?: string;
  calls?: CallFrame[];
}

interface Query {
  kind: number;
  target: Address;
  a: Address;
  b: Address;
  c: Address;
}

const ZERO: Address = '0x0000000000000000000000000000000000000000';
const lower = (a: string) => a.toLowerCase() as Address;
const topicAddress = (t: string | undefined) => (t ? lower(`0x${t.slice(26)}`) : null);

function walk(frame: CallFrame, visit: (f: CallFrame) => void): void {
  visit(frame);
  for (const child of frame.calls ?? []) walk(child, visit);
}

/**
 * Simulates an intent with `eth_simulateV1`, which runs calls on top of the latest block without
 * changing the node. Nothing is mined, snapshotted or reverted, so simulations can run side by
 * side and a failure can never leave the node in a dirty state.
 *
 * Two passes over the same pre-state:
 *  1. run the transaction alone, to learn which tokens, spenders and recipients it touches;
 *  2. run [read everything, transaction, read everything] in one block, so before and after
 *     come from the token contracts themselves.
 * The transaction must behave the same in both passes, or the result is refused.
 *
 * Fees are real (the block's base fee), so a contract cannot tell it is being simulated by
 * looking for a zero gas price. If the agent cannot cover gas, its balance is raised inside the
 * simulation by exactly the shortfall, and the real balance is reported as `native.balance` so
 * the policy can still say the wallet cannot pay.
 */
export class AnvilSimulator {
  #client: PublicClient;
  /** Same node, generous timeout: only for warmUp, which exists to absorb the slow first call. */
  #slowClient: PublicClient;
  #timeoutMs: number;
  #gasLimit: bigint;
  #chainId: number | null = null;

  constructor(options: SimulatorOptions) {
    this.#timeoutMs = options.timeoutMs ?? 2000;
    this.#gasLimit = options.gasLimit ?? 30_000_000n;
    this.#client = createPublicClient({
      transport: http(options.rpcUrl, { timeout: this.#timeoutMs, retryCount: 0 }),
    });
    this.#slowClient = createPublicClient({
      transport: http(options.rpcUrl, { timeout: 60_000, retryCount: 0 }),
    });
  }

  /**
   * Pay the one-off cost of a fork's first simulation (fetching chain state) at startup rather
   * than inside an agent's time budget.
   */
  async warmUp(from: Address = ZERO): Promise<void> {
    const block = await this.#slowClient.getBlock();
    await this.#slowClient.request({
      method: 'eth_simulateV1',
      params: [
        { blockStateCalls: [{ calls: [{ from, to: from, value: '0x0' }] }], validation: false },
        toHex(block.number),
      ],
    } as never);
  }

  /**
   * Simulate `intent`. Never throws: problems come back as `{ status: 'failed' }`.
   * @param watchTokens ERC-20s whose balance to compare, besides those seen in the logs.
   */
  async simulate(
    intent: Intent,
    intentHash: Hex,
    watchTokens: Address[] = [],
  ): Promise<Simulation> {
    const started = performance.now();
    const failed = (
      reason: 'timeout' | 'rpc-error' | 'unsupported',
      message: string,
    ): Simulation => ({
      status: 'failed',
      intentHash,
      reason,
      message,
      durationMs: Math.round(performance.now() - started),
    });

    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<Simulation>((resolve) => {
      timer = setTimeout(
        () => resolve(failed('timeout', `no result within ${this.#timeoutMs} ms`)),
        this.#timeoutMs,
      );
    });
    try {
      return await Promise.race([
        this.#run(intent, intentHash, watchTokens, started).catch((error: unknown) => {
          const message = error instanceof Error ? error.message.split('\n')[0]! : String(error);
          return failed(message.startsWith('unsupported:') ? 'unsupported' : 'rpc-error', message);
        }),
        timeout,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  async #rpc<T>(method: string, params: unknown[]): Promise<T> {
    return (await this.#client.request({ method, params } as never)) as T;
  }

  async #run(
    intent: Intent,
    intentHash: Hex,
    watch: Address[],
    started: number,
  ): Promise<SimulationOk> {
    this.#chainId ??= await this.#client.getChainId();
    if (this.#chainId !== intent.chainId) {
      throw new Error(
        `unsupported: the simulator runs chain ${this.#chainId}, the intent is for ${intent.chainId}`,
      );
    }
    const agent = intent.from;
    // Pin one block so both passes and the trace see exactly the same state.
    const block = await this.#client.getBlock();
    const at = toHex(block.number);
    const [nonce, balance] = await Promise.all([
      this.#client.getTransactionCount({ address: agent, blockNumber: block.number }),
      this.#client.getBalance({ address: agent, blockNumber: block.number }),
    ]);

    const baseFee = block.baseFeePerGas ?? 0n;
    const maxFee = baseFee * 2n + 1n;
    const room = block.gasLimit - 2n * READER_GAS;
    const gas = room < this.#gasLimit ? room : this.#gasLimit;
    const need = gas * maxFee + intent.value;

    const tx: Record<string, string> = {
      from: agent,
      data: intent.data,
      value: toHex(intent.value),
      gas: toHex(gas),
      nonce: toHex(nonce),
      maxFeePerGas: toHex(maxFee),
      maxPriorityFeePerGas: '0x0',
    };
    if (intent.to !== null) tx['to'] = intent.to;

    const overrides: Record<string, Record<string, string>> = {
      [READER]: { code: BALANCE_READER_CODE },
      [READ_CALLER]: { balance: toHex(10n ** 24n) },
    };
    if (balance < need) overrides[agent] = { balance: toHex(need) };

    // Pass 1 and the call trace, side by side.
    const [pass1, trace] = await Promise.all([
      this.#rpc<SimBlock[]>('eth_simulateV1', [
        {
          blockStateCalls: [{ stateOverrides: overrides, calls: [tx] }],
          traceTransfers: true,
          validation: true,
        },
        at,
      ]),
      this.#rpc<CallFrame>('debug_traceCall', [
        { ...tx },
        at,
        { tracer: 'callTracer', stateOverrides: overrides },
      ]).catch(() => null), // reported as "callees unknown", never as "no callees"
    ]);
    const first = pass1[0]?.calls[0];
    if (!first) throw new Error('eth_simulateV1 returned no result');

    const found = this.#scan(agent, first.logs);
    for (const t of watch) found.tokens.add(lower(t));

    // Pass 2: [read, transaction, read] in one block.
    const queries: Query[] = [{ kind: QUERY.native, target: ZERO, a: agent, b: ZERO, c: ZERO }];
    const tokenList = [...found.tokens];
    for (const token of tokenList) {
      queries.push({ kind: QUERY.balanceOf, target: token, a: agent, b: ZERO, c: ZERO });
    }
    const approvalList = [...found.approvals.values()];
    for (const p of approvalList) {
      queries.push(
        p.kind === 'erc20'
          ? { kind: QUERY.allowance, target: p.token, a: agent, b: p.spender, c: ZERO }
          : {
              kind: QUERY.permit2Allowance,
              target: p.permit2!,
              a: agent,
              b: p.token,
              c: p.spender,
            },
      );
    }
    const operatorList = [...found.operators.values()];
    for (const p of operatorList) {
      queries.push({
        kind: QUERY.approvedForAll,
        target: p.token,
        a: agent,
        b: p.operator,
        c: ZERO,
      });
    }
    const readCall = (readerNonce: number) => ({
      from: READ_CALLER,
      to: READER,
      data: encodeFunctionData({ abi: readerAbi, functionName: 'read', args: [queries] }),
      gas: toHex(READER_GAS),
      nonce: toHex(readerNonce),
      maxFeePerGas: toHex(maxFee),
      maxPriorityFeePerGas: '0x0',
    });
    const pass2 = await this.#rpc<SimBlock[]>('eth_simulateV1', [
      {
        blockStateCalls: [{ stateOverrides: overrides, calls: [readCall(0), tx, readCall(1)] }],
        traceTransfers: true,
        validation: true,
      },
      at,
    ]);
    const simBlock = pass2[0];
    const [preCall, txCall, postCall] = simBlock?.calls ?? [];
    if (!simBlock || !preCall || !txCall || !postCall)
      throw new Error('eth_simulateV1 returned too few results');
    if (preCall.status !== '0x1' || postCall.status !== '0x1')
      throw new Error('balance reader failed');

    // A transaction that behaves differently when watched is not one we can vouch for.
    if (
      txCall.status !== first.status ||
      txCall.gasUsed !== first.gasUsed ||
      txCall.logs.length !== first.logs.length
    ) {
      throw new Error('the transaction behaved differently in two identical simulations');
    }

    const decode = (call: SimCall) =>
      decodeFunctionResult({
        abi: readerAbi,
        functionName: 'read',
        data: call.returnData,
      }) as readonly [readonly boolean[], readonly bigint[]];
    const [preOk, preValues] = decode(preCall);
    const [postOk, postValues] = decode(postCall);
    const value = (ok: readonly boolean[], values: readonly bigint[], i: number) =>
      ok[i] ? values[i]! : null;

    const tokens: SimulationOk['tokens'] = [];
    tokenList.forEach((token, i) => {
      const before = value(preOk, preValues, 1 + i);
      const after = value(postOk, postValues, 1 + i);
      if (before !== null && after !== null) tokens.push({ token, before, after });
    });
    const approvalBase = 1 + tokenList.length;
    const approvals: SimulationOk['approvals'] = approvalList.map((p, i) => ({
      token: p.token,
      spender: p.spender,
      // An allowance we cannot read back is reported as the worst case: unlimited.
      before: value(preOk, preValues, approvalBase + i) ?? 0n,
      after: value(postOk, postValues, approvalBase + i) ?? 2n ** 256n - 1n,
      kind: p.kind,
    }));
    const operatorBase = approvalBase + approvalList.length;
    const operatorApprovals: SimulationOk['operatorApprovals'] = operatorList.map((p, i) => ({
      token: p.token,
      operator: p.operator,
      before: (value(preOk, preValues, operatorBase + i) ?? 0n) !== 0n,
      after: (value(postOk, postValues, operatorBase + i) ?? 1n) !== 0n,
    }));

    const gasUsed = BigInt(txCall.gasUsed);
    const effectiveFee = BigInt(simBlock.baseFeePerGas ?? toHex(baseFee));
    const scan = this.#scan(agent, txCall.logs);

    let callees: Address[] | null = null;
    if (trace && !trace.error === (txCall.status === '0x1')) {
      const seen = new Set<Address>();
      walk(trace, (f) => {
        if (f.to && (f.type ?? '').toUpperCase() !== 'STATICCALL') seen.add(lower(f.to));
      });
      callees = [...seen];
    }

    const byToken = (a: { token: string }, b: { token: string }) => a.token.localeCompare(b.token);
    return {
      status: 'ok',
      intentHash,
      reverted: txCall.status !== '0x1',
      revertReason: txCall.status === '0x1' ? null : (txCall.error?.message ?? 'reverted'),
      blockNumber: block.number,
      gasUsed,
      native: {
        before: value(preOk, preValues, 0) ?? 0n,
        after: value(postOk, postValues, 0) ?? 0n,
        gasCost: gasUsed * effectiveFee,
        // The real balance, so the policy can tell "not enough ETH" from the top-up above.
        balance,
      },
      tokens: tokens.sort(byToken),
      transfersOut: scan.transfersOut,
      transfersIn: scan.transfersIn,
      nftTransfersOut: scan.nftTransfersOut,
      approvals: approvals.sort(byToken),
      operatorApprovals: operatorApprovals.sort(byToken),
      callees,
      durationMs: Math.round(performance.now() - started),
    };
  }

  /** Read logs. Used only to discover what to look at; amounts come from the reader. */
  #scan(agent: Address, logs: RawLog[]) {
    const tokens = new Set<Address>();
    const transfersOut: SimulationOk['transfersOut'] = [];
    const transfersIn: SimulationOk['transfersIn'] = [];
    const nftTransfersOut: SimulationOk['nftTransfersOut'] = [];
    const approvals = new Map<
      string,
      { token: Address; spender: Address; kind: 'erc20' | 'permit2'; permit2?: Address }
    >();
    const operators = new Map<string, { token: Address; operator: Address }>();

    for (const log of logs) {
      const [topic0, t1, t2, t3] = log.topics;
      const emitter = lower(log.address);
      if (topic0 === TOPIC.transfer) {
        const from = topicAddress(t1);
        const to = topicAddress(t2);
        if (!from || !to) continue;
        if (log.topics.length === 4) {
          if (from === agent) nftTransfersOut.push({ token: emitter, to, tokenId: BigInt(t3!) });
          continue;
        }
        if (log.topics.length !== 3 || log.data.length < 66) continue;
        const amount = BigInt(log.data.slice(0, 66));
        const token = emitter === NATIVE_TRANSFER_EMITTER ? 'native' : emitter;
        if (token !== 'native') tokens.add(emitter);
        if (from === agent && to !== agent) transfersOut.push({ token, to, amount });
        else if (to === agent && from !== agent) transfersIn.push({ token, from, amount });
      } else if (
        topic0 === TOPIC.approval &&
        log.topics.length === 3 &&
        topicAddress(t1) === agent
      ) {
        const spender = topicAddress(t2)!;
        approvals.set(`${emitter}|${spender}|erc20`, { token: emitter, spender, kind: 'erc20' });
      } else if (
        topic0 === TOPIC.permit2Approval &&
        log.topics.length === 4 &&
        topicAddress(t1) === agent
      ) {
        const token = topicAddress(t2)!;
        const spender = topicAddress(t3)!;
        approvals.set(`${token}|${spender}|permit2`, {
          token,
          spender,
          kind: 'permit2',
          permit2: emitter,
        });
      } else if (topic0 === TOPIC.approvalForAll && topicAddress(t1) === agent) {
        const operator = topicAddress(t2)!;
        operators.set(`${emitter}|${operator}`, { token: emitter, operator });
      }
    }
    return { tokens, transfersOut, transfersIn, nftTransfersOut, approvals, operators };
  }
}
