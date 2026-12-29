const J=require('./joint/joint_calc.js'); const base=require('/home/claude/work/def.js');
const b=JSON.parse(JSON.stringify(base)); b.mat='Aluminum 7075-T6 (milled)'; b.cap={name:'Pebax 2533 (77A)', t:1}; b.hold='sleeve'; b.tieMat='Silicone 30A (cast, Elastosil LR 3003/30)'; b.sleeve={t:null,rLow:3,rUp:3,span:0,stretch:null}; b.lines=[0,90,180,270].map(a=>({angle:a,distance:0,pull:null,speed:null,anchor:'tie'})); b.lineDia=null;
const t0=Date.now(); const S=J.design(b); console.log(Date.now()-t0,'ms', 'end',S.end.k,'pull',S.linePull,'t',S.p.sleeve.t, 'stretch', S.sleeve.stretch);
for (const c of S.checks) console.log('  ',c.name,(+c.sf).toFixed(2)); console.log(JSON.stringify(S.problems), S.flags);
