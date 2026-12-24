/* Cleanroom Master Pro — Design defaults, acceptance criteria, FFU sizes */

/* ==========================================================================
   Cleanroom Master Pro v10 — Upgrade (Phase 1 & Phase 2 Verified Engine)
   SECTION 1: CONSTANTS & CRITERIA
   ========================================================================== */
const DESIGN_DEFAULTS = {
  altitude_m: 0,
  oa: { db: null, wb: null },
  room: { t: 23.0, rh: 45 },
  chw: {
    mt: { s: 13.0, r: 18.0, dt: 5.0 },
    lt: { s: 6.0, r: 12.0, dt: 6.0 }
  },
  pcw: { s: 18.0, r: 23.0, dt: 5.0 },
  air: { rho: 1.20, cp: 1.005, auto: false },
  mauSafety: 1.20,
  // Occupant gains: ASHRAE Fundamentals Ch.18 Tbl 1, standing / light work (gowned operator)
  people: { oaPerPerson: 30, sensiblePerPerson: 0.075, latentPerPerson: 0.055 },
  ffu: { size: '1.44', customArea: 1.44, effRatio: 1.0, power_W: 350, dp_Pa: 250, eta: 0.55 },
  dcc: { v: 2.5, dtMax: 4.0, approachMin: 3.0 },
  ret: { perf: 25, type: 'floor' },
  leak: { method: 'ach', ach: 1.2 }
};

const CRITERIA = {
  dpMargin: 1.5,
  dtCoilMax: 4.0,
  approachMin: 3.0,
  retVfloor: 1.5,
  retVwall: 2.5,
  retVceil: 2.0,   // ceiling return grille face velocity (low-noise occupied zone)
  udfV: [0.36, 0.54],
  dccVmax: 2.5,     // DCC coil face velocity limit (pressure drop / noise)
  overPct: 20,      // over-design reminder: quantity above requirement by more than this % (FFU, DCC modules)
  mauDpMargin: 1.0, // MAU leaving dew point at least this far below room dew point (control margin)
  mauLvMin: 6.0,    // lowest MAU coil leaving temp on standard chilled water; below needs LT CHW or desiccant
  isoGuideline: {
    '5': { achMin: 240, achMax: 480, covMin: 80, source: 'IEST-RP-CC012 (guideline)', regime: 'UDF' },
    '6': { achMin: 70,  achMax: 160, covMin: 40, source: 'IEST-RP-CC012 (guideline)', regime: 'NUDF' },
    '7': { achMin: 30,  achMax: 70,  covMin: 15, source: 'IEST-RP-CC012 (guideline)', regime: 'NUDF' },
    '8': { achMin: 10,  achMax: 25,  covMin: 5,  source: 'IEST-RP-CC012 (guideline)', regime: 'NUDF' }
  }
};

const FFU_SIZES = { '1.44': 1.44, '0.72': 0.72, '0.36': 0.36, '2.16': 2.16, 'custom': 0 };
