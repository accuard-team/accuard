import type { Metadata } from 'next';
import { BenchView } from '../../components/bench-view.tsx';

export const metadata: Metadata = { title: 'Benchmark' };

export default function BenchmarkPage() {
  return (
    <div className="space-y-6">
      <header className="max-w-3xl space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Benchmark</h1>
        <p className="text-slate-700 dark:text-slate-300">
          50 attacks and 50 safe texts, written before the scanner. Most of the safe ones are hard
          negatives: JWTs, transaction hashes, ham radio Morse, token docs that say “approve”. The
          benchmark is small; treat the numbers as a regression check, not a measure of accuracy.
        </p>
      </header>
      <BenchView />
    </div>
  );
}
