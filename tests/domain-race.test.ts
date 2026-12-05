import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";

process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;
(process.env as Record<string, string>).NODE_ENV = "test";

let q: typeof import("../lib/db");
let claims: typeof import("../lib/domain-claims");

// A mocked Vercel project: a set of attached hosts, with optional gates to pause a call mid-flight.
const attached = new Set<string>();
const gates: Record<string, Promise<void> | undefined> = {};
const log: string[] = [];
let failAttach = false;
let failDetach = false;
let attachAmbiguous = false;
const tick = () => new Promise((r) => setTimeout(r, 20));
function gate() {
  let open!: () => void;
  const p = new Promise<void>((r) => (open = r));
  return { p, open };
}

before(async () => {
  q = await import("../lib/db");
  claims = await import("../lib/domain-claims");
  claims._setVercelOps({
    ownershipProven: async () => true,
    projectHasDomain: async (h: string) => {
      await gates.has;
      return attached.has(h);
    },
    attachDomain: async (h: string) => {
      log.push("attach:start");
      await gates.attach;
      if (attachAmbiguous) return { attached: false, note: "already in use elsewhere" };
      if (failAttach) return { attached: false };
      attached.add(h);
      log.push("attach:done");
      return { attached: true, fresh: true };
    },
    detachDomain: async (h: string) => {
      log.push("detach");
      await gates.detach;
      await tick();
      if (failDetach) return false;
      attached.delete(h);
      return true;
    },
  } as never);
  for (const id of ["t1", "t2"]) {
    await q.query("insert into tenants (id, slug, business_name, trade, service_area, phone, org_id) values ($1,$1,'B','landscaping','Waco','555-0100','org_x')", [id]);
  }
});

beforeEach(async () => {
  attached.clear();
  log.length = 0;
  failAttach = false;
  failDetach = false;
  attachAmbiguous = false;
  await q.query("delete from domain_cleanups");
  for (const k of Object.keys(gates)) delete gates[k];
  await q.query("delete from domains");
  await q.query("delete from domain_locks");
});

const T1 = { id: "t1", slug: "t1" };
const T2 = { id: "t2", slug: "t2" };
const verifiedHosts = async () => (await q.query<{ hostname: string }>("select hostname from domains where verified")).map((r) => r.hostname);

async function invariant() {
  for (const h of await verifiedHosts()) assert.ok(attached.has(h), `${h} is routed but not attached in Vercel`);
}

test("a stale verification that lands after the old claim's detach re-attaches before going live", async () => {
  await q.query("insert into domains (id, tenant_id, hostname, kind, verified, verify_token, attached_by_app) values ('o','t2','swap.com','custom',true,'old',true)");
  await q.query("insert into domains (id, tenant_id, hostname, kind, verify_token) values ('n','t1','swap.com','custom','new')");
  attached.add("swap.com");
  // Old claim removed first: detaches. The new claim's check result (taken earlier) is applied afterwards.
  assert.equal(await claims.removeClaim(T2, "swap.com", false), true);
  assert.ok(!attached.has("swap.com"));
  assert.equal(await claims.reconcileClaim(T1, { id: "n", hostname: "swap.com", verify_token: "new" }, false, true), true);
  assert.deepEqual(await verifiedHosts(), ["swap.com"]);
  await invariant();
});

test("verification and removal running at once never leave a verified claim without an attachment", async () => {
  await q.query("insert into domains (id, tenant_id, hostname, kind, verified, verify_token, attached_by_app) values ('o','t2','race.com','custom',true,'old',true)");
  await q.query("insert into domains (id, tenant_id, hostname, kind, verify_token) values ('n','t1','race.com','custom','new')");
  attached.add("race.com");
  const results = await Promise.all([
    claims.reconcileClaim(T1, { id: "n", hostname: "race.com", verify_token: "new" }, false, true),
    claims.removeClaim(T2, "race.com", false),
  ]);
  assert.equal(results[1], true);
  await invariant();
  // Whichever ran first, a second pass (the next dashboard load) ends with the host live and attached.
  await claims.reconcileClaim(T1, { id: "n", hostname: "race.com", verify_token: "new" }, false, true);
  assert.deepEqual(await verifiedHosts(), ["race.com"]);
  await invariant();
});

test("removing a claim while its attach is in flight detaches the host afterwards", async () => {
  await q.query("insert into domains (id, tenant_id, hostname, kind, verify_token) values ('a','t1','late.com','custom','tok')");
  const g = gate();
  gates.attach = g.p;
  const attach = claims.attachIfProven("t1", { id: "a", hostname: "late.com", verify_token: "tok" });
  while (!log.includes("attach:start")) await tick();
  const removal = claims.removeClaim(T1, "late.com", false); // waits for the attach to finish
  await tick();
  assert.ok(!log.includes("detach"), "removal must not run while the attach is in flight");
  g.open();
  await attach;
  assert.equal(await removal, true);
  assert.equal(attached.has("late.com"), false, "the attachment must not outlive its claim");
  assert.equal((await q.query("select 1 from domains where hostname='late.com'")).length, 0);
});

test("an attachment the app did not make is never detached", async () => {
  await q.query("insert into domains (id, tenant_id, hostname, kind, verify_token) values ('p','t1','pre.com','custom','tok')");
  attached.add("pre.com");
  assert.equal(await claims.removeClaim(T1, "pre.com", false), true);
  assert.ok(attached.has("pre.com"));
});

test("a lease held by a crashed request expires instead of wedging the host", async () => {
  await q.query("insert into domain_locks (hostname, holder, expires_at) values ('stuck.com','x', now() - interval '1 second')");
  await q.query("insert into domains (id, tenant_id, hostname, kind, verify_token) values ('s','t1','stuck.com','custom','tok')");
  assert.equal(await claims.removeClaim(T1, "stuck.com", false), true);
});

const expireLease = (h: string) => q.query("update domain_locks set expires_at = now() - interval '1 second' where hostname = $1", [h]);

test("removal's detach finishing after its lease expired and another claim verified leaves that claim attached", async () => {
  await q.query("insert into domains (id, tenant_id, hostname, kind, verified, verify_token, attached_by_app) values ('o','t2','slow.com','custom',true,'old',true)");
  await q.query("insert into domains (id, tenant_id, hostname, kind, verify_token) values ('n','t1','slow.com','custom','new')");
  attached.add("slow.com");
  const g = gate();
  gates.detach = g.p;
  const removal = claims.removeClaim(T2, "slow.com", false);
  while (!log.includes("detach")) await tick();
  await expireLease("slow.com"); // the lease runs out while Vercel is still detaching
  assert.equal(await claims.reconcileClaim(T1, { id: "n", hostname: "slow.com", verify_token: "new" }, false, true), true);
  g.open(); // the former holder's detach completes after the takeover
  await removal;
  await invariant();
  assert.deepEqual(await verifiedHosts(), ["slow.com"]);
});

test("an attach that outlives its removed claim's lease is rolled back even when a pending claim exists", async () => {
  await q.query("insert into domains (id, tenant_id, hostname, kind, verify_token) values ('a','t1','orph.com','custom','tok')");
  const g = gate();
  gates.attach = g.p;
  const attach = claims.attachIfProven("t1", { id: "a", hostname: "orph.com", verify_token: "tok" });
  while (!log.includes("attach:start")) await tick();
  await expireLease("orph.com");
  assert.equal(await claims.removeClaim(T1, "orph.com", false), true); // takes over; attached_by_app still false
  await q.query("insert into domains (id, tenant_id, hostname, kind, verify_token) values ('b','t2','orph.com','custom','other')");
  g.open();
  await attach;
  assert.equal(attached.has("orph.com"), false, "an unowned attachment must not be left behind");
});

test("a failed restore after a takeover steps the verified claim back to pending", async () => {
  await q.query("insert into domains (id, tenant_id, hostname, kind, verified, verify_token, attached_by_app) values ('o','t2','fail.com','custom',true,'old',true)");
  await q.query("insert into domains (id, tenant_id, hostname, kind, verify_token) values ('n','t1','fail.com','custom','new')");
  attached.add("fail.com");
  const g = gate();
  gates.detach = g.p;
  const removal = claims.removeClaim(T2, "fail.com", false);
  while (!log.includes("detach")) await tick();
  await expireLease("fail.com");
  assert.equal(await claims.reconcileClaim(T1, { id: "n", hostname: "fail.com", verify_token: "new" }, false, true), true);
  failAttach = true; // Vercel refuses the restore
  g.open();
  await removal;
  assert.deepEqual(await verifiedHosts(), [], "a claim that can't be restored must not stay routed");
  await invariant();
});

test("removing the claim while a restore is in flight doesn't leave an orphan attachment", async () => {
  await q.query("insert into domains (id, tenant_id, hostname, kind, verified, verify_token, attached_by_app) values ('o','t2','orph2.com','custom',true,'old',true)");
  await q.query("insert into domains (id, tenant_id, hostname, kind, verify_token) values ('n','t1','orph2.com','custom','new')");
  attached.add("orph2.com");
  const d = gate();
  gates.detach = d.p;
  const removal = claims.removeClaim(T2, "orph2.com", false);
  while (!log.includes("detach")) await tick();
  await expireLease("orph2.com");
  assert.equal(await claims.reconcileClaim(T1, { id: "n", hostname: "orph2.com", verify_token: "new" }, false, true), true);
  const a = gate();
  gates.attach = a.p;
  d.open();
  while (!log.includes("attach:start")) await tick(); // the restore is now in flight
  assert.equal(await claims.removeClaim(T1, "orph2.com", false), true); // new claim removed under a new lease
  a.open();
  await removal;
  assert.equal(attached.has("orph2.com"), false, "the restored attachment has no owner and must be removed");
  assert.deepEqual(await verifiedHosts(), []);
});

test("an ambiguous attach response (not confirmed on this project) steps the claim back", async () => {
  await q.query("insert into domains (id, tenant_id, hostname, kind, verified, verify_token, attached_by_app) values ('o','t2','amb.com','custom',true,'old',true)");
  await q.query("insert into domains (id, tenant_id, hostname, kind, verify_token) values ('n','t1','amb.com','custom','new')");
  attached.add("amb.com");
  const g = gate();
  gates.detach = g.p;
  const removal = claims.removeClaim(T2, "amb.com", false);
  while (!log.includes("detach")) await tick();
  await expireLease("amb.com");
  assert.equal(await claims.reconcileClaim(T1, { id: "n", hostname: "amb.com", verify_token: "new" }, false, true), true);
  attachAmbiguous = true;
  g.open();
  await removal;
  assert.deepEqual(await verifiedHosts(), [], "an unconfirmed restore must not leave a routed claim");
  await invariant();
});

test("a failed cleanup detach is queued and retried until the orphan is gone", async () => {
  await q.query("insert into domains (id, tenant_id, hostname, kind, verified, verify_token, attached_by_app) values ('o','t2','cl.com','custom',true,'old',true)");
  attached.add("cl.com");
  failDetach = true;
  assert.equal(await claims.removeClaim(T2, "cl.com", false), true);
  assert.equal(attached.has("cl.com"), true);
  assert.equal((await q.query("select 1 from domain_cleanups where hostname = 'cl.com'")).length, 1, "failed detach must be queued");
  await claims.retryCleanups(); // still failing: stays queued
  assert.equal((await q.query("select 1 from domain_cleanups where hostname = 'cl.com'")).length, 1);
  failDetach = false;
  await claims.retryCleanups();
  assert.equal(attached.has("cl.com"), false);
  assert.equal((await q.query("select 1 from domain_cleanups where hostname = 'cl.com'")).length, 0);
});

test("a failed second detach after a removed restore is queued, not dropped", async () => {
  await q.query("insert into domains (id, tenant_id, hostname, kind, verified, verify_token, attached_by_app) values ('o','t2','orph3.com','custom',true,'old',true)");
  await q.query("insert into domains (id, tenant_id, hostname, kind, verify_token) values ('n','t1','orph3.com','custom','new')");
  attached.add("orph3.com");
  const d = gate();
  gates.detach = d.p;
  const removal = claims.removeClaim(T2, "orph3.com", false);
  while (!log.includes("detach")) await tick();
  await expireLease("orph3.com");
  assert.equal(await claims.reconcileClaim(T1, { id: "n", hostname: "orph3.com", verify_token: "new" }, false, true), true);
  const a = gate();
  gates.attach = a.p;
  d.open();
  while (!log.includes("attach:start")) await tick();
  assert.equal(await claims.removeClaim(T1, "orph3.com", false), true);
  failDetach = true; // the cleanup detach will fail
  attached.delete("orph3.com");
  a.open();
  await removal;
  assert.equal(attached.has("orph3.com"), true);
  assert.equal((await q.query("select 1 from domain_cleanups where hostname = 'orph3.com'")).length, 1);
  failDetach = false;
  await claims.retryCleanups();
  assert.equal(attached.has("orph3.com"), false);
});

test("a queued retry whose detach outlives the lease heals a claim that verified meanwhile", async () => {
  await q.query("insert into domain_cleanups (hostname) values ('rt.com')");
  await q.query("insert into domains (id, tenant_id, hostname, kind, verify_token) values ('n','t1','rt.com','custom','new')");
  attached.add("rt.com");
  const d = gate();
  gates.detach = d.p;
  const retry = claims.retryCleanups();
  while (!log.includes("detach")) await tick();
  await expireLease("rt.com");
  delete gates.detach;
  // The claim verifies against the still-attached host while the retry's detach is paused.
  assert.equal(await claims.reconcileClaim(T1, { id: "n", hostname: "rt.com", verify_token: "new" }, false, true), true);
  d.open();
  await retry;
  assert.deepEqual(await verifiedHosts(), ["rt.com"]);
  await invariant();
  assert.equal((await q.query("select 1 from domain_cleanups where hostname = 'rt.com'")).length, 0);
});

test("a verified claim inherits ownership of a queued attachment, so its removal detaches it", async () => {
  await q.query("insert into domain_cleanups (hostname) values ('inh.com')");
  await q.query("insert into domains (id, tenant_id, hostname, kind, verified, verify_token) values ('n','t1','inh.com','custom',true,'new')");
  attached.add("inh.com");
  await claims.retryCleanups();
  assert.equal((await q.query("select 1 from domain_cleanups where hostname = 'inh.com'")).length, 0);
  assert.equal(await claims.removeClaim(T1, "inh.com", false), true);
  assert.equal(attached.has("inh.com"), false, "orphan must not be left attached");
});

test("cleanup stays queued while membership can't be confirmed", async () => {
  await q.query("insert into domain_cleanups (hostname) values ('unk.com')");
  await q.query("insert into domains (id, tenant_id, hostname, kind, verified, verify_token) values ('n','t1','unk.com','custom',true,'new')");
  attached.add("unk.com");
  const orig = attached.has.bind(attached);
  attached.has = () => { throw new Error("x"); };
  await claims.retryCleanups().catch(() => undefined);
  attached.has = orig;
  assert.equal((await q.query("select 1 from domain_cleanups where hostname = 'unk.com'")).length, 1);
});
