import type { Metadata } from 'next';
import { ScanTool } from '../../components/scan-tool.tsx';
import { PageHead } from '../../components/ui.tsx';

export const metadata: Metadata = { title: 'Scan text' };

export default function ScanPage() {
  return (
    <>
      <PageHead title="Scan text">
        The scanner decodes first (Base64, Morse, Braille, hex, Unicode tag characters and a dozen
        more, up to three layers deep), then reads every layer for instructions aimed at an agent.
        Its verdict can only make the firewall stricter.
      </PageHead>
      <section data-ground="night" className="band band--flush" aria-label="Scanner">
        <div className="wrap">
          <ScanTool />
        </div>
      </section>
    </>
  );
}
