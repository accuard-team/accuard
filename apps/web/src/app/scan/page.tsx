import type { Metadata } from 'next';
import { ScanTool } from '../../components/scan-tool.tsx';

export const metadata: Metadata = { title: 'Scan text' };

export default function ScanPage() {
  return (
    <div className="space-y-6">
      <header className="max-w-3xl space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">Scan text</h1>
        <p className="text-slate-700 dark:text-slate-300">
          The scanner decodes first (Base64, Morse, Braille, hex, Unicode tag characters and a dozen
          more, up to three layers deep), then reads every layer for instructions aimed at an agent.
          Its verdict can only make the firewall stricter.
        </p>
      </header>
      <ScanTool />
    </div>
  );
}
