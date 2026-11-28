// Meridian Launch Radar v7 — Snapshot Orchestrator & Schema Validator.
// Delegates 100% of statistical fitting, CV, placebo, bootstrap & farm logic to dashboard/model.js.

export function buildBoardFromModel(snapshot: any, M: any) {
  const asOfMs = Date.parse(`${snapshot.as_of}T00:00:00Z`), watchSet = new Set<string>(snapshot.watchlist);
  const tradedAll: any[] = [], peers: any[] = [], cleanPre: any[] = [], excludedPre: any[] = [], allC7: number[] = [];
  const acct = { wl: 0, early: 0, aboveOff: 0, tradedClean: 0, tradedNoCap: 0, exBridge: 0, exLs: 0, exCex: 0, exVerWrap: 0 };

  for (const p of snapshot.protocols) {
    const c7 = p.change_7d !== null ? M.r2(p.change_7d) : null, cat = p.category || 'Other', kind = M.mapSectorKind(cat);
    if (c7 !== null) allC7.push(c7);
    if (M.hasRecordedToken(p)) {
      const clean = p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && !M.isExcludedProduct(p);
      if (clean) acct.tradedClean += 1; else acct.tradedNoCap += 1;
      tradedAll.push({ slug: p.slug, name: p.name, category: cat, kind, chains: p.chains, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: c7, listed_at: p.listed_at, symbol: p.symbol, clean_peer: clean, ratio: p.mcap_usd && p.tvl_usd > 0 ? M.r3(p.mcap_usd / p.tvl_usd) : null, held_out_ratio: null as number | null, huber_w: null as number | null });
      if (clean) {
        const age = p.listed_at ? Math.max(14, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000) : null;
        peers.push({ slug: p.slug, name: p.name, category: cat, kind, tvl: p.tvl_usd, mcap: p.mcap_usd, listedAt: p.listed_at, y: Math.log(p.mcap_usd), ltvl: Math.log(p.tvl_usd), mc: p.chains.length >= 3 ? 1 : 0, mom: c7 !== null ? Math.tanh(c7 / 35) : 0, lage: age !== null ? Math.log(age) : null });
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
  const ablation = M.VAL_SPECS.map((s: any) => M.evaluateValuationSpec(peers, s));
  let chosenIdx = 1, bestMae = Infinity;
  ablation.forEach((cv: any, i: number) => { if (!cv.placebo && i > 0 && cv.looMae + cv.wfMae < bestMae) { bestMae = cv.looMae + cv.wfMae; chosenIdx = i; } });
  const chosenSpec = M.VAL_SPECS[chosenIdx], chosenCv = ablation[chosenIdx];
  const fillAge = M.median(peers.filter((r) => r.lage !== null).map((r) => r.lage)) || Math.log(500);
  const fullFit = M.fitHuberRidge(peers.map((r) => chosenSpec.fn(r, fillAge)), peers.map((r) => r.y), 0.7, chosenSpec.lam);
  const catAdj = M.computeCatEbMap(peers, fullFit, chosenSpec, fillAge);

  const hoMap = new Map<string, number>(), hwMap = new Map<string, number>();
  peers.forEach((pr, i) => { pr.heldOutRatio = M.r2(pr.mcap / Math.max(1, Math.exp(chosenCv.looPreds[i]))); hoMap.set(pr.slug, pr.heldOutRatio); hwMap.set(pr.slug, M.r2(fullFit.weights[i])); });
  for (const t of tradedAll) if (hoMap.has(t.slug)) { t.held_out_ratio = hoMap.get(t.slug)!; t.huber_w = hwMap.get(t.slug)!; }

  const oddsModel = M.fitLaunchOddsModel([...snapshot.protocols.filter((p: any) => M.hasRecordedToken(p) && !M.isExcludedProduct(p)), ...cleanPre], asOfMs);
  const preX = cleanPre.map((p) => [Math.log(Math.max(1, p.tvl_usd)), p.chains.length >= 3 ? 1 : 0]);
  const preCats = cleanPre.map((p) => p.category || 'Other');
  const preAge = cleanPre.map((p) => (p.listed_at ? Math.max(14, Math.round((asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000)) : null));
  const preOdds = cleanPre.map((p, i) => oddsModel.estimateOdds(p, preAge[i]));
  const boot = M.runBootstrapRefits(peers, preX, preCats, preOdds.map((o: any) => o.odds), chosenSpec, 200);

  const byCat = new Map<string, any[]>(), byKind = new Map<string, any[]>();
  for (const pr of peers) {
    if (!byCat.has(pr.category)) byCat.set(pr.category, []);
    byCat.get(pr.category)!.push(pr);
    if (!byKind.has(pr.kind)) byKind.set(pr.kind, []);
    byKind.get(pr.kind)!.push(pr);
  }

  const bnd = chosenCv.bands;
  const scored = cleanPre.map((p, i) => {
    const cat = p.category || 'Other', kind = M.mapSectorKind(cat), ageDays = preAge[i], xV = preX[i];
    const dec = fullFit.decompose(xV), cAdj = catAdj[cat] || 0, lp = fullFit.predict(xV) + cAdj, oR = preOdds[i];
    const ifL = Math.max(100_000, Math.round(Math.exp(lp))), ev = Math.max(25_000, Math.round(ifL * oR.odds));
    const cautions: string[] = [], cs = oddsModel.catStats[cat];
    if (p.listed_at === null) cautions.push('Listing date unreported (median-age prior)');
    if (p.change_7d !== null && Math.abs(p.change_7d) > 80) cautions.push(`Extreme 7d flow (${p.change_7d.toFixed(0)}%) bounded by tanh in odds`);
    if (ageDays !== null && ageDays > 1000) cautions.push(`${(ageDays / 365).toFixed(1)} yrs untokened (lower remaining odds)`);
    if (cs && cs.n >= 8 && cs.t / cs.n < 0.25) cautions.push(`${cat}: only ${((cs.t / cs.n) * 100).toFixed(1)}% (${cs.t}/${cs.n}) of peers record a token`);
    const pool = ((byCat.get(cat)?.length ?? 0) >= 3 ? byCat.get(cat) : byKind.get(kind)) || peers;
    const peerComps = pool.slice().sort((a: any, b: any) => Math.abs(a.ltvl - xV[0]) - Math.abs(b.ltvl - xV[0])).slice(0, 6)
      .map((cp: any) => ({ name: cp.name, category: cp.category, tvl_usd: cp.tvl, mcap_usd: cp.mcap, ratio: M.r3(cp.mcap / cp.tvl), ho_ratio: cp.heldOutRatio }));
    const draft = {
      slug: p.slug, name: p.name, category: cat, kind, chains: p.chains, tvl_usd: p.tvl_usd, change_7d: p.change_7d, listed_at: p.listed_at, age_days: ageDays,
      on_watchlist: watchSet.has(p.slug), tier: watchSet.has(p.slug) ? 'Watchlist' : p.tvl_usd >= snapshot.floor_usd ? 'Above Floor' : 'Early Gem',
      implied_value_usd: ev,
      ev_p25_usd: Math.max(10_000, Math.round(Math.max(50_000, Math.round(Math.exp(lp + bnd.p25))) * oR.odds)),
      ev_p75_usd: Math.min(1e14, Math.round(Math.min(1e14, Math.round(Math.exp(lp + bnd.p75))) * oR.odds)),
      ev_p10_usd: Math.max(5_000, Math.round(Math.max(25_000, Math.round(Math.exp(lp + bnd.p10))) * oR.odds)),
      ev_p90_usd: Math.min(1e14, Math.round(Math.min(1e14, Math.round(Math.exp(lp + bnd.p90))) * oR.odds)),
      if_launched_usd: ifL, implied_ratio: M.r2(ifL / Math.max(1, p.tvl_usd)), token_odds_pct: Math.round(oR.odds * 100), odds_meta: oR,
      boot_rank: boot.rankRanges[i], cautions, peer_comps: peerComps,
      factors: { intercept: M.r3(dec.intercept), tvl_term: M.r3(dec.terms[0] || 0), chain_term: M.r3(dec.terms[1] || 0), cat_term: M.r3(cAdj) },
    };
    const farm = M.buildFarmSchedule(draft, { p05DropPct });
    return { ...draft, farm_steps: farm.steps, farm_meta: farm };
  });

  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
  const ranked = scored.map((r, i) => ({ ...r, rank: i + 1 }));
  tradedAll.sort((a, b) => b.tvl_usd - a.tvl_usd || (b.mcap_usd || 0) - (a.mcap_usd || 0) || a.slug.localeCompare(b.slug));
  excludedPre.sort((a, b) => b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
  const cntV = (v: string) => ranked.filter((r) => r.farm_meta.verdict === v).length;
  const summary = {
    asOf: snapshot.as_of, totalProtocols: snapshot.protocols.length, watchlistTotal: snapshot.watchlist.length, watchlistCovered: ranked.filter((r) => r.on_watchlist).length,
    scoredTotal: ranked.length, tradedTotal: tradedAll.length, tradedPeersFitted: peers.length, excludedPreTotal: excludedPre.length,
    reconciledSum: ranked.length + tradedAll.length + excludedPre.length, acct, p05DropPct,
    totalImpliedUsd: ranked.reduce((a, b) => a + b.implied_value_usd, 0), totalTvlUsd: ranked.reduce((a, b) => a + b.tvl_usd, 0),
    farmCount: cntV('FARM'), marginalCount: cntV('MARGINAL'), skipCount: cntV('SKIP'),
    chosenModel: chosenSpec.label, peerRefs: { medTvlUsd: Math.round(M.median(peers.map((r) => r.tvl))) },
    stdCoefficients: { tvl: M.r3(fullFit.beta[1] || 0), multiChain: M.r3(fullFit.beta[2] || 0) }, bootSe: boot.se, bootRefits: boot.refits,
    fitParams: { beta: fullFit.beta, means: fullFit.means, stds: fullFit.stds, catAdj, odds: { globalRate: oddsModel.globalRate, fillAgeY: oddsModel.fillAgeY, maxAgeY: oddsModel.maxAgeY, catStats: oddsModel.catStats, fit: oddsModel.fit } },
    cv: { looMult: chosenCv.looMult, wfMult: chosenCv.wfMult, looMae: chosenCv.looMae, wfMae: chosenCv.wfMae, wfN: chosenCv.wfN, calib: chosenCv.calib },
    valAblation: ablation.map((a: any, i: number) => ({ label: a.label, role: a.role, looMult: a.looMult, wfMult: a.wfMult, looMae: a.looMae, wfMae: a.wfMae, kept: i === chosenIdx || a.role === 'kept', selected: i === chosenIdx })),
    oddsAblation: oddsModel.ablation, oddsMeta: { nClean: oddsModel.nClean, tokCount: oddsModel.tokCount },
  };
  return {
    boardRows: ranked.map((r) => ({ slug: r.slug, name: r.name, rank: r.rank, implied_value_usd: r.implied_value_usd, farm_steps: r.farm_steps })),
    summary, dashboardPayload: { summary, kinds: [...new Set(ranked.map((r) => r.kind))].sort(), chains: [...new Set(ranked.flatMap((r) => r.chains))].sort(), rows: ranked, traded: tradedAll, excluded: excludedPre },
  };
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
