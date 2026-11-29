#!/bin/bash

set -euo pipefail

sh supervisor/wait-for.sh localhost $SYNCING_SERVER_PORT
exec sh ../../docker/run-service.sh docker/entrypoint-worker.js
