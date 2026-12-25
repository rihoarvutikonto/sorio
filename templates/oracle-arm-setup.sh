#!/usr/bin/env bash
# Safe, repeatable setup script for Oracle Cloud Always Free Ubuntu ARM64 (2 OCPU / 12 GB RAM limit)
# Review before running! Makes no permanent DNS/domain/billing changes.

set -euo pipefail

echo "==> Updating apt packages..."
sudo apt-get update && sudo apt-get upgrade -y

echo "==> Installing Python 3, venv, git, curl..."
sudo apt-get install -y python3 python3-venv python3-pip git curl

echo "==> Installing Node.js 24 LTS (if missing)..."
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

echo "==> Creating Python virtualenv for Playwright ARM64 scanner..."
mkdir -p "$HOME/shopify-rescue-2027"
cd "$HOME/shopify-rescue-2027"
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip playwright
python -m playwright install chromium
sudo "$(which python)" -m playwright install-deps chromium

echo "==> Public static IPv4 for Shopify IP allowlist:"
curl -s https://api.ipify.org; echo ""
echo "==> Done! Copy scanner/scan.py and targets.txt here, then run:"
echo "    source .venv/bin/activate && python scanner/scan.py targets.txt"
