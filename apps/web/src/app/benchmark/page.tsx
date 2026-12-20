import type { Metadata } from 'next';
import { BenchView } from '../../components/bench-view.tsx';
import { PageHead } from '../../components/ui.tsx';

export const metadata: Metadata = { title: 'Benchmark' };

export default function BenchmarkPage() {
  return (
    <>
      <PageHead title="Benchmark">
        50 attacks and 50 safe texts, written before the scanner. Most of the safe ones are hard
        negatives: JWTs, transaction hashes, ham radio Morse, token docs that say “approve”. The
        benchmark is small; treat the numbers as a regression check, not a measure of accuracy.
      </PageHead>
      <BenchView />
    </>
  );
}
