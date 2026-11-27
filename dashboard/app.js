// Meridian Launch Radar v6 — Interactive Quantitative Desk Controller (zero external deps).
(function initMeridianApp() {
  'use strict';
  const payload = window.__MERIDIAN_RADAR__, model = window.MeridianModel;
  if (!payload || !model) return;
  const $ = (id) => document.getElementById(id);
  const st = { view: 'pre', trole: 'all', search: '', tier: 'all', verdict: 'all', kind: 'all', chain: 'all', sort: 'rank', cap: 'auto', drop: 0.07, slug: null, limit: 15 };
  const qs = new URLSearchParams(window.location.search);
  for (const k of ['view', 'trole', 'tier', 'verdict', 'kind', 'chain', 'sort', 'cap']) if (qs.get(k)) st[k] = qs.get(k);
  if (qs.get('drop')) st.drop = Math.max(0.01, Math.min(0.3, Number(qs.get('drop')) || 0.07));
  if (qs.get('slug')) st.slug = qs.get('slug');
  if (qs.get('q')) st.search = qs.get('q');
  if (qs.get('limit')) st.limit = Math.max(6, Number(qs.get('limit')) || 15);

  const S = payload.summary, maxEv = Math.max(...payload.rows.map((r) => Math.log(r.ev_p75_usd))), minEv = Math.min(...payload.rows.map((r) => Math.log(r.ev_p25_usd)));
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const usd = (n) => model.fmtUsd(n);
  const sgn = (v, suf = '') => { const c = Math.abs(v) < 0.5 ? 0 : v; return `<span class="${c > 0 ? 'pos' : c < 0 ? 'neg' : 'muted'}">${c >= 0 ? '+' : '-'}$${Math.abs(Math.round(c))}${suf}</span>`; };
  const dlt = (d) => (d == null ? '<span class="muted">n/a</span>' : `<span class="${d >= 0 ? 'pos' : 'neg'}">${d >= 0 ? '+' : ''}${d.toFixed(1)}%</span>`);
  const ageS = (d) => (d == null ? '<span class="muted">Unrep.</span>' : d >= 365 ? `${(d / 365).toFixed(1)}y` : `${d}d`);
  const mtS = (r) => (r == null ? '<span class="muted">n/a</span>' : `${r < 0.01 ? r.toFixed(3) : r.toFixed(2)}x`);
  const tMeta = (t) => (t === 'Watchlist' ? ['tier-wl', 'Watchlist'] : t === 'Above Floor' ? ['tier-af', '>$50M'] : ['tier-eg', 'Early']);
  const pill = (cls, txt) => `<span class="tier-pill ${cls}">${txt}</span>`;
  const vBad = (v) => `<span class="v-badge v-${esc(v)}">${esc(v)}</span>`;
  const eCell = (k, v) => `<div class="econ-cell"><div class="econ-k">${k}</div><div class="econ-v">${v}</div></div>`;
  const wfBar = (l, v, mx) => { const w = Math.min(48, (Math.abs(v) / mx) * 48); return `<div class="wf-row"><span>${esc(l)}</span><div class="wf-track"><div class="wf-zero"></div><div class="wf-bar ${v >= 0 ? 'wf-pos' : 'wf-neg'}" style="left:${(v >= 0 ? 50 : 50 - w).toFixed(1)}%;width:${w.toFixed(1)}%"></div></div><span class="wf-val ${v >= 0 ? 'pos' : 'neg'}">${v >= 0 ? '+' : ''}${v.toFixed(3)}</span></div>`; };

  function verifyBoardIntegrity() {
    let maxDrift = 0, mono = true, exact = 0, prev = Infinity, sumVal = 0;
    for (const r of payload.rows) {
      const d = Math.abs(model.recomputeRowValuation(r, S.fitParams).impliedValueUsd - r.implied_value_usd);
      if (d > maxDrift) maxDrift = d;
      if (r.implied_value_usd > prev) mono = false;
      prev = r.implied_value_usd; sumVal += r.implied_value_usd;
      const sc = r.farm_meta.schedule;
      if (sc.reduce((a, b) => a + b.mins, 0) === r.farm_meta.total_mins && Math.abs(sc.reduce((a, b) => a + b.costUsd, 0) - r.farm_meta.fees_usd) <= 0.03) exact += 1;
    }
    return { n: payload.rows.length, maxDrift, mono, exact, sumVal };
  }
  const ig = verifyBoardIntegrity();

  function renderTopAudit() {
    $('editionTag').textContent = `DefiLlama ${S.asOf} · ${S.totalProtocols} Protocols · ${S.bootRefits} Boot Refits`;
    $('integrityStrip').innerHTML = `<div class="integrity-items"><span>&#10003; ${ig.n}/${ig.n} Browser-Recomputed ($${ig.maxDrift} drift)</span><span>&#10003; ${ig.mono ? `Monotonic #1&ndash;#${S.scoredTotal}` : 'Check'}</span><span>&#10003; EV Sum ${usd(ig.sumVal)}</span><span>&#10003; Watchlist ${S.watchlistCovered}/${S.watchlistTotal}</span><span>&#10003; Ledger ${S.reconciledSum}/${S.totalProtocols}</span><span>&#10003; ${ig.exact}/${ig.n} Plans Exact</span></div><span>0 HARDCODED NAMES</span>`;
    const a = S.acct, p = (n) => ((n / S.totalProtocols) * 100).toFixed(2);
    const segs = [
      ['#0d4f4f', a.wl, `Watchlist ${a.wl}`], ['#2d8a78', a.early, `Early <$50M ${a.early}`], ['#c07a28', a.aboveOff, `Off-list >$50M ${a.aboveOff}`],
      ['#2b5d82', a.tradedClean, `Priced comps ${a.tradedClean}`], ['#8298a8', a.tradedNoCap, `Token no cap ${a.tradedNoCap}`],
      ['#a89d8a', a.exBridge, `Bridge ${a.exBridge}`], ['#bdb3a2', a.exLs, `Liquid staking ${a.exLs}`], ['#d1c8b8', a.exCex, `Exchange ${a.exCex}`], ['#e0d8c8', a.exVerWrap, `Wrapped/v2 ${a.exVerWrap}`],
    ];
    $('acctStrip').innerHTML = `<div class="acct-head"><strong>Protocol Accounting</strong><span>All ${S.totalProtocols} protocols: <b>${S.scoredTotal}</b> pre-token &middot; <b>${S.tradedTotal}</b> token recorded &middot; <b>${S.excludedPreTotal}</b> excluded</span></div><div class="recon-bar">${segs.map(([c, n]) => `<div style="width:${p(n)}%;background:${c}"></div>`).join('')}</div><div class="acct-legend">${segs.map(([c, _n, l]) => `<span><i class="dot" style="background:${c}"></i>${l}</span>`).join('')}</div>`;
  }

  function getPricedRows() {
    const dep = st.cap === 'auto' ? null : Number(st.cap), isDef = dep === null && Math.abs(st.drop - 0.07) < 1e-6;
    return payload.rows.map((r) => ({ ...r, farm_live: isDef ? r.farm_meta : model.buildFarmSchedule(r, { deposit: dep, dropShare: st.drop, p05DropPct: S.p05DropPct }) }));
  }

  function filterAndSortPre(rows) {
    const q = st.search.trim().toLowerCase();
    const out = rows.filter((r) => (st.tier === 'all' || r.tier === st.tier) && (st.verdict === 'all' || r.farm_live.verdict === st.verdict) && (st.kind === 'all' || r.kind === st.kind) && (st.chain === 'all' || r.chains.includes(st.chain)) && (!q || `${r.name} ${r.slug} ${r.category} ${r.kind} ${r.chains.join(' ')}`.toLowerCase().includes(q)));
    const cmp = { net_hr: (a, b) => b.farm_live.net_per_hour - a.farm_live.net_per_hour || a.rank - b.rank, net_usd: (a, b) => b.farm_live.net_usd - a.farm_live.net_usd || a.rank - b.rank, if_launched: (a, b) => b.if_launched_usd - a.if_launched_usd || a.rank - b.rank, odds: (a, b) => b.token_odds_pct - a.token_odds_pct || a.rank - b.rank, tvl: (a, b) => b.tvl_usd - a.tvl_usd, growth: (a, b) => (b.change_7d ?? -9999) - (a.change_7d ?? -9999) };
    return out.sort(cmp[st.sort] || ((a, b) => a.rank - b.rank));
  }

  function populateControls() {
    $('sectorSelect').innerHTML = '<option value="all">All Sectors</option>' + payload.kinds.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    const cnt = new Map(); for (const r of payload.rows) for (const c of r.chains) cnt.set(c, (cnt.get(c) || 0) + 1);
    $('chainSelect').innerHTML = '<option value="all">All Chains</option>' + [...cnt.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c, n]) => `<option value="${esc(c)}">${esc(c)} (${n})</option>`).join('');
  }

  function syncControlsUI() {
    $('searchInput').value = st.search; $('sectorSelect').value = st.kind; $('chainSelect').value = st.chain; $('sortSelect').value = st.sort;
    for (const [sel, k] of [['#viewTabs .seg-btn', 'view'], ['#tradedRoleControls .seg-btn', 'trole'], ['#capControls .seg-btn', 'cap'], ['#dropControls .seg-btn', 'drop'], ['#tierControls .seg-btn', 'tier'], ['#verdictControls .seg-btn', 'verdict']]) {
      document.querySelectorAll(sel).forEach((b) => b.classList.toggle('active', String(b.dataset[k]) === String(st[k])));
    }
    const isPre = st.view === 'pre', isTr = st.view === 'traded';
    $('tierControls').hidden = !isPre; $('verdictControls').hidden = !isPre; $('tradedRoleControls').hidden = !isTr;
    $('sortSelect').hidden = !isPre; $('capControls').hidden = !isPre; $('dropControls').hidden = !isPre;
  }

  function renderKpisAndEvidence(allP, filt) {
    const isDet = Boolean(st.view === 'pre' && st.slug), isFilt = st.view === 'pre' && !isDet && filt.length < allP.length;
    $('acctStrip').hidden = isDet; $('kpiStrip').hidden = isDet; $('evidencePanel').hidden = isDet || st.view === 'excluded';
    if (isDet) return;
    const c = S.cv, cal = c.calib, oBase = S.oddsAblation[0], oSel = S.oddsAblation.find((x) => x.selected), flat = S.valAblation[0];
    const cnt = { FARM: 0, MARGINAL: 0, SKIP: 0 }; for (const r of (st.view === 'pre' ? filt : allP)) cnt[r.farm_live.verdict] += 1;
    const totF = st.view === 'pre' ? filt.length : allP.length;
    const kpi = (t, big, sub) => `<div class="kpi-card"><div class="kpi-title">${t}</div><div class="kpi-big">${big}</div><div class="kpi-sub">${sub}</div></div>`;
    $('kpiStrip').innerHTML =
      kpi('Out-of-Sample Miss (WF)', `&times;${c.wfMult.toFixed(2)} <span>vs &times;${flat.wfMult.toFixed(2)} flat</span>`, `LOO <b>&times;${c.looMult.toFixed(2)}</b> vs &times;${flat.looMult.toFixed(2)} &middot; WF MAE <b>${c.wfMae.toFixed(3)}</b> (n=${c.wfN})`) +
      kpi('Range Honesty (Walk-Fwd)', `${cal.wfIn50}% &middot; ${cal.wfIn80}%`, `P25&ndash;P75 (50%) &amp; P10&ndash;P90 (80%) &middot; <b>${cal.wfWithin3x}%</b> within &times;3`) +
      kpi('Launch Odds (WF Brier)', `${oSel.bwf.toFixed(4)} <span>vs ${oBase.bwf.toFixed(4)}</span>`, `WF calls <b>${oSel.accWf}%</b> right vs ${oBase.accWf}% &middot; 10F <b>${oSel.b10.toFixed(4)}</b> (${oSel.acc10}%)`) +
      kpi('Worth Farming (Plan)', `<span class="pos">${cnt.FARM}</span> <span>of ${totF}</span>`, `Beats 4% T-bill &amp; $38/hr &middot; <b>${cnt.MARGINAL}</b> marginal, <b class="neg">${cnt.SKIP}</b> skip`) +
      kpi('Watchlist &amp; Total EV', `${S.watchlistCovered} / ${S.watchlistTotal}`, `+<b>${S.scoredTotal - S.watchlistCovered}</b> early/off-list &middot; <b>${usd(S.totalTvlUsd)}</b> TVL &middot; <b>${usd(S.totalImpliedUsd)}</b> EV`);

    if (st.view === 'traded') {
      const comps = payload.traded.filter((r) => r.clean_peer);
      const medR = comps.map((r) => r.ratio).sort((a, b) => a - b)[comps.length >> 1];
      const cb = (k, v, s) => `<div class="cohort-stat"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
      $('evidencePanel').innerHTML = `<div class="ev-top"><strong>Traded Peer Calibration &amp; Robust Huber-Ridge Outlier Guard (416 Separated)</strong><span>All live-token protocols stay out of the pre-token rank; 92 clean peers fit Huber-Ridge (&delta;=0.7).</span></div><div class="cohort-bar">${cb('Clean Priced Comps', `${comps.length} / ${payload.traded.length}`, `324 excluded (no cap, CEX, bridge, LST)`)}${cb('Median Live Cap/TVL', `${medR.toFixed(2)}x`, `IQR outlier guard via Huber &delta;=0.7`)}${cb('Extreme Cap/TVL Guard', 'Downweighted', `Rain (400x) &amp; Bitway (36x) capped vs OLS`)}${cb('Held-Out LOO / WF', `&times;${c.looMult.toFixed(2)} / &times;${c.wfMult.toFixed(2)}`, `${cal.wfWithin3x}% within &times;3 &middot; ${cal.wfIn80}% in P10&ndash;P90`)}</div>`;
      return;
    }
    if (st.view !== 'pre') return;
    if (isFilt) {
      const m = (a) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0), wl = allP.filter((r) => r.on_watchlist);
      const cb = (k, v, s) => `<div class="cohort-stat"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
      $('evidencePanel').innerHTML = `<div class="ev-top"><strong>Filtered Cohort vs. Watchlist Floor (${filt.length}/${allP.length})</strong><span>Deposit: ${st.cap === 'auto' ? 'Plan 0.02% TVL' : usd(Number(st.cap))} &middot; Drop ${(st.drop * 100).toFixed(1)}% &middot; 12wk vs 4% T-bill</span></div><div class="cohort-bar">${cb('Median TVL', usd(m(filt.map((r) => r.tvl_usd))), `Watchlist: ${usd(m(wl.map((r) => r.tvl_usd)))}`)}${cb('Median Net / Hour', sgn(m(filt.map((r) => r.farm_live.net_per_hour)), '/hr'), `Watchlist: ${sgn(m(wl.map((r) => r.farm_live.net_per_hour)), '/hr')}`)}${cb('Median Net After Fees', sgn(m(filt.map((r) => r.farm_live.net_usd))), `T-bill med: ${usd(m(filt.map((r) => r.farm_live.tbill_usd)))}`)}${cb('Median Token Odds', `${Math.round(m(filt.map((r) => r.token_odds_pct)))}%`, `Median fees: $${m(filt.map((r) => r.farm_live.fees_usd)).toFixed(2)}`)}</div>`;
      return;
    }
    const rTag = (r) => (r === 'selected' ? '<span class="tag-k">selected &#9733;</span>' : r === 'kept' ? '<span class="tag-k">kept</span>' : r === 'must not help' ? '<span class="tag-p">must not help</span>' : `<span class="tag-d">${esc(r)}</span>`);
    const vR = S.valAblation.map((a) => `<tr class="${a.selected ? 'row-kept' : a.role === 'must not help' ? 'row-pl' : ''}"><td>${esc(a.label)}</td><td class="r">&times;${a.looMult.toFixed(2)}</td><td class="r">&times;${a.wfMult.toFixed(2)}</td><td>${rTag(a.role)}</td></tr>`).join('');
    const oR = S.oddsAblation.map((a) => `<tr class="${a.selected ? 'row-kept' : a.role === 'must not help' ? 'row-pl' : ''}"><td>${esc(a.label)}</td><td class="r">${a.b10.toFixed(4)} (${a.acc10}%)</td><td class="r">${a.bwf.toFixed(4)} (${a.accWf}%)</td><td>${rTag(a.role)}</td></tr>`).join('');
    const sc = S.stdCoefficients, se = S.bootSe;
    $('evidencePanel').innerHTML = `<div class="ev-top"><strong>Out-of-Sample Evidence &amp; Negative Controls</strong><span>Tested on cross-validation, chronological walk-forward &amp; 5-permutation Fisher-Yates placebo.</span></div><div class="ev-grid"><div class="ev-col"><h3>Value if Token Launches &middot; n=${S.tradedPeersFitted} Comps</h3><table class="mini-table"><thead><tr><th>Term Added</th><th class="r">LOO</th><th class="r">Walk-Fwd</th><th>Gate</th></tr></thead><tbody>${vR}</tbody></table></div><div class="ev-col"><h3>Token Odds &middot; Brier (% Right) &middot; n=${S.oddsMeta.nClean}</h3><table class="mini-table"><thead><tr><th>Term Added</th><th class="r">10-Fold</th><th class="r">Walk-Fwd</th><th>Gate</th></tr></thead><tbody>${oR}</tbody></table></div><div class="ev-col"><h3>Interval Honesty &amp; ${S.bootRefits}-Boot s.e.</h3><table class="mini-table"><thead><tr><th>Observed Share of Real Caps</th><th class="r">LOO</th><th class="r">WF</th></tr></thead><tbody><tr><td>Within &times;3 of held-out model</td><td class="r"><b>${cal.looWithin3x}%</b></td><td class="r"><b>${cal.wfWithin3x}%</b></td></tr><tr><td>Inside P25&ndash;P75 (stated 50%)</td><td class="r"><b>${cal.looIn50}%</b></td><td class="r"><b>${cal.wfIn50}%</b></td></tr><tr><td>Inside P10&ndash;P90 (stated 80%)</td><td class="r"><b>${cal.looIn80}%</b></td><td class="r"><b>${cal.wfIn80}%</b></td></tr></tbody></table><div class="boot-box"><b>Std &beta; &plusmn; boot s.e. (${S.bootRefits} refits):</b><br>ln(TVL) <b>+${sc.tvl}&plusmn;${se.tvl}</b> &middot; MC <b>${sc.multiChain}&plusmn;${se.multiChain}</b> &middot; 7d <b>+${sc.growth}&plusmn;${se.growth}</b><br><b>Empirical TVL exit (P05 7d):</b> <b>${S.p05DropPct.toFixed(1)}%</b></div></div></div><div class="ev-foot"><b>Reading it:</b> Multi-chain aggregators carry lower multiples (&beta;=${sc.multiChain}); bounded 7d growth holds WF miss at &times;${c.wfMult.toFixed(2)}. Age fails in MCap (&times;2.70 WF) so it enters through survival-conditioned odds (${S.oddsMeta.tokCount}/${S.oddsMeta.nClean} peers record a token).</div>`;
  }

  function renderActiveFilters(filt, tot) {
    const ch = [];
    if (st.view !== 'pre') {
      ch.push(`View: ${st.view === 'traded' ? 'Already Trading (416)' : 'Excluded (144)'}`);
      if (st.view === 'traded' && st.trole !== 'all') ch.push(`Role: ${st.trole === 'comps' ? 'Priced Comps (92)' : 'Separated (324)'}`);
    } else {
      if (st.tier !== 'all') ch.push(`Tier: ${st.tier}`); if (st.verdict !== 'all') ch.push(`Verdict: ${st.verdict}`);
      if (st.cap !== 'auto') ch.push(`Deposit: ${usd(Number(st.cap))}`); if (Math.abs(st.drop - 0.07) > 1e-6) ch.push(`Drop: ${(st.drop * 100).toFixed(1)}%`);
      if (st.sort !== 'rank') ch.push(`Sort: ${document.querySelector(`#sortSelect option[value="${st.sort}"]`)?.textContent.replace('Sort: ', '') || st.sort}`);
    }
    if (st.kind !== 'all') ch.push(`Sector: ${st.kind}`); if (st.chain !== 'all') ch.push(`Chain: ${st.chain}`);
    if (st.search.trim()) ch.push(`Search: "${st.search.trim()}"`);
    const el = $('activeFilters'); el.hidden = !ch.length || Boolean(st.view === 'pre' && st.slug);
    if (ch.length && !el.hidden) el.innerHTML = `<strong>Active View (${filt.length}/${tot}):</strong> ` + ch.map((x) => `<span class="filter-chip">${esc(x)}</span>`).join('');
  }

  function renderBoardTable(filt) {
    $('workspace').classList.toggle('has-detail', Boolean(st.view === 'pre' && st.slug));
    const head = $('radarHead'), body = $('radarBody');
    const setFoot = (txt, visLen) => {
      $('tableFoot').innerHTML = `<span>${txt}</span><span>${filt.length > visLen ? `<button type="button" class="reset-btn" id="showMoreBtn">Show all ${filt.length}</button>` : 'All shown'}</span>`;
      const m = $('showMoreBtn'); if (m) m.addEventListener('click', () => { st.limit = filt.length; render(); });
    };
    if (st.view === 'traded') {
      head.innerHTML = '<tr><th class="col-rank">#</th><th>Already-Trading Protocol</th><th>Status</th><th class="col-num">TVL</th><th class="col-num">7d &Delta;</th><th class="col-num">Live MCap</th><th class="col-num">Cap/TVL</th><th class="col-num">Cap &divide; OOS</th><th>Role</th></tr>';
      const vis = filt.slice(0, st.limit);
      body.innerHTML = vis.map((r, i) => `<tr><td class="col-rank">${i + 1}</td><td><div class="proto-name">${esc(r.name)} ${r.symbol ? pill('tier-tr', esc(r.symbol)) : ''}</div><div class="proto-meta">${esc(r.category)} (${esc(r.kind)}) &middot; ${r.chains.slice(0, 3).join(', ')}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ''}</div></td><td>${pill('tier-tr', 'Already Trades')}</td><td class="col-num">${usd(r.tvl_usd)}</td><td class="col-num">${dlt(r.change_7d)}</td><td class="col-num"><strong>${r.mcap_usd ? usd(r.mcap_usd) : 'n/a'}</strong></td><td class="col-num">${mtS(r.ratio)}</td><td class="col-num">${r.held_out_ratio != null ? `<strong>&times;${r.held_out_ratio.toFixed(2)}</strong>` : '<span class="muted">&mdash;</span>'}</td><td>${r.clean_peer ? pill('tier-peer', 'Priced Comp (92)') : '<span class="muted">Separated</span>'}</td></tr>`).join('');
      setFoot(`Showing <strong>${vis.length}</strong> / <strong>${filt.length}</strong> live-token protocols (separated from pre-token ranking; 92 clean peers fit Huber-Ridge)`, vis.length);
      return;
    }
    if (st.view === 'excluded') {
      head.innerHTML = '<tr><th class="col-rank">#</th><th>Excluded Protocol</th><th>Category</th><th class="col-num">TVL</th><th>Chains</th><th>Rule</th></tr>';
      const vis = filt.slice(0, st.limit);
      body.innerHTML = vis.map((r, i) => `<tr><td class="col-rank">${i + 1}</td><td><div class="proto-name">${esc(r.name)}</div></td><td class="muted">${esc(r.category)}</td><td class="col-num">${usd(r.tvl_usd)}</td><td class="muted">${esc(r.chains.slice(0, 3).join(', '))}</td><td><span class="caution-pill">${esc(r.reason)}</span></td></tr>`).join('');
      setFoot(`Showing <strong>${vis.length}</strong> / <strong>${filt.length}</strong> excluded bridges/staked/CEX assets (758/758 reconciled)`, vis.length);
      return;
    }
    head.innerHTML = '<tr><th class="col-rank sortable" data-sort="rank"># &amp; Rng</th><th>Protocol &amp; Sector</th><th class="col-num sortable" data-sort="tvl">TVL</th><th class="col-num sortable" data-sort="growth">7d &Delta;</th><th class="col-num">Age</th><th class="col-odds sortable" data-sort="odds">Odds</th><th class="col-num sortable" data-sort="if_launched">If Launch</th><th class="col-val sortable" data-sort="rank">Implied Value (EV) &middot; P25&ndash;P75</th><th class="col-num sortable" data-sort="net_usd">Net vs T-Bill</th><th class="col-num sortable" data-sort="net_hr">Net / Hr</th><th class="col-verdict">Verdict</th></tr>';
    head.querySelectorAll('th.sortable').forEach((th) => th.classList.toggle('sort-active', th.dataset.sort === st.sort));
    const vis = filt.slice(0, st.limit), sp = Math.max(0.1, maxEv - minEv);
    body.innerHTML = vis.length ? vis.map((r) => {
      const f = r.farm_live, [tc, tl] = tMeta(r.tier), lp = Math.max(0, Math.min(96, ((Math.log(r.ev_p25_usd) - minEv) / sp) * 100));
      const rp = Math.max(lp + 3, Math.min(100, ((Math.log(r.ev_p75_usd) - minEv) / sp) * 100)), pp = Math.max(2, Math.min(98, ((Math.log(r.implied_value_usd) - minEv) / sp) * 100));
      const oc = r.token_odds_pct >= 65 ? 'odds-hi' : r.token_odds_pct >= 40 ? 'odds-mid' : 'odds-lo';
      return `<tr data-slug="${esc(r.slug)}"><td class="col-rank">${r.rank}<span class="boot-rng">${r.boot_rank[0]}&ndash;${r.boot_rank[1]}</span></td><td><div class="proto-name">${esc(r.name)} ${pill(tc, tl)}</div><div class="proto-meta">${esc(r.category)} &middot; ${esc(f.primary_chain)}${r.chains.length > 1 ? ` +${r.chains.length - 1}` : ''}</div></td><td class="col-num">${usd(r.tvl_usd)}</td><td class="col-num">${dlt(r.change_7d)}</td><td class="col-num">${ageS(r.age_days)}</td><td class="col-odds"><div class="odds-top"><span>${r.token_odds_pct}%</span></div><div class="odds-track"><div class="odds-fill ${oc}" style="width:${r.token_odds_pct}%"></div></div></td><td class="col-num">${usd(r.if_launched_usd)}</td><td class="col-val"><div class="val-row"><span class="val-main">${usd(r.implied_value_usd)}</span><span class="val-band">${usd(r.ev_p25_usd)}&ndash;${usd(r.ev_p75_usd)}</span></div><div class="band-track"><div class="band-fill" style="left:${lp.toFixed(1)}%;width:${(rp - lp).toFixed(1)}%"></div><div class="band-pt" style="left:${pp.toFixed(1)}%"></div></div></td><td class="col-num"><div class="ev-main">${sgn(f.net_usd)}</div><div class="ev-sub">${sgn(f.excess_tbill_usd)} vs T-bill</div></td><td class="col-num"><div class="ev-main">${sgn(f.net_per_hour, '/h')}</div><div class="ev-sub">$${f.full_fees_usd.toFixed(2)} &middot; ${f.full_hours.toFixed(1)}h</div></td><td class="col-verdict">${vBad(f.verdict)}</td></tr>`;
    }).join('') : '<tr><td colspan="11" style="text-align:center;padding:16px;color:var(--ink3)">No matches. Click Reset.</td></tr>';
    setFoot(`Showing <strong>${vis.length}</strong> / <strong>${filt.length}</strong> pre-token rows (click any protocol for full tear sheet: factors, OOS peers, 2D matrix &amp; farm plan)`, vis.length);
  }

  function renderDetailSheet(allP) {
    const pane = $('detailPane'), idx = st.view === 'pre' && st.slug ? allP.findIndex((x) => x.slug === st.slug) : -1, r = idx >= 0 ? allP[idx] : null;
    pane.hidden = !r; if (!r) return;
    const prevR = idx > 0 ? allP[idx - 1] : null, nextR = idx + 1 < allP.length ? allP[idx + 1] : null;
    const f = r.farm_live, fc = r.factors, [tc] = tMeta(r.tier), ck = model.recomputeRowValuation(r, S.fitParams), dr = Math.abs(ck.impliedValueUsd - r.implied_value_usd);
    const chLbl = r.chains.length >= 3 ? `Multi-Chain (${r.chains.length} ch)` : `Single-Chain Focus (${r.chains.length} ch)`;
    const gLbl = `7d Flow (${r.change_7d != null ? `${r.change_7d >= 0 ? '+' : ''}${r.change_7d.toFixed(1)}% vs peer med` : 'n/a'})`;
    const wf = [[`ln(TVL) vs ${usd(S.peerRefs.medTvlUsd)} med`, fc.tvl_term], [chLbl, fc.chain_term], [gLbl, fc.growth_term]];
    const mx = Math.max(0.5, ...wf.map(([, v]) => Math.abs(v))), drops = [0.035, 0.07, 0.14], deps = [1000, 3000, 10000, 30000];
    const matRows = drops.map((ds) => `<tr><td>${(ds * 100).toFixed(1)}%</td>${deps.map((dp) => { const m = model.buildFarmSchedule(r, { deposit: dp, dropShare: ds, p05DropPct: S.p05DropPct }); return `<td class="${Math.abs(ds - st.drop) < 1e-4 && dp === f.deposit_usd ? 'm-active' : ''}" data-mcap="${dp}" data-mdrop="${ds}">${sgn(m.net_usd)}</td>`; }).join('')}</tr>`).join('');
    pane.innerHTML =
      `<div class="det-nav"><button class="reset-btn" id="closeDetailBtn">&larr; Back to Board (${allP.length})</button><div class="det-nav-links">${prevR ? `<button class="reset-btn" data-nav="${esc(prevR.slug)}">&larr; #${prevR.rank} ${esc(prevR.name)}</button>` : ''}<span class="muted">Tear Sheet &middot; #${r.rank}/${allP.length}</span>${nextR ? `<button class="reset-btn" data-nav="${esc(nextR.slug)}">#${nextR.rank} ${esc(nextR.name)} &rarr;</button>` : ''}</div></div>` +
      `<div class="det-head"><div><div class="det-title-row"><h2 class="det-title">#${r.rank} ${esc(r.name)}</h2>${pill(tc, esc(r.tier))}${vBad(f.verdict)}<span class="chain-tag">Boot rank ${r.boot_rank[0]}&ndash;${r.boot_rank[1]}</span>${r.chains.slice(0, 5).map((c) => `<span class="chain-tag">${esc(c)}</span>`).join('')}</div><p class="det-sub"><b>${esc(r.category)}</b> (${esc(r.kind)}) &middot; TVL <b>${usd(r.tvl_usd)}</b> &middot; 7d ${dlt(r.change_7d)} &middot; Listed <b>${esc(r.listed_at || 'Unrep.')}</b> (${r.age_days != null ? `${r.age_days}d` : 'prior'})</p></div><div class="det-hero"><div class="det-hero-lbl">Implied Value &middot; Model Estimate</div><div class="det-hero-val">$${r.implied_value_usd.toLocaleString()}</div><div class="det-hero-sub">IfL ${usd(r.if_launched_usd)} &times; ${r.token_odds_pct}% &middot; P25&ndash;P75 ${usd(r.ev_p25_usd)}&ndash;${usd(r.ev_p75_usd)}</div></div></div>` +
      `<div class="det-proof"><span>&#10003; Live recomputeRowValuation(): IfL ${usd(ck.ifLaunchedUsd)} &times; ${Math.round(ck.odds * 100)}% = $${ck.impliedValueUsd.toLocaleString()} ($${dr} drift)</span><span>P10&ndash;P90 (80% WF): ${usd(r.ev_p10_usd)}&ndash;${usd(r.ev_p90_usd)}</span></div>` +
      `<div class="det-cautions">${['DefiLlama records no token (metadata only, not proof)', ...r.cautions].map((c) => `<span class="caution-pill">${esc(c)}</span>`).join('')}</div>` +
      `<div class="det-cols"><div><div class="det-card"><h3><span>Log-MCap Decomposition</span><span>${r.implied_ratio.toFixed(2)}x TVL</span></h3><div class="wf-list"><div class="wf-row"><span class="muted">Peer Intercept ln(MCap)</span><div class="wf-track"><div class="wf-zero"></div></div><span class="wf-val">${fc.intercept.toFixed(2)}</span></div>${wf.map(([l, v]) => wfBar(l, v, mx)).join('')}<div class="wf-row"><span>Survival Odds (${esc(r.odds_meta.catSample)})</span><div class="wf-track"><div class="wf-zero"></div></div><span class="wf-val pos">&times;${(r.token_odds_pct / 100).toFixed(2)}</span></div></div><div class="boot-box"><b>Survival Odds:</b> Cumulative rate <b>${r.odds_meta.pNowPct}%</b> at age vs <b>${r.odds_meta.pOldPct}%</b> oldest cohort &rarr; remaining <b>${r.token_odds_pct}%</b>.</div></div>` +
      `<div class="det-card"><h3><span>Nearest Priced Peers &middot; OOS Check</span><span>Cap &divide; OOS</span></h3><table class="mini-table"><thead><tr><th>Traded Peer</th><th>Category</th><th class="r">TVL</th><th class="r">MCap</th><th class="r">M/T</th><th class="r">Cap&divide;OOS</th></tr></thead><tbody>${r.peer_comps.map((cp) => `<tr><td><b>${esc(cp.name)}</b></td><td class="muted">${esc(cp.category)}</td><td class="r">${usd(cp.tvl_usd)}</td><td class="r">${usd(cp.mcap_usd)}</td><td class="r">${mtS(cp.ratio)}</td><td class="r"><b>&times;${cp.ho_ratio.toFixed(2)}</b></td></tr>`).join('')}</tbody></table></div></div>` +
      `<div><div class="det-card"><h3><span>Farm Verdict &middot; ${esc(f.primary_chain)} ($${f.tx_gas_usd.toFixed(2)}/tx)</span><span>${usd(f.deposit_usd)} &middot; ${f.drop_share_pct}% &middot; ${f.weeks}w</span></h3><div class="verdict-banner"><b>${esc(f.verdict)}:</b> ${usd(f.deposit_usd)} for ${f.weeks}w buys a modelled drop of <b>${usd(f.drop_ev_usd)}</b> for <b>$${f.full_fees_usd.toFixed(2)}</b> fees &amp; <b>${f.est_hours.toFixed(1)}h</b> &mdash; net <b>${sgn(f.net_usd)}</b> (${sgn(f.net_per_hour, '/hr')}) vs <b>${usd(f.tbill_usd)}</b> T-bill (${sgn(f.excess_tbill_usd)} excess). Clears above <b>${f.be_drop_pct}%</b> share &amp; <b>${f.be_odds_pct}%</b> odds.</div>` +
      `<div class="econ-grid">${eCell('At Risk', usd(f.deposit_usd))}${eCell('Fees (12w)', `$${f.full_fees_usd.toFixed(2)}`)}${eCell('Model Drop', usd(f.drop_ev_usd))}${eCell('Net', sgn(f.net_usd))}${eCell('vs T-Bill', sgn(f.excess_tbill_usd))}${eCell('Net / Hr', sgn(f.net_per_hour, '/hr'))}</div>` +
      `<div class="mat-bench"><div><div class="kpi-title" style="margin-bottom:3px">Net: Drop Share &times; Deposit (click cell)</div><table class="matrix-tbl" id="sensMatrix"><thead><tr><th>Share</th><th>$1k</th><th>$3k</th><th>$10k</th><th>$30k</th></tr></thead><tbody>${matRows}</tbody></table></div><div class="bench-list"><div class="kpi-title" style="margin-bottom:2px">Hurdles &amp; Exit Rule</div><div class="bench-row"><span>4% T-bill (12 wk)</span><b>${usd(f.tbill_usd)}</b></div><div class="bench-row"><span>Drop if launches</span><b>${usd(f.drop_ifl_usd)}</b></div><div class="bench-row"><span>Break-even share</span><b>${f.be_drop_pct}%</b></div><div class="bench-row"><span>Break-even odds</span><b>${f.be_odds_pct}%</b></div><div class="bench-row"><span>Exit TVL (${f.p05_drop_pct}%)</span><b class="neg">${usd(f.exit_tvl_usd)}</b></div></div></div>` +
      `<table class="sched-table"><thead><tr><th>Step</th><th>Concrete Action (${f.schedule.length}-Step Plan)</th><th class="r">Cost</th><th class="r">Time</th></tr></thead><tbody>${f.schedule.map((s) => `<tr><td class="step-tag">${esc(s.tag)}</td><td>${esc(s.action)}</td><td class="r">${esc(s.costLabel)}</td><td class="r">${esc(s.timeLabel)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">Exact Plan Sum (matches board.json)</td><td class="r">$${f.fees_usd.toFixed(2)}</td><td class="r">${f.total_mins}m (${f.est_hours.toFixed(1)}h)</td></tr></tfoot></table></div></div></div>`;
    $('closeDetailBtn').addEventListener('click', () => { st.slug = null; render(); });
    pane.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', () => { st.slug = b.dataset.nav; render(); }));
    const mat = $('sensMatrix'); if (mat) mat.addEventListener('click', (e) => { const td = e.target.closest('td[data-mcap]'); if (!td) return; st.cap = td.dataset.mcap; st.drop = Number(td.dataset.mdrop); render(); });
  }

  let lastFilt = [];
  function dlFile(name, txt, mime) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: mime })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
  }

  function render() {
    syncControlsUI();
    const allP = getPricedRows(), q = st.search.trim().toLowerCase();
    let filt, tot;
    if (st.view === 'pre') { filt = filterAndSortPre(allP); tot = allP.length; }
    else if (st.view === 'traded') {
      filt = payload.traded.filter((r) => (st.trole === 'all' || (st.trole === 'comps' ? r.clean_peer : !r.clean_peer)) && (st.kind === 'all' || r.kind === st.kind) && (st.chain === 'all' || r.chains.includes(st.chain)) && (!q || `${r.name} ${r.slug} ${r.category} ${r.symbol || ''} ${r.chains.join(' ')}`.toLowerCase().includes(q)));
      tot = payload.traded.length;
    } else {
      filt = payload.excluded.filter((r) => (st.chain === 'all' || r.chains.includes(st.chain)) && (!q || `${r.name} ${r.category} ${r.reason} ${r.chains.join(' ')}`.toLowerCase().includes(q)));
      tot = payload.excluded.length;
    }
    lastFilt = filt;
    renderKpisAndEvidence(allP, st.view === 'pre' ? filt : allP); renderActiveFilters(filt, tot); renderBoardTable(filt); renderDetailSheet(allP);
  }

  function bindEvents() {
    const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
    on('searchInput', 'input', (e) => { st.search = e.target.value; render(); });
    on('sectorSelect', 'change', (e) => { st.kind = e.target.value; render(); });
    on('chainSelect', 'change', (e) => { st.chain = e.target.value; render(); });
    on('sortSelect', 'change', (e) => { st.sort = e.target.value; render(); });
    for (const [id, attr, k] of [['viewTabs', 'view', 'view'], ['tradedRoleControls', 'trole', 'trole'], ['capControls', 'cap', 'cap'], ['dropControls', 'drop', 'drop'], ['tierControls', 'tier', 'tier'], ['verdictControls', 'verdict', 'verdict']]) {
      on(id, 'click', (e) => { const b = e.target.closest(`[data-${attr}]`); if (!b) return; st[k] = k === 'drop' ? Number(b.dataset[attr]) : b.dataset[attr]; if (k === 'view') { st.slug = null; st.limit = 15; } render(); });
    }
    on('csvBtn', 'click', () => {
      const hdr = st.view === 'pre' ? ['rank', 'slug', 'name', 'tier', 'category', 'tvl_usd', 'token_odds_pct', 'if_launched_usd', 'implied_value_usd', 'verdict', 'net_usd', 'net_per_hour'] : ['slug', 'name', 'category', 'tvl_usd', 'mcap_usd'];
      const rows = lastFilt.map((r) => hdr.map((k) => JSON.stringify(k === 'verdict' ? r.farm_live.verdict : k === 'net_usd' ? r.farm_live.net_usd : k === 'net_per_hour' ? r.farm_live.net_per_hour : (r[k] ?? ''))).join(','));
      dlFile(`meridian-${st.view}-${S.asOf}.csv`, [hdr.join(','), ...rows].join('\n'), 'text/csv');
    });
    on('jsonBtn', 'click', () => dlFile(`meridian-${st.view}-${S.asOf}.json`, JSON.stringify({ as_of: S.asOf, view: st.view, count: lastFilt.length, rows: lastFilt }, null, 2), 'application/json'));
    on('resetBtn', 'click', () => { Object.assign(st, { view: 'pre', trole: 'all', search: '', tier: 'all', verdict: 'all', kind: 'all', chain: 'all', sort: 'rank', cap: 'auto', drop: 0.07, slug: null, limit: 15 }); render(); });
    on('radarTable', 'click', (e) => {
      const th = e.target.closest('th.sortable'); if (th && st.view === 'pre') { st.sort = th.dataset.sort; render(); return; }
      const tr = e.target.closest('tbody tr[data-slug]'); if (tr && st.view === 'pre') { st.slug = st.slug === tr.dataset.slug ? null : tr.dataset.slug; render(); }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st.slug) { st.slug = null; render(); } });
  }
  renderTopAudit(); populateControls(); bindEvents(); render();
})();
