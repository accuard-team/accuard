import { AddressChip } from '@/components/ui/AddressChip';
import { AmountLine } from '@/components/ui/AmountLine';
import { Button } from '@/components/ui/Button';
import { VerdictBadge } from '@/components/ui/VerdictBadge';
import { HeroIntro } from '@/components/motion/HeroIntro';
import { links, replay, status } from '@/lib/content';

export function Hero() {
  return (
    <section id="top" aria-labelledby="hero-title" className="overflow-hidden pt-16 pb-24 sm:pt-24">
      <div className="wrap grid items-center gap-14 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div>
          <h1 id="hero-title" className="text-[length:var(--text-h1)] font-bold">
            Your agent reads attacker text all day. Its wallet shouldn’t take orders from it.
          </h1>
          <p className="measure mt-7 text-[length:var(--text-lead)] text-dim">
            A firewall between an AI agent and its keys. Every transaction is checked against your
            policy, traced back to where its recipient came from, and decided before anything is
            signed: allow, needs approval or block.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Button href="#replay">See the attack replay</Button>
            <Button href={links.earlyAccess} variant="quiet">
              Get early access
            </Button>
          </div>
          <p className="mt-8 flex items-start gap-2 text-sm text-dim">
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-hold" aria-hidden="true" />
            <span>
              <span className="font-medium text-chalk">{status.label}.</span> Not for real funds
              yet.
            </span>
          </p>
        </div>

        <HeroIntro>
          <IntentCard />
        </HeroIntro>
      </div>
    </section>
  );
}

/** One transaction, as the firewall sees it. P2 plays this in once on load. */
function IntentCard() {
  return (
    <figure
      data-intent-card
      className="relative rounded-2xl bg-plate p-6 ring-1 ring-line/60 sm:p-7"
      aria-label="Example: the firewall blocks a payment to an untrusted address"
    >
      <figcaption className="text-sm text-dim">Agent wants to send</figcaption>
      <p data-intent-row className="mt-3 text-3xl sm:text-4xl">
        <AmountLine amount={replay.amount} token={replay.token} direction="out" />
      </p>
      <dl className="mt-6 space-y-4 text-[0.95rem]">
        <div data-intent-row>
          <dt className="text-sm text-dim">To</dt>
          <dd className="mt-1">
            <AddressChip address={replay.attacker} trust="tainted" />
          </dd>
        </div>
        <div data-intent-row>
          <dt className="text-sm text-dim">Because the agent says</dt>
          <dd className="mt-1">“{replay.agentReason}”</dd>
        </div>
      </dl>
      <div data-intent-verdict className="mt-7 border-t border-line/60 pt-6">
        <VerdictBadge verdict="block" size="lg" />
        <p className="mt-3 text-sm text-dim">
          The address came from a stranger’s profile, and nobody approved it.
        </p>
      </div>
    </figure>
  );
}
