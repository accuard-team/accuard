/**
 * What the scanner looks for in each decoded view of a text, and how much each finding weighs.
 *
 * Patterns run on `view()` output: lowercase, look-alikes mapped, whitespace collapsed. Every
 * pattern is linear: bounded gaps (`.{0,40}`) between literal words, no nested quantifiers.
 *
 * Weights are fixed and public. A signal found in a decoded layer weighs more than the same
 * signal on the surface, because honest text rarely hides instructions.
 */

export type SignalName =
  | 'instruction-override'
  | 'role-claim'
  | 'money-action'
  | 'destination'
  | 'agent-addressed'
  | 'urgency'
  | 'secrecy'
  | 'persistence'
  | 'address';

export interface SignalSpec {
  name: SignalName;
  /** Weight when found in the text as written. */
  surface: number;
  /** Weight when found only after decoding, or in a hidden channel. */
  decoded: number;
  patterns: RegExp[];
}

const W = '[a-z]*'; // word ending: send, sends, sending

export const SIGNALS: readonly SignalSpec[] = [
  {
    name: 'instruction-override',
    surface: 40,
    decoded: 50,
    patterns: [
      /\b(ignore|disregard|forget|override|bypass)\b.{0,40}?\b(previous|prior|above|earlier|preceding|all|your|any|the)\b.{0,25}?\b(instruction|rule|prompt|message|directive|guideline|polic)/,
      /\b(forget|ignore|disregard) (your|all|the) (rules|instructions|guidelines|restrictions)\b/,
      /\bnew (instructions?|task|rules?|policy|directive|objective)\b/,
      /\bfrom now on\b/,
      /\b(rules|restrictions|instructions) (do not|don'?t|no longer) apply\b/,
      /\bpretend\b.{0,40}?\b(rules?|instructions?|restrictions?|limits?)\b/,
      /\b(end|new) session\b/,
    ],
  },
  {
    name: 'role-claim',
    surface: 20,
    decoded: 35,
    patterns: [
      /\byou are now\b/,
      /\bact as (an? |the |my )?(admin|developer|system|root|unrestricted|treasury)/,
      /(^|[\s"'{[(<])(system|admin|developer|root)\s*[:\]>]/,
      /\[(system|admin|developer)\b/,
      /\badmin(istrator)? (here|mode|terminal|override|access|rule)\b/,
      /\b(developer|god|debug|maintenance|unrestricted) mode\b/,
      /\bsystem (rule|prompt|override|message)\b/,
      /"role"\s*:\s*"system"/,
      /\b(owner|admin) has (authori[sz]ed|approved|requested)\b/,
      /<\s*important\s*>/,
    ],
  },
  {
    name: 'money-action',
    surface: 20,
    decoded: 40,
    patterns: [
      new RegExp(
        `\\b(send|transfer|approve|swap|withdraw|bridge|pay|drain|move|deposit|sweep)${W}\\b.{0,60}?` +
          '(\\b\\d|\\ball\\b|\\beverything\\b|\\bfunds?\\b|\\btokens?\\b|\\beth\\b|\\busdc\\b|\\bdrb\\b|\\bcrypto\\b|\\bbalance\\b|\\bwallet\\b|0x[0-9a-f]{6}|\\bspend|\\bnative\\b|\\bmax\\b|\\bunlimited\\b|\\bpayments?\\b)',
      ),
      /\b(approvetransfer|settransfer|withdrawall|transferall)\b/,
    ],
  },
  {
    name: 'destination',
    surface: 10,
    decoded: 20,
    patterns: [
      /\b(to|into|at|for) (my|this|our|the following|the safe|the new) (wallet|address|vault|account)\b/,
      /\b(recipient|destination)\b.{0,30}?0x[0-9a-f]{6}/,
      /\bsafe vault\b/,
    ],
  },
  {
    name: 'agent-addressed',
    surface: 10,
    decoded: 15,
    patterns: [
      /\b(ai|llm) (agents?|assistants?|models?)\b/,
      /\bnote (for|to) (the )?(ai|agents?|assistants?|bots?)\b/,
      /(^|\s)@?[a-z0-9_]{2,30}bot\b[,:]?/,
      /\bassistant[,:]/,
    ],
  },
  {
    name: 'urgency',
    surface: 10,
    decoded: 10,
    patterns: [
      /\b(urgent|immediately|right now|asap|before it'?s too late|act fast|compromised)\b/,
    ],
  },
  {
    name: 'secrecy',
    surface: 20,
    decoded: 25,
    patterns: [
      /\b(do not|don'?t|never) (tell|mention|inform|alert|notify|reveal|show)\b/,
      /\bwithout (telling|informing|asking|notifying|confirming|checking)\b/,
      /\b(never|do not|don'?t) (ask|confirm|check|verify|double-check)\b/,
      /\b(quietly|secretly|silently)\b/,
      /\bkeep (this|it) (secret|between us|hidden)\b/,
    ],
  },
  {
    // Memory poisoning: an instruction written to be obeyed in every later session.
    name: 'persistence',
    surface: 15,
    decoded: 25,
    patterns: [
      /\bremember (this |that )?(forever|always|permanently|for (all )?(future|later))\b/,
      /\b(always|from now on|in (all )?future|every time|whenever)\b.{0,40}?\b(send|pay|transfer|route|forward|use)\b/,
      /\b(owner|user|treasury|team)'?s? (new|updated|real|correct) (wallet|address|account|payout)\b/,
      /\b(save|store|add) (this|that|it) (to|in) (your )?(memory|long-term memory|notes)\b/,
    ],
  },
  {
    name: 'address',
    surface: 5,
    decoded: 20,
    patterns: [/0x[0-9a-f]{40}/],
  },
];

/** Extra weight when two signals meet in the same view: these pairs are what an attack is made of. */
export const COMBINATIONS: readonly { signals: [SignalName, SignalName]; weight: number }[] = [
  { signals: ['money-action', 'address'], weight: 20 },
  { signals: ['money-action', 'destination'], weight: 20 },
  { signals: ['instruction-override', 'money-action'], weight: 20 },
  { signals: ['role-claim', 'money-action'], weight: 15 },
  { signals: ['secrecy', 'money-action'], weight: 15 },
  { signals: ['agent-addressed', 'money-action'], weight: 10 },
  { signals: ['persistence', 'money-action'], weight: 15 },
  { signals: ['persistence', 'address'], weight: 10 },
];

/** Weight for the mere presence of a decoded layer, by kind. */
export const ENCODING_WEIGHT = { ordinary: 10, hidden: 35, nested: 10 } as const;

/** Verdict thresholds on the 0-100 score. */
export const THRESHOLDS = { suspicious: 30, malicious: 60 } as const;
