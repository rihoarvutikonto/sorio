#!/usr/bin/env node
/**
 * Tiny zero-dependency local preview server for landing/index.html
 */
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LANDING_FILE = path.resolve(__dirname, '..', 'landing', 'index.html');
const PORT = Number(process.env.PORT || 4173);

const server = http.createServer(async (_req, res) => {
  try {
    const html = await fs.readFile(LANDING_FILE, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(String(err));
  }
});

const HOST = process.env.HOST || '0.0.0.0';

server.listen(PORT, HOST, () => {
  console.log(`Preview running at http://${HOST}:${PORT}`);
});
