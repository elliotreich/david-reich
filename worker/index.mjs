// Cloudflare Worker: static site (public/) + POST /api/contact + www -> apex redirect.
// Ported from the Vercel deployment (vercel.json headers/redirects + api/contact.js).
// Email goes out through the CONTACT_EMAIL send_email binding (Cloudflare Email Sending); optional var CONTACT_TO.

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://cloudflareinsights.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

const FROM = { email: 'website@davidreich.me', name: 'davidreich.me website' };
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const json = (body, status = 200, extra = {}) =>
  Response.json(body, { status, headers: { ...SECURITY_HEADERS, 'Cache-Control': 'no-store', ...extra } });

async function contact(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { Allow: 'POST' });

  let body = {};
  try { body = await request.json(); } catch { body = {}; }
  if (!body || typeof body !== 'object') body = {};

  // Honeypot: real visitors never fill this hidden field. Pretend success for bots.
  if (body.website || body.company) return json({ ok: true });

  const email = String(body.email || '').trim().slice(0, 254);
  const note = String(body.note || '').trim().slice(0, 5000);
  const clip = (v, n) => String(v || '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);
  const name = clip(body.name, 120), org = clip(body.org, 160), phone = clip(body.phone, 40);
  if (!name) return json({ error: 'Please add your name.' }, 400);
  if (!EMAIL_RE.test(email)) return json({ error: 'Please enter a valid email.' }, 400);
  const number = phone.replace(/\s*(?:ext\.?|x)\s*\d{1,6}$/i, '');
  if (!/^\+?[\d().\s-]+$/.test(number) || !/^\d{7,15}$/.test(number.replace(/\D/g, ''))) return json({ error: 'Please enter a valid phone number.' }, 400);
  if (note.length < 2) return json({ error: 'Please enter a message of at least two characters.' }, 400);

  const failure = () => json({ error: 'Could not send right now. Please email david@davidreich.me.' }, 502);
  if (!env.CONTACT_EMAIL?.send) return failure();
  try {
    const receipt = await env.CONTACT_EMAIL.send({
      from: FROM,
      to: env.CONTACT_TO || 'david@davidreich.me',
      replyTo: email,
      subject: `Website inquiry: ${name}${org ? ` (${org})` : ''}`,
      text: `From: ${name} <${email}>\nCompany: ${org || '—'}\nPhone: ${phone || '—'}\n\n${note}\n\n— Sent from the contact form on davidreich.me. Reply to this email to answer them directly.`,
      html: `<p><strong>From:</strong> ${esc(name)} &lt;<a href="mailto:${esc(email)}">${esc(email)}</a>&gt;<br><strong>Company:</strong> ${esc(org || '—')}<br><strong>Phone:</strong> ${esc(phone || '—')}</p><p style="white-space:pre-wrap">${esc(note)}</p><hr><p style="color:#666;font-size:13px">Sent from the contact form on davidreich.me. Reply to this email to answer them directly.</p>`,
    });
    if (!receipt?.messageId) return failure();
  } catch {
    console.error('Contact delivery failed');
    return failure();
    return failure();
  }
  return json({ ok: true });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === 'www.davidreich.me') {
      return Response.redirect(`https://davidreich.me${url.pathname}${url.search}`, 308);
    }
    if (url.pathname === '/api/contact') return contact(request, env);

    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
    return out;
  },
};
