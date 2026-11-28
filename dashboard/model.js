// Meridian Launch Radar v7 — Complete Statistical, CV, Placebo, Bootstrap & Farm Engine (Node & Browser).
(function initMeridianModel(root) {
'use strict';
const EXCL_CATS = new Set(['Bridge','Canonical Bridge','Liquid Staking','Liquid Restaking','Restaked BTC','CEX']);
const EXCL_CEX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const EXCL_WORD = /\b(wrapped|staked|staking)\b/i, EXCL_VER = /\s+(v\d+(\.\d+)?|\d+\.\d+)$/i, SEEDS = [101,202,303,404,505];
const CHAIN_GAS_USD = Object.fromEntries('Ethereum:6.5,Tron:.9,Bitcoin:2.2,Arbitrum:.14,Base:.08,Optimism:.1,Solana:.01,Polygon:.04,Binance:.18,BSC:.18,Avalanche:.16,Sui:.02,Aptos:.02,Starknet:.12,Mantle:.06,Sonic:.03,Hyperliquid:.04,Monad:.05,Ink:.08,Stellar:.01,Flare:.03,Bittensor:.15,Provenance:.1,Algorand:.01,Scroll:.12,Linea:.15,Berachain:.08,Plasma:.04,Mezo:.12,Pharos:.05,Plume Mainnet:.06,Arc:.05,CORE:.04,Babylon Genesis:.08,Ripple:.01,Noble:.02,BSquared:.08,Robinhood Chain:.06,RSK:.18,Canton:.05,RISE:.04'.split(',').map((s) => { const [k,v] = s.split(':'); return [k,+v]; }));
const VAL_SPECS = [
  { id:'flat', label:'Flat median MCap/TVL', role:'baseline', fn:null, lam:[], catK:0 },
  { id:'tvl', label:'+ Size curve, ln(TVL)', role:'kept', fn:(r)=>[r.ltvl], lam:[.5], catK:0 },
  { id:'tvl_mc', label:'+ Multi-Chain (>=3 ch)', role:'kept', fn:(r)=>[r.ltvl,r.mc], lam:[.5,12], catK:0 },
  { id:'tvl_mc_cat', label:'+ Category EB (k=32)', role:'selected', fn:(r)=>[r.ltvl,r.mc], lam:[.5,12], catK:32 },
  { id:'tvl_mc_c7', label:'+ 7d TVL growth (tanh)', role:'routed to odds', fn:(r)=>[r.ltvl,r.mc,r.mom], lam:[.5,12,25], catK:32 },
  { id:'tvl_mc_age', label:'+ Untokened age, ln(d)', role:'routed to odds', fn:(r,fa)=>[r.ltvl,r.mc,r.lage??fa], lam:[.5,12,15], catK:32 },
  { id:'placebo', label:'+ Placebo (5-perm noise)', role:'must not help', fn:(r,_,pl)=>[r.ltvl,r.mc,pl], lam:[.5,12,3], catK:32, placebo:true },
];

const mean = (a) => (a.length ? a.reduce((x,y) => x+y, 0) / a.length : 0);
const quantile = (a,q) => { if (!a.length) return 0; const s=[...a].sort((x,y)=>x-y), p=Math.max(0,Math.min(s.length-1,q*(s.length-1))), lo=Math.floor(p), hi=Math.ceil(p); return s[lo]+(s[hi]-s[lo])*(p-lo); };
const median = (a) => quantile(a,.5), stdDev = (a) => { const m=mean(a); return Math.sqrt(mean(a.map((x)=>(x-m)**2))); };
const r2 = (v) => +v.toFixed(2), r3 = (v) => +v.toFixed(3), sig = (z) => 1/(1+Math.exp(-Math.max(-20,Math.min(20,z))));
const zeros = (p) => Array.from({length:p}, ()=>new Array(p).fill(0));
const getDated = (a) => a.filter((r)=>r.listedAt).sort((x,y)=>x.listedAt.localeCompare(y.listedAt));
const isExcludedProduct = (p) => EXCL_CATS.has(p.category||'') || EXCL_CEX.test(p.name) || EXCL_WORD.test(p.name) || EXCL_VER.test(p.name);
const hasRecordedToken = (p) => p.gecko_id!==null || p.symbol!==null || (p.mcap_usd!==null && p.mcap_usd>0);
const mulberry32 = (s) => { s|=0; return ()=>{ s=(s+0x6d2b79f5)|0; let t=Math.imul(s^(s>>>15),1|s); t=(t+Math.imul(t^(t>>>7),61|t))^t; return ((t^(t>>>14))>>>0)/4294967296; }; };
function permuteArray(v,seed){ const o=v.slice(), rnd=mulberry32(seed); for(let i=o.length-1;i>0;i--){ const j=Math.floor(rnd()*(i+1)); [o[i],o[j]]=[o[j],o[i]]; } return o; }
const mapSectorKind = (c) => (/^(Dexs|Derivatives|Prediction Market|Options|Synthetics|Launchpad|OTC Marketplace)$/.test(c)?'Trading':/^(Lending|CDP|CDP Manager|Collateral Markets|Uncollateralized Lending|RWA Lending)$/.test(c)?'Credit':/^(Yield|Yield Aggregator|Risk Curators|Onchain Capital Allocator|Basis Trading|Restaking|Liquidity Manager|Leveraged Farming)$/.test(c)?'Yield':/^(RWA|Stablecoin Wrapper|CeDeFi|Payments)$/.test(c)?'RWA':'Infra');
const fmtUsd = (n) => { const a=Math.abs(n), s=n<0?'-':''; return a>=1e9?`${s}$${(a/1e9).toFixed(2)}B`:a>=1e6?`${s}$${(a/1e6).toFixed(1)}M`:a>=1e3?`${s}$${a%1e3===0?Math.round(a/1e3):(a/1e3).toFixed(1)}k`:`${s}$${Math.round(a)}`; };

function standardize(Xr){
  const d=Xr[0].length, means=Array.from({length:d},(_,j)=>mean(Xr.map((r)=>r[j])));
  const stds=Array.from({length:d},(_,j)=>Math.sqrt(mean(Xr.map((r)=>(r[j]-means[j])**2)))||1);
  return { d, means, stds, X:Xr.map((r)=>[1,...r.map((v,j)=>(v-means[j])/stds[j])]) };
}
function solveLin(A,b){
  const p=b.length, g=A.map((r,i)=>[...r,b[i]]);
  for(let c=0;c<p;c++){
    let pv=c; for(let r=c+1;r<p;r++) if(Math.abs(g[r][c])>Math.abs(g[pv][c])) pv=r;
    [g[c],g[pv]]=[g[pv],g[c]];
    const dg=Math.abs(g[c][c])>1e-10?g[c][c]:1e-10;
    for(let k=c;k<=p;k++) g[c][k]/=dg;
    for(let r=0;r<p;r++) if(r!==c){ const f=g[r][c]; for(let k=c;k<=p;k++) g[r][k]-=f*g[c][k]; }
  }
  return g.map((r)=>r[p]);
}

function fitHuberRidge(Xr,y,delta=.7,lam=[.5,12],iters=30){
  const {d,means,stds,X}=standardize(Xr), n=X.length, p=d+1, w=new Float64Array(n).fill(1);
  let beta=new Array(p).fill(0);
  for(let it=0;it<iters;it++){
    const A=zeros(p), b=new Array(p).fill(0);
    for(let i=0;i<n;i++){ const wi=w[i], r=X[i]; for(let j=0;j<p;j++){ b[j]+=wi*r[j]*y[i]; for(let k=0;k<p;k++) A[j][k]+=wi*r[j]*r[k]; } }
    for(let j=1;j<p;j++) A[j][j]+=lam[j-1]||0;
    beta=solveLin(A,b);
    for(let i=0;i<n;i++){ let pr=0; for(let j=0;j<p;j++) pr+=X[i][j]*beta[j]; const ae=Math.abs(y[i]-pr); w[i]=ae<=delta?1:delta/ae; }
  }
  return { beta, means, stds, weights:Array.from(w), predict(xr){ let s=beta[0]; for(let j=0;j<d;j++) s+=beta[j+1]*((xr[j]-means[j])/stds[j]); return s; }, decompose(xr){ return { intercept:beta[0], terms:xr.map((v,j)=>beta[j+1]*((v-means[j])/stds[j])) }; } };
}

function fitRidgeLogistic(Xr,y,lam=6,iters=15){
  const {d,means,stds,X}=standardize(Xr), n=X.length, p=d+1, b=new Array(p).fill(0);
  for(let it=0;it<iters;it++){
    const H=zeros(p), g=new Array(p).fill(0);
    for(let i=0;i<n;i++){
      let z=0; for(let j=0;j<p;j++) z+=X[i][j]*b[j];
      const pr=sig(z), wi=Math.max(1e-4,pr*(1-pr)), e=y[i]-pr;
      for(let j=0;j<p;j++){ g[j]+=X[i][j]*e; for(let k=0;k<p;k++) H[j][k]+=wi*X[i][j]*X[i][k]; }
    }
    for(let j=1;j<p;j++){ H[j][j]+=lam; g[j]-=lam*b[j]; }
    const st=solveLin(H,g); for(let j=0;j<p;j++) b[j]+=st[j];
  }
  return { b, means, stds, prob(xr){ let z=b[0]; for(let j=0;j<d;j++) z+=b[j+1]*((xr[j]-means[j])/stds[j]); return sig(z); } };
}

function computeCatEbMap(peers,fit,spec,fa){
  const out={}; if(!spec.catK) return out;
  const byC=new Map();
  for(const r of peers){ const rs=byC.get(r.category)||[]; rs.push(r.y-fit.predict(spec.fn(r,fa,0))); byC.set(r.category,rs); }
  for(const [c,rs] of byC.entries()) out[c]=(rs.length/(rs.length+spec.catK))*median(rs);
  return out;
}

function evaluateValuationSpec(peers,spec){
  const dated=getDated(peers), cut=Math.floor(dated.length*.5);
  const runPass=(sd)=>{
    const aPl=spec.placebo?permuteArray(peers.map((r)=>r.mom),sd):peers.map(()=>0);
    const dPl=spec.placebo?permuteArray(dated.map((r)=>r.mom),sd+99):dated.map(()=>0);
    const predOOS=(tr,tPl,te,ePl)=>{
      if(!spec.fn) return te.ltvl+median(tr.map((r)=>r.y-r.ltvl));
      const fa=median(tr.filter((r)=>r.lage!==null).map((r)=>r.lage))||Math.log(500);
      const fit=fitHuberRidge(tr.map((r,i)=>spec.fn(r,fa,tPl[i])),tr.map((r)=>r.y),.7,spec.lam,24);
      const rs=spec.catK>0?tr.filter((r)=>r.category===te.category).map((r)=>r.y-fit.predict(spec.fn(r,fa,0))):[];
      return fit.predict(spec.fn(te,fa,ePl))+(rs.length?(rs.length/(rs.length+spec.catK))*median(rs):0);
    };
    const lp=[], lE=[], wE=[];
    for(let i=0;i<peers.length;i++){ const pr=predOOS(peers.filter((_,j)=>j!==i),aPl.filter((_,j)=>j!==i),peers[i],aPl[i]); lp.push(pr); lE.push(peers[i].y-pr); }
    for(let i=cut;i<dated.length;i++) wE.push(dated[i].y-predOOS(dated.slice(0,i),dPl.slice(0,i),dated[i],dPl[i]));
    return { lp, lE, wE };
  };
  const runs=(spec.placebo?SEEDS:[0]).map(runPass), u0=runs[0], [p10,p25,p75,p90]=[.1,.25,.75,.9].map((q)=>quantile(u0.lE,q));
  const pct=(a,f)=>Math.round((a.filter(f).length/Math.max(1,a.length))*100);
  return {
    id:spec.id, label:spec.label, role:spec.role, placebo:!!spec.placebo, wfN:u0.wE.length, looPreds:u0.lp, bands:{p10,p25,p75,p90},
    looMult:r2(mean(runs.map((u)=>Math.exp(median(u.lE.map(Math.abs)))))), wfMult:r2(mean(runs.map((u)=>Math.exp(median(u.wE.map(Math.abs)))))),
    looMae:r3(mean(runs.map((u)=>mean(u.lE.map(Math.abs))))), wfMae:r3(mean(runs.map((u)=>mean(u.wE.map(Math.abs))))),
    calib:{ looWithin3x:pct(u0.lE,(e)=>Math.abs(e)<=Math.log(3)), wfWithin3x:pct(u0.wE,(e)=>Math.abs(e)<=Math.log(3)), looIn50:pct(u0.lE,(e)=>e>=p25&&e<=p75), wfIn50:pct(u0.wE,(e)=>e>=p25&&e<=p75), looIn80:pct(u0.lE,(e)=>e>=p10&&e<=p90), wfIn80:pct(u0.wE,(e)=>e>=p10&&e<=p90) },
  };
}

function fitLaunchOddsModel(cleanAll,asOfMs){
  const rows=cleanAll.slice().sort((a,b)=>a.slug.localeCompare(b.slug)).map((p)=>({
    y:hasRecordedToken(p)?1:0, cat:p.category||'Other', listedAt:p.listed_at,
    ageY:p.listed_at?Math.max(14,(asOfMs-Date.parse(`${p.listed_at}T00:00:00Z`))/86_400_000)/365:null,
    ltvl:Math.log(Math.max(1,p.tvl_usd)), mom:p.change_7d!=null?Math.tanh(p.change_7d/35):0, lch:Math.log(Math.max(1,p.chains.length)),
  }));
  const buildCL=(sub)=>{
    const gR=mean(sub.map((r)=>r.y)), m=new Map();
    for(const r of sub){ const s=m.get(r.cat)||{t:0,n:0}; s.n++; s.t+=r.y; m.set(r.cat,s); }
    return { gR, m, fn:(c)=>{ const s=m.get(c)||{t:0,n:0}, pr=(s.t+8*gR)/(s.n+8); return Math.log(pr/(1-pr)); } };
  };
  const specs=[
    { id:'base', label:'Base rate of peers', role:'baseline', fn:null },
    { id:'age', label:'+ Age, years listed', role:'kept', fn:(r,fa)=>[r.ageY??fa] },
    { id:'cat', label:'+ Category EB logit', role:'kept', fn:(r,fa,cl)=>[r.ageY??fa,cl(r.cat)] },
    { id:'tvl', label:'+ Size curve, ln(TVL)', role:'kept', fn:(r,fa,cl)=>[r.ageY??fa,cl(r.cat),r.ltvl] },
    { id:'c7', label:'+ 7d TVL growth (tanh)', role:'selected', fn:(r,fa,cl)=>[r.ageY??fa,cl(r.cat),r.ltvl,r.mom] },
    { id:'ch', label:'+ Chain count, ln(ch)', role:'tested, not kept', fn:(r,fa,cl)=>[r.ageY??fa,cl(r.cat),r.ltvl,r.mom,r.lch] },
    { id:'pl', label:'+ Placebo (5-perm noise)', role:'must not help', fn:(r,fa,cl,pv)=>[r.ageY??fa,cl(r.cat),r.ltvl,r.mom,pv], placebo:true },
  ];
  const dated=getDated(rows), cut=Math.floor(dated.length*.5);
  const fitEval=(tr,trP,te,teP,sp)=>{
    const {gR,fn:cl}=buildCL(tr), fa=median(tr.filter((r)=>r.ageY!=null).map((r)=>r.ageY))||1.5;
    const fit=sp.fn?fitRidgeLogistic(tr.map((r,k)=>sp.fn(r,fa,cl,trP[k])),tr.map((r)=>r.y),6,13):null;
    let br=0, ac=0; te.forEach((r,k)=>{ const pr=fit?fit.prob(sp.fn(r,fa,cl,teP[k])):gR; br+=(r.y-pr)**2; ac+=(pr>=.5?1:0)===r.y?1:0; });
    return [br,ac,te.length];
  };
  const ablation=specs.map((sp)=>{
    const seeds=sp.placebo?SEEDS:[0], k=seeds.length;
    let s10=0, sa10=0, swf=0, sawf=0;
    for(const sd of seeds){
      const plR=sp.placebo?permuteArray(rows.map((r)=>r.mom),sd):rows.map(()=>0);
      const plD=sp.placebo?permuteArray(dated.map((r)=>r.mom),sd+99):dated.map(()=>0);
      let b10=0, a10=0, bwf=0, awf=0, nw=0;
      for(let f=0;f<10;f++){ const tr=[], te=[], trP=[], teP=[]; rows.forEach((r,i)=>{ (i%10===f?(te.push(r),teP):(tr.push(r),trP)).push(plR[i]); }); const [b,a]=fitEval(tr,trP,te,teP,sp); b10+=b; a10+=a; }
      for(let i=cut;i<dated.length;i+=4){ const [b,a,n]=fitEval(dated.slice(0,i),plD.slice(0,i),dated.slice(i,i+4),plD.slice(i,i+4),sp); bwf+=b; awf+=a; nw+=n; }
      s10+=b10/rows.length; sa10+=a10/rows.length; swf+=bwf/Math.max(1,nw); sawf+=awf/Math.max(1,nw);
    }
    return { id:sp.id, label:sp.label, role:sp.role, selected:sp.role==='selected', b10:+(s10/k).toFixed(4), acc10:Math.round((sa10/k)*100), bwf:+(swf/k).toFixed(4), accWf:Math.round((sawf/k)*100) };
  });
  const {gR,m:catMap,fn:cl}=buildCL(rows), fillAgeY=median(rows.filter((r)=>r.ageY!=null).map((r)=>r.ageY))||1.5, maxAgeY=Math.max(...rows.filter((r)=>r.ageY!=null).map((r)=>r.ageY));
  const full=fitRidgeLogistic(rows.map((r)=>[r.ageY??fillAgeY,cl(r.cat),r.ltvl,r.mom]),rows.map((r)=>r.y),6,18);
  const estimateOdds=(p,ageDays)=>{
    const cat=p.category||'Other', st=catMap.get(cat)||{t:0,n:0}, ageY=ageDays!=null?ageDays/365:fillAgeY;
    const xB=[cl(cat),Math.log(Math.max(1,p.tvl_usd)),p.change_7d!=null?Math.tanh(p.change_7d/35):0], pNow=full.prob([ageY,...xB]), pOld=Math.max(pNow,full.prob([maxAgeY,...xB]));
    return { odds:Math.max(.08,Math.min(.92,(pOld-pNow)/Math.max(.05,1-pNow))), pNowPct:Math.round(pNow*100), pOldPct:Math.round(pOld*100), catSample:`${st.t}/${st.n}` };
  };
  return { nClean:rows.length, tokCount:rows.filter((r)=>r.y===1).length, globalRate:gR, fillAgeY, maxAgeY, catStats:Object.fromEntries(catMap), fit:{b:full.b,means:full.means,stds:full.stds}, ablation, estimateOdds };
}

function runBootstrapRefits(peers,preX,preCats,preOdds,spec,B=200){
  const rnd=mulberry32(20261114), n=peers.length, b1=[], b2=[], rH=preX.map(()=>[]);
  for(let b=0;b<B;b++){
    const s=Array.from({length:n},()=>peers[Math.floor(rnd()*n)]), fb=fitHuberRidge(s.map((pr)=>[pr.ltvl,pr.mc]),s.map((pr)=>pr.y),.7,spec.lam,14), cM=computeCatEbMap(s,fb,spec,0);
    b1.push(fb.beta[1]); b2.push(fb.beta[2]);
    preX.map((xr,i)=>({i,ev:Math.exp(fb.predict(xr)+(cM[preCats[i]]||0))*preOdds[i]})).sort((a,c)=>c.ev-a.ev).forEach((o,rk)=>rH[o.i].push(rk+1));
  }
  return { refits:B, se:{tvl:r3(stdDev(b1)),multiChain:r3(stdDev(b2))}, rankRanges:rH.map((h)=>[Math.max(1,Math.round(quantile(h,.05))),Math.min(preX.length,Math.round(quantile(h,.95)))]) };
}

function recomputeRowValuation(row,fp){
  const ltvl=Math.log(Math.max(1,row.tvl_usd)), mc=row.chains.length>=3?1:0, mom=row.change_7d!=null?Math.tanh(row.change_7d/35):0;
  let lp=fp.beta[0]+(fp.catAdj[row.category||'Other']||0);
  [ltvl,mc].forEach((v,j)=>{ lp+=fp.beta[j+1]*((v-fp.means[j])/fp.stds[j]); });
  const ifLaunchedUsd=Math.max(100_000,Math.round(Math.exp(lp))), om=fp.odds, st=om.catStats[row.category||'Other']||{t:0,n:0};
  const prC=(st.t+8*om.globalRate)/(st.n+8), catL=Math.log(prC/(1-prC)), ageY=row.age_days!=null?row.age_days/365:om.fillAgeY;
  const prob=(v)=>{ let z=om.fit.b[0]; v.forEach((x,j)=>{ z+=om.fit.b[j+1]*((x-om.fit.means[j])/om.fit.stds[j]); }); return sig(z); };
  const xB=[catL,ltvl,mom], pNow=prob([ageY,...xB]), pOld=Math.max(pNow,prob([om.maxAgeY,...xB])), odds=Math.max(.08,Math.min(.92,(pOld-pNow)/Math.max(.05,1-pNow)));
  return { ifLaunchedUsd, odds, impliedValueUsd:Math.max(25_000,Math.round(ifLaunchedUsd*odds)) };
}

function pickCheapestChain(chains){
  if(!chains||!chains.length) return { chain:'Ethereum', txGas:6.5 };
  return chains.reduce((b,c)=>{ const g=CHAIN_GAS_USD[c]??.2; return g<b.txGas?{chain:c,txGas:g}:b; },{chain:chains[0],txGas:CHAIN_GAS_USD[chains[0]]??.2});
}

function buildFarmSchedule(row,opts={}){
  const dropShare=opts.dropShare??.07, weeks=opts.weeks??12, p05Drop=opts.p05DropPct??-17, cat=row.category||'DeFi';
  const pr=pickCheapestChain(row.chains), alt=row.chains.length>1?(row.chains.find((c)=>c!==pr.chain)||row.chains[0]):null;
  const isTr=/^(Derivatives|Dexs|Prediction Market|Options|OTC Marketplace)$/.test(cat), isCr=/^(Lending|CDP|CDP Manager|Collateral Markets|RWA Lending)$/.test(cat);
  const raw=Math.max(1000,Math.min(25_000,row.tvl_usd*.0002)), dep=opts.deposit!=null?opts.deposit:(raw>=10_000?Math.round(raw/1000)*1000:Math.round(raw/500)*500);
  const tx=isTr?[1,0,1,0,3,8,0,0]:[1,0,1,0,2,6,0,0], mn=isTr?[10,5,10,10,15,90,60,10]:[10,5,10,10,15,65,60,10];
  const hrs=r2(mn.reduce((a,b)=>a+b,0)/60), brg=pr.chain==='Ethereum'?3.5:1, totF=r2(tx.reduce((a,b)=>a+b,0)*pr.txGas+brg);
  const sh=dep/(Math.max(1e6,row.tvl_usd)+dep), dEv=row.implied_value_usd*dropShare*sh, dIfL=row.if_launched_usd*dropShare*sh;
  const net=r2(dEv-totF), tb=r2(dep*.04*(weeks/52)), exTb=r2(net-tb), netH=r2(net/hrs);
  const beD=dEv>0?r2((totF/(row.implied_value_usd*sh))*100):99.9, beO=dIfL>0?r2((totF/dIfL)*100):99.9, exTvl=Math.round(row.tvl_usd*(1+p05Drop/100));
  const verdict=net>tb&&netH>=38&&row.token_odds_pct>=35?'FARM':net>0&&net>=tb*.45&&netH>=18?'MARGINAL':'SKIP';
  const isSkip=verdict==='SKIP'&&opts.deposit==null, lc=cat.toLowerCase();
  const skipWhy=net<=0?`$${totF.toFixed(2)} ${pr.chain} fees exceed $${Math.round(dEv)} drop (BE ${beD}%)`:`+$${Math.round(net)} net ($${Math.round(netH)}/hr) trails $${Math.round(tb)} T-bill by -$${Math.abs(Math.round(exTb))}`;
  const mk=(tag,action,cU,m)=>({tag,action,costUsd:cU,costLabel:cU>0?`$${cU.toFixed(2)}`:'free',mins:m,timeLabel:`${m}m`});
  const core=isCr?`Supply ${fmtUsd(dep)} USDC/ETH on ${row.name} (${pr.chain}) <35% LTV`:isTr?`Deposit ${fmtUsd(dep)} margin on ${row.name} (${pr.chain}) for weekly volume`:/curator|allocator|yield|basis/.test(lc)?`Deposit ${fmtUsd(dep)} into ${row.name}'s core vault on ${pr.chain} (no loop)`:/rwa|stablecoin/.test(lc)?`Mint & hold ${fmtUsd(dep)} of ${row.name}'s yield asset on ${pr.chain}`:`Provide ${fmtUsd(dep)} LP in ${row.name}'s main pool on ${pr.chain}`;
  const schedule=isSkip?[
    mk('SKIP',`Do not commit ${fmtUsd(dep)} on ${pr.chain}: ${skipWhy}.`,0,5),
    mk('VERIFY',`Bookmark ${row.name}'s official DefiLlama listing & docs; reject social DM links.`,0,5),
    mk('WATCH',`Track TVL dilution (${fmtUsd(row.tvl_usd)}, ${row.change_7d!=null?`${row.change_7d>=0?'+':''}${row.change_7d.toFixed(1)}%`:'n/a'} 7d); re-rate if drop >10% or L2 fees <$3.`,0,15),
    mk('BENCHMARK',`Keep ${fmtUsd(dep)} in 4% US T-bill (+$${Math.round(tb)}/12w risk-free) unless points boost share.`,r2(pr.txGas),10),
  ]:[
    mk('SETUP',`Dedicated wallet on ${pr.chain}; withdraw $${Math.max(5,Math.ceil(totF*1.5))} native gas.`,r2(brg+tx[0]*pr.txGas),mn[0]),
    mk('VERIFY',`Open ${row.name} via DefiLlama; verify router/vault contracts in official docs.`,0,mn[1]),
    mk('FUND',`Route ${fmtUsd(dep)} (${(sh*100).toFixed(3)}% of ${fmtUsd(row.tvl_usd)} TVL) direct to ${pr.chain}.`,r2(tx[2]*pr.txGas),mn[2]),
    mk('RISK',`Review audits, withdrawal queue & oracles; avoid leveraged loops.`,0,mn[3]),
    mk('CORE',`${core}; test with $100 first, then scale to ${fmtUsd(dep)}.`,r2(tx[4]*pr.txGas),mn[4]),
    mk('CADENCE',`Run ${tx[5]} spaced actions over ${weeks}w (${alt?`15% secondary on ${alt}`:'single-chain'}) for epoch history.`,r2(tx[5]*pr.txGas),mn[5]),
    mk('EXIT',`Weekly exit rule: withdraw if TVL < ${fmtUsd(exTvl)} (${p05Drop.toFixed(1)}% P05) or withdrawals pause.`,0,mn[6]),
    mk('RECORD',`Log tx hashes & USD basis for ${weeks}w; net ${net>=0?'+':'-'}$${Math.abs(Math.round(net))} (${exTb>=0?'+':'-'}$${Math.abs(Math.round(exTb))} vs T-bill, ${verdict}).`,0,mn[7]),
  ];
  const uF=isSkip?r2(pr.txGas):totF, uM=schedule.reduce((a,b)=>a+b.mins,0);
  return { verdict, is_skip_plan:isSkip, primary_chain:pr.chain, tx_gas_usd:pr.txGas, deposit_usd:dep, drop_share_pct:r2(dropShare*100), weeks, drop_ev_usd:r2(dEv), drop_ifl_usd:r2(dIfL), fees_usd:uF, full_fees_usd:totF, net_usd:net, tbill_usd:tb, excess_tbill_usd:exTb, net_per_hour:netH, be_drop_pct:beD, be_odds_pct:beO, exit_tvl_usd:exTvl, p05_drop_pct:p05Drop, total_mins:uM, est_hours:r2(uM/60), full_hours:hrs, schedule, steps:schedule.map((s)=>`[${s.tag}] ${s.action} Cost: ${s.costLabel}. Time: ${s.timeLabel}.`) };
}

root.MeridianModel = { EXCL_CATS, EXCL_CEX, EXCL_WORD, CHAIN_GAS_USD, VAL_SPECS, mean, median, quantile, stdDev, r2, r3, isExcludedProduct, hasRecordedToken, mulberry32, permuteArray, mapSectorKind, fmtUsd, fitHuberRidge, fitRidgeLogistic, computeCatEbMap, evaluateValuationSpec, fitLaunchOddsModel, runBootstrapRefits, recomputeRowValuation, buildFarmSchedule };
})(typeof globalThis !== 'undefined' ? globalThis : window);
