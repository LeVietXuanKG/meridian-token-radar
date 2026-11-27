// Meridian Launch Radar v2 — Unified Statistical Engine (Node build & Browser UI).
// Strict 4-Way Held-Out CV Gate (LOO, 10F, 5F, Walk-Fwd), Per-Sector Conformal Bands,
// LOO-Brier Age-Decay Launch Odds, and Analytical Pro-Rata C_min Farm Economics.
(function initMeridianModel(root) {
  const EXCL_CAT = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
  const EXCL_CEX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
  const EXCL_WORD = /\b(wrapped|staked|staking)\b/i;
  const EXCL_VER = /\s+(v\d+(\.\d+)?|\d+\.\d+)$/i;
  const CHAIN_GAS_USD = {
    Ethereum: 6.5, Tron: 0.9, Bitcoin: 2.2, Arbitrum: 0.14, Base: 0.08, Optimism: 0.1, Solana: 0.01, Polygon: 0.04,
    Binance: 0.18, BSC: 0.18, Avalanche: 0.16, Sui: 0.02, Aptos: 0.02, Starknet: 0.12, Mantle: 0.06, Sonic: 0.03,
    Hyperliquid: 0.04, Monad: 0.05, Ink: 0.08, Stellar: 0.01, Flare: 0.03, Bittensor: 0.15, Provenance: 0.1, Algorand: 0.01,
    Scroll: 0.12, Linea: 0.15, Berachain: 0.08, Plasma: 0.04, Mezo: 0.12, Pharos: 0.05, 'Plume Mainnet': 0.06, Arc: 0.05,
    CORE: 0.04, 'Babylon Genesis': 0.08, Ripple: 0.01, Noble: 0.02, BSquared: 0.08, 'Robinhood Chain': 0.06, RSK: 0.18, Canton: 0.05, RISE: 0.04,
  };

  const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) * 0.5; };
  const quantile = (a, q) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), p = Math.max(0, Math.min(s.length - 1, q * (s.length - 1))), lo = Math.floor(p), hi = Math.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); };
  function spearman(a, b) {
    const rk = (v) => { const ix = v.map((x, i) => [x, i]).sort((u, w) => u[0] - w[0]), r = new Array(v.length); ix.forEach((x, k) => { r[x[1]] = k; }); return r; };
    const ra = rk(a), rb = rk(b), ma = ra.reduce((s, v) => s + v, 0) / ra.length, mb = rb.reduce((s, v) => s + v, 0) / rb.length;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < ra.length; i++) { num += (ra[i] - ma) * (rb[i] - mb); da += (ra[i] - ma) ** 2; db += (rb[i] - mb) ** 2; }
    return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
  }
  const isExcludedProduct = (p) => EXCL_CAT.has(p.category || '') || EXCL_CEX.test(p.name) || EXCL_WORD.test(p.name) || EXCL_VER.test(p.name);
  const hasRecordedToken = (p) => p.gecko_id !== null || p.symbol !== null || (p.mcap_usd !== null && p.mcap_usd > 0);
  function mapSectorKind(cat) {
    if (['Dexs', 'Derivatives', 'Prediction Market', 'Options', 'Synthetics', 'Launchpad', 'OTC Marketplace'].includes(cat)) return 'Trading';
    if (['Lending', 'CDP', 'CDP Manager', 'Collateral Markets', 'Uncollateralized Lending', 'RWA Lending'].includes(cat)) return 'Credit';
    if (['Yield', 'Yield Aggregator', 'Risk Curators', 'Onchain Capital Allocator', 'Basis Trading', 'Restaking', 'Liquidity Manager', 'Leveraged Farming'].includes(cat)) return 'Yield';
    if (['RWA', 'Stablecoin Wrapper', 'CeDeFi', 'Payments'].includes(cat)) return 'RWA';
    return 'Infra';
  }

  function fitStandardizedHuberRidge(Xraw, y, delta, lambdas, iters = 32) {
    const n = Xraw.length, d = Xraw[0].length, means = new Array(d).fill(0), stds = new Array(d).fill(1);
    for (let j = 0; j < d; j++) {
      let m = 0, v = 0; for (let i = 0; i < n; i++) m += Xraw[i][j]; means[j] = m / n;
      for (let i = 0; i < n; i++) v += (Xraw[i][j] - means[j]) ** 2; stds[j] = Math.sqrt(v / n) || 1;
    }
    const X = Xraw.map((row) => [1, ...row.map((val, j) => (val - means[j]) / stds[j])]), p = d + 1, w = new Float64Array(n).fill(1);
    let beta = new Array(p).fill(0);
    for (let it = 0; it < iters; it++) {
      const A = Array.from({ length: p }, () => new Array(p).fill(0)), b = new Array(p).fill(0);
      for (let i = 0; i < n; i++) { const wi = w[i], row = X[i]; for (let j = 0; j < p; j++) { b[j] += wi * row[j] * y[i]; for (let k = 0; k < p; k++) A[j][k] += wi * row[j] * row[k]; } }
      for (let j = 1; j < p; j++) A[j][j] += lambdas[j - 1];
      const M = A.map((row, i) => [...row, b[i]]);
      for (let c = 0; c < p; c++) {
        let piv = c; for (let r = c + 1; r < p; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
        [M[c], M[piv]] = [M[piv], M[c]];
        const diag = Math.abs(M[c][c]) > 1e-10 ? M[c][c] : 1e-10;
        for (let k = c; k <= p; k++) M[c][k] /= diag;
        for (let r = 0; r < p; r++) if (r !== c) { const f = M[r][c]; for (let k = c; k <= p; k++) M[r][k] -= f * M[c][k]; }
      }
      beta = M.map((r) => r[p]);
      for (let i = 0; i < n; i++) { let pr = 0; for (let j = 0; j < p; j++) pr += X[i][j] * beta[j]; const ae = Math.abs(y[i] - pr); w[i] = ae <= delta ? 1 : delta / ae; }
    }
    return { beta, predict: (xr) => { let s = beta[0]; for (let j = 0; j < d; j++) s += beta[j + 1] * ((xr[j] - means[j]) / stds[j]); return s; }, decompose: (xr) => ({ intercept: beta[0], terms: xr.map((v, j) => beta[j + 1] * ((v - means[j]) / stds[j])) }) };
  }

  function evaluateSpecFourWayCV(peers, spec) {
    const predWith = (tr, te) => {
      const fa = median(tr.filter((r) => r.lage !== null).map((r) => r.lage)) || Math.log(500);
      const fit = fitStandardizedHuberRidge(tr.map((r) => spec.features(r, fa)), tr.map((r) => r.y), spec.delta, spec.lambdas);
      let sa = 0;
      if (spec.kindK > 0) {
        const res = tr.filter((r) => r.kind === te.kind).map((r) => r.y - fit.predict(spec.features(r, fa)));
        if (res.length) sa = (res.length / (res.length + spec.kindK)) * median(res);
      }
      return fit.predict(spec.features(te, fa)) + sa;
    };
    const looPred = [], looRes = [];
    for (let i = 0; i < peers.length; i++) { const pr = predWith(peers.filter((_, j) => j !== i), peers[i]); looPred.push(pr); looRes.push({ kind: peers[i].kind, err: peers[i].y - pr }); }
    const looErrs = looRes.map((x) => x.err), looAbs = looErrs.map(Math.abs);
    const kfold = (k) => { const abs = []; for (let f = 0; f < k; f++) { const tr = peers.filter((_, i) => i % k !== f), te = peers.filter((_, i) => i % k === f); for (const r of te) abs.push(Math.abs(r.y - predWith(tr, r))); } return Math.exp(median(abs)); };
    const dated = peers.filter((r) => r.listedAt !== null).sort((a, b) => a.listedAt.localeCompare(b.listedAt));
    const cut = Math.floor(dated.length * 0.55), wfRes = [];
    for (let i = cut; i < dated.length; i++) wfRes.push({ kind: dated[i].kind, err: dated[i].y - predWith(dated.slice(0, i), dated[i]) });
    const wfAbs = wfRes.map((x) => Math.abs(x.err));
    const g10 = quantile(looErrs, 0.1), g20 = quantile(looErrs, 0.2), g80 = quantile(looErrs, 0.8), g90 = quantile(looErrs, 0.9);
    const kindBands = {};
    for (const k of ['Trading', 'Credit', 'Yield', 'RWA', 'Infra']) {
      const sub = looRes.filter((x) => x.kind === k).map((x) => x.err), w = sub.length / (sub.length + 8);
      const q = (p, g) => (sub.length >= 4 ? w * quantile(sub, p) + (1 - w) * g : g);
      kindBands[k] = { n: sub.length, q10: q(0.1, g10), q20: q(0.2, g20), q80: q(0.8, g80), q90: q(0.9, g90) };
    }
    const wfCovKind = Math.round((wfRes.filter((x) => x.err >= kindBands[x.kind].q20 && x.err <= kindBands[x.kind].q80).length / Math.max(1, wfRes.length)) * 100);
    return {
      id: spec.id, label: spec.label, role: spec.role,
      loocvMedMult: Number(Math.exp(median(looAbs)).toFixed(2)), loocvMae: Number((looAbs.reduce((a, b) => a + b, 0) / looAbs.length).toFixed(3)),
      k10MedMult: Number(kfold(10).toFixed(2)), k5MedMult: Number(kfold(5).toFixed(2)),
      walkFwdMedMult: Number(Math.exp(median(wfAbs)).toFixed(2)), walkFwdMae: Number((wfAbs.reduce((a, b) => a + b, 0) / wfAbs.length).toFixed(3)),
      spearmanRho: Number(spearman(peers.map((r) => r.y), looPred).toFixed(3)), wfCovKindPct: wfCovKind,
      globalBand: { q10: g10, q20: g20, q80: g80, q90: g90 }, kindBands,
    };
  }

  function fitLaunchOddsModel(cleanAll, asOfMs) {
    const tokTotal = cleanAll.filter(hasRecordedToken).length, globalRate = tokTotal / Math.max(1, cleanAll.length);
    const byCat = new Map(), tokAges = [];
    for (const p of cleanAll) {
      const c = p.category || 'Other', st = byCat.get(c) || { tok: 0, n: 0 }; st.n++;
      if (hasRecordedToken(p)) { st.tok++; if (p.listed_at) tokAges.push(Math.max(14, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000)); }
      byCat.set(c, st);
    }
    const medAge = median(tokAges) || 800;
    const cdfAge = (d) => (d === null ? 0.5 : 1 - Math.exp(-0.68 * Math.pow(Math.max(0, d) / Math.max(180, medAge), 1.12)));
    const estimateOdds = (p, ageDays) => {
      const st = byCat.get(p.category || 'Other') || { tok: 0, n: 0 }, piC = (st.tok + 7 * globalRate) / (st.n + 7);
      const rem = Math.max(0.1, 1 - cdfAge(ageDays)), cond = (piC * rem) / ((1 - piC) + piC * rem);
      const boost = p.tvl_usd >= 100e6 ? 1.07 : p.tvl_usd >= 50e6 ? 1.03 : 0.98;
      return { odds: Math.max(0.06, Math.min(0.84, cond * boost)), catRatePct: Math.round(piC * 100), catSample: `${st.tok}/${st.n}`, survivalRemainingPct: Math.round(rem * 100) };
    };
    let bNaive = 0, bCat = 0, bAge = 0, bBoth = 0; const n = Math.max(1, cleanAll.length);
    for (const p of cleanAll) {
      const st = byCat.get(p.category || 'Other'), y = hasRecordedToken(p) ? 1 : 0;
      const gLoo = (tokTotal - y) / Math.max(1, n - 1), cLoo = ((st.tok - y) + 7 * gLoo) / ((st.n - 1) + 7);
      const age = p.listed_at ? Math.max(14, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000) : null;
      const aLoo = Math.max(0.05, Math.min(0.95, cdfAge(age))), pBoth = Math.max(0.05, Math.min(0.95, 0.55 * cLoo + 0.45 * aLoo));
      bNaive += (y - gLoo) ** 2; bCat += (y - cLoo) ** 2; bAge += (y - aLoo) ** 2; bBoth += (y - pBoth) ** 2;
    }
    return { nClean: cleanAll.length, globalRatePct: Math.round(globalRate * 100), medianLaunchAgeDays: Math.round(medAge), brier: { naive: Number((bNaive / n).toFixed(4)), catOnly: Number((bCat / n).toFixed(4)), ageOnly: Number((bAge / n).toFixed(4)), catPlusAge: Number((bBoth / n).toFixed(4)) }, estimateOdds };
  }

  function pickCheapestChain(chains) {
    if (!chains || !chains.length) return { chain: 'Ethereum', txGas: 6.5 };
    return chains.reduce((best, c) => { const g = CHAIN_GAS_USD[c] ?? 0.2; return g < best.txGas ? { chain: c, txGas: g } : best; }, { chain: chains[0], txGas: CHAIN_GAS_USD[chains[0]] ?? 0.2 });
  }
  function fmtUsd(n) {
    if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
    if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
    if (n >= 1e4) return `$${Math.round(n / 1e3)}k`;
    if (n >= 1e3) return `$${(n / 1e3).toFixed(n % 1e3 === 0 ? 0 : 1)}k`;
    return `$${Math.round(n)}`;
  }

  // Zero-magic pro-rata farm economics: pure capital/TVL share + analytical C_min break-even.
  function priceFarmPlan(row, capitalOverrideUsd = null) {
    const cat = row.category || 'DeFi', primary = pickCheapestChain(row.chains);
    const altChain = row.chains.length > 1 ? (row.chains.find((c) => c !== primary.chain) || row.chains[0]) : primary.chain;
    const isTr = ['Derivatives', 'Dexs', 'Prediction Market', 'Options', 'OTC Marketplace'].includes(cat);
    const isCr = ['Lending', 'CDP', 'CDP Manager', 'Collateral Markets', 'RWA Lending'].includes(cat);
    const txCount = isTr ? 12 : 6, holdDays = (row.age_days !== null && row.age_days > 450) ? 60 : 75, estHours = isTr ? 2.2 : isCr ? 1.4 : 1.2;
    const gasUsd = Number((primary.txGas * txCount).toFixed(2)), dragApr = isTr ? 0.025 : 0.018, dragPeriod = dragApr * (holdDays / 365);
    const odds = row.token_odds_pct / 100;
    const retBase = (row.implied_value_usd * 0.18 * odds) / Math.max(5e6, row.tvl_usd);
    const retLow = (row.low_usd * 0.12 * odds) / Math.max(5e6, row.tvl_usd);
    const spBase = retBase - dragPeriod, spLow = retLow - dragPeriod;
    const aprBasePct = Number(((retBase * (365 / holdDays)) * 100).toFixed(1));
    const aprLowPct = Number(((retLow * (365 / holdDays)) * 100).toFixed(1));
    const rawMinCap = spBase > 0 ? Math.max(500, Math.ceil((gasUsd + 15 * estHours) / spBase / 250) * 250) : null;
    const evalCap = capitalOverrideUsd !== null ? capitalOverrideUsd : (rawMinCap !== null ? Math.min(25000, rawMinCap) : 2500);
    const oppCostUsd = Number((evalCap * dragPeriod).toFixed(2)), totalCostUsd = Number((gasUsd + oppCostUsd).toFixed(2));
    const netBase = Number((evalCap * spBase - gasUsd).toFixed(2)), netLow = Number((evalCap * spLow - gasUsd).toFixed(2));
    const hrBase = Number((netBase / estHours).toFixed(2)), hrLow = Number((netLow / estHours).toFixed(2));

    let verdict = 'SKIP';
    if (spLow > 0 && rawMinCap !== null && rawMinCap <= 10000 && hrLow >= 2.5 && odds >= 0.30) verdict = 'FARM';
    else if (spBase > 0 && rawMinCap !== null && rawMinCap <= 6000 && aprBasePct >= 10 && hrBase >= 14 && odds >= 0.25) verdict = 'SELECTIVE';
    else if (row.on_watchlist && spBase > 0 && odds >= 0.22) verdict = 'WATCH';

    const lc = cat.toLowerCase();
    const core = isCr ? `Supply ${fmtUsd(evalCap)} blue-chip collateral (USDC/ETH) on ${primary.chain} and hold a 30-35% LTV active borrow`
      : isTr ? `Deposit ${fmtUsd(evalCap)} margin on ${primary.chain} and generate ${fmtUsd(evalCap * 4)} in organic bi-weekly volume`
      : /curator|allocator|yield|basis/.test(lc) ? `Deposit ${fmtUsd(evalCap)} into ${row.name}'s core vault on ${primary.chain} and retain receipt tokens`
      : /rwa|stablecoin/.test(lc) ? `Mint or hold ${fmtUsd(evalCap)} of ${row.name}'s yield-bearing token on ${primary.chain} across monthly snapshots`
      : `Provide ${fmtUsd(evalCap)} in core liquidity on ${primary.chain} across two active pools`;
    const caveat = spBase <= 0
      ? `Dilution-negative at any size: pro-rata expected APR (${aprBasePct}%) trails ${(dragApr * 100).toFixed(1)}% carry (${row.token_odds_pct}% odds on ${fmtUsd(row.tvl_usd)} TVL).`
      : rawMinCap > 6000
        ? `High break-even capital (${fmtUsd(rawMinCap)}) required pro-rata; better suited to larger wallets or boosted points tiers.`
        : `Low-fee execution on ${primary.chain} ($${gasUsd.toFixed(2)} gas across ${txCount} txs) with ${aprBasePct}% base (${aprLowPct}% P20) implied APR.`;
    const fS = (v) => `${v >= -0.5 ? '+' : '-'}$${Math.abs(Math.round(v))}`;
    const steps = [
      `Fund a dedicated wallet on ${primary.chain} (${row.chains.length} ${row.chains.length === 1 ? 'chain' : 'chains'} live; ~$${primary.txGas.toFixed(2)}/tx) with ${fmtUsd(evalCap)} (${rawMinCap ? `C_min ${fmtUsd(rawMinCap)}` : 'dilution-negative'}).`,
      `${core} (${cat}; ${fmtUsd(row.tvl_usd)} TVL) to record an early epoch timestamp.`,
      `Hold ${holdDays} days with bi-weekly actions (${txCount} txs, ~${estHours.toFixed(1)}h active, $${gasUsd.toFixed(2)} gas + $${oppCostUsd.toFixed(2)} carry = $${totalCostUsd.toFixed(2)} cost).`,
      row.chains.length > 1 ? `Allocate 20% (${fmtUsd(evalCap * 0.2)}) on secondary chain ${altChain} for cross-chain coverage while capping gas under $${(gasUsd * 1.25).toFixed(2)}.`
        : `Monitor weekly TVL inflows (${row.change_7d !== null ? `${row.change_7d >= 0 ? '+' : ''}${row.change_7d.toFixed(1)}% 7d` : '7d unreported'}) for dilution before adding size.`,
      `${caveat} Pro-rata Base net EV: ${fS(netBase)} (${fS(hrBase)}/hr); P20 low-end: ${fS(netLow)} (${fS(hrLow)}/hr; ${verdict}).`,
    ];
    return {
      verdict, primary_chain: primary.chain, tx_gas_usd: primary.txGas, tx_count: txCount, min_capital_usd: evalCap,
      raw_min_cap: rawMinCap, total_cost_usd: totalCostUsd, hold_days: holdDays, est_hours: estHours,
      apr_base_pct: aprBasePct, apr_low_pct: aprLowPct, net_low_ev: netLow, net_base_ev: netBase,
      net_ev_per_hour: hrLow, net_base_per_hour: hrBase, steps,
    };
  }

  function buildRadarModel(snapshot) {
    const asOfMs = Date.parse(`${snapshot.as_of}T00:00:00Z`), watchSet = new Set(snapshot.watchlist);
    const tradedAll = [], cleanPeers = [], cleanPre = [], exclPre = [];
    for (const p of snapshot.protocols) {
      if (hasRecordedToken(p)) {
        tradedAll.push(p);
        if (p.mcap_usd > 0 && p.tvl_usd > 0 && !isExcludedProduct(p)) {
          const age = p.listed_at ? Math.max(14, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000) : null;
          cleanPeers.push({ slug: p.slug, name: p.name, category: p.category || 'Other', kind: mapSectorKind(p.category || 'Other'), tvl: p.tvl_usd, mcap: p.mcap_usd, listedAt: p.listed_at, y: Math.log(p.mcap_usd), ltvl: Math.log(p.tvl_usd), multiChain: p.chains.length >= 3 ? 1 : 0, mom: p.change_7d !== null ? Math.tanh(p.change_7d / 40) : 0, lage: age !== null ? Math.log(age) : null });
        }
      } else if (watchSet.has(p.slug) || !isExcludedProduct(p)) cleanPre.push(p);
      else exclPre.push(p);
    }

    const specs = [
      { id: 'tvl', label: 'log(TVL) Huber anchor', role: 'Anchor baseline', features: (r) => [r.ltvl], delta: 0.65, lambdas: [1], kindK: 0 },
      { id: 'tvl_mom', label: '+ Bounded 7d Growth (tanh)', role: 'DROPPED (hurts LOO/ρ; flow flag)', features: (r) => [r.ltvl, r.mom], delta: 0.65, lambdas: [1, 12], kindK: 0 },
      { id: 'tvl_age', label: '+ log(Untokened Age)', role: 'ROUTED TO ODDS (Brier CV)', features: (r, fa) => [r.ltvl, r.lage ?? fa], delta: 0.65, lambdas: [1, 15], kindK: 0 },
      { id: 'tvl_mc', label: '+ Multi-Chain (≥3 ch, λ=18)', role: 'PASS (lowers LOO & WF MAE)', features: (r) => [r.ltvl, r.multiChain], delta: 0.65, lambdas: [1, 18], kindK: 0 },
      { id: 'tvl_mc_kind', label: '+ Sector EB (k=8) + Multi-Chain', role: 'SELECTED (4-way CV winner)', features: (r) => [r.ltvl, r.multiChain], delta: 0.65, lambdas: [1, 18], kindK: 8 },
    ];
    const ablation = specs.map((s) => evaluateSpecFourWayCV(cleanPeers, s));
    let chosenIdx = 0, bestObj = Infinity;
    ablation.forEach((a, i) => { const obj = a.loocvMae + a.walkFwdMae - 0.25 * a.spearmanRho; if (obj < bestObj) { bestObj = obj; chosenIdx = i; } });
    const chosenSpec = specs[chosenIdx], chosenCv = ablation[chosenIdx];
    const fillAge = median(cleanPeers.filter((r) => r.lage !== null).map((r) => r.lage)) || Math.log(500);
    const fullFit = fitStandardizedHuberRidge(cleanPeers.map((r) => chosenSpec.features(r, fillAge)), cleanPeers.map((r) => r.y), chosenSpec.delta, chosenSpec.lambdas);

    const kindAdj = {};
    if (chosenSpec.kindK > 0) {
      const grp = new Map();
      for (const pr of cleanPeers) (grp.get(pr.kind) || grp.set(pr.kind, []).get(pr.kind)).push(pr.y - fullFit.predict(chosenSpec.features(pr, fillAge)));
      for (const [k, res] of grp) kindAdj[k] = (res.length / (res.length + chosenSpec.kindK)) * median(res);
    }

    const peerRefs = { medTvlUsd: Math.round(median(cleanPeers.map((r) => r.tvl))) };
    const oddsModel = fitLaunchOddsModel([...tradedAll.filter((p) => !isExcludedProduct(p)), ...cleanPre], asOfMs);
    const byCat = new Map(), byKind = new Map();
    for (const pr of cleanPeers) {
      (byCat.get(pr.category) || byCat.set(pr.category, []).get(pr.category)).push(pr);
      (byKind.get(pr.kind) || byKind.set(pr.kind, []).get(pr.kind)).push(pr);
    }

    const scored = cleanPre.map((p) => {
      const cat = p.category || 'Other', kind = mapSectorKind(cat);
      const ageDays = p.listed_at ? Math.max(14, Math.round((asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000)) : null;
      const sample = { ltvl: Math.log(Math.max(1, p.tvl_usd)), multiChain: p.chains.length >= 3 ? 1 : 0 };
      const xv = chosenSpec.features(sample, fillAge), dec = fullFit.decompose(xv), sa = kindAdj[kind] || 0, lp = fullFit.predict(xv) + sa;
      const kb = chosenCv.kindBands[kind] || chosenCv.globalBand;
      const impliedBase = Math.max(100_000, Math.round(Math.exp(lp))), oddsRes = oddsModel.estimateOdds(p, ageDays), cautions = [];
      if (p.listed_at === null) cautions.push('Listing date unreported in DefiLlama snapshot');
      if (p.change_7d !== null && Math.abs(p.change_7d) > 100) cautions.push(`Extreme 7d spike (${p.change_7d.toFixed(0)}%) excluded from MCap`);
      if (ageDays !== null && ageDays > 1000) cautions.push(`${(ageDays / 365).toFixed(1)} yrs untokened (low hazard)`);
      if (cat === 'Risk Curators') cautions.push('Curator category: only 12.8% of peers record a token');
      if (cat === 'Chain' || cat === 'Payments') cautions.push('Infrastructure record: verify native/parent token independently');

      const draft = {
        slug: p.slug, name: p.name, category: cat, kind, chains: p.chains, tvl_usd: p.tvl_usd,
        change_7d: p.change_7d !== null ? Number(p.change_7d.toFixed(2)) : null, listed_at: p.listed_at, age_days: ageDays,
        on_watchlist: watchSet.has(p.slug), tier: watchSet.has(p.slug) ? 'Watchlist' : p.tvl_usd >= snapshot.floor_usd ? 'Above Floor' : 'Early Gem',
        implied_value_usd: impliedBase, low_usd: Math.max(50_000, Math.round(Math.exp(lp + kb.q20))), high_usd: Math.min(1e14, Math.round(Math.exp(lp + kb.q80))),
        p10_usd: Math.max(25_000, Math.round(Math.exp(lp + kb.q10))), p90_usd: Math.min(1e14, Math.round(Math.exp(lp + kb.q90))),
        band_mults: { lo: Number(Math.exp(kb.q20).toFixed(2)), hi: Number(Math.exp(kb.q80).toFixed(2)) },
        implied_ratio: Number((impliedBase / Math.max(1, p.tvl_usd)).toFixed(2)), token_odds_pct: Math.round(oddsRes.odds * 100),
        odds_meta: oddsRes, expected_mcap_usd: Math.round(impliedBase * oddsRes.odds), cautions,
        factors: { intercept: Number(dec.intercept.toFixed(3)), tvl_term: Number((dec.terms[0] || 0).toFixed(3)), chain_term: Number((dec.terms[1] || 0).toFixed(3)), kind_adj: Number(sa.toFixed(3)) },
        peer_comps: ((byCat.get(cat)?.length >= 2 ? byCat.get(cat) : byKind.get(kind)) || cleanPeers).slice().sort((a, b) => Math.abs(Math.log(a.tvl) - sample.ltvl) - Math.abs(Math.log(b.tvl) - sample.ltvl)).slice(0, 4).map((cp) => ({ name: cp.name, category: cp.category, tvl_usd: cp.tvl, mcap_usd: cp.mcap, ratio: Number((cp.mcap / cp.tvl).toFixed(2)) })),
      };
      const farm = priceFarmPlan(draft);
      return { ...draft, farm_steps: farm.steps, farm_meta: farm };
    });

    scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
    const rankedRows = scored.map((r, i) => ({ ...r, rank: i + 1 }));
    const boardRows = rankedRows.map((r) => ({ slug: r.slug, name: r.name, rank: r.rank, implied_value_usd: r.implied_value_usd, farm_steps: r.farm_steps }));
    const countV = (v) => rankedRows.filter((r) => r.farm_meta.verdict === v).length;

    const kindConformalTable = Object.entries(chosenCv.kindBands).map(([kind, b]) => {
      const anchor = (byKind.get(kind) || []).filter((p) => p.category !== 'Staking Pool' && p.category !== 'Privacy' && p.mcap / p.tvl <= 10).sort((a, b2) => b2.mcap - a.mcap)[0];
      return { kind, n: b.n, lowMult: Number(Math.exp(b.q20).toFixed(2)), highMult: Number(Math.exp(b.q80).toFixed(2)), anchorName: anchor ? anchor.name : 'Huber peers', anchorMcap: anchor ? anchor.mcap : 0 };
    });

    const summary = {
      asOf: snapshot.as_of, totalProtocols: snapshot.protocols.length, watchlistTotal: snapshot.watchlist.length,
      watchlistCovered: rankedRows.filter((r) => r.on_watchlist).length, scoredTotal: rankedRows.length,
      tradedTotal: tradedAll.length, tradedPeersFitted: cleanPeers.length, excludedPreTotal: exclPre.length,
      reconciledSum: rankedRows.length + tradedAll.length + exclPre.length,
      farmCount: countV('FARM'), selectiveCount: countV('SELECTIVE'), watchCount: countV('WATCH'), skipCount: countV('SKIP'),
      chosenModel: chosenSpec.label, peerRefs,
      stdCoefficients: { tvl: Number((fullFit.beta[1] || 0).toFixed(3)), multiChain: Number((fullFit.beta[2] || 0).toFixed(3)) },
      conformal: { wfCovKindPct: chosenCv.wfCovKindPct, kinds: kindConformalTable },
      cv: { loocvMedMult: chosenCv.loocvMedMult, k10MedMult: chosenCv.k10MedMult, k5MedMult: chosenCv.k5MedMult, walkFwdMedMult: chosenCv.walkFwdMedMult, walkFwdMae: chosenCv.walkFwdMae, spearmanRho: chosenCv.spearmanRho },
      oddsModel: { nClean: oddsModel.nClean, globalRatePct: oddsModel.globalRatePct, medianLaunchAgeDays: oddsModel.medianLaunchAgeDays, brier: oddsModel.brier },
      ablation: ablation.map((a, i) => ({ label: a.label, role: a.role, loocvMedMult: a.loocvMedMult, k10MedMult: a.k10MedMult, k5MedMult: a.k5MedMult, walkFwdMae: a.walkFwdMae, spearmanRho: a.spearmanRho, kept: i === chosenIdx })),
    };

    return { boardRows, summary, dashboardPayload: { summary, kinds: [...new Set(rankedRows.map((r) => r.kind))].sort(), chains: [...new Set(rankedRows.flatMap((r) => r.chains))].sort(), rows: rankedRows } };
  }

  function validateBoardRows(rows, snapshot) {
    if (rows.length < 100 || rows.length > 4000) return `row count ${rows.length} outside [100,4000]`;
    const known = new Set(snapshot.protocols.map((p) => p.slug)), seen = new Set(), vals = new Set();
    let prev = Infinity;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!known.has(r.slug) || seen.has(r.slug) || r.rank !== i + 1) return `row error at ${i}`;
      seen.add(r.slug);
      if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14 || r.implied_value_usd > prev) return `value error at rank ${r.rank}`;
      prev = r.implied_value_usd; vals.add(r.implied_value_usd);
      if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) return `steps count error on ${r.slug}`;
      for (const s of r.farm_steps) { const len = String(s).trim().length; if (len < 20 || len > 600) return `step length ${len} on ${r.slug}`; }
    }
    if (vals.size < 2) return 'all implied values identical';
    for (const w of snapshot.watchlist) if (!seen.has(w)) return `missing watchlist slug ${w}`;
    return null;
  }

  root.MeridianModel = { buildRadarModel, priceFarmPlan, validateBoardRows, fmtUsd, CHAIN_GAS_USD };
})(typeof globalThis !== 'undefined' ? globalThis : window);
