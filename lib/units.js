/* Unit-aware number fields, ported from freecad.actuators compiled_ui/*_ui.py.
 * A field takes an expression like "3/4 in", "2*pi mm" or "10 kg*cm"; unit names
 * become multipliers to the base unit and the result is evaluated. Unlike the Qt
 * widgets this does not use eval: a small parser handles + - * / ^ ( ), numbers,
 * pi, e and a few functions. Units match longest name first, so "kn" is never read
 * as "k" + "n". ASCII only: non-ASCII unit spellings are written as \u escapes. */
(function (root) {
  "use strict";
  const DOT = "\u22c5", MID = "\u00b7", SQ = "\u00b2", DEG = "\u00b0";
  /* base units: length mm, torque N*m, force N, pressure Pa, angle degrees */
  const KINDS = {
    length: {base: "mm", units: {mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8}},
    torque: {base: "Nm", units: {
      "nm": 1, ["n" + DOT + "m"]: 1, ["n" + MID + "m"]: 1, "n*m": 1,
      "mnm": 1e-3, ["mn" + DOT + "m"]: 1e-3, ["mn" + MID + "m"]: 1e-3, "mn*m": 1e-3,   /* small motor datasheets */
      "kgm": 9.80665, ["kg" + MID + "m"]: 9.80665, "kg*m": 9.80665,
      "kgf.m": 9.80665, ["kgf" + DOT + "m"]: 9.80665, "kgf*m": 9.80665,
      "lbft": 1.3558, ["lb" + DOT + "ft"]: 1.3558, "lb*ft": 1.3558,
      "lbfft": 1.3558, ["lbf" + DOT + "ft"]: 1.3558, "lbf*ft": 1.3558, "lb-fft": 1.3558,
      "kgcm": 0.0980665, ["kg" + DOT + "cm"]: 0.0980665, "kg*cm": 0.0980665,
      "lbin": 0.113, ["lb" + DOT + "in"]: 0.113, "lb*in": 0.113,
      "gmm": 9.80665e-6, ["g" + DOT + "mm"]: 9.80665e-6, "g*mm": 9.80665e-6,
      "gcm": 9.80665e-5, ["g" + DOT + "cm"]: 9.80665e-5, "g*cm": 9.80665e-5,
      "ncm": 0.01, ["n" + DOT + "cm"]: 0.01, "n*cm": 0.01, "nmm": 0.001, "n*mm": 0.001}},
    force: {base: "N", units: {n: 1, kn: 1000, mn: 1e6, gf: 0.00980665, kgf: 9.80665, lbf: 4.44822, kip: 4448.22, dyn: 1e-5}},
    pressure: {base: "MPa", units: {
      kpa: 1e3, mpa: 1e6, gpa: 1e9, pa: 1, ["n/m" + SQ]: 1, "n/m^2": 1, "n/mm^2": 1e6, ["n/mm" + SQ]: 1e6,
      psi: 6894.76, ksi: 6.89476e6, ["kgf/mm" + SQ]: 9.80665e6, "kgf/mm^2": 9.80665e6, atm: 101325}},
    angle: {base: "deg", units: {[DEG]: 1, deg: 1, degrees: 1, rad: 180 / Math.PI, radians: 180 / Math.PI, gon: 0.9, grad: 0.9, gradians: 0.9}},
    speed: {base: "rpm", units: {rpm: 1, rps: 60, hz: 60, "deg/s": 1 / 6, "rad/s": 60 / (2 * Math.PI)}},
    /* a line's or wire's speed */
    velocity: {base: "mm/s", units: {"mm/s": 1, "cm/s": 10, "m/s": 1000, "in/s": 25.4, "ft/s": 304.8, "m/min": 1000 / 60}},
    /* the page's other fields with a unit in their label, each in that unit */
    time: {base: "s", units: {s: 1, sec: 1, ms: 1e-3, min: 60, h: 3600, hr: 3600}},
    hours: {base: "h", units: {h: 1, hr: 1, hours: 1, min: 1 / 60, s: 1 / 3600, d: 24, days: 24, y: 8766}},
    power: {base: "W", units: {w: 1, mw: 1e-3, kw: 1e3, hp: 745.7}},
    inertiaCm: {base: "kg*cm^2", units: {
      "kg*cm^2": 1, "kgcm^2": 1, "kgcm2": 1, ["kg" + MID + "cm" + SQ]: 1, ["kg" + DOT + "cm" + SQ]: 1, ["kgcm" + SQ]: 1,
      "g*cm^2": 1e-3, "gcm^2": 1e-3, "gcm2": 1e-3, ["g" + MID + "cm" + SQ]: 1e-3, ["gcm" + SQ]: 1e-3,
      "kg*m^2": 1e4, "kgm^2": 1e4, "kgm2": 1e4, ["kg" + MID + "m" + SQ]: 1e4, ["kgm" + SQ]: 1e4,
      "kg*mm^2": 1e-2, "g*mm^2": 1e-5}},
    inertiaM: {base: "kg*m^2", units: {
      "kg*m^2": 1, "kgm^2": 1, "kgm2": 1, ["kg" + MID + "m" + SQ]: 1, ["kg" + DOT + "m" + SQ]: 1, ["kgm" + SQ]: 1,
      "kg*cm^2": 1e-4, "kgcm^2": 1e-4, "kgcm2": 1e-4, ["kg" + MID + "cm" + SQ]: 1e-4, ["kgcm" + SQ]: 1e-4,
      "g*cm^2": 1e-7, "gcm^2": 1e-7, ["g" + MID + "cm" + SQ]: 1e-7, "lb*in^2": 2.9264e-4, "lb*ft^2": 0.042140}},
    viscosity: {base: "cSt", units: {cst: 1, "mm^2/s": 1, ["mm" + SQ + "/s"]: 1, "m^2/s": 1e6}},
    percent: {base: "%", units: {"%": 1}},
    temp: {base: "C", units: {c: 1}},
    plain: {base: "", units: {}}
  };
  /* internal values: pressure is kept in Pa, but shown in MPa by default */
  const DISPLAY_SCALE = {pressure: {MPa: 1e6}};

  /* ---------- arithmetic parser ---------- */
  const FUNCS = {sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log, exp: Math.exp, abs: Math.abs};
  function evaluate(src) {
    let i = 0;
    const s = src.replace(/\*\*/g, "^");
    const peek = () => s[i];
    const fail = msg => { throw new Error(msg + " at character " + (i + 1)); };
    function num() {
      const m = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(s.slice(i));
      if (!m) fail("expected a number");
      i += m[0].length; return parseFloat(m[0]);
    }
    function atom() {
      const c = peek();
      if (c === "(") { i++; const v = sum(); if (peek() !== ")") fail("missing )"); i++; return v; }
      if (c === "-") { i++; return -power(); }
      if (c === "+") { i++; return power(); }
      const m = /^[a-z_]+/.exec(s.slice(i));
      if (m) {
        i += m[0].length;
        if (m[0] === "pi") return Math.PI;
        if (m[0] === "e") return Math.E;
        if (FUNCS[m[0]] && peek() === "(") { i++; const v = sum(); if (peek() !== ")") fail("missing )"); i++; return FUNCS[m[0]](v); }
        fail("unknown name " + m[0]);
      }
      return num();
    }
    function power() { const b = atom(); if (peek() === "^") { i++; return Math.pow(b, power()); } return b; }
    function product() {
      let v = power();
      for (;;) {
        const c = peek();
        if (c === "*") { i++; v *= power(); } else if (c === "/") { i++; v /= power(); }
        else if (c === "(" || /[0-9.a-z]/.test(c || "")) v *= power(); /* implicit product, "2pi" */
        else return v;
      }
    }
    function sum() {
      let v = product();
      for (;;) {
        const c = peek();
        if (c === "+") { i++; v += product(); } else if (c === "-") { i++; v -= product(); } else return v;
      }
    }
    if (!s.length) throw new Error("empty");
    const v = sum();
    if (i !== s.length) fail("unexpected " + s[i]);
    if (!isFinite(v)) throw new Error("not a finite number");
    return v;
  }

  /* replace unit names by (*factor), longest name first; returns {expr, unit} */
  function substituteUnits(text, kind) {
    const table = KINDS[kind].units, names = Object.keys(table).sort((a, b) => b.length - a.length);
    let t = text.toLowerCase(), out = "", last = null, i = 0;
    while (i < t.length) {
      let hit = null;
      if (i === 0 || !/[a-z]/.test(t[i - 1])) {
        for (const n of names) if (t.startsWith(n, i) && !/[a-z]/.test(t[i + n.length] || "")) { hit = n; break; }
      }
      if (hit) { out += (/[0-9a-z.)]\s*$/.test(out) ? "*" : "1*") + "(" + table[hit] + ")"; last = hit; i += hit.length; }
      else { out += t[i]; i++; }
    }
    return {expr: out.replace(/\s+/g, ""), unit: last};
  }

  /* parse text of a kind; returns {value (base units, pressure in Pa), unit} or throws */
  function parse(text, kind) {
    const {expr, unit} = substituteUnits(text, kind);
    let v = evaluate(expr);
    if (kind === "pressure" && unit === null) v *= 1e6; /* a bare number is MPa */
    return {value: v, unit};
  }
  function displayName(kind, unit) {
    if (!unit) return KINDS[kind].base;
    const keys = {mm: "mm", cm: "cm", m: "m", in: "in", ft: "ft", nm: "Nm", "n*m": "Nm", kgcm: "kg*cm", "kg*cm": "kg*cm",
      lbin: "lb*in", "lb*in": "lb*in", lbft: "lb*ft", "lb*ft": "lb*ft", ncm: "N*cm", "n*cm": "N*cm", nmm: "N*mm", "n*mm": "N*mm", mnm: "mN*m", "mn*m": "mN*m",
      n: "N", kn: "kN", lbf: "lbf", kgf: "kgf", mpa: "MPa", gpa: "GPa", kpa: "kPa", pa: "Pa", psi: "psi", ksi: "ksi", deg: "deg", rad: "rad"};
    return keys[unit] || unit;
  }
  function format(value, kind, unitName, digits) {
    if (kind === "plain") return fmt(value, digits);
    let u = unitName || KINDS[kind].base;
    let f = KINDS[kind].units[u.toLowerCase()];
    if (f === undefined) { u = KINDS[kind].base; f = KINDS[kind].units[u.toLowerCase()] || 1; }
    if (kind === "pressure" && u === "MPa") f = 1e6;
    return fmt(value / f, digits) + " " + u;
  }
  function fmt(v, digits) {
    if (!isFinite(v)) return "-";
    const d = digits === undefined ? 4 : digits;
    return Number(v.toPrecision(d)).toString();
  }

  const api = {KINDS, evaluate, substituteUnits, parse, format, displayName, fmt, DISPLAY_SCALE};
  root.gbox = root.gbox || {};
  root.gbox.units = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
