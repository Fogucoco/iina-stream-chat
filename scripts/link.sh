#!/bin/sh
# Symlink the development build into IINA's plugins folder. Safe to run again.
set -eu
source_dir="$(cd "$(dirname "$0")/.." && pwd)/dist/iina-stream-chat.iinaplugin"
target="$HOME/Library/Application Support/com.colliderli.iina/plugins/iina-stream-chat.iinaplugin-dev"

if [ -L "$target" ]; then
  if [ "$(readlink "$target")" = "$source_dir" ]; then
    echo "Already linked: $target"
    exit 0
  fi
  echo "Link exists but points elsewhere: $(readlink "$target")" >&2
  exit 1
elif [ -e "$target" ]; then
  echo "Not a symlink, leaving it alone: $target" >&2
  exit 1
fi

ln -s "$source_dir" "$target"
echo "Linked: $target"
