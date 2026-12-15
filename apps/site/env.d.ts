// Side-effect stylesheet imports (app/globals.css) have no types of their own.
declare module '*.css';

declare namespace NodeJS {
  interface ProcessEnv {
    /** Where "Get early access" goes. Unset: the button points at the GitHub organisation. */
    readonly NEXT_PUBLIC_WAITLIST_URL?: string;
  }
}
