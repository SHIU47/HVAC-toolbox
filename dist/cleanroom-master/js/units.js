/* Cleanroom Master Pro — SI / IP unit conversion */

/* ==========================================================================
   PHASE 6: SI / IP UNIT SWITCHER, EXCEL EXPORT UPGRADE & PRINT REPORT
   ========================================================================== */

let currentUnitSystem = 'SI';

 // 'SI' | 'IP'

const UNIT_LABELS = {
  SI: {
    airflow: 'CMH',
    area: 'm²',
    len: 'm',
    vol: 'm³',
    temp: '°C',
    dt: '°C',
    heat: 'kW',
    rt: 'RT',
    flow: 'LPM',
    vel: 'm/s',
    press: 'Pa',
    density: 'kg/m³',
    cp: 'kJ/kg·K'
  },
  IP: {
    airflow: 'CFM',
    area: 'ft²',
    len: 'ft',
    vol: 'ft³',
    temp: '°F',
    dt: '°F',
    heat: 'RT',
    rt: 'RT',
    flow: 'GPM',
    vel: 'FPM',
    press: 'in.wg',
    density: 'lb/ft³',
    cp: 'Btu/lb·°F'
  }
};

function u(dim) {
  return UNIT_LABELS[currentUnitSystem]?.[dim] || '';
}

function toDisp(val, dim, decimals = null) {
  if (val == null || isNaN(val)) return '—';
  const v = Number(val);
  if (currentUnitSystem === 'SI') {
    return decimals != null ? v.toFixed(decimals) : v;
  }
  let conv = v;
  switch (dim) {
    case 'airflow': conv = v / 1.69901; break;
    case 'area': conv = v * 10.7639; break;
    case 'len': conv = v * 3.28084; break;
    case 'vol': conv = v * 35.3147; break;
    case 'temp': conv = v * 1.8 + 32; break;
    case 'dt': conv = v * 1.8; break;
    case 'heat': conv = v / 3.51685; break;
    case 'rt': conv = v / 3.51685; break;
    case 'flow': conv = v / 3.78541; break;
    case 'vel': conv = v * 196.85; break;
    case 'press': conv = v / 249.089; break;
  }
  return decimals != null ? conv.toFixed(decimals) : conv;
}

function fromDisp(dispVal, dim) {
  const v = Number(dispVal);
  if (isNaN(v)) return v;
  if (currentUnitSystem === 'SI') return v;
  switch (dim) {
    case 'airflow': return v * 1.69901;
    case 'area': return v / 10.7639;
    case 'len': return v / 3.28084;
    case 'vol': return v / 35.3147;
    case 'temp': return (v - 32) / 1.8;
    case 'dt': return v / 1.8;
    case 'heat': return v * 3.51685;
    case 'flow': return v * 3.78541;
    case 'vel': return v / 196.85;
    case 'press': return v * 249.089;
    default: return v;
  }
}

function toggleUnitSystem() {
  currentUnitSystem = currentUnitSystem === 'SI' ? 'IP' : 'SI';
  const pillSI = $('unit_pill_si');
  const pillIP = $('unit_pill_ip');
  if (pillSI && pillIP) {
    pillSI.classList.toggle('active', currentUnitSystem === 'SI');
    pillIP.classList.toggle('active', currentUnitSystem === 'IP');
  }
  updateUnitLabelsInDOM();
  calcAll();
}

function updateUnitLabelsInDOM() {
  document.querySelectorAll('[data-unit]').forEach(el => {
    const dim = el.getAttribute('data-unit');
    el.innerText = u(dim);
  });
}
