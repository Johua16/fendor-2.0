# DNS migration runbook — fendoraworld.com (Namecheap → Cloudflare DNS)

Status: **prepared, not executed.** Nameservers, records and registrar are
unchanged. Every step marked ⛔ needs explicit founder approval.

## 1. Registration vs DNS management

- **Registrar** (who you pay to own the name): Namecheap. Stays Namecheap.
  Transferring registration to Cloudflare Registrar is a separate, optional
  decision (⛔) and is not needed for anything below.
- **Authoritative DNS** (who answers queries): today Namecheap BasicDNS. The
  migration changes only the two nameserver entries at Namecheap to the pair
  Cloudflare assigns. The domain remains registered at Namecheap.
- **Namecheap email forwarding** is a Namecheap DNS feature. Once nameservers
  leave Namecheap, Namecheap no longer serves its forwarding MX/SPF
  automatically. The MX and SPF records must therefore exist, identically, in
  the Cloudflare zone **before** the nameserver change — Namecheap's forwarding
  servers keep forwarding as long as MX points at them (confirm in Namecheap
  support docs / the Domain → Redirect Email page that forwarding stays active
  with external DNS; if not, choose Cloudflare Email Routing (free) as the
  replacement and test it before cutover).

## 2. Record inventory (fill from Namecheap → Domain List → Manage → Advanced DNS)

Public DNS cannot be listed, so the authoritative inventory is the Namecheap
panel. Export screenshots, then complete this table (no secrets are involved;
DKIM public keys are fine to record, but keep the full table in the release
evidence folder rather than Git if preferred).

| Host | Type | Value (current) | Purpose | Cloudflare proxy | Keep? |
| --- | --- | --- | --- | --- | --- |
| `@` | A | `75.2.60.5` (Netlify) | Website today | DNS only at import | Yes until cutover |
| `www` | CNAME | `fendor-beta.netlify.app` | Website today | DNS only at import | Yes until cutover |
| `@` | MX | Namecheap forwarding hosts (e.g. `eforward1–5.registrar-servers.com`) | Inbound mail forwarding | n/a | **Yes, exact priorities** |
| `@` | TXT | `v=spf1 include:spf.efwd.registrar-servers.com ~all` (verify) | SPF for forwarding | n/a | **Yes, single SPF** |
| `@` | TXT | `brevo-code:…` | Brevo ownership | n/a | Yes |
| `brevo1._domainkey`, `brevo2._domainkey` (or as Brevo shows) | CNAME/TXT | Brevo DKIM | DKIM | **DNS only** | Yes |
| `_dmarc` | TXT | verify; none observed publicly on last audit | DMARC | n/a | One record only |
| _others_ | | every remaining row in the panel | | | |

Rules:
- Exactly **one** SPF TXT at the apex. Brevo shared sending does not require
  adding Brevo to SPF (DKIM alignment carries DMARC). If a future change adds
  Brevo to SPF, merge into the single record, never add a second.
- Exactly **one** `_dmarc` TXT. If absent, prepare
  `v=DMARC1; p=none; rua=mailto:<monitored-fendora-mailbox>; adkim=r; aspf=r; fo=1`
  then move to `p=quarantine` after 2–4 weeks of clean reports. Brevo's
  DKIM (d=fendoraworld.com) aligns under relaxed alignment.
- DKIM CNAMEs and any provider-verification CNAMEs must be **DNS only** (grey
  cloud); proxied CNAMEs break verification.
- Capture the public view with `ops/dns-snapshot.sh > dns-before.txt`.

## 3. Prepare the Cloudflare zone (non-disruptive, reversible)

1. Cloudflare dashboard → Add a domain → `fendoraworld.com` → Free plan.
   Adding a zone does **not** affect live traffic while Namecheap remains
   authoritative. Cloudflare shows the zone as "Pending nameserver update".
2. Review the auto-imported records against §2 row by row. Add any that were
   not imported (scanning misses non-standard names). Set every record to
   **DNS only** initially so the post-switch behaviour equals today's.
3. Record the two assigned nameservers (e.g. `xxx.ns.cloudflare.com`).
4. Verify the new zone **before** switching:
   `ops/dns-snapshot.sh @xxx.ns.cloudflare.com > dns-cloudflare.txt`
   `diff dns-before.txt dns-cloudflare.txt` → only NS/SOA may differ.
5. SSL/TLS → set mode **Full (strict)**; enable **Always Use HTTPS** and
   **Automatic HTTPS Rewrites**; minimum TLS 1.2; leave HSTS in Cloudflare off
   (the app sends HSTS itself; do not enable preload yet).
6. Add CAA only if desired: `0 issue "letsencrypt.org"`, `0 issue "pki.goog"`,
   `0 issue "digicert.com"` — Cloudflare Universal SSL needs these CAs. If a
   CAA record already exists, ensure these issuers are present, otherwise
   certificate issuance fails.
7. Lower the TTL of the Namecheap `@` and `www` records to 300 s at least
   24 h before the switch (⛔ minor public change, but reversible).

## 4. Switch authoritative DNS ⛔

Pre-conditions: §3 diff clean; email forwarding/MX validated; founder approval.

1. Namecheap → Domain → Nameservers → Custom DNS → the two Cloudflare names.
2. Watch `dig NS fendoraworld.com @8.8.8.8` until Cloudflare is returned;
   Cloudflare emails when the zone is active (minutes to 24 h).
3. Immediately re-run `ops/dns-snapshot.sh` and diff; send a test message to
   a forwarded address and a Brevo test email; check SPF/DKIM/DMARC pass in
   headers.
4. Website still served by Netlify at this point (records are DNS only).

Rollback: set Namecheap back to "Namecheap BasicDNS". Namecheap retains the
old records. Propagation up to the previous NS TTL (typically ≤48 h; Namecheap
`.com` delegation TTL is 48 h at the registry — schedule accordingly).

## 5. Point the website at Cloudflare Workers ⛔ (separate approval, after §4)

See `production-domain.md`. Summary: attach `fendoraworld.com` and
`www.fendoraworld.com` as Worker **Custom Domains** (Cloudflare creates the
proxied records and certificates), which replaces the Netlify `@` A / `www`
CNAME. Keep Netlify deployed for rollback.

Rollback: remove the custom domains from the Worker and re-create
`@ A 75.2.60.5` and `www CNAME fendor-beta.netlify.app` (DNS only). With TTL
300 this takes effect in minutes. Keep these two values in the release log.
