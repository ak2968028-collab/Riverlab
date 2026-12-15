"use client";

import type { RiverReach, RiverSimulationResult } from "@/lib/riverModel";

interface Props {
  reach: RiverReach;
  sim: RiverSimulationResult;
}

export default function RiverProfileStrip({ reach, sim }: Props) {
  const pts = sim.profile;
  if (!pts.length) return null;

  const w = 680;
  const h = 132;
  const padL = 38;
  const padR = 42;
  const padT = 16;
  const padB = 24;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxKm = Math.max(reach.lengthKm, 1);
  const maxDo = Math.max(10, sim.doSatMgL + 0.5);
  const maxBod = Math.max(12, ...pts.map((p) => p.bodMgL * 1.1));

  const xOf = (km: number) => padL + (km / maxKm) * plotW;
  const yDo = (v: number) => padT + plotH - (Math.min(v, maxDo) / maxDo) * plotH;
  const yBod = (v: number) => padT + plotH - (Math.min(v, maxBod) / maxBod) * plotH;

  const doPath = pts.map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.km).toFixed(1)},${yDo(p.doMgL).toFixed(1)}`).join(" ");
  const bodPath = pts.map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.km).toFixed(1)},${yBod(p.bodMgL).toFixed(1)}`).join(" ");

  const y5 = yDo(5.0);
  const y3 = yDo(3.0);

  return (
    <div className="river-profile-card" aria-label="Downstream Dissolved Oxygen Sag and BOD Decay Profile">
      <div className="river-profile-head">
        <span>
          <b>Longitudinal Reach Profile (0 → {reach.lengthKm} km)</b> · Streeter–Phelps Oxygen Sag
        </span>
        <span className="river-profile-legend">
          <i style={{ background: "#0284c7" }} /> DO (mg/L)
          <i style={{ background: "#7e57c2", marginLeft: 8 }} /> BOD₅ (mg/L)
          <i style={{ background: "#16a34a", marginLeft: 8 }} /> CPCB Class B (5.0 mg/L)
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="river-profile-svg" role="img" aria-label="Longitudinal DO and BOD curve">
        <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#cbd5e1" strokeWidth="1" />
        <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#cbd5e1" strokeWidth="1" />

        <line x1={padL} y1={y5} x2={padL + plotW} y2={y5} stroke="#16a34a" strokeDasharray="4 3" strokeWidth="1.2" />
        <text x={padL + 4} y={y5 - 3} fontSize="9" fill="#15803d" fontWeight="700">
          5.0 mg/L (Class B)
        </text>

        <line x1={padL} y1={y3} x2={padL + plotW} y2={y3} stroke="#dc2626" strokeDasharray="3 3" strokeWidth="1" opacity="0.7" />

        <path d={bodPath} fill="none" stroke="#7e57c2" strokeWidth="2" opacity="0.85" />
        <path d={doPath} fill="none" stroke="#0284c7" strokeWidth="2.6" />
        {pts.map((p) => (
          <circle
            key={p.km}
            cx={xOf(p.km)}
            cy={yDo(p.doMgL)}
            r="2.8"
            fill={p.doMgL >= 5 ? "#0284c7" : p.doMgL >= 3.5 ? "#f59e0b" : "#dc2626"}
          />
        ))}

        <text x={padL - 4} y={padT + 8} fontSize="9" fill="#475569" textAnchor="end">
          {maxDo.toFixed(0)}
        </text>
        <text x={padL - 4} y={padT + plotH} fontSize="9" fill="#475569" textAnchor="end">
          0
        </text>
        <text x={padL + plotW + 4} y={padT + 8} fontSize="9" fill="#7e57c2" textAnchor="start">
          {maxBod.toFixed(0)}
        </text>
        {pts
          .filter((_, idx) => idx % 3 === 0 || idx === pts.length - 1)
          .map((p) => (
            <text key={`x-${p.km}`} x={xOf(p.km)} y={h - 6} fontSize="9" fill="#475569" textAnchor="middle">
              {p.km} km
            </text>
          ))}
      </svg>
    </div>
  );
}
