/** A token movement out of the agent's wallet. A loss is shown in block red, with a minus sign. */
export function AmountLine({
  amount,
  token,
  direction,
}: {
  amount: string;
  token: string;
  direction: 'out' | 'in';
}) {
  const out = direction === 'out';
  return (
    <span
      className={`font-display font-semibold tabular-nums ${out ? 'text-block' : 'text-allow'}`}
    >
      {out ? '−' : '+'}
      {amount} {token}
    </span>
  );
}
