#!/usr/bin/env bash
set -euo pipefail

verify=tooling/distribution/src/consumer/verify-release.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
out=$tmp/artifacts
mkdir -p "$out" "$tmp/package"
version=0.1.0-alpha.0
source=0123456789abcdef0123456789abcdef01234567
printf '%s\n' "$version" > "$out/VERSION"
printf '%s\n' "$source" > "$out/SOURCE_COMMIT"
touch "$out/CHANGELOG.md" "$tmp/package/LICENSE"
pack() {
  local index=$1 name=$2 dependency=$3
  jq -n --arg name "$name" --arg version "$version" --arg dependency "$dependency" \
    '{name:$name, version:$version, license:"MIT", dependencies:{tinfra:$dependency}}' > "$tmp/package/package.json"
  tar -czf "$out/$index.tgz" -C "$tmp" package
}
checksums() { (cd "$out" && sha256sum -- *.tgz > SHA256SUMS); }
run_verify() { bash "$verify" "$out" "$version" "$source" "$1" "$tmp/order"; }
pack 1 @tinfra/discovery-go-linux-x64 "$version"
pack 2 @tinfra/discovery-go-darwin-arm64 "$version"
pack 3 tinfra "$version"
pack 4 @tinfra/kit "$version"
pack 5 @tinfra/workspaces "$version"
pack 6 @tinfra/cli "$version"
checksums
run_verify alpha
diff -u <(printf '%s\n' "$out"/{1,2,3,4,5,6}.tgz) "$tmp/order"
if run_verify latest; then echo 'prerelease latest accepted' >&2; exit 1; fi
printf '%s\n' 1111111111111111111111111111111111111111 > "$out/SOURCE_COMMIT"
if run_verify alpha; then echo 'wrong source accepted' >&2; exit 1; fi
printf '%s\n' "$source" > "$out/SOURCE_COMMIT"
sed -i '$d' "$out/SHA256SUMS"
if run_verify alpha; then echo 'incomplete checksums accepted' >&2; exit 1; fi
checksums
printf 'tampered' >> "$out/3.tgz"
if run_verify alpha; then echo 'tampered archive accepted' >&2; exit 1; fi
pack 3 tinfra "$version"
pack 4 @tinfra/kit 'workspace:*'
checksums
if run_verify alpha; then echo 'workspace dependency accepted' >&2; exit 1; fi
pack 4 @tinfra/kit "$version"
pack 6 @tinfra/kit "$version"
checksums
if run_verify alpha; then echo 'duplicate package accepted' >&2; exit 1; fi
printf 'Artifact verification tests passed\n'
