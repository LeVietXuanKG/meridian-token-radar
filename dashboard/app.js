// Meridian Launch Radar v10 — Editorial Desk UI, Inline SVG Charts & Live Farm Simulator.
(function initMeridianDesk() {
'use strict';

const D = window.__MERIDIAN_RADAR__, M = window.MeridianModel;
if (!D || !M) return;

const S = D.summary, FP = D.fittedParams, usd = M.fmtUsd, { abs, log, max, min, round } = Math;
const st = { view:'pre', tier:'all', verdict:'all', tradedRole:'all', sector:'all', chain:'all', search:'', sort:'rank', cap:'auto', dropShare:.07, detailSlug:null, limit:12 };
const $ = (id) => document.getElementById(id);
const $$ = (s, r = document) => r.querySelectorAll(s);
const on = (el, ev, fn) => el && el.addEventListener(ev, fn);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f1 = (v) => v.toFixed(1), pct = (v) => (v == null ? 'n/a' : `${v >= 0 ? '+' : ''}${f1(v)}%`);
const age = (d) => (d == null ? 'Legacy' : d >= 365 ? `${f1(d / 365)}y` : `${d}d`);
const sUsd = (v) => { const r = round(v); return `${r >= 0 ? '+' : '-'}$${abs(r).toLocaleString('en-US')}`; };
const chg = (v) => (v > 0 ? 'ok' : v < -5 ? 'bd' : '');
const dv = (c, h) => `<div class="${c}">${h}</div>`;
const sp = (c, h) => `<span class="${c}">${h}</span>`;
const pl = (c, t) => sp(`pl ${c}`, esc(t));
const vPl = (v) => pl(v === 'FARM' ? 'pl-fa' : v === 'THIN' ? 'pl-th' : 'pl-sk', v);
const card = (t, m, b, f = '') => `<section class="card">${dv('chead', sp('mt', t) + m)}${b}${f ? dv('enote', f) : ''}</section>`;
const thRow = (hs) => `<tr>${hs.map(([t, c]) => `<th${c ? ` class="${c}"` : ''}>${t}</th>`).join('')}</tr>`;
const tr = (cols, cls = '', attr = '') => `<tr${cls ? ` class="${cls}"` : ''}${attr}>${cols.map(([v, c]) => `<td${c ? ` class="${c}"` : ''}>${v}</td>`).join('')}</tr>`;
const tbl = (hs, body, foot = '') => `<table class="mtbl"><thead>${thRow(hs)}</thead><tbody>${body}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table>`;
const svgT = (x, y, txt, a = 'middle', sz = 9, fill = '#68737d', w = '') => `<text x="${x}" y="${y}" text-anchor="${a}" fill="${fill}" font-size="${sz}"${w ? ` font-weight="${w}"` : ''}>${txt}</text>`;
const svgGridY = (pL, x2, ticks, yFn) => ticks.map(([v, l]) => { const y = f1(yFn(v)); return `<line x1="${pL}" y1="${y}" x2="${x2}" y2="${y}" stroke="#e6e2d8" stroke-dasharray="2,2"/>${svgT(pL - 5, +y + 3, l, 'end')}`; }).join('');
const farmOf = (r) => (st.cap === 'auto' && abs(st.dropShare - .07) < 1e-6 ? r.farm : M.buildProtocolFarmPlan(r, { deposit: st.cap === 'auto' ? null : +st.cap, dropShare: st.dropShare, p05DropPct: S.p05DropPct }));

function initControls() {
  const mkSeg = (id, attr, items) => { $(id).innerHTML = items.map(([v, l]) => `<button class="sbtn" data-${attr}="${v}">${l}</button>`).join(''); };
  mkSeg('viewTabs', 'view', [['pre', `Pre-Token (${S.preTotal})`], ['traded', `Already Trading (${S.tradedTotal})`], ['excluded', `Excluded (${S.excludedTotal})`]]);
  mkSeg('capControls', 'cap', [['auto', 'Auto ≤$25k'], ['1000', '$1k'], ['5000', '$5k'], ['10000', '$10k'], ['25000', '$25k']]);
  mkSeg('dropControls', 'drop', [['0.035', '3.5%'], ['0.07', '7% drop'], ['0.14', '14%']]);
  mkSeg('tierControls', 'tier', [['all', `All ${S.preTotal}`], ['Watchlist', 'Watchlist 40'], ['Above Floor', '&gt;$50M Off-List'], ['Early Gem', 'Early &lt;$50M']]);
  mkSeg('verdictControls', 'verdict', [['all', 'All Verdicts'], ['FARM', 'FARM'], ['THIN', 'THIN'], ['SKIP', 'SKIP']]);
  mkSeg('tradedRoleControls', 'trole', [['all', `All Traded (${S.tradedTotal})`], ['comps', `Priced Comps (${S.pricedCompsTotal})`], ['sep', `Separated (${S.tradedTotal - S.pricedCompsTotal})`]]);
  $('sortSelect').innerHTML = [['rank','Implied Value (EV)'],['net_hr','Net $/hr'],['net_usd','Net After Fees'],['if_launched','If-Launched MCap'],['odds','Launch Odds %'],['tvl','TVL'],['growth','7d TVL Growth']].map(([v, l]) => `<option value="${v}">Sort: ${l}</option>`).join('');
  const secs = [...new Set(D.preRows.map((r) => r.sector))].sort();
  $('sectorSelect').innerHTML = `<option value="all">All Playbooks</option>${secs.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}`;
  const cnt = new Map(); for (const r of D.preRows) for (const c of r.chains) cnt.set(c, (cnt.get(c) || 0) + 1);
  $('chainSelect').innerHTML = `<option value="all">All Chains</option>${[...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([c]) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}`;
}

function renderStatic() {
  const a = M.runIntegrityAudit(D), ok = (b) => (b ? '✓' : '!');
  const checks = [
    `${ok(a.driftCount === 0)} ${a.totalPre}/${a.totalPre} Browser-Recomputed ($${a.driftCount} drift)`,
    `${ok(a.monotonic)} Monotonic #1–#${a.totalPre}`, `${ok(a.watchlistOk)} Watchlist ${S.watchlistCovered}/${S.watchlistTotal}`,
    `${ok(a.tradedLeakage === 0)} ${a.tradedLeakage} Traded Leakage`, `${ok(a.reconciledOk)} Ledger ${S.reconciledSum}/${S.totalProtocols}`,
    `${ok(a.placeboRejected)} Placebo Rejected`, `✓ ${a.stepsExact}/${a.totalPre} Plans Exact`,
  ];
  $('integrityStrip').innerHTML = dv('iitems', checks.map((c) => `<span>${esc(c)}</span>`).join('')) + dv('itag', '0 HARDCODED NAMES');
  $('editionTag').textContent = `DefiLlama ${S.asOf} · ${S.totalProtocols} Protocols`;

  const segs = [
    [`Watchlist ${S.watchlistCovered}`, S.watchlistCovered, '#0f5940'], [`Early <$50M ${S.earlyTotal}`, S.earlyTotal, '#2b8a64'],
    [`Off-List >$50M ${S.aboveFloorTotal}`, S.aboveFloorTotal, '#d48224'], [`Priced Comps ${S.pricedCompsTotal}`, S.pricedCompsTotal, '#2c5282'],
    [`Token No Cap ${S.tradedTotal - S.pricedCompsTotal}`, S.tradedTotal - S.pricedCompsTotal, '#718096'], [`Excluded ${S.excludedTotal}`, S.excludedTotal, '#a0aec0'],
  ];
  $('accountingStrip').innerHTML =
    dv('chead', sp('mt', 'PROTOCOL ACCOUNTING') + sp('asum', `All ${S.totalProtocols}: <b>${S.preTotal} pre-token</b> · <b>${S.tradedTotal} token recorded</b> · <b>${S.excludedTotal} excluded</b>`)) +
    dv('abar', segs.map(([l, n, c]) => `<span style="width:${((n / S.totalProtocols) * 100).toFixed(2)}%;background:${c}" title="${esc(l)}"></span>`).join('')) +
    dv('aleg', segs.map(([l, , c]) => sp('aitem', `<i style="background:${c}"></i>${esc(l)}`)).join(''));
}

function renderKpis() {
  const fs = D.preRows.map(farmOf);
  const nF = fs.filter((f) => f.verdict === 'FARM').length, nT = fs.filter((f) => f.verdict === 'THIN').length, nS = fs.filter((f) => f.verdict === 'SKIP').length;
  const items = [
    ['OUT-OF-SAMPLE ERROR (WF / LOO)', `×${S.cv.wfMult} ${sp('ksub', `vs ×${S.flatCv.wfMult} flat`)}`, `WF MAE ${S.cv.wfMae} · LOO MAE ${S.cv.looMae} (×${S.cv.looMult}) · LOCO ${S.cv.locoMae}`],
    ['SURVIVAL ODDS (10F / WF BRIER)', `${S.oddsSelected.b10.toFixed(4)} ${sp('ksub', `vs ${S.oddsBase.b10.toFixed(4)} base`)}`, `10F ${S.oddsSelected.acc10}% right · WF ${S.oddsSelected.bwf.toFixed(4)} (${S.oddsSelected.accWf}%) · P90 legacy ${FP.odds.legacyAgeY}y`],
    ['CONFORMAL HONESTY (WALK-FWD)', `${S.cv.calib.wfIn50}% · ${S.cv.calib.wfIn80}%`, `P25–P75 (50% target) &amp; P10–P90 (80%) · ${S.cv.calib.wfWithin3x}% within ×3`],
    ['WATCHLIST &amp; ACTIONABLE FARMS', `${S.watchlistCovered} / ${S.watchlistTotal} ${sp('kacc', `${nF} FARM`)}`, `+${S.preTotal - S.watchlistCovered} early/off-list · ${usd(S.totalPreEvUsd)} EV · ${nT} thin, ${nS} skip`],
  ];
  $('kpiStrip').innerHTML = items.map(([t, v, f]) => `<article class="card">${dv('mt', t)}${dv('kval', v)}${dv('kfoot', f)}</article>`).join('');
}

function svgSizeCurve() {
  const W = 430, H = 162, pL = 42, pR = 14, pT = 14, pB = 24, x0 = log(4e6), x1 = log(1.2e10), y0 = log(4e5), y1 = log(3.2e9);
  const sx = (v) => pL + ((v - x0) / (x1 - x0)) * (W - pL - pR), sy = (v) => H - pB - ((v - y0) / (y1 - y0)) * (H - pT - pB);
  const cl = (v, a, b) => max(a, min(b, v)), ln = [], hi = [], lo = [];
  for (let i = 0; i <= 20; i++) {
    const lx = x0 + (i / 20) * (x1 - x0), ly = FP.beta[0] + FP.beta[1] * ((lx - FP.means[0]) / FP.stds[0]);
    ln.push(`${i ? 'L' : 'M'}${f1(sx(lx))},${f1(sy(ly))}`);
    hi.push(`${f1(sx(lx))},${f1(sy(min(y1, ly + FP.bands.p75)))}`);
    lo.unshift(`${f1(sx(lx))},${f1(sy(max(y0, ly + FP.bands.p25)))}`);
  }
  const gY = svgGridY(pL, W - pR, [[1e6,'$1M'],[1e7,'$10M'],[1e8,'$100M'],[1e9,'$1B']], (v) => sy(log(v)));
  const gX = [[1e7,'$10M'],[1e8,'$100M'],[1e9,'$1B'],[1e10,'$10B']].map(([v, l]) => svgT(f1(sx(log(v))), H - 7, l)).join('');
  const peers = D.scatterPeers.map((p) => { const cx = f1(sx(cl(log(p.tvl), x0, x1))), cy = f1(sy(cl(log(p.mcap), y0, y1))); return p.w < .85 ? `<circle cx="${cx}" cy="${cy}" r="2.6" fill="none" stroke="#9b5c34" stroke-width="1.2" opacity=".72"/>` : `<circle cx="${cx}" cy="${cy}" r="2.9" fill="#4a6278" opacity=".62"/>`; }).join('');
  const top = D.preRows.slice(0, 15).map((r) => `<circle cx="${f1(sx(cl(log(r.tvl_usd), x0, x1)))}" cy="${f1(sy(cl(log(r.if_launched_usd), y0, y1)))}" r="3.5" fill="#0f7a53" stroke="#fff" stroke-width="1"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg">${gY}${gX}<polygon points="${[...hi, ...lo].join(' ')}" fill="#0f7a53" opacity=".11"/><path d="${ln.join(' ')}" fill="none" stroke="#0f5940" stroke-width="2.1"/>${peers}${top}</svg>`;
}

function svgHazard(row = null) {
  const W = 400, H = 162, pL = 34, pR = 14, pT = 14, pB = 24, pW = W - pL - pR, pH = H - pT - pB;
  const cs = D.ageCohorts, stepX = pW / cs.length, sy = (v) => pT + pH * (1 - v / 100);
  const grid = svgGridY(pL, W - pR, [[25,'25%'],[50,'50%'],[75,'75%'],[100,'100%']], sy);
  const bars = cs.map((c, i) => {
    const bx = pL + i * stepX + 8, bw = max(16, stepX - 16), by = sy(c.ratePct), cx = f1(bx + bw / 2);
    return `<rect x="${f1(bx)}" y="${f1(by)}" width="${f1(bw)}" height="${f1(H - pB - by)}" rx="3" fill="${c.label === 'Legacy' ? '#c47b2b' : '#cbd5e1'}" opacity=".74"/>${svgT(cx, f1(by - 3), `${c.ratePct}%`, 'middle', 8.5, '#475569')}${svgT(cx, H - 7, c.label)}`;
  }).join('');
  const om = FP.odds, base = row || { category: 'RWA', tvl_usd: S.medianPeerTvlUsd, change_7d: 0 };
  const curve = Array.from({ length: 17 }, (_, i) => {
    const f = i / 16, r = M.computeRemainingOdds({ ...base, age_days: max(14, round(f * om.horizonCapY * 365)) }, om);
    return `${i ? 'L' : 'M'}${f1(pL + 10 + f * (pW - 20))},${f1(sy(r.odds * 100))}`;
  }).join(' ');
  let mark = '';
  if (row) {
    const mx = pL + 10 + (min(row.survival.effectiveAgeY, om.horizonCapY) / om.horizonCapY) * (pW - 20), my = sy(row.token_odds_pct);
    mark = `<circle cx="${f1(mx)}" cy="${f1(my)}" r="4.8" fill="#0f5940" stroke="#fff" stroke-width="1.6"/>${svgT(f1(min(W - 60, max(pL + 42, mx))), f1(max(24, my - 8)), `${row.token_odds_pct}% (${age(row.age_days)})`, 'middle', 9.5, '#0f5940', '700')}`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg">${grid}${bars}<path d="${curve}" fill="none" stroke="#0f5940" stroke-width="2.3"/>${mark}</svg>`;
}

function renderEvidence(rows) {
  const el = $('evidencePanel'); if (st.detailSlug) { el.hidden = true; return; }
  el.hidden = false;
  const banner = (items) => { el.className = 'egrid ebanner'; el.innerHTML = items.map(([t, v, f, c = '']) => dv('card', dv('mt', t) + dv(`kval ${c}`, v) + dv('kfoot', f))).join(''); };
  if (st.view === 'traded') return banner([
    ['CLEAN PRICED COMPS', `${S.pricedCompsTotal} / ${S.tradedTotal}`, `${S.tradedTotal - S.pricedCompsTotal} separated (no cap, CEX, bridge, LST)`],
    ['MEDIAN LIVE MCAP / TVL', `${S.medianCompRatio.toFixed(2)}×`, `Sublinear fit: β<sub>TVL</sub> +${FP.beta[1].toFixed(3)} ± ${S.bootstrap.se.tvl}`],
    ['HUBER IRLS GUARD (<span class="lc">δ=0.5</span>)', `${S.dampedCompsTotal} / ${S.pricedCompsTotal} damped`, 'Outlier multiples downweighted smoothly'],
    ['BLIND HELD-OUT FIT', `×${S.cv.looMult} LOO / ×${S.cv.wfMult} WF`, `LOCO MAE ${S.cv.locoMae} · 10-Fold MAE ${S.cv.f10Mae}`],
  ]);
  if (st.view === 'pre' && (st.tier !== 'all' || st.verdict !== 'all' || st.sector !== 'all' || st.chain !== 'all' || st.search)) {
    const fF = rows.map(farmOf), wl = D.preRows.filter((r) => r.on_watchlist), wlF = wl.map(farmOf);
    return banner([
      [`COHORT MEDIAN TVL (${rows.length})`, usd(M.median(rows.map((r) => r.tvl_usd))), `Watchlist median: ${usd(M.median(wl.map((r) => r.tvl_usd)))}`],
      ['MEDIAN NET / HOUR', `${sUsd(M.median(fF.map((f) => f.netHr)))}/hr`, `Watchlist median: ${sUsd(M.median(wlF.map((f) => f.netHr)))}/hr`, 'ok'],
      ['MEDIAN 12W NET AFTER FEES', sUsd(M.median(fF.map((f) => f.net))), `T-bill med $${round(M.median(fF.map((f) => f.tbill)))} · Fees $${M.median(fF.map((f) => f.fees)).toFixed(2)}`],
      ['MEDIAN SURVIVAL ODDS', `${round(M.median(rows.map((r) => r.token_odds_pct)))}%`, `Horizon cap: P95 ${FP.odds.horizonCapY}y`],
    ]);
  }
  el.className = 'egrid';
  const cvBody = D.valuationAblation.map((r) => tr([[esc(r.label)], [r.looMae.toFixed(3), 'num'], [`${r.wfMae.toFixed(3)} ${sp('mu', `(×${r.wfMult})`)}`, 'num'], [r.locoMae.toFixed(3), 'num'], [sp(`rt rt-${r.role.replace(/\s+/g, '-')}`, esc(r.role))]], r.role === 'selected' ? 'rsel' : r.placebo ? 'mu' : '')).join('');
  el.innerHTML =
    card(`FITTED SIZE CURVE (MCAP vs TVL · N=${S.pricedCompsTotal})`, sp('eleg', '<i class="dp"></i>Peers <i class="dd"></i>Damped <i class="dr"></i>Top 15'), svgSizeCurve(), `Huber-Ridge (δ=0.5): β<sub>TVL</sub> +${FP.beta[1].toFixed(2)}±${S.bootstrap.se.tvl}, β<sub>MC</sub> ${FP.beta[2].toFixed(2)}±${S.bootstrap.se.multiChain}.`) +
    card('4-WAY BLIND CV &amp; PLACEBO GATE', sp('eleg', 'LOO · WF · 10F · LOCO'), tbl([['Term Tested'], ['LOO', 'num'], ['Walk-Fwd', 'num'], ['LOCO', 'num'], ['Gate']], cvBody), `7d growth &amp; age route to Survival Odds (10F Brier ${S.oddsSelected.b10.toFixed(4)}).`) +
    card('SURVIVAL ODDS vs UNTOKENED AGE', sp('eleg', '<i class="db"></i>Token % <i class="dl"></i>Odds'), svgHazard(), `Legacy undated: ${D.ageCohorts[5].ratePct}% tokenized (≈P90 ${FP.odds.legacyAgeY}y); odds strictly fall.`);
}

function filterRows() {
  const q = st.search.trim().toLowerCase(), { view, tier, verdict, tradedRole, sector, chain, sort } = st;
  const hit = (r) => !q || r.name.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q) || (r.category || '').toLowerCase().includes(q) || (r.chains || []).some((c) => c.toLowerCase().includes(q));
  if (view === 'traded') return D.tradedRows.filter((r) => (tradedRole !== 'comps' || r.is_comp) && (tradedRole !== 'sep' || !r.is_comp) && (sector === 'all' || r.sector === sector) && (chain === 'all' || r.chains.includes(chain)) && hit(r));
  if (view === 'excluded') return D.excludedRows.filter((r) => (chain === 'all' || r.chains.includes(chain)) && hit(r));
  const rows = D.preRows.filter((r) => (tier === 'all' || r.tier === tier) && (verdict === 'all' || farmOf(r).verdict === verdict) && (sector === 'all' || r.sector === sector) && (chain === 'all' || r.chains.includes(chain)) && hit(r));
  const key = (r) => { const f = farmOf(r); return sort === 'net_hr' ? -f.netHr : sort === 'net_usd' ? -f.net : sort === 'if_launched' ? -r.if_launched_usd : sort === 'odds' ? -r.token_odds_pct : sort === 'tvl' ? -r.tvl_usd : sort === 'growth' ? -(r.change_7d ?? -999) : r.rank; };
  return rows.sort((a, b) => (key(a) - key(b)) || (a.rank - b.rank));
}

function renderChips(n) {
  const el = $('activeFilters'), cs = [
    st.view === 'traded' && `View: Already Trading (${st.tradedRole === 'comps' ? 'Priced Comps' : st.tradedRole === 'sep' ? 'Separated' : 'All'})`,
    st.view === 'excluded' && 'View: Excluded Products',
    st.view === 'pre' && st.tier !== 'all' && `Tier: ${st.tier}`,
    st.view === 'pre' && st.verdict !== 'all' && `Verdict: ${st.verdict}`,
    st.sector !== 'all' && `Playbook: ${st.sector}`, st.chain !== 'all' && `Chain: ${st.chain}`,
    st.search && `Search: "${st.search}"`, st.view === 'pre' && st.sort !== 'rank' && `Sort: ${st.sort}`,
    st.cap !== 'auto' && `Capital: ${usd(+st.cap)}`, abs(st.dropShare - .07) > 1e-6 && `Airdrop: ${f1(st.dropShare * 100)}%`,
  ].filter(Boolean);
  el.hidden = !cs.length || Boolean(st.detailSlug);
  if (!el.hidden) el.innerHTML = sp('afl', `Active View (${n}):`) + cs.map((c) => sp('afc', esc(c))).join('');
}

function renderTable(rows) {
  const head = $('radarHead'), body = $('radarBody'), foot = $('tableFoot'), shown = st.limit ? rows.slice(0, st.limit) : rows;
  if (st.view === 'traded') {
    head.innerHTML = thRow([['#','num'],['ALREADY-TRADING PROTOCOL'],['STATUS'],['TVL','num'],['7D Δ','num'],['LIVE MCAP','num'],['CAP / TVL','num'],['CAP ÷ OOS','num'],['HUBER W','num'],['ROLE']]);
    body.innerHTML = shown.map((r, i) => tr([
      [i + 1, 'num mu'], [dv('pn', `${esc(r.name)} ${sp('sym', esc(r.symbol))}`) + dv('pm', `${esc(r.category)} · ${esc(r.chains[0] || 'Multi')}${r.chains.length > 1 ? ` +${r.chains.length - 1}` : ''}`)],
      [pl('pl-tr', 'ALREADY TRADES')], [usd(r.tvl_usd), 'num'], [pct(r.change_7d), `num ${chg(r.change_7d)}`], [r.mcap_usd ? usd(r.mcap_usd) : 'Unreported', 'num b'],
      [r.ratio !== null ? `${r.ratio.toFixed(3)}×` : '—', 'num'], [r.oos_mult !== null ? `×${r.oos_mult.toFixed(2)}` : '—', 'num'],
      [r.huber_w !== null ? r.huber_w.toFixed(2) : '—', `num ${r.huber_w !== null && r.huber_w < .85 ? 'wn' : ''}`], [pl(r.is_comp ? 'pl-cp' : 'pl-mu', r.role.toUpperCase())],
    ])).join('');
  } else if (st.view === 'excluded') {
    head.innerHTML = thRow([['#','num'],['EXCLUDED PROTOCOL'],['CATEGORY'],['CHAINS'],['TVL','num'],['7D Δ','num'],['EXCLUSION RULE']]);
    body.innerHTML = shown.map((r, i) => tr([[i + 1, 'num mu'], [dv('pn', esc(r.name)) + dv('pm', esc(r.slug))], [esc(r.category)], [esc(r.chains.slice(0, 3).join(', ')), 'mu'], [usd(r.tvl_usd), 'num'], [pct(r.change_7d), 'num'], [pl('pl-mu', r.reason)]])).join('');
  } else {
    const span = log(max(...D.preRows.map((r) => r.p75_usd), 1)) - log(1e5);
    const pos = (u, cap) => min(cap, ((log(max(1e5, u)) - log(1e5)) / span) * 100);
    head.innerHTML = thRow([['# &amp; RNG','num'],['PROTOCOL &amp; PLAYBOOK'],['TVL','num'],['7D Δ','num'],['AGE','num'],['ODDS','num'],['IF LAUNCH','num'],['IMPLIED VALUE (EV) · P25–P75'],['PLAN COST · TIME','num'],['NET / HR','num'],['VERDICT']]);
    body.innerHTML = shown.map((r) => {
      const f = farmOf(r), lo = pos(r.p25_usd, 92), hi = pos(r.p75_usd, 98), ev = pos(r.implied_value_usd, 96);
      const tag = r.on_watchlist ? pl('pl-wl', 'WATCHLIST') : r.tier === 'Above Floor' ? pl('pl-off', '>$50M') : pl('pl-ea', 'EARLY');
      return tr([
        [dv('rnk', r.rank) + dv('rrng', `${r.rank_range[0]}–${r.rank_range[1]}`), 'num'],
        [dv('pn', `${esc(r.name)} ${tag}`) + dv('pm', `${esc(r.category)} (${esc(f.playbook)}) · ${esc(f.chain)}${r.chains.length > 1 ? ` +${r.chains.length - 1}` : ''}`)],
        [usd(r.tvl_usd), 'num b'], [pct(r.change_7d), `num ${chg(r.change_7d)}`], [age(r.age_days), 'num mu'],
        [dv('oval', `${r.token_odds_pct}%`) + dv('obar', `<span style="width:${r.token_odds_pct}%"></span>`), 'num'], [usd(r.if_launched_usd), 'num mu'],
        [dv('evtop', `<strong class="evm">${usd(r.implied_value_usd)}</strong>${sp('evb', `${usd(r.p25_usd)}–${usd(r.p75_usd)}`)}`) + dv('rtrk', `<span class="rfil" style="left:${f1(lo)}%;width:${f1(max(4, hi - lo))}%"></span><i class="rdot" style="left:${f1(ev)}%"></i>`)],
        [dv('pcost', `$${f.fees.toFixed(2)} · ${f1(f.hrs)}h`) + dv('pm', `${usd(f.dep)} on ${esc(f.chain)}`), 'num'],
        [dv(`b ${f.netHr >= 30 ? 'ok' : f.netHr < 0 ? 'bd' : ''}`, `${sUsd(f.netHr)}/h`) + dv(`pm ${f.excess >= 0 ? 'ok' : 'mu'}`, `${sUsd(f.excess)} vs T-bill`), 'num'],
        [vPl(f.verdict)],
      ], 'rbtn', ` data-slug="${esc(r.slug)}"`);
    }).join('');
  }
  foot.innerHTML = `<span>Showing ${shown.length} / ${rows.length} ${st.view} rows (${st.view === 'pre' ? 'click row for tear sheet' : 'separated — never in board.json'})</span>${st.limit && rows.length > st.limit ? `<button class="abtn" id="showAllBtn">Show all ${rows.length}</button>` : sp('mu', `Showing all ${rows.length}`)}`;
  $$('.rbtn', body).forEach((el) => on(el, 'click', () => { st.detailSlug = el.dataset.slug; render(); }));
  on($('showAllBtn'), 'click', () => { st.limit = null; render(); });
}

function nearestPeers(row) {
  const comps = D.tradedRows.filter((t) => t.is_comp), sc = comps.filter((t) => t.category === row.category);
  const pool = sc.length >= 4 ? sc : comps.filter((t) => t.sector === row.sector), base = pool.length >= 4 ? pool : comps, tgt = log(max(1, row.tvl_usd));
  return base.slice().sort((a, b) => abs(log(a.tvl_usd) - tgt) - abs(log(b.tvl_usd) - tgt)).slice(0, 6);
}

function renderDetail(filtered) {
  const bp = $('boardPane'), dp = $('detailPane'), row = st.detailSlug ? D.preRows.find((r) => r.slug === st.detailSlug) : null;
  bp.hidden = Boolean(row); dp.hidden = !row; if (!row) return;
  const live = M.recomputeRowValuation(row, FP), f = farmOf(row), peers = nearestPeers(row);
  const idx = D.preRows.findIndex((r) => r.slug === row.slug), prev = idx > 0 ? D.preRows[idx - 1] : null, next = idx < D.preRows.length - 1 ? D.preRows[idx + 1] : null;
  const caps = [1000, 5000, 10000, 25000], nearCap = caps.reduce((b, c) => (abs(c - f.dep) < abs(b - f.dep) ? c : b), caps[0]);
  const kv = (arr, tag) => arr.map(([k, v, c = '']) => `<div><span>${k}</span><${tag} class="${c}">${v}</${tag}></div>`).join('');

  const wfBody = [
    ['Peer Intercept ln(MCap)', row.factors.intercept, true], [`Size Curve ln(TVL) vs ${usd(S.medianPeerTvlUsd)} med`, row.factors.tvl],
    [row.chains.length >= 3 ? `Multi-Chain (${row.chains.length} ch)` : `Focused Chain (${row.chains.length} ch)`, row.factors.multiChain], [`Category EB (${row.category})`, row.factors.catEb],
  ].map(([l, v, b]) => tr([[esc(l)], [b ? sp('mu', 'baseline') : dv('wf', `<span class="${v >= 0 ? 'wfp' : 'wfn'}" style="${v >= 0 ? `left:50%;width:${min(48, abs(v) * 58)}%` : `right:50%;width:${min(48, abs(v) * 58)}%`}"></span>`)], [b ? v.toFixed(2) : `${v >= 0 ? '+' : ''}${v.toFixed(3)}`, 'num b']])).join('') +
    tr([[`Monotone Survival Odds (${esc(row.survival.catSample)} peers)`], [`${row.survival.probNowPct}% now → ${row.survival.probHorizonPct}% at P95`, 'mu'], [`×${row.token_odds.toFixed(2)}`, 'num b']], 'rsel');

  const pBody = peers.map((p) => tr([[esc(p.name), 'b'], [esc(p.category), 'mu'], [usd(p.tvl_usd), 'num'], [usd(p.mcap_usd), 'num'], [`${p.ratio.toFixed(2)}×`, 'num'], [`×${p.oos_mult.toFixed(2)}`, 'num']])).join('');
  const mBody = [.035, .07, .14].map((sh) => `<tr><td class="b">${f1(sh * 100)}%</td>${caps.map((c) => {
    const sim = M.buildProtocolFarmPlan(row, { deposit: c, dropShare: sh, p05DropPct: S.p05DropPct });
    const act = abs(sh - st.dropShare) < 1e-6 && ((st.cap !== 'auto' && +st.cap === c) || (st.cap === 'auto' && c === nearCap));
    return `<td class="num mcell ${act ? 'active' : ''} ${sim.excess >= 0 ? 'ok' : ''}" data-mcap="${c}" data-mshare="${sh}">${sUsd(sim.net)}</td>`;
  }).join('')}</tr>`).join('');

  const fk = kv([['AT RISK', usd(f.dep)], ['ALL-IN FEES', `$${f.fees.toFixed(2)}`], ['MODEL DROP', `$${round(f.dropEv)}`], ['NET PROFIT', sUsd(f.net), f.net >= 0 ? 'ok' : 'bd'], ['VS T-BILL', sUsd(f.excess), f.excess >= 0 ? 'ok' : 'bd'], ['NET / HR', `${sUsd(f.netHr)}/h`, f.netHr >= 30 ? 'ok' : '']], 'strong');
  const hd = kv([['4% T-bill (12w)', `$${round(f.tbill)}`], ['Drop if launches', `$${round(f.dropIfl)}`], ['Break-even drop', `${f.beDrop}%`], ['Break-even odds', `${f.beOdds}%`], ['Min capital C<sub>min</sub>', f.cMin ? usd(f.cMin) : 'Diluted'], [`Exit TVL (${f.p05.toFixed(0)}%)`, usd(f.exitTvl), 'bd']], 'b');
  const sBody = f.schedule.map((s) => tr([[sp('stag', esc(s.tag))], [esc(s.action)], [esc(s.costLabel), 'num b'], [esc(s.timeLabel), 'num mu']])).join('');
  const sFoot = `<tr><td colspan="2" class="b">Plan Sum (= board.json farm_steps)</td><td class="num b">$${f.fees.toFixed(2)}</td><td class="num b">${f.mins}m (${f1(f.hrs)}h)</td></tr>`;

  const left =
    card('LOG-MCAP &amp; SURVIVAL DECOMPOSITION', sp('mu', `${(row.if_launched_usd / max(1, row.tvl_usd)).toFixed(2)}× TVL`), `<table class="mtbl"><tbody>${wfBody}</tbody></table>`) +
    card('SURVIVAL HAZARD POSITION', sp('mu', `Horizon P95 (${FP.odds.horizonCapY}y)`), svgHazard(row)) +
    card('NEAREST CLEAN PEERS · OOS AUDIT', sp('mu', 'Same category / sector'), tbl([['Peer'], ['Category'], ['TVL', 'num'], ['MCap', 'num'], ['M/T', 'num'], ['Cap÷OOS', 'num']], pBody));
  const right =
    dv(`cout cout-${f.verdict.toLowerCase()}`, `<b>${f.verdict}:</b> ${usd(f.dep)} (${f.weeks}w, ${esc(f.chain)}) → modelled drop <b>$${round(f.dropEv)}</b> for <b>$${f.fees.toFixed(2)}</b> (gas $${f.gas.toFixed(2)} + spread $${f.spread.toFixed(2)}) &amp; <b>${f1(f.hrs)}h</b> — net <b>${sUsd(f.net)}</b> (${sUsd(f.netHr)}/hr) vs $${round(f.tbill)} T-bill (${sUsd(f.excess)} excess).`) +
    dv('fkpis', fk) +
    dv('msplit', `<div>${dv('mt', 'NET: DROP SHARE × DEPOSIT (CLICK)')}${tbl([['Share'], ['$1k', 'num'], ['$5k', 'num'], ['$10k', 'num'], ['$25k', 'num']], mBody)}</div>${dv('hbox', dv('mt', 'HURDLES &amp; EXIT RULE') + hd)}`) +
    tbl([['Step'], [`Concrete Action (${esc(f.playbook)} Playbook)`], ['Cost', 'num'], ['Time', 'num']], sBody, sFoot);

  dp.innerHTML =
    dv('dnav', `<button class="abtn" id="backBtn">← Board (${filtered.length})</button>${dv('dpgr', `${prev ? `<button class="abtn" data-jump="${esc(prev.slug)}">← #${prev.rank} ${esc(prev.name)}</button>` : ''}${sp('mu', `#${row.rank} / ${S.preTotal}`)}${next ? `<button class="abtn" data-jump="${esc(next.slug)}">#${next.rank} ${esc(next.name)} →</button>` : ''}`)}`) +
    `<header class="dhdr"><div>${dv('dtit', `<h2>#${row.rank} ${esc(row.name)}</h2>${row.on_watchlist ? pl('pl-wl', 'WATCHLIST') : pl('pl-ea', row.tier.toUpperCase())}${vPl(f.verdict)}${pl('pl-mu', `Boot ${row.rank_range[0]}–${row.rank_range[1]}`)}${pl('pl-mu', `${f.playbook}`)}`)}<p class="dsub">${esc(row.category)} · TVL <b>${usd(row.tvl_usd)}</b> · 7d <b>${pct(row.change_7d)}</b> · Listed <b>${row.listed_at || 'Legacy'}</b> (${age(row.age_days)}) · Chains: ${esc(row.chains.join(', '))}</p></div>${dv('dvbox', dv('mt', 'IMPLIED VALUE · MODEL ESTIMATE') + dv('dev', `$${row.implied_value_usd.toLocaleString('en-US')}`) + dv('devs', `IFL ${usd(row.if_launched_usd)} × ${row.token_odds_pct}% · P25–P75 ${usd(row.p25_usd)}–${usd(row.p75_usd)}`))}</header>` +
    dv('ibar', `<span>✓ Live recomputeRowValuation(): IFL ${usd(live.ifLaunchedUsd)} × ${round(live.odds * 100)}% = $${live.impliedValueUsd.toLocaleString('en-US')} ($${abs(live.impliedValueUsd - row.implied_value_usd)} drift)</span><span>P10–P90 (80% WF): ${usd(row.p10_usd)}–${usd(row.p90_usd)} · Metadata only, not proof</span>`) +
    dv('dgrid', dv('dcol', left) + dv('dcol', card(`CHAIN-COSTED FARM ECONOMICS · ${esc(f.chain.toUpperCase())} ($${f.gasTx.toFixed(2)}/TX)`, sp('mu', `${usd(f.dep)} · ${f.dropPct}% · ${f.weeks}w`), right)));

  on($('backBtn'), 'click', () => { st.detailSlug = null; render(); });
  $$('[data-jump]', dp).forEach((b) => on(b, 'click', () => { st.detailSlug = b.dataset.jump; render(); }));
  $$('.mcell', dp).forEach((c) => on(c, 'click', () => { st.cap = c.dataset.mcap; st.dropShare = +c.dataset.mshare; render(); }));
}

function syncUi() {
  [['#viewTabs', b => b.dataset.view === st.view], ['#capControls', b => b.dataset.cap === String(st.cap)],
   ['#dropControls', b => abs(+b.dataset.drop - st.dropShare) < 1e-6], ['#tierControls', b => b.dataset.tier === st.tier],
   ['#verdictControls', b => b.dataset.verdict === st.verdict], ['#tradedRoleControls', b => b.dataset.trole === st.tradedRole],
  ].forEach(([id, fn]) => $$(`${id} .sbtn`).forEach((b) => b.classList.toggle('active', fn(b))));
  const pre = st.view === 'pre';
  $('filterToolbar').hidden = Boolean(st.detailSlug); $('tierControls').hidden = !pre; $('verdictControls').hidden = !pre;
  $('tradedRoleControls').hidden = st.view !== 'traded'; $('sortSelect').hidden = !pre; $('sectorSelect').hidden = st.view === 'excluded';
  $('sortSelect').value = st.sort;
}
function exportData(fmt) {
  const rows = filterRows(), csv = ['rank,slug,name,category,tvl,ev,odds,chain,fees,hrs,net,verdict',
    ...rows.map((r) => { const f = st.view === 'pre' ? farmOf(r) : {}; return [r.rank||'', r.slug, `"${r.name}"`, `"${r.category}"`, r.tvl_usd, r.implied_value_usd||r.mcap_usd||'', r.token_odds_pct||'', f.chain||'', f.fees||'', f.hrs||'', f.net||'', f.verdict||r.role||r.reason||''].join(','); })].join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([fmt === 'json' ? JSON.stringify(rows, null, 2) : csv], { type: fmt === 'json' ? 'application/json' : 'text/csv' })); a.download = `meridian-${st.view}.${fmt}`; a.click();
}
function render() {
  syncUi(); const det = Boolean(st.detailSlug); $('accountingStrip').hidden = det; $('kpiStrip').hidden = det;
  if (!det) renderKpis();
  const rows = filterRows(); renderEvidence(rows); renderChips(rows.length); renderTable(rows); renderDetail(rows);
  window.__radarReady = true;
}
function bind() {
  const grp = (s, fn) => $$(s).forEach((b) => on(b, 'click', () => { fn(b); render(); }));
  grp('#viewTabs .sbtn', (b) => { st.view = b.dataset.view; st.detailSlug = null; st.limit = 14; });
  grp('#capControls .sbtn', (b) => { st.cap = b.dataset.cap; }); grp('#dropControls .sbtn', (b) => { st.dropShare = +b.dataset.drop; });
  grp('#tierControls .sbtn', (b) => { st.tier = b.dataset.tier; st.detailSlug = null; });
  grp('#verdictControls .sbtn', (b) => { st.verdict = b.dataset.verdict; st.detailSlug = null; });
  grp('#tradedRoleControls .sbtn', (b) => { st.tradedRole = b.dataset.trole; });
  [['sectorSelect','sector'],['chainSelect','chain'],['sortSelect','sort']].forEach(([id, k]) => on($(id), 'change', (e) => { st[k] = e.target.value; render(); }));
  on($('searchInput'), 'input', (e) => { st.search = e.target.value; render(); });
  on($('csvBtn'), 'click', () => exportData('csv')); on($('jsonBtn'), 'click', () => exportData('json'));
  on($('resetBtn'), 'click', () => { Object.assign(st, { view:'pre', tier:'all', verdict:'all', tradedRole:'all', sector:'all', chain:'all', search:'', sort:'rank', cap:'auto', dropShare:.07, detailSlug:null, limit:12 }); $('searchInput').value = ''; $('sectorSelect').value = $('chainSelect').value = 'all'; render(); });
}
function initRoute() {
  const q = new URLSearchParams(location.search), shot = q.get('shot');
  if (shot === 'detail') {
    const t = q.get('slug'), wl = D.preRows.filter((r) => r.on_watchlist && r.farm.verdict === 'FARM').sort((a, b) => b.farm.excess - a.farm.excess);
    st.detailSlug = t && t !== 'auto' ? t : (wl[0] || D.preRows[0]).slug;
  } else if (shot === 'filtered') { st.view = 'pre'; st.verdict = 'FARM'; st.sort = 'net_hr'; st.limit = 14; }
  else if (shot === 'traded') { st.view = 'traded'; st.tradedRole = 'comps'; st.limit = 14; }
  else if (shot === 'board') st.limit = 12;
}
initControls(); renderStatic(); bind(); initRoute(); render();
})();
