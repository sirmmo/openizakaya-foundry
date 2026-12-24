#!/bin/sh
# Refreshes vendor/openizakaya/ (OpenIzakaya's GM runner, the engine files it needs and the venue
# scene export, unchanged) and vendor/openizakaya/modules/<module>/ (the tavern modules the GM's
# Tavern window offers) from a checkout of github.com/sirmmo/openizakaya:
#   sh tools/vendor-openizakaya.sh [/srv/games/openizakaya]
# The runner and engine are GPL-3.0-or-later; The Crooked Milestone is CC BY 4.0 (its CREDITS.md
# and LICENSE go with it). Only the active GM's client loads them (a dynamic import, and fetches
# of the module files): a player's client never does, so the GM layer (data/gm.json) is never
# sent to a player's browser by this module.
set -e
cd "$(dirname "$0")/.."
OI=${1:-/srv/games/openizakaya}
rev=$(git -C "$OI" rev-parse --short HEAD 2>/dev/null || echo unknown)
dst=vendor/openizakaya
rm -rf "$dst"
mkdir -p "$dst/engine" "$dst/hosts/gm" "$dst/modules"
for f in content i18n rules season story; do cp "$OI/engine/$f.js" "$dst/engine/"; done
cp "$OI/hosts/layer.js" "$dst/hosts/"
for f in runner scene ofm-scene; do cp "$OI/hosts/gm/$f.js" "$dst/hosts/gm/"; done
cp "$OI/LICENSE" "$dst/LICENSE"
for m in milestone; do
  out=$dst/modules/$m
  mkdir -p "$out"
  cp "$OI/modules/$m/module.json" "$OI/modules/$m/CREDITS.md" "$OI/modules/$m/LICENSE" "$out/"
  cp -r "$OI/modules/$m/data" "$out/data"
done
printf 'OpenIzakaya GM runner and engine, vendored from github.com/sirmmo/openizakaya at %s by tools/vendor-openizakaya.sh.\nGPL-3.0-or-later (LICENSE). Do not edit: change OpenIzakaya and vendor again.\nThe tavern modules are in modules/ (The Crooked Milestone: CC BY 4.0, see its CREDITS.md).\n' "$rev" > "$dst/README.md"
printf '%s\n' "$rev" > "$dst/REVISION"
echo "vendored openizakaya $rev"
