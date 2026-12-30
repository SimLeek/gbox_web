/* Dev only (STEP library trial): adds a tie-in (strap) sleeve case to perf/joint_cases.json's,
 * written to <out dir>/cases.json. node tiecase.js <out dir> */
"use strict";
const J = require("../../joint/joint_calc.js"), c = require("../joint_cases.json"), fs = require("fs");
const OUT = process.argv[2];
const p = JSON.parse(JSON.stringify(c.sleeveNylon));
p.ties.forEach(t => { t.anchor = "strap"; });
const S = J.design(p);
console.log(JSON.stringify(S.ties.map(t => [!!t.head.strap, !!t.base.strap])), JSON.stringify(S.problems));
console.log(JSON.stringify(S.ties[0].base.strap), JSON.stringify(S.ties[0].base.holes));
const cases = Object.assign({}, c, {sleeveTieIn: p});
fs.writeFileSync(require("path").join(OUT, "cases.json"), JSON.stringify(cases));
