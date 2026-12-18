#!/usr/bin/env bash
# Regera o mapa de arquitetura (v1.svg) e renderiza em PNG 2x com Chrome headless.
# CHROME: caminho do Chrome/Chromium (no Windows, ex: "/c/Program Files/Google/Chrome/Application/chrome.exe").
set -euo pipefail
cd "$(dirname "$0")"
CHROME="${CHROME:-/c/Program Files/Google/Chrome/Application/chrome.exe}"
python draw.py >/dev/null
for f in v*.svg; do
  read w h < <(python -c "import re,sys;m=re.search(r'viewBox=\"0 0 (\d+) (\d+)',open(sys.argv[1],encoding='utf-8').read());print(m[1],m[2])" "$f")
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --window-size="$w,$h" --screenshot="$(cygpath -w "$PWD/${f%.svg}.png" 2>/dev/null || echo "$PWD/${f%.svg}.png")" "file:///$(cygpath -m "$PWD/$f" 2>/dev/null || echo "$PWD/$f")" 2>/dev/null
done
echo "renderizado; abra cada PNG e confira"
