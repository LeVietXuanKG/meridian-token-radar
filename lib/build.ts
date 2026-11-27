// Meridian Launch Radar v5 — Deterministic Snapshot Builder, Out-of-Sample CV & Bootstrap Harness.
// Calls dashboard/model.js solvers (fitHuberRidge, fitRidgeLogistic, buildFarmSchedule) directly so
// Node build outputs and Browser UI execute identical valuation & farm code with $0 drift.

function evaluateValuationSpec(peers: any[], spec: any, M: any) {
  const dated = peers.filter((r) => r.listedAt).sort((a, b) => a.listedAt.localeCompare(b.listedAt));
  const cut = Math.floor(dated.length * 0.5);
  const runPass = (seed: number) => {
    const allPl = spec.placebo ? M.permuteArray(peers.map((r) => r.mom), seed) : peers.map(() => 0);
    const dPl = spec.placebo ? M.permuteArray(dated.map((r) => r.mom), seed + 99) : dated.map(() => 0);
    const predOOS = (tr: any[], trPl: number[], te: any, tePl: number) => {
      if (!spec.features) return te.ltvl + M.median(tr.map((r) => r.y - r.ltvl));
      const fa = M.median(tr.filter((r) => r.lage !== null).map((r) => r.lage)) || Math.log(500);
      const fit = M.fitHuberRidge(tr.map((r, idx) => spec.features(r, fa, trPl[idx])), tr.map((r) => r.y), 0.7, spec.lambdas, 24);
      let adj = 0;
      if (spec.catK > 0) {
        const rs = tr.filter((r) => r.category === te.category).map((r) => r.y - fit.predict(spec.features(r, fa, 0)));
        if (rs.length) adj = (rs.length / (rs.length + spec.catK)) * M.median(rs);
      }
      return fit.predict(spec.features(te, fa, tePl)) + adj;
    };
    const looPreds: number[] = [], looErrs: number[] = [], wfErrs: number[] = [];
    for (let i = 0; i < peers.length; i++) {
      const pr = predOOS(peers.filter((_, j) => j !== i), allPl.filter((_, j) => j !== i), peers[i], allPl[i]);
      looPreds.push(pr); looErrs.push(peers[i].y - pr);
    }
    for (let i = cut; i < dated.length; i++) wfErrs.push(dated[i].y - predOOS(dated.slice(0, i), dPl.slice(0, i), dated[i], dPl[i]));
    return { looPreds, looErrs, wfErrs };
  };
  const runs = (spec.placebo ? [101, 202, 303, 404, 505] : [0]).map(runPass), u0 = runs[0];
  const p10 = M.quantile(u0.looErrs, 0.1), p25 = M.quantile(u0.looErrs, 0.25), p75 = M.quantile(u0.looErrs, 0.75), p90 = M.quantile(u0.looErrs, 0.9);
  const pct = (arr: number[], fn: (e: number) => boolean) => Math.round((arr.filter(fn).length / Math.max(1, arr.length)) * 100);
  return {
    id: spec.id, label: spec.label, role: spec.role, placebo: !!spec.placebo,
    looMult: M.r2(M.mean(runs.map((u) => Math.exp(M.median(u.looErrs.map(Math.abs)))))),
    wfMult: M.r2(M.mean(runs.map((u) => Math.exp(M.median(u.wfErrs.map(Math.abs)))))),
    looMae: M.r3(M.mean(runs.map((u) => M.mean(u.looErrs.map(Math.abs))))),
    wfMae: M.r3(M.mean(runs.map((u) => M.mean(u.wfErrs.map(Math.abs))))),
    wfN: u0.wfErrs.length, looPreds: u0.looPreds, bands: { p10, p25, p75, p90 },
    calib: {
      looWithin3x: pct(u0.looErrs, (e) => Math.abs(e) <= Math.log(3)), wfWithin3x: pct(u0.wfErrs, (e) => Math.abs(e) <= Math.log(3)),
      looIn50: pct(u0.looErrs, (e) => e >= p25 && e <= p75), wfIn50: pct(u0.wfErrs, (e) => e >= p25 && e <= p75),
      looIn80: pct(u0.looErrs, (e) => e >= p10 && e <= p90), wfIn80: pct(u0.wfErrs, (e) => e >= p10 && e <= p90),
    },
  };
}

function fitLaunchOddsModel(cleanAll: any[], asOfMs: number, M: any) {
  const sorted = cleanAll.slice().sort((a, b) => a.slug.localeCompare(b.slug));
  const rows = sorted.map((p) => ({
    y: M.hasRecordedToken(p) ? 1 : 0, cat: p.category || 'Other', listedAt: p.listed_at,
    ageY: p.listed_at ? Math.max(14, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000) / 365 : null,
    ltvl: Math.log(Math.max(1, p.tvl_usd)), mom: p.change_7d != null ? Math.tanh(p.change_7d / 35) : 0, lch: Math.log(Math.max(1, p.chains.length)),
  }));
  const buildCL = (sub: any[]) => {
    const gR = M.mean(sub.map((r) => r.y)), m = new Map<string, { t: number; n: number }>();
    for (const r of sub) { const s = m.get(r.cat) || { t: 0, n: 0 }; s.n += 1; s.t += r.y; m.set(r.cat, s); }
    return { gR, m, fn: (c: string) => { const s = m.get(c) || { t: 0, n: 0 }, pr = (s.t + 8 * gR) / (s.n + 8); return Math.log(pr / (1 - pr)); } };
  };
  const specs: any[] = [
    { id: 'base', label: 'Base rate of peers', role: 'baseline', fn: null },
    { id: 'age', label: '+ Age, years listed', role: 'kept', fn: (r: any, fa: number) => [r.ageY ?? fa] },
    { id: 'cat', label: '+ Category EB logit', role: 'kept', fn: (r: any, fa: number, cl: any) => [r.ageY ?? fa, cl(r.cat)] },
    { id: 'tvl', label: '+ Size curve, ln(TVL)', role: 'kept', fn: (r: any, fa: number, cl: any) => [r.ageY ?? fa, cl(r.cat), r.ltvl] },
    { id: 'c7', label: '+ 7d TVL growth (tanh)', role: 'selected', fn: (r: any, fa: number, cl: any) => [r.ageY ?? fa, cl(r.cat), r.ltvl, r.mom] },
    { id: 'ch', label: '+ Chain count, ln(ch)', role: 'tested, not kept', fn: (r: any, fa: number, cl: any) => [r.ageY ?? fa, cl(r.cat), r.ltvl, r.mom, r.lch] },
    { id: 'pl', label: '+ Placebo (5-perm noise)', role: 'must not help', fn: (r: any, fa: number, cl: any, pv: number) => [r.ageY ?? fa, cl(r.cat), r.ltvl, r.mom, pv], placebo: true },
  ];
  const dated = rows.filter((r) => r.listedAt).sort((a, b) => a.listedAt.localeCompare(b.listedAt)), cut = Math.floor(dated.length * 0.5);
  const ablation = specs.map((sp) => {
    const seeds = sp.placebo ? [101, 202, 303, 404, 505] : [0];
    let s10 = 0, sa10 = 0, swf = 0, sawf = 0;
    for (const sd of seeds) {
      const plR = sp.placebo ? M.permuteArray(rows.map((r) => r.mom), sd) : rows.map(() => 0);
      const plD = sp.placebo ? M.permuteArray(dated.map((r) => r.mom), sd + 99) : dated.map(() => 0);
      let b10 = 0, a10 = 0, bwf = 0, awf = 0, nw = 0;
      for (let f = 0; f < 10; f++) {
        const tr: any[] = [], te: any[] = [], trP: number[] = [], teP: number[] = [];
        rows.forEach((r, i) => { if (i % 10 === f) { te.push(r); teP.push(plR[i]); } else { tr.push(r); trP.push(plR[i]); } });
        const { gR, fn: cl } = buildCL(tr), fa = M.median(tr.filter((r) => r.ageY != null).map((r) => r.ageY)) || 1.5;
        const fit = sp.fn ? M.fitRidgeLogistic(tr.map((r, k) => sp.fn(r, fa, cl, trP[k])), tr.map((r) => r.y), 6, 13) : null;
        te.forEach((r, k) => { const pr = fit ? fit.prob(sp.fn(r, fa, cl, teP[k])) : gR; b10 += (r.y - pr) ** 2; a10 += (pr >= 0.5 ? 1 : 0) === r.y ? 1 : 0; });
      }
      for (let i = cut; i < dated.length; i += 4) {
        const tr = dated.slice(0, i), { gR, fn: cl } = buildCL(tr), fa = M.median(tr.filter((r) => r.ageY != null).map((r) => r.ageY)) || 1.5;
        const fit = sp.fn ? M.fitRidgeLogistic(tr.map((r, k) => sp.fn(r, fa, cl, plD[k])), tr.map((r) => r.y), 6, 13) : null;
        for (let j = i; j < Math.min(i + 4, dated.length); j++) {
          const r = dated[j], pr = fit ? fit.prob(sp.fn(r, fa, cl, plD[j])) : gR;
          bwf += (r.y - pr) ** 2; awf += (pr >= 0.5 ? 1 : 0) === r.y ? 1 : 0; nw += 1;
        }
      }
      s10 += b10 / rows.length; sa10 += a10 / rows.length; swf += bwf / Math.max(1, nw); sawf += awf / Math.max(1, nw);
    }
    const k = seeds.length;
    return { id: sp.id, label: sp.label, role: sp.role, selected: sp.role === 'selected', b10: Number((s10 / k).toFixed(4)), acc10: Math.round((sa10 / k) * 100), bwf: Number((swf / k).toFixed(4)), accWf: Math.round((sawf / k) * 100) };
  });
  const { gR, m: catMap, fn: cl } = buildCL(rows), fillAgeY = M.median(rows.filter((r) => r.ageY != null).map((r) => r.ageY)) || 1.5;
  const maxAgeY = Math.max(...rows.filter((r) => r.ageY != null).map((r) => r.ageY));
  const full = M.fitRidgeLogistic(rows.map((r) => [r.ageY ?? fillAgeY, cl(r.cat), r.ltvl, r.mom]), rows.map((r) => r.y), 6, 18);
  const estimateOdds = (p: any, ageDays: number | null) => {
    const cat = p.category || 'Other', st = catMap.get(cat) || { t: 0, n: 0 }, ageY = ageDays != null ? ageDays / 365 : fillAgeY;
    const xBase = [cl(cat), Math.log(Math.max(1, p.tvl_usd)), p.change_7d != null ? Math.tanh(p.change_7d / 35) : 0];
    const pNow = full.prob([ageY, ...xBase]), pOld = Math.max(pNow, full.prob([maxAgeY, ...xBase]));
    return { odds: Math.max(0.08, Math.min(0.92, (pOld - pNow) / Math.max(0.05, 1 - pNow))), pNowPct: Math.round(pNow * 100), pOldPct: Math.round(pOld * 100), catSample: `${st.t}/${st.n}` };
  };
  return { nClean: rows.length, tokCount: rows.filter((r) => r.y === 1).length, globalRate: gR, fillAgeY, maxAgeY, catStats: Object.fromEntries(catMap), fit: { b: full.b, means: full.means, stds: full.stds }, ablation, estimateOdds };
}

function runBootstrapRefits(peers: any[], preX: number[][], preOdds: number[], M: any, B = 200) {
  const rnd = M.mulberry32(20261114), n = peers.length, b1: number[] = [], b2: number[] = [], b3: number[] = [], rankHist: number[][] = preX.map(() => []);
  for (let b = 0; b < B; b++) {
    const Xs: number[][] = [], ys: number[] = [];
    for (let k = 0; k < n; k++) { const pr = peers[Math.floor(rnd() * n)]; Xs.push([pr.ltvl, pr.multiChain, pr.mom]); ys.push(pr.y); }
    const fb = M.fitHuberRidge(Xs, ys, 0.7, [0.5, 12, 25], 14);
    b1.push(fb.beta[1]); b2.push(fb.beta[2]); b3.push(fb.beta[3]);
    preX.map((xr, i) => ({ i, ev: Math.exp(fb.predict(xr)) * preOdds[i] })).sort((a, c) => c.ev - a.ev).forEach((o, rk) => rankHist[o.i].push(rk + 1));
  }
  return { refits: B, se: { tvl: M.r3(M.stdDev(b1)), multiChain: M.r3(M.stdDev(b2)), growth: M.r3(M.stdDev(b3)) }, rankRanges: rankHist.map((h) => [Math.max(1, Math.round(M.quantile(h, 0.05))), Math.min(preX.length, Math.round(M.quantile(h, 0.95)))]) };
}

export function buildBoardFromModel(snapshot: any, M: any) {
  const asOfMs = Date.parse(`${snapshot.as_of}T00:00:00Z`);
  const watchSet = new Set<string>(snapshot.watchlist);
  const tradedAll: any[] = [], cleanPeers: any[] = [], cleanPre: any[] = [], excludedPre: any[] = [], allC7: number[] = [];
  const acct = { wl: 0, early: 0, aboveOff: 0, tradedClean: 0, tradedNoCap: 0, exBridge: 0, exLs: 0, exCex: 0, exVerWrap: 0 };

  for (const p of snapshot.protocols) {
    const c7 = p.change_7d !== null ? M.r2(p.change_7d) : null;
    if (c7 !== null) allC7.push(c7);
    const cat = p.category || 'Other', kind = M.mapSectorKind(cat);
    if (M.hasRecordedToken(p)) {
      const clean = p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && !M.isExcludedProduct(p);
      if (clean) acct.tradedClean += 1; else acct.tradedNoCap += 1;
      tradedAll.push({
        slug: p.slug, name: p.name, category: cat, kind, chains: p.chains, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd,
        change_7d: c7, listed_at: p.listed_at, symbol: p.symbol, clean_peer: clean,
        ratio: p.mcap_usd && p.tvl_usd > 0 ? M.r2(p.mcap_usd / p.tvl_usd) : null, held_out_ratio: null as number | null,
      });
      if (clean) {
        const age = p.listed_at ? Math.max(14, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000) : null;
        cleanPeers.push({
          slug: p.slug, name: p.name, category: cat, kind, tvl: p.tvl_usd, mcap: p.mcap_usd, listedAt: p.listed_at,
          y: Math.log(p.mcap_usd), ltvl: Math.log(p.tvl_usd), multiChain: p.chains.length >= 3 ? 1 : 0,
          mom: c7 !== null ? Math.tanh(c7 / 35) : 0, lage: age !== null ? Math.log(age) : null,
        });
      }
    } else if (watchSet.has(p.slug) || !M.isExcludedProduct(p)) {
      if (watchSet.has(p.slug)) acct.wl += 1; else if (p.tvl_usd >= snapshot.floor_usd) acct.aboveOff += 1; else acct.early += 1;
      cleanPre.push({ ...p, change_7d: c7 });
    } else {
      let reason = 'Versioned pool';
      if (p.category === 'Bridge' || p.category === 'Canonical Bridge') { acct.exBridge += 1; reason = `Excluded (${p.category})`; }
      else if (['Liquid Staking', 'Liquid Restaking', 'Restaked BTC'].includes(p.category || '')) { acct.exLs += 1; reason = `Excluded (${p.category})`; }
      else if (p.category === 'CEX' || M.EXCL_CEX.test(p.name)) { acct.exCex += 1; reason = 'Exchange product'; }
      else { acct.exVerWrap += 1; reason = M.EXCL_WORD.test(p.name) ? 'Wrapped/staked asset' : 'Versioned pool'; }
      excludedPre.push({ slug: p.slug, name: p.name, category: cat, chains: p.chains, tvl_usd: p.tvl_usd, reason });
    }
  }

  const p05DropPct = Number(M.quantile(allC7, 0.05).toFixed(1));
  const ablation = M.VAL_SPECS.map((s: any) => evaluateValuationSpec(cleanPeers, s, M));
  let chosenIdx = 1, bestSc = Infinity;
  ablation.forEach((cv: any, i: number) => {
    if (cv.placebo || i === 0) return;
    const sc = Math.log(cv.looMult) + Math.log(cv.wfMult) + 0.5 * (cv.looMae + cv.wfMae);
    if (sc < bestSc) { bestSc = sc; chosenIdx = i; }
  });
  const chosenSpec = M.VAL_SPECS[chosenIdx], chosenCv = ablation[chosenIdx];
  const fillAge = M.median(cleanPeers.filter((r) => r.lage !== null).map((r) => r.lage)) || Math.log(500);
  const fullFit = M.fitHuberRidge(cleanPeers.map((r) => chosenSpec.features(r, fillAge)), cleanPeers.map((r) => r.y), 0.7, chosenSpec.lambdas);

  const heldOutBySlug = new Map<string, number>();
  cleanPeers.forEach((pr, idx) => {
    const hoRatio = M.r2(pr.mcap / Math.max(1, Math.exp(chosenCv.looPreds[idx])));
    pr.heldOutRatio = hoRatio; heldOutBySlug.set(pr.slug, hoRatio);
  });
  for (const t of tradedAll) if (heldOutBySlug.has(t.slug)) t.held_out_ratio = heldOutBySlug.get(t.slug)!;

  const oddsModel = fitLaunchOddsModel(
    [...snapshot.protocols.filter((p: any) => M.hasRecordedToken(p) && !M.isExcludedProduct(p)), ...cleanPre],
    asOfMs, M,
  );
  const preX = cleanPre.map((p) => [Math.log(Math.max(1, p.tvl_usd)), p.chains.length >= 3 ? 1 : 0, p.change_7d !== null ? Math.tanh(p.change_7d / 35) : 0]);
  const preAge = cleanPre.map((p) => (p.listed_at ? Math.max(14, Math.round((asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000)) : null));
  const preOddsRes = cleanPre.map((p, i) => oddsModel.estimateOdds(p, preAge[i]));
  const boot = runBootstrapRefits(cleanPeers, preX, preOddsRes.map((o) => o.odds), M, 200);

  const byCat = new Map<string, any[]>(), byKind = new Map<string, any[]>();
  for (const pr of cleanPeers) {
    if (!byCat.has(pr.category)) byCat.set(pr.category, []);
    byCat.get(pr.category)!.push(pr);
    if (!byKind.has(pr.kind)) byKind.set(pr.kind, []);
    byKind.get(pr.kind)!.push(pr);
  }

  const bnd = chosenCv.bands;
  const scored = cleanPre.map((p, idx) => {
    const cat = p.category || 'Other', kind = M.mapSectorKind(cat), ageDays = preAge[idx];
    const xVec = preX[idx], dec = fullFit.decompose(xVec), lp = fullFit.predict(xVec);
    const ifL = Math.max(100_000, Math.round(Math.exp(lp))), oddsRes = preOddsRes[idx];
    const ev = Math.max(25_000, Math.round(ifL * oddsRes.odds));
    const p25IfL = Math.max(50_000, Math.round(Math.exp(lp + bnd.p25))), p75IfL = Math.min(1e14, Math.round(Math.exp(lp + bnd.p75)));
    const p10IfL = Math.max(25_000, Math.round(Math.exp(lp + bnd.p10))), p90IfL = Math.min(1e14, Math.round(Math.exp(lp + bnd.p90)));
    const cautions: string[] = [];
    if (p.listed_at === null) cautions.push('Listing date unreported (median-age prior)');
    if (p.change_7d !== null && Math.abs(p.change_7d) > 80) cautions.push(`Extreme 7d flow (${p.change_7d.toFixed(0)}%) bounded by tanh`);
    if (ageDays !== null && ageDays > 1000) cautions.push(`${(ageDays / 365).toFixed(1)} yrs untokened (lower remaining odds)`);
    if (cat === 'Risk Curators') cautions.push('Risk Curators: only 12.8% of snapshot peers record a token');

    const pool = ((byCat.get(cat)?.length ?? 0) >= 3 ? byCat.get(cat) : byKind.get(kind)) || cleanPeers;
    const peerComps = pool.slice().sort((a: any, b: any) => Math.abs(a.ltvl - xVec[0]) - Math.abs(b.ltvl - xVec[0])).slice(0, 6)
      .map((cp: any) => ({ name: cp.name, category: cp.category, tvl_usd: cp.tvl, mcap_usd: cp.mcap, ratio: M.r2(cp.mcap / cp.tvl), ho_ratio: cp.heldOutRatio }));

    const draft = {
      slug: p.slug, name: p.name, category: cat, kind, chains: p.chains, tvl_usd: p.tvl_usd,
      change_7d: p.change_7d, listed_at: p.listed_at, age_days: ageDays, on_watchlist: watchSet.has(p.slug),
      tier: watchSet.has(p.slug) ? 'Watchlist' : p.tvl_usd >= snapshot.floor_usd ? 'Above Floor' : 'Early Gem',
      implied_value_usd: ev,
      ev_p25_usd: Math.max(10_000, Math.round(p25IfL * oddsRes.odds)), ev_p75_usd: Math.min(1e14, Math.round(p75IfL * oddsRes.odds)),
      ev_p10_usd: Math.max(5_000, Math.round(p10IfL * oddsRes.odds)), ev_p90_usd: Math.min(1e14, Math.round(p90IfL * oddsRes.odds)),
      if_launched_usd: ifL, implied_ratio: M.r2(ifL / Math.max(1, p.tvl_usd)),
      token_odds_pct: Math.round(oddsRes.odds * 100), odds_meta: oddsRes, boot_rank: boot.rankRanges[idx], cautions, peer_comps: peerComps,
      factors: { intercept: M.r3(dec.intercept), tvl_term: M.r3(dec.terms[0] || 0), chain_term: M.r3(dec.terms[1] || 0), growth_term: M.r3(dec.terms[2] || 0) },
    };
    const farm = M.buildFarmSchedule(draft, { p05DropPct });
    return { ...draft, farm_steps: farm.steps, farm_meta: farm };
  });

  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
  const ranked = scored.map((r, i) => ({ ...r, rank: i + 1 }));
  const boardRows = ranked.map((r) => ({ slug: r.slug, name: r.name, rank: r.rank, implied_value_usd: r.implied_value_usd, farm_steps: r.farm_steps }));
  tradedAll.sort((a, b) => (b.mcap_usd || 0) - (a.mcap_usd || 0) || b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
  excludedPre.sort((a, b) => b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));

  const cntV = (v: string) => ranked.filter((r) => r.farm_meta.verdict === v).length;
  const summary = {
    asOf: snapshot.as_of, totalProtocols: snapshot.protocols.length, watchlistTotal: snapshot.watchlist.length,
    watchlistCovered: ranked.filter((r) => r.on_watchlist).length, scoredTotal: ranked.length,
    tradedTotal: tradedAll.length, tradedPeersFitted: cleanPeers.length, excludedPreTotal: excludedPre.length,
    reconciledSum: ranked.length + tradedAll.length + excludedPre.length, acct, p05DropPct,
    totalImpliedUsd: ranked.reduce((a, b) => a + b.implied_value_usd, 0),
    totalTvlUsd: ranked.reduce((a, b) => a + b.tvl_usd, 0),
    farmCount: cntV('FARM'), marginalCount: cntV('MARGINAL'), skipCount: cntV('SKIP'),
    chosenModel: chosenSpec.label, peerRefs: { medTvlUsd: Math.round(M.median(cleanPeers.map((r) => r.tvl))) },
    stdCoefficients: { tvl: M.r3(fullFit.beta[1] || 0), multiChain: M.r3(fullFit.beta[2] || 0), growth: M.r3(fullFit.beta[3] || 0) },
    bootSe: boot.se, bootRefits: boot.refits,
    fitParams: { beta: fullFit.beta, means: fullFit.means, stds: fullFit.stds, odds: { globalRate: oddsModel.globalRate, fillAgeY: oddsModel.fillAgeY, maxAgeY: oddsModel.maxAgeY, catStats: oddsModel.catStats, fit: oddsModel.fit } },
    cv: { looMult: chosenCv.looMult, wfMult: chosenCv.wfMult, looMae: chosenCv.looMae, wfMae: chosenCv.wfMae, wfN: chosenCv.wfN, calib: chosenCv.calib },
    valAblation: ablation.map((a: any, i: number) => ({ label: a.label, role: a.role, looMult: a.looMult, wfMult: a.wfMult, wfMae: a.wfMae, kept: i === chosenIdx || a.role === 'kept', selected: i === chosenIdx })),
    oddsAblation: oddsModel.ablation, oddsMeta: { nClean: oddsModel.nClean, tokCount: oddsModel.tokCount },
  };
  return { boardRows, summary, dashboardPayload: { summary, kinds: [...new Set(ranked.map((r) => r.kind))].sort(), chains: [...new Set(ranked.flatMap((r) => r.chains))].sort(), rows: ranked, traded: tradedAll, excluded: excludedPre } };
}

export function validateBoardRows(rows: any[], snapshot: any): string | null {
  if (rows.length < 100 || rows.length > 4000) return `row count ${rows.length} outside [100,4000]`;
  const known = new Set(snapshot.protocols.map((p: any) => p.slug)), seen = new Set<string>(), vals = new Set<number>();
  let prev = Infinity;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!known.has(r.slug) || seen.has(r.slug) || r.rank !== i + 1) return `row error at ${i}`;
    seen.add(r.slug);
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14 || r.implied_value_usd > prev) return `value error at rank ${r.rank}`;
    prev = r.implied_value_usd; vals.add(r.implied_value_usd);
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) return `steps count error on ${r.slug}`;
    for (const s of r.farm_steps) { const l = String(s).trim().length; if (l < 20 || l > 600) return `step length ${l} on ${r.slug}`; }
  }
  if (vals.size < 2) return 'all implied values identical';
  for (const w of snapshot.watchlist) if (!seen.has(w)) return `missing watchlist slug ${w}`;
  return null;
}
