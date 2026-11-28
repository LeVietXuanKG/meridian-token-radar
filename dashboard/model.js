// Meridian Launch Radar v10 — Unified Valuation, 4-Way Blind CV, Survival Odds & Farm Engine.
// Runs verbatim in Node 22 (main.ts -> board.json & data.js) and in the browser ($0 drift).
(function initMeridianModel(root) {
'use strict';

const { abs, ceil, exp, floor, log, max, min, round, sqrt, tanh } = Math;
const EXCLUDED_CATEGORIES = new Set(['Bridge','Canonical Bridge','Cross Chain Bridge','Liquid Staking','Liquid Restaking','Restaked BTC','Anchor BTC','CEX']);
const EXCHANGE_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const DERIVATIVE_RE = /\b(wrapped|staked|staking|bridged)\b/i;
const VERSION_RE = /\s+(v\d+(\.\d+)?|\d+\.\d+)$/i;
const GENERIC_PRE = new Set('meta,open,core,omni,base,zero,true,real,next,blue,gold,star,coin,hash,safe,prime,hyper,super,multi,alpha,delta,sigma,block,chain,yield,stake,vault,fluid,clear,smart,cross,first,light,spark,noble'.split(','));
const SEEDS = [101, 202, 303, 404, 505];

const CHAIN_GAS_USD = Object.fromEntries(
  'Ethereum:6.5,Bitcoin:2.2,Tron:.9,Binance:.18,BSC:.18,RSK:.18,Avalanche:.16,Bittensor:.15,Linea:.15,Arbitrum:.14,Starknet:.12,Scroll:.12,Mezo:.12,Optimism:.1,Provenance:.1,Base:.08,Ink:.08,Berachain:.08,Babylon Genesis:.08,BSquared:.08,Mantle:.06,Plume Mainnet:.06,Robinhood Chain:.06,Monad:.05,Pharos:.05,Arc:.05,Canton:.05,Polygon:.04,Hyperliquid:.04,Hyperliquid L1:.04,Plasma:.04,CORE:.04,RISE:.04,Sonic:.03,Flare:.03,Sui:.02,Aptos:.02,Noble:.02,Solana:.01,Stellar:.01,Algorand:.01,Ripple:.01'
    .split(',').map((s) => { const [k, v] = s.split(':'); return [k, +v]; }));

const VALUATION_SPECS = [
  { id:'flat', label:'Flat median MCap/TVL', role:'baseline', fn:null, lam:[], catK:0 },
  { id:'tvl', label:'+ Size curve, ln(TVL)', role:'kept', fn:(r)=>[r.logTvl], lam:[.5], catK:0 },
  { id:'mc', label:'+ Multi-Chain (>=3 ch)', role:'kept', fn:(r)=>[r.logTvl,r.isMultiChain], lam:[.5,10], catK:0 },
  { id:'cat', label:'+ Category EB (k=24)', role:'selected', fn:(r)=>[r.logTvl,r.isMultiChain], lam:[.5,10], catK:24 },
  { id:'c7', label:'+ 7d TVL growth (tanh)', role:'routed to odds', fn:(r)=>[r.logTvl,r.isMultiChain,r.momentum], lam:[.5,10,25], catK:24 },
  { id:'age', label:'+ Untokened age, ln(d)', role:'routed to odds', fn:(r,fa)=>[r.logTvl,r.isMultiChain,r.logAge??fa], lam:[.5,10,15], catK:24 },
  { id:'placebo', label:'+ Placebo (5-perm noise)', role:'rejected', fn:(r,_,pl)=>[r.logTvl,r.isMultiChain,pl], lam:[.5,10,3], catK:24, placebo:true },
];

// --- Math & Utility Helpers ---
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const round2 = (v) => +v.toFixed(2), round3 = (v) => +v.toFixed(3);
const sig = (z) => 1 / (1 + exp(-max(-20, min(20, z))));
const zeros = (p) => Array.from({ length: p }, () => new Array(p).fill(0));
const quantile = (a, q) => {
  if (!a.length) return 0;
  const s = a.slice().sort((x, y) => x - y), p = max(0, min(s.length - 1, q * (s.length - 1))), lo = floor(p), hi = ceil(p);
  return s[lo] + (s[hi] - s[lo]) * (p - lo);
};
const median = (a) => quantile(a, .5);
const stdDev = (a) => { const m = mean(a); return sqrt(mean(a.map((v) => (v - m) ** 2))); };
const rng = (s) => { s |= 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const permute = (a, seed) => { const o = a.slice(), r = rng(seed); for (let i = o.length - 1; i > 0; i--) { const j = floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
const byDate = (a) => a.filter((r) => r.listedAt).sort((x, y) => x.listedAt.localeCompare(y.listedAt));
const splitMask = (items, pl, fn) => { const tr = [], trP = [], te = [], teP = []; items.forEach((x, i) => (fn(x, i) ? (te.push(x), teP) : (tr.push(x), trP)).push(pl[i])); return { tr, trP, te, teP }; };
const fmtUsd = (v) => { const a = abs(v), sg = v < 0 ? '-' : ''; return a >= 1e9 ? `${sg}$${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `${sg}$${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `${sg}$${a % 1e3 === 0 ? round(a / 1e3) : (a / 1e3).toFixed(1)}k` : `${sg}$${round(a)}`; };

// --- Protocol Separation & Anti-Leakage Rules ---
const hasRecordedToken = (p) => p.gecko_id !== null || p.symbol !== null || (p.mcap_usd !== null && p.mcap_usd > 0);
const isExcludedProduct = (p) => EXCLUDED_CATEGORIES.has(p.category || '') || EXCHANGE_RE.test(p.name) || DERIVATIVE_RE.test(p.name) || VERSION_RE.test(p.name);
const mapSectorKind = (c) => (/^(Dexs|Derivatives|Prediction Market|Options|Synthetics|Launchpad|OTC Marketplace)$/.test(c) ? 'Trading'
  : /^(Lending|CDP|CDP Manager|Collateral Markets|Uncollateralized Lending|RWA Lending)$/.test(c) ? 'Credit'
  : /^(Yield|Yield Aggregator|Risk Curators|Onchain Capital Allocator|Basis Trading|Restaking|Liquidity Manager|Leveraged Farming|Farm)$/.test(c) ? 'Yield'
  : /^(RWA|Stablecoin Wrapper|CeDeFi)$/.test(c) ? 'RWA' : /^(Chain|Payments|Staking Pool)$/.test(c) ? 'Staking' : 'Infra');

function classifyProtocolUniverse(snap) {
  const watchlistSet = new Set(snap.watchlist), pmap = new Map();
  for (const p of snap.protocols) {
    if (!hasRecordedToken(p)) continue;
    const pre = p.slug.split('-')[0];
    if (pre.length >= 4 && !GENERIC_PRE.has(pre) && !pmap.has(pre)) pmap.set(pre, p.slug);
  }
  const preToken = [], traded = [], excluded = [];
  for (const p of snap.protocols) {
    if (hasRecordedToken(p)) { traded.push(p); continue; }
    const parts = p.slug.split('-'), sib = !watchlistSet.has(p.slug) && parts.length >= 2 && pmap.get(parts[0]) !== p.slug ? pmap.get(parts[0]) || null : null;
    if (!watchlistSet.has(p.slug) && (isExcludedProduct(p) || sib)) {
      const c = p.category || '';
      const reason = sib ? `Traded sibling (${sib})` : c === 'CEX' || EXCHANGE_RE.test(p.name) ? 'Exchange / CEX'
        : c.includes('Bridge') ? 'Bridge / Cross-chain' : c.includes('Staking') || c.includes('Restaked') || c === 'Anchor BTC' ? 'Staked / BTC wrapper'
        : DERIVATIVE_RE.test(p.name) ? 'Wrapped / staked product' : 'Versioned fork';
      excluded.push({ protocol: p, reason });
    } else preToken.push(p);
  }
  return { watchlistSet, preToken, traded, excluded };
}

// --- Standardized Huber-Ridge & Ridge Logistic Regressions ---
function standardize(m) {
  const d = m[0].length, means = Array.from({ length: d }, (_, j) => mean(m.map((r) => r[j])));
  const stds = Array.from({ length: d }, (_, j) => sqrt(mean(m.map((r) => (r[j] - means[j]) ** 2))) || 1);
  return { means, stds, X: m.map((r) => [1, ...r.map((v, j) => (v - means[j]) / stds[j])]) };
}
function solveLin(A, b) {
  const p = b.length, g = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < p; c++) {
    let pv = c; for (let r = c + 1; r < p; r++) if (abs(g[r][c]) > abs(g[pv][c])) pv = r;
    [g[c], g[pv]] = [g[pv], g[c]];
    const d = abs(g[c][c]) > 1e-10 ? g[c][c] : 1e-10;
    for (let k = c; k <= p; k++) g[c][k] /= d;
    for (let r = 0; r < p; r++) if (r !== c) { const f = g[r][c]; for (let k = c; k <= p; k++) g[r][k] -= f * g[c][k]; }
  }
  return g.map((r) => r[p]);
}
const evalLin = (beta, means, stds, raw) => { let s = beta[0]; for (let j = 0; j < raw.length; j++) s += beta[j + 1] * ((raw[j] - means[j]) / stds[j]); return s; };

function weightedSolve(X, w, rhs, lams, penBeta) {
  const n = X.length, p = X[0].length, A = zeros(p), b = new Array(p).fill(0);
  for (let i = 0; i < n; i++) for (let j = 0; j < p; j++) {
    b[j] += rhs[i] * X[i][j];
    for (let k = 0; k < p; k++) A[j][k] += w[i] * X[i][j] * X[i][k];
  }
  for (let j = 1; j < p; j++) { const l = Array.isArray(lams) ? (lams[j - 1] ?? 1) : lams; A[j][j] += l; if (penBeta) b[j] -= l * penBeta[j]; }
  return solveLin(A, b);
}

function fitHuberRidge(feats, y, delta = .5, lams = [.5, 10], iters = 30) {
  const { means, stds, X } = standardize(feats), n = X.length, p = X[0].length, w = new Float64Array(n).fill(1);
  let beta = new Array(p).fill(0);
  for (let it = 0; it < iters; it++) {
    beta = weightedSolve(X, w, y.map((v, i) => w[i] * v), lams, null);
    for (let i = 0; i < n; i++) { let pr = 0; for (let j = 0; j < p; j++) pr += X[i][j] * beta[j]; const e = abs(y[i] - pr); w[i] = e <= delta ? 1 : delta / e; }
  }
  return { beta, means, stds, weights: Array.from(w), predict: (raw) => evalLin(beta, means, stds, raw), decompose: (raw) => ({ intercept: beta[0], terms: raw.map((v, j) => beta[j + 1] * ((v - means[j]) / stds[j])) }) };
}

function fitRidgeLogistic(feats, y, lam = 6, iters = 16) {
  const { means, stds, X } = standardize(feats), n = X.length, p = X[0].length, beta = new Array(p).fill(0);
  for (let it = 0; it < iters; it++) {
    const w = new Float64Array(n), err = new Float64Array(n);
    for (let i = 0; i < n; i++) { let z = 0; for (let j = 0; j < p; j++) z += X[i][j] * beta[j]; const pr = sig(z); w[i] = max(1e-4, pr * (1 - pr)); err[i] = y[i] - pr; }
    const st = weightedSolve(X, w, err, lam, beta); for (let j = 0; j < p; j++) beta[j] += st[j];
  }
  return { beta, means, stds, prob: (raw) => sig(evalLin(beta, means, stds, raw)) };
}

// --- Valuation 4-Way Blind CV & Placebo Testing ---
function computeCategoryEbMap(peers, fit, spec, fa) {
  const map = {}; if (!spec.catK) return map;
  const grp = new Map();
  for (const p of peers) { const a = grp.get(p.category) || []; a.push(p.y - fit.predict(spec.fn(p, fa, 0))); grp.set(p.category, a); }
  for (const [c, res] of grp) map[c] = (res.length / (res.length + spec.catK)) * median(res);
  return map;
}

function evaluateValuationSpec(peers, spec) {
  const dated = byDate(peers), wfCut = floor(dated.length * .5), seeds = spec.placebo ? SEEDS : [0];
  const pred = (tr, trP, te, teP) => {
    if (!spec.fn) return te.logTvl + median(tr.map((r) => r.y - r.logTvl));
    const fa = median(tr.filter((r) => r.logAge !== null).map((r) => r.logAge)) || log(480);
    const fit = fitHuberRidge(tr.map((r, i) => spec.fn(r, fa, trP[i])), tr.map((r) => r.y), .5, spec.lam, 24);
    let pr = fit.predict(spec.fn(te, fa, teP));
    if (spec.catK > 0) { const res = tr.filter((r) => r.category === te.category).map((r) => r.y - fit.predict(spec.fn(r, fa, 0))); if (res.length) pr += (res.length / (res.length + spec.catK)) * median(res); }
    return pr;
  };
  const runs = seeds.map((seed) => {
    const aP = spec.placebo ? permute(peers.map((r) => r.momentum), seed) : peers.map(() => 0), dP = spec.placebo ? permute(dated.map((r) => r.momentum), seed + 99) : dated.map(() => 0);
    const looPreds = [], loo = [], wf = [], f10 = [], loco = [];
    peers.forEach((p, i) => { const pr = pred(peers.filter((_, j) => j !== i), aP.filter((_, j) => j !== i), p, aP[i]); looPreds.push(pr); loo.push(p.y - pr); });
    for (let i = wfCut; i < dated.length; i++) wf.push(dated[i].y - pred(dated.slice(0, i), dP.slice(0, i), dated[i], dP[i]));
    for (let f = 0; f < 10; f++) { const s = splitMask(peers, aP, (_, i) => i % 10 === f); s.te.forEach((r, k) => f10.push(r.y - pred(s.tr, s.trP, r, s.teP[k]))); }
    for (const c of new Set(peers.map((r) => r.category))) { const s = splitMask(peers, aP, (r) => r.category === c); if (s.tr.length >= 12) s.te.forEach((r, k) => loco.push(r.y - pred(s.tr, s.trP, r, s.teP[k]))); }
    return { looPreds, loo, wf, f10, loco };
  });
  const u0 = runs[0], bands = { p10: quantile(u0.loo, .1), p25: quantile(u0.loo, .25), p75: quantile(u0.loo, .75), p90: quantile(u0.loo, .9) };
  const pct = (a, fn) => round((a.filter(fn).length / max(1, a.length)) * 100);
  const mae = (k) => round3(mean(runs.map((u) => mean(u[k].map(abs))))), mul = (k) => round2(mean(runs.map((u) => exp(median(u[k].map(abs))))));
  return { id: spec.id, label: spec.label, role: spec.role, placebo: Boolean(spec.placebo), wfN: u0.wf.length, looPreds: u0.looPreds, bands, looMae: mae('loo'), looMult: mul('loo'), wfMae: mae('wf'), wfMult: mul('wf'), f10Mae: mae('f10'), locoMae: mae('loco'), calib: { wfWithin3x: pct(u0.wf, (e) => abs(e) <= log(3)), wfIn50: pct(u0.wf, (e) => e >= bands.p25 && e <= bands.p75), wfIn80: pct(u0.wf, (e) => e >= bands.p10 && e <= bands.p90) } };
}

// --- Monotone Survival Launch-Odds Engine (Undated = Empirical Legacy P90) ---
function fitSurvivalOddsModel(cleanAll, asOfMs) {
  const rows = cleanAll.slice().sort((a,b) => a.slug.localeCompare(b.slug)).map((p) => ({
    y: hasRecordedToken(p) ? 1 : 0, cat: p.category || 'Other', listedAt: p.listed_at,
    ageY: p.listed_at ? max(14, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 864e5) / 365 : null,
    logTvl: log(max(1, p.tvl_usd)), mom: p.change_7d !== null ? tanh(p.change_7d / 35) : 0, logCh: log(max(1, p.chains.length)),
  }));
  const catPrior = (sub) => {
    const gr = mean(sub.map((r) => r.y)), counts = new Map();
    for (const r of sub) { const s = counts.get(r.cat) || { tok:0, n:0 }; s.n++; s.tok += r.y; counts.set(r.cat, s); }
    return { gr, counts, logit: (c) => { const s = counts.get(c) || { tok:0, n:0 }, pr = (s.tok + 8*gr) / (s.n + 8); return log(pr / (1 - pr)); } };
  };
  const dated = byDate(rows), wfCut = floor(dated.length * .5);
  const vec = (r, leg, cl, pl, cols) => cols.map((k) => (k === 'a' ? (r.ageY ?? leg) : k === 'c' ? cl(r.cat) : k === 't' ? r.logTvl : k === 'm' ? r.mom : k === 'h' ? r.logCh : pl));
  const scoreFold = (tr, trP, te, teP, cols) => {
    const { gr, logit } = catPrior(tr), leg = quantile(tr.filter((r) => r.ageY !== null).map((r) => r.ageY), .9) || 3.8;
    const fit = cols ? fitRidgeLogistic(tr.map((r, k) => vec(r, leg, logit, trP[k], cols)), tr.map((r) => r.y), 6, 13) : null;
    let b = 0, a = 0; te.forEach((r, k) => { const pr = fit ? fit.prob(vec(r, leg, logit, teP[k], cols)) : gr; b += (r.y - pr) ** 2; if ((pr >= .5 ? 1 : 0) === r.y) a++; });
    return [b, a, te.length];
  };
  const specs = [['base','Base',null],['age','+Age',['a']],['cat','+Cat',['a','c']],['tvl','+TVL',['a','c','t']],['selected','+7d',['a','c','t','m']],['ch','+Ch',['a','c','t','m','h']],['placebo','+Pl',['a','c','t','m','p'],1]];
  const ablation = specs.map(([id, label, cols, pl]) => {
    const seeds = pl ? SEEDS : [0]; let b10S = 0, a10S = 0, bwfS = 0, awfS = 0;
    for (const seed of seeds) {
      const pA = pl ? permute(rows.map((r) => r.mom), seed) : rows.map(() => 0), pD = pl ? permute(dated.map((r) => r.mom), seed + 99) : dated.map(() => 0);
      let b10 = 0, a10 = 0, bwf = 0, awf = 0, nwf = 0;
      for (let f = 0; f < 10; f++) { const s = splitMask(rows, pA, (_, i) => i % 10 === f), [b, a] = scoreFold(s.tr, s.trP, s.te, s.teP, cols); b10 += b; a10 += a; }
      for (let i = wfCut; i < dated.length; i += 4) { const [b, a, n] = scoreFold(dated.slice(0, i), pD.slice(0, i), dated.slice(i, i + 4), pD.slice(i, i + 4), cols); bwf += b; awf += a; nwf += n; }
      b10S += b10 / rows.length; a10S += a10 / rows.length; bwfS += bwf / max(1, nwf); awfS += awf / max(1, nwf);
    }
    const k = seeds.length;
    return { id, label, selected: id === 'selected', placebo: Boolean(pl), b10: +(b10S / k).toFixed(4), acc10: round((a10S / k) * 100), bwf: +(bwfS / k).toFixed(4), accWf: round((awfS / k) * 100) };
  });
  const { gr, counts, logit } = catPrior(rows), ages = rows.filter((r) => r.ageY !== null).map((r) => r.ageY);
  const legacyAgeY = round2(quantile(ages, .9)), horizonCapY = round2(quantile(ages, .95));
  const fit = fitRidgeLogistic(rows.map((r) => [r.ageY ?? legacyAgeY, logit(r.cat), r.logTvl, r.mom]), rows.map((r) => r.y), 6, 18);
  const ageCohorts = [['<6m',0,.5],['6-12m',.5,1],['1-2y',1,2],['2-3y',2,3],['3-5y',3,10],['Legacy',null,null]].map(([label, lo, hi]) => {
    const sub = lo === null ? rows.filter((r) => r.ageY === null) : rows.filter((r) => r.ageY !== null && r.ageY >= lo && r.ageY < hi);
    const tok = sub.filter((r) => r.y === 1).length; return { label, n: sub.length, tok, ratePct: round((tok / max(1, sub.length)) * 100) };
  });
  return { nClean: rows.length, tokCount: rows.filter((r) => r.y === 1).length, globalRate: gr, legacyAgeY, horizonCapY, catStats: Object.fromEntries(counts), fit: { beta: fit.beta, means: fit.means, stds: fit.stds }, ablation, ageCohorts };
}

function computeRemainingOdds(row, om) {
  const st = om.catStats[row.category || 'Other'] || { tok: 0, n: 0 }, prC = (st.tok + 8 * om.globalRate) / (st.n + 8);
  const base = [log(prC / (1 - prC)), log(max(1, row.tvl_usd)), row.change_7d !== null ? tanh(row.change_7d / 35) : 0];
  const ageY = row.age_days !== null ? row.age_days / 365 : om.legacyAgeY;
  const pAt = (a) => sig(evalLin(om.fit.beta, om.fit.means, om.fit.stds, [a, ...base]));
  const pNow = pAt(min(ageY, om.horizonCapY)), pHor = max(pNow, pAt(om.horizonCapY));
  const odds = max(.08, min(.88, (pHor - pNow) / max(.05, 1 - pNow)));
  return { odds, probNowPct: round(pNow * 100), probHorizonPct: round(pHor * 100), effectiveAgeY: round2(ageY), catSample: `${st.tok}/${st.n}` };
}

function recomputeRowValuation(row, fp) {
  const lp = evalLin(fp.beta, fp.means, fp.stds, [log(max(1, row.tvl_usd)), row.chains.length >= 3 ? 1 : 0]) + (fp.catAdj[row.category || 'Other'] || 0);
  const ifLaunchedUsd = max(1e5, round(exp(lp))), survival = computeRemainingOdds(row, fp.odds);
  return { ifLaunchedUsd, odds: survival.odds, survival, impliedValueUsd: max(25e3, round(ifLaunchedUsd * survival.odds)) };
}

function runBootstrapStability(peers, preFeat, preCats, preOdds, spec, refits = 200) {
  const r = rng(20261114), n = peers.length, bT = [], bM = [], hist = preFeat.map(() => []);
  for (let b = 0; b < refits; b++) {
    const samp = Array.from({ length: n }, () => peers[floor(r() * n)]);
    const fit = fitHuberRidge(samp.map((p) => [p.logTvl, p.isMultiChain]), samp.map((p) => p.y), .5, spec.lam, 14);
    const cmap = computeCategoryEbMap(samp, fit, spec, 0); bT.push(fit.beta[1]); bM.push(fit.beta[2]);
    preFeat.map((v, i) => ({ i, ev: exp(fit.predict(v) + (cmap[preCats[i]] || 0)) * preOdds[i] })).sort((a, c) => c.ev - a.ev).forEach((e, rk) => hist[e.i].push(rk + 1));
  }
  return { refits, se: { tvl: round3(stdDev(bT)), multiChain: round3(stdDev(bM)) }, rankRanges: hist.map((h) => [max(1, round(quantile(h, .05))), min(preFeat.length, round(quantile(h, .95)))]) };
}

// --- 6-Playbook, Chain-Costed Farm Engine ---
// [l1Core, l1Cad, l2Core, l2Cad, coreM, l1CadM, l2CadM, exitM, bps, coreDesc, cadDesc]
const PLAYBOOKS = {
  Trading: [2,4,3,9,22,110,145,45,10,'margin/LP with balanced maker volume (zero leverage)','spaced trading/LP rebalance touches'],
  Credit:  [2,3,2,6,18,65,85,55,2,'core collateral keeping <=35% LTV and 2.5x health','bi-weekly collateral/repay touches'],
  Yield:   [1,2,2,4,14,42,52,40,1,'deepest curated vault (zero leveraged looping)','epoch rollover/claim & queue checks'],
  RWA:     [1,1,2,2,14,28,34,30,3,'yield-bearing RWA instrument with verified liquidity','monthly peg & secondary-pool checks'],
  Staking: [1,2,2,4,16,48,60,42,1,'delegation across 2+ operators to cap slashing risk','reward-claim & unbonding checks'],
  Infra:   [1,2,2,4,15,45,56,40,2,'primary pool/coverage module (test $100 first)','spaced epoch touches for snapshots'],
};

const pickChain = (chains) => (!chains || !chains.length ? { chain: 'Ethereum', txGas: 6.5 }
  : chains.reduce((b, c) => { const g = CHAIN_GAS_USD[c] ?? .15; return g < b.txGas ? { chain: c, txGas: g } : b; }, { chain: chains[0], txGas: CHAIN_GAS_USD[chains[0]] ?? .15 }));

function buildProtocolFarmPlan(row, opts = {}) {
  const dropShare=opts.dropShare??.07, weeks=opts.weeks??12, p05=opts.p05DropPct??-17;
  const playbook=mapSectorKind(row.category||'DeFi'), pri=pickChain(row.chains);
  const sec=row.chains.length>1?row.chains.find(c=>c!==pri.chain)||null:null;
  const hi=pri.txGas>=1.5, rawDep=max(1e3,min(25e3,row.tvl_usd*.0002));
  const dep=opts.deposit!=null?opts.deposit:(rawDep>=1e4?round(rawDep/1e3)*1e3:round(rawDep/500)*500);
  const [c1,k1,c2,k2,cm,km1,km2,exM,bps,coreD,cadD]=PLAYBOOKS[playbook]||PLAYBOOKS.Infra;
  const coreTx=hi?c1:c2, cadTx=hi?k1:k2;
  const mArr=[hi?12:10,hi?8:6,hi?12:10,cm,(hi?km1:km2)+(sec?12:0),exM,10];
  const br=pri.chain==='Ethereum'?3.5:pri.chain==='Bitcoin'?2.5:.8;
  const gas=round2((2+coreTx+cadTx)*pri.txGas+br), spread=round2(dep*(bps/1e4)), fees=round2(gas+spread);
  const mins=mArr.reduce((a,b)=>a+b,0), hrs=round2(mins/60);
  const sh=dep/(max(1e6,row.tvl_usd)+dep);
  const dropEv=round2(row.implied_value_usd*dropShare*sh), dropIfl=round2(row.if_launched_usd*dropShare*sh);
  const net=round2(dropEv-fees), tbill=round2(dep*.04*(weeks/52)), excess=round2(net-tbill), netHr=round2(net/hrs);
  const beDrop=dropEv>0?round2((fees/(row.implied_value_usd*sh))*100):99.9, beOdds=dropIfl>0?round2((fees/dropIfl)*100):99.9;
  const yRate=(row.implied_value_usd*dropShare)/max(1e6,row.tvl_usd), tRate=.04*(weeks/52)+bps/1e4;
  const cMin=yRate>tRate?round(gas/(yRate-tRate)):null, exitTvl=round(row.tvl_usd*(1+p05/100));
  const verdict=net>tbill&&netHr>=30&&row.token_odds_pct>=30?'FARM':net>0&&net>=tbill*.4&&netHr>=14?'THIN':'SKIP';
  const note=verdict==='SKIP'
    ?(cMin===null?`Diluted (${(yRate*100).toFixed(2)}% EV vs ${(tRate*100).toFixed(2)}% T-bill) — skip unless points >=2x`:`Needs >=${fmtUsd(cMin)} to beat $${round(tbill)} T-bill on ${pri.chain}; skip at ${fmtUsd(dep)}`)
    :`${verdict}: +$${round(net)} net ($${round(netHr)}/hr) vs $${round(tbill)} T-bill; BE drop ${beDrop}%`;
  const mk=(tag,action,cost,m)=>({tag,action,costLabel:cost>0?`$${cost.toFixed(2)}`:'free',timeLabel:`${m}m`});
  const schedule=[
    mk('SETUP',`Wallet on ${pri.chain} ($${pri.txGas.toFixed(2)}/tx); fund $${max(5,ceil(gas*1.5))} gas.`,br+pri.txGas,mArr[0]),
    mk('VERIFY',`Open ${row.name} via DefiLlama; verify audits & withdrawal queue.`,0,mArr[1]),
    mk('FUND',`Route ${fmtUsd(dep)} (${(sh*100).toFixed(3)}% of ${fmtUsd(row.tvl_usd)} TVL) to ${pri.chain}.`,pri.txGas,mArr[2]),
    mk('CORE',`Commit ${fmtUsd(dep)} on ${row.name} into ${coreD} (spread $${spread.toFixed(2)}).`,coreTx*pri.txGas+spread,mArr[3]),
    mk('CADENCE',`Run ${cadTx} ${cadD} over ${weeks}w${sec?` (+15% on ${sec})`:''}.`,cadTx*pri.txGas,mArr[4]),
    mk('EXIT',`Stop: withdraw if TVL < ${fmtUsd(exitTvl)} (${p05.toFixed(1)}% P05 7d drop) or queues pause.`,0,mArr[5]),
    mk('HURDLE',`${note}. Archive tx hashes for ${weeks}w.`,0,mArr[6]),
  ];
  return { verdict,playbook,chain:pri.chain,gasTx:pri.txGas,dep,dropPct:round2(dropShare*100),weeks,gas,spread,fees,dropEv,dropIfl,net,tbill,excess,netHr,beDrop,beOdds,cMin,exitTvl,p05,mins,hrs,schedule,steps:schedule.map(s=>`[${s.tag}] ${s.action} Cost: ${s.costLabel}. Time: ${s.timeLabel}.`) };
}

function runIntegrityAudit(p) {
  let driftCount = 0, monotonic = true, tradedLeakage = 0, stepsExact = 0;
  const traded = new Set(p.tradedRows.map((r) => r.slug)), s = p.summary;
  p.preRows.forEach((r, i) => {
    if (abs(recomputeRowValuation(r, p.fittedParams).impliedValueUsd - r.implied_value_usd) > 1) driftCount++;
    if (i > 0 && r.implied_value_usd > p.preRows[i - 1].implied_value_usd) monotonic = false;
    if (traded.has(r.slug)) tradedLeakage++;
    const f = buildProtocolFarmPlan(r, { p05DropPct: s.p05DropPct });
    if (f.steps.length === r.farm.steps.length && abs(f.fees - r.farm.fees) < .01) stepsExact++;
  });
  const sel = p.valuationAblation.find((r) => r.role === 'selected'), pl = p.valuationAblation.find((r) => r.placebo);
  const oS = (p.oddsAblation || []).find((r) => r.selected), oP = (p.oddsAblation || []).find((r) => r.placebo);
  return { driftCount, monotonic, tradedLeakage, stepsExact, totalPre: p.preRows.length, watchlistOk: s.watchlistCovered === s.watchlistTotal, reconciledOk: s.reconciledSum === s.totalProtocols, placeboRejected: Boolean(pl && sel && pl.looMae >= sel.looMae && pl.wfMae >= sel.wfMae && (!oP || (oP.b10 >= oS.b10 && oP.bwf >= oS.bwf))) };
}

root.MeridianModel = {
  VALUATION_SPECS, median, quantile, round2, round3, fmtUsd, isExcludedProduct, mapSectorKind,
  classifyProtocolUniverse, fitHuberRidge, computeCategoryEbMap, evaluateValuationSpec,
  fitSurvivalOddsModel, computeRemainingOdds, recomputeRowValuation, runBootstrapStability,
  buildProtocolFarmPlan, runIntegrityAudit,
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
