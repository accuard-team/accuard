#!/usr/bin/env node
import { randomBytes } from 'node:crypto';
import { hashKey } from './server.ts';

/** Make an API key. Prints the key once (give it to the agent or owner) and its hash (for the config). */
const [agentId, role] = process.argv.slice(2);
if (!agentId || (role !== 'agent' && role !== 'owner')) {
  console.error('usage: node src/keys.ts <agentId> <agent|owner>');
  process.exit(1);
}
const key = `ac_${role === 'owner' ? 'own' : 'agt'}_${randomBytes(32).toString('base64url')}`;
console.log(`key (shown once, store it safely): ${key}`);
console.log(`config entry: ${JSON.stringify({ agentId, role, sha256: hashKey(key) })}`);
