#!/usr/bin/env bash
set -euo pipefail

temp_dir="$(mktemp -d)"
trap 'rm -rf "$temp_dir"' EXIT

if ! command -v node >/dev/null || ! command -v npm >/dev/null ||
   ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)'; then
  case "$(uname -m)" in
    arm64) arch=arm64 ;;
    x86_64) arch=x64 ;;
    *) echo 'ClearSlip requires an Apple silicon or Intel Mac.' >&2; exit 1 ;;
  esac
  echo 'Downloading portable Node.js 24 from nodejs.org...'
  node_dist='https://nodejs.org/dist/latest-v24.x'
  curl -fsSL "$node_dist/SHASUMS256.txt" -o "$temp_dir/node-shasums.txt"
  entry="$(awk -v arch="$arch" '$2 ~ "^node-v24[.][0-9]+[.][0-9]+-darwin-" arch "[.]tar[.]gz$" {print; exit}' "$temp_dir/node-shasums.txt")"
  read -r checksum archive <<< "$entry"
  [[ "$checksum" =~ ^[0-9a-f]{64}$ && -n "$archive" ]]
  version="${archive%%-darwin-*}"
  curl -fsSL "https://nodejs.org/dist/${version#node-}/$archive" -o "$temp_dir/$archive"
  (cd "$temp_dir" && printf '%s  %s\n' "$checksum" "$archive" | shasum -a 256 -c -)
  tar -xzf "$temp_dir/$archive" -C "$temp_dir"
  export PATH="$temp_dir/${archive%.tar.gz}/bin:$PATH"
fi

tag='installer-v1.0.0'
echo 'Downloading ClearSlip from GitHub...'
curl -fsSL "https://github.com/itchampclub/ClearSlip/archive/refs/tags/$tag.tar.gz" -o "$temp_dir/clearslip.tar.gz"
tar -xzf "$temp_dir/clearslip.tar.gz" -C "$temp_dir"
node "$temp_dir/ClearSlip-$tag/scripts/install-cloudflare.mjs"
