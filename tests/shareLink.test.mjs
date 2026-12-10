import assert from "node:assert/strict";
import test from "node:test";

import {
  SHARE_VALID_DAYS,
  generateShareToken,
  hashShareToken,
  isShareLinkUsable,
  isWellFormedToken,
  shareExpiry,
  shareMessage,
} from "../app/lib/training/shareLink.ts";
import { parseNotes, restLabel } from "../app/lib/training/sheetFormat.ts";

const fixedBytes = (size) => Uint8Array.from({ length: size }, (_, i) => (i * 7 + 3) % 256);

test("token has 43 URL-safe characters and is well formed", () => {
  const token = generateShareToken(fixedBytes);
  assert.equal(token.length, 43);
  assert.ok(isWellFormedToken(token));
});

test("different random bytes give different tokens", () => {
  const a = generateShareToken(fixedBytes);
  const b = generateShareToken((size) => Uint8Array.from({ length: size }, (_, i) => (i * 11 + 5) % 256));
  assert.notEqual(a, b);
});

test("malformed tokens are rejected before any database lookup", () => {
  for (const bad of ["", "abc", "a".repeat(42), "a".repeat(44), `${"a".repeat(42)}!`, `${"a".repeat(42)}/`, null, undefined, 42]) {
    assert.equal(isWellFormedToken(bad), false, String(bad));
  }
});

test("hash is stable, hex and never equals the token", () => {
  const token = generateShareToken(fixedBytes);
  const hash = hashShareToken(token);
  assert.equal(hash, hashShareToken(token));
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.notEqual(hash, token);
  assert.notEqual(hash, hashShareToken(`${token}x`));
});

test("link is usable until it expires or is revoked", () => {
  const now = new Date("2026-12-10T10:00:00Z");
  const expires = shareExpiry(now);
  assert.equal(expires.getTime() - now.getTime(), SHARE_VALID_DAYS * 86400000);
  assert.equal(isShareLinkUsable({ expires_at: expires.toISOString(), revoked_at: null }, now), true);
  assert.equal(isShareLinkUsable({ expires_at: expires.toISOString(), revoked_at: now.toISOString() }, now), false);
  assert.equal(isShareLinkUsable({ expires_at: now.toISOString(), revoked_at: null }, now), false);
  assert.equal(isShareLinkUsable({ expires_at: "not a date", revoked_at: null }, now), false);
});

test("WhatsApp message greets by first name and carries only the link", () => {
  assert.equal(shareMessage("Mario Rossi", "https://x.test/scheda/abc"), "Ciao Mario, ecco la tua scheda di allenamento Body Energy: https://x.test/scheda/abc");
  assert.equal(shareMessage("  ", "https://x.test/s"), "Ecco la tua scheda di allenamento Body Energy: https://x.test/s");
});

test("shared formatting helpers", () => {
  assert.equal(restLabel("90"), "1′ 30″");
  assert.equal(restLabel("45"), "45″");
  assert.equal(restLabel(""), "—");
  assert.deepEqual(parseNotes("Riscaldamento: 5 minuti\nBevi acqua"), [
    { label: "Riscaldamento", text: "5 minuti" },
    { label: "", text: "Bevi acqua" },
  ]);
});
