# Fendora architecture (as of 30 November 2026)

```
 Customer / vendor / admin browser
            │  HTTPS
            ▼
 Cloudflare edge ── Cloudflare Access (pilot only: named testers + service token)
            │        exception: /api/payments/webhooks/paystack (signature still required)
            ▼
 Worker "fendora-pilot"  (apps/web, Next.js 16 → OpenNext, cloudflare/worker.ts)
   ├─ middleware.ts: legacy-host and www → apex 308 redirects
   ├─ App Router pages + /api/[...path] (identity, catalogue, orders, operations)
   ├─ /api/payments/{callback,webhooks}/paystack   (server-side verification, ledger)
   ├─ /api/email/webhooks/brevo                    (shared-secret header)
   ├─ /api/internal/operations-worker              (CRON_SECRET bearer)
   ├─ /api/internal/ops-status                     (MONITOR_TOKEN bearer, counts only)
   ├─ Cron trigger */5 → operations worker (outbox delivery, expiries)
   ├─ IMAGES binding (uploads), WORKER_SELF_REFERENCE (cron → route)
   └─ HYPERDRIVE binding
            │  Hyperdrive → Cloudflare Tunnel → EC2 connector (cloudflared)
            ▼
 AWS RDS PostgreSQL "fendora-pilot-pg" (us-east-1, private, encrypted)
            schema = server/db/001…013, tracked in schema_migrations

 Outbound providers: Paystack (hosted checkout, verify API, webhooks),
 Brevo (transactional API + delivery webhooks), Gmail SMTP (fallback transport).
```

## Data stores and their status

| Store | Role now | Notes |
| --- | --- | --- |
| AWS RDS `fendora-pilot-pg` | Pilot database | Restored from the 9 Nov snapshot; **not** proven current. |
| Neon | Historic production | Quota-blocked; newest production records live here. Never overwrite. |
| Supabase | Earlier pilot / backup PoC | Kept; backup workflow `supabase-backup.yml`. |
| Netlify | Current public site for `fendoraworld.com` | Rollback target until cutover observation ends. |

## Hosts

| Host | Today | Target |
| --- | --- | --- |
| `fendoraworld.com` | Namecheap DNS → Netlify `75.2.60.5` | Cloudflare DNS → production Worker custom domain |
| `www.fendoraworld.com` | CNAME `fendor-beta.netlify.app` | Cloudflare custom domain → 308 to apex |
| `fendor-beta.netlify.app` | Netlify | 308 to apex (already coded) |
| `*.workers.dev` pilot | Access-protected pilot | Remains the protected pilot |

## Security model

- Identity: server-side sessions (`fendor_session`, HttpOnly, SameSite=Lax,
  Secure on HTTPS, host-only — no `Domain` attribute, so it is bound to exactly
  the `APP_ORIGIN` host). POSTs to identity APIs require `Origin == APP_ORIGIN`.
- Roles come from `user_roles`, never from the browser.
- Sensitive columns (vendor private details, delivery details, outbox payloads)
  are sealed with `OUTBOX_KEY` (AES). Rows sealed with a lost key cannot be
  recovered; do not migrate them as if they were readable.
- Webhooks: Paystack HMAC-SHA512 (+ timestamped modern signature and replay
  window); Brevo shared secret header. Both fail closed.
- Payments: `PUBLIC_CHECKOUT_ENABLED=false`; only `CONTROLLED_LIVE_PAYMENT_TESTER_IDS`
  may start a live checkout. Paystack success is accepted only after
  server-side verification.
