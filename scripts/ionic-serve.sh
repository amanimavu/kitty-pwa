#!/bin/sh
set -eu

# VS Code's WebNative extension launches commands through a minimal shell PATH
# that can point at the system Node, which is older than Angular CLI supports.
# When fnm is available, run the dev server with the project's pinned Node
# version from .node-version/.nvmrc instead.
FNM_BIN="${FNM_DIR:-$HOME/.local/share/fnm}/fnm"
if [ -x "$FNM_BIN" ]; then
  exec "$FNM_BIN" exec -- ng serve "$@"
fi
if command -v fnm >/dev/null 2>&1; then
  exec fnm exec -- ng serve "$@"
fi
exec ng serve "$@"
