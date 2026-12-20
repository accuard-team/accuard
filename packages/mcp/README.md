# @accuard/mcp

**Accuard as an MCP server.** Connect Claude Code, Codex, Cursor, Claude Desktop or any other MCP
client, and its agent can only pay through the Accuard firewall: every transaction is checked
against the owner's policy and simulated before anything is signed.

Pre-release: do not protect real funds with it yet. Node 24 or later.

## Tools the agent gets

| Tool                | Does                                                                   |
| ------------------- | ---------------------------------------------------------------------- |
| `send_transaction`  | Checked, simulated, and sent only if allowed; else waits for the owner |
| `check_transaction` | The decision and its reasons; nothing is sent                          |
| `send_approved`     | Sends a payment the owner approved, by its `seq`                       |
| `read_untrusted`    | Scans outside text for hidden orders; its addresses become untrusted   |
| `wallet_info`       | The wallet address and chain                                           |
| `recent_decisions`  | The latest audit-log entries                                           |

There is **no tool to approve, reject, change the policy or see a key**. Approval stays with the
owner, outside the model.

## Two modes

**Remote (use this one).** Run the Accuard HTTP API where the wallet key lives, and give the MCP
server only the agent's API key. AI coding tools can read files and environment variables on
their machine, so the wallet key and the owner's key must not be there. The server refuses an
owner key.

```bash
ACCUARD_URL=https://accuard.example.com
ACCUARD_KEY=ac_agt_...
```

**Local, check-only.** Point it at a policy file. Scanning and checks work; nothing is ever signed.

```bash
ACCUARD_POLICY=/path/to/policy.json
```

`ACCUARD_RPC_URL` is the chain RPC it reads from. Give several, separated by commas, and the next is
tried when one fails or refuses; the default is the public one, which limits how often it may be
asked.

## Connect it

**Claude Code**

```bash
claude mcp add accuard --env ACCUARD_URL=https://accuard.example.com \
  --env ACCUARD_KEY=ac_agt_... -- npx -y @accuard/mcp
```

**Codex**

```bash
codex mcp add accuard --env ACCUARD_URL=https://accuard.example.com \
  --env ACCUARD_KEY=ac_agt_... -- npx -y @accuard/mcp
```

**Cursor** (`.cursor/mcp.json`) and **Claude Desktop** (same shape)

```json
{
  "mcpServers": {
    "accuard": {
      "command": "npx",
      "args": ["-y", "@accuard/mcp"],
      "env": { "ACCUARD_URL": "https://accuard.example.com", "ACCUARD_KEY": "ac_agt_..." }
    }
  }
}
```

`npx @accuard/mcp --help` lists every setting.

## Docs

https://accuard.sh/docs/mcp

## Licence

Apache-2.0
