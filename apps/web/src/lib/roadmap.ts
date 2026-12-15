/** The roadmap from the repository README, for the home page. */
export const ROADMAP: { phase: number; what: string; built: boolean }[] = [
  { phase: 1, what: 'Policy engine', built: true },
  { phase: 2, what: 'Provenance', built: true },
  { phase: 3, what: 'Simulation and intent-versus-effect', built: true },
  { phase: 4, what: 'Decode-first injection scanner and benchmark', built: true },
  {
    phase: 5,
    what: 'Stock-token pack: oracle pause, multiplier changes, fake tickers',
    built: false,
  },
  { phase: 6, what: 'SDK and agent integration, x402', built: false },
  { phase: 7, what: 'Human approval', built: false },
  { phase: 8, what: 'Privilege, memory and tool guards', built: false },
  { phase: 9, what: 'Post-quantum signatures, transparency log', built: false },
  {
    phase: 10,
    what: 'On-chain guard: Safe guard, ERC-7579 module, ERC-7710 enforcers',
    built: false,
  },
  { phase: 11, what: 'Threat network and honeypot agents', built: false },
  { phase: 12, what: 'Owner dashboard', built: false },
  { phase: 13, what: 'Red team, public benchmark, bounty agent, audit', built: false },
];
