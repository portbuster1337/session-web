#!/usr/bin/env bash
# Builds the libsession interop oracle used by test/interop/*.test.ts.
# Uses the libsession-util sources bundled in libsession_util_nodejs v0.7.5 (Session Desktop 1.18.3).
set -euo pipefail
WORK=${WORK:-/tmp/opencode}
OUT=${OUT:-$WORK/oracle}
L=$WORK/libsession_util_nodejs-v0.7.5/libsession-util
if [ ! -d "$L" ]; then
  curl -sL -o "$WORK/lsn.tgz" https://github.com/session-foundation/libsession-util-nodejs/releases/download/v0.7.5/libsession_util_nodejs-v0.7.5.tar.gz
  tar -xzf "$WORK/lsn.tgz" -C "$WORK" && rm "$WORK/lsn.tgz"
fi
B=$L/build
if [ ! -f "$B/src/libsession-config.a" ]; then
  cmake -S "$L" -B "$B" -DCMAKE_BUILD_TYPE=Release -DENABLE_NETWORKING=OFF -DENABLE_NETWORKING_SROUTER=OFF \
    -DWITH_TESTS=OFF -DBUILD_STATIC_DEPS=ON -DSTATIC_BUNDLE=ON -DUSE_LTO=OFF -DLIBSESSION_INSTALL=OFF \
    -DCMAKE_CXX_FLAGS="-O1 -g0" -DCMAKE_C_FLAGS="-O1 -g0"
  make -C "$B" -j"$(nproc)"
fi
Q=$L/external/session-router/external/oxen-libquic/external
g++ -std=c++20 -O1 -I"$L/include" -I"$B/include" -I"$Q/oxen-encoding" -I"$Q/oxen-logging/include" \
  -I"$Q/oxen-logging/fmt/include" -I"$Q/oxen-logging/spdlog/include" \
  -I"$L/external/libsodium-internal/src/libsodium/include" -I"$B/external/libsodium-internal/include" \
  -I"$L/external/date/include" -I"$L/external/session-router/external/nlohmann/include" \
  "$(dirname "$0")/oracle.cpp" -o "$OUT" \
  "$B/src/libsession-config.a" "$B/src/libsession-crypto.a" "$B/src/libsession-util.a" "$B/src/libversion.a" \
  "$B/proto/libsession-protos.a" "$B/external/protobuf/libprotobuf-lite.a" "$B/external/zstd/build/cmake/lib/libzstd.a" \
  "$B/external/simdutf/src/libsimdutf.a" "$B/external/session-router/external/oxen-libquic/external/oxen-logging/liboxen-logging.a" \
  "$B/external/session-router/external/oxen-libquic/external/oxen-logging/spdlog/libspdlog.a" \
  "$B/external/session-router/external/oxen-libquic/external/oxen-logging/fmt/libfmt.a" \
  "$B/external/libsodium-internal/libsodium-internal.a" -lpthread
echo "built $OUT"
