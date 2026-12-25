#!/usr/bin/env node
/**
 * Sorio (sorio.eu) — Zero-Dependency Node.js v24 Scanner & Draft Outreach Generator
 *
 * Strictly read-only: NEVER sends emails, NEVER modifies target stores.
 * Outputs:
 *   - out/results.json
 *   - out/results.csv
 *   - out/report.html       (interactive review dashboard)
 *   - out/draft_emails.txt  (human-review drafts only)
 *
 * Usage:
 *   node scanner/scan.mjs scanner/targets.example.txt
 *   node scanner/scan.mjs scanner/targets.txt --concurrency=3 --timeout=15000 --allow-localhost
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'out');

const EMAIL_RE = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
const IGNORED_EMAIL_SUBSTRINGS = [
  '.png', '.jpg', '.jpeg', '.svg', '.webp', '.gif', '.css', '.js',
  'sentry', 'example.com', 'example.org', 'wixpress', 'shopify.com',
  'noreply@', 'no-reply@', 'privacy@sentry', 'schema.org',
];

const IGNORED_SCRIPT_HOSTS = [
  'cdn.shopify.com',
  'shopify.com',
  'shop.app',
  'cloudflareinsights.com',
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
];

export function normalizeUrl(raw) {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function extractEmails(html) {
  const found = new Set();
  for (const match of (html || '').matchAll(EMAIL_RE)) {
    const email = match[0];
    const low = email.toLowerCase();
    if (low.length > 80) continue;
    if (IGNORED_EMAIL_SUBSTRINGS.some((bad) => low.includes(bad))) continue;
    found.add(email);
  }
  return [...found].sort().slice(0, 5);
}

export function analyzeHtml(url, html, headers = {}, options = {}) {
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  const isGerman = host.endsWith('.de') || Boolean(options.forceGermanCheck);
  const low = (html || '').toLowerCase();

  // Shopify detection via HTML signatures & response headers
  const headerKeys = Object.keys(headers || {}).map((k) => k.toLowerCase());
  const isShopify =
    low.includes('cdn.shopify.com') ||
    low.includes('shopify.theme') ||
    low.includes('myshopify.com') ||
    low.includes('shopify-features') ||
    headerKeys.some((k) => k === 'x-shopid' || k === 'x-shopify-stage' || k === 'powered-by' && String(headers[k]).toLowerCase().includes('shopify'));

  // External third-party <script src="..."> extraction (candidates for Mar 1, 2027 script-tag audit)
  const scriptSrcMatches = [...(html || '').matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)];
  const thirdPartyHosts = new Set();
  const legacyScriptUrls = [];

  for (const m of scriptSrcMatches) {
    const src = m[1].trim();
    if (!src || src.startsWith('data:') || src.startsWith('/')) continue;
    try {
      const sUrl = src.startsWith('//') ? new URL(`https:${src}`) : new URL(src, url);
      const sh = sUrl.hostname.toLowerCase();
      if (!sh || sh === host || sh === parsed.host.toLowerCase()) continue;
      if (IGNORED_SCRIPT_HOSTS.some((ok) => sh === ok || sh.endsWith(`.${ok}`))) continue;
      thirdPartyHosts.add(sh);
      if (legacyScriptUrls.length < 10) legacyScriptUrls.push(sUrl.toString());
    } catch {
      // ignore malformed src
    }
  }

  // Dead EU ODR platform link check (discontinued July 20, 2025)
  const hasDeadEuOdrLink = low.includes('ec.europa.eu/consumers/odr');

  // German § 356a BGB Widerrufsbutton check (mandatory since June 19, 2026)
  const hasWiderrufText =
    low.includes('vertrag widerrufen') ||
    low.includes('widerrufsbutton') ||
    low.includes('widerruf bestätigen');
  const missingWiderrufsbutton = isGerman && !hasWiderrufText;

  // Lightweight EAA / WCAG accessibility heuristic checks
  const a11yIssues = [];
  if (!/<html\b[^>]*\blang\s*=\s*["'][^"']+["']/i.test(html || '')) {
    a11yIssues.push('Missing <html lang="..."> attribute');
  }
  if (!/<title\b[^>]*>[^<]+<\/title>/i.test(html || '')) {
    a11yIssues.push('Missing or empty <title>');
  }
  const imgTags = [...(html || '').matchAll(/<img\b[^>]*>/gi)];
  let missingAltCount = 0;
  for (const img of imgTags) {
    if (!/\balt\s*=/i.test(img[0])) missingAltCount++;
  }
  if (missingAltCount > 0) {
    a11yIssues.push(`${missingAltCount} <img> tag(s) missing alt attribute`);
  }

  // Basic risk scoring (0-100) to prioritize outreach
  let riskScore = 0;
  if (isShopify && thirdPartyHosts.size > 0) riskScore += Math.min(40, thirdPartyHosts.size * 12);
  if (hasDeadEuOdrLink) riskScore += 25;
  if (missingWiderrufsbutton) riskScore += 30;
  if (a11yIssues.length > 0) riskScore += Math.min(15, a11yIssues.length * 5);
  riskScore = Math.min(100, riskScore);

  const emails = extractEmails(html);

  return {
    url,
    domain: parsed.host,
    is_shopify: isShopify,
    is_german: isGerman,
    legacy_script_hosts_count: thirdPartyHosts.size,
    legacy_script_hosts: [...thirdPartyHosts].sort().join('; '),
    legacy_script_sample: legacyScriptUrls.slice(0, 3).join('; '),
    has_dead_eu_odr_link: hasDeadEuOdrLink,
    missing_widerrufsbutton: missingWiderrufsbutton,
    a11y_issues_count: a11yIssues.length,
    a11y_issues: a11yIssues.join('; '),
    risk_score: riskScore,
    emails: emails.join('; '),
    error: '',
    checked_at: new Date().toISOString(),
  };
}

async function fetchWithTimeout(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Sorio-AuditBot/1.0 (https://sorio.eu; read-only preflight check)',
        'Accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      },
    });
    const html = await res.text();
    const headersObj = {};
    res.headers.forEach((v, k) => {
      headersObj[k] = v;
    });
    return { ok: res.ok, status: res.status, html, headers: headersObj, finalUrl: res.url || url };
  } finally {
    clearTimeout(timer);
  }
}

function isLocalhost(url) {
  try {
    const h = new URL(url).hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '::1';
  } catch {
    return false;
  }
}

async function scanOne(url, opts) {
  if (isLocalhost(url) && !opts.allowLocalhost) {
    return {
      url,
      domain: new URL(url).host,
      is_shopify: false,
      is_german: false,
      legacy_script_hosts_count: 0,
      legacy_script_hosts: '',
      legacy_script_sample: '',
      has_dead_eu_odr_link: false,
      missing_widerrufsbutton: false,
      a11y_issues_count: 0,
      a11y_issues: '',
      risk_score: 0,
      emails: '',
      error: 'Localhost skipped (pass --allow-localhost to test local mock)',
      checked_at: new Date().toISOString(),
    };
  }

  try {
    const main = await fetchWithTimeout(url, opts.timeoutMs);
    const result = analyzeHtml(main.finalUrl, main.html, main.headers, opts);

    // If no public email on homepage, check /pages/impressum, /impressum, /pages/contact
    if (!result.emails) {
      const origin = new URL(main.finalUrl).origin;
      for (const p of ['/pages/impressum', '/impressum', '/pages/contact']) {
        try {
          const sub = await fetchWithTimeout(`${origin}${p}`, Math.min(8000, opts.timeoutMs));
          if (!sub.ok) continue;
          const found = extractEmails(sub.html);
          if (found.length > 0) {
            result.emails = found.join('; ');
            break;
          }
        } catch {
          // continue
        }
      }
    }
    return result;
  } catch (err) {
    return {
      url,
      domain: (() => {
        try { return new URL(url).host; } catch { return url; }
      })(),
      is_shopify: false,
      is_german: false,
      legacy_script_hosts_count: 0,
      legacy_script_hosts: '',
      legacy_script_sample: '',
      has_dead_eu_odr_link: false,
      missing_widerrufsbutton: false,
      a11y_issues_count: 0,
      a11y_issues: '',
      risk_score: 0,
      emails: '',
      error: String(err?.message || err).slice(0, 180),
      checked_at: new Date().toISOString(),
    };
  }
}

function escapeCsv(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildDraftEmail(row) {
  const bullets = [];
  if (row.legacy_script_hosts_count > 0) {
    bullets.push(
      `- ${row.legacy_script_hosts_count} third-party storefront script host(s) (${row.legacy_script_hosts}) to verify ahead of Shopify's March 1, 2027 script-tag deprecation.`
    );
  }
  if (row.has_dead_eu_odr_link) {
    bullets.push(`- A link to the discontinued EU ODR platform (ec.europa.eu/consumers/odr, shut down July 20, 2025).`);
  }
  if (row.missing_widerrufsbutton) {
    bullets.push(`- No visible "Vertrag widerrufen" button detected on the homepage (§ 356a BGB, mandatory since June 19, 2026).`);
  }
  if (row.a11y_issues_count > 0) {
    bullets.push(`- ${row.a11y_issues_count} basic EAA/WCAG check flag(s): ${row.a11y_issues}.`);
  }
  if (bullets.length === 0) return null;

  return [
    `TO: ${row.emails || 'FIND_CONTACT_ON_SITE'}`,
    `SUBJECT: Quick heads-up for ${row.domain} (Shopify 2027 / EU check)`,
    `RISK_SCORE: ${row.risk_score}/100`,
    `BODY:`,
    `Hi,`,
    ``,
    `I ran a quick read-only preflight check on ${row.domain} and flagged:`,
    ...bullets,
    ``,
    `Happy to share the full checklist and fix everything in a flat-fee EUR 490 Rescue Sprint (48-hour delivery, or full refund).`,
    ``,
    `Reply "YES" if you'd like the breakdown.`,
    ``,
    `Best,`,
    `[YOUR_NAME]`,
    `https://sorio.eu | hello@sorio.eu`,
    `------------------------------------------------------------`,
  ].join('\n');
}

function buildHtmlReport(rows) {
  const sorted = [...rows].sort((a, b) => b.risk_score - a.risk_score);
  const trs = sorted
    .map((r) => {
      const badgeColor = r.risk_score >= 60 ? '#ef4444' : r.risk_score >= 30 ? '#f59e0b' : '#10b981';
      return `<tr>
        <td><a href="${escapeHtml(r.url)}" target="_blank" rel="noreferrer">${escapeHtml(r.domain)}</a></td>
        <td><span class="pill" style="background:${badgeColor}22;color:${badgeColor};border-color:${badgeColor}55">${r.risk_score}</span></td>
        <td>${r.is_shopify ? 'YES' : 'no'}</td>
        <td>${r.legacy_script_hosts_count}${r.legacy_script_hosts ? `<div class="sub">${escapeHtml(r.legacy_script_hosts)}</div>` : ''}</td>
        <td>${r.has_dead_eu_odr_link ? '<span class="bad">YES</span>' : 'no'}</td>
        <td>${r.missing_widerrufsbutton ? '<span class="bad">MISSING</span>' : (r.is_german ? 'ok' : 'n/a')}</td>
        <td>${r.a11y_issues_count}${r.a11y_issues ? `<div class="sub">${escapeHtml(r.a11y_issues)}</div>` : ''}</td>
        <td>${escapeHtml(r.emails || '—')}</td>
        <td>${escapeHtml(r.error || '')}</td>
      </tr>`;
    })
    .join('\n');

  const highRisk = sorted.filter((r) => r.risk_score >= 40).length;
  const shopifyCount = sorted.filter((r) => r.is_shopify).length;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Sorio — Shopify 2027 Scan Report</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif; background:#0b0f17; color:#eef2ff; margin:0; padding:28px; }
    h1 { margin:0 0 6px; font-size:24px; }
    .meta { color:#94a3b8; font-size:14px; margin-bottom:20px; }
    .stats { display:flex; gap:12px; margin-bottom:20px; flex-wrap:wrap; }
    .stat { background:#121826; border:1px solid #243047; border-radius:10px; padding:12px 18px; }
    .stat b { font-size:22px; display:block; color:#38bdf8; }
    table { width:100%; border-collapse:collapse; background:#121826; border:1px solid #243047; border-radius:10px; overflow:hidden; font-size:13px; }
    th, td { text-align:left; padding:10px 12px; border-bottom:1px solid #1e293b; vertical-align:top; }
    th { background:#0f172a; color:#cbd5e1; font-weight:600; }
    a { color:#38bdf8; text-decoration:none; }
    .sub { font-size:11px; color:#94a3b8; margin-top:3px; max-width:260px; word-break:break-word; }
    .pill { display:inline-block; padding:2px 8px; border-radius:999px; border:1px solid; font-weight:700; }
    .bad { color:#fb7185; font-weight:700; }
  </style>
</head>
<body>
  <h1>Sorio — Preflight Audit Report</h1>
  <div class="meta">Generated locally at ${new Date().toISOString()} · Read-only check, zero emails sent</div>
  <div class="stats">
    <div class="stat"><b>${sorted.length}</b>Sites Scanned</div>
    <div class="stat"><b>${shopifyCount}</b>Shopify Detected</div>
    <div class="stat"><b>${highRisk}</b>High-Priority Leads (Score &ge; 40)</div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Domain</th><th>Risk</th><th>Shopify</th><th>3rd-Party Scripts</th><th>Dead EU ODR</th><th>Widerrufsbutton</th><th>A11y Flags</th><th>Public Email</th><th>Error</th>
      </tr>
    </thead>
    <tbody>${trs}</tbody>
  </table>
</body>
</html>`;
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await worker(items[current], current);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, next));
  return results;
}

export async function runScan(targets, opts = {}) {
  const options = {
    concurrency: opts.concurrency ?? 3,
    timeoutMs: opts.timeoutMs ?? 15000,
    allowLocalhost: Boolean(opts.allowLocalhost),
    forceGermanCheck: Boolean(opts.forceGermanCheck),
    outDir: opts.outDir ?? OUT_DIR,
  };

  await fs.mkdir(options.outDir, { recursive: true });
  const rows = await runPool(targets, options.concurrency, async (u) => {
    console.log(`Scanning ${u} ...`);
    return scanOne(u, options);
  });

  const headers = [
    'url', 'domain', 'is_shopify', 'is_german', 'risk_score',
    'legacy_script_hosts_count', 'legacy_script_hosts', 'legacy_script_sample',
    'has_dead_eu_odr_link', 'missing_widerrufsbutton',
    'a11y_issues_count', 'a11y_issues', 'emails', 'error', 'checked_at',
  ];
  const csvLines = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => escapeCsv(r[h])).join(',')),
  ];

  const drafts = rows.map(buildDraftEmail).filter(Boolean);

  await fs.writeFile(path.join(options.outDir, 'results.json'), JSON.stringify(rows, null, 2), 'utf8');
  await fs.writeFile(path.join(options.outDir, 'results.csv'), csvLines.join('\r\n') + '\r\n', 'utf8');
  await fs.writeFile(path.join(options.outDir, 'draft_emails.txt'), drafts.join('\n\n'), 'utf8');
  await fs.writeFile(path.join(options.outDir, 'report.html'), buildHtmlReport(rows), 'utf8');

  return { rows, draftsCount: drafts.length, outDir: options.outDir };
}

async function main() {
  const args = process.argv.slice(2);
  const fileArg = args.find((a) => !a.startsWith('--'));
  if (!fileArg) {
    console.error('Usage: node scanner/scan.mjs <targets.txt> [--concurrency=3] [--timeout=15000] [--allow-localhost]');
    process.exit(1);
  }

  const concurrencyArg = args.find((a) => a.startsWith('--concurrency='));
  const timeoutArg = args.find((a) => a.startsWith('--timeout='));
  const raw = await fs.readFile(path.resolve(fileArg), 'utf8');
  const targets = raw.split(/\r?\n/).map(normalizeUrl).filter(Boolean);
  if (targets.length === 0) {
    console.error('No valid URLs found in targets file.');
    process.exit(1);
  }

  const { rows, draftsCount, outDir } = await runScan(targets, {
    concurrency: concurrencyArg ? Math.max(1, Number(concurrencyArg.split('=')[1]) || 3) : 3,
    timeoutMs: timeoutArg ? Math.max(2000, Number(timeoutArg.split('=')[1]) || 15000) : 15000,
    allowLocalhost: args.includes('--allow-localhost'),
  });

  console.log(`Done! Scanned ${rows.length} site(s). Generated ${draftsCount} draft email(s) in ${outDir}`);
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
