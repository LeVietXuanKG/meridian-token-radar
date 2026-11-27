// Meridian Launch Radar v3 — Snapshot Builder & Gate Validator.
// Delegates all valuation, 2-test held-out CV, launch odds, and 6-step farm math
// to dashboard/model.js so Node build outputs and Browser UI execute identical code.

export function buildBoardFromModel(snapshot: any, M: any) {
  const asOfMs = Date.parse(`${snapshot.as_of}T00:00:00Z`);
  const watchSet = new Set<string>(snapshot.watchlist);
  const tradedAll: any[] = [];
  const cleanPeers: any[] = [];
  const cleanPre: any[] = [];
  const excludedPre: any[] = [];

  for (const p of snapshot.protocols) {
    const c7 = p.change_7d !== null ? M.r2(p.change_7d) : null;
    const cat = p.category || 'Other';
    const kind = M.mapSectorKind(cat);
    if (M.hasRecordedToken(p)) {
      const clean = p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && !M.isExcludedProduct(p);
      tradedAll.push({
        slug: p.slug, name: p.name, category: cat, kind, chains: p.chains,
        tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: c7,
        listed_at: p.listed_at, symbol: p.symbol, clean_peer: clean,
        ratio: p.mcap_usd && p.tvl_usd > 0 ? M.r2(p.mcap_usd / p.tvl_usd) : null,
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
      cleanPre.push({ ...p, change_7d: c7 });
    } else {
      excludedPre.push({
        slug: p.slug, name: p.name, category: cat, chains: p.chains, tvl_usd: p.tvl_usd,
        reason: M.EXCL_CATS.has(p.category || '')
          ? `Excluded (${p.category})`
          : M.EXCL_CEX.test(p.name)
            ? 'Exchange product'
            : M.EXCL_WORD.test(p.name)
              ? 'Wrapped/staked asset'
              : 'Versioned pool',
      });
    }
  }

  const specs = [
    { id: 'tvl', label: 'log(TVL) Huber anchor', role: 'Anchor baseline', features: (r: any) => [r.ltvl], delta: 0.7, lambdas: [0.5], kindK: 0 },
    { id: 'tvl_c7', label: '+ Bounded 7d Growth (tanh)', role: 'PASS WF (2.15x -> 1.96x)', features: (r: any) => [r.ltvl, r.mom], delta: 0.7, lambdas: [0.5, 25], kindK: 0 },
    { id: 'tvl_age', label: '+ log(Untokened Age)', role: 'ROUTED TO ODDS (WF 2.72x)', features: (r: any, fa: number) => [r.ltvl, r.lage ?? fa], delta: 0.7, lambdas: [0.5, 15], kindK: 0 },
    { id: 'tvl_mc', label: '+ Multi-Chain (>=3 ch)', role: 'PASS LOO (3.59x -> 2.82x)', features: (r: any) => [r.ltvl, r.multiChain], delta: 0.7, lambdas: [0.5, 12], kindK: 0 },
    { id: 'tvl_mc_c7', label: 'TVL + Multi-Chain + 7d Growth', role: 'SELECTED (passes LOO & WF)', features: (r: any) => [r.ltvl, r.multiChain, r.mom], delta: 0.7, lambdas: [0.5, 12, 25], kindK: 0 },
    { id: 'tvl_mc_c7_k', label: '+ Sector Kind EB (k=12)', role: 'DROPPED (WF 2.15x -> 2.42x)', features: (r: any) => [r.ltvl, r.multiChain, r.mom], delta: 0.7, lambdas: [0.5, 12, 25], kindK: 12 },
  ];

  const ablation = specs.map((s) => M.evaluateHeldOutCV(cleanPeers, s));
  let chosenIdx = 0;
  let bestScore = Infinity;
  ablation.forEach((cv: any, i: number) => {
    const sc = Math.log(cv.loocvMedMult) + Math.log(cv.walkFwdMedMult) + 0.5 * (cv.loocvMae + cv.walkFwdMae);
    if (sc < bestScore) { bestScore = sc; chosenIdx = i; }
  });

  const chosenSpec = specs[chosenIdx]!;
  const chosenCv = ablation[chosenIdx]!;
  const fillAge = M.median(cleanPeers.filter((r) => r.lage !== null).map((r) => r.lage)) || Math.log(500);
  const fullFit = M.fitHuberRidge(
    cleanPeers.map((r) => chosenSpec.features(r, fillAge)),
    cleanPeers.map((r) => r.y),
    chosenSpec.delta,
    chosenSpec.lambdas,
  );
  const oddsModel = M.fitLaunchOdds(
    [...snapshot.protocols.filter((p: any) => M.hasRecordedToken(p) && !M.isExcludedProduct(p)), ...cleanPre],
    asOfMs,
  );

  const byCat = new Map<string, any[]>();
  const byKind = new Map<string, any[]>();
  for (const pr of cleanPeers) {
    if (!byCat.has(pr.category)) byCat.set(pr.category, []);
    byCat.get(pr.category)!.push(pr);
    if (!byKind.has(pr.kind)) byKind.set(pr.kind, []);
    byKind.get(pr.kind)!.push(pr);
  }

  const scored = cleanPre.map((p) => {
    const cat = p.category || 'Other';
    const kind = M.mapSectorKind(cat);
    const ageDays = p.listed_at ? Math.max(14, Math.round((asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000)) : null;
    const sample = { ltvl: Math.log(Math.max(1, p.tvl_usd)), multiChain: p.chains.length >= 3 ? 1 : 0, mom: p.change_7d !== null ? Math.tanh(p.change_7d / 35) : 0 };
    const xVec = chosenSpec.features(sample, fillAge);
    const dec = fullFit.decompose(xVec);
    const lp = fullFit.predict(xVec);
    const kb = chosenCv.kindBands[kind];

    const ifL = Math.max(100_000, Math.round(Math.exp(lp)));
    const lowU = Math.max(50_000, Math.round(Math.exp(lp + kb.q20)));
    const highU = Math.min(1e14, Math.round(Math.exp(lp + kb.q80)));
    const oddsRes = oddsModel.estimateOdds(p, ageDays);
    const ev = Math.max(25_000, Math.round(ifL * oddsRes.odds));

    const cautions: string[] = [];
    if (p.listed_at === null) cautions.push('Listing date unreported (50% survival prior)');
    if (p.change_7d !== null && Math.abs(p.change_7d) > 80) cautions.push(`Extreme 7d flow (${p.change_7d.toFixed(0)}%) bounded by tanh`);
    if (ageDays !== null && ageDays > 1000) cautions.push(`${(ageDays / 365).toFixed(1)} yrs untokened (low hazard)`);
    if (cat === 'Risk Curators') cautions.push('Risk Curators: only 12.8% of peers record a token');
    if (cat === 'Chain' || cat === 'Payments' || cat === 'Cross Chain Bridge') cautions.push(`${cat}: verify native/parent equity independently`);

    const pool = ((byCat.get(cat)?.length ?? 0) >= 2 ? byCat.get(cat) : byKind.get(kind)) || cleanPeers;
    const peerComps = pool
      .slice()
      .sort((a: any, b: any) => Math.abs(Math.log(a.tvl) - sample.ltvl) - Math.abs(Math.log(b.tvl) - sample.ltvl))
      .slice(0, 4)
      .map((cp: any) => ({ name: cp.name, category: cp.category, tvl_usd: cp.tvl, mcap_usd: cp.mcap, ratio: M.r2(cp.mcap / cp.tvl) }));

    const draft = {
      slug: p.slug, name: p.name, category: cat, kind, chains: p.chains, tvl_usd: p.tvl_usd,
      change_7d: p.change_7d, listed_at: p.listed_at, age_days: ageDays,
      on_watchlist: watchSet.has(p.slug),
      tier: watchSet.has(p.slug) ? 'Watchlist' : p.tvl_usd >= snapshot.floor_usd ? 'Above Floor' : 'Early Gem',
      implied_value_usd: ev,
      ev_low_usd: Math.max(10_000, Math.round(lowU * oddsRes.odds)),
      ev_high_usd: Math.min(1e14, Math.round(highU * oddsRes.odds)),
      if_launched_usd: ifL, low_usd: lowU, high_usd: highU,
      p10_usd: Math.max(25_000, Math.round(Math.exp(lp + kb.q10))),
      p90_usd: Math.min(1e14, Math.round(Math.exp(lp + kb.q90))),
      band_mults: { lo: M.r2(Math.exp(kb.q20)), hi: M.r2(Math.exp(kb.q80)) },
      implied_ratio: M.r2(ifL / Math.max(1, p.tvl_usd)),
      token_odds_pct: Math.round(oddsRes.odds * 100), odds_meta: oddsRes, cautions, peer_comps: peerComps,
      factors: {
        intercept: M.r3(dec.intercept),
        tvl_term: M.r3(dec.terms[0] || 0),
        chain_term: M.r3(dec.terms[1] || 0),
        growth_term: M.r3(dec.terms[2] || 0),
      },
    };
    const farm = M.buildFarmSchedule(draft);
    return { ...draft, farm_steps: farm.steps, farm_meta: farm };
  });

  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
  const ranked = scored.map((r, i) => ({ ...r, rank: i + 1 }));
  const boardRows = ranked.map((r) => ({ slug: r.slug, name: r.name, rank: r.rank, implied_value_usd: r.implied_value_usd, farm_steps: r.farm_steps }));
  tradedAll.sort((a, b) => (b.mcap_usd || 0) - (a.mcap_usd || 0) || b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
  excludedPre.sort((a, b) => b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));

  const kindConformal = Object.entries(chosenCv.kindBands).map(([kind, b]: [string, any]) => {
    const a = (byKind.get(kind) || [])
      .filter((p) => p.category !== 'Staking Pool' && p.category !== 'Privacy' && p.mcap / p.tvl <= 10)
      .sort((x, y) => y.mcap - x.mcap)[0];
    return { kind, n: b.n, lowMult: M.r2(Math.exp(b.q20)), highMult: M.r2(Math.exp(b.q80)), anchorName: a ? a.name : 'Huber peers', anchorMcap: a ? a.mcap : 0 };
  });

  const cntV = (v: string) => ranked.filter((r) => r.farm_meta.verdict === v).length;
  const summary = {
    asOf: snapshot.as_of, totalProtocols: snapshot.protocols.length, watchlistTotal: snapshot.watchlist.length,
    watchlistCovered: ranked.filter((r) => r.on_watchlist).length, scoredTotal: ranked.length,
    tradedTotal: tradedAll.length, tradedPeersFitted: cleanPeers.length, excludedPreTotal: excludedPre.length,
    reconciledSum: ranked.length + tradedAll.length + excludedPre.length,
    farmCount: cntV('FARM'), selectiveCount: cntV('SELECTIVE'), watchCount: cntV('WATCH'), skipCount: cntV('SKIP'),
    chosenModel: chosenSpec.label, peerRefs: { medTvlUsd: Math.round(M.median(cleanPeers.map((r) => r.tvl))) },
    stdCoefficients: { tvl: M.r3(fullFit.beta[1] || 0), multiChain: M.r3(fullFit.beta[2] || 0), growth: M.r3(fullFit.beta[3] || 0) },
    fitParams: { beta: fullFit.beta, means: fullFit.means, stds: fullFit.stds, odds: { globalRate: oddsModel.globalRate, medianLaunchAgeDays: oddsModel.medianLaunchAgeDays, catStats: oddsModel.catStats } },
    conformal: { wfCovKindPct: chosenCv.wfCovKindPct, kinds: kindConformal },
    cv: { loocvMedMult: chosenCv.loocvMedMult, walkFwdMedMult: chosenCv.walkFwdMedMult, walkFwdMae: chosenCv.walkFwdMae, walkFwdN: chosenCv.walkFwdN, spearmanRho: chosenCv.spearmanRho },
    oddsModel: { nClean: oddsModel.nClean, medianLaunchAgeDays: oddsModel.medianLaunchAgeDays, brier: oddsModel.brier },
    ablation: ablation.map((a: any, i: number) => ({ label: a.label, role: a.role, loocvMedMult: a.loocvMedMult, walkFwdMedMult: a.walkFwdMedMult, walkFwdMae: a.walkFwdMae, spearmanRho: a.spearmanRho, kept: i === chosenIdx })),
  };

  return {
    boardRows,
    summary,
    dashboardPayload: {
      summary,
      kinds: [...new Set(ranked.map((r) => r.kind))].sort(),
      chains: [...new Set(ranked.flatMap((r) => r.chains))].sort(),
      rows: ranked,
      traded: tradedAll,
      excluded: excludedPre,
    },
  };
}

export function validateBoardRows(rows: any[], snapshot: any): string | null {
  if (rows.length < 100 || rows.length > 4000) return `row count ${rows.length} outside [100,4000]`;
  const known = new Set(snapshot.protocols.map((p: any) => p.slug));
  const seen = new Set<string>();
  const vals = new Set<number>();
  let prev = Infinity;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!known.has(r.slug) || seen.has(r.slug) || r.rank !== i + 1) return `row error at ${i}`;
    seen.add(r.slug);
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14 || r.implied_value_usd > prev) {
      return `value error at rank ${r.rank}`;
    }
    prev = r.implied_value_usd;
    vals.add(r.implied_value_usd);
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) return `steps count error on ${r.slug}`;
    for (const s of r.farm_steps) {
      const l = String(s).trim().length;
      if (l < 20 || l > 600) return `step length ${l} on ${r.slug}`;
    }
  }
  if (vals.size < 2) return 'all implied values identical';
  for (const w of snapshot.watchlist) if (!seen.has(w)) return `missing watchlist slug ${w}`;
  return null;
}
