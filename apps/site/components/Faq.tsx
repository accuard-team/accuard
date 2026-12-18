import { checks, quick, status } from '@/lib/content';
import { guides } from '@/lib/guides';

/**
 * Questions, answered in the words the docs already use: the status line, the quick start's
 * lead, the scanner's description and the "How it works" guide.
 */
const how = guides.find((g) => g.id === 'how')!;
const step = (title: string) => how.steps.find((s) => s.title === title)!.text;

const items = [
  { q: 'Is it ready for real funds?', a: status.text },
  { q: 'Does the agent ever hold the key?', a: quick.lead },
  {
    q: 'What if the attack is hidden in encoded text?',
    a: checks.find((c) => c.name === 'Scanner')!.body,
  },
  { q: 'Can a hijacked agent approve its own payment?', a: step('You answer a hold') },
  { q: 'What exactly gets signed?', a: step('Only then is it signed') },
  { q: 'Is there a record of every decision?', a: step('Everything is written down') },
];

export function Faq() {
  return (
    <section id="faq" className="x-faq" data-ground="night" aria-labelledby="faq-title">
      <div className="x-light x-light--top" aria-hidden="true">
        <span />
      </div>
      <div className="wrap x-faq__in">
        <h2 id="faq-title">
          Questions
          <br />
          before you install
        </h2>
        <div className="x-faq__list">
          {items.map((it) => (
            <details key={it.q}>
              <summary>
                {it.q}
                <span aria-hidden="true" />
              </summary>
              <p>{it.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
