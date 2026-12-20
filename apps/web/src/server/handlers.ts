import 'server-only';
import { makeHandlers } from './api.ts';
import type { Handlers } from './api.ts';
import { getApp } from './app.ts';

let cached: Handlers | null = null;

/** The handlers bound to the process-wide app. */
export function handlers(): Handlers {
  cached ??= makeHandlers(getApp());
  return cached;
}
