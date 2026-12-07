import { test } from "node:test";
import assert from "node:assert/strict";
import { appUrl, siteUrl, rootUrl, classifyHost, isPlatformHost } from "../lib/hosts.ts";

test("a preview with production DNS configured must not send reviewers or form submissions to production", () => {
  const env = { ROOT_DOMAIN: process.env.ROOT_DOMAIN, VERCEL_ENV: process.env.VERCEL_ENV };
  try {
    process.env.ROOT_DOMAIN = "business.example";
    process.env.VERCEL_ENV = "preview";
    assert.equal(siteUrl("brazos-valley"), "/s/brazos-valley");
    assert.equal(siteUrl("new-site", "customer.example"), "/s/new-site");
    assert.equal(appUrl("/sign-in"), "/sign-in");
    assert.equal(rootUrl("/"), "/");
    process.env.VERCEL_ENV = "production";
    assert.equal(siteUrl("brazos-valley"), "https://brazos-valley.business.example");
    assert.equal(siteUrl("new-site", "customer.example"), "https://customer.example");
    assert.equal(appUrl("/sign-in"), "https://app.business.example/sign-in");
  } finally {
    for (const k of ["ROOT_DOMAIN", "VERCEL_ENV"]) {
      if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k];
    }
  }
});

test("CrewLanding uses branded links without orphaning legacy hostnames", () => {
  const env = { ROOT_DOMAIN: process.env.ROOT_DOMAIN, VERCEL_ENV: process.env.VERCEL_ENV };
  try {
    process.env.VERCEL_ENV = "production";
    for (const root of ["sites.sergiogordon.us", "crewlanding.sergiogordon.us"]) {
      process.env.ROOT_DOMAIN = root;
      assert.equal(rootUrl("/"), "https://crewlanding.sergiogordon.us/");
      assert.equal(appUrl("/sign-in"), "https://app.crewlanding.sergiogordon.us/sign-in");
      assert.equal(siteUrl("brazos-valley"), "https://brazos-valley.crewlanding.sergiogordon.us");
      for (const host of ["sites.sergiogordon.us", "crewlanding.sergiogordon.us"]) {
        assert.equal(classifyHost(host).kind, "root");
        assert.equal(classifyHost("app." + host).kind, "app");
        assert.deepEqual(classifyHost("brazos-valley." + host), {
          kind: "tenant", host: "brazos-valley." + host, slug: "brazos-valley",
        });
        assert.equal(isPlatformHost("brazos-valley." + host), true);
        assert.equal(classifyHost("nested.brazos-valley." + host).kind, "custom");
        assert.equal(classifyHost(host + ".example.net").kind, "custom");
      }
    }
  } finally {
    for (const k of ["ROOT_DOMAIN", "VERCEL_ENV"]) {
      if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k];
    }
  }
});
