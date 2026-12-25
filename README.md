# Sorio (`sorio.eu`) — Shopify 2027 Rescue Sprint Local Launch Kit

Complete, locally tested kit for the **Shopify Jan–Apr 2027 Security & Script-Tag Rescue Sprint** + **German § 356a BGB *Widerrufsbutton* / EU ODR** compliance check.

> No domains purchased, no live emails sent, no cloud services modified, no billing configured.

## Structure
- `landing/index.html` — Bilingual (**EN / DE**) fixed-fee landing page with 15-second interactive 2027 risk self-check, **€490 Store Rescue Sprint**, **€690 Agency Custom-App Pass**, and SEPA/Stripe draft placeholders.
- `scanner/scan.mjs` — Zero-dependency **Node.js v24** read-only scanner producing `out/results.csv`, `out/results.json`, `out/report.html`, and `out/draft_emails.txt`.
- `scanner/scan.py` — Optional **Playwright Chromium** scanner for full screenshots (ideal on your **Oracle Cloud Always Free Ubuntu ARM64** server).
- `scanner/test_mock.mjs` — Self-contained end-to-end verification test against local mock stores.
- `scripts/serve-landing.mjs` — Zero-dependency local preview server for `landing/index.html`.
- `templates/` — Ready-to-use client remediation & ops files:
  - `shopify.app.toml.example`
  - `widerrufsbutton-section.liquid`
  - `oracle-arm-setup.sh`
  - `client-delivery-checklist.md`
  - `dns-email-records.md`

## Run Locally (Windows, Node v24)
```powershell
npm test                                      # Run end-to-end mock-store tests
node scanner/scan.mjs scanner/targets.txt     # Scan your own list of domains (read-only)
npm run preview                               # Preview landing page at http://127.0.0.1:4173
```

## Run Screenshot Scanner on Oracle Cloud Ubuntu ARM64
```bash
bash templates/oracle-arm-setup.sh
source "$HOME/shopify-rescue-2027/.venv/bin/activate"
python scanner/scan.py targets.txt
```
