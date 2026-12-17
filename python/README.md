# accuard (Python)

Let a Python agent pay from a wallet without giving it the wallet.

Your script holds an **agent key**. The wallet's private key stays in the Accuard server, which
checks every payment against your policy, runs it on a private copy of the chain, and signs only
what passes. If something the agent read talks it into paying a stranger, the payment waits for
you. Robinhood Chain only, mainnet and testnet.

> **Pre-release and not audited.** On mainnet this is real money: start with an amount you can
> afford to lose. The starting limits are 0.001 ETH per payment and 0.003 ETH per day.

## Install

The package itself needs only Python 3.9+. The server needs the Accuard repository, Node 24+,
pnpm and [Foundry](https://getfoundry.sh).

```bash
pnpm install              # in the Accuard repository
pip install -e ./python   # adds the `accuard` command, which finds the server next to it
```

Installed somewhere else? Set `ACCUARD_SERVER_DIR` to the repository folder.

## Start

```bash
accuard init              # a new testnet wallet, policy and keys in ~/.accuard/testnet
accuard up                # runs the server; leave it open
```

Send a little ETH to the address `init` printed. Then, in the agent's terminal:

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

The agent then runs `accuard execute 12`, or `accuard wait 12` to wait for your answer. An approval lasts 10 minutes and works once.

## In a script

```python
from accuard import Accuard, parse_units

acc = Accuard()                                   # ACCUARD_URL and ACCUARD_KEY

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

For tokens pass `token="0x..."`, after adding the token and its limits to `tokens` in
`policy.json`. For other calls build an intent with `contract_call` and use `acc.send(intent)`;
the contract must be listed in the policy.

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
