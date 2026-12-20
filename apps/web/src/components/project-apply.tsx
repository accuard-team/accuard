'use client';

import { useId, useState } from 'react';
import {
  PROJECT_CATEGORIES,
  REGISTRY_REPO,
  REGISTRY_SNAPSHOT,
  applicationUrl,
  problemsWith,
  proofFile,
  proofLocation,
  slugOf,
} from '../lib/project-apply.ts';
import type { ProjectApplication } from '../lib/project-apply.ts';
import { Notice, buttonClass, hintClass, inputClass, labelClass, monoInputClass } from './ui.tsx';

const EMPTY: ProjectApplication = {
  name: '',
  slug: '',
  category: '',
  website: '',
  description: '',
  security: '',
  contracts: '',
};

const CONTRACTS_EXAMPLE = `0x1111111111111111111111111111111111111111 | Staking pool
stake(uint256 amount) | Stake tokens in the pool.
unstake(uint256 amount) | Take staked tokens back out.`;

/** The application form for the project registry, and what a listing means. */
export function ProjectApply() {
  const ids = {
    name: useId(),
    slug: useId(),
    category: useId(),
    website: useId(),
    description: useId(),
    security: useId(),
    contracts: useId(),
  };
  const [form, setForm] = useState<ProjectApplication>(EMPTY);
  const [slugTouched, setSlugTouched] = useState(false);
  const [tried, setTried] = useState(false);

  const set = (field: keyof ProjectApplication) => (value: string) =>
    setForm((f) => ({
      ...f,
      [field]: value,
      ...(field === 'name' && !slugTouched ? { slug: slugOf(value) } : {}),
    }));

  const problems = problemsWith(form);
  const ready = problems.length === 0;
  const proofAt = proofLocation(form.website);

  return (
    <div className="grid gap-6">
      <section className="panel" aria-labelledby="projects-what-title">
        <h2 id="projects-what-title" className="panel__title">
          What a listing does
        </h2>
        <div className="panel__content grid gap-3 text-sm">
          <p>
            An agent protected by Accuard may only call contracts its owner listed. The project
            registry is the shared list: once your contracts are in it, any owner who turns the
            registry on lets their agent call them through the functions you declared, without
            adding each address by hand.
          </p>
          <p>
            A listing says who a contract is. It is not an audit and does not say the contract is
            safe. A listed contract is not a trusted recipient or spender, and every limit,
            simulation and threat-feed rule still applies to each transaction.
          </p>
          <p className={hintClass}>
            The registry, its checks and the signed list are public:{' '}
            <a className="ulink" href={REGISTRY_REPO} rel="noreferrer">
              accuard-team/accuard-registry
            </a>
            . Firewalls download{' '}
            <a className="ulink" href={REGISTRY_SNAPSHOT} rel="noreferrer">
              the signed snapshot
            </a>
            .
          </p>
        </div>
      </section>

      <section className="panel" aria-labelledby="projects-apply-title">
        <h2 id="projects-apply-title" className="panel__title">
          Apply for a listing
        </h2>
        <p className="panel__desc">
          For contracts on Robinhood Chain mainnet (chain 4663). Fill this in, publish the proof
          file on your site, then send the application. The checks run on GitHub in about a minute
          and answer there; a maintainer accepts the listing after that.
        </p>
        <div className="panel__content grid gap-4">
          <div>
            <label htmlFor={ids.name} className={labelClass}>
              Project name
            </label>
            <input
              id={ids.name}
              className={inputClass}
              maxLength={80}
              autoComplete="off"
              value={form.name}
              onChange={(e) => set('name')(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor={ids.slug} className={labelClass}>
              Slug
            </label>
            <input
              id={ids.slug}
              className={monoInputClass}
              maxLength={40}
              spellCheck={false}
              autoComplete="off"
              value={form.slug}
              onChange={(e) => {
                setSlugTouched(true);
                set('slug')(e.target.value);
              }}
            />
            <p className={hintClass}>A short id: lower-case letters, digits and dashes.</p>
          </div>
          <div>
            <label htmlFor={ids.category} className={labelClass}>
              Category
            </label>
            <select
              id={ids.category}
              className={inputClass}
              value={form.category}
              onChange={(e) => set('category')(e.target.value)}
            >
              <option value="">Choose…</option>
              {PROJECT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={ids.website} className={labelClass}>
              Website
            </label>
            <input
              id={ids.website}
              className={monoInputClass}
              type="url"
              spellCheck={false}
              autoComplete="off"
              placeholder="https://"
              value={form.website}
              onChange={(e) => set('website')(e.target.value)}
            />
            <p className={hintClass}>This exact host has to serve the proof file below.</p>
          </div>
          <div>
            <label htmlFor={ids.description} className={labelClass}>
              Description
            </label>
            <textarea
              id={ids.description}
              className={inputClass}
              rows={2}
              maxLength={500}
              value={form.description}
              onChange={(e) => set('description')(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor={ids.security} className={labelClass}>
              Security contact
            </label>
            <input
              id={ids.security}
              className={inputClass}
              maxLength={200}
              autoComplete="off"
              value={form.security}
              onChange={(e) => set('security')(e.target.value)}
            />
            <p className={hintClass}>
              A link or an email where a security problem can be reported.
            </p>
          </div>
          <div>
            <label htmlFor={ids.contracts} className={labelClass}>
              Contracts and the functions an agent may call
            </label>
            <textarea
              id={ids.contracts}
              className={monoInputClass}
              rows={7}
              spellCheck={false}
              placeholder={CONTRACTS_EXAMPLE}
              value={form.contracts}
              onChange={(e) => set('contracts')(e.target.value)}
            />
            <p className={hintClass}>
              One block per contract. First line: address, a bar, a label. Under it, one line per
              function: signature, a bar, what it does. Leave the functions out to list a contract
              by name only. Token transfers, approvals, upgrades and ownership changes cannot be
              listed.
            </p>
          </div>

          {proofAt && form.slug && form.contracts.trim() ? (
            <div className="grid gap-2">
              <p className="text-sm">
                Publish this at <code className="mono break-all">{proofAt}</code> before you send
                the application. It shows the application comes from your project.
              </p>
              <pre className="mono break-all whitespace-pre-wrap text-sm">{proofFile(form)}</pre>
            </div>
          ) : null}

          {tried && !ready ? (
            <Notice tone="warn">
              <ul role="alert" className="grid gap-1">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </Notice>
          ) : null}

          <div>
            {ready ? (
              <a className={buttonClass('primary')} href={applicationUrl(form)} rel="noreferrer">
                Send the application on GitHub
              </a>
            ) : (
              <button
                type="button"
                className={buttonClass('primary')}
                onClick={() => setTried(true)}
              >
                Send the application on GitHub
              </button>
            )}
          </div>
          <p className={hintClass}>
            This opens the registry’s form on GitHub with your answers filled in; you submit it
            there with a GitHub account. Nothing is stored on this site.
          </p>
        </div>
      </section>
    </div>
  );
}
