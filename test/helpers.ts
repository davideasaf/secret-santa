import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import worker from '../src/index';
import type { Env } from '../src/types';

const MIGRATIONS_DIR = resolve(process.cwd(), 'migrations');
const MIGRATION_SQL = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(resolve(MIGRATIONS_DIR, f), 'utf8'))
  .join('\n');

export const TEST_ADMIN_TOKEN = 'test-admin-token-0123456789abcdef';
export const TEST_MATCH_SECRET = 'test-match-secret-0123456789abcdef-extra-entropy';

export interface TestApp {
  env: Env;
  fetch: (pathOrUrl: string, init?: RequestInit) => Promise<Response>;
  adminApi: (path: string, init?: RequestInit) => Promise<Response>;
  dispose: () => Promise<void>;
}

/**
 * Create an isolated test app backed by Wrangler's local workerd + D1 SQLite
 * (`persist: false`) with every migrations/*.sql file applied fresh, in order.
 */
export async function createTestApp(
  baseOrigin = 'https://secret-santa.example.com'
): Promise<TestApp> {
  const proxy = await getPlatformProxy<Env>({ persist: false });
  const db = proxy.env.DB;

  // Apply migration statements cleanly
  const stripped = MIGRATION_SQL.split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
  const statements = stripped
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  for (const sql of statements) {
    await db.prepare(sql).run();
  }

  const env: Env = {
    DB: db,
    ADMIN_TOKEN: TEST_ADMIN_TOKEN,
    MATCH_SECRET: TEST_MATCH_SECRET,
  };

  const doFetch = async (pathOrUrl: string, init?: RequestInit): Promise<Response> => {
    const fullUrl = pathOrUrl.startsWith('http') ? pathOrUrl : `${baseOrigin}${pathOrUrl}`;
    const headers = new Headers(init?.headers);
    const method = (init?.method ?? 'GET').toUpperCase();
    if ((method === 'POST' || method === 'PATCH' || method === 'PUT' || method === 'DELETE') && !headers.has('Origin')) {
      headers.set('Origin', new URL(fullUrl).origin);
    }
    const req = new Request(fullUrl, { ...init, headers });
    return worker.fetch(req, env);
  };

  const adminApi = async (path: string, init?: RequestInit): Promise<Response> => {
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${TEST_ADMIN_TOKEN}`);
    if (init?.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return doFetch(path, { ...init, headers });
  };

  return {
    env,
    fetch: doFetch,
    adminApi,
    dispose: () => proxy.dispose(),
  };
}

/** Extract cookie `name=value` pair from a Response Set-Cookie header. */
export function extractCookiePair(res: Response, cookieName: string): string | null {
  const header = res.headers.get('Set-Cookie');
  if (!header) return null;
  const regex = new RegExp(`(?:^|,\\s*)(${cookieName}=[^;]+)`);
  const match = regex.exec(header);
  return match ? match[1] : null;
}

/** Extract hidden input value from rendered HTML. */
export function extractHiddenInput(html: string, name: string): string | null {
  const regex = new RegExp(`name="${name}"\\s+value="([^"]*)"`);
  const match = regex.exec(html);
  return match ? match[1] : null;
}
