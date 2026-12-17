'use client';

import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

// Register once, on the client only.
if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger, useGSAP);
}

/** Motion runs only when the person has not asked for less of it. */
export const MOTION_OK = '(prefers-reduced-motion: no-preference)';
/** The replay sticks with its text beside the panel on a wide screen... */
const REPLAY_WIDE = `(min-width: 1024px) and (min-height: 700px) and ${MOTION_OK}`;
/** ...and with one step at a time, text over panel, on phones and tablets. */
const REPLAY_COMPACT = `(max-width: 1023.98px) and (min-height: 560px) and ${MOTION_OK}`;
export const REPLAY_LIVE = `${REPLAY_WIDE}, ${REPLAY_COMPACT}`;

export { gsap, ScrollTrigger, useGSAP };
