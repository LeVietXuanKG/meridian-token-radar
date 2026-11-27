// Meridian Launch Radar v3 — Unified Statistical & Farm Engine (Node & Browser).
// Exports Huber-Ridge fitter, 2-test held-out CV (LOO + Walk-Forward), age-decay launch odds,
// browser-side formula verification ($0 drift), and exact dated 6-step pro-rata farm schedules.
(function initMeridianModel(root) {
  'use strict';

  const EXCL_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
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
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const quantile = (a, q) => {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y), p = Math.max(0, Math.min(s.length - 1, q * (s.length - 1)));
    const lo = Math.floor(p), hi = Math.ceil(p);
    return s[lo] + (s[hi] - s[lo]) * (p - lo);
  };
  const r2 = (v) => Number(v.toFixed(2));
  const r3 = (v) => Number(v.toFixed(3));

  function spearmanRankCorr(xs, ys) {
    const rk = (v) => { const ix = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]), o = new Array(v.length); ix.forEach((x, k) => { o[x[1]] = k; }); return o; };
    const rx = rk(xs), ry = rk(ys), mx = mean(rx), my = mean(ry);
    let num = 0, dx = 0, dy = 0;
    for (let i = 0; i < rx.length; i++) { num += (rx[i] - mx) * (ry[i] - my); dx += (rx[i] - mx) ** 2; dy += (ry[i] - my) ** 2; }
    return dx > 0 && dy > 0 ? num / Math.sqrt(dx * dy) : 0;
  }

  const isExcludedProduct = (p) => EXCL_CATS.has(p.category || '') || EXCL_CEX.test(p.name) || EXCL_WORD.test(p.name) || EXCL_VER.test(p.name);
  const hasRecordedToken = (p) => p.gecko_id !== null || p.symbol !== null || (p.mcap_usd !== null && p.mcap_usd > 0);
  function mapSectorKind(c) {
    if (['Dexs', 'Derivatives', 'Prediction Market', 'Options', 'Synthetics', 'Launchpad', 'OTC Marketplace'].includes(c)) return 'Trading';
    if (['Lending', 'CDP', 'CDP Manager', 'Collateral Markets', 'Uncollateralized Lending', 'RWA Lending'].includes(c)) return 'Credit';
    if (['Yield', 'Yield Aggregator', 'Risk Curators', 'Onchain Capital Allocator', 'Basis Trading', 'Restaking', 'Liquidity Manager', 'Leveraged Farming'].includes(c)) return 'Yield';
    return ['RWA', 'Stablecoin Wrapper', 'CeDeFi', 'Payments'].includes(c) ? 'RWA' : 'Infra';
  }
  function fmtUsd(n) {
    return n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `$${Math.round(n / 1e3)}k` : n >= 1e3 ? `$${(n / 1e3).toFixed(n % 1e3 === 0 ? 0 : 1)}k` : `$${Math.round(n)}`;
  }

  function fitHuberRidge(Xraw, y, delta, lambdas, iters = 36) {
    const n = Xraw.length, d = Xraw[0].length;
    const means = Array.from({ length: d }, (_, j) => mean(Xraw.map((r) => r[j])));
    const stds = Array.from({ length: d }, (_, j) => Math.sqrt(mean(Xraw.map((r) => (r[j] - means[j]) ** 2))) || 1);
    const X = Xraw.map((row) => [1, ...row.map((v, j) => (v - means[j]) / stds[j])]);
    const p = d + 1, w = new Float64Array(n).fill(1);
    let beta = new Array(p).fill(0);

    for (let it = 0; it < iters; it++) {
      const A = Array.from({ length: p }, () => new Array(p).fill(0)), b = new Array(p).fill(0);
      for (let i = 0; i < n; i++) {
        const wi = w[i], row = X[i];
        for (let j = 0; j < p; j++) { b[j] += wi * row[j] * y[i]; for (let k = 0; k < p; k++) A[j][k] += wi * row[j] * row[k]; }
      }
      for (let j = 1; j < p; j++) A[j][j] += lambdas[j - 1] || 0;
      const aug = A.map((row, i) => [...row, b[i]]);
      for (let c = 0; c < p; c++) {
        let piv = c;
        for (let r = c + 1; r < p; r++) if (Math.abs(aug[r][c]) > Math.abs(aug[piv][c])) piv = r;
        [aug[c], aug[piv]] = [aug[piv], aug[c]];
        const dg = Math.abs(aug[c][c]) > 1e-10 ? aug[c][c] : 1e-10;
        for (let k = c; k <= p; k++) aug[c][k] /= dg;
        for (let r = 0; r < p; r++) if (r !== c) { const f = aug[r][c]; for (let k = c; k <= p; k++) aug[r][k] -= f * aug[c][k]; }
      }
      beta = aug.map((row) => row[p]);
      for (let i = 0; i < n; i++) {
        let pr = 0; for (let j = 0; j < p; j++) pr += X[i][j] * beta[j];
        const ae = Math.abs(y[i] - pr);
        w[i] = ae <= delta ? 1 : delta / ae;
      }
    }
    return {
      beta, means, stds,
      predict(xr) { let s = beta[0]; for (let j = 0; j < d; j++) s += beta[j + 1] * ((xr[j] - means[j]) / stds[j]); return s; },
      decompose(xr) { return { intercept: beta[0], terms: xr.map((v, j) => beta[j + 1] * ((v - means[j]) / stds[j])) }; },
    };
  }

  function evaluateHeldOutCV(peers, spec) {
    const predOOS = (tr, te) => {
      const fa = median(tr.filter((r) => r.lage !== null).map((r) => r.lage)) || Math.log(500);
      const fit = fitHuberRidge(tr.map((r) => spec.features(r, fa)), tr.map((r) => r.y), spec.delta, spec.lambdas);
      let adj = 0;
      if (spec.kindK > 0) {
        const res = tr.filter((r) => r.kind === te.kind).map((r) => r.y - fit.predict(spec.features(r, fa)));
        if (res.length) adj = (res.length / (res.length + spec.kindK)) * median(res);
      }
      return fit.predict(spec.features(te, fa)) + adj;
    };
    const looPred = [], looRes = [];
    for (let i = 0; i < peers.length; i++) {
      const pr = predOOS(peers.filter((_, j) => j !== i), peers[i]);
      looPred.push(pr); looRes.push({ kind: peers[i].kind, err: peers[i].y - pr });
    }
    const looErrs = looRes.map((r) => r.err), looAbs = looErrs.map(Math.abs);
    const dated = peers.filter((r) => r.listedAt !== null).sort((a, b) => a.listedAt.localeCompare(b.listedAt));
    const cut = Math.floor(dated.length * 0.5), wfRes = [];
    for (let i = cut; i < dated.length; i++) wfRes.push({ kind: dated[i].kind, err: dated[i].y - predOOS(dated.slice(0, i), dated[i]) });
    const wfAbs = wfRes.map((r) => Math.abs(r.err));

    const g10 = quantile(looErrs, 0.1), g20 = quantile(looErrs, 0.2), g80 = quantile(looErrs, 0.8), g90 = quantile(looErrs, 0.9);
    const kindBands = {};
    for (const k of ['Trading', 'Credit', 'Yield', 'RWA', 'Infra']) {
      const sub = looRes.filter((r) => r.kind === k).map((r) => r.err), w = sub.length / (sub.length + 8);
      const bl = (q, fb) => (sub.length >= 4 ? w * quantile(sub, q) + (1 - w) * fb : fb);
      kindBands[k] = { n: sub.length, q10: bl(0.1, g10), q20: bl(0.2, g20), q80: bl(0.8, g80), q90: bl(0.9, g90) };
    }
    const wfCov = wfRes.filter((r) => r.err >= kindBands[r.kind].q20 && r.err <= kindBands[r.kind].q80).length;
    return {
      id: spec.id, label: spec.label, role: spec.role,
      loocvMedMult: r2(Math.exp(median(looAbs))), loocvMae: r3(mean(looAbs)),
      walkFwdMedMult: r2(Math.exp(median(wfAbs))), walkFwdMae: r3(mean(wfAbs)), walkFwdN: wfRes.length,
      spearmanRho: r3(spearmanRankCorr(peers.map((r) => r.y), looPred)),
      wfCovKindPct: Math.round((wfCov / Math.max(1, wfRes.length)) * 100), kindBands,
    };
  }

  function fitLaunchOdds(cleanAll, asOfMs) {
    const tokTotal = cleanAll.filter(hasRecordedToken).length, globalRate = tokTotal / Math.max(1, cleanAll.length);
    const byCat = new Map(), ages = [];
    for (const p of cleanAll) {
      const c = p.category || 'Other', st = byCat.get(c) || { tok: 0, n: 0 }; st.n += 1;
      if (hasRecordedToken(p)) { st.tok += 1; if (p.listed_at) ages.push(Math.max(14, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000)); }
      byCat.set(c, st);
    }
    const medAge = Math.round(median(ages) || 800);
    const cdf = (d) => (d == null ? 0.5 : 1 - Math.exp(-0.68 * Math.pow(Math.max(0, d) / Math.max(180, medAge), 1.12)));
    const estimateOdds = (p, ageDays) => {
      const st = byCat.get(p.category || 'Other') || { tok: 0, n: 0 }, piC = (st.tok + 7 * globalRate) / (st.n + 7), rem = Math.max(0.1, 1 - cdf(ageDays));
      const post = (piC * rem) / ((1 - piC) + piC * rem), sc = p.tvl_usd >= 100e6 ? 1.07 : p.tvl_usd >= 50e6 ? 1.03 : 0.98;
      return { odds: Math.max(0.06, Math.min(0.84, post * sc)), catRatePct: Math.round(piC * 100), catSample: `${st.tok}/${st.n}`, survivalRemainingPct: Math.round(rem * 100) };
    };
    let bN = 0, bC = 0, bA = 0, bB = 0; const n = Math.max(1, cleanAll.length);
    for (const p of cleanAll) {
      const st = byCat.get(p.category || 'Other'), y = hasRecordedToken(p) ? 1 : 0, gL = (tokTotal - y) / Math.max(1, n - 1);
      const cL = ((st.tok - y) + 7 * gL) / ((st.n - 1) + 7), age = p.listed_at ? Math.max(14, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000) : null;
      const aL = Math.max(0.05, Math.min(0.95, cdf(age))), pB = Math.max(0.05, Math.min(0.95, 0.55 * cL + 0.45 * aL));
      bN += (y - gL) ** 2; bC += (y - cL) ** 2; bA += (y - aL) ** 2; bB += (y - pB) ** 2;
    }
    return {
      nClean: cleanAll.length, globalRate, medianLaunchAgeDays: medAge, catStats: Object.fromEntries(byCat), estimateOdds,
      brier: { naive: Number((bN / n).toFixed(4)), catOnly: Number((bC / n).toFixed(4)), ageOnly: Number((bA / n).toFixed(4)), catPlusAge: Number((bB / n).toFixed(4)) },
    };
  }

  // Independent browser-side formula verification ($0 drift vs board.json).
  function recomputeRowValuation(row, fp) {
    const xr = [Math.log(Math.max(1, row.tvl_usd)), row.chains.length >= 3 ? 1 : 0, row.change_7d != null ? Math.tanh(row.change_7d / 35) : 0];
    let lp = fp.beta[0];
    for (let j = 0; j < xr.length; j++) lp += fp.beta[j + 1] * ((xr[j] - fp.means[j]) / fp.stds[j]);
    const ifLaunchedUsd = Math.max(100_000, Math.round(Math.exp(lp)));
    const st = fp.odds.catStats[row.category || 'Other'] || { tok: 0, n: 0 }, piC = (st.tok + 7 * fp.odds.globalRate) / (st.n + 7);
    const cdf = row.age_days == null ? 0.5 : 1 - Math.exp(-0.68 * Math.pow(Math.max(0, row.age_days) / Math.max(180, fp.odds.medianLaunchAgeDays), 1.12));
    const rem = Math.max(0.1, 1 - cdf), post = (piC * rem) / ((1 - piC) + piC * rem);
    const odds = Math.max(0.06, Math.min(0.84, post * (row.tvl_usd >= 100e6 ? 1.07 : row.tvl_usd >= 50e6 ? 1.03 : 0.98)));
    return { ifLaunchedUsd, odds, impliedValueUsd: Math.max(25_000, Math.round(ifLaunchedUsd * odds)) };
  }

  function pickCheapestChain(chains) {
    if (!chains || !chains.length) return { chain: 'Ethereum', txGas: 6.5 };
    return chains.reduce((b, c) => { const g = CHAIN_GAS_USD[c] ?? 0.2; return g < b.txGas ? { chain: c, txGas: g } : b; }, { chain: chains[0], txGas: CHAIN_GAS_USD[chains[0]] ?? 0.2 });
  }

  // Exact dated 6-step farm plan where per-step cost & minutes reconcile to totals.
  function buildFarmSchedule(row, capOverride = null) {
    const cat = row.category || 'DeFi', primary = pickCheapestChain(row.chains);
    const alt = row.chains.length > 1 ? (row.chains.find((c) => c !== primary.chain) || row.chains[0]) : null;
    const isTr = ['Derivatives', 'Dexs', 'Prediction Market', 'Options', 'OTC Marketplace'].includes(cat);
    const isCr = ['Lending', 'CDP', 'CDP Manager', 'Collateral Markets', 'RWA Lending'].includes(cat);
    const txSplit = isTr ? [1, 2, 6, 1, 1, 1] : [1, 1, 2, 0, 1, 1], txCount = txSplit.reduce((a, b) => a + b, 0);
    const stepMins = isTr ? [10, 20, 48, 12, 15, 15] : isCr ? [10, 15, 24, 10, 15, 10] : [10, 15, 18, 8, 11, 10];
    const totalMins = stepMins.reduce((a, b) => a + b, 0), estHours = r2(totalMins / 60), holdDays = row.age_days !== null && row.age_days > 450 ? 60 : 75;
    const gasUsd = r2(primary.txGas * txCount), drag = (isTr ? 0.025 : 0.018) * (holdDays / 365);
    const retB = (row.implied_value_usd * 0.18) / Math.max(5e6, row.tvl_usd), retL = (row.ev_low_usd * 0.12) / Math.max(5e6, row.tvl_usd);
    const spB = retB - drag, spL = retL - drag, aprB = Number((retB * (365 / holdDays) * 100).toFixed(1)), aprL = Number((retL * (365 / holdDays) * 100).toFixed(1));
    const rawMinCap = spB > 0 ? Math.max(500, Math.ceil((gasUsd + 15 * estHours) / spB / 250) * 250) : null;
    const evalCap = capOverride !== null ? capOverride : (rawMinCap !== null ? Math.min(25_000, rawMinCap) : 2500);
    const opp = r2(evalCap * drag), tot = r2(gasUsd + opp), netB = r2(evalCap * spB - gasUsd), netL = r2(evalCap * spL - gasUsd);
    const hrB = r2(netB / estHours), hrL = r2(netL / estHours), odds = row.token_odds_pct / 100;

    let verdict = 'SKIP';
    if (spL > 0 && rawMinCap !== null && rawMinCap <= 10_000 && hrL >= 2.0 && odds >= 0.30) verdict = 'FARM';
    else if (spB > 0 && rawMinCap !== null && rawMinCap <= 7500 && aprB >= 8 && hrB >= 12 && odds >= 0.25) verdict = 'SELECTIVE';
    else if (row.on_watchlist && spB > 0 && odds >= 0.22) verdict = 'WATCH';

    const lc = cat.toLowerCase();
    const core = isCr ? `Supply ${fmtUsd(evalCap)} USDC/ETH collateral on ${row.name} (${primary.chain}) at 30% LTV`
      : isTr ? `Deposit ${fmtUsd(evalCap)} margin on ${row.name} (${primary.chain}) for ${fmtUsd(evalCap * 4)} bi-weekly volume`
        : /curator|allocator|yield|basis/.test(lc) ? `Deposit ${fmtUsd(evalCap)} into ${row.name}'s core vault on ${primary.chain}`
          : /rwa|stablecoin/.test(lc) ? `Mint and hold ${fmtUsd(evalCap)} of ${row.name}'s yield-bearing asset on ${primary.chain}`
            : `Provide ${fmtUsd(evalCap)} liquidity in ${row.name}'s primary pool on ${primary.chain}`;
    const sg = txSplit.map((c) => r2(c * primary.txGas)), hc = r2(opp * 0.5), rc = r2(opp - hc), mid = Math.round(holdDays * 0.5);
    const fS = (v) => `${v >= 0 ? '+' : '-'}$${Math.abs(Math.round(v))}`, dN = row.change_7d != null ? `${row.change_7d >= 0 ? '+' : ''}${row.change_7d.toFixed(1)}% 7d` : '7d unreported';
    const mk = (w, a, cU, cL, m) => ({ window: w, action: a, costUsd: cU, costLabel: cL, mins: m, timeLabel: `${m}m` });
    const schedule = [
      mk('Day 0', `Fund dedicated wallet on ${primary.chain} ($${primary.txGas.toFixed(2)}/tx) with ${fmtUsd(evalCap)} (${rawMinCap ? `C_min ${fmtUsd(rawMinCap)}` : 'dilution-negative'}).`, sg[0], `$${sg[0].toFixed(2)} gas (1 tx)`, stepMins[0]),
      mk('Day 1', `${core} to record early epoch timestamp on ${fmtUsd(row.tvl_usd)} TVL.`, sg[1], `$${sg[1].toFixed(2)} gas (${txSplit[1]} tx)`, stepMins[1]),
      mk(`Days 2-${mid}`, isTr ? `Execute ${txSplit[2]} spaced trades across ${Math.round(mid / 7)} weekly snapshots.` : `Hold through ${Math.round(mid / 7)} weekly snapshots with ${txSplit[2]} check-ins.`, r2(sg[2] + hc), `$${sg[2].toFixed(2)} gas + $${hc.toFixed(2)} carry`, stepMins[2]),
      mk(`Day ${mid}`, alt ? `Mirror 20% (${fmtUsd(evalCap * 0.2)}) on ${alt} (${row.chains.length} chains) and audit dilution (${dN}).` : `Audit TVL dilution (${dN}) and verify active points balance.`, r2(sg[3] + rc), sg[3] > 0 ? `$${sg[3].toFixed(2)} gas + $${rc.toFixed(2)} carry` : `$${rc.toFixed(2)} hold carry`, stepMins[3]),
      mk(`Day ${holdDays}`, `Verify rewards on ${row.name}'s official portal; ${verdict === 'SKIP' ? 'skip top-up (APR below carry).' : `APR ${aprB}% base / ${aprL}% P20.`}`, sg[4], `$${sg[4].toFixed(2)} verify tx`, stepMins[4]),
      mk(`Day ${holdDays + 2}`, `Unwind ${fmtUsd(evalCap)} on ${primary.chain} & archive txs; Net EV ${fS(netB)} (${fS(hrB)}/hr), P20 ${fS(netL)} (${verdict}).`, sg[5], `$${sg[5].toFixed(2)} unwind gas`, stepMins[5]),
    ];
    return {
      verdict, primary_chain: primary.chain, tx_gas_usd: primary.txGas, tx_count: txCount, min_capital_usd: evalCap, raw_min_cap: rawMinCap,
      gas_usd: gasUsd, opp_cost_usd: opp, total_cost_usd: tot, hold_days: holdDays, total_mins: totalMins, est_hours: estHours,
      apr_base_pct: aprB, apr_low_pct: aprL, net_ev_per_hour: hrL, net_base_per_hour: hrB, schedule,
      steps: schedule.map((s) => `[${s.window}] ${s.action} Cost: ${s.costLabel}. Time: ${s.timeLabel}.`),
    };
  }

  root.MeridianModel = {
    EXCL_CATS, EXCL_CEX, EXCL_WORD, CHAIN_GAS_USD,
    median, r2, r3, isExcludedProduct, hasRecordedToken, mapSectorKind, fmtUsd,
    fitHuberRidge, evaluateHeldOutCV, fitLaunchOdds, recomputeRowValuation, buildFarmSchedule,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
