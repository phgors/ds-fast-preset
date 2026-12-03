#!/bin/sh
# Entry point for the plugin's SessionStart hook.
# Finds a Node runtime and runs the injector. Exits 0 silently when Node is
# unavailable, so a missing runtime never blocks session startup.
set -u

here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd) || exit 0

for candidate in \
  "${ZCODE_NODE_BIN:-}" \
  "$(command -v node 2>/dev/null || true)" \
  /opt/nodejs/bin/node
do
  [ -n "$candidate" ] && [ -x "$candidate" ] || continue
  exec "$candidate" "$here/session-contract.js"
done

exit 0
