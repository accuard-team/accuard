#!/usr/bin/env bash
# Fetch third-party Solidity libraries into lib/ at pinned versions.
# Versions chosen 2026-12-15; see ../docs/dependency-research.md for why each is here.
# lib/ is gitignored: these are not committed, so re-run this after a fresh clone.
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.foundry/bin:$PATH"

forge install --no-git \
  foundry-rs/forge-std@v1.18.0 \
  OpenZeppelin/openzeppelin-contracts@v5.7.0 \
  safe-fndn/safe-smart-account@v1.5.0 \
  MetaMask/delegation-framework@v1.3.0 \
  smartcontractkit/chainlink-evm@contracts-v2.0.0 \
  Uniswap/permit2@a9f1e5cd88aa4899b027861837498353857a1f50
