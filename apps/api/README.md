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

## Signed approvals

By default the owner key approves. To have people approve with their own wallets instead, add
`approvals` to the agent in `config.json`, and `publicUrl` (the address approvers will open):

```json
"publicUrl": "https://approve.example.com",
"agents": [{ "...": "...", "approvals": {
  "threshold": 2,
  "approvers": [{ "name": "Asha", "address": "0x…" }, { "name": "Bo", "address": "0x…" }]
} }],
"notify": [{ "type": "telegram", "botTokenEnv": "TELEGRAM_BOT_TOKEN", "chatId": "-1001234567890" }]
```

Approvers open `<publicUrl>/app`, sign in with their wallet and answer each held payment with an
EIP-712 signature. `threshold` of them must approve; one rejection rejects. The owner key then no
longer approves for that agent (`"allowOwnerKey": true` keeps it). The signatures are stored in
the audit log, and `verifyApprovalEvidence` checks them without trusting the server. `notify`
sends a signed webhook or a Telegram message when a payment starts waiting.

Limits: approvers must be plain accounts (no Safe or other contract wallet yet), approvals below
the threshold are lost on restart, and the app needs a browser wallet. More in the
[repository README](https://github.com/accuard-team/accuard#signed-approvals-and-the-approval-app-phase-7).
