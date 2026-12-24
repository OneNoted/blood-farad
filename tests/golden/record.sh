#!/bin/sh
set -eu
farad=$1
transcript=$(dirname "$0")/transcript.txt
grep '^\$ farad ' "$transcript" | while IFS= read -r line; do
    printf '%s\n' "$line"
    eval "$farad ${line#\$ farad }" 2>&1 || printf '[%s]\n' "$?"
done > "$transcript.new"
mv "$transcript.new" "$transcript"
