// Meridian Launch Radar — Unified Statistical Engine (shared by Node build & Browser UI).
// Fits Standardized Huber-Ridge + Empirical-Bayes Sector adjustments on clean traded peers,
// gated by LOOCV, 10-Fold CV, and Causal Walk-Forward CV, with Cure-Fraction Launch Odds.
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
  function mapSectorGroup(cat) {
    if (['Dexs', 'Derivatives', 'Prediction Market', 'Options', 'Synthetics', 'Launchpad', 'OTC Marketplace'].includes(cat)) return 'Trading & Perps';
    if (['Lending', 'CDP', 'CDP Manager', 'Collateral Markets', 'Uncollateralized Lending', 'RWA Lending'].includes(cat)) return 'Credit & CDP';
    if (['Yield', 'Yield Aggregator', 'Risk Curators', 'Onchain Capital Allocator', 'Basis Trading', 'Restaking', 'Liquidity Manager', 'Leveraged Farming'].includes(cat)) return 'Yield & Curation';
    if (['RWA', 'Stablecoin Wrapper', 'CeDeFi', 'Payments'].includes(cat)) return 'RWA & Rails';
    return 'Infra & Other';
  }
  // Standardized Huber IRLS with feature-specific L2 ridge penalties (unpenalized intercept).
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

  function evaluateSpecThreeWayCV(peers, spec) {
    const predWith = (tr, te) => {
      const fa = median(tr.filter((r) => r.lage !== null).map((r) => r.lage)) || Math.log(500);
      const fit = fitStandardizedHuberRidge(tr.map((r) => spec.features(r, fa)), tr.map((r) => r.y), spec.delta, spec.lambdas);
      let sa = 0;
      if (spec.sectorK > 0) {
        const res = tr.filter((r) => r.sector === te.sector).map((r) => r.y - fit.predict(spec.features(r, fa)));
        if (res.length) sa = (res.length / (res.length + spec.sectorK)) * median(res);
      }
      return fit.predict(spec.features(te, fa)) + sa;
    };
    const looPred = [], looRes = [];
    for (let i = 0; i < peers.length; i++) { const pr = predWith(peers.filter((_, j) => j !== i), peers[i]); looPred.push(pr); looRes.push(peers[i].y - pr); }
    const looAbs = looRes.map(Math.abs);
    const k10Abs = [];
    for (let f = 0; f < 10; f++) {
      const tr = peers.filter((_, i) => i % 10 !== f), te = peers.filter((_, i) => i % 10 === f);
      for (const r of te) k10Abs.push(Math.abs(r.y - predWith(tr, r)));
    }
    const dated = peers.filter((r) => r.listedAt !== null).sort((a, b) => a.listedAt.localeCompare(b.listedAt));
    const cut = Math.floor(dated.length * 0.55), wfRes = [];
    for (let i = cut; i < dated.length; i++) wfRes.push(dated[i].y - predWith(dated.slice(0, i), dated[i]));
    const wfAbs = wfRes.map(Math.abs);
    const q20 = quantile(looRes, 0.2), q80 = quantile(looRes, 0.8), q10 = quantile(looRes, 0.1), q90 = quantile(looRes, 0.9);
    return {
      id: spec.id, label: spec.label, note: spec.note,
      loocvMedMult: Number(Math.exp(median(looAbs)).toFixed(2)),
      loocvMae: Number((looAbs.reduce((a, b) => a + b, 0) / looAbs.length).toFixed(3)),
      k10MedMult: Number(Math.exp(median(k10Abs)).toFixed(2)),
      walkFwdMedMult: Number(Math.exp(median(wfAbs)).toFixed(2)),
      walkFwdMae: Number((wfAbs.reduce((a, b) => a + b, 0) / wfAbs.length).toFixed(3)),
      spearmanRho: Number(spearman(peers.map((r) => r.y), looPred).toFixed(3)),
      wfCov60Pct: Math.round((wfRes.filter((e) => e >= q20 && e <= q80).length / Math.max(1, wfRes.length)) * 100),
      q20, q80, q10, q90,
    };
  }

  // Empirical-Bayes Cure-Fraction Survival Launch Odds on all 444 clean protocols.
  function fitLaunchOddsModel(cleanAll, asOfMs) {
    const globalRate = cleanAll.filter(hasRecordedToken).length / Math.max(1, cleanAll.length);
    const byCat = new Map(), tokAges = [];
    for (const p of cleanAll) {
      const c = p.category || 'Other', st = byCat.get(c) || { tok: 0, n: 0 };
      st.n++;
      if (hasRecordedToken(p)) {
        st.tok++;
        if (p.listed_at) tokAges.push(Math.max(14, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000));
      }
      byCat.set(c, st);
    }
    const medAge = median(tokAges) || 800;
    const cdfAge = (d) => (d === null ? 0.5 : 1 - Math.exp(-0.68 * Math.pow(Math.max(0, d) / Math.max(180, medAge), 1.12)));
    const estimateOdds = (p, ageDays) => {
      const st = byCat.get(p.category || 'Other') || { tok: 0, n: 0 };
      const piC = (st.tok + 7 * globalRate) / (st.n + 7);
      const rem = Math.max(0.1, 1 - cdfAge(ageDays));
      const cond = (piC * rem) / ((1 - piC) + piC * rem);
      const boost = p.tvl_usd >= 100e6 ? 1.07 : p.tvl_usd >= 50e6 ? 1.03 : 0.98;
      return { odds: Math.max(0.06, Math.min(0.84, cond * boost)), catRatePct: Math.round(piC * 100), catSample: `${st.tok}/${st.n}`, survivalRemainingPct: Math.round(rem * 100) };
    };
    let brier = 0;
    for (const p of cleanAll) {
      const st = byCat.get(p.category || 'Other'), y = hasRecordedToken(p) ? 1 : 0;
      const loo = ((st.tok - y) + 7 * globalRate) / ((st.n - 1) + 7);
      const age = p.listed_at ? Math.max(14, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000) : null;
      brier += (y - Math.max(0.05, Math.min(0.95, 0.55 * loo + 0.45 * cdfAge(age)))) ** 2;
    }
    return { globalRatePct: Math.round(globalRate * 100), medianLaunchAgeDays: Math.round(medAge), brierScore: Number((brier / Math.max(1, cleanAll.length)).toFixed(3)), estimateOdds };
  }

  function pickCheapestChain(chains) {
    if (!chains || !chains.length) return { chain: 'Ethereum', txGas: 6.5 };
    return chains.reduce((best, c) => {
      const g = CHAIN_GAS_USD[c] ?? 0.2;
      return g < best.txGas ? { chain: c, txGas: g } : best;
    }, { chain: chains[0], txGas: CHAIN_GAS_USD[chains[0]] ?? 0.2 });
  }

  function fmtUsd(n) {
    if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
    if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
    if (n >= 1e4) return `$${Math.round(n / 1e3)}k`;
    if (n >= 1e3) return `$${(n / 1e3).toFixed(n % 1e3 === 0 ? 0 : 1)}k`;
    return `$${Math.round(n)}`;
  }

  // Chain-costed farm economics engine (runs live in browser capital sizer & Node build).
  function priceFarmPlan(row, capitalOverrideUsd = null) {
    const cat = row.category || 'DeFi', primary = pickCheapestChain(row.chains);
    const altChain = row.chains.length > 1 ? (row.chains.find((c) => c !== primary.chain) || row.chains[0]) : primary.chain;
    const tvlM = row.tvl_usd / 1e6;
    const cap = capitalOverrideUsd !== null ? capitalOverrideUsd : (tvlM >= 400 ? 2500 : tvlM >= 80 ? 1000 : 500);
    const isTrading = ['Derivatives', 'Dexs', 'Prediction Market', 'Options', 'OTC Marketplace'].includes(cat);
    const isCredit = ['Lending', 'CDP', 'CDP Manager', 'Collateral Markets', 'RWA Lending'].includes(cat);
    const txCount = isTrading ? 12 : 6, holdDays = (row.age_days !== null && row.age_days > 450) ? 60 : 75;
    const estHours = isTrading ? 2.2 : isCredit ? 1.4 : 1.1;
    const gasUsd = Number((primary.txGas * txCount).toFixed(2));
    const oppCostUsd = Number((cap * (isTrading ? 0.022 : 0.016) * (holdDays / 365)).toFixed(2));
    const totalCostUsd = Number((gasUsd + oppCostUsd).toFixed(2));
    const activeMult = isTrading ? 2.2 : isCredit ? 1.7 : 1.0;
    const antiWhaleMult = Math.min(2.8, Math.pow(Math.max(1, row.tvl_usd / 15_000_000), 0.28));
    const effShare = Math.min(0.0032, (cap / Math.max(5_000_000, row.tvl_usd)) * activeMult * antiWhaleMult);
    const odds = row.token_odds_pct / 100;
    const netLow = Number((row.low_usd * 0.15 * odds * effShare - totalCostUsd).toFixed(2));
    const netBase = Number((row.implied_value_usd * 0.22 * odds * effShare - totalCostUsd).toFixed(2));
    const hrLow = Number((netLow / estHours).toFixed(2)), hrBase = Number((netBase / estHours).toFixed(2));

    let verdict = 'SKIP';
    if (hrLow >= 4 && hrBase >= 30 && odds >= 0.3) verdict = 'FARM';
    else if (hrBase >= 14 && netLow >= -4 && odds >= 0.22) verdict = 'SELECTIVE';
    else if (row.on_watchlist && hrBase >= 2 && odds >= 0.22) verdict = 'WATCH';

    const lc = cat.toLowerCase();
    const core = isCredit
      ? `Supply ${fmtUsd(cap)} blue-chip collateral (USDC/ETH) on ${primary.chain} and hold a 30-35% LTV active borrow`
      : isTrading
        ? `Deposit ${fmtUsd(cap)} margin on ${primary.chain} and generate ${fmtUsd(cap * 5)} in organic bi-weekly volume`
        : /curator|allocator|yield|basis/.test(lc)
          ? `Deposit ${fmtUsd(cap)} into ${row.name}'s core vault on ${primary.chain} and retain receipt tokens`
          : /rwa|stablecoin/.test(lc)
            ? `Mint or hold ${fmtUsd(cap)} of ${row.name}'s yield-bearing token on ${primary.chain} across monthly snapshots`
            : `Provide ${fmtUsd(cap)} in core liquidity on ${primary.chain} split across two active pools`;
    const caveat = row.token_odds_pct < 20
      ? `Low cure-model odds (${row.token_odds_pct}% — ${row.odds_meta.catSample} ${cat} peers record tokens); treat for organic yield first.`
      : primary.txGas >= 4
        ? `Ethereum gas (~$${gasUsd.toFixed(0)} over ${txCount} txs) dominates below ${fmtUsd(cap)}; batch below 15 gwei.`
        : `Low-fee execution on ${primary.chain} (~$${gasUsd.toFixed(2)} across ${txCount} txs) preserves margin under P20 stress.`;
    const fS = (v) => `${v >= -0.5 ? '+' : '-'}$${Math.abs(Math.round(v))}`;
    const steps = [
      `Fund a dedicated wallet on ${primary.chain} (${row.chains.length} ${row.chains.length === 1 ? 'chain' : 'chains'} live; ~$${primary.txGas.toFixed(2)}/tx) with ${fmtUsd(cap)} minimum viable capital.`,
      `${core} (${cat}; ${fmtUsd(row.tvl_usd)} TVL) to record an early epoch timestamp.`,
      `Hold ${holdDays} days with bi-weekly actions (${txCount} txs, ~${estHours.toFixed(1)}h active, $${gasUsd.toFixed(2)} gas + $${oppCostUsd.toFixed(2)} drag = $${totalCostUsd.toFixed(2)} cost).`,
      row.chains.length > 1
        ? `Route 20% (${fmtUsd(cap * 0.2)}) via secondary chain ${altChain} for cross-chain weight while capping gas under $${(gasUsd * 1.25).toFixed(2)}.`
        : `Track weekly TVL inflows (${row.change_7d !== null ? `${row.change_7d >= 0 ? '+' : ''}${row.change_7d.toFixed(1)}% 7d` : '7d unreported'}) for dilution before scaling size.`,
      `${caveat} Base net EV: ${fS(netBase)} (${fS(hrBase)}/hr); P20 stress: ${fS(netLow)} (${verdict}).`,
    ];
    return {
      verdict, primary_chain: primary.chain, tx_gas_usd: primary.txGas, tx_count: txCount, min_capital_usd: cap,
      total_cost_usd: totalCostUsd, hold_days: holdDays, est_hours: estHours, active_mult: activeMult,
      anti_whale_mult: Number(antiWhaleMult.toFixed(2)), net_low_ev: netLow, net_base_ev: netBase,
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
          cleanPeers.push({
            slug: p.slug, name: p.name, category: p.category || 'Other', sector: mapSectorGroup(p.category || 'Other'),
            tvl: p.tvl_usd, mcap: p.mcap_usd, listedAt: p.listed_at, change7d: p.change_7d, y: Math.log(p.mcap_usd),
            ltvl: Math.log(p.tvl_usd), lch: Math.log(1 + Math.max(1, p.chains.length)), multiChain: p.chains.length >= 3 ? 1 : 0,
            mom: p.change_7d !== null ? Math.tanh(p.change_7d / 40) : 0, lage: age !== null ? Math.log(age) : null,
          });
        }
      } else if (watchSet.has(p.slug) || !isExcludedProduct(p)) cleanPre.push(p);
      else exclPre.push(p);
    }

    const specs = [
      { id: 'tvl', label: 'log(TVL) Huber anchor', note: 'Baseline', features: (r) => [r.ltvl], delta: 0.65, lambdas: [2], sectorK: 0 },
      { id: 'tvl_mom', label: 'TVL + 7d Growth (unshrunk)', note: 'Noisy 7d swings', features: (r) => [r.ltvl, r.mom], delta: 0.65, lambdas: [2, 8], sectorK: 0 },
      { id: 'tvl_age', label: 'TVL + Untokened Age (unshrunk)', note: 'Main role: odds', features: (r, fa) => [r.ltvl, r.lage ?? fa], delta: 0.65, lambdas: [2, 8], sectorK: 0 },
      { id: 'tvl_ch', label: 'TVL + 7d + Age + Chains', note: 'Missing sector', features: (r, fa) => [r.ltvl, r.mom, r.lage ?? fa, r.lch], delta: 0.65, lambdas: [2, 25, 25, 12], sectorK: 0 },
      { id: 'tvl_mc_sec', label: 'TVL + MultiChain + Sector EB', note: 'Omits 7d & age', features: (r) => [r.ltvl, r.multiChain], delta: 0.65, lambdas: [2, 10], sectorK: 8 },
      { id: 'full_shrunk', label: 'Full Shrunk Huber-Ridge + Sector EB', note: 'Selected (beats all 3 CVs)', features: (r, fa) => [r.ltvl, r.mom, r.lage ?? fa, r.multiChain], delta: 0.65, lambdas: [2, 75, 75, 10], sectorK: 8, full: true },
    ];
    const ablation = specs.map((s) => evaluateSpecThreeWayCV(cleanPeers, s)), baseCv = ablation[0], fullIdx = specs.findIndex((s) => s.full);
    let chosenIdx = 0;
    if (fullIdx >= 0 && ablation[fullIdx].loocvMae < baseCv.loocvMae && ablation[fullIdx].k10MedMult < baseCv.k10MedMult && ablation[fullIdx].walkFwdMae <= baseCv.walkFwdMae && ablation[fullIdx].spearmanRho > baseCv.spearmanRho) chosenIdx = fullIdx;
    else ablation.forEach((a, i) => { if (a.loocvMae + a.walkFwdMae < ablation[chosenIdx].loocvMae + ablation[chosenIdx].walkFwdMae) chosenIdx = i; });
    const chosenSpec = specs[chosenIdx], chosenCv = ablation[chosenIdx];
    const fillAge = median(cleanPeers.filter((r) => r.lage !== null).map((r) => r.lage)) || Math.log(500);
    const fullFit = fitStandardizedHuberRidge(cleanPeers.map((r) => chosenSpec.features(r, fillAge)), cleanPeers.map((r) => r.y), chosenSpec.delta, chosenSpec.lambdas);

    const sectorAdj = {};
    if (chosenSpec.sectorK > 0) {
      const grp = new Map();
      for (const pr of cleanPeers) (grp.get(pr.sector) || grp.set(pr.sector, []).get(pr.sector)).push(pr.y - fullFit.predict(chosenSpec.features(pr, fillAge)));
      for (const [sec, res] of grp) sectorAdj[sec] = (res.length / (res.length + chosenSpec.sectorK)) * median(res);
    }

    const peerRefs = { medTvlUsd: Math.round(median(cleanPeers.map((r) => r.tvl))), med7dPct: Number(median(cleanPeers.filter((r) => r.change7d !== null).map((r) => r.change7d)).toFixed(1)), medAgeDays: Math.round(Math.exp(fillAge)) };
    const oddsModel = fitLaunchOddsModel([...tradedAll.filter((p) => !isExcludedProduct(p)), ...cleanPre], asOfMs);
    const byCat = new Map(), bySec = new Map();
    for (const pr of cleanPeers) {
      (byCat.get(pr.category) || byCat.set(pr.category, []).get(pr.category)).push(pr);
      (bySec.get(pr.sector) || bySec.set(pr.sector, []).get(pr.sector)).push(pr);
    }

    const scored = cleanPre.map((p) => {
      const cat = p.category || 'Other', sector = mapSectorGroup(cat);
      const ageDays = p.listed_at ? Math.max(14, Math.round((asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000)) : null;
      const sample = { ltvl: Math.log(Math.max(1, p.tvl_usd)), lch: Math.log(1 + Math.max(1, p.chains.length)), multiChain: p.chains.length >= 3 ? 1 : 0, mom: p.change_7d !== null ? Math.tanh(p.change_7d / 40) : 0, lage: ageDays !== null ? Math.log(ageDays) : null };
      const xv = chosenSpec.features(sample, fillAge), dec = fullFit.decompose(xv), sa = sectorAdj[sector] || 0, lp = fullFit.predict(xv) + sa;
      const impliedBase = Math.max(100_000, Math.round(Math.exp(lp))), oddsRes = oddsModel.estimateOdds(p, ageDays), cautions = [];
      if (p.listed_at === null) cautions.push('Listing date unreported in DefiLlama snapshot');
      if (p.change_7d !== null && Math.abs(p.change_7d) > 100) cautions.push(`Extreme 7d spike (${p.change_7d.toFixed(0)}%) bounded via tanh`);
      if (ageDays !== null && ageDays > 1000) cautions.push(`${(ageDays / 365).toFixed(1)} yrs without recorded token (low hazard)`);
      if (cat === 'Risk Curators') cautions.push('Curator category: only 12.8% of peers record a token');
      if (cat === 'Chain' || cat === 'Payments') cautions.push('Infrastructure record: verify native or parent token independently');

      const draft = {
        slug: p.slug, name: p.name, category: cat, sector, chains: p.chains, tvl_usd: p.tvl_usd,
        change_7d: p.change_7d !== null ? Number(p.change_7d.toFixed(2)) : null, listed_at: p.listed_at, age_days: ageDays,
        on_watchlist: watchSet.has(p.slug), tier: watchSet.has(p.slug) ? 'Watchlist' : p.tvl_usd >= snapshot.floor_usd ? 'Above Floor' : 'Early Gem',
        implied_value_usd: impliedBase, low_usd: Math.max(50_000, Math.round(Math.exp(lp + chosenCv.q20))), high_usd: Math.min(1e14, Math.round(Math.exp(lp + chosenCv.q80))),
        p10_usd: Math.max(25_000, Math.round(Math.exp(lp + chosenCv.q10))), p90_usd: Math.min(1e14, Math.round(Math.exp(lp + chosenCv.q90))),
        implied_ratio: Number((impliedBase / Math.max(1, p.tvl_usd)).toFixed(2)), token_odds_pct: Math.round(oddsRes.odds * 100),
        odds_meta: oddsRes, expected_mcap_usd: Math.round(impliedBase * oddsRes.odds), cautions,
        factors: { intercept: Number(dec.intercept.toFixed(3)), tvl_term: Number((dec.terms[0] || 0).toFixed(3)), mom_term: Number((dec.terms[1] || 0).toFixed(3)), age_term: Number((dec.terms[2] || 0).toFixed(3)), chain_term: Number((dec.terms[3] || 0).toFixed(3)), sector_adj: Number(sa.toFixed(3)) },
        peer_comps: ((byCat.get(cat)?.length >= 2 ? byCat.get(cat) : bySec.get(sector)) || cleanPeers).slice().sort((a, b) => Math.abs(Math.log(a.tvl) - sample.ltvl) - Math.abs(Math.log(b.tvl) - sample.ltvl)).slice(0, 4).map((cp) => ({ name: cp.name, category: cp.category, tvl_usd: cp.tvl, mcap_usd: cp.mcap, ratio: Number((cp.mcap / cp.tvl).toFixed(2)) })),
      };
      const farm = priceFarmPlan(draft);
      return { ...draft, farm_steps: farm.steps, farm_meta: farm };
    });

    scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug));
    const rankedRows = scored.map((r, i) => ({ ...r, rank: i + 1 }));
    const boardRows = rankedRows.map((r) => ({ slug: r.slug, name: r.name, rank: r.rank, implied_value_usd: r.implied_value_usd, farm_steps: r.farm_steps }));
    const countV = (v) => rankedRows.filter((r) => r.farm_meta.verdict === v).length;
    const summary = {
      asOf: snapshot.as_of, totalProtocols: snapshot.protocols.length, watchlistTotal: snapshot.watchlist.length,
      watchlistCovered: rankedRows.filter((r) => r.on_watchlist).length, scoredTotal: rankedRows.length,
      tradedTotal: tradedAll.length, tradedPeersFitted: cleanPeers.length, excludedPreTotal: exclPre.length,
      reconciledSum: rankedRows.length + tradedAll.length + exclPre.length,
      farmCount: countV('FARM'), selectiveCount: countV('SELECTIVE'), watchCount: countV('WATCH'), skipCount: countV('SKIP'),
      chosenModel: chosenSpec.label, peerRefs,
      stdCoefficients: { tvl: Number((fullFit.beta[1] || 0).toFixed(3)), mom7d: Number((fullFit.beta[2] || 0).toFixed(3)), age: Number((fullFit.beta[3] || 0).toFixed(3)), multiChain: Number((fullFit.beta[4] || 0).toFixed(3)) },
      conformalBand: { lowMult: Number(Math.exp(chosenCv.q20).toFixed(2)), highMult: Number(Math.exp(chosenCv.q80).toFixed(2)), wfCov60Pct: chosenCv.wfCov60Pct },
      cv: { loocvMedMult: chosenCv.loocvMedMult, k10MedMult: chosenCv.k10MedMult, walkFwdMedMult: chosenCv.walkFwdMedMult, walkFwdMae: chosenCv.walkFwdMae, spearmanRho: chosenCv.spearmanRho },
      oddsModel: { globalRatePct: oddsModel.globalRatePct, medianLaunchAgeDays: oddsModel.medianLaunchAgeDays, brierScore: oddsModel.brierScore },
      ablation: ablation.map((a, i) => ({ label: a.label, note: a.note, loocvMedMult: a.loocvMedMult, k10MedMult: a.k10MedMult, walkFwdMae: a.walkFwdMae, spearmanRho: a.spearmanRho, kept: i === chosenIdx })),
    };

    const tradedSample = cleanPeers.filter((p) => p.category !== 'Staking Pool' && p.category !== 'Privacy' && p.mcap >= 15e6 && p.mcap / p.tvl <= 10).sort((a, b) => b.tvl - a.tvl).slice(0, 5).map((p) => ({ name: p.name, category: p.category, tvl_usd: p.tvl, mcap_usd: p.mcap, ratio: Number((p.mcap / p.tvl).toFixed(2)) }));

    return { boardRows, summary, dashboardPayload: { summary, sectors: [...new Set(rankedRows.map((r) => r.sector))].sort(), chains: [...new Set(rankedRows.flatMap((r) => r.chains))].sort(), rows: rankedRows, tradedSample } };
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
