#!/usr/bin/env python3
"""
Sorio (sorio.eu) — Automated Breakage & Compliance Scanner
Works on Windows and Oracle Cloud Ubuntu ARM64 (Playwright Chromium).

Usage:
    pip install playwright
    playwright install chromium
    python scanner/scan.py scanner/targets.example.txt
"""

from __future__ import annotations

import csv
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

OUT_DIR = Path(__file__).resolve().parent.parent / "out"
SHOTS_DIR = OUT_DIR / "screenshots"

EMAIL_RE = re.compile(r"[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}")
IGNORED_EMAIL_PARTS = (".png", ".jpg", ".svg", ".webp", "sentry", "example.com", "wixpress", "shopify.com")


def normalize_url(raw: str) -> str:
    raw = raw.strip()
    if not raw or raw.startswith("#"):
        return ""
    if not raw.startswith(("http://", "https://")):
        return f"https://{raw}"
    return raw


def safe_filename(url: str) -> str:
    host = urlparse(url).netloc or url
    return re.sub(r"[^a-zA-Z0-9._-]+", "_", host)


def extract_emails(html: str) -> list[str]:
    found = set()
    for m in EMAIL_RE.findall(html or ""):
        low = m.lower()
        if any(bad in low for bad in IGNORED_EMAIL_PARTS):
            continue
        if len(low) <= 80:
            found.add(m)
    return sorted(found)[:3]


def scan_site(page, url: str) -> dict:
    result = {
        "url": url,
        "domain": urlparse(url).netloc,
        "is_shopify": False,
        "legacy_script_tags_count": 0,
        "legacy_script_hosts": "",
        "has_dead_eu_odr_link": False,
        "missing_widerrufsbutton": False,
        "emails": "",
        "screenshot": "",
        "error": "",
    }

    try:
        page.goto(url, wait_until="domcontentloaded", timeout=25000)
        page.wait_for_timeout(2000)
        html = page.content()
        html_low = html.lower()

        result["is_shopify"] = any(
            sig in html_low for sig in ("cdn.shopify.com", "shopify.theme", "myshopify.com", "shopify-features")
        )

        # Collect external non-Shopify third-party <script src="..."> tags to review for Mar 1, 2027 deprecation
        scripts = page.evaluate(
            """() => Array.from(document.querySelectorAll('script[src]')).map(s => s.src)"""
        )
        third_party_hosts = set()
        site_host = urlparse(url).netloc.lower()
        for src in scripts:
            p = urlparse(src)
            h = p.netloc.lower()
            if not h or h == site_host:
                continue
            if any(ok in h for ok in ("cdn.shopify.com", "shopify.com", "shop.app", "cloudflareinsights.com")):
                continue
            third_party_hosts.add(h)

        result["legacy_script_tags_count"] = len(third_party_hosts)
        result["legacy_script_hosts"] = "; ".join(sorted(third_party_hosts)[:8])

        # Dead EU ODR platform link check (platform discontinued July 20, 2025)
        result["has_dead_eu_odr_link"] = "ec.europa.eu/consumers/odr" in html_low

        # German § 356a BGB Widerrufsbutton check for .de domains (required since June 19, 2026)
        if result["domain"].lower().endswith(".de"):
            has_button = "vertrag widerrufen" in html_low or "widerrufsbutton" in html_low
            result["missing_widerrufsbutton"] = not has_button

        emails = extract_emails(html)
        if not emails:
            # Try /pages/impressum or /impressum for German/EU stores
            for path in ("/pages/impressum", "/impressum", "/pages/contact"):
                try:
                    page.goto(f"https://{result['domain']}{path}", wait_until="domcontentloaded", timeout=10000)
                    emails = extract_emails(page.content())
                    if emails:
                        break
                except Exception:
                    pass
            page.goto(url, wait_until="domcontentloaded", timeout=20000)
            page.wait_for_timeout(1200)

        result["emails"] = "; ".join(emails)

        shot_path = SHOTS_DIR / f"{safe_filename(url)}.png"
        page.screenshot(path=str(shot_path), full_page=False)
        result["screenshot"] = str(shot_path)

    except Exception as exc:
        result["error"] = str(exc)[:200]

    return result


def build_email_draft(row: dict) -> str | None:
    issues = []
    if row["legacy_script_tags_count"] > 0:
        issues.append(
            f"{row['legacy_script_tags_count']} third-party storefront script host(s) ({row['legacy_script_hosts']}) worth auditing before Shopify's March 1, 2027 script-tag shutdown"
        )
    if row["has_dead_eu_odr_link"]:
        issues.append("a link to the discontinued EU ODR platform (shut down July 20, 2025)")
    if row["missing_widerrufsbutton"]:
        issues.append("no visible 'Vertrag widerrufen' button on the homepage (§ 356a BGB, active since June 19, 2026)")

    if not issues:
        return None

    bullet_text = "\n".join(f"- {item}" for item in issues)
    return (
        f"TO: {row['emails'] or 'FIND_EMAIL_ON_SITE'}\n"
        f"SUBJECT: Quick heads-up for {row['domain']} (Shopify March 1 / EU check)\n"
        f"BODY:\n"
        f"Hi,\n\n"
        f"I ran a quick automated check on {row['domain']} and flagged a few items before Shopify's 2027 cutoffs:\n"
        f"{bullet_text}\n\n"
        f"I captured a screenshot proof if you'd like to see it.\n"
        f"I run a flat-fee EUR 490 Rescue Sprint (48-hour delivery, or full refund) to fix Shopify IP-allowlist / script-tag / EU compliance issues cleanly.\n\n"
        f"Reply 'YES' and I'll send the screenshot + checklist.\n\n"
        f"Best,\n"
        f"YourName\n"
        f"https://sorio.eu | hello@sorio.eu\n"
        + "-" * 60
        + "\n"
    )


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: python scanner/scan.py <targets.txt>")
        return 1

    targets_file = Path(sys.argv[1])
    if not targets_file.exists():
        print(f"Targets file not found: {targets_file}")
        return 1

    urls = [u for line in targets_file.read_text(encoding="utf-8").splitlines() if (u := normalize_url(line))]
    if not urls:
        print("No valid URLs found in targets file.")
        return 1

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    SHOTS_DIR.mkdir(parents=True, exist_ok=True)

    rows: list[dict] = []
    drafts: list[str] = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1280, "height": 720})
        page = context.new_page()

        for url in urls:
            print(f"Scanning {url} ...")
            row = scan_site(page, url)
            rows.append(row)
            draft = build_email_draft(row)
            if draft:
                drafts.append(draft)

        browser.close()

    csv_path = OUT_DIR / "results.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)

    drafts_path = OUT_DIR / "draft_emails.txt"
    drafts_path.write_text("\n".join(drafts), encoding="utf-8")

    print(f"Done! Saved {len(rows)} rows to {csv_path} and {len(drafts)} email drafts to {drafts_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
