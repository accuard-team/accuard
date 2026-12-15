/**
 * Agent-side labels: where a value came from.
 *
 * Wrap every input the agent reads, carry the wrapper through to the transaction, and let
 * `provenanceOf` produce the `provenance` field of the intent.
 *
 * A label is a claim made by the agent process. The firewall only uses it to become MORE careful:
 * an `untrusted` label adds scrutiny, but an `owner` label never removes any.
 */

export type Label = 'owner' | 'chain-verified' | 'untrusted';

export interface Provenance {
  label: Label;
  source?: string;
}

const TAG = Symbol.for('drawlet.labelled');

export interface Labelled<T> {
  readonly [TAG]: true;
  readonly value: T;
  readonly label: Label;
  readonly source: string | undefined;
}

function make<T>(value: T, label: Label, source?: string): Labelled<T> {
  return Object.freeze({ [TAG]: true as const, value, label, source });
}

export function untrusted<T>(value: T, source: string): Labelled<T> {
  return make(value, 'untrusted', source);
}

export function fromOwner<T>(value: T, source?: string): Labelled<T> {
  return make(value, 'owner', source);
}

export function chainVerified<T>(value: T, source: string): Labelled<T> {
  return make(value, 'chain-verified', source);
}

export function isLabelled(x: unknown): x is Labelled<unknown> {
  return typeof x === 'object' && x !== null && (x as Record<symbol, unknown>)[TAG] === true;
}

const RANK: Record<Label, number> = { owner: 0, 'chain-verified': 1, untrusted: 2 };

/**
 * Combine the labels of values that were mixed together. The result is as untrusted as the
 * worst input: one tainted ingredient taints the whole value.
 */
export function combine<T>(value: T, inputs: Labelled<unknown>[]): Labelled<T> {
  let worst: Labelled<unknown> | undefined;
  for (const input of inputs) if (!worst || RANK[input.label] > RANK[worst.label]) worst = input;
  // Nothing to inherit from means nobody vouched for the value: untrusted.
  if (!worst) return make(value, 'untrusted', 'no labelled inputs');
  return make(value, worst.label, worst.source);
}

/** The intent fields a provenance label can be attached to. */
export const PROVENANCE_FIELDS = [
  'to',
  'recipient',
  'spender',
  'token',
  'amount',
  'value',
  'data',
] as const;
export type ProvenanceField = (typeof PROVENANCE_FIELDS)[number];

/**
 * Build the intent's `provenance` object. A field passed as a plain value, without a label,
 * is recorded as untrusted: unlabelled means nobody vouched for it.
 */
export function provenanceOf(
  fields: Partial<Record<ProvenanceField, unknown>>,
): Partial<Record<ProvenanceField, Provenance>> {
  const out: Partial<Record<ProvenanceField, Provenance>> = {};
  for (const field of PROVENANCE_FIELDS) {
    if (!(field in fields)) continue;
    const item = fields[field];
    if (isLabelled(item)) {
      out[field] =
        item.source === undefined
          ? { label: item.label }
          : { label: item.label, source: item.source };
    } else {
      out[field] = { label: 'untrusted', source: 'unlabelled value' };
    }
  }
  return out;
}
