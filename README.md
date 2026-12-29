# TriPrivacy

Consent for Indian websites under the Digital Personal Data Protection Act, 2023.
Scan a site, add two lines of code, and trackers wait until the customer says yes.

Check the name "TriPrivacy" for existing trademarks before you launch.

## Run it

```bash
npm install && npx playwright install chromium
```

```bash
npm run demo
```

Open http://localhost:4000 and scan `http://localhost:4101`, a pretend shop full of trackers. Add it in the
dashboard, then open http://localhost:4102 to see the same shop with TriPrivacy installed. (In the demo, "Check my
site" re-scans :4101, which stays uninstalled on purpose.)

```bash
npm test
```

Company details, the shared header and the footer are in `src/pages.js`. The price is in `public/pricing.html` and once on the home page.

## How it fits together

| Part | File |
| --- | --- |
| Scanner: opens up to 4 pages in Chromium as a new visitor | `src/scanner.js` |
| Network guard: keeps the scanner out of private networks | `src/egress.js` |
| Known services (payments, CRM, ads…) and what each receives | `src/vendors.js` |
| Law dates, limits and the readiness checklist | `src/law.js` |
| Signals withdrawals to the shop's own tools | `src/webhook.js` |
| Notice text in 13 languages | `src/i18n.js` |
| Notice content, versioning and blocking rules | `src/notice.js` |
| Consent records, hash-chained and append-only | `src/ledger.js` |
| Script that runs on the shop's pages | `widget/widget.js` |
| Dashboard and landing page | `public/` |
| WordPress / WooCommerce plugin | `integrations/wordpress/` |

The scan page shows real progress: `POST /api/scan/:id/run` streams one JSON line per event (step, services found, a picture of
the page the scanner has open) and ends with the result. The pictures are sent to the person waiting and never stored.

Choices worth knowing about:

- **A tracker the notice does not mention stays blocked, even after "Allow all".** Consent only covers what the
  person was told. Re-scan to add it.
- **Changing a service, purpose or data item creates a new notice version and asks people again.** Changing colours does not.
- **Phone numbers and emails in consent records are stored as keyed hashes**, different for each business.
  Requests from the privacy page do keep the contact, because the business has to reply.
- **Why the install has a `<meta>` line:** Chrome preloads tags written in the HTML before our script can act. That line
  makes it wait. Without it, 2 to 3 tracker requests escaped on every test load; with it, none did.

- **"I am under 18" turns everything optional off and sends nothing to the server.** The Act bans tracking and targeted ads
  for children even if a parent agrees (s.9(3)). Set the site to "meant for children" to remove those purposes for everyone.
- **Closed customer requests lose their personal details after a year**, and so do access logs (Rule 8(3)).

## Withdrawal webhook

Set an https address under Notice. When someone withdraws through a form, your API or the privacy page, TriPrivacy posts
`{"event":"consent.withdrawn","contact":"+91…","decisions":{…},"recordId":"…","at":"…"}` and tries again if that fails: every 30 seconds or so on your own
server, once a day on Vercel, for about three days.
Check `X-TriPrivacy-Signature: t=…,v1=…`: `v1` is the HMAC-SHA256 of `t + "." + body`, using the secret shown in the dashboard.
Choices made on the consent notice itself are not sent, because those visitors are anonymous.

## Tags that need a manual change

`<iframe>` tags written straight into the HTML start loading before any script can stop them. Change `src` to `data-src` and
add the purpose. "Check my site" lists the ones it finds. The WordPress plugin does this for YouTube, Vimeo and Google Maps.

```html
<iframe data-triprivacy="functional" data-src="https://www.youtube.com/embed/…"></iframe>
<script type="text/plain" data-triprivacy="analytics" data-src="https://…"></script>
```

Purposes: `functional`, `analytics`, `advertising`, `messaging`. In page code: `TriPrivacy.has('analytics')`, `TriPrivacy.open()`,
and the `triprivacy:consent` event. Any element with `data-triprivacy-open` opens the choices.

## Going live on Vercel

Vercel builds `Dockerfile.vercel` and runs it in Mumbai (`vercel.json`). It has no disk, so data lives in Turso, a hosted SQLite.

1. In Vercel, import this repository as a new project.
2. In the project, open Storage and add **Turso Cloud** with a Mumbai database. It sets `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
3. Add `TRIPRIVACY_SECRET` and `CRON_SECRET` (long random values), and `PUBLIC_URL` if you use your own domain.
4. Redeploy.

Vercel's free Hobby plan is for personal, non-commercial use. Move to Pro before you take customers.

On any other server: `docker build -f Dockerfile.vercel -t triprivacy .`, then run it with a volume on `/data` and port 80 behind https.

| Variable | Meaning |
| --- | --- |
| `PUBLIC_URL` | Public https address. It goes into every install snippet. On Vercel it defaults to the project's own address |
| `TRIPRIVACY_SECRET` | Protects phone and email lookups. Never change it after launch: every earlier lookup would stop working |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Hosted database. Without them, a file in `DATA_DIR` is used |
| `CRON_SECRET` | Lets Vercel run the daily clean-up and webhook retries at `/api/cron` |
| `RESEND_API_KEY`, `MAIL_FROM` | Switch on password reset by email, through [Resend](https://resend.com). `MAIL_FROM` looks like `TriPrivacy <no-reply@yourdomain.in>`, and the domain must be verified there. Until then, people use their recovery code |
| `DATA_DIR` | Where the local database and generated secret live, when there is a disk. Back it up |
| `TRUST_PROXY=1` | Set when behind exactly one reverse proxy, so rate limits see the real visitor. Automatic on Vercel |
| `SCAN_ALLOW_HOSTS` | Private `host:port` pairs the scanner may open. Development only |

The scanner's browser runs as a separate user that cannot read the server's secrets (`docker/browser.sh`).

If this server is down, shops still work but their trackers are **not** blocked, because the script never arrives. Vercel's CDN
keeps serving a recent copy for up to a day. Elsewhere, put a CDN in front of `/w/`. Monitor uptime either way.

## Not built yet

- Verified parental consent for accounts of under-18s (s.9(1), Rule 10), for example through DigiLocker. Tracking is blocked, but that check is not done.
- The other 10 Eighth Schedule languages (Bodo, Dogri, Kashmiri, Konkani, Maithili, Manipuri, Nepali, Sanskrit, Santali, Sindhi). All non-English text is a machine draft that needs a fluent reader.
- Identity check (OTP) on customer requests, email alerts, confirming a new account's email, team accounts, online payment, deleting an account from the dashboard.
- Ready-made connectors for MoEngage, CleverTap, WhatsApp tools and similar. The webhook is generic, so someone has to connect it.
- Sending breach reports or customer notices. TriPrivacy writes the drafts; people send them.
- Deleting old consent records. They are kept as proof with no end date; decide a period with your lawyer.
- Tests in Safari and Firefox, and on a real Shopify store. Shopify checkout and app pixels are outside this script's reach.

## Legal position

- This is software, not legal advice. Have a privacy lawyer review the notice and the legal basis for "Running the site".
- Checked on 29 December 2026 against the Gazette PDF of the Act and the rule texts on [dpdpa.com](https://www.dpdpa.com/),
  by Adv. (Dr.) Prashant Mali. We are not connected with that site. Its commentary and templates are its copyright and are not copied here.
- The main duties start on 13 May 2027 (Rule 1(4), counted from the Gazette date of 13 November 2025). Someone could argue for
  the 14th, because the Gazette was digitally signed a day later. Plan for the 13th.
- Not settled yet: how layered notices will be judged, and any official guidance on cookies. The Board had issued no orders when we checked.
- When the law changes, update `src/law.js`, the wording in `src/i18n.js` and the landing page table.
- Under the Act, a "Consent Manager" is a company registered with the Data Protection Board. TriPrivacy is not one, and should not be
  marketed as one. It serves each business separately and never combines a person's consent across businesses.
