"use client";

import type { RiverReach } from "@/lib/riverModel";

interface Props {
  reach: RiverReach;
}

function collectLines(geometry: { type: string; coordinates: unknown }): [number, number][][] {
  if (geometry.type === "LineString" && Array.isArray(geometry.coordinates)) {
    return [geometry.coordinates as [number, number][]];
  }
  if (geometry.type === "MultiLineString" && Array.isArray(geometry.coordinates)) {
    return geometry.coordinates as [number, number][][];
  }
  return [];
}

export default function RiverGeoPreview({ reach }: Props) {
  const lines = reach.geojson ? collectLines(reach.geojson.geometry) : [];
  const allPts = lines.flat();

  if (!allPts.length) {
    return (
      <div className="geo-preview-box empty">
        <span>Real shapefile locator loads via FastAPI (`River.shp`)</span>
      </div>
    );
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of allPts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const w = 260;
  const h = 110;
  const pad = 12;
  const spanX = Math.max(maxX - minX, 0.01);
  const spanY = Math.max(maxY - minY, 0.01);
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanY);
  const ox = (w - spanX * scale) / 2;
  const oy = (h - spanY * scale) / 2;

  const px = (lon: number) => ox + (lon - minX) * scale;
  const py = (lat: number) => h - (oy + (lat - minY) * scale);

  return (
    <div className="geo-preview-box">
      <div className="geo-preview-top">
        <span>SHP Geometry · Code #{reach.riverCode}</span>
        <span>{reach.totalRiverKm.toLocaleString()} km</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="geo-preview-svg" role="img" aria-label={`Map outline of ${reach.riverName}`}>
        <rect x="0" y="0" width={w} height={h} rx="6" fill="#eef6fb" />
        <line x1="0" y1={h / 2} x2={w} y2={h / 2} stroke="#dbeafe" strokeWidth="1" />
        <line x1={w / 2} y1="0" x2={w / 2} y2={h} stroke="#dbeafe" strokeWidth="1" />
        {lines.map((line, i) => {
          const d = line.map(([lon, lat], idx) => `${idx === 0 ? "M" : "L"}${px(lon).toFixed(1)},${py(lat).toFixed(1)}`).join(" ");
          return <path key={i} d={d} fill="none" stroke="#0284c7" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />;
        })}
        {allPts.length > 0 && (
          <>
            <circle cx={px(allPts[0][0])} cy={py(allPts[0][1])} r="3.2" fill="#16a34a" />
            <circle cx={px(allPts[allPts.length - 1][0])} cy={py(allPts[allPts.length - 1][1])} r="3.2" fill="#dc2626" />
          </>
        )}
      </svg>
      {reach.center && (
        <div className="geo-preview-foot">
          <span>Center: {reach.center[1].toFixed(3)}°N, {reach.center[0].toFixed(3)}°E</span>
          <span>Basin: {reach.basinName}</span>
        </div>
      )}
    </div>
  );
}
