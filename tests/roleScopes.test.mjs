import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import { TRAINING_HOME_PATH, isPathAllowedForTrainingOnly, isTrainingOnlyRole } from "../app/lib/auth/roleScopes.ts";

test("solo il ruolo istruttore e' limitato al Training", () => {
  assert.equal(isTrainingOnlyRole("trainer"), true);
  assert.equal(isTrainingOnlyRole(" Trainer "), true);
  assert.equal(isTrainingOnlyRole("istruttore"), true);
  for (const role of ["admin", "manager", "reception", "commerciale", "staff", "", null, undefined]) {
    assert.equal(isTrainingOnlyRole(role), false, String(role));
  }
});

test("l'istruttore raggiunge Training, le sue API, login e cambio password", () => {
  for (const path of ["/training", "/training/", "/training/programs", "/training/programs/abc/edit", "/api/training", "/api/training/import-atlas", "/api/auth/me", "/api/auth/logout", "/api/auth/change-password", "/login", "/settings/password"]) {
    assert.equal(isPathAllowedForTrainingOnly(path), true, path);
  }
  assert.equal(TRAINING_HOME_PATH, "/training");
});

test("l'istruttore non raggiunge nient'altro", () => {
  const blocked = [
    "/", "/customers", "/customers/123/details", "/payments", "/subscriptions", "/access-control", "/access-logs", "/badges", "/accounting", "/analytics",
    "/settings", "/settings/permissions", "/settings/pricing", "/system", "/system/staff", "/system/audit", "/reception", "/notifications", "/courses/admin",
    "/api/customers/list", "/api/payments", "/api/staff", "/api/dashboard/overview", "/api/reception/dashboard", "/api/dnake/list-users", "/api/settings/anything",
  ];
  for (const path of blocked) assert.equal(isPathAllowedForTrainingOnly(path), false, path);
});

test("prefissi simili o percorsi costruiti ad arte non aggirano il controllo", () => {
  for (const path of ["/training-secret", "/trainingx/anything", "/api/training-admin", "/api/trainings", "/loginx", "/api/authx", "/training/../customers", "/training/../../api/payments", "//customers", "/settings/passwordx", "/settings"]) {
    assert.equal(isPathAllowedForTrainingOnly(path), false, path);
  }
  // Barre doppie dentro un percorso permesso restano permesse, ma non portano altrove.
  assert.equal(isPathAllowedForTrainingOnly("/training//programs"), true);
  assert.equal(isPathAllowedForTrainingOnly("//training/programs"), true);
});

test("il proxy applica il limite agli istruttori dopo il controllo della sessione", () => {
  const proxy = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8");
  assert.match(proxy, /isTrainingOnlyRole\(claims\.role\)/);
  assert.match(proxy, /isPathAllowedForTrainingOnly\(pathname\)/);
  const check = proxy.indexOf("isTrainingOnlyRole(claims.role)");
  assert.ok(check > proxy.indexOf("isActiveAppUser(claims.userId)"), "il limite va applicato solo a sessioni valide e attive");
  assert.match(proxy, /status: 403/);
  assert.match(proxy, /TRAINING_HOME_PATH/);
});

test("la migrazione lascia all'istruttore il solo permesso manage_training", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261209150000_trainer_training_only.sql", import.meta.url), "utf8");
  assert.match(sql, /role_key = 'trainer'/);
  assert.match(sql, /permission_key = 'manage_training'/);
  assert.match(sql, /permission_id <> training_id/);
  const seed = readFileSync(new URL("../supabase/baseline/05_reference_seed.sql", import.meta.url), "utf8");
  const trainerLines = seed.split("\n").filter((line) => line.includes("('trainer','") && !line.includes("Istruttore"));
  assert.deepEqual(trainerLines.map((l) => l.trim()), ["('trainer','manage_training')"]);
});
