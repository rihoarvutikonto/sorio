# Free Cold-Email DNS Setup (Draft Reference — Do Not Apply Until You Pick a Domain)

Recommended low-cost stack (~€10/year total for domain):
- Registrar: Cloudflare Registrar or Namecheap (`.com` or `.eu`)
- Mailbox: **Zoho Mail Free** (5 free mailboxes, zero monthly fee)

## 3 Required DNS Records (replace values with Zoho's exact keys)
1. **SPF (`TXT` on `@`):**
   `v=spf1 include:zoho.eu ~all` *(use `zoho.com` if US datacenter)*
2. **DKIM (`TXT` on `zmail._domainkey`):**
   Copy exact public key generated inside Zoho Mail Admin Console → Domains → DKIM.
3. **DMARC (`TXT` on `_dmarc`):**
   `v=DMARC1; p=none; rua=mailto:hello@sorio.eu`

## Safe Warm-Up Rules
- Send **plain text only** on email #1 (zero images/PDF attachments/tracking pixels).
- Start at **10–15 emails/day** Week 1, ramp slowly to **25–30/day**.
- Include an easy opt-out line and only email public B2B addresses (check local EU ePrivacy rules per country!).
