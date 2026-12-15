export type RiverStressorKey =
  | "sewage"
  | "industrial"
  | "agriRunoff"
  | "solidWaste"
  | "extraction"
  | "sandMining"
  | "monsoonFlow"
  | "thermal";

export type RiverPressures = Record<RiverStressorKey, number>;

export interface RiverRestorationState {
  stpPct: number;
  wetlandsHa: number;
  riparianTrees: number;
  cetpPct: number;
  eFlowPct: number;
  trashBoomPct: number;
}

export const DEFAULT_RIVER_RESTORATION: RiverRestorationState = {
  stpPct: 15,
  wetlandsHa: 2,
  riparianTrees: 450,
  cetpPct: 20,
  eFlowPct: 5,
  trashBoomPct: 15,
};

export interface RiverSummaryItem {
  river_code: number;
  name: string;
  ba_name: string;
  sub_basin: string;
}

export interface RiverBasinItem {
  ba_name: string;
  river_count: number;
  sub_basins: string[];
}

export interface RiverReach {
  id: string;
  riverCode: number;
  riverName: string;
  basinName: string;
  subBasin: string;
  reachType: "Mainstem River" | "Tributary" | "Urban Stream" | "Floodplain";
  lengthKm: number;
  totalRiverKm: number;
  baseWidthM: number;
  bankHeightM: number;
  slopeMPerKm: number;
  baseElevationM: number;
  dangerStageM: number;
  meanderAmp: number;
  meanderFreq: number;
  settlementDensity: number;
  hasGhats: boolean;
  dataNote: string;
  centerline3d?: [number, number][];
  bbox?: [number, number, number, number];
  center?: [number, number];
  geojson?: {
    type: "Feature";
    geometry: {
      type: string;
      coordinates: unknown;
    };
  };
  baseline: RiverPressures;
  maxBounds: Partial<Record<RiverStressorKey, number>>;
}

export interface RiverStressorMeta {
  key: RiverStressorKey;
  label: string;
  shortLabel: string;
  unit: string;
  color: string;
  min: number;
  defaultMax: number;
  step: number;
  pollutants: string;
  effect: string;
  formulaDesc: string;
}

export const STRESSOR_COLORS: Record<RiverStressorKey, string> = {
  sewage: "#7e57c2",
  industrial: "#e53935",
  agriRunoff: "#7cb342",
  solidWaste: "#8d6e63",
  extraction: "#fb8c00",
  sandMining: "#bcaaa4",
  monsoonFlow: "#0288d1",
  thermal: "#ff7043",
};

export const RIVER_STRESSORS: RiverStressorMeta[] = [
  {
    key: "sewage",
    label: "Untreated Domestic Sewage",
    shortLabel: "Sewage Outfall",
    unit: "MLD",
    color: STRESSOR_COLORS.sewage,
    min: 0,
    defaultMax: 140,
    step: 1,
    pollutants: "BOD₅ · COD · Fecal Coliform · NH₃-N",
    effect:
      "Raw municipal and settlement drains pour high organic carbon and pathogens into the channel. Microbes consume dissolved oxygen rapidly downstream (oxygen sag), turning the water dark and septic.",
    formulaDesc: "Net BOD load = MLD × 220 mg/L × (1 − STP%) × Wetland_Polish",
  },
  {
    key: "industrial",
    label: "Industrial & Dyeing Effluent",
    shortLabel: "Industrial Drain",
    unit: "MLD",
    color: STRESSOR_COLORS.industrial,
    min: 0,
    defaultMax: 50,
    step: 0.5,
    pollutants: "COD · TDS · Heavy Metals · Dyes",
    effect:
      "Textile, dyeing, and workshop discharges add persistent chemical oxygen demand, dissolved salts, foam, and heavy colour tint that resist natural self-purification.",
    formulaDesc: "COD spike = Industrial_MLD × 620 mg/L × (1 − CETP%)",
  },
  {
    key: "agriRunoff",
    label: "Agricultural N/P Runoff",
    shortLabel: "Agro Runoff",
    unit: "kg/day",
    color: STRESSOR_COLORS.agriRunoff,
    min: 0,
    defaultMax: 950,
    step: 10,
    pollutants: "Nitrates (NO₃⁻) · Phosphates · Pesticides",
    effect:
      "Excess urea, DAP, and irrigation return-flow wash nutrients off riverine croplands, triggering green algal blooms and nocturnal oxygen depletion in slow-moving pools.",
    formulaDesc: "Eutrophication index ∝ Runoff × (1 − Riparian_Filter) ÷ Velocity",
  },
  {
    key: "solidWaste",
    label: "Bankside Solid Waste & Plastics",
    shortLabel: "Bank Waste",
    unit: "t/month",
    color: STRESSOR_COLORS.solidWaste,
    min: 0,
    defaultMax: 180,
    step: 2,
    pollutants: "Macro-plastics · Leachate · Floating Debris",
    effect:
      "Dumping along riverbanks and nalas washes floating plastics into eddies and ghats, clogging instream habitats and releasing organic leachate.",
    formulaDesc: "Floating debris = Waste × (1 − TrashBoom%) × Bank_Washoff",
  },
  {
    key: "extraction",
    label: "Irrigation & Pumping Extraction",
    shortLabel: "Water Extraction",
    unit: "% flow",
    color: STRESSOR_COLORS.extraction,
    min: 0,
    defaultMax: 85,
    step: 1,
    pollutants: "Depleted Dilution · Exposed Sandbars",
    effect:
      "Heavy pumping and upstream canal diversion shrink water depth and velocity, concentrating every downstream pollutant and warming shallower pools.",
    formulaDesc: "Effective Q = (Upstream_Q + E_Flow) × (1 − Extraction% / 100)",
  },
  {
    key: "sandMining",
    label: "Sand Mining & Bank Erosion",
    shortLabel: "Bed Erosion",
    unit: "% intensity",
    color: STRESSOR_COLORS.sandMining,
    min: 0,
    defaultMax: 100,
    step: 2,
    pollutants: "Suspended Solids (TSS) · Turbidity (NTU)",
    effect:
      "Unregulated riverbed excavation and bare banks suspend fine silt and clay, raising turbidity, smothering benthic organisms, and destabilizing riparian terraces.",
    formulaDesc: "Turbidity (NTU) = Base_Silt + Erosion_TSS × (1 − Riparian_Stabilization)",
  },
  {
    key: "monsoonFlow",
    label: "Upstream Discharge / Monsoon",
    shortLabel: "Upstream Flow",
    unit: "m³/s",
    color: STRESSOR_COLORS.monsoonFlow,
    min: 2,
    defaultMax: 750,
    step: 2,
    pollutants: "Dilution Capacity · Flood Stage & Velocity",
    effect:
      "Higher upstream inflow boosts reaeration and dilutes sewage/industrial loads, improving DO—unless extreme monsoon surges push water above the danger mark onto floodplains.",
    formulaDesc: "Manning stage h ∝ (Q_eff / (W × √S))^(3/5); Reaeration k₂ ∝ v^0.5 / h^1.35",
  },
  {
    key: "thermal",
    label: "Water Temperature / Heat Stress",
    shortLabel: "Water Temp",
    unit: "°C",
    color: STRESSOR_COLORS.thermal,
    min: 16,
    defaultMax: 38,
    step: 0.5,
    pollutants: "Lower DO Saturation · Faster Decay",
    effect:
      "Warmer summer water holds significantly less dissolved oxygen at saturation (DO_sat drops from ~9.1 mg/L at 20 °C to ~6.8 mg/L at 36 °C) while speeding microbial oxygen consumption.",
    formulaDesc: "DO_sat(T) ≈ 14.652 − 0.41022·T + 0.007991·T² − 0.00007777·T³",
  },
];

/** Fallback reaches if backend API is starting up or unreachable. */
export const FALLBACK_REACHES: RiverReach[] = [
  {
    id: "river-26130",
    riverCode: 26130,
    riverName: "Varuna",
    basinName: "Ganga",
    subBasin: "Upstream of Gomti confluece to Muzaffarnagar",
    reachType: "Tributary",
    lengthKm: 6.4,
    totalRiverKm: 182.9,
    baseWidthM: 44,
    bankHeightM: 4.6,
    slopeMPerKm: 0.21,
    baseElevationM: 76.0,
    dangerStageM: 4.1,
    meanderAmp: 2.3,
    meanderFreq: 1.35,
    settlementDensity: 0.65,
    hasGhats: true,
    dataNote: "Fallback Varuna reach baseline (connects automatically to River_india/River.shp via API).",
    baseline: {
      sewage: 36,
      industrial: 10.5,
      agriRunoff: 310,
      solidWaste: 56,
      extraction: 26,
      sandMining: 32,
      monsoonFlow: 28,
      thermal: 27,
    },
    maxBounds: {},
  },
  {
    id: "river-7656",
    riverCode: 7656,
    riverName: "Ganga",
    basinName: "Ganga",
    subBasin: "Mainstem",
    reachType: "Mainstem River",
    lengthKm: 8.0,
    totalRiverKm: 2525,
    baseWidthM: 310,
    bankHeightM: 6.8,
    slopeMPerKm: 0.11,
    baseElevationM: 74.0,
    dangerStageM: 6.1,
    meanderAmp: 1.3,
    meanderFreq: 0.9,
    settlementDensity: 0.85,
    hasGhats: true,
    dataNote: "Fallback Ganga mainstem baseline.",
    baseline: {
      sewage: 68,
      industrial: 14,
      agriRunoff: 240,
      solidWaste: 82,
      extraction: 18,
      sandMining: 22,
      monsoonFlow: 260,
      thermal: 26.5,
    },
    maxBounds: { monsoonFlow: 950, sewage: 180 },
  },
  {
    id: "river-1",
    riverCode: 1,
    riverName: "Aasi",
    basinName: "Ganga",
    subBasin: "Varanasi Urban Stream",
    reachType: "Urban Stream",
    lengthKm: 3.5,
    totalRiverKm: 14.0,
    baseWidthM: 18,
    bankHeightM: 3.5,
    slopeMPerKm: 0.28,
    baseElevationM: 77.2,
    dangerStageM: 3.15,
    meanderAmp: 1.1,
    meanderFreq: 1.6,
    settlementDensity: 0.9,
    hasGhats: false,
    dataNote: "Fallback Aasi urban stream baseline.",
    baseline: {
      sewage: 42,
      industrial: 8,
      agriRunoff: 110,
      solidWaste: 64,
      extraction: 22,
      sandMining: 15,
      monsoonFlow: 9,
      thermal: 29,
    },
    maxBounds: { monsoonFlow: 150 },
  },
];

export interface RiverScenarioPreset {
  id: string;
  name: string;
  badge: string;
  hint: string;
  tone: "warn" | "danger" | "good" | "info";
  apply: (base: RiverPressures) => RiverPressures;
}

export const RIVER_SCENARIOS: RiverScenarioPreset[] = [
  {
    id: "monsoon-flood",
    name: "Monsoon Flood",
    badge: "Hydrology",
    hint: "High upstream surge, heavy agri washout & elevated sediment",
    tone: "info",
    apply: (b) => ({
      ...b,
      monsoonFlow: Math.min(850, Math.max(b.monsoonFlow * 3.4, 240)),
      agriRunoff: Math.min(1100, b.agriRunoff * 1.75),
      sandMining: Math.min(100, b.sandMining * 1.25),
      extraction: Math.max(0, b.extraction * 0.25),
      thermal: Math.max(21, b.thermal - 3),
    }),
  },
  {
    id: "summer-drought",
    name: "Summer Lean Flow",
    badge: "Drought",
    hint: "Low discharge, heavy irrigation pumping & hot water crash DO",
    tone: "danger",
    apply: (b) => ({
      ...b,
      monsoonFlow: Math.max(3, b.monsoonFlow * 0.28),
      extraction: Math.min(82, Math.max(b.extraction * 1.8, 58)),
      thermal: Math.min(37, Math.max(b.thermal + 6.5, 33.5)),
      agriRunoff: b.agriRunoff * 0.7,
    }),
  },
  {
    id: "drain-surge",
    name: "Untreated Drain Surge",
    badge: "Sewage",
    hint: "Festival/urban sewage spike + bankside solid waste dumping",
    tone: "danger",
    apply: (b) => ({
      ...b,
      sewage: Math.min(160, Math.max(b.sewage * 2.1, 45)),
      solidWaste: Math.min(170, Math.max(b.solidWaste * 1.9, 65)),
    }),
  },
  {
    id: "industrial-shock",
    name: "Industrial Shock",
    badge: "Toxicity",
    hint: "Unchecked dyeing/effluent slug load spiking COD & TDS",
    tone: "warn",
    apply: (b) => ({
      ...b,
      industrial: Math.min(48, Math.max(b.industrial * 3.0, 22)),
      thermal: Math.min(36, b.thermal + 2.5),
    }),
  },
  {
    id: "algal-eutrophication",
    name: "Algal Bloom",
    badge: "Nutrients",
    hint: "Heavy N/P runoff in warm slow-moving water causes eutrophication",
    tone: "warn",
    apply: (b) => ({
      ...b,
      agriRunoff: Math.min(1100, Math.max(b.agriRunoff * 2.4, 620)),
      monsoonFlow: Math.max(5, b.monsoonFlow * 0.55),
      thermal: Math.min(36, Math.max(b.thermal + 3.5, 31)),
    }),
  },
  {
    id: "namami-gange",
    name: "Clean River Target",
    badge: "Restored",
    hint: "Low unintercepted drains, controlled extraction & healthy e-flow",
    tone: "good",
    apply: (b) => ({
      ...b,
      sewage: b.sewage * 0.2,
      industrial: b.industrial * 0.12,
      agriRunoff: b.agriRunoff * 0.45,
      solidWaste: b.solidWaste * 0.15,
      extraction: Math.min(15, b.extraction * 0.4),
      sandMining: Math.min(12, b.sandMining * 0.25),
      monsoonFlow: Math.max(b.monsoonFlow * 1.2, 35),
      thermal: Math.min(27, b.thermal),
    }),
  },
];

export type CpcbClass = "Class A" | "Class B" | "Class C" | "Class D" | "Class E";

export interface ProfilePoint {
  km: number;
  doMgL: number;
  bodMgL: number;
  turbidityNtu: number;
}

export interface RiverSimulationResult {
  effectiveFlowM3s: number;
  depthM: number;
  velocityMs: number;
  widthRatio: number;
  floodRatio: number;
  stageLabel: "Lean Flow" | "Normal" | "High Flow" | "Flood Alert";

  doSatMgL: number;
  doMgL: number;
  bodMgL: number;
  codMgL: number;
  turbidityNtu: number;
  nitrateMgL: number;
  fecalColiformLog10: number;
  plasticLoadKgDay: number;
  eutrophicationIndex: number;

  wqi: number;
  cpcbClass: CpcbClass;
  cpcbLabel: string;
  fishSurvivalPct: number;
  treesSequesteredTonYr: number;

  stressShares: Record<RiverStressorKey, number>;
  profile: ProfilePoint[];
}

export interface ApiRiverScene {
  river_code: number;
  name: string;
  ba_name: string;
  sub_basin: string;
  total_length_km: number;
  bbox: [number, number, number, number];
  center: [number, number];
  centerline_3d: [number, number][];
  geojson: {
    type: "Feature";
    geometry: { type: string; coordinates: unknown };
  };
  reach_type: "Mainstem River" | "Tributary" | "Urban Stream" | "Floodplain";
  study_km: number;
  base_width_m: number;
  bank_height_m: number;
  slope_m_per_km: number;
  danger_stage_m: number;
  base_elevation_m: number;
  has_ghats: boolean;
  settlement_density: number;
  data_note: string;
  baseline: RiverPressures;
}

export function apiSceneToReach(s: ApiRiverScene): RiverReach {
  return {
    id: `river-${s.river_code}`,
    riverCode: s.river_code,
    riverName: s.name,
    basinName: s.ba_name,
    subBasin: s.sub_basin || "Mainstem",
    reachType: s.reach_type,
    lengthKm: s.study_km,
    totalRiverKm: s.total_length_km,
    baseWidthM: s.base_width_m,
    bankHeightM: s.bank_height_m,
    slopeMPerKm: s.slope_m_per_km,
    baseElevationM: s.base_elevation_m,
    dangerStageM: s.danger_stage_m,
    meanderAmp: 1.8,
    meanderFreq: 1.2,
    settlementDensity: s.settlement_density,
    hasGhats: s.has_ghats,
    dataNote: s.data_note,
    centerline3d: s.centerline_3d,
    bbox: s.bbox,
    center: s.center,
    geojson: s.geojson,
    baseline: s.baseline,
    maxBounds: {
      monsoonFlow: Math.max(450, Math.round(s.baseline.monsoonFlow * 3.5)),
      sewage: Math.max(120, Math.round(s.baseline.sewage * 2.5)),
    },
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function simulateRiver(
  reach: RiverReach,
  p: RiverPressures,
  r: RiverRestorationState
): RiverSimulationResult {
  const eFlowBonus = reach.baseline.monsoonFlow * (r.eFlowPct / 100) * 0.85;
  const rawInflow = Math.max(1.5, p.monsoonFlow + eFlowBonus);
  const effectiveFlowM3s = Math.max(0.8, rawInflow * (1 - clamp(p.extraction, 0, 92) / 100));

  const qRef = Math.max(reach.baseline.monsoonFlow, 12);
  const qRatio = effectiveFlowM3s / qRef;
  const depthM = clamp(reach.bankHeightM * 0.46 * Math.pow(qRatio, 0.42), 0.35, reach.bankHeightM * 1.38);
  const velocityMs = clamp(0.48 * Math.pow(qRatio, 0.32) * Math.sqrt(reach.slopeMPerKm / 0.18), 0.12, 2.65);
  const widthRatio = clamp(0.45 + 0.55 * Math.pow(qRatio, 0.28), 0.36, 1.42);
  const floodRatio = depthM / reach.dangerStageM;

  const stageLabel: RiverSimulationResult["stageLabel"] =
    floodRatio >= 1.0 ? "Flood Alert" : floodRatio >= 0.78 ? "High Flow" : qRatio < 0.45 ? "Lean Flow" : "Normal";

  const riparianFilter = Math.min(0.68, (r.riparianTrees / 5000) * 0.45 + (r.wetlandsHa / 40) * 0.35);
  const wetlandPolish = Math.max(0.42, 1 - (r.wetlandsHa / 40) * 0.55);

  const sewageEffectiveMld = p.sewage * (1 - r.stpPct / 100) * wetlandPolish;
  const indEffectiveMld = p.industrial * (1 - r.cetpPct / 100);
  const agriEffectiveKgDay = p.agriRunoff * (1 - riparianFilter * 0.82);
  const wasteEffectiveTonMo = p.solidWaste * (1 - r.trashBoomPct / 100);
  const erosionEffective = p.sandMining * Math.max(0.25, 1 - (r.riparianTrees / 5000) * 0.65);

  const qSewage = sewageEffectiveMld * 0.011574;
  const qInd = indEffectiveMld * 0.011574;
  const totalQ = effectiveFlowM3s + qSewage + qInd;

  const bgBod = 1.4;
  const bodMgL = clamp(
    (effectiveFlowM3s * bgBod + qSewage * 220 + qInd * 160 + (agriEffectiveKgDay * 0.25) / 86.4) / totalQ,
    0.8,
    85
  );
  const codMgL = clamp((effectiveFlowM3s * 6 + qSewage * 380 + qInd * 620) / totalQ, 4, 240);
  const nitrateMgL = clamp(0.4 + (agriEffectiveKgDay * 0.45 + qSewage * 28 * 86.4) / (totalQ * 86.4), 0.3, 38);
  const turbidityNtu = clamp(
    6 + erosionEffective * 0.95 + Math.pow(qRatio, 1.1) * 14 + qSewage * 3.5 + indEffectiveMld * 0.6,
    4,
    260
  );
  const plasticLoadKgDay = Math.round(wasteEffectiveTonMo * 33.3 * 0.32);

  const T = clamp(p.thermal, 15, 40);
  const doSatMgL = clamp(14.652 - 0.41022 * T + 0.007991 * T * T - 0.000077774 * T * T * T, 6.4, 9.8);

  const k1 = 0.28 * Math.pow(1.047, T - 20);
  const k2 = clamp((3.2 * Math.pow(velocityMs, 0.5)) / Math.pow(Math.max(depthM, 0.4), 1.35), 0.22, 5.8);
  const loadRatio = (qSewage + qInd) / totalQ;
  const upstreamLagDays = clamp(0.45 + (1 - Math.min(1, velocityMs)) * 0.85, 0.35, 1.45);
  const initialDeficit = clamp(Math.max(0.35, doSatMgL - 7.6) + loadRatio * 14.0 + (bodMgL - 2) * 0.08, 0.3, doSatMgL - 1.2);
  const ultimateBod = bodMgL * 1.46;

  const nPts = 13;
  const profile: ProfilePoint[] = [];
  let minDo = doSatMgL;

  for (let i = 0; i < nPts; i++) {
    const km = (i / (nPts - 1)) * reach.lengthKm;
    const tReachDays = (km * 1000) / (velocityMs * 86400);
    const tDays = upstreamLagDays * 0.4 + tReachDays * (2.6 + (reach.reachType === "Urban Stream" ? 1.8 : 0.8));
    const exp1 = Math.exp(-k1 * tDays);
    const exp2 = Math.exp(-k2 * tDays);
    const bodAtKm = Math.max(0.8, bodMgL * Math.exp(-k1 * tReachDays));
    let deficit: number;
    if (Math.abs(k2 - k1) < 1e-3) {
      deficit = (k1 * ultimateBod * tDays + initialDeficit) * exp1;
    } else {
      deficit = ((k1 * ultimateBod) / (k2 - k1)) * (exp1 - exp2) + initialDeficit * exp2;
    }
    const eutrophDrag = clamp((nitrateMgL - 2.5) * 0.09 * (1 - Math.min(0.85, velocityMs * 0.6)), 0, 1.6);
    const doAtKm = clamp(doSatMgL - deficit - eutrophDrag * (0.3 + 0.7 * (i / (nPts - 1))), 0.2, doSatMgL);
    const turbAtKm = Math.max(4, turbidityNtu * (1 - 0.14 * (i / (nPts - 1))));
    if (doAtKm < minDo) minDo = doAtKm;
    profile.push({
      km: Math.round(km * 10) / 10,
      doMgL: Math.round(doAtKm * 100) / 100,
      bodMgL: Math.round(bodAtKm * 10) / 10,
      turbidityNtu: Math.round(turbAtKm),
    });
  }

  const doMgL = Math.round(minDo * 100) / 100;
  const eutrophicationIndex = clamp((nitrateMgL / 18) * (1 / Math.max(0.35, velocityMs)) * (T / 28) * 0.55, 0, 1);
  const pathogenDieOff = (r.stpPct / 100) * 1.15 + (r.wetlandsHa / 40) * 0.75;
  const fecalColiformLog10 = clamp(1.8 + Math.log10(1 + (sewageEffectiveMld * 1800) / totalQ) - pathogenDieOff, 1.5, 7.2);

  const qDo = clamp(((doMgL - 0.5) / Math.max(doSatMgL * 0.88 - 0.5, 5.5)) * 100, 0, 100);
  const qBod = clamp(100 - ((bodMgL - 1.5) / 14) * 100, 0, 100);
  const qCod = clamp(100 - ((codMgL - 8) / 70) * 100, 0, 100);
  const qFecal = clamp(100 - ((fecalColiformLog10 - 2.0) / 3.8) * 100, 0, 100);
  const qTurb = clamp(100 - ((turbidityNtu - 5) / 110) * 100, 0, 100);
  const qNit = clamp(100 - ((nitrateMgL - 1) / 20) * 100, 0, 100);

  const wqi = Math.round(clamp(0.30 * qDo + 0.26 * qBod + 0.16 * qFecal + 0.12 * qCod + 0.09 * qTurb + 0.07 * qNit, 5, 98));

  let cpcbClass: CpcbClass;
  let cpcbLabel: string;
  if (doMgL >= 6.0 && bodMgL <= 2.0 && fecalColiformLog10 <= 2.4) {
    cpcbClass = "Class A";
    cpcbLabel = "Drinking Source (after disinfection)";
  } else if (doMgL >= 5.0 && bodMgL <= 3.0 && fecalColiformLog10 <= 3.1) {
    cpcbClass = "Class B";
    cpcbLabel = "Outdoor Bathing Safe (CPCB Target)";
  } else if (doMgL >= 4.0 && bodMgL <= 4.5) {
    cpcbClass = "Class C";
    cpcbLabel = "Drinking Source (conventional treatment)";
  } else if (doMgL >= 3.2 && bodMgL <= 9.0) {
    cpcbClass = "Class D";
    cpcbLabel = "Wildlife & Fisheries Propagation";
  } else {
    cpcbClass = "Class E";
    cpcbLabel = "Severely Stressed / Irrigation Only";
  }

  const fishSurvivalPct = Math.round(clamp(((doMgL - 1.5) / 4.2) * 100 - (codMgL > 60 ? 18 : 0), 4, 100));
  const treesSequesteredTonYr = Math.round(((r.riparianTrees * 22) / 1000) * 10) / 10;

  const stressShares: Record<RiverStressorKey, number> = {
    sewage: Math.max(0.5, sewageEffectiveMld * 1.4),
    industrial: Math.max(0.3, indEffectiveMld * 2.8),
    agriRunoff: Math.max(0.3, agriEffectiveKgDay * 0.09),
    solidWaste: Math.max(0.2, wasteEffectiveTonMo * 0.65),
    extraction: Math.max(0.2, p.extraction * 0.8),
    sandMining: Math.max(0.2, erosionEffective * 0.7),
    monsoonFlow: Math.max(0.2, floodRatio > 1 ? (floodRatio - 0.8) * 70 : Math.max(2, 18 - p.monsoonFlow * 0.25)),
    thermal: Math.max(0.2, Math.max(0, T - 22) * 3.2),
  };

  return {
    effectiveFlowM3s: Math.round(effectiveFlowM3s * 10) / 10,
    depthM: Math.round(depthM * 100) / 100,
    velocityMs: Math.round(velocityMs * 100) / 100,
    widthRatio,
    floodRatio,
    stageLabel,
    doSatMgL: Math.round(doSatMgL * 100) / 100,
    doMgL,
    bodMgL: Math.round(bodMgL * 10) / 10,
    codMgL: Math.round(codMgL * 10) / 10,
    turbidityNtu: Math.round(turbidityNtu),
    nitrateMgL: Math.round(nitrateMgL * 10) / 10,
    fecalColiformLog10: Math.round(fecalColiformLog10 * 10) / 10,
    plasticLoadKgDay,
    eutrophicationIndex,
    wqi,
    cpcbClass,
    cpcbLabel,
    fishSurvivalPct,
    treesSequesteredTonYr,
    stressShares,
    profile,
  };
}
