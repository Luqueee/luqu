#!/usr/bin/env bash
# Reads `git diff --no-renames -U0` of `packages/*/etc/*.api.md` and `.changeset/*.md` and prints `missing` when a public API
# report loses a declaration line but no changeset asks for a breaking bump, `ok` otherwise. The argument is the current
# version: before 1.0 a breaking change bumps the minor (or the major), from 1.0 the major. Doc comment lines do not count,
# and a removed line is not proof of a break (a widened signature also replaces its line): the reviewer decides.
set -eu

version=${1:?usage: breaking-bump.sh <current-version>}
if [[ "$version" == 0.* ]]; then breaking='minor|major'; else breaking='major'; fi

file=
removed=0
bumped=false
while IFS= read -r line; do
  case "$line" in
    'diff --git a/'*) file=${line##* b/} ;;
    '+++ '* | '--- '*) ;;
    -*)
      if [[ "$file" == packages/*/etc/*.api.md ]]; then
        text=${line#-}
        text=${text#"${text%%[![:space:]]*}"}
        case "$text" in '' | '*'* | '/**'* | '//'*) ;; *) removed=$((removed + 1)) ;; esac
      fi
      ;;
    +*)
      if [[ "$file" == .changeset/*.md && "$file" != .changeset/README.md ]] &&
        [[ "$line" =~ ^\+[[:space:]]*[\'\"]?[^\'\":]+[\'\"]?[[:space:]]*:[[:space:]]*[\'\"]?($breaking)[\'\"]?[[:space:]]*$ ]]; then
        bumped=true
      fi
      ;;
  esac
done

if [ "$removed" -gt 0 ] && [ "$bumped" = false ]; then
  printf 'missing\n'
else
  printf 'ok\n'
fi
