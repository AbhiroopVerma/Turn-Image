#!/bin/sh
# Rebuilds js/core/engine.wasm from engine/. Only needed after changing the Rust.
# Needs: rustup target add wasm32-unknown-unknown
set -eu
cd "$(dirname "$0")/../engine"
RUSTFLAGS="-C target-feature=+simd128 -C link-arg=-zstack-size=65536" \
  cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/turn_image_engine.wasm ../js/core/engine.wasm
