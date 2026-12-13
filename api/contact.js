// Contact form → email to David via Cloudflare Email Sending.
// Env: CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_EMAIL_API_TOKEN. Optional: CONTACT_TO.
// Never emails the visitor (prevents the form being used as a spam relay).

const TO = process.env.CONTACT_TO || 'david@davidreich.me';
const FROM = { address: 'website@davidreich.me', name: 'davidreich.me website' };
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;

const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};

  // Honeypot: real visitors never fill this hidden field. Pretend success for bots.
  if (body.website || body.company) return res.status(200).json({ ok: true });

  const email = String(body.email || '').trim().slice(0, 254);
  const note = String(body.note || '').trim().slice(0, 5000);
  const clip = (v, n) => String(v || '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);
  const name = clip(body.name, 120), org = clip(body.org, 160), phone = clip(body.phone, 40);
  if (!name) return res.status(400).json({ error: 'Please add your name.' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid email.' });
  const number = phone.replace(/\s*(?:ext\.?|x)\s*\d{1,6}$/i,'');
  if (!/^\+?[\d().\s-]+$/.test(number) || !/^\d{7,15}$/.test(number.replace(/\D/g,''))) return res.status(400).json({error:'Please enter a valid phone number.'});
  if (note.length < 2) return res.status(400).json({ error: 'Please enter a message of at least two characters.' });

  const failure = () => res.status(502).json({ error: 'Could not send right now. Please email david@davidreich.me.' });
  const { CLOUDFLARE_ACCOUNT_ID: acct, CLOUDFLARE_EMAIL_API_TOKEN: token } = process.env;
  if (!acct || !token) return failure();
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acct}/email/sending/send`, {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: FROM,
      to: TO,
      reply_to: email,
      subject: `Website inquiry: ${name}${org ? ` (${org})` : ''}`,
      text: `From: ${name} <${email}>\nCompany: ${org || '—'}\nPhone: ${phone || '—'}\n\n${note}\n\n— Sent from the contact form on davidreich.me. Reply to this email to answer them directly.`,
      html: `<p><strong>From:</strong> ${esc(name)} &lt;<a href="mailto:${esc(email)}">${esc(email)}</a>&gt;<br><strong>Company:</strong> ${esc(org || '—')}<br><strong>Phone:</strong> ${esc(phone || '—')}</p><p style="white-space:pre-wrap">${esc(note)}</p><hr><p style="color:#666;font-size:13px">Sent from the contact form on davidreich.me. Reply to this email to answer them directly.</p>`,
    }),
  }).catch(() => null);

  if (!r?.ok) {
    console.error('Contact delivery failed', r?.status || 'network');
    return failure();
  }
  return res.status(200).json({ ok: true });
}
