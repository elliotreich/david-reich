const CONTACT_PATH = "/api/contact";
const MAX_BODY_BYTES = 24 * 1024;
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;
const ALLOWED_ORIGINS = new Set(["https://davidreich.me", "https://www.davidreich.me"]);
const DELIVERY_ERROR = "Could not send right now. Please email david@davidreich.me.";

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

function clip(value, max) {
  return typeof value === "string" ? value.replace(/[\r\n]+/g, " ").trim().slice(0, max) : "";
}

async function readBody(request, contentType) {
  const declared = Number(request.headers.get("Content-Length"));
  if (declared > MAX_BODY_BYTES) throw new RangeError("Request body too large.");
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError("Missing request body.");
  let bytes = 0;
  let text = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new RangeError("Request body too large.");
      }
      text += decoder.decode(value, { stream: true });
    }
    const contents = text + decoder.decode();
    if (contentType === "application/x-www-form-urlencoded") {
      return Object.fromEntries(new URLSearchParams(contents));
    }
    const payload = JSON.parse(contents);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new SyntaxError();
    return payload;
  } finally {
    reader.releaseLock();
  }
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== CONTACT_PATH) return json({ error: "Not found" }, 404);
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, { Allow: "POST" });

    const origin = request.headers.get("Origin");
    if (request.headers.get("Sec-Fetch-Site") === "cross-site" || (origin && !ALLOWED_ORIGINS.has(origin))) {
      return json({ error: "Invalid form origin." }, 403);
    }
    const contentType = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
    if (contentType !== "application/json" && contentType !== "application/x-www-form-urlencoded") {
      return json({ error: "Unsupported form encoding." }, 415);
    }

    let body;
    try {
      body = await readBody(request, contentType);
    } catch (error) {
      return error instanceof RangeError
        ? json({ error: "Request body too large." }, 413)
        : json({ error: "Invalid form submission." }, 400);
    }

    // The form never fills these fields. Match the origin handler's no-send success for spam.
    if (body.website || body.company) return json({ ok: true });
    const name = clip(body.name, 120), org = clip(body.org, 160), phone = clip(body.phone, 40);
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 5000) : "";
    const number = phone.replace(/\s*(?:ext\.?|x)\s*\d{1,6}$/i, "");
    if (!name) return json({ error: "Please add your name." }, 400);
    if (email.length > 254 || !EMAIL_RE.test(email)) return json({ error: "Please enter a valid email." }, 400);
    if (!/^\+?[\d().\s-]+$/.test(number) || !/^\d{7,15}$/.test(number.replace(/\D/g, ""))) {
      return json({ error: "Please enter a valid phone number." }, 400);
    }
    if (note.length < 2) return json({ error: "Please enter a message of at least two characters." }, 400);

    // The target comes exclusively from deployment configuration, never the submitted form.
    if (!env.CONTACT_TO || !env.CONTACT_FROM || !env.CONTACT_EMAIL?.send) {
      return json({ error: DELIVERY_ERROR }, 502);
    }
    try {
      const receipt = await env.CONTACT_EMAIL.send({
        from: { email: env.CONTACT_FROM, name: "davidreich.me website" },
        to: env.CONTACT_TO,
        replyTo: email,
        subject: `Website inquiry: ${name}${org ? ` (${org})` : ""}`,
        text: `From: ${name} <${email}>\nCompany: ${org || "—"}\nPhone: ${phone}\n\n${note}\n\n— Sent from the contact form on davidreich.me.`,
      });
      return receipt?.messageId ? json({ ok: true }) : json({ error: DELIVERY_ERROR }, 502);
    } catch {
      // Never log form contents, addresses, or upstream exception details.
      return json({ error: DELIVERY_ERROR }, 502);
    }
  },
};
