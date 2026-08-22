#!/usr/bin/env bash
# Compile the vin editor (kilo-derived vi subset) to WebAssembly for the
# /vin live demo. Artifacts land in public/wasm-vin/ and are committed, so a
# machine without emcc can still build the site — this script just refreshes
# them. Exits 0 with a notice when emcc is unavailable (e.g. CI).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/wasm-src"
OUT="$ROOT/public/wasm-vin"

if ! command -v emcc >/dev/null 2>&1; then
  echo "emcc not found — skipping wasm rebuild (committed artifacts in public/wasm-vin/ still used)."
  exit 0
fi

mkdir -p "$OUT"
cd "$SRC"
emcc vin.c \
  -O2 \
  -o "$OUT/vin.js" \
  -sASYNCIFY -sASYNCIFY_STACK_SIZE=65536 \
  -sEXIT_RUNTIME=0 \
  -sFORCE_FILESYSTEM=1 \
  -sMODULARIZE=1 \
  -sEXPORT_NAME=createVinModule \
  -sEXPORTED_RUNTIME_METHODS=Asyncify,TTY,FS,callMain \
  --embed-file demo.c@/demo.c

echo "wasm artifacts written to $OUT:"
ls -la "$OUT"
