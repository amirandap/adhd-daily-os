#!/usr/bin/env bash
# Writes deploy=true|false: is there a change since the last deployed commit that reaches the server?
# Docs, tests, blank lines and re-spacing do not count. When in doubt, it deploys.
# Usage: needs-deploy.sh <base-sha> <head-sha>
set -euo pipefail
base="${1:-}" head="${2:-HEAD}"
out="${GITHUB_OUTPUT:-/dev/stdout}"

if [ -z "$base" ] || ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  echo "No known base commit: deploying."
  echo "deploy=true" >> "$out"
  exit 0
fi

skip=(':(exclude,glob)**/*.md' ':(exclude)docs' ':(exclude)tests' ':(exclude)LICENSE'
      ':(exclude).github/ISSUE_TEMPLATE' ':(exclude).claude' ':(exclude).gitignore')

changed=0
while IFS= read -r -d '' file; do
  # Indentation is syntax in Python and YAML: there only trailing spaces and blank lines are ignored.
  case "$file" in
    *.py|*.yml|*.yaml|Makefile|*.mk) space=(--ignore-space-at-eol) ;;
    *) space=(--ignore-space-change) ;;
  esac
  # Added, removed, binary and mode changes always count.
  summary=$(git diff --no-renames --summary "$base" "$head" -- ":(literal)$file")
  lines=$(git diff --no-renames --numstat "${space[@]}" --ignore-blank-lines "$base" "$head" -- ":(literal)$file")
  if [ -n "$summary" ] || { [ -n "$lines" ] && ! [[ "$lines" == $'0\t0\t'* ]]; }; then
    echo "Reaches the server: $file"
    changed=1
  fi
done < <(git diff --no-renames --name-only -z "$base" "$head" -- . "${skip[@]}")

if [ "$changed" = 1 ]; then
  echo "deploy=true" >> "$out"
else
  echo "Only docs, tests or spacing changed: not deploying."
  echo "deploy=false" >> "$out"
fi
