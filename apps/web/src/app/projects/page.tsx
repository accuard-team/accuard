import type { Metadata } from 'next';
import { ProjectApply } from '../../components/project-apply.tsx';
import { PageHead } from '../../components/ui.tsx';

export const metadata: Metadata = { title: 'Project registry' };

export default function ProjectsPage() {
  return (
    <>
      <PageHead title="Project registry">
        Contracts on Robinhood Chain whose projects applied and proved the contracts are their own.
        Firewalls that opt in can recognise them. A listing says who a contract is, not that it is
        safe.
      </PageHead>
      <section data-ground="night" className="band band--flush" aria-label="Project registry">
        <div className="wrap">
          <ProjectApply />
        </div>
      </section>
    </>
  );
}
