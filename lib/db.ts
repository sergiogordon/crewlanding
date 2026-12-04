import { SCHEMA_SQL } from "./schema";

/**
 * Tiny query layer. Production: Neon serverless driver over HTTP (DATABASE_URL
 * from the Neon Marketplace integration). Local dev without DATABASE_URL:
 * embedded PGlite (real Postgres compiled to WASM) so the app runs offline.
 */
type Row = Record<string, unknown>;

type Runner = (text: string, params: unknown[]) => Promise<Row[]>;

const g = globalThis as unknown as {
  __sbRunner?: Promise<Runner>;
  __sbSchema?: Promise<void>;
  __sbDemo?: Promise<void>;
  __sbSeedingNow?: boolean;
};

async function makeRunner(): Promise<Runner> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(url);
    return async (text, params) => (await sql.query(text, params)) as Row[];
  }
  const mod = "@electric-sql/pglite";
  const { PGlite } = (await import(/* webpackIgnore: true */ mod)) as typeof import("@electric-sql/pglite");
  const pg = new PGlite(process.env.PGLITE_DIR || ".pglite");
  let chain: Promise<unknown> = Promise.resolve();
  return (text, params) => {
    // PGlite is single-connection: serialize queries.
    const run = chain.then(() => pg.query(text, params as never[]));
    chain = run.catch(() => undefined);
    return run.then((r) => r.rows as Row[]);
  };
}

async function runner(): Promise<Runner> {
  g.__sbRunner ??= makeRunner();
  return g.__sbRunner;
}

async function ensureSchema() {
  g.__sbSchema ??= (async () => {
    const run = await runner();
    for (const stmt of SCHEMA_SQL.split(";").map((s) => s.trim()).filter(Boolean)) {
      await run(stmt, []);
    }
  })().catch((err) => {
    g.__sbSchema = undefined;
    throw err;
  });
  return g.__sbSchema;
}

/**
 * A fresh database (new deploy, new Neon branch) gets the two demo businesses
 * automatically, so reviewers never land on an empty demo. Runs once per instance.
 */
async function ensureDemoData() {
  if (g.__sbSeedingNow) return;
  g.__sbDemo ??= (async () => {
    const run = await runner();
    const { DEMO_ORG_ID } = await import("./auth");
    const rows = await run("select count(*)::int as n from tenants where org_id = $1", [DEMO_ORG_ID]);
    if (Number(rows[0]?.n ?? 0) > 0) return;
    g.__sbSeedingNow = true;
    try {
      const { seedDemo } = await import("./seed");
      await seedDemo();
    } finally {
      g.__sbSeedingNow = false;
    }
  })().catch((err) => {
    g.__sbDemo = undefined;
    console.error("demo seed failed", err);
  });
  return g.__sbDemo;
}

export async function query<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  await ensureSchema();
  await ensureDemoData();
  const run = await runner();
  return (await run(text, params)) as T[];
}

export async function one<T = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export function newId(prefix: string) {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  const s = Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 14);
  return `${prefix}_${s}`;
}
