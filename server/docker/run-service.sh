#!/bin/sh
set -eu

# Supervisor starts each service in its package directory. Keep that working
# directory for dotenv and pass both PnP hooks through to Node subprocesses.
server_root=$(cd ../.. && pwd)
export NODE_OPTIONS="--require \"${server_root}/.pnp.cjs\" --experimental-loader \"${server_root}/.pnp.loader.mjs\"${NODE_OPTIONS:+ ${NODE_OPTIONS}}"
exec node "$@"
