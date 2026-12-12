#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
version=$(node -p 'require("./manifest.json").version')
out="dist/firefox/thriftbooks-link-on-amazon-$version.zip"
mkdir -p dist/firefox
tmp=$(mktemp -d dist/firefox/.package.XXXXXX)
trap 'rm -rf "$tmp"' 0

zip -q -X "$tmp/add-on.zip" \
  manifest.json background.js content_script.js ui/injected.css \
  LICENSE README.md PRIVACY.md
mv "$tmp/add-on.zip" "$out"
printf '%s\n' "$out"
