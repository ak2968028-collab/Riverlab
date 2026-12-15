# River Lab 3D — Interactive River Scenario & Hydrology Simulator

An interactive 3D River Scenario Visualizer inspired by Carbon Lab 3D, built on India's **30,546-river shapefile** (`fast_backend/media/River_india/River.shp`) paired with Streeter–Phelps dissolved oxygen sag modeling, flood/drought hydraulics, CPCB water quality classification (`Class A–E`), and engineering + nature-based restoration controls.

## Directory Structure
- `fast_backend/` — FastAPI + `pyogrio` + `shapely` API serving river basins, river search, real polyline geometries, geodesic lengths, and calibrated dummy hydrology baselines (`Dockerfile`, `gunicorn.conf.py`).
- `frontend/` — Next.js 16 + React 19 3-pane workbench with interactive 3D HTML5 Canvas scene (`RiverLabScene`), WGS84 shapefile locator map (`RiverGeoPreview`), longitudinal DO Sag & BOD curve (`RiverProfileStrip`), scenario chips, and restoration sliders (`Dockerfile`).
- `database/` — PostGIS initialization SQL (`init-databases.sql`).
- `geoserver/` — GeoServer SLD styling (`river_india.sld`).
- `docker-compose.yml` — `fast_backend`, `frontend`, `database` (PostGIS 17), `geoserver`, and `cloudflared` (optional `tunnel` profile).

## Quick Start (Docker + Cloudflared)
```bash
# Start core stack (frontend :3001, fast_backend :8001, database :5435, geoserver :8081)
docker compose up -d --build
./fast_backend/start.sh

# Or with Cloudflare Tunnel (after setting CLOUDFLARE_TUNNEL_TOKEN in .env):
cp .env.example .env
docker compose --profile tunnel up -d --build
./fast_backend/start.sh
```

## Local Development (Without Docker)
```bash
# Terminal 1 — FastAPI backend (port 8001)
cd fast_backend
uvicorn app.main:app --reload --port 8001

# Terminal 2 — Next.js frontend (port 3001, proxies /api -> 8001)
cd frontend
npm install
npm run dev -- --port 3001
```
