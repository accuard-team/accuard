/** An address with its provenance. Tainted means it came from something the agent read. */
export function AddressChip({
  address,
  trust,
  className = '',
}: {
  address: string;
  trust: 'trusted' | 'tainted' | 'unknown';
  className?: string;
}) {
  const short = `${address.slice(0, 6)}…${address.slice(-4)}`;
  const tone =
    trust === 'tainted'
      ? 'bg-hold/15 text-hold ring-hold/60'
      : trust === 'trusted'
        ? 'bg-allow/10 text-allow ring-allow/50'
        : 'bg-plate-2 text-chalk ring-line';
  const label =
    trust === 'tainted' ? 'untrusted' : trust === 'trusted' ? 'allowlisted' : 'not checked';
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-md px-2 py-0.5 ring-1 ring-inset ${tone} ${className}`}
      title={address}
    >
      <code className="font-mono text-[0.9em]">{short}</code>
      <span className="text-[0.8em] opacity-90">{label}</span>
    </span>
  );
}
