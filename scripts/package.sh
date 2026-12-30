#!/bin/sh
# Pack the built plugin into the file that IINA installs: a zip with Info.json at its top level.
set -eu
cd "$(dirname "$0")/../dist/iina-stream-chat.iinaplugin"
target="../iina-stream-chat.iinaplgz"
rm -f "$target"
zip -qrX "$target" . -x '.*' '*/.*'
echo "Packed: dist/iina-stream-chat.iinaplgz"
