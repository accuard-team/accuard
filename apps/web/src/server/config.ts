import 'server-only';

export function intFromEnv(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${name} must be an integer from ${min} to ${max}`);
  }
  return n;
}

/** How long an unused workspace is kept (DRAWLET_WEB_SESSION_IDLE_MINUTES, default 30). */
export function idleMinutes(env: NodeJS.ProcessEnv = process.env): number {
  return intFromEnv(env, 'DRAWLET_WEB_SESSION_IDLE_MINUTES', 30, 1, 24 * 60);
}
