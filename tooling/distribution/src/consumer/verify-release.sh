#!/usr/bin/env bash
set -euo pipefail

out=$1 version=$2 source=$3 tag=$4 order=$5
[[ $version =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[0-9A-Za-z.-]+)?$ ]]
[[ $source =~ ^[0-9a-f]{40}$ && $tag =~ ^[a-zA-Z][a-zA-Z0-9._-]*$ ]]
[[ $tag != latest || $version != *-* ]]
cmp -s "$out/VERSION" <(printf '%s\n' "$version")
cmp -s "$out/SOURCE_COMMIT" <(printf '%s\n' "$source")
test -f "$out/CHANGELOG.md"

shopt -s nullglob
archives=("$out"/*.tgz)
[[ ${#archives[@]} == 6 ]]
for archive in "${archives[@]}"; do
  [[ ${archive##*/} =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*\.tgz$ ]]
done
# Require the complete canonical checksum list, not just the entries it happens to contain.
diff -u <(cd "$out" && sha256sum -- *.tgz | sort) <(sort "$out/SHA256SUMS")

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
for archive in "${archives[@]}"; do
  tar -tf "$archive" > "$work/contents"
  grep -Fxq 'package/LICENSE' "$work/contents"
  tar -xOf "$archive" package/package.json > "$work/manifest"
  name=$(jq -er --arg version "$version" '
    select(.version == $version and .license == "MIT") |
    select([.dependencies, .optionalDependencies, .peerDependencies] | map(. // {} | to_entries[]) |
      all((.value | type == "string") and (.value | startswith("workspace:") | not) and
        (if .key == "tinfra" or (.key | startswith("@tinfra/")) then .value == $version else true end))) |
    .name' "$work/manifest")
  case "$name" in
    @tinfra/discovery-go-linux-x64) key=1 ;;
    @tinfra/discovery-go-darwin-arm64) key=2 ;;
    tinfra) key=3 ;;
    @tinfra/kit) key=4 ;;
    @tinfra/workspaces) key=5 ;;
    @tinfra/cli) key=6 ;;
    *) exit 1 ;;
  esac
  [[ ! -e $work/$key ]]
  printf '%s\n' "$archive" > "$work/$key"
done
: > "$order"
for key in {1..6}; do cat "$work/$key" >> "$order"; done
