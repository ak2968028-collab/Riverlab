"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Droplets,
  HelpCircle,
  Info,
  RotateCcw,
  Sprout,
  TrendingUp,
  Waves,
  X,
} from "lucide-react";
import RiverGeoPreview from "@/components/RiverGeoPreview";
import RiverLoader from "@/components/RiverLoader";
import RiverProfileStrip from "@/components/RiverProfileStrip";
import RiverRestorationPanel from "@/components/RiverRestorationPanel";
import type { GeoLayerItem, RasterGridData, RasterMode } from "@/components/RiverSatelliteMap";
import {
  DEFAULT_RIVER_RESTORATION,
  FALLBACK_REACHES,
  RIVER_SCENARIOS,
  RIVER_STRESSORS,
  STRESSOR_COLORS,
  apiSceneToReach,
  simulateRiver,
  type ApiRiverScene,
  type RiverBasinItem,
  type RiverPressures,
  type RiverReach,
  type RiverRestorationState,
  type RiverStressorKey,
  type RiverSummaryItem,
} from "@/lib/riverModel";

const RiverSatelliteMap = dynamic(() => import("@/components/RiverSatelliteMap"), {
  ssr: false,
  loading: () => (
    <div className="sat-map-loading">
      <RiverLoader label="Loading satellite map & river layers…" sublabel="Please wait…" />
    </div>
  ),
});

const fmt = (v: number, d = 1) =>
  v.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });

export default function RiverLabPage() {
  // Shapefile catalog state from FastAPI (/api/rivers/*)
  const [basins, setBasins] = useState<RiverBasinItem[]>([]);
  const [featured, setFeatured] = useState<RiverSummaryItem[]>([]);
  const [searchList, setSearchList] = useState<RiverSummaryItem[]>([]);
  const [selectedBasin, setSelectedBasin] = useState<string>("Ganga");
  const [selectedSubBasin, setSelectedSubBasin] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCode, setSelectedCode] = useState<number>(26130); // Varuna default
  const [reach, setReach] = useState<RiverReach>(FALLBACK_REACHES[0]);
  const [loadingRiver, setLoadingRiver] = useState<boolean>(false);
  const [searchingRivers, setSearchingRivers] = useState<boolean>(false);
  const [apiStatus, setApiStatus] = useState<"connecting" | "live" | "fallback">("connecting");

  // GeoServer layers & Raster state
  const [wmsLayers, setWmsLayers] = useState<GeoLayerItem[]>([]);
  const [rasterMode, setRasterMode] = useState<RasterMode>("wqi");
  const [rasterData, setRasterData] = useState<RasterGridData | null>(null);
  const [rasterLoading, setRasterLoading] = useState<boolean>(false);
  const [publishingRaster, setPublishingRaster] = useState<boolean>(false);
  const [publishedGeoLayer, setPublishedGeoLayer] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Load basins, featured rivers, and GeoServer layers on mount
  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch("/api/rivers/basins").then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch("/api/rivers/featured").then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch("/api/geo/layers").then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ])
      .then(([basinData, featData, layersData]) => {
        if (!alive) return;
        setBasins(basinData);
        setFeatured(featData);
        if (Array.isArray(layersData)) setWmsLayers(layersData);
        setApiStatus("live");
      })
      .catch(() => {
        if (!alive) return;
        setApiStatus("fallback");
      });
    return () => {
      alive = false;
    };
  }, []);

  // Search rivers whenever basin / sub-basin / query changes
  useEffect(() => {
    let alive = true;
    const params = new URLSearchParams();
    if (selectedBasin) params.set("basin", selectedBasin);
    if (selectedSubBasin) params.set("sub_basin", selectedSubBasin);
    if (searchQuery.trim()) params.set("q", searchQuery.trim());
    params.set("limit", "100");

    setSearchingRivers(true);
    fetch(`/api/rivers/search?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => {
        if (!alive) return;
        setSearchList(data.items ?? []);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setSearchingRivers(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedBasin, selectedSubBasin, searchQuery]);

  // Load real geometry + hydrology baseline for selected River_Code
  useEffect(() => {
    let alive = true;
    setLoadingRiver(true);
    setPublishedGeoLayer(null);
    fetch(`/api/rivers/${selectedCode}/scene`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((scene: ApiRiverScene) => {
        if (!alive) return;
        setReach(apiSceneToReach(scene));
        setApiStatus("live");
      })
      .catch(() => {
        if (!alive) return;
        const fb = FALLBACK_REACHES.find((x) => x.riverCode === selectedCode) ?? FALLBACK_REACHES[0];
        setReach(fb);
        setApiStatus((prev) => (prev === "live" ? "live" : "fallback"));
      })
      .finally(() => {
        if (alive) setLoadingRiver(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedCode]);

  const subBasins = useMemo(
    () => basins.find((b) => b.ba_name === selectedBasin)?.sub_basins ?? [],
    [basins, selectedBasin]
  );

  // Simulation controls
  const [pressures, setPressures] = useState<RiverPressures>(reach.baseline);
  const [restoration, setRestoration] = useState<RiverRestorationState>(DEFAULT_RIVER_RESTORATION);
  const [activeScenario, setActiveScenario] = useState<string | null>(null);
  const [focus, setFocus] = useState<RiverStressorKey | null>("sewage");

  useEffect(() => {
    setPressures(reach.baseline);
    setActiveScenario(null);
  }, [reach]);

  // Debounced Scenario Raster Grid computation from backend
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      setRasterLoading(true);
      fetch(`/api/rivers/${reach.riverCode}/raster-grid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: rasterMode,
          pressures,
          restoration,
          rows: 84,
          cols: 112,
        }),
      })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((data: RasterGridData) => {
          if (!alive) return;
          setRasterData(data);
        })
        .catch(() => {})
        .finally(() => {
          if (alive) setRasterLoading(false);
        });
    }, 160);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [reach.riverCode, rasterMode, pressures, restoration]);

  const publishToGeoServer = async () => {
    setPublishingRaster(true);
    setStatusNotice(null);
    try {
      const res = await fetch(`/api/rivers/${reach.riverCode}/publish-raster`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: rasterMode,
          pressures,
          restoration,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        throw new Error(err.detail || "GeoServer publish failed");
      }
      const data = await res.json();
      setPublishedGeoLayer(data.layer);
      setStatusNotice(`Published ${data.layer} GeoTIFF to GeoServer.`);
      fetch("/api/geo/layers")
        .then((r) => (r.ok ? r.json() : []))
        .then((layers) => Array.isArray(layers) && setWmsLayers(layers))
        .catch(() => {});
    } catch (err) {
      setStatusNotice(`GeoServer publish error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setPublishingRaster(false);
    }
  };

  // 3-Pane workbench UI state
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [rightTab, setRightTab] = useState<"restoration" | "insight">("restoration");
  const [showProfile, setShowProfile] = useState(true);
  const [showHelp, setShowHelp] = useState(false);
  const [openSections, setOpenSections] = useState({
    river: true,
    scenarios: true,
    sliders: true,
  });

  const sim = useMemo(() => simulateRiver(reach, pressures, restoration), [reach, pressures, restoration]);

  const focusedMeta = RIVER_STRESSORS.find((s) => s.key === focus) ?? null;
  const focusedReducedSim = useMemo(() => {
    if (!focusedMeta) return null;
    const nextVal =
      focusedMeta.key === "monsoonFlow"
        ? pressures.monsoonFlow * 1.5
        : focusedMeta.key === "thermal"
          ? Math.max(20, pressures.thermal - 4)
          : pressures[focusedMeta.key] * 0.5;
    return simulateRiver(reach, { ...pressures, [focusedMeta.key]: nextVal }, restoration);
  }, [focusedMeta, reach, pressures, restoration]);

  const setStressor = (key: RiverStressorKey, value: number) => {
    setPressures((prev) => ({ ...prev, [key]: value }));
    setActiveScenario(null);
  };

  const resetAll = () => {
    setPressures(reach.baseline);
    setRestoration(DEFAULT_RIVER_RESTORATION);
    setActiveScenario(null);
  };

  const toggleSection = (key: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const openRightTab = (tab: "restoration" | "insight") => {
    setRightTab(tab);
    setRightOpen(true);
  };

  const totalStress = Object.values(sim.stressShares).reduce((a, b) => a + b, 0);

  return (
    <div className="scalgo-workbench">
      {/* Top River-Teal Workbench Bar */}
      <header className="scalgo-topbar">
        <div className="scalgo-topbar-left">
          <span className="scalgo-brand-dot" aria-hidden />
          <div className="scalgo-brand-text">
            <span className="scalgo-brand-title">River Lab — Satellite Raster &amp; GeoServer Workbench</span>
            <span className="scalgo-brand-sub">
              {reach.riverName} · Basin: {reach.basinName}
              {reach.subBasin ? ` · ${reach.subBasin}` : ""}
              {loadingRiver ? " · Loading shapefile…" : ""}
            </span>
          </div>
        </div>

        <div className="scalgo-topbar-tools" role="toolbar" aria-label="Simulation tools">
          <button
            type="button"
            className={`scalgo-tool-btn ${rightOpen && rightTab === "restoration" ? "active" : ""}`}
            onClick={() => openRightTab("restoration")}
          >
            <Sprout size={15} />
            <span>Restoration</span>
          </button>
          <button
            type="button"
            className={`scalgo-tool-btn ${rightOpen && rightTab === "insight" ? "active" : ""}`}
            onClick={() => openRightTab("insight")}
          >
            <Info size={15} />
            <span>Impact Info</span>
          </button>
          <button
            type="button"
            className={`scalgo-tool-btn ${showProfile ? "active" : ""}`}
            onClick={() => setShowProfile((p) => !p)}
          >
            <Activity size={15} />
            <span>DO Sag Curve</span>
          </button>
        </div>

        <div className="scalgo-topbar-right">
          <button type="button" className="scalgo-tool-btn" onClick={resetAll}>
            <RotateCcw size={15} />
            <span>Reset</span>
          </button>
          <button
            type="button"
            className={`scalgo-tool-btn ${showHelp ? "active" : ""}`}
            onClick={() => setShowHelp((h) => !h)}
          >
            <HelpCircle size={15} />
            <span>Help</span>
          </button>
        </div>
      </header>

      {showHelp && (
        <div className="scalgo-help-banner">
          <span>
            <b>River Lab Satellite + Raster Workbench:</b> Pick any of India&apos;s 30,546 rivers from <code>River.shp</code>,
            visualize <b>Water Quality</b>, <b>Flood Depth</b>, or <b>Nutrients &amp; Silt Rasters</b> directly over Satellite imagery,
            and toggle <b>GeoServer WMS layers</b> (<code>Boundary</code>, <code>River_india</code>, <code>Villages</code>, <code>UP Cadastrals</code>).
          </span>
          <button type="button" onClick={() => setShowHelp(false)} aria-label="Dismiss help">
            <X size={14} />
          </button>
        </div>
      )}

      {statusNotice && (
        <div className="scalgo-help-banner" style={{ background: "#ecfdf5", color: "#065f46", borderBottomColor: "#a7f3d0" }}>
          <span>{statusNotice}</span>
          <button type="button" onClick={() => setStatusNotice(null)} aria-label="Dismiss notice">
            <X size={14} />
          </button>
        </div>
      )}

      {/* 3-Pane Split Workspace */}
      <div className="scalgo-body">
        {/* LEFT PANEL */}
        <aside className={`scalgo-panel left ${leftOpen ? "open" : "collapsed"}`} aria-label="River Selector and Stressors">
          {leftOpen && (
            <div className="scalgo-panel-inner">
              <div className="scalgo-panel-title-bar">
                River Network &amp; Pressures ({apiStatus === "live" ? "SHP + GeoServer" : "Fallback"})
              </div>

              <div className="scalgo-panel-scroll">
                <div className="scalgo-section">
                  <button
                    type="button"
                    className="scalgo-section-head"
                    onClick={() => toggleSection("river")}
                    aria-expanded={openSections.river}
                  >
                    {openSections.river ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <span>River Selection ({reach.riverName})</span>
                  </button>
                  {openSections.river && (
                    <div className="scalgo-section-body">
                      {featured.length > 0 && (
                        <div className="featured-river-chips">
                          {featured.map((f) => (
                            <button
                              key={f.river_code}
                              type="button"
                              className={`river-pick-chip ${selectedCode === f.river_code ? "active" : ""}`}
                              onClick={() => {
                                setSelectedBasin(f.ba_name);
                                setSelectedSubBasin("");
                                setSelectedCode(f.river_code);
                              }}
                            >
                              {f.name}
                            </button>
                          ))}
                        </div>
                      )}

                      {basins.length > 0 && (
                        <>
                          <label className="scalgo-field">
                            <span>Basin (`ba_name`)</span>
                            <select
                              value={selectedBasin}
                              onChange={(e) => {
                                setSelectedBasin(e.target.value);
                                setSelectedSubBasin("");
                              }}
                            >
                              <option value="">All Basins (30,546 rivers)</option>
                              {basins.map((b) => (
                                <option key={b.ba_name} value={b.ba_name}>
                                  {b.ba_name} ({b.river_count.toLocaleString()})
                                </option>
                              ))}
                            </select>
                          </label>

                          {subBasins.length > 0 && (
                            <label className="scalgo-field">
                              <span>Sub-Basin</span>
                              <select
                                value={selectedSubBasin}
                                onChange={(e) => setSelectedSubBasin(e.target.value)}
                              >
                                <option value="">All sub-basins ({subBasins.length})</option>
                                {subBasins.map((sb) => (
                                  <option key={sb} value={sb}>
                                    {sb}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}

                          <label className="scalgo-field">
                            <span>Search River Name / Code</span>
                            <input
                              type="text"
                              value={searchQuery}
                              placeholder="e.g. Varuna, Ganga, Yamuna…"
                              onChange={(e) => setSearchQuery(e.target.value)}
                            />
                          </label>

                          <label className="scalgo-field">
                            <span>Matched Rivers ({searchList.length})</span>
                            <select
                              value={selectedCode}
                              onChange={(e) => e.target.value && setSelectedCode(Number(e.target.value))}
                            >
                              {!searchList.some((r) => r.river_code === selectedCode) && (
                                <option value={selectedCode}>
                                  {reach.riverName} (#{reach.riverCode})
                                </option>
                              )}
                              {searchList.map((r) => (
                                <option key={r.river_code} value={r.river_code}>
                                  {r.name} — {r.sub_basin || r.ba_name} (#{r.river_code})
                                </option>
                              ))}
                            </select>
                          </label>
                        </>
                      )}

                      <RiverGeoPreview reach={reach} />

                      <div className="river-data-note">{reach.dataNote}</div>
                    </div>
                  )}
                </div>

                {/* Scenarios */}
                <div className="scalgo-section">
                  <button
                    type="button"
                    className="scalgo-section-head"
                    onClick={() => toggleSection("scenarios")}
                    aria-expanded={openSections.scenarios}
                  >
                    {openSections.scenarios ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <span>What-If River Scenarios</span>
                  </button>
                  {openSections.scenarios && (
                    <div className="scalgo-section-body">
                      <div className="lab-scenarios">
                        {RIVER_SCENARIOS.map((sc) => (
                          <button
                            key={sc.id}
                            type="button"
                            className={`lab-chip ${activeScenario === sc.id ? "active" : ""}`}
                            title={sc.hint}
                            onClick={() => {
                              setPressures(sc.apply(reach.baseline));
                              setActiveScenario(sc.id);
                              if (sc.id === "monsoon-flood") setRasterMode("flood");
                              else if (sc.id === "algal-eutrophication") setRasterMode("nutrients");
                              else setRasterMode("wqi");
                            }}
                          >
                            {sc.tone === "good" ? (
                              <Sprout size={12} />
                            ) : sc.tone === "info" ? (
                              <Waves size={12} />
                            ) : (
                              <TrendingUp size={12} />
                            )}{" "}
                            {sc.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* 8 Stressor Sliders */}
                <div className="scalgo-section">
                  <button
                    type="button"
                    className="scalgo-section-head"
                    onClick={() => toggleSection("sliders")}
                    aria-expanded={openSections.sliders}
                  >
                    {openSections.sliders ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <span>Hydrology &amp; Stressors (8)</span>
                  </button>
                  {openSections.sliders && (
                    <div className="scalgo-section-body">
                      {RIVER_STRESSORS.map((s) => {
                        const max = reach.maxBounds[s.key] ?? Math.max(s.defaultMax, reach.baseline[s.key] * 2.2);
                        const val = pressures[s.key];
                        const delta = val - reach.baseline[s.key];
                        const sharePct = totalStress > 0 ? (sim.stressShares[s.key] / totalStress) * 100 : 0;
                        return (
                          <div
                            key={s.key}
                            className={`lab-param ${focus === s.key ? "active" : ""}`}
                            style={{ "--src": s.color } as CSSProperties}
                            onClick={() => setFocus(s.key)}
                          >
                            <div className="lab-param-top">
                              <span className="lab-param-name">
                                <span
                                  style={{
                                    width: 9,
                                    height: 9,
                                    borderRadius: "50%",
                                    background: s.color,
                                    display: "inline-block",
                                    flexShrink: 0,
                                  }}
                                />
                                {s.shortLabel}
                              </span>
                              <span className="lab-param-t">
                                {val >= 100 ? val.toFixed(0) : val.toFixed(1)} {s.unit}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={s.min}
                              max={max}
                              step={s.step}
                              value={val}
                              aria-label={`${s.label} (${s.unit})`}
                              onChange={(ev) => setStressor(s.key, Number(ev.target.value))}
                              onFocus={() => setFocus(s.key)}
                            />
                            <div className="lab-param-foot">
                              <span>{sharePct.toFixed(0)}% stress share</span>
                              {Math.abs(delta) >= 0.2 && (
                                <span className={delta > 0 && s.key !== "monsoonFlow" ? "up" : "down"}>
                                  {delta > 0 ? "+" : ""}
                                  {delta.toFixed(1)} vs base
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="scalgo-panel-foot">
                <span>
                  WQI: <b>{sim.wqi}/100 ({sim.cpcbClass})</b> · DO: <b>{sim.doMgL.toFixed(1)} mg/L</b>
                </span>
              </div>
            </div>
          )}

          <button
            type="button"
            className="scalgo-collapse-btn right"
            onClick={() => setLeftOpen((o) => !o)}
            aria-label={leftOpen ? "Collapse left panel" : "Expand left panel"}
          >
            {leftOpen ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
          </button>
        </aside>

        {/* CENTER SATELLITE MAP + RASTER + PHOTO STAGE */}
        <main className="scalgo-lab-stage">
          <div className="scalgo-lab-canvas-wrap">
            <RiverSatelliteMap
              reach={reach}
              sim={sim}
              rasterMode={rasterMode}
              onRasterModeChange={setRasterMode}
              rasterData={rasterData}
              rasterLoading={rasterLoading}
              wmsLayers={wmsLayers}
              publishedGeoLayer={publishedGeoLayer}
              publishingRaster={publishingRaster}
              loadingRiver={loadingRiver || apiStatus === "connecting"}
              searchingRivers={searchingRivers}
              onPublishToGeoServer={publishToGeoServer}
            />
          </div>

          {showProfile && <RiverProfileStrip reach={reach} sim={sim} />}

          <div className="lab-share" aria-label="Relative river stress by driver">
            {RIVER_STRESSORS.map((s) => (
              <span
                key={s.key}
                style={{ flexGrow: sim.stressShares[s.key], background: STRESSOR_COLORS[s.key] }}
                title={`${s.label}: ${totalStress > 0 ? ((sim.stressShares[s.key] / totalStress) * 100).toFixed(1) : 0}%`}
                onClick={() => {
                  setFocus(s.key);
                  openRightTab("insight");
                }}
              />
            ))}
          </div>

          <div className="lab-metrics">
            <div
              className="metric-card"
              style={{ "--accent": sim.doMgL >= 5.0 ? "#2e7d32" : sim.doMgL >= 3.5 ? "#f57c00" : "#d32f2f" } as CSSProperties}
            >
              <div className="metric-label">Dissolved Oxygen (DO)</div>
              <div className="metric-val">{sim.doMgL.toFixed(2)} mg/L</div>
              <div className="metric-sub">Sat {sim.doSatMgL.toFixed(1)} mg/L · Class B ≥ 5.0</div>
            </div>

            <div
              className="metric-card"
              style={{ "--accent": sim.bodMgL <= 3.0 ? "#2e7d32" : sim.bodMgL <= 6.0 ? "#f57c00" : "#d32f2f" } as CSSProperties}
            >
              <div className="metric-label">BOD₅ &amp; Turbidity</div>
              <div className="metric-val">{sim.bodMgL.toFixed(1)} mg/L</div>
              <div className="metric-sub">COD {sim.codMgL.toFixed(0)} mg/L · {sim.turbidityNtu} NTU</div>
            </div>

            <div
              className="metric-card"
              style={{ "--accent": sim.stageLabel === "Flood Alert" ? "#d32f2f" : "#0284c7" } as CSSProperties}
            >
              <div className="metric-label">River Flow &amp; Stage</div>
              <div className="metric-val">{sim.effectiveFlowM3s} m³/s</div>
              <div className="metric-sub">
                {sim.depthM.toFixed(2)} m depth · {sim.velocityMs.toFixed(2)} m/s ({sim.stageLabel})
              </div>
            </div>

            <div
              className="metric-card"
              style={{ "--accent": sim.wqi >= 70 ? "#1b5e20" : sim.wqi >= 50 ? "#f57c00" : "#d32f2f" } as CSSProperties}
            >
              <div className="metric-label">Water Quality Index</div>
              <div className="metric-val">{sim.wqi} / 100</div>
              <div className="metric-sub">{sim.cpcbClass} · Fish survival {sim.fishSurvivalPct}%</div>
            </div>
          </div>
        </main>

        {/* RIGHT PANEL */}
        <aside className={`scalgo-panel right ${rightOpen ? "open" : "collapsed"}`} aria-label="Restoration and Impact Panel">
          <button
            type="button"
            className="scalgo-collapse-btn left"
            onClick={() => setRightOpen((o) => !o)}
            aria-label={rightOpen ? "Collapse right panel" : "Expand right panel"}
          >
            {rightOpen ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>

          {rightOpen && (
            <div className="scalgo-panel-inner">
              <div className="scalgo-panel-tabs">
                <button
                  type="button"
                  className={`scalgo-tab ${rightTab === "restoration" ? "active" : ""}`}
                  onClick={() => setRightTab("restoration")}
                >
                  Restoration
                </button>
                <button
                  type="button"
                  className={`scalgo-tab ${rightTab === "insight" ? "active" : ""}`}
                  onClick={() => setRightTab("insight")}
                >
                  Impact &amp; Model
                </button>
              </div>

              <div className="scalgo-inspector-scroll">
                {rightTab === "restoration" && (
                  <RiverRestorationPanel
                    reach={reach}
                    restoration={restoration}
                    sim={sim}
                    onChange={setRestoration}
                  />
                )}

                {rightTab === "insight" &&
                  (focusedMeta ? (
                    <div className="lab-effect" style={{ "--src": focusedMeta.color } as CSSProperties}>
                      <div className="lab-effect-head">
                        <h4>
                          <Droplets size={17} color={focusedMeta.color} /> {focusedMeta.label}
                        </h4>
                        <span className="lab-gas">{focusedMeta.pollutants}</span>
                      </div>
                      <p>{focusedMeta.effect}</p>
                      <div className="formula">
                        <div>
                          <b>Current Input:</b> {fmt(pressures[focusedMeta.key], 1)} {focusedMeta.unit}{" "}
                          <span style={{ color: "#64748b", fontSize: 11.5 }}>
                            (base: {fmt(reach.baseline[focusedMeta.key], 1)} {focusedMeta.unit})
                          </span>
                        </div>
                        <div style={{ marginTop: 6, fontSize: 12, color: "#334155" }}>
                          <b>Model Equation:</b> {focusedMeta.formulaDesc}
                        </div>
                      </div>
                      {focusedReducedSim && (
                        <p className="caption">
                          {focusedMeta.key === "monsoonFlow" ? (
                            <>
                              Increasing upstream flow by +50% improves downstream DO to{" "}
                              <b>{focusedReducedSim.doMgL.toFixed(2)} mg/L</b> (WQI{" "}
                              <b>{focusedReducedSim.wqi}</b>, stage <b>{focusedReducedSim.stageLabel}</b>).
                            </>
                          ) : focusedMeta.key === "thermal" ? (
                            <>
                              Cooling river water by 4 °C raises DO saturation to{" "}
                              <b>{focusedReducedSim.doSatMgL.toFixed(2)} mg/L</b> and lifts WQI to{" "}
                              <b>{focusedReducedSim.wqi}</b>.
                            </>
                          ) : (
                            <>
                              Cutting <b>{focusedMeta.shortLabel}</b> by 50% raises downstream DO from{" "}
                              <b>{sim.doMgL.toFixed(2)}</b> to{" "}
                              <b>{focusedReducedSim.doMgL.toFixed(2)} mg/L</b> and improves WQI to{" "}
                              <b>{focusedReducedSim.wqi}/100</b> ({focusedReducedSim.cpcbClass}).
                            </>
                          )}
                        </p>
                      )}
                      <div style={{ marginTop: 6, paddingTop: 8, borderTop: "1px solid #e2e8f0", fontSize: 11.5, color: "#475569" }}>
                        <b>River Metadata:</b> {reach.riverName} (#{reach.riverCode}) · Study corridor{" "}
                        {reach.lengthKm} km of {reach.totalRiverKm} km · Nitrate {sim.nitrateMgL} mg/L ·
                        Coliform 10^{sim.fecalColiformLog10} MPN/100mL
                      </div>
                    </div>
                  ) : (
                    <div className="caption">
                      Click any stressor slider on the left to inspect its equation and impact.
                    </div>
                  ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
