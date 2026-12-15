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
/** The replay sticks only where there is room for it. */
export const REPLAY_LIVE = `(min-width: 1024px) and (min-height: 700px) and ${MOTION_OK}`;

export { gsap, ScrollTrigger, useGSAP };
