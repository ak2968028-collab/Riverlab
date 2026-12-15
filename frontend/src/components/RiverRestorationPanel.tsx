"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Factory,
  Leaf,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  TreePine,
  Waves,
} from "lucide-react";
import {
  DEFAULT_RIVER_RESTORATION,
  type RiverReach,
  type RiverRestorationState,
  type RiverSimulationResult,
} from "@/lib/riverModel";

interface Props {
  reach: RiverReach;
  restoration: RiverRestorationState;
  sim: RiverSimulationResult;
  onChange: (fn: (prev: RiverRestorationState) => RiverRestorationState) => void;
}

const fmt = (v: number, d = 0) => v.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d });

export default function RiverRestorationPanel({ reach, restoration, sim, onChange }: Props) {
  const update = <K extends keyof RiverRestorationState>(key: K, val: RiverRestorationState[K]) => {
    onChange((prev) => ({ ...prev, [key]: val }));
  };

  const isUnmitigated =
    restoration.stpPct === 0 &&
    restoration.wetlandsHa === 0 &&
    restoration.riparianTrees === 0 &&
    restoration.cetpPct === 0;

  const isClassBSafe = sim.cpcbClass === "Class A" || sim.cpcbClass === "Class B";
  const isCritical = sim.doMgL < 3.5 || sim.stageLabel === "Flood Alert";

  return (
    <div className="mitigation-panel">
      <div className="lab-panel-head">
        <div>
          <h4>River Restoration &amp; NBS</h4>
          <p className="caption" style={{ margin: 0 }}>
            Engineering + Nature-Based Solutions
          </p>
        </div>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => onChange(() => DEFAULT_RIVER_RESTORATION)}
          title="Reset restoration interventions"
        >
          <RotateCcw size={13} /> Reset
        </button>
      </div>

      <div className="mitigation-presets">
        <button
          type="button"
          className={`mit-chip ${isUnmitigated ? "warn-active" : ""}`}
          onClick={() =>
            onChange(() => ({
              stpPct: 0,
              wetlandsHa: 0,
              riparianTrees: 0,
              cetpPct: 0,
              eFlowPct: 0,
              trashBoomPct: 0,
            }))
          }
        >
          ⚠️ Unmitigated
        </button>
        <button
          type="button"
          className={`mit-chip ${restoration.riparianTrees >= 2500 && restoration.wetlandsHa >= 14 && restoration.stpPct < 60 ? "active" : ""}`}
          onClick={() =>
            onChange((prev) => ({
              ...prev,
              wetlandsHa: 16,
              riparianTrees: 3000,
              trashBoomPct: 75,
            }))
          }
        >
          🌿 Bio-Buffer
        </button>
        <button
          type="button"
          className={`mit-chip ${restoration.stpPct >= 80 && restoration.cetpPct >= 80 && !isClassBSafe ? "active" : ""}`}
          onClick={() =>
            onChange((prev) => ({
              ...prev,
              stpPct: 85,
              cetpPct: 85,
              wetlandsHa: 12,
              trashBoomPct: 80,
            }))
          }
        >
          🏭 STP + CETP
        </button>
        <button
          type="button"
          className={`mit-chip ${isClassBSafe ? "active-gold" : ""}`}
          onClick={() =>
            onChange(() => ({
              stpPct: 95,
              wetlandsHa: 24,
              riparianTrees: 3800,
              cetpPct: 95,
              eFlowPct: 35,
              trashBoomPct: 95,
            }))
          }
        >
          🎯 Class-B Safe
        </button>
      </div>

      <div className="net-zero-card">
        <div className="net-zero-top">
          <span className="net-zero-label">
            <Sparkles size={15} color={isClassBSafe ? "#2e7d32" : sim.wqi >= 55 ? "#f57c00" : "#c62828"} />
            <b>Water Quality Index: {sim.wqi}/100</b>
          </span>
          <span className="net-zero-val">
            <b>{sim.cpcbClass}</b> · DO {sim.doMgL.toFixed(1)} mg/L
          </span>
        </div>
        <div className="progress-bar-track">
          <div
            className={`progress-bar-fill ${isClassBSafe ? "complete" : ""}`}
            style={{ width: `${Math.min(100, Math.max(0, sim.wqi))}%` }}
          />
        </div>
        <div className="net-zero-summary">
          <span>BOD₅: <b>{sim.bodMgL.toFixed(1)} mg/L</b></span>
          <span>Fish Health: <b>{sim.fishSurvivalPct}%</b></span>
        </div>
      </div>

      {isCritical ? (
        <div className="mitigation-impact-alert warn">
          <div className="alert-head">
            <AlertTriangle size={18} className="icon-warn" />
            <strong>
              {sim.stageLabel === "Flood Alert"
                ? "🌊 FLOOD STAGE ALERT: Overbank Risk"
                : "🚨 HYPOXIA ALERT: Severe Oxygen Sag"}
            </strong>
          </div>
          <p>
            {sim.stageLabel === "Flood Alert" ? (
              <>
                Water depth (<b>{sim.depthM.toFixed(2)} m</b>) exceeded the{" "}
                <b>{reach.dangerStageM.toFixed(1)} m</b> danger mark on {reach.riverName}, spilling onto lower
                floodplain terraces.
              </>
            ) : (
              <>
                Downstream DO drops to <b>{sim.doMgL.toFixed(2)} mg/L</b> with BOD₅ at{" "}
                <b>{sim.bodMgL.toFixed(1)} mg/L</b>. Fish survival falls to <b>{sim.fishSurvivalPct}%</b>.
              </>
            )}
          </p>
          <div className="alert-hint">
            👉 Increase <b>STP Interception</b>, <b>Wetlands</b>, or <b>E-Flow</b> below to recover DO.
          </div>
        </div>
      ) : isClassBSafe ? (
        <div className="mitigation-impact-alert success">
          <div className="alert-head">
            <CheckCircle2 size={18} className="icon-success" />
            <strong>🎉 {sim.cpcbClass} Achieved: {sim.cpcbLabel}</strong>
          </div>
          <p>
            DO holds at <b>{sim.doMgL.toFixed(2)} mg/L</b> with low BOD₅ (<b>{sim.bodMgL.toFixed(1)} mg/L</b>).
            Riparian trees also sequester <b>{fmt(sim.treesSequesteredTonYr, 1)} t CO₂/yr</b>.
          </p>
        </div>
      ) : (
        <div className="mitigation-impact-alert info">
          <div className="alert-head">
            <ShieldCheck size={18} className="icon-leaf" />
            <strong>{sim.cpcbClass} — {sim.cpcbLabel}</strong>
          </div>
          <p>
            CPCB Class B bathing requires DO ≥ 5.0 mg/L and BOD₅ ≤ 3.0 mg/L. Currently{" "}
            <b>DO = {sim.doMgL.toFixed(1)} mg/L</b> and <b>BOD₅ = {sim.bodMgL.toFixed(1)} mg/L</b>.
          </p>
        </div>
      )}

      <div className={`mit-slider-group primary-sink ${restoration.riparianTrees === 0 ? "zero-trees" : ""}`}>
        <div className="mit-slider-header">
          <span className="mit-title">
            <TreePine size={18} color={restoration.riparianTrees === 0 ? "#c62828" : "#2e7d32"} />
            <b>Riparian Tree &amp; Vetiver Buffer</b>
          </span>
          <span className={`mit-badge ${restoration.riparianTrees === 0 ? "badge-zero" : "badge-green"}`}>
            {restoration.riparianTrees === 0 ? "Bare Eroded Banks" : `${fmt(restoration.riparianTrees)} trees`}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={5000}
          step={100}
          value={restoration.riparianTrees}
          aria-label="Riparian Tree Buffer"
          onChange={(e) => update("riparianTrees", Number(e.target.value))}
        />
        <div className="mit-slider-foot">
          <span>Filters agro runoff &amp; silt</span>
          <span className="rate-text">-{fmt(sim.treesSequesteredTonYr, 1)} t CO₂/yr</span>
        </div>
      </div>

      <div className="mitigation-divider">
        <span>💧 TREATMENT &amp; E-FLOW CONTROLS</span>
      </div>

      <div className="mit-slider-group">
        <div className="mit-slider-header">
          <span className="mit-title">
            <Droplets size={17} color="#00897b" />
            <span>STP Sewage Interception</span>
          </span>
          <span className="mit-savings">{restoration.stpPct}% treated</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={restoration.stpPct}
          aria-label="STP Sewage Interception"
          onChange={(e) => update("stpPct", Number(e.target.value))}
        />
        <div className="mit-slider-foot">
          <span>Diverts raw sewage to STP</span>
          <span>Cuts BOD &amp; Fecal Coliform</span>
        </div>
      </div>

      <div className="mit-slider-group">
        <div className="mit-slider-header">
          <span className="mit-title">
            <Leaf size={17} color="#2e7d32" />
            <span>Constructed Wetlands</span>
          </span>
          <span className="mit-savings">{restoration.wetlandsHa} ha</span>
        </div>
        <input
          type="range"
          min={0}
          max={40}
          step={1}
          value={restoration.wetlandsHa}
          aria-label="Constructed Wetlands"
          onChange={(e) => update("wetlandsHa", Number(e.target.value))}
        />
        <div className="mit-slider-foot">
          <span>Reed-bed bio-polishing</span>
          <span>Absorbs N, P &amp; residual BOD</span>
        </div>
      </div>

      <div className="mit-slider-group">
        <div className="mit-slider-header">
          <span className="mit-title">
            <Factory size={17} color="#5e35b1" />
            <span>Industrial CETP / ZLD</span>
          </span>
          <span className="mit-savings">{restoration.cetpPct}% treated</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={restoration.cetpPct}
          aria-label="Industrial CETP Treatment"
          onChange={(e) => update("cetpPct", Number(e.target.value))}
        />
        <div className="mit-slider-foot">
          <span>Common effluent treatment</span>
          <span>Removes dyes, TDS &amp; COD</span>
        </div>
      </div>

      <div className="mit-slider-group">
        <div className="mit-slider-header">
          <span className="mit-title">
            <Waves size={17} color="#0288d1" />
            <span>E-Flow &amp; Aquifer Recharge</span>
          </span>
          <span className="mit-savings">+{restoration.eFlowPct}% flow</span>
        </div>
        <input
          type="range"
          min={0}
          max={60}
          step={5}
          value={restoration.eFlowPct}
          aria-label="Environmental Flow Release"
          onChange={(e) => update("eFlowPct", Number(e.target.value))}
        />
        <div className="mit-slider-foot">
          <span>Maintains lean-season dilution</span>
          <span>Boosts depth &amp; reaeration</span>
        </div>
      </div>

      <div className="mit-slider-group">
        <div className="mit-slider-header">
          <span className="mit-title">
            <Trash2 size={17} color="#6d4c41" />
            <span>Trash Booms &amp; Ghat Cleanup</span>
          </span>
          <span className="mit-savings">{restoration.trashBoomPct}% captured</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={restoration.trashBoomPct}
          aria-label="Trash Booms"
          onChange={(e) => update("trashBoomPct", Number(e.target.value))}
        />
        <div className="mit-slider-foot">
          <span>Intercepts drain plastics</span>
          <span>{sim.plasticLoadKgDay} kg/d uncollected</span>
        </div>
      </div>
    </div>
  );
}
