import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import test from "node:test";

import { TEMP_PASSWORD_LENGTH, createStaffLogin, generateTemporaryPassword } from "../app/lib/server/createStaffLogin.ts";
import { validateNewPassword } from "../app/lib/auth/passwordPolicy.ts";

function setup({ staff, logins = [] } = {}) {
  const calls = { inserted: [], updated: [], audited: [], hashed: [] };
  const store = {
    getStaff: async (id) => (staff && staff.id === id ? staff : null),
    findLogin: async (email) => (logins.includes(email) ? { id: "old-id" } : null),
    updateLogin: async (input) => { calls.updated.push(input); },
    insertLogin: async (input) => { calls.inserted.push(input); return { id: "new-login-id" }; },
    audit: async (input) => { calls.audited.push(input); },
  };
  const deps = { store, randomInt: (max) => randomInt(max), hash: async (plain) => { calls.hashed.push(plain); return `hash(${plain.length})`; } };
  return { deps, calls };
}
const ALBERTO = { id: "s1", email: "Albert.Torrente00@Gmail.com", full_name: "Alberto Torrente", is_active: true, role_key: "trainer" };
const ADMIN = { email: "admin@bodygate.it", isAdmin: true };

test("password temporanea: lunghezza, alfabeto senza caratteri ambigui, rispetta la policy, diversa a ogni volta", () => {
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) {
    const password = generateTemporaryPassword((max) => randomInt(max));
    assert.equal(password.length, TEMP_PASSWORD_LENGTH);
    assert.match(password, /^[A-HJ-NP-Za-km-z2-9]+$/, "niente 0 O 1 l I");
    seen.add(password);
  }
  assert.equal(seen.size, 200);
  assert.equal(validateNewPassword({ current: "", next: generateTemporaryPassword((max) => randomInt(max)) }), null);
});

test("un amministratore crea l'accesso: ruolo dallo staff, email normalizzata, hash (mai la password in chiaro) e audit", async () => {
  const { deps, calls } = setup({ staff: ALBERTO });
  const result = await createStaffLogin(deps, { staffUserId: "s1", actor: ADMIN });
  assert.equal(result.ok, true);
  assert.equal(result.email, "albert.torrente00@gmail.com");
  assert.equal(result.role, "trainer");
  assert.equal(result.temporaryPassword.length, TEMP_PASSWORD_LENGTH);
  assert.equal(calls.inserted.length, 1);
  assert.equal(calls.inserted[0].email, "albert.torrente00@gmail.com");
  assert.equal(calls.inserted[0].role, "trainer");
  assert.notEqual(calls.inserted[0].passwordHash, result.temporaryPassword);
  assert.match(calls.inserted[0].passwordHash, /^hash\(/);
  assert.equal(calls.audited.length, 1);
  assert.equal(JSON.stringify(calls.audited).includes(result.temporaryPassword), false, "la password non va nell'audit");
  assert.deepEqual(calls.audited[0], { action: "login_created", entityId: "new-login-id", actorEmail: "admin@bodygate.it", targetEmail: "albert.torrente00@gmail.com", role: "trainer" });
});

test("chi non e' amministratore non puo' creare accessi, nemmeno per un ruolo basso", async () => {
  const { deps, calls } = setup({ staff: ALBERTO });
  const result = await createStaffLogin(deps, { staffUserId: "s1", actor: { email: "reception@bodygate.it", isAdmin: false } });
  assert.deepEqual([result.ok, result.status], [false, 403]);
  assert.equal(calls.inserted.length, 0);
  assert.equal(calls.hashed.length, 0);
});

test("accesso gia' esistente: la password viene reimpostata, nessun duplicato, audit password_reset", async () => {
  const { deps, calls } = setup({ staff: ALBERTO, logins: ["albert.torrente00@gmail.com"] });
  const result = await createStaffLogin(deps, { staffUserId: "s1", actor: ADMIN });
  assert.equal(result.ok, true);
  assert.equal(result.created, false);
  assert.equal(calls.inserted.length, 0);
  assert.deepEqual(calls.updated, [{ id: "old-id", passwordHash: `hash(${TEMP_PASSWORD_LENGTH})`, role: "trainer" }]);
  assert.equal(calls.audited[0].action, "password_reset");
  assert.equal(JSON.stringify(calls.audited).includes(result.temporaryPassword), false);
});

test("niente accesso per staff inesistente, disattivato o senza ruolo", async () => {
  let ctx = setup({ staff: ALBERTO });
  let result = await createStaffLogin(ctx.deps, { staffUserId: "altro", actor: ADMIN });
  assert.deepEqual([result.ok, result.status], [false, 404]);

  ctx = setup({ staff: { ...ALBERTO, is_active: false } });
  result = await createStaffLogin(ctx.deps, { staffUserId: "s1", actor: ADMIN });
  assert.deepEqual([result.ok, result.status], [false, 409]);

  ctx = setup({ staff: { ...ALBERTO, role_key: null } });
  result = await createStaffLogin(ctx.deps, { staffUserId: "s1", actor: ADMIN });
  assert.deepEqual([result.ok, result.status], [false, 409]);

  ctx = setup({ staff: ALBERTO });
  result = await createStaffLogin(ctx.deps, { staffUserId: "", actor: ADMIN });
  assert.deepEqual([result.ok, result.status], [false, 400]);
  for (const c of [ctx]) assert.equal(c.calls.inserted.length, 0);
});
