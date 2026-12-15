// Side-effect stylesheet imports (app/globals.css) have no types of their own.
declare module '*.css';

declare namespace NodeJS {
  interface ProcessEnv {
    /** URL that accepts the early-access form as a JSON POST. Unset: no form is shown. */
    readonly NEXT_PUBLIC_WAITLIST_ENDPOINT?: string;
  }
}
