/**
 * Browser stand-in for `node:fs` and `node:sqlite`. @accuard/policy imports them for two things
 * the site never calls: loading a policy file from disk and the SQLite store. The attack lab
 * passes the policy as an object and keeps its state in memory (lib/lab-store.ts), so these
 * only have to exist. Calling one is a bug, and says so.
 */
const missing = (name: string) => () => {
  throw new Error(`${name} is not available in the browser`);
};

export const readFileSync = missing('readFileSync');
export const statSync = missing('statSync');
export const chmodSync = missing('chmodSync');

export class DatabaseSync {
  constructor() {
    missing('DatabaseSync')();
  }
}

export default { readFileSync, statSync, chmodSync, DatabaseSync };
