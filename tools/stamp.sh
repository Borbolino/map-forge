#!/usr/bin/env bash
# Copies the site to OUT and adds ?v=VERSION to every local script/stylesheet URL,
# so a new deploy never mixes with files cached from an older one.
# Usage: tools/stamp.sh VERSION OUT_DIR
set -euo pipefail
V="$1"; OUT="$2"
rm -rf "$OUT"; mkdir -p "$OUT"
cp -r index.html favicon.svg .nojekyll css js "$OUT"/
sed -i -E "s#(from '\./[A-Za-z0-9_-]+\.js)'#\1?v=$V'#g" "$OUT"/js/*.js
sed -i -E "s#(href=\"css/app\.css)\"#\1?v=$V\"#; s#(src=\"js/main\.js)\"#\1?v=$V\"#" "$OUT"/index.html
# Fail the deploy if any local import was missed.
if grep -nE "from '\./[A-Za-z0-9_-]+\.js'" "$OUT"/js/*.js; then echo "unstamped import" >&2; exit 1; fi
grep -q "js/main.js?v=$V" "$OUT"/index.html
echo "Stamped $(grep -o "?v=$V" -r "$OUT" | wc -l) URLs with v=$V"
