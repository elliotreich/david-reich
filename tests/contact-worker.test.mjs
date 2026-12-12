import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/contact.mjs";

const config = { CONTACT_TO: "office@example.net", CONTACT_FROM: "website@example.net" };
const sample = { name: "Synthetic Test", org: "QA", email: "reply@example.org", phone: "+1 (212) 555-0100 x9", note: "Synthetic, never delivered." };
const req = (body, { method = "POST", path = "/api/contact", headers = {} } = {}) =>
  new Request("https://davidreich.me" + path, {
    method, headers: { "Content-Type": "application/json", ...headers },
    ...(body == null ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
function harness(send = async () => ({ messageId: "fake-local-receipt" })) {
  const messages = [];
  const env = { ...config, CONTACT_EMAIL: { send(message) { messages.push(message); return send(message); } } };
  return { messages, run: (body, options) => worker.fetch(req(body, options), env) };
}

test("site form reaches one fixed recipient with visitor reply-to and no CC/BCC", async () => {
  const { run, messages } = harness();
  const res = await run({ ...sample, to: "attacker@example.net", cc: "attacker@example.net" }, { headers: { Origin: "https://www.davidreich.me" } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to, config.CONTACT_TO);
  assert.equal(messages[0].replyTo, sample.email);
  assert.equal(messages[0].cc, undefined);
  assert.equal(messages[0].bcc, undefined);
  assert.match(messages[0].text, /Synthetic, never delivered\./);
});

test("outside path and methods never deliver", async () => {
  const { run, messages } = harness();
  assert.equal((await run(sample, { path: "/" })).status, 404);
  const get = await run(null, { method: "GET" });
  assert.equal(get.status, 405);
  assert.equal(get.headers.get("Allow"), "POST");
  assert.deepEqual(messages, []);
});

test("malformed or incomplete submissions never deliver", async () => {
  const { run, messages } = harness();
  for (const input of ["{", "null", "[]", {}, { ...sample, note: "x" }, { ...sample, email: "bad" }, { ...sample, phone: "bad" }]) {
    assert.equal((await run(input)).status, 400);
  }
  assert.equal((await run(sample, { headers: { "Content-Type": "text/plain" } })).status, 415);
  assert.deepEqual(messages, []);
});

test("oversized bodies are refused before email", async () => {
  const { run, messages } = harness();
  assert.equal((await run({ ...sample, note: "é".repeat(25000) })).status, 413);
  assert.equal((await run(sample, { headers: { "Content-Length": "50000" } })).status, 413);
  assert.deepEqual(messages, []);
});

test("foreign browser origins and honeypots never deliver", async () => {
  const { run, messages } = harness();
  assert.equal((await run(sample, { headers: { Origin: "https://other.example" } })).status, 403);
  assert.equal((await run(sample, { headers: { "Sec-Fetch-Site": "cross-site" } })).status, 403);
  assert.deepEqual(await (await run({ ...sample, website: "bot.example" })).json(), { ok: true });
  assert.deepEqual(messages, []);
});

test("transport failure, missing binding and missing receipt never claim success", async () => {
  const invalid = await worker.fetch(req(sample), config);
  assert.equal(invalid.status, 502);
  const failure = await harness(async () => { throw new Error("private provider details"); }).run(sample);
  assert.equal(failure.status, 502);
  assert.doesNotMatch(await failure.text(), /private provider details/);
  assert.equal((await harness(async () => ({})).run(sample)).status, 502);
});

test("the HTML form still submits with JavaScript disabled", async () => {
  const { run, messages } = harness();
  const payload = new URLSearchParams(sample).toString();
  const res = await run(payload, {
    headers: { Origin: "https://davidreich.me", "Content-Type": "application/x-www-form-urlencoded" },
  });
  assert.equal(res.status, 200);
  assert.equal(messages[0].replyTo, sample.email);
  assert.equal(messages[0].to, config.CONTACT_TO);
});
