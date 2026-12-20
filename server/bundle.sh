#!/bin/bash

set -eu
cd "$(dirname "$0")"
SERVICE=${1:-}

if [ "$SERVICE" == "" ]; then
  echo "Please input a service name as parameter"

  exit 1
fi

if [[ ! "$SERVICE" =~ ^[a-z][a-z0-9-]*$ || ! -f "packages/$SERVICE/Dockerfile" ]]; then
  echo "Unknown server service: $SERVICE" >&2
  exit 1
fi

# Each service Dockerfile builds the workspace graph from the server root.
# Package names need not match directory names (e.g. auth and api-gateway).
echo "Building local Standard Red Notes image for service: $SERVICE"
docker build . -f "packages/$SERVICE/Dockerfile" -t "standard-red-notes/$SERVICE:local"
