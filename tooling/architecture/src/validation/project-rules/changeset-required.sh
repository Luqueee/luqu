#!/usr/bin/env bash
# Reads `git diff --name-status -z --no-renames` and prints `missing` when a change touches a package without adding or
# editing a changeset, `ok` otherwise. Package READMEs and tests need none; a release pull request consumes changesets.
set -eu

needs=false
has=false
release=false
while IFS= read -r -d '' status && IFS= read -r -d '' path; do
  case "$path" in
    .changeset/README.md) ;;
    .changeset/*.md)
      if [ "$status" = D ]; then release=true; else has=true; fi
      ;;
    packages/*/README.md | packages/*/test/* | packages/*/typetest/* | packages/*.test.ts) ;;
    packages/*) needs=true ;;
  esac
done

if [ "$needs" = true ] && [ "$has" = false ] && [ "$release" = false ]; then
  printf 'missing\n'
else
  printf 'ok\n'
fi
