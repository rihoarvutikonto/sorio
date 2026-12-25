#!/usr/bin/env node
/**
 * Self-contained end-to-end verification test for scanner/scan.mjs
 * Spins up a temporary local mock HTTP server (no external network calls).
 */

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { runScan } from './scan.mjs';

const BUGGY_DE_SHOPIFY_HTML = `<!doctype html>
<html>
<head>
  <script src="https://cdn.shopify.com/s/files/1/theme.js"></script>
  <script src="https://popups.legacy-widget-app.example/embed.js"></script>
  <script src="https://reviews.old-stars.example/loader.js"></script>
</head>
<body>
  <img src="banner.jpg" />
  <a href="https://ec.europa.eu/consumers/odr">OS-Plattform</a>
  <a href="/pages/impressum">Impressum</a>
</body>
</html>`;

const IMPRESSUM_HTML = `<!doctype html>
<html lang="de"><head><title>Impressum</title></head>
<body>
  <p>E-Mail: kontakt@mockshop-test.de</p>
  <img src="logo.png" alt="Logo" />
</body></html>`;

const CLEAN_HTML = `<!doctype html>
<html lang="de"><head><title>Sauberer Shop</title></head>
<body>
  <img src="hero.jpg" alt="Produktfoto" />
  <button>Vertrag widerrufen</button>
  <p>info@clean-test.de</p>
</body></html>`;

async function main() {
  const server = http.createServer((req, res) => {
    const urlPath = req.url || '/';
    if (urlPath === '/buggy') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'X-ShopId': '123456' });
      res.end(BUGGY_DE_SHOPIFY_HTML);
      return;
    }
    if (urlPath === '/pages/impressum') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(IMPRESSUM_HTML);
      return;
    }
    if (urlPath === '/clean') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(CLEAN_HTML);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const tmpOut = await fs.mkdtemp(path.join(os.tmpdir(), 'sr2027-test-'));

  try {
    const { rows, draftsCount } = await runScan([`${base}/buggy`, `${base}/clean`], {
      allowLocalhost: true,
      forceGermanCheck: true,
      outDir: tmpOut,
      concurrency: 2,
      timeoutMs: 5000,
    });

    assert.equal(rows.length, 2, 'Expected 2 scanned rows');

    const buggy = rows.find((r) => r.url.endsWith('/buggy'));
    const clean = rows.find((r) => r.url.endsWith('/clean'));

    // Buggy mock assertions
    assert.equal(buggy.is_shopify, true, 'Should detect Shopify');
    assert.equal(buggy.legacy_script_hosts_count, 2, 'Should detect 2 third-party scripts');
    assert.equal(buggy.has_dead_eu_odr_link, true, 'Should detect dead EU ODR link');
    assert.equal(buggy.missing_widerrufsbutton, true, 'Should flag missing Widerrufsbutton');
    assert.equal(buggy.a11y_issues_count, 3, 'Should flag missing lang, title, and img alt');
    assert.equal(buggy.emails, 'kontakt@mockshop-test.de', 'Should extract email from /pages/impressum');
    assert.ok(buggy.risk_score >= 80, `Expected high risk score >= 80, got ${buggy.risk_score}`);

    // Clean mock assertions
    assert.equal(clean.is_shopify, false, 'Clean mock is not Shopify');
    assert.equal(clean.legacy_script_hosts_count, 0, 'Clean mock has 0 third-party scripts');
    assert.equal(clean.has_dead_eu_odr_link, false, 'Clean mock has no dead ODR link');
    assert.equal(clean.missing_widerrufsbutton, false, 'Clean mock has Widerrufsbutton');
    assert.equal(clean.a11y_issues_count, 0, 'Clean mock has 0 a11y flags');
    assert.equal(clean.risk_score, 0, 'Clean mock risk score should be 0');

    // Output artifact assertions
    assert.equal(draftsCount, 1, 'Only buggy site should produce a draft email');
    const csv = await fs.readFile(path.join(tmpOut, 'results.csv'), 'utf8');
    const json = await fs.readFile(path.join(tmpOut, 'results.json'), 'utf8');
    const drafts = await fs.readFile(path.join(tmpOut, 'draft_emails.txt'), 'utf8');
    const html = await fs.readFile(path.join(tmpOut, 'report.html'), 'utf8');

    assert.ok(csv.includes('kontakt@mockshop-test.de'));
    assert.ok(json.includes('legacy-widget-app.example'));
    assert.ok(drafts.includes('TO: kontakt@mockshop-test.de'));
    assert.ok(html.includes('Sorio — Preflight Audit Report'));

    console.log('ALL TESTS PASSED:', {
      buggyRiskScore: buggy.risk_score,
      buggyEmail: buggy.emails,
      cleanRiskScore: clean.risk_score,
      draftsCount,
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tmpOut, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
