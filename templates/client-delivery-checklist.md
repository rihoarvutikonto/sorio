# 48-Hour Client Delivery Checklist — Shopify Rescue 2027

## Before Starting
- [ ] Payment received (Stripe Payment Link or Estonian OÜ SEPA invoice)
- [ ] Written client confirmation & limited Shopify Collaborator/Partner access (never ask for owner password!)
- [ ] Duplicate live theme as backup (`backup-before-rescue-YYYY-MM-DD`)

## Store Rescue Sprint (€490)
- [ ] Export list of all storefront third-party `<script src="...">` hosts & ScriptTag API apps
- [ ] Identify apps showing warnings in **Settings → Apps** (Jan 15 / Mar 1 / Apr 1, 2027)
- [ ] Replace custom legacy `<script>` tags with **Theme App Embed Blocks** or **Web Pixels**
- [ ] Remove dead `ec.europa.eu/consumers/odr` links from footer/policies (DE/EU)
- [ ] Install & wire § 356a BGB two-click *Vertrag widerrufen* → *Widerruf bestätigen* flow + instant email confirmation (note: merchant's counsel approves legal text)
- [ ] Fix critical `axe-core` / WCAG flags (`<html lang>`, `<title>`, `img alt`, form labels)
- [ ] Run `node scanner/scan.mjs` before/after and attach `report.html` + screenshots

## Agency Custom-App Pass (€690)
- [ ] Audit every custom app installed outside the owning org
- [ ] Configure **IP allowlist** (static IPv4 / CIDR / ASN) in Shopify Dev Dashboard
- [ ] Add `[network_access]` / `allowed_sources` if calling external endpoints
- [ ] Replace non-expiring offline tokens with expiring offline token + automatic refresh logic
- [ ] Verify end-to-end API calls & deliver white-label summary PDF/HTML
