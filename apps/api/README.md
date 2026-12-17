# @accuard/api

**The Accuard server.** It holds an AI agent's wallet. The agent asks it to pay; it checks the
payment against your policy, runs it on a private copy of the chain, and signs only what passes.
The rest waits for you or is blocked.

Pre-release and not audited: keep the balance small. Robinhood Chain only. Needs Node 24 or later
and [Foundry](https://getfoundry.sh).

The easiest way to use it is the `accuard` Python command (`accuard init`, then `accuard up`).
Directly:

```bash
npx -y -p @accuard/api accuard-api-init --dir ~/.accuard/testnet
set -a; . ~/.accuard/testnet/wallet.env; set +a
npx -y -p @accuard/api accuard-api ~/.accuard/testnet/config.json
```

`accuard-api-init` makes a new wallet, a cautious policy and two keys in a folder only you can
read: `agent.env` for the agent, `owner.env` for you. The agent's key cannot approve. The server
listens on 127.0.0.1; put TLS in front of it before exposing it.
