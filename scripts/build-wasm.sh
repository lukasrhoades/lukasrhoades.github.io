#!/usr/bin/env bash
# Compile the vin editor (kilo-derived vi subset) to WebAssembly for the
# /vin live demo. Artifacts land in public/wasm-vin/ and are committed, so a
# machine without emcc can still build the site — this script just refreshes
# them. Exits 0 with a notice when emcc is unavailable (e.g. CI).
#
# Design note — blocking stdin in the browser:
#   vin blocks in read(0, &c, 1). JS TTY get_char overrides CANNOT pause the
#   editor (the JS read loop keeps polling, so Asyncify's cooperative unwind
#   never happens and the module traps). Instead vin-shim.c overrides `read`
#   at link time and routes fd-0 reads through the async JS import
#   vin_read_stdin (vin-async.js), which suspends via Asyncify until the
#   embedder calls Module.vinWake(). The native build never compiles the shim,
#   so vin.c stays untouched.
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
emcc vin.c vin-shim.c \
  -O2 \
  -o "$OUT/vin.js" \
  --js-library vin-async.js \
  -sASYNCIFY_IMPORTS=vin_read_stdin \
  -sASYNCIFY -sASYNCIFY_STACK_SIZE=65536 \
  -sEXPORTED_FUNCTIONS=_main,_vin_read_stdin \
  -sEXIT_RUNTIME=0 \
  -sFORCE_FILESYSTEM=1 \
  -sMODULARIZE=1 \
  -sEXPORT_NAME=createVinModule \
  -sEXPORTED_RUNTIME_METHODS=FS,callMain \
  --embed-file demo.c@/demo.c

echo "wasm artifacts written to $OUT:"
ls -la "$OUT"
