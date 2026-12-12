# David M. Reich

Professional portfolio at https://davidreich.me/ hosted on Vercel. This repository is independent of the retired Apply service.

## Editing the site

Edit root index.html. Run npm run build to check internal links and refresh public/index.html. Commit both copies. Vercel serves public/ and the separate api/contact.js function. For a static preview use npm run dev. A static preview has no mail endpoint.

## Publishing checks

Review a preview at phone and desktop widths. Check keyboard navigation, project links, email and LinkedIn. Test form submission using a mock network response. A valid live submission sends mail to David. The function uses RESEND_API_KEY and optional CONTACT_TO, which belong in deployment settings only.

## Photography

The page is complete without images. When an original photograph of Gramercy Place is available, retain the full-resolution original privately. Publish a web-sized derivative without location metadata under public/images/. Add dimensions and descriptive alt text to the Gramercy Place section. Check both narrow and wide crops. A LinkedIn banner needs a separate wide crop with room for the profile image.

## Editorial maintenance

Keep project responsibilities precise. Check employment titles and dates with David before adding them. Avoid advertising for jobs or implying availability. Keep the public site independent of search tools, archived contacts and employer systems.

## Cloudflare contact Worker candidate

The site still submits JSON to its existing same-origin `/api/contact`. The Vercel
handler and its rollback path are unchanged. The separate Worker in
`worker/contact.mjs` uses Cloudflare's structured `send_email` binding, restricts
its recipient at the binding and application levels, never sends to the visitor,
and records no form content in logs.

- Run `npm test` and `npm run build`.
- Run `wrangler deploy --dry-run --config wrangler.contact.example.jsonc`
  to bundle without deploying. The example does not attach any route or enable
  a public preview. Never add a catch-all route for this site.
- Before a separately approved cutover, verify Email Service sending readiness.
  The public `david@davidreich.me` alias forwards through Cloudflare, but the alias
  itself is **not** a verified destination address. Use the existing verified
  forwarding mailbox in the copied private config, matching it in
  `send_email.destination_address` and `CONTACT_TO`. Confirm that mailbox is
  the intended recipient before sending. The example value is a placeholder.
- Stage on a disposable route only if authorized. Keep the live form in place
  until an approved synthetic inquiry actually arrives in the intended inbox
  and its sender and Reply-To are correct. A 200 or message ID alone is not a
  delivery receipt.
- For the approved cutover, attach only `davidreich.me/api/contact` in this
  Cloudflare zone; the www site already redirects to apex. Confirm the exact form
  URL, validate invalid-body/valid-receipt behavior, and leave all DNS and other
  routes unchanged. Removing this one Worker route restores the Vercel handler.

References: [Cloudflare email binding](https://developers.cloudflare.com/email-service/configuration/send-bindings/),
[verified recipients](https://developers.cloudflare.com/email-service/configuration/destination-addresses/),
[Worker routing](https://developers.cloudflare.com/workers/configuration/routing/routes/).
