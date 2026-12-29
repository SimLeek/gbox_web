const J=require('./joint/joint_calc.js'); const base=require('/home/claude/work/def.js');
const b=JSON.parse(JSON.stringify(base)); b.mat='Nylon (Ultimaker)'; b.hold='sleeve'; b.tieMat='Silicone 30A (cast, Elastosil LR 3003/30)'; b.sleeve={t:null,rLow:3,rUp:3,span:0,stretch:null}; b.lines=[0,90,180,270].map(a=>({angle:a,distance:0,pull:null,speed:null,anchor:'tie'})); b.lineDia=null; b.cordDia=null;
globalThis.__calls=[]; const t0=Date.now(); J.design(b); console.log(Date.now()-t0);
const agg={}; for (const [k,t] of globalThis.__calls) { agg[k]=agg[k]||[0,0]; agg[k][0]++; agg[k][1]+=t; } console.log(agg);
