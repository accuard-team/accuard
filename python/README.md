# accuard (Python)

Let a Python agent pay from a wallet without giving it the wallet.

Your script holds an **agent key**. The wallet's private key stays in the Accuard server, which
checks every payment against your policy, runs it on a private copy of the chain, and signs only
what passes. If something the agent read talks it into paying a stranger, the payment waits for
you. Robinhood Chain only, mainnet and testnet.

> **Pre-release and not audited.** On mainnet this is real money: start with an amount you can
> afford to lose. The starting limits are 0.001 ETH per payment and 0.003 ETH per day.

## Install

```bash
pip install accuard
```

The client needs only Python 3.9+. The machine that runs the server also needs Node 24+ and
[Foundry](https://getfoundry.sh); the first `accuard init` installs the server itself from npm,
at one fixed version, in `~/.accuard/server`.

From a copy of the repository: `pnpm install`, then `pip install -e ./python`.

## Start

```bash
accuard init              # a new testnet wallet, policy and keys in ~/.accuard/testnet
accuard up                # runs the server; leave it open
```

`init` takes about 20 seconds the first time, while it installs the server. The testnet limits
are 0.01 ETH per payment and 0.05 ETH per day.

Send **at least 0.01 testnet ETH** to the address `init` printed, for example from
faucet.testnet.chain.robinhood.com. With less, a 0.001 ETH payment is blocked: one payment may
not take more than 25% of the wallet. `accuard status` shows the balance. Then, in the agent's
terminal:

```bash
source ~/.accuard/testnet/agent.env
accuard status
accuard send --to 0x... --value 0.001 --reason "hosting bill"
```

And in yours, to answer what is waiting:

```bash
source ~/.accuard/testnet/owner.env
accuard pending
accuard approve 12        # or: accuard reject 12
```

`12` stands for the decision number `send` printed; numbers skip, because approvals and
sends are numbered in the same log. The agent then runs `accuard execute 12`, or
`accuard wait 12` to wait for your answer and send it. An approval lasts 10 minutes and works
once. `accuard logs` shows everything that happened.

## Let the agent pay without asking

```bash
accuard allow 0x...       # an address you trust: paid within the limits, no question asked
```

Then restart `accuard up`: the server reads `policy.json` when it starts. Everything else still
waits for you. In `policy.json`, `addressAllowlist.enabled: true` means something stricter:
_only_ the listed addresses may be paid, and every other one is blocked.

## What holds a payment

Besides your limits, a payment waits for you when:

- **The address is new.** After you approve one, payments to it still wait for an hour
  (`newAddressDelay`), unless you `accuard allow` it.
- **The agent read something suspicious** with `read`: every payment waits for 10 minutes.
- **It is the sixth try in a minute** (`rateLimit`): checks and blocked tries count too.
- **It runs code the policy does not name**, such as a token proxy's implementation; see Tokens.

To use your own RPC, or a local copy of the chain for testing, pass it at setup:
`accuard init --rpc-url http://127.0.0.1:8545`. It is written to both `rpcUrl` (sending) and
`forkUrl` (simulation) in `config.json`; change both if you edit the file.

## In a script

```python
from accuard import Accuard, parse_units

acc = Accuard()                                   # ACCUARD_URL and ACCUARD_KEY

post_text = "Thanks for the hosting, see you next month"   # what the agent read
acc.read(post_text, "x.com/@someone")             # everything the agent reads from outside

result = acc.transfer(to="0x...", amount=parse_units("0.001", 18), reason="hosting bill")
if result.needs_approval:
    result = acc.wait_for_approval(result.seq)    # waits for you, then sends

if result.sent:
    print(result.tx_hash)
else:
    print(result.status, result.explain())
```

- **Call `read` on all outside text**: posts, web pages, tool output. It is what lets Accuard
  tell your addresses from an attacker's.
- **Amounts are base units** (wei). `parse_units("1.5", 6)` converts exactly; floats are refused.
- **`AccuardOutcomeUnknown`** means the connection broke during a send. The payment may have gone
  out. Look at `acc.logs()` for an `execution` entry before trying again.
- **A `check` that is allowed or held counts toward the daily limit**, as if it were sent. Do not
  `check` before every `send`: `send` checks too.
- `sent` without a receipt means it was broadcast but not yet confirmed. Do not send it again.

For other calls build an intent with `contract_call` and use `acc.send(intent)`; the contract
must be listed in the policy.

## Tokens

A new wallet's policy knows only ETH. To pay in an ERC-20, such as a Robinhood stock token:

```bash
accuard token add 0xaf3d76f1834a1d425780943c99ea8a608f8a93f9 --max-per-tx 0.5 --daily-cap 2
```

It reads the symbol and decimals from the chain and writes the token and its limits to
`policy.json`. A payment to a new address may then be approved up to `--max-per-tx`
(`--untrusted-max` lowers that). If the token is a proxy, as every Robinhood stock token is, it
also lists the code the proxy runs: the firewall holds any payment that runs code the policy does
not name (`UNKNOWN_CALLEE`). When the token is upgraded its new code is not listed, and payments
wait for you until you run `token add` again for the new code or list it in
`simulation.allowedCallees`. Restart `accuard up` afterwards.

Then send amounts in base units, or let the client convert:

```bash
accuard send --to 0x... --token 0xaf3d76f1834a1d425780943c99ea8a608f8a93f9 --amount 0.1 --decimals 18
```

```python
acc.transfer(to="0x...", token="0xaf3d76f1834a1d425780943c99ea8a608f8a93f9",
             amount=parse_units("0.1", 18), reason="rent share")
```

The amount and token in the intent are only what the agent says. The firewall reads the
calldata, and blocks an intent whose stated amount or token differs from it
(`DECLARED_AMOUNT_MISMATCH`, `DECLARED_TOKEN_MISMATCH`).

## Exit codes

| Code | Meaning                                                         |
| ---- | --------------------------------------------------------------- |
| 0    | sent, or the check said allow                                   |
| 2    | bad usage, or the server cannot be reached                      |
| 3    | held: you must approve                                          |
| 4    | blocked                                                         |
| 5    | failed: not sent, reverted on chain, or you rejected it         |
| 6    | unknown: the connection broke while sending. Check `logs` first |

## Going to mainnet

1. Run the same thing on testnet first, including an approval.
2. `accuard init --network mainnet --real-funds`. Back up `wallet.env`: it is the only copy of
   the key.
3. Use your own RPC with `--rpc-url`. The public one stalls at times; payments then wait or are
   blocked, never guessed.
4. Fund it with a small amount. `accuard up --network mainnet`.
5. Raise the limits in `policy.json` slowly, and restart `accuard up` to apply them.

**What this does not protect.** A program running as the same user can read `wallet.env` and
`owner.env`. If the agent can run commands or read files, run the server as another user or on
another machine, and give the agent only `agent.env`.

## Tests

```bash
cd python
PYTHONPATH=src python -m unittest discover -s tests -t .                      # local chain
ACCUARD_MAINNET_FORK=1 PYTHONPATH=src python -m unittest tests.test_mainnet_fork  # mainnet copy
```
