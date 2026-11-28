// Meridian Launch Radar v9 — Huber-Ridge Valuation, 4-Way Blind CV, Per-Kind Conformal, P90 Survival Odds & Costed Farm Engine.
(function initMeridianModel(root) {
'use strict';
const MAJOR_EVM_L2 = new Set(['Arbitrum','Base','Optimism','Polygon']), PLACEBO_SEEDS = [101,202,303,404,505], SECTOR_KINDS = ['Trading','Credit','Yield','RWA','Infra'];
const CHAIN_GAS_USD = Object.fromEntries('Ethereum:6.5,Tron:.9,Bitcoin:2.2,Arbitrum:.14,Base:.08,Optimism:.1,Solana:.01,Polygon:.04,Binance:.18,BSC:.18,Avalanche:.16,Sui:.02,Aptos:.02,Starknet:.12,Mantle:.06,Sonic:.03,Hyperliquid:.04,Hyperliquid L1:.04,Monad:.05,Ink:.08,Stellar:.01,Flare:.03,Bittensor:.15,Provenance:.1,Algorand:.01,Scroll:.12,Linea:.15,Berachain:.08,Plasma:.04,Mezo:.12,Pharos:.05,Plume Mainnet:.06,Arc:.05,CORE:.04,Babylon Genesis:.08,Ripple:.01,Noble:.02,BSquared:.08,Robinhood Chain:.06,RSK:.18,Canton:.05,RISE:.04'.split(',').map((s) => { const [k, v] = s.split(':'); return [k, +v]; }));
const f3 = (r) => [r.logTvl, r.isMultiChain, r.onEvmL2];
const VALUATION_SPECS = [
  ['flat','Flat median MCap/TVL','baseline',null,[],0],
  ['tvl','+ Size curve, ln(TVL)','kept',(r)=>[r.logTvl],[.5],0],
  ['mc','+ Multi-Chain (>=3 ch)','kept',(r)=>[r.logTvl,r.isMultiChain],[.5,12],0],
  ['l2','+ Major EVM L2','kept',f3,[.5,12,12],0],
  ['cat','+ Category EB (k=32)','selected',f3,[.5,12,12],32],
  ['c7','+ 7d TVL growth (tanh)','routed to odds',(r)=>[...f3(r),r.momentum],[.5,12,12,25],32],
  ['age','+ Untokened age, ln(d)','routed to odds',(r,fa)=>[...f3(r),r.logAge??fa],[.5,12,12,15],32],
  ['placebo','+ Placebo (5-perm noise)','rejected',(r,_,pl)=>[...f3(r),pl],[.5,12,12,3],32,true],
].map(([id,label,role,features,lambdas,catK,placebo])=>({id,label,role,features,lambdas,catK,placebo:!!placebo}));
const M = Math, sum = (a) => a.reduce((x, y) => x + y, 0), mean = (a) => (a.length ? sum(a) / a.length : 0);
const quantile = (a, q) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y), p = M.max(0, M.min(s.length - 1, q * (s.length - 1))), lo = M.floor(p), hi = M.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); };
const median = (a) => quantile(a, .5), stdDev = (a) => { const m = mean(a); return M.sqrt(mean(a.map((x) => (x - m) ** 2))); };
const round2 = (v) => +v.toFixed(2), round3 = (v) => +v.toFixed(3), sigmoid = (z) => 1 / (1 + M.exp(-M.max(-20, M.min(20, z))));
const zeroM = (p) => Array.from({ length: p }, () => new Array(p).fill(0)), sortDated = (a) => a.filter((r) => r.listedAt).sort((x, y) => x.listedAt.localeCompare(y.listedAt));
const linPred = (b, mn, sd, x) => { let s = b[0]; for (let j = 0; j < x.length; j++) s += b[j + 1] * ((x[j] - mn[j]) / sd[j]); return s; };
const hasRecordedToken = (p) => p.gecko_id !== null || p.symbol !== null || (p.mcap_usd !== null && p.mcap_usd > 0);
const isMajorEvmL2 = (ch) => (ch.some((c) => MAJOR_EVM_L2.has(c)) ? 1 : 0);
function rng(s) { s |= 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = M.imul(s ^ (s >>> 15), 1 | s); t = (t + M.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function permute(v, sd) { const o = v.slice(), r = rng(sd); for (let i = o.length - 1; i > 0; i--) { const j = M.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; }
const fmtUsd = (n) => { const a = M.abs(n), s = n < 0 ? '-' : ''; return a >= 1e9 ? `${s}$${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `${s}$${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `${s}$${a % 1e3 === 0 ? M.round(a / 1e3) : (a / 1e3).toFixed(1)}k` : `${s}$${M.round(a)}`; };
function stdX(Xr) {
  const d = Xr[0].length, mn = Array.from({ length: d }, (_, j) => mean(Xr.map((r) => r[j])));
  const sd = Array.from({ length: d }, (_, j) => M.sqrt(mean(Xr.map((r) => (r[j] - mn[j]) ** 2))) || 1);
  return { d, mn, sd, X: Xr.map((r) => [1, ...r.map((v, j) => (v - mn[j]) / sd[j])]) };
}
function solveLin(A, b) {
  const p = b.length, g = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < p; c++) {
    let pv = c; for (let r = c + 1; r < p; r++) if (M.abs(g[r][c]) > M.abs(g[pv][c])) pv = r;
    [g[c], g[pv]] = [g[pv], g[c]];
    const dg = M.abs(g[c][c]) > 1e-10 ? g[c][c] : 1e-10;
    for (let k = c; k <= p; k++) g[c][k] /= dg;
    for (let r = 0; r < p; r++) if (r !== c) { const f = g[r][c]; for (let k = c; k <= p; k++) g[r][k] -= f * g[c][k]; }
  }
  return g.map((r) => r[p]);
}
function fitHuberRidge(Xr, y, delta = .7, lambdas = [.5, 12, 12], iters = 30) {
  const { d, mn: means, sd: stds, X } = stdX(Xr), n = X.length, p = d + 1, w = new Float64Array(n).fill(1);
  let beta = new Array(p).fill(0);
  for (let it = 0; it < iters; it++) {
    const A = zeroM(p), rhs = new Array(p).fill(0);
    for (let i = 0; i < n; i++) { const wi = w[i], r = X[i]; for (let j = 0; j < p; j++) { rhs[j] += wi * r[j] * y[i]; for (let k = 0; k < p; k++) A[j][k] += wi * r[j] * r[k]; } }
    for (let j = 1; j < p; j++) A[j][j] += lambdas[j - 1] || 0;
    beta = solveLin(A, rhs);
    for (let i = 0; i < n; i++) { let pr = 0; for (let j = 0; j < p; j++) pr += X[i][j] * beta[j]; const ae = M.abs(y[i] - pr); w[i] = ae <= delta ? 1 : delta / ae; }
  }
  return { beta, means, stds, weights: Array.from(w), predict: (xr) => linPred(beta, means, stds, xr), decompose: (xr) => ({ intercept: beta[0], terms: xr.map((v, j) => beta[j + 1] * ((v - means[j]) / stds[j])) }) };
}
function fitRidgeLogistic(Xr, y, lambda = 6, iters = 16) {
  const { d, mn: means, sd: stds, X } = stdX(Xr), n = X.length, p = d + 1, beta = new Array(p).fill(0);
  for (let it = 0; it < iters; it++) {
    const H = zeroM(p), grad = new Array(p).fill(0);
    for (let i = 0; i < n; i++) {
      let z = 0; for (let j = 0; j < p; j++) z += X[i][j] * beta[j];
      const pr = sigmoid(z), wi = M.max(1e-4, pr * (1 - pr)), e = y[i] - pr;
      for (let j = 0; j < p; j++) { grad[j] += X[i][j] * e; for (let k = 0; k < p; k++) H[j][k] += wi * X[i][j] * X[i][k]; }
    }
    for (let j = 1; j < p; j++) { H[j][j] += lambda; grad[j] -= lambda * beta[j]; }
    const st = solveLin(H, grad); for (let j = 0; j < p; j++) beta[j] += st[j];
  }
  return { beta, means, stds, prob: (xr) => sigmoid(linPred(beta, means, stds, xr)) };
}
function computeCategoryEbOffsets(peers, fit, spec, fa) {
  const out = {}; if (!spec.catK) return out;
  const byC = new Map();
  for (const r of peers) { const rs = byC.get(r.category) || []; rs.push(r.y - fit.predict(spec.features(r, fa, 0))); byC.set(r.category, rs); }
  for (const [c, rs] of byC.entries()) out[c] = (rs.length / (rs.length + spec.catK)) * median(rs);
  return out;
}
function calibrateConformal(looR, wfR) {
  const qs = (a) => ({ p10:quantile(a,.1), p25:quantile(a,.25), p75:quantile(a,.75), p90:quantile(a,.9) }), global = qs(looR.map((r) => r.err)), byKind = {};
  for (const kd of SECTOR_KINDS) {
    const ke = looR.filter((r) => r.kind === kd).map((r) => r.err), w = ke.length / (ke.length + 10), lq = qs(ke);
    byKind[kd] = { n: ke.length };
    for (const k of ['p10','p25','p75','p90']) byKind[kd][k] = round3(w * lq[k] + (1 - w) * global[k]);
  }
  const cov = (a, k1, k2) => M.round((a.filter((r) => r.err >= byKind[r.kind][k1] && r.err <= byKind[r.kind][k2]).length / M.max(1, a.length)) * 100);
  const w3 = (a) => M.round((a.filter((r) => M.abs(r.err) <= M.log(3)).length / M.max(1, a.length)) * 100);
  return { global, byKind, coverage: { looWithin3x:w3(looR), wfWithin3x:w3(wfR), looIn50:cov(looR,'p25','p75'), wfIn50:cov(wfR,'p25','p75'), looIn80:cov(looR,'p10','p90'), wfIn80:cov(wfR,'p10','p90') } };
}
function evaluateFourWayCV(peers, spec) {
  const dated = sortDated(peers), cut = M.floor(dated.length * .5);
  const runPass = (sd) => {
    const pPl = spec.placebo ? permute(peers.map((r) => r.momentum), sd) : peers.map(() => 0), dPl = spec.placebo ? permute(dated.map((r) => r.momentum), sd + 99) : dated.map(() => 0);
    const pred = (tr, tP, te, eP) => {
      if (!spec.features) return te.logTvl + median(tr.map((r) => r.y - r.logTvl));
      const fa = median(tr.filter((r) => r.logAge !== null).map((r) => r.logAge)) || M.log(500);
      const fit = fitHuberRidge(tr.map((r, i) => spec.features(r, fa, tP[i])), tr.map((r) => r.y), .7, spec.lambdas, 22);
      const cr = spec.catK > 0 ? tr.filter((r) => r.category === te.category).map((r) => r.y - fit.predict(spec.features(r, fa, 0))) : [];
      return fit.predict(spec.features(te, fa, eP)) + (cr.length ? (cr.length / (cr.length + spec.catK)) * median(cr) : 0);
    };
    const looPreds = [], looR = [], wfR = [], fE = [], kE = [];
    for (let i = 0; i < peers.length; i++) { const pr = pred(peers.filter((_, j) => j !== i), pPl.filter((_, j) => j !== i), peers[i], pPl[i]); looPreds.push(pr); looR.push({ kind:peers[i].kind, err:peers[i].y - pr }); }
    for (let i = cut; i < dated.length; i++) wfR.push({ kind:dated[i].kind, err:dated[i].y - pred(dated.slice(0, i), dPl.slice(0, i), dated[i], dPl[i]) });
    const split = (gs, m, dst) => { for (const g of gs) { const tr = [], tP = []; peers.forEach((r, i) => { if (!m(r, i, g)) { tr.push(r); tP.push(pPl[i]); } }); peers.forEach((r, i) => { if (m(r, i, g)) dst.push(r.y - pred(tr, tP, r, pPl[i])); }); } };
    split([0,1,2,3,4,5,6,7,8,9], (_, i, f) => i % 10 === f, fE); split(SECTOR_KINDS, (r, _, k) => r.kind === k, kE);
    return { looPreds, looR, wfR, fE, kE };
  };
  const runs = (spec.placebo ? PLACEBO_SEEDS : [0]).map(runPass), u0 = runs[0], ex = (k) => (u) => u[k].map((x) => x.err);
  const mae = (fn) => round3(mean(runs.map((u) => mean(fn(u).map(M.abs))))), mul = (fn) => round2(mean(runs.map((u) => M.exp(median(fn(u).map(M.abs))))));
  return { id:spec.id, label:spec.label, role:spec.role, placebo:spec.placebo, wfN:u0.wfR.length, looPreds:u0.looPreds, conformal:calibrateConformal(u0.looR,u0.wfR), looMae:mae(ex('looR')), looMult:mul(ex('looR')), wfMae:mae(ex('wfR')), wfMult:mul(ex('wfR')), k10Mae:mae((u)=>u.fE), k10Mult:mul((u)=>u.fE), lokoMae:mae((u)=>u.kE), lokoMult:mul((u)=>u.kE) };
}
function buildOddsEval(row, om) {
  const cat = row.category || 'Other', st = om.catStats[cat] || { tok:0, n:0 }, prC = (st.tok + 8 * om.globalRate) / (st.n + 8);
  const catL = M.log(prC / (1 - prC)), ltvl = M.log(M.max(1, row.tvl_usd)), mom = row.change_7d !== null ? M.tanh(row.change_7d / 35) : 0;
  const evalP = (a) => sigmoid(linPred(om.fit.beta, om.fit.means, om.fit.stds, [a, catL, ltvl, mom])), pH = evalP(om.horizonAgeY);
  const ageY = row.age_days != null ? row.age_days / 365 : om.fillAgeY, pN = evalP(ageY);
  const oddsAt = (a) => { const p = evalP(a); return M.max(.08, M.min(.92, (M.max(p, pH) - p) / M.max(.05, 1 - p))); };
  return { maxAge:om.horizonAgeY, curAge:M.min(om.horizonAgeY, ageY), oddsAt, odds:oddsAt(ageY), pNowPct:M.round(pN*100), pHorizonPct:M.round(M.max(pN,pH)*100), catSample:`${st.tok}/${st.n}`, horizonY:round2(om.horizonAgeY) };
}
function fitSurvivalLaunchOdds(cleanPs, asOfMs) {
  const rows = cleanPs.slice().sort((a, b) => a.slug.localeCompare(b.slug)).map((p) => ({ y:hasRecordedToken(p)?1:0, cat:p.category||'Other', listedAt:p.listed_at, ageY:p.listed_at?M.max(14,(asOfMs-Date.parse(`${p.listed_at}T00:00:00Z`))/86_400_000)/365:null, logTvl:M.log(M.max(1,p.tvl_usd)), momentum:p.change_7d!==null?M.tanh(p.change_7d/35):0, logCh:M.log(M.max(1,p.chains.length)) }));
  const buildCL = (sub) => { const gR = mean(sub.map((r) => r.y)), m = new Map(); for (const r of sub) { const s = m.get(r.cat) || { tok:0, n:0 }; s.n++; s.tok += r.y; m.set(r.cat, s); } return { gR, m, fn:(c)=>{ const s=m.get(c)||{tok:0,n:0}, pr=(s.tok+8*gR)/(s.n+8); return M.log(pr/(1-pr)); } }; };
  const f4 = (r, fa, cl) => [r.ageY ?? fa, cl(r.cat), r.logTvl, r.momentum];
  const specs = [
    ['base','Peer base rate','baseline',null], ['age','+ Age, years listed','kept',(r,fa)=>[r.ageY??fa]],
    ['cat','+ Category EB logit','kept',(r,fa,cl)=>[r.ageY??fa,cl(r.cat)]], ['tvl','+ Size curve, ln(TVL)','kept',(r,fa,cl)=>[r.ageY??fa,cl(r.cat),r.logTvl]],
    ['c7','+ 7d TVL growth (tanh)','selected',f4], ['ch','+ Chain count, ln(ch)','dropped',(r,fa,cl)=>[...f4(r,fa,cl),r.logCh]],
    ['pl','+ Placebo (5-perm)','rejected',(r,fa,cl,pl)=>[...f4(r,fa,cl),pl],true],
  ].map(([id,label,role,fn,placebo])=>({id,label,role,fn,placebo:!!placebo}));
  const dated = sortDated(rows), cut = M.floor(dated.length * .5);
  const evalS = (tr, tP, te, eP, sp) => {
    const { gR, fn: cl } = buildCL(tr), fa = median(tr.filter((r) => r.ageY !== null).map((r) => r.ageY)) || 1.5;
    const fit = sp.fn ? fitRidgeLogistic(tr.map((r, i) => sp.fn(r, fa, cl, tP[i])), tr.map((r) => r.y), 6, 13) : null;
    let br = 0, ac = 0; te.forEach((r, i) => { const pr = fit ? fit.prob(sp.fn(r, fa, cl, eP[i])) : gR; br += (r.y - pr) ** 2; if ((pr >= .5 ? 1 : 0) === r.y) ac++; });
    return [br, ac, te.length];
  };
  const ablation = specs.map((sp) => {
    const seeds = sp.placebo ? PLACEBO_SEEDS : [0], k = seeds.length; let s1 = 0, a1 = 0, sw = 0, aw = 0;
    for (const sd of seeds) {
      const pR = sp.placebo ? permute(rows.map((r) => r.momentum), sd) : rows.map(() => 0), pD = sp.placebo ? permute(dated.map((r) => r.momentum), sd + 99) : dated.map(() => 0);
      let b1 = 0, c1 = 0, bw = 0, cw = 0, nw = 0;
      for (let f = 0; f < 10; f++) { const tr = [], te = [], tP = [], eP = []; rows.forEach((r, i) => { (i % 10 === f ? (te.push(r), eP) : (tr.push(r), tP)).push(pR[i]); }); const [b, c] = evalS(tr, tP, te, eP, sp); b1 += b; c1 += c; }
      for (let i = cut; i < dated.length; i += 4) { const [b, c, n] = evalS(dated.slice(0, i), pD.slice(0, i), dated.slice(i, i + 4), pD.slice(i, i + 4), sp); bw += b; cw += c; nw += n; }
      s1 += b1 / rows.length; a1 += c1 / rows.length; sw += bw / M.max(1, nw); aw += cw / M.max(1, nw);
    }
    return { id:sp.id, label:sp.label, role:sp.role, selected:sp.role==='selected', b10:+(s1/k).toFixed(4), acc10:M.round((a1/k)*100), bwf:+(sw/k).toFixed(4), accWf:M.round((aw/k)*100) };
  });
  const { gR: globalRate, m: catMap, fn: cl } = buildCL(rows), ages = rows.filter((r) => r.ageY !== null).map((r) => r.ageY);
  const fillAgeY = median(ages) || 1.5, horizonAgeY = quantile(ages, .9);
  const full = fitRidgeLogistic(rows.map((r) => f4(r, fillAgeY, cl)), rows.map((r) => r.y), 6, 18);
  const om = { globalRate, fillAgeY, horizonAgeY, catStats:Object.fromEntries(catMap), fit:{ beta:full.beta, means:full.means, stds:full.stds } };
  const estimateOdds = (p, ageD) => { const e = buildOddsEval({ ...p, age_days: ageD }, om); return { odds:e.odds, pNowPct:e.pNowPct, pHorizonPct:e.pHorizonPct, catSample:e.catSample, horizonY:e.horizonY }; };
  return { nClean:rows.length, tokCount:rows.filter((r) => r.y === 1).length, ...om, ablation, estimateOdds };
}
function runBootstrapRefits(peers, preX, preCats, preOdds, spec, refits = 200) {
  const rand = rng(20261114), n = peers.length, b1 = [], b2 = [], b3 = [], rH = preX.map(() => []);
  for (let b = 0; b < refits; b++) {
    const s = Array.from({ length: n }, () => peers[M.floor(rand() * n)]), fb = fitHuberRidge(s.map(f3), s.map((r) => r.y), .7, spec.lambdas, 14), cM = computeCategoryEbOffsets(s, fb, spec, 0);
    b1.push(fb.beta[1]); b2.push(fb.beta[2]); b3.push(fb.beta[3]);
    preX.map((xr, i) => ({ i, ev: M.exp(fb.predict(xr) + (cM[preCats[i]] || 0)) * preOdds[i] })).sort((a, c) => c.ev - a.ev).forEach((o, rk) => rH[o.i].push(rk + 1));
  }
  return { refits, se:{ tvl:round3(stdDev(b1)), multiChain:round3(stdDev(b2)), l2:round3(stdDev(b3)) }, rankRanges:rH.map((h) => [M.max(1, M.round(quantile(h, .05))), M.min(preX.length, M.round(quantile(h, .95)))]) };
}
function recomputeProtocolValue(row, fp) {
  const x = [M.log(M.max(1, row.tvl_usd)), row.chains.length >= 3 ? 1 : 0, isMajorEvmL2(row.chains)];
  const ifLaunchedUsd = M.max(100_000, M.round(M.exp(linPred(fp.beta, fp.means, fp.stds, x) + (fp.catAdj[row.category || 'Other'] || 0))));
  const odds = buildOddsEval(row, fp.odds).odds;
  return { ifLaunchedUsd, odds, impliedValueUsd: M.max(25_000, M.round(ifLaunchedUsd * odds)) };
}
function pickChain(ch) { return !ch || !ch.length ? { chain:'Ethereum', txGas:6.5 } : ch.reduce((b, c) => { const g = CHAIN_GAS_USD[c] ?? .15; return g < b.txGas ? { chain:c, txGas:g } : b; }, { chain:ch[0], txGas:CHAIN_GAS_USD[ch[0]] ?? .15 }); }
function buildCostedFarmPlan(row, opts = {}) {
  const ds = opts.dropShare ?? .07, wks = opts.weeks ?? 12, p05 = opts.p05DropPct ?? -17, cat = row.category || 'DeFi', pr = pickChain(row.chains), alt = row.chains.length > 1 ? (row.chains.find((c) => c !== pr.chain) || row.chains[0]) : null;
  const isTr = /^(Derivatives|Dexs|Prediction Market|Options|OTC Marketplace)$/.test(cat), isCr = /^(Lending|CDP|CDP Manager|Collateral Markets|RWA Lending)$/.test(cat);
  const raw = M.max(1000, M.min(15_000, row.tvl_usd * .00025)), dep = opts.deposit != null ? opts.deposit : (raw >= 10_000 ? M.round(raw / 1000) * 1000 : M.round(raw / 500) * 500);
  const tx = isTr ? [1,0,1,0,3,8,1,0] : [1,0,1,0,2,6,1,0], mn = isTr ? [10,5,10,10,15,75,45,10] : [10,5,10,10,15,60,45,10];
  const brg = pr.chain === 'Ethereum' ? 3.5 : 1, totF = round2(sum(tx) * pr.txGas + brg), totM = sum(mn), hrs = round2(totM / 60);
  const sh = dep / (M.max(1e6, row.tvl_usd) + dep), dEv = row.implied_value_usd * ds * sh, dIfL = row.if_launched_usd * ds * sh;
  const net = round2(dEv - totF), tb = round2(dep * .04 * (wks / 52)), exTb = round2(net - tb), netH = round2(net / hrs);
  const beD = dEv > 0 ? round2(((totF + tb) / (row.implied_value_usd * sh)) * 100) : 99.9, beO = dIfL > 0 ? round2(((totF + tb) / dIfL) * 100) : 99.9, exTvl = M.round(row.tvl_usd * (1 + p05 / 100));
  const verdict = net > tb && netH >= 25 && row.token_odds_pct >= 35 ? 'FARM' : net > 0 && netH >= 10 ? 'THIN' : 'SKIP', lc = cat.toLowerCase(), uD = fmtUsd(dep), nm = row.name, ch = pr.chain;
  const core = isCr ? `Supply ${uD} USDC/ETH on ${nm} (${ch}) <35% LTV` : isTr ? `Deposit ${uD} margin on ${nm} (${ch}) for organic weekly volume` : /curator|allocator|yield|basis/.test(lc) ? `Deposit ${uD} in ${nm} core vault on ${ch} (no loop)` : /rwa|stablecoin/.test(lc) ? `Mint & hold ${uD} ${nm} yield asset on ${ch}` : `Provide ${uD} LP in ${nm} main pool on ${ch}`;
  const mk = (tag, action, cU, m) => ({ tag, action, costUsd:round2(cU), costLabel:cU > 0 ? `$${cU.toFixed(2)}` : 'free', mins:m, timeLabel:`${m}m` });
  const schedule = [
    mk('SETUP', `Dedicated wallet on ${ch}; fund $${M.max(5, M.ceil(totF * 1.5))} native gas.`, brg + tx[0] * pr.txGas, mn[0]),
    mk('VERIFY', `Open ${nm} via DefiLlama; verify contracts & audits in official docs.`, 0, mn[1]),
    mk('FUND', `Route ${uD} (${(sh * 100).toFixed(4)}% of ${fmtUsd(row.tvl_usd)} TVL) to ${ch}.`, tx[2] * pr.txGas, mn[2]),
    mk('GATE', `${verdict} hurdle: clears 4% T-bill ($${M.round(tb)}) above ${beD}% drop (${row.token_odds_pct}% odds).`, 0, mn[3]),
    mk('CORE', `${core}; test $100 first, then scale to ${uD}.`, tx[4] * pr.txGas, mn[4]),
    mk('CADENCE', `Run ${tx[5]} spaced epochs over ${wks}w${alt ? ` (15% on ${alt})` : ' (single-chain)'}.`, tx[5] * pr.txGas, mn[5]),
    mk('EXIT', `Monitor weekly: withdraw if TVL < ${fmtUsd(exTvl)} (${p05.toFixed(1)}% P05) or queue pauses.`, tx[6] * pr.txGas, mn[6]),
    mk('LOG', `Archive tx hashes & basis (${wks}w): net ${net >= 0 ? '+' : '-'}$${M.abs(M.round(net))} (${exTb >= 0 ? '+' : '-'}$${M.abs(M.round(exTb))} vs T-bill).`, 0, mn[7]),
  ];
  return { verdict, primary_chain:ch, tx_gas_usd:pr.txGas, deposit_usd:dep, drop_share_pct:round2(ds*100), weeks:wks, drop_ev_usd:round2(dEv), drop_ifl_usd:round2(dIfL), fees_usd:totF, net_usd:net, tbill_usd:tb, excess_tbill_usd:exTb, net_per_hour:netH, be_drop_pct:beD, be_odds_pct:beO, exit_tvl_usd:exTvl, p05_drop_pct:p05, total_mins:totM, est_hours:hrs, schedule, steps:schedule.map((s)=>`[${s.tag}] ${s.action} Cost: ${s.costLabel}. Time: ${s.timeLabel}.`) };
}
root.MeridianModel = { CHAIN_GAS_USD, VALUATION_SPECS, SECTOR_KINDS, mean, median, quantile, stdDev, round2, round3, sigmoid, hasRecordedToken, isMajorEvmL2, fmtUsd, fitHuberRidge, fitRidgeLogistic, computeCategoryEbOffsets, evaluateFourWayCV, fitSurvivalLaunchOdds, runBootstrapRefits, buildOddsEval, recomputeProtocolValue, buildCostedFarmPlan };
})(typeof globalThis !== 'undefined' ? globalThis : window);
