// Prova end-to-end del proxy reale (proxy.ts) con sessioni firmate vere e il database simulato:
// l'istruttore resta confinato al Training, gli altri ruoli no. "next/server" e' sostituito da un finto minimo.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { before } from "node:test";
import { pathToFileURL } from "node:url";

const root = new URL("..", import.meta.url).pathname;
let proxy;
let createSessionToken;
let SESSION_COOKIE_NAME;

before(async () => {
  // Valori casuali generati a ogni esecuzione: nessun segreto scritto nel file.
  process.env.BODYGATE_SESSION_SECRET = randomBytes(32).toString("hex");
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = randomBytes(32).toString("hex");

  const dir = mkdtempSync(join(tmpdir(), "bodygate-proxy-"));
  mkdirSync(join(dir, "app/lib/auth"), { recursive: true });
  mkdirSync(join(dir, "node_modules/next"), { recursive: true });
  // Il proxy importa senza estensione (lo risolve Next): per Node nella copia di prova si aggiunge ".ts".
  writeFileSync(join(dir, "proxy.ts"), readFileSync(join(root, "proxy.ts"), "utf8").replace(/(from "\.\/app\/lib\/auth\/[\w-]+)"/g, '$1.ts"'));
  for (const file of ["cookie-security.ts", "session.ts", "roleScopes.ts"]) cpSync(join(root, "app/lib/auth", file), join(dir, "app/lib/auth", file));
  writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "module" }));
  writeFileSync(join(dir, "node_modules/next/package.json"), JSON.stringify({ name: "next", type: "module", exports: { "./server": "./server.js" } }));
  writeFileSync(join(dir, "node_modules/next/server.js"), `
    class Cookies { set() {} }
    export class NextResponse {
      constructor(kind, status, location, body) { this.kind = kind; this.status = status; this.location = location; this.body = body; this.cookies = new Cookies(); }
      static next() { return new NextResponse("next", 200); }
      static redirect(url, status = 307) { return new NextResponse("redirect", status, String(url)); }
      static json(body, init = {}) { return new NextResponse("json", init.status ?? 200, undefined, body); }
    }
  `);

  global.fetch = async (url) => {
    // Simula app_users: l'utente della sessione e' attivo.
    if (String(url).includes("/rest/v1/app_users")) return new Response(JSON.stringify([{ id: "u1" }]), { status: 200 });
    throw new Error(`fetch inatteso: ${url}`);
  };
  proxy = (await import(pathToFileURL(join(dir, "proxy.ts")).href)).proxy;
  ({ createSessionToken, SESSION_COOKIE_NAME } = await import(pathToFileURL(join(dir, "app/lib/auth/session.ts")).href));
});

async function call(pathname, role) {
  const url = `https://bodygate.test${pathname}`;
  const token = role ? await createSessionToken("u1", role) : undefined;
  const request = Object.assign(new Request(url), {
    nextUrl: new URL(url),
    cookies: { get: (name) => (name === SESSION_COOKIE_NAME && token ? { value: token } : undefined) },
  });
  return proxy(request);
}

test("senza sessione: pagine al login, API 401 (invariato)", async () => {
  const page = await call("/training", undefined);
  assert.equal(page.kind, "redirect");
  assert.match(page.location, /\/login$/);
  assert.equal((await call("/api/training", undefined)).status, 401);
});

test("istruttore: Training e le sue API passano", async () => {
  for (const path of ["/training", "/training/programs", "/api/training", "/api/training/import-atlas", "/api/auth/me", "/settings/password"]) {
    assert.equal((await call(path, "trainer")).kind, "next", path);
  }
});

test("istruttore: le altre pagine lo riportano a Training", async () => {
  for (const path of ["/", "/customers", "/payments", "/access-control", "/settings", "/system/staff", "/reception"]) {
    const response = await call(path, "trainer");
    assert.equal(response.kind, "redirect", path);
    assert.match(response.location, /\/training$/, path);
  }
});

test("istruttore: le altre API rispondono 403", async () => {
  for (const path of ["/api/customers/list", "/api/payments", "/api/dashboard/overview", "/api/settings/branches", "/api/admin/test", "/api/dnake/list-users"]) {
    const response = await call(path, "trainer");
    assert.equal(response.status, 403, path);
    assert.equal(response.body.ok, false);
  }
});

test("amministrazione, manager e reception non sono limitati", async () => {
  for (const role of ["admin", "manager", "reception", "staff"]) {
    for (const path of ["/", "/customers", "/api/customers/list", "/training"]) assert.equal((await call(path, role)).kind, "next", `${role} ${path}`);
  }
});
