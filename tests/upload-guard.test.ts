import { test } from "node:test";
import assert from "node:assert/strict";
import { sniffImage } from "../lib/upload-guard";

const bytes = (...n: number[]) => new Uint8Array([...n, ...new Array(20).fill(0)]);

test("sniffImage recognises real image headers", () => {
  assert.equal(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0)), "image/jpeg");
  assert.equal(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), "image/png");
  assert.equal(sniffImage(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ")), "image/webp");
});

test("sniffImage refuses scripts, html and truncated files", () => {
  assert.equal(sniffImage(new TextEncoder().encode("<script>alert(1)</script>")), null);
  assert.equal(sniffImage(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>")), null);
  assert.equal(sniffImage(new Uint8Array([0xff, 0xd8])), null);
  assert.equal(sniffImage(new Uint8Array()), null);
});
