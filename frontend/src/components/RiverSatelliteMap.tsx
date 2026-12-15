"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { Layers, Maximize2, Radio, UploadCloud } from "lucide-react";
import RiverLoader from "@/components/RiverLoader";
import type { RiverReach, RiverSimulationResult } from "@/lib/riverModel";

export type RasterMode = "wqi" | "flood" | "nutrients";

export interface RasterGridData {
  river_code: number;
  river_name: string;
  mode: RasterMode;
  legend_title: string;
  unit: string;
  bounds: [number, number, number, number]; // [south, west, north, east]
  rows: number;
  cols: number;
  grid: number[][];
}

export interface GeoLayerItem {
  name: string;
  title: string;
  group: string;
  workspace: string;
  layer: string;
}

interface Props {
  reach: RiverReach;
  sim: RiverSimulationResult;
  rasterMode: RasterMode;
  onRasterModeChange: (m: RasterMode) => void;
  rasterData: RasterGridData | null;
  rasterLoading: boolean;
  wmsLayers: GeoLayerItem[];
  publishedGeoLayer: string | null;
  publishingRaster: boolean;
  loadingRiver: boolean;
  searchingRivers: boolean;
  onPublishToGeoServer: () => void;
}

type BasemapId = "satellite" | "terrain" | "street";

const BASEMAPS: Record<BasemapId, { label: string; url: string; attribution: string; labelsUrl?: string }> = {
  satellite: {
    label: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    labelsUrl: "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
    attribution: "Esri World Imagery",
  },
  terrain: {
    label: "Terrain",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
    attribution: "Esri World Topo Map",
  },
  street: {
    label: "Streets",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "OpenStreetMap contributors",
  },
};

function colorForValue(t: number, mode: RasterMode): [number, number, number, number] {
  if (t <= 0.03) return [0, 0, 0, 0];
  const k = Math.max(0, Math.min(1, t));

  const stops: [number, [number, number, number]][] =
    mode === "flood"
      ? [
          [0.0, [186, 230, 253]],
          [0.35, [56, 189, 248]],
          [0.65, [2, 132, 199]],
          [0.85, [124, 58, 237]],
          [1.0, [220, 38, 38]],
        ]
      : mode === "nutrients"
        ? [
            [0.0, [190, 242, 100]],
            [0.35, [101, 163, 13]],
            [0.65, [202, 138, 4]],
            [0.85, [180, 83, 9]],
            [1.0, [120, 53, 15]],
          ]
        : [
            [0.0, [2, 132, 199]],
            [0.3, [34, 197, 94]],
            [0.55, [234, 179, 8]],
            [0.8, [249, 115, 22]],
            [1.0, [220, 38, 38]],
          ];

  for (let i = 1; i < stops.length; i++) {
    const [p1, c1] = stops[i];
    const [p0, c0] = stops[i - 1];
    if (k <= p1) {
      const f = (k - p0) / Math.max(1e-6, p1 - p0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * f),
        Math.round(c0[1] + (c1[1] - c0[1]) * f),
        Math.round(c0[2] + (c1[2] - c0[2]) * f),
        Math.round(135 + k * 95),
      ];
    }
  }
  const last = stops[stops.length - 1][1];
  return [last[0], last[1], last[2], 225];
}

function renderRasterToDataUrl(data: RasterGridData): string {
  const canvas = document.createElement("canvas");
  canvas.width = data.cols;
  canvas.height = data.rows;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(data.cols, data.rows);

  for (let r = 0; r < data.rows; r++) {
    const row = data.grid[r];
    for (let c = 0; c < data.cols; c++) {
      const val = row?.[c] ?? 0;
      const [red, green, blue, alpha] = colorForValue(val, data.mode);
      const idx = (r * data.cols + c) * 4;
      img.data[idx] = red;
      img.data[idx + 1] = green;
      img.data[idx + 2] = blue;
      img.data[idx + 3] = alpha;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

export default function RiverSatelliteMap({
  reach,
  sim,
  rasterMode,
  onRasterModeChange,
  rasterData,
  rasterLoading,
  wmsLayers,
  publishedGeoLayer,
  publishingRaster,
  loadingRiver,
  searchingRivers,
  onPublishToGeoServer,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const labelsLayerRef = useRef<L.TileLayer | null>(null);
  const riverLayerRef = useRef<L.GeoJSON | null>(null);
  const rasterOverlayRef = useRef<L.ImageOverlay | null>(null);
  const wmsRefs = useRef<Record<string, L.TileLayer.WMS>>({});

  const [basemap, setBasemap] = useState<BasemapId>("satellite");
  const [rasterOpacity, setRasterOpacity] = useState<number>(0.78);
  const [showScenarioRaster, setShowScenarioRaster] = useState<boolean>(true);
  const [layersOpen, setLayersOpen] = useState<boolean>(true);
  const [zoomLevel, setZoomLevel] = useState<number>(8);
  const [activeWms, setActiveWms] = useState<Record<string, boolean>>({
    "riverlab:river_india": true,
    "riverlab:boundary": true,
    "riverlab:villages": false,
    "riverlab:up_cadastrals": false,
    "riverlab_raster:river_corridor_risk": false,
  });

  // Automatically enable newly published GeoServer scenario raster layer
  useEffect(() => {
    if (publishedGeoLayer) {
      setActiveWms((prev) => ({ ...prev, [publishedGeoLayer]: true }));
    }
  }, [publishedGeoLayer]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [25.32, 82.97],
      zoom: 9,
      zoomControl: false,
    });
    L.control.zoom({ position: "bottomright" }).addTo(map);
    map.on("zoomend", () => setZoomLevel(map.getZoom()));
    mapRef.current = map;
    setZoomLevel(map.getZoom());

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch basemap tiles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseLayerRef.current) map.removeLayer(baseLayerRef.current);
    if (labelsLayerRef.current) map.removeLayer(labelsLayerRef.current);

    const cfg = BASEMAPS[basemap];
    baseLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19,
    }).addTo(map);

    if (cfg.labelsUrl) {
      labelsLayerRef.current = L.tileLayer(cfg.labelsUrl, {
        maxZoom: 19,
        pane: "overlayPane",
      }).addTo(map);
    }
  }, [basemap]);

  // Render active river GeoJSON polyline & fit bounds when river changes
  const lastRiverCodeRef = useRef<number | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (riverLayerRef.current) {
      map.removeLayer(riverLayerRef.current);
      riverLayerRef.current = null;
    }
    if (!reach.geojson) return;

    const strokeColor =
      sim.cpcbClass === "Class A" || sim.cpcbClass === "Class B"
        ? "#22c55e"
        : sim.cpcbClass === "Class C"
          ? "#38bdf8"
          : sim.cpcbClass === "Class D"
            ? "#f59e0b"
            : "#ef4444";

    const layer = L.geoJSON(reach.geojson as GeoJSON.GeoJsonObject, {
      style: {
        color: strokeColor,
        weight: 3.2,
        opacity: 0.95,
      },
    })
      .bindPopup(
        `<b>${reach.riverName}</b> (#${reach.riverCode})<br/>Basin: ${reach.basinName}<br/>Length: ${reach.totalRiverKm} km<br/>${sim.cpcbClass} · WQI ${sim.wqi}/100 · DO ${sim.doMgL} mg/L`
      )
      .addTo(map);

    riverLayerRef.current = layer;

    if (lastRiverCodeRef.current !== reach.riverCode) {
      lastRiverCodeRef.current = reach.riverCode;
      const b = layer.getBounds();
      if (b.isValid()) {
        map.fitBounds(b.pad(0.18), { maxZoom: 13 });
      }
    }
  }, [reach, sim.cpcbClass, sim.wqi, sim.doMgL]);

  // Render dynamic Scenario Raster overlay onto Satellite Map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (rasterOverlayRef.current) {
      map.removeLayer(rasterOverlayRef.current);
      rasterOverlayRef.current = null;
    }
    if (!showScenarioRaster || !rasterData) return;

    const [south, west, north, east] = rasterData.bounds;
    const url = renderRasterToDataUrl(rasterData);
    const overlay = L.imageOverlay(url, [
      [south, west],
      [north, east],
    ], {
      opacity: rasterOpacity,
      interactive: false,
    }).addTo(map);
    rasterOverlayRef.current = overlay;
  }, [rasterData, showScenarioRaster, rasterOpacity]);

  // Sync GeoServer WMS overlays
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const [layerId, existing] of Object.entries(wmsRefs.current)) {
      if (!activeWms[layerId]) {
        map.removeLayer(existing);
        delete wmsRefs.current[layerId];
      }
    }

    for (const [layerId, enabled] of Object.entries(activeWms)) {
      if (!enabled || wmsRefs.current[layerId]) continue;
      const [workspace] = layerId.split(":");
      const wms = L.tileLayer.wms(`/geoserver/${workspace}/wms`, {
        layers: layerId,
        format: "image/png",
        transparent: true,
        version: "1.1.1",
        opacity: layerId.includes("raster") || layerId.includes("river_") ? 0.78 : 0.88,
      });
      wms.addTo(map);
      wmsRefs.current[layerId] = wms;
    }
  }, [activeWms]);

  const fitRiver = () => {
    const map = mapRef.current;
    const layer = riverLayerRef.current;
    if (map && layer) {
      const b = layer.getBounds();
      if (b.isValid()) map.fitBounds(b.pad(0.18), { maxZoom: 13 });
    }
  };

  const toggleWms = (layerName: string) => {
    setActiveWms((prev) => ({ ...prev, [layerName]: !prev[layerName] }));
  };

  const legendGradient =
    rasterMode === "flood"
      ? "linear-gradient(90deg, #bae6fd, #38bdf8, #0284c7, #7c3aed, #dc2626)"
      : rasterMode === "nutrients"
        ? "linear-gradient(90deg, #bef264, #65a30d, #ca8a04, #b45309, #78350f)"
        : "linear-gradient(90deg, #0284c7, #22c55e, #eab308, #f97316, #dc2626)";

  return (
    <div className="sat-map-shell">
      <div ref={containerRef} className="sat-map-canvas" />

      {/* Top-Left Basemap & Fit Controls */}
      <div className="map-float-tl">
        <div className="basemap-pills" role="group" aria-label="Basemap style">
          {(Object.keys(BASEMAPS) as BasemapId[]).map((id) => (
            <button
              key={id}
              type="button"
              className={`map-pill ${basemap === id ? "active" : ""}`}
              onClick={() => setBasemap(id)}
            >
              {BASEMAPS[id].label}
            </button>
          ))}
        </div>
        <button type="button" className="map-pill" onClick={fitRiver} title="Zoom map to active river">
          <Maximize2 size={12} /> Fit {reach.riverName}
        </button>
      </div>

      {/* Top-Right GeoServer Layer Control */}
      <div className="map-float-tr">
        <button
          type="button"
          className="map-pill layer-toggle-btn"
          onClick={() => setLayersOpen((o) => !o)}
        >
          <Layers size={13} /> GeoServer Layers ({Object.values(activeWms).filter(Boolean).length})
        </button>

        {layersOpen && (
          <div className="geoserver-card">
            <div className="geoserver-card-head">
              <span>GeoServer WMS &amp; Rasters</span>
              <span className="zoom-tag">Z{zoomLevel}</span>
            </div>

            <label className="gs-layer-row">
              <input
                type="checkbox"
                checked={showScenarioRaster}
                onChange={(e) => setShowScenarioRaster(e.target.checked)}
              />
              <span>Live Scenario Raster Overlay</span>
            </label>

            <div className="gs-divider">GeoServer Vector &amp; Raster Stores</div>
            {wmsLayers.map((item) => (
              <label key={item.layer} className="gs-layer-row">
                <input
                  type="checkbox"
                  checked={!!activeWms[item.layer]}
                  onChange={() => toggleWms(item.layer)}
                />
                <span>{item.title}</span>
              </label>
            ))}

            {publishedGeoLayer && (
              <label className="gs-layer-row highlight">
                <input
                  type="checkbox"
                  checked={!!activeWms[publishedGeoLayer]}
                  onChange={() => toggleWms(publishedGeoLayer)}
                />
                <span>GeoServer: {publishedGeoLayer}</span>
              </label>
            )}

            <button
              type="button"
              className="publish-gs-btn"
              disabled={publishingRaster}
              onClick={onPublishToGeoServer}
            >
              <UploadCloud size={13} />
              {publishingRaster ? "Publishing GeoTIFF…" : "Publish Scenario GeoTIFF"}
            </button>
            <div className="gs-hint">
              Tip: Zoom ≥ 11 for Villages (`Villages.shp`) and ≥ 14 for UP Cadastrals (`UttarPradesh_Cadastrals.gpkg`).
            </div>
          </div>
        )}
      </div>

      {/* Bottom-Left Live Raster Mode & Legend */}
      <div className="map-float-bl">
        <div className="raster-mode-tabs">
          <button
            type="button"
            className={`map-pill ${rasterMode === "wqi" ? "active" : ""}`}
            onClick={() => onRasterModeChange("wqi")}
          >
            Water Quality Raster
          </button>
          <button
            type="button"
            className={`map-pill ${rasterMode === "flood" ? "active" : ""}`}
            onClick={() => onRasterModeChange("flood")}
          >
            Flood Depth Raster
          </button>
          <button
            type="button"
            className={`map-pill ${rasterMode === "nutrients" ? "active" : ""}`}
            onClick={() => onRasterModeChange("nutrients")}
          >
            Nutrients &amp; Silt Raster
          </button>
        </div>

        <div className="raster-legend-box">
          <div className="raster-legend-top">
            <span className="raster-title">
              <Radio size={12} color="#0284c7" />
              {rasterLoading ? "Updating raster…" : rasterData?.legend_title ?? "Scenario Raster"}
            </span>
            <span className="raster-opacity-wrap">
              Opacity
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={rasterOpacity}
                aria-label="Raster opacity"
                onChange={(e) => setRasterOpacity(Number(e.target.value))}
              />
            </span>
          </div>
          <div className="raster-ramp" style={{ background: legendGradient }} />
          <div className="raster-scale-labels">
            <span>Low / Baseline</span>
            <span>Moderate</span>
            <span>Severe / Peak</span>
          </div>
        </div>
      </div>

      {(loadingRiver || rasterLoading || publishingRaster || searchingRivers) && (
        <RiverLoader
          overlay
          label={
            publishingRaster
              ? `Publishing ${reach.riverName} GeoTIFF to GeoServer…`
              : loadingRiver
                ? `Loading ${reach.riverName} channel & geometry…`
                : searchingRivers
                  ? "Searching river network…"
                  : `Updating ${reach.riverName} scenario raster…`
          }
          sublabel="Please wait…"
        />
      )}
    </div>
  );
}
