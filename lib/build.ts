// Meridian Launch Radar v9 — Snapshot Orchestrator & Schema Validator.
// Delegates 100% of statistical fitting, 4-way CV, conformal calibration, survival odds & farm math to dashboard/analytics.js.

const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Cross Chain Bridge',
  'Liquid Staking', 'Liquid Restaking', 'Restaked BTC',
  'Stablecoin Wrapper', 'Staking Pool', 'CEX',
]);
const EXCHANGE_NAME_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const WRAPPED_STAKED_RE = /\b(wrapped|staked|staking)\b/i;
const VERSION_SUFFIX_RE = /\s+(v\d+(\.\d+)?|\d+\.\d+)$/i;
const isExcludedProduct = (p: any) =>
  EXCLUDED_CATEGORIES.has(p.category || '') || EXCHANGE_NAME_RE.test(p.name) ||
  WRAPPED_STAKED_RE.test(p.name) || VERSION_SUFFIX_RE.test(p.name);
const mapSectorKind = (c: string) =>
  /^(Dexs|Derivatives|Prediction Market|Options|Synthetics|Launchpad|OTC Marketplace)$/.test(c) ? 'Trading'
  : /^(Lending|CDP|CDP Manager|Collateral Markets|Uncollateralized Lending|RWA Lending)$/.test(c) ? 'Credit'
  : /^(Yield|Yield Aggregator|Risk Curators|Onchain Capital Allocator|Basis Trading|Restaking|Liquidity Manager|Leveraged Farming)$/.test(c) ? 'Yield'
  : /^(RWA|Stablecoin Wrapper|CeDeFi|Payments)$/.test(c) ? 'RWA' : 'Infra';

function buildTradedPrefixMap(ps: any[], hasTok: (p: any) => boolean) {
  const m = new Map<string, { slug: string; sym: string }>();
  for (const p of ps) if (hasTok(p)) {
    const pf = p.slug.split('-')[0];
    if (pf.length >= 4 && !m.has(pf)) m.set(pf, { slug: p.slug, sym: p.symbol || p.name });
  }
  return m;
}
function findTradedSibling(p: any, m: Map<string, { slug: string; sym: string }>) {
  const pf = p.slug.split('-')[0];
  return pf.length >= 4 && p.slug.includes('-') ? (m.get(pf) || null) : null;
}

export function buildBoardFromModel(snapshot: any, M: any) {
  const asOfMs = Date.parse(`${snapshot.as_of}T00:00:00Z`);
  const watchSet = new Set<string>(snapshot.watchlist);
  const tradedPrefixes = buildTradedPrefixMap(snapshot.protocols, M.hasRecordedToken);
  const tradedAll: any[] = [];
  const peers: any[] = [];
  const cleanPre: any[] = [];
  const excludedPre: any[] = [];
  const allChanges7d: number[] = [];
  const acct = { wl: 0, early: 0, aboveOff: 0, tradedClean: 0, tradedNoCap: 0, exBridge: 0, exLs: 0, exCex: 0, exSibWrap: 0 };

  for (const p of snapshot.protocols) {
    const c7 = p.change_7d !== null ? M.round2(p.change_7d) : null;
    const cat = p.category || 'Other';
    const kind = mapSectorKind(cat);
    if (c7 !== null) allChanges7d.push(c7);

    if (M.hasRecordedToken(p)) {
      const clean = p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && !isExcludedProduct(p);
      if (clean) acct.tradedClean += 1;
      else acct.tradedNoCap += 1;
      tradedAll.push({
        slug: p.slug, name: p.name, category: cat, kind, chains: p.chains,
        tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: c7, listed_at: p.listed_at, symbol: p.symbol,
        clean_peer: clean, ratio: p.mcap_usd && p.tvl_usd > 0 ? M.round3(p.mcap_usd / p.tvl_usd) : null,
        held_out_ratio: null as number | null, oos_log_pred: null as number | null, huber_w: null as number | null,
      });
      if (clean) {
        const age = p.listed_at ? Math.max(14, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000) : null;
        peers.push({
          slug: p.slug, name: p.name, category: cat, kind, tvl: p.tvl_usd, mcap: p.mcap_usd, listedAt: p.listed_at,
          y: Math.log(p.mcap_usd), logTvl: Math.log(p.tvl_usd), isMultiChain: p.chains.length >= 3 ? 1 : 0,
          onEvmL2: M.isMajorEvmL2(p.chains), momentum: c7 !== null ? Math.tanh(c7 / 35) : 0,
          logAge: age !== null ? Math.log(age) : null,
        });
      }
    } else {
      const sibling = watchSet.has(p.slug) ? null : findTradedSibling(p, tradedPrefixes);
      if (watchSet.has(p.slug) || (!isExcludedProduct(p) && !sibling)) {
        if (watchSet.has(p.slug)) acct.wl += 1;
        else if (p.tvl_usd >= snapshot.floor_usd) acct.aboveOff += 1;
        else acct.early += 1;
        cleanPre.push({ ...p, change_7d: c7 });
      } else {
        let reason = 'Versioned pool';
        if (['Bridge', 'Canonical Bridge', 'Cross Chain Bridge'].includes(p.category || '')) { acct.exBridge += 1; reason = `Excluded (${p.category})`; }
        else if (['Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'Staking Pool'].includes(p.category || '')) { acct.exLs += 1; reason = `Excluded (${p.category})`; }
        else if (p.category === 'CEX' || EXCHANGE_NAME_RE.test(p.name)) { acct.exCex += 1; reason = 'Exchange product'; }
        else if (sibling) { acct.exSibWrap += 1; reason = `Sibling of live token (${sibling.sym})`; }
        else { acct.exSibWrap += 1; reason = p.category === 'Stablecoin Wrapper' ? 'Stablecoin wrapper' : WRAPPED_STAKED_RE.test(p.name) ? 'Wrapped/staked asset' : 'Versioned pool'; }
        excludedPre.push({ slug: p.slug, name: p.name, category: cat, chains: p.chains, tvl_usd: p.tvl_usd, reason });
      }
    }
  }

  const p05DropPct = Number(M.quantile(allChanges7d, 0.05).toFixed(1));
  const ablation = M.VALUATION_SPECS.map((spec: any) => M.evaluateFourWayCV(peers, spec));
  let chosenIdx = 1;
  let bestScore = Infinity;
  ablation.forEach((cv: any, i: number) => {
    if (!cv.placebo && i > 0 && cv.looMae + cv.wfMae < bestScore) {
      bestScore = cv.looMae + cv.wfMae;
      chosenIdx = i;
    }
  });
  const chosenSpec = M.VALUATION_SPECS[chosenIdx];
  const chosenCv = ablation[chosenIdx];
  const fillAge = M.median(peers.filter((r) => r.logAge !== null).map((r) => r.logAge)) || Math.log(500);
  const fullFit = M.fitHuberRidge(peers.map((r) => chosenSpec.features(r, fillAge)), peers.map((r) => r.y), 0.7, chosenSpec.lambdas);
  const catAdj = M.computeCategoryEbOffsets(peers, fullFit, chosenSpec, fillAge);

  const hoMap = new Map<string, number>();
  const lpMap = new Map<string, number>();
  const hwMap = new Map<string, number>();
  peers.forEach((pr, i) => {
    pr.heldOutRatio = M.round2(pr.mcap / Math.max(1, Math.exp(chosenCv.looPreds[i])));
    hoMap.set(pr.slug, pr.heldOutRatio);
    lpMap.set(pr.slug, M.round3(chosenCv.looPreds[i]));
    hwMap.set(pr.slug, M.round2(fullFit.weights[i]));
  });
  for (const t of tradedAll) {
    if (hoMap.has(t.slug)) {
      t.held_out_ratio = hoMap.get(t.slug)!;
      t.oos_log_pred = lpMap.get(t.slug)!;
      t.huber_w = hwMap.get(t.slug)!;
    }
  }

  const oddsPool = [...snapshot.protocols.filter((p: any) => M.hasRecordedToken(p) && !isExcludedProduct(p)), ...cleanPre];
  const oddsModel = M.fitSurvivalLaunchOdds(oddsPool, asOfMs);
  const preFeatures = cleanPre.map((p) => [Math.log(Math.max(1, p.tvl_usd)), p.chains.length >= 3 ? 1 : 0, M.isMajorEvmL2(p.chains)]);
  const preCats = cleanPre.map((p) => p.category || 'Other');
  const preAges = cleanPre.map((p) => (p.listed_at ? Math.max(14, Math.round((asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000)) : null));
  const preOdds = cleanPre.map((p, i) => oddsModel.estimateOdds(p, preAges[i]));
  const boot = M.runBootstrapRefits(peers, preFeatures, preCats, preOdds.map((o: any) => o.odds), chosenSpec, 200);

  const byCat = new Map<string, any[]>();
  const byKind = new Map<string, any[]>();
  for (const pr of peers) {
    if (!byCat.has(pr.category)) byCat.set(pr.category, []);
    byCat.get(pr.category)!.push(pr);
    if (!byKind.has(pr.kind)) byKind.set(pr.kind, []);
    byKind.get(pr.kind)!.push(pr);
  }

  const conformal = chosenCv.conformal;
  const scored = cleanPre.map((p, i) => {
    const cat = p.category || 'Other';
    const kind = mapSectorKind(cat);
    const ageDays = preAges[i];
    const xVec = preFeatures[i];
    const dec = fullFit.decompose(xVec);
    const catOffset = catAdj[cat] || 0;
    const logPred = fullFit.predict(xVec) + catOffset;
    const oddsRec = preOdds[i];
    const ifL = Math.max(100_000, Math.round(Math.exp(logPred)));
    const ev = Math.max(25_000, Math.round(ifL * oddsRec.odds));
    const band = conformal.byKind[kind] || conformal.global;

    const cautions: string[] = [];
    const cs = oddsModel.catStats[cat];
    if (p.listed_at === null) cautions.push('Listing date unreported (median-age prior)');
    if (p.change_7d !== null && Math.abs(p.change_7d) > 80) cautions.push(`Extreme 7d flow (${p.change_7d.toFixed(0)}%) bounded by tanh in odds`);
    if (ageDays !== null && ageDays > 900) cautions.push(`${(ageDays / 365).toFixed(1)} yrs untokened (lower remaining odds)`);
    if (cs && cs.n >= 8 && cs.tok / cs.n < 0.25) cautions.push(`${cat}: only ${((cs.tok / cs.n) * 100).toFixed(1)}% (${cs.tok}/${cs.n}) of peers record a token`);

    const pool = ((byCat.get(cat)?.length ?? 0) >= 3 ? byCat.get(cat) : byKind.get(kind)) || peers;
    const peerComps = pool.slice().sort((a: any, b: any) => Math.abs(a.logTvl - xVec[0]) - Math.abs(b.logTvl - xVec[0])).slice(0, 6)
      .map((cp: any) => ({ name: cp.name, category: cp.category, tvl_usd: cp.tvl, mcap_usd: cp.mcap, ratio: M.round3(cp.mcap / cp.tvl), ho_ratio: cp.heldOutRatio }));

    const draft = {
      slug: p.slug, name: p.name, category: cat, kind, chains: p.chains,
      tvl_usd: p.tvl_usd, change_7d: p.change_7d, listed_at: p.listed_at, age_days: ageDays,
      on_watchlist: watchSet.has(p.slug),
      tier: watchSet.has(p.slug) ? 'Watchlist' : p.tvl_usd >= snapshot.floor_usd ? 'Above Floor' : 'Early Gem',
      implied_value_usd: ev,
      ev_p25_usd: Math.max(10_000, Math.round(Math.max(50_000, Math.round(Math.exp(logPred + band.p25))) * oddsRec.odds)),
      ev_p75_usd: Math.min(1e14, Math.round(Math.min(1e14, Math.round(Math.exp(logPred + band.p75))) * oddsRec.odds)),
      ev_p10_usd: Math.max(5_000, Math.round(Math.max(25_000, Math.round(Math.exp(logPred + band.p10))) * oddsRec.odds)),
      ev_p90_usd: Math.min(1e14, Math.round(Math.min(1e14, Math.round(Math.exp(logPred + band.p90))) * oddsRec.odds)),
      if_launched_usd: ifL, implied_ratio: M.round2(ifL / Math.max(1, p.tvl_usd)),
      token_odds_pct: Math.round(oddsRec.odds * 100), odds_meta: oddsRec,
      boot_rank: boot.rankRanges[i], cautions, peer_comps: peerComps,
      factors: {
        intercept: M.round3(dec.intercept), tvl_term: M.round3(dec.terms[0] || 0),
        chain_term: M.round3(dec.terms[1] || 0), l2_term: M.round3(dec.terms[2] || 0),
        cat_term: M.round3(catOffset),
      },
    };
    const farm = M.buildCostedFarmPlan(draft, { p05DropPct });
    return { ...draft, farm_steps: farm.steps, farm_meta: farm };
  });

  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
  const ranked = scored.map((r, i) => ({ ...r, rank: i + 1 }));
  tradedAll.sort((a, b) => b.tvl_usd - a.tvl_usd || (b.mcap_usd || 0) - (a.mcap_usd || 0) || a.slug.localeCompare(b.slug));
  excludedPre.sort((a, b) => b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));

  const countVerdict = (v: string) => ranked.filter((r) => r.farm_meta.verdict === v).length;
  const placeboVal = ablation.find((a: any) => a.placebo);
  const summary = {
    asOf: snapshot.as_of, totalProtocols: snapshot.protocols.length,
    watchlistTotal: snapshot.watchlist.length, watchlistCovered: ranked.filter((r) => r.on_watchlist).length,
    scoredTotal: ranked.length, tradedTotal: tradedAll.length, tradedPeersFitted: peers.length,
    excludedPreTotal: excludedPre.length, reconciledSum: ranked.length + tradedAll.length + excludedPre.length,
    acct, p05DropPct,
    totalImpliedUsd: ranked.reduce((a, b) => a + b.implied_value_usd, 0),
    totalTvlUsd: ranked.reduce((a, b) => a + b.tvl_usd, 0),
    farmCount: countVerdict('FARM'), thinCount: countVerdict('THIN'), skipCount: countVerdict('SKIP'),
    chosenModel: chosenSpec.label,
    peerRefs: { medTvlUsd: Math.round(M.median(peers.map((r) => r.tvl))) },
    stdCoefficients: { tvl: M.round3(fullFit.beta[1] || 0), multiChain: M.round3(fullFit.beta[2] || 0), l2: M.round3(fullFit.beta[3] || 0) },
    tvlElasticity: M.round2((fullFit.beta[1] || 0) / (fullFit.stds[0] || 1)),
    bootSe: boot.se, bootRefits: boot.refits,
    conformalByKind: conformal.byKind,
    placeboWorseAll4: Boolean(placeboVal && placeboVal.looMae > chosenCv.looMae && placeboVal.wfMae > chosenCv.wfMae && placeboVal.k10Mae > chosenCv.k10Mae && placeboVal.lokoMae > chosenCv.lokoMae),
    fitParams: {
      beta: fullFit.beta, means: fullFit.means, stds: fullFit.stds, catAdj,
      odds: {
        globalRate: oddsModel.globalRate, fillAgeY: oddsModel.fillAgeY,
        horizonAgeY: oddsModel.horizonAgeY, catStats: oddsModel.catStats, fit: oddsModel.fit,
      },
    },
    cv: {
      looMult: chosenCv.looMult, wfMult: chosenCv.wfMult, k10Mult: chosenCv.k10Mult, lokoMult: chosenCv.lokoMult,
      looMae: chosenCv.looMae, wfMae: chosenCv.wfMae, k10Mae: chosenCv.k10Mae, lokoMae: chosenCv.lokoMae,
      wfN: chosenCv.wfN, calib: conformal.coverage,
    },
    valAblation: ablation.map((a: any, i: number) => ({
      label: a.label, role: a.role,
      looMult: a.looMult, wfMult: a.wfMult, k10Mult: a.k10Mult, lokoMult: a.lokoMult,
      looMae: a.looMae, wfMae: a.wfMae, k10Mae: a.k10Mae, lokoMae: a.lokoMae,
      selected: i === chosenIdx,
    })),
    oddsAblation: oddsModel.ablation,
    oddsMeta: { nClean: oddsModel.nClean, tokCount: oddsModel.tokCount, horizonY: M.round2(oddsModel.horizonAgeY) },
  };

  return {
    boardRows: ranked.map((r) => ({ slug: r.slug, name: r.name, rank: r.rank, implied_value_usd: r.implied_value_usd, farm_steps: r.farm_steps })),
    summary,
    dashboardPayload: {
      summary,
      kinds: [...new Set(ranked.map((r) => r.kind))].sort(),
      chains: [...new Set(ranked.flatMap((r) => r.chains))].sort(),
      rows: ranked, traded: tradedAll, excluded: excludedPre,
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
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14 || r.implied_value_usd > prev) return `value error at rank ${r.rank}`;
    prev = r.implied_value_usd;
    vals.add(r.implied_value_usd);
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) return `steps count error on ${r.slug}`;
    for (const s of r.farm_steps) {
      const len = String(s).trim().length;
      if (len < 20 || len > 600) return `step length ${len} on ${r.slug}`;
    }
  }
  if (vals.size < 2) return 'all implied values identical';
  for (const w of snapshot.watchlist) if (!seen.has(w)) return `missing watchlist slug ${w}`;
  return null;
}
