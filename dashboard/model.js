// Meridian Launch Radar v6 — Unified Statistical & Farm Engine (shared verbatim by Node & Browser).
// Huber-Ridge IRLS (delta=0.7, ridge=[0.5,12,25]), L2 Logistic Odds (lam=6), $0-drift verifier, T-bill-gated farm plans.
(function initMeridianModel(root) {
  'use strict';
  const EXCL_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
  const EXCL_CEX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
  const EXCL_WORD = /\b(wrapped|staked|staking)\b/i, EXCL_VER = /\s+(v\d+(\.\d+)?|\d+\.\d+)$/i;
  const CHAIN_GAS_USD = {
    Ethereum: 6.5, Tron: 0.9, Bitcoin: 2.2, Arbitrum: 0.14, Base: 0.08, Optimism: 0.1, Solana: 0.01, Polygon: 0.04,
    Binance: 0.18, BSC: 0.18, Avalanche: 0.16, Sui: 0.02, Aptos: 0.02, Starknet: 0.12, Mantle: 0.06, Sonic: 0.03,
    Hyperliquid: 0.04, Monad: 0.05, Ink: 0.08, Stellar: 0.01, Flare: 0.03, Bittensor: 0.15, Provenance: 0.1, Algorand: 0.01,
    Scroll: 0.12, Linea: 0.15, Berachain: 0.08, Plasma: 0.04, Mezo: 0.12, Pharos: 0.05, 'Plume Mainnet': 0.06, Arc: 0.05,
    CORE: 0.04, 'Babylon Genesis': 0.08, Ripple: 0.01, Noble: 0.02, BSquared: 0.08, 'Robinhood Chain': 0.06, RSK: 0.18, Canton: 0.05, RISE: 0.04,
  };
  const VAL_SPECS = [
    { id: 'flat', label: 'Flat median MCap/TVL', role: 'baseline', features: null, lambdas: [], catK: 0 },
    { id: 'tvl', label: '+ Size curve, ln(TVL)', role: 'kept', features: (r) => [r.ltvl], lambdas: [0.5], catK: 0 },
    { id: 'tvl_mc', label: '+ Multi-Chain (>=3 ch)', role: 'kept', features: (r) => [r.ltvl, r.multiChain], lambdas: [0.5, 12], catK: 0 },
    { id: 'tvl_mc_c7', label: '+ 7d TVL growth (tanh)', role: 'selected', features: (r) => [r.ltvl, r.multiChain, r.mom], lambdas: [0.5, 12, 25], catK: 0 },
    { id: 'tvl_cat', label: '+ Category EB (k=48)', role: 'tested, not kept', features: (r) => [r.ltvl, r.multiChain, r.mom], lambdas: [0.5, 12, 25], catK: 48 },
    { id: 'tvl_age', label: '+ Untokened age, ln(d)', role: 'routed to odds', features: (r, fa) => [r.ltvl, r.multiChain, r.mom, r.lage ?? fa], lambdas: [0.5, 12, 25, 15], catK: 0 },
    { id: 'placebo', label: '+ Placebo (5-perm noise)', role: 'must not help', features: (r, _fa, pl) => [r.ltvl, r.multiChain, r.mom, pl], lambdas: [0.5, 12, 25, 3], catK: 0, placebo: true },
  ];

  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const quantile = (a, q) => {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y), p = Math.max(0, Math.min(s.length - 1, q * (s.length - 1))), lo = Math.floor(p), hi = Math.ceil(p);
    return s[lo] + (s[hi] - s[lo]) * (p - lo);
  };
  const median = (a) => quantile(a, 0.5);
  const stdDev = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
  const r2 = (v) => Number(v.toFixed(2)), r3 = (v) => Number(v.toFixed(3));
  const isExcludedProduct = (p) => EXCL_CATS.has(p.category || '') || EXCL_CEX.test(p.name) || EXCL_WORD.test(p.name) || EXCL_VER.test(p.name);
  const hasRecordedToken = (p) => p.gecko_id !== null || p.symbol !== null || (p.mcap_usd !== null && p.mcap_usd > 0);
  function mulberry32(seed) {
    let s = seed | 0;
    return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function permuteArray(vals, seed) {
    const out = vals.slice(), rnd = mulberry32(seed);
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }
  function mapSectorKind(c) {
    if (['Dexs', 'Derivatives', 'Prediction Market', 'Options', 'Synthetics', 'Launchpad', 'OTC Marketplace'].includes(c)) return 'Trading';
    if (['Lending', 'CDP', 'CDP Manager', 'Collateral Markets', 'Uncollateralized Lending', 'RWA Lending'].includes(c)) return 'Credit';
    if (['Yield', 'Yield Aggregator', 'Risk Curators', 'Onchain Capital Allocator', 'Basis Trading', 'Restaking', 'Liquidity Manager', 'Leveraged Farming'].includes(c)) return 'Yield';
    return ['RWA', 'Stablecoin Wrapper', 'CeDeFi', 'Payments'].includes(c) ? 'RWA' : 'Infra';
  }
  function fmtUsd(n) {
    const a = Math.abs(n), s = n < 0 ? '-' : '';
    return a >= 1e9 ? `${s}$${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `${s}$${(a / 1e6).toFixed(1)}M` : a >= 1e4 ? `${s}$${Math.round(a / 1e3)}k` : a >= 1e3 ? `${s}$${(a / 1e3).toFixed(a % 1e3 === 0 ? 0 : 1)}k` : `${s}$${Math.round(a)}`;
  }

  function solveLin(A, b) {
    const p = b.length, aug = A.map((row, i) => [...row, b[i]]);
    for (let c = 0; c < p; c++) {
      let piv = c; for (let r = c + 1; r < p; r++) if (Math.abs(aug[r][c]) > Math.abs(aug[piv][c])) piv = r;
      [aug[c], aug[piv]] = [aug[piv], aug[c]];
      const dg = Math.abs(aug[c][c]) > 1e-10 ? aug[c][c] : 1e-10;
      for (let k = c; k <= p; k++) aug[c][k] /= dg;
      for (let r = 0; r < p; r++) if (r !== c) { const f = aug[r][c]; for (let k = c; k <= p; k++) aug[r][k] -= f * aug[c][k]; }
    }
    return aug.map((row) => row[p]);
  }

  function fitHuberRidge(Xraw, y, delta = 0.7, lambdas = [0.5, 12, 25], iters = 30) {
    const n = Xraw.length, d = Xraw[0].length, means = Array.from({ length: d }, (_, j) => mean(Xraw.map((r) => r[j])));
    const stds = Array.from({ length: d }, (_, j) => Math.sqrt(mean(Xraw.map((r) => (r[j] - means[j]) ** 2))) || 1);
    const X = Xraw.map((row) => [1, ...row.map((v, j) => (v - means[j]) / stds[j])]), p = d + 1, w = new Float64Array(n).fill(1);
    let beta = new Array(p).fill(0);
    for (let it = 0; it < iters; it++) {
      const A = Array.from({ length: p }, () => new Array(p).fill(0)), b = new Array(p).fill(0);
      for (let i = 0; i < n; i++) { const wi = w[i], row = X[i]; for (let j = 0; j < p; j++) { b[j] += wi * row[j] * y[i]; for (let k = 0; k < p; k++) A[j][k] += wi * row[j] * row[k]; } }
      for (let j = 1; j < p; j++) A[j][j] += lambdas[j - 1] || 0;
      beta = solveLin(A, b);
      for (let i = 0; i < n; i++) { let pr = 0; for (let j = 0; j < p; j++) pr += X[i][j] * beta[j]; const ae = Math.abs(y[i] - pr); w[i] = ae <= delta ? 1 : delta / ae; }
    }
    return {
      beta, means, stds,
      predict(xr) { let s = beta[0]; for (let j = 0; j < d; j++) s += beta[j + 1] * ((xr[j] - means[j]) / stds[j]); return s; },
      decompose(xr) { return { intercept: beta[0], terms: xr.map((v, j) => beta[j + 1] * ((v - means[j]) / stds[j])) }; },
    };
  }

  function fitRidgeLogistic(Xraw, y, lam = 6, iters = 15) {
    const n = Xraw.length, d = Xraw[0].length, means = Array.from({ length: d }, (_, j) => mean(Xraw.map((r) => r[j])));
    const stds = Array.from({ length: d }, (_, j) => Math.sqrt(mean(Xraw.map((r) => (r[j] - means[j]) ** 2))) || 1);
    const X = Xraw.map((row) => [1, ...row.map((v, j) => (v - means[j]) / stds[j])]), p = d + 1;
    const b = new Array(p).fill(0), sig = (z) => 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
    for (let it = 0; it < iters; it++) {
      const H = Array.from({ length: p }, () => new Array(p).fill(0)), g = new Array(p).fill(0);
      for (let i = 0; i < n; i++) {
        let z = 0; for (let j = 0; j < p; j++) z += X[i][j] * b[j];
        const pr = sig(z), wi = Math.max(1e-4, pr * (1 - pr)), e = y[i] - pr;
        for (let j = 0; j < p; j++) { g[j] += X[i][j] * e; for (let k = 0; k < p; k++) H[j][k] += wi * X[i][j] * X[i][k]; }
      }
      for (let j = 1; j < p; j++) { H[j][j] += lam; g[j] -= lam * b[j]; }
      const step = solveLin(H, g);
      for (let j = 0; j < p; j++) b[j] += step[j];
    }
    return { b, means, stds, prob(xr) { let z = b[0]; for (let j = 0; j < d; j++) z += b[j + 1] * ((xr[j] - means[j]) / stds[j]); return sig(z); } };
  }

  // Independent browser-side formula verification ($0 drift vs board.json).
  function recomputeRowValuation(row, fp) {
    const xr = [Math.log(Math.max(1, row.tvl_usd)), row.chains.length >= 3 ? 1 : 0, row.change_7d != null ? Math.tanh(row.change_7d / 35) : 0];
    let lp = fp.beta[0]; for (let j = 0; j < xr.length; j++) lp += fp.beta[j + 1] * ((xr[j] - fp.means[j]) / fp.stds[j]);
    const ifLaunchedUsd = Math.max(100_000, Math.round(Math.exp(lp)));
    const om = fp.odds, st = om.catStats[row.category || 'Other'] || { t: 0, n: 0 }, prC = (st.t + 8 * om.globalRate) / (st.n + 8);
    const catL = Math.log(prC / (1 - prC)), ageY = row.age_days != null ? row.age_days / 365 : om.fillAgeY;
    const prob = (v) => { let z = om.fit.b[0]; for (let j = 0; j < v.length; j++) z += om.fit.b[j + 1] * ((v[j] - om.fit.means[j]) / om.fit.stds[j]); return 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z)))); };
    const xBase = [catL, xr[0], xr[2]], pNow = prob([ageY, ...xBase]), pOld = Math.max(pNow, prob([om.maxAgeY, ...xBase]));
    const odds = Math.max(0.08, Math.min(0.92, (pOld - pNow) / Math.max(0.05, 1 - pNow)));
    return { ifLaunchedUsd, odds, impliedValueUsd: Math.max(25_000, Math.round(ifLaunchedUsd * odds)) };
  }

  function pickCheapestChain(chains) {
    if (!chains || !chains.length) return { chain: 'Ethereum', txGas: 6.5 };
    return chains.reduce((b, c) => { const g = CHAIN_GAS_USD[c] ?? 0.2; return g < b.txGas ? { chain: c, txGas: g } : b; }, { chain: chains[0], txGas: CHAIN_GAS_USD[chains[0]] ?? 0.2 });
  }

  // Selective Opportunity-Cost Farm Engine: pro-rata modelled drop vs chain fees, 4% T-bill & $38/hr hurdle.
  function buildFarmSchedule(row, opts = {}) {
    const dropShare = opts.dropShare ?? 0.07, weeks = opts.weeks ?? 12, p05Drop = opts.p05DropPct ?? -17.0;
    const cat = row.category || 'DeFi', primary = pickCheapestChain(row.chains), alt = row.chains.length > 1 ? (row.chains.find((c) => c !== primary.chain) || row.chains[0]) : null;
    const isTr = ['Derivatives', 'Dexs', 'Prediction Market', 'Options', 'OTC Marketplace'].includes(cat);
    const isCr = ['Lending', 'CDP', 'CDP Manager', 'Collateral Markets', 'RWA Lending'].includes(cat);
    const deposit = opts.deposit != null ? opts.deposit : Math.max(1000, Math.min(25_000, Math.round((row.tvl_usd * 0.0002) / 250) * 250));
    const txSplit = isTr ? [1, 0, 1, 0, 3, 8, 0, 0] : [1, 0, 1, 0, 2, 6, 0, 0];
    const stepMins = isTr ? [10, 5, 10, 10, 15, 90, 60, 10] : [10, 5, 10, 10, 15, 65, 60, 10];
    const hours = r2(stepMins.reduce((a, b) => a + b, 0) / 60), bridgeFee = primary.chain === 'Ethereum' ? 3.5 : 1.0;
    const totalFees = r2(txSplit.reduce((a, b) => a + b, 0) * primary.txGas + bridgeFee);
    const shareFrac = deposit / (Math.max(1e6, row.tvl_usd) + deposit);
    const dropEv = row.implied_value_usd * dropShare * shareFrac, dropIfL = row.if_launched_usd * dropShare * shareFrac;
    const netUsd = r2(dropEv - totalFees), tbillUsd = r2(deposit * 0.04 * (weeks / 52)), excessTbill = r2(netUsd - tbillUsd), netHr = r2(netUsd / hours);
    const beDropPct = dropEv > 0 ? r2((totalFees / (row.implied_value_usd * shareFrac)) * 100) : 99.9;
    const beOddsPct = dropIfL > 0 ? r2((totalFees / dropIfL) * 100) : 99.9;
    const exitTvlUsd = Math.round(row.tvl_usd * (1 + p05Drop / 100)), odds = row.token_odds_pct / 100;

    let verdict = 'SKIP';
    if (netUsd > tbillUsd && netHr >= 38 && odds >= 0.35) verdict = 'FARM';
    else if (netUsd > 0 && netUsd >= tbillUsd * 0.45 && netHr >= 18) verdict = 'MARGINAL';

    const lc = cat.toLowerCase(), isSkip = verdict === 'SKIP' && opts.deposit == null;
    const skipWhy = netUsd <= 0
      ? `$${totalFees.toFixed(2)} ${primary.chain} fees exceed modelled $${Math.round(dropEv)} drop (break-even ${beDropPct}%)`
      : `modelled +$${Math.round(netUsd)} net ($${Math.round(netHr)}/hr) trails $${Math.round(tbillUsd)} risk-free 4% T-bill by -$${Math.abs(Math.round(excessTbill))}`;
    const sc = [r2(bridgeFee + txSplit[0] * primary.txGas), 0, r2(txSplit[2] * primary.txGas), 0, r2(txSplit[4] * primary.txGas), r2(txSplit[5] * primary.txGas), 0, 0];
    const mk = (tag, action, cU, m) => ({ tag, action, costUsd: cU, costLabel: cU > 0 ? `$${cU.toFixed(2)}` : 'free', mins: m, timeLabel: `${m}m` });
    const core = isCr ? `Supply ${fmtUsd(deposit)} USDC/ETH on ${row.name} (${primary.chain}) under 35% LTV`
      : isTr ? `Deposit ${fmtUsd(deposit)} margin on ${row.name} (${primary.chain}) for organic weekly volume`
        : /curator|allocator|yield|basis/.test(lc) ? `Deposit ${fmtUsd(deposit)} into ${row.name}'s core vault on ${primary.chain} (no looping)`
          : /rwa|stablecoin/.test(lc) ? `Mint and hold ${fmtUsd(deposit)} of ${row.name}'s yield-bearing asset on ${primary.chain}`
            : `Provide ${fmtUsd(deposit)} liquidity in ${row.name}'s primary pool on ${primary.chain}`;
    const schedule = isSkip ? [
      mk('SKIP', `Do not commit ${fmtUsd(deposit)} on ${primary.chain}: ${skipWhy}.`, 0, 5),
      mk('VERIFY', `Bookmark ${row.name}'s official DefiLlama listing & docs; reject approvals from social DMs.`, 0, 5),
      mk('WATCH', `Monitor TVL dilution (${fmtUsd(row.tvl_usd)}, ${row.change_7d != null ? `${row.change_7d >= 0 ? '+' : ''}${row.change_7d.toFixed(1)}%` : 'n/a'} 7d); re-rate if drop share >10% or L2 fees <$3.`, 0, 15),
      mk('BENCHMARK', `Keep ${fmtUsd(deposit)} in 4% US T-bill (+$${Math.round(tbillUsd)}/12w risk-free) unless official points multiply effective share.`, r2(primary.txGas), 10),
    ] : [
      mk('SETUP', `Dedicated wallet on ${primary.chain}; withdraw $${Math.max(5, Math.ceil(totalFees * 1.5))} native gas from exchange.`, sc[0], stepMins[0]),
      mk('VERIFY', `Open ${row.name} via DefiLlama; verify router/vault contracts against official docs before signing.`, sc[1], stepMins[1]),
      mk('FUND', `Route ${fmtUsd(deposit)} (${(shareFrac * 100).toFixed(3)}% of ${fmtUsd(row.tvl_usd)} TVL) direct to ${primary.chain}.`, sc[2], stepMins[2]),
      mk('RISK', `Review audits, withdrawal queue & oracle dependencies; avoid leveraged loops that risk liquidation.`, sc[3], stepMins[3]),
      mk('CORE', `${core}; test with $100 first, then scale to ${fmtUsd(deposit)}.`, sc[4], stepMins[4]),
      mk('CADENCE', `Run ${txSplit[5]} spaced interactions across ${weeks}w (${alt ? `15% secondary activity on ${alt}` : 'single-chain focus'}) for steady epoch history.`, sc[5], stepMins[5]),
      mk('EXIT', `Weekly exit rule: withdraw if TVL drops below ${fmtUsd(exitTvlUsd)} (${p05Drop.toFixed(1)}% P05 drop) or withdrawals pause.`, sc[6], stepMins[6]),
      mk('RECORD', `Log tx hashes & USD basis for ${weeks}w; modelled net ${netUsd >= 0 ? '+' : '-'}$${Math.abs(Math.round(netUsd))} (${excessTbill >= 0 ? '+' : '-'}$${Math.abs(Math.round(excessTbill))} vs T-bill, ${verdict}).`, sc[7], stepMins[7]),
    ];
    const usedFees = isSkip ? r2(primary.txGas) : totalFees, usedMins = schedule.reduce((a, b) => a + b.mins, 0);
    return {
      verdict, primary_chain: primary.chain, tx_gas_usd: primary.txGas, deposit_usd: deposit, drop_share_pct: r2(dropShare * 100), weeks,
      drop_ev_usd: r2(dropEv), drop_ifl_usd: r2(dropIfL), fees_usd: usedFees, full_fees_usd: totalFees, net_usd: netUsd, tbill_usd: tbillUsd,
      excess_tbill_usd: excessTbill, net_per_hour: netHr, be_drop_pct: beDropPct, be_odds_pct: beOddsPct, exit_tvl_usd: exitTvlUsd, p05_drop_pct: p05Drop,
      total_mins: usedMins, est_hours: r2(usedMins / 60), full_hours: hours, schedule,
      steps: schedule.map((s) => `[${s.tag}] ${s.action} Cost: ${s.costLabel}. Time: ${s.timeLabel}.`),
    };
  }

  root.MeridianModel = {
    EXCL_CATS, EXCL_CEX, EXCL_WORD, CHAIN_GAS_USD, VAL_SPECS,
    mean, median, quantile, stdDev, r2, r3, isExcludedProduct, hasRecordedToken, mulberry32, permuteArray,
    mapSectorKind, fmtUsd, fitHuberRidge, fitRidgeLogistic, recomputeRowValuation, buildFarmSchedule,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
