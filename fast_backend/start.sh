#!/bin/bash
# Database & GeoServer setup — run from the project root after `docker compose up -d`:
#   ./fast_backend/start.sh
set -e

cd "$(dirname "$0")/.."
BACKEND="docker compose exec -T fast_backend"

if ! docker compose ps --status running --services | grep -qx fast_backend; then
    echo "fast_backend is not running — start services first: docker compose up -d"
    exit 1
fi

echo "==> Waiting for database"
tries=0
until docker compose exec -T database sh -c 'pg_isready -q -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' </dev/null >/dev/null 2>&1; do
    tries=$((tries + 1))
    if [ "$tries" -ge 90 ]; then
        echo "Database not ready after 3 minutes; check: docker compose logs database"
        exit 1
    fi
    sleep 2
done

echo "==> Seeding PostGIS database from media/"
$BACKEND python -m script.load_database

echo "==> Publishing vector layers (Boundary, River_india, Villages, UP Cadastrals) to GeoServer"
$BACKEND python -m script.geoserver_publish

echo "==> Generating & publishing River Corridor & WQI Rasters to GeoServer"
$BACKEND python -m script.geoserver_raster

echo "River Lab setup complete."
