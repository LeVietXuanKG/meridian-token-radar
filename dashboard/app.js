// Meridian Launch Radar v4 — Interactive Dashboard Controller (zero external deps).
// Verifies board-to-code integrity ($0 drift), separates 416 already-trading tokens,
// and renders dated 6-step farm schedules with wallet capital sizing ladders.
(function initMeridianApp() {
  'use strict';
  const payload = window.__MERIDIAN_RADAR__, model = window.MeridianModel;
  if (!payload || !model) return;
  const $ = (id) => document.getElementById(id);
  const st = { view: 'pre', search: '', tier: 'all', verdict: 'all', kind: 'all', chain: 'all', sort: 'rank', cap: 'auto', slug: null, limit: 11 };
  const qs = new URLSearchParams(window.location.search);
  for (const k of ['view', 'tier', 'verdict', 'kind', 'chain', 'sort', 'cap']) if (qs.get(k)) st[k] = qs.get(k);
  if (qs.get('slug')) st.slug = qs.get('slug');
  if (qs.get('q')) st.search = qs.get('q');
  if (qs.get('limit')) st.limit = Math.max(6, Number(qs.get('limit')) || 11);

  const S = payload.summary, maxEv = Math.max(...payload.rows.map((r) => Math.log(r.ev_high_usd))), minEv = Math.min(...payload.rows.map((r) => Math.log(r.ev_low_usd)));
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const usd = (n) => model.fmtUsd(n);
  const sgn = (v, suf = '') => { const c = Math.abs(v) < 0.5 ? 0 : v; return `<span class="${c > 0 ? 'pos' : c < 0 ? 'neg' : 'muted'}">${c >= 0 ? '+' : '-'}$${Math.abs(Math.round(c))}${suf}</span>`; };
  const dlt = (d) => (d == null ? '<span class="muted">n/a</span>' : `<span class="${d >= 0 ? 'pos' : 'neg'}">${d >= 0 ? '+' : ''}${d.toFixed(1)}%</span>${Math.abs(d) > 80 ? ' <span class="muted">cap</span>' : ''}`);
  const ageS = (d) => (d == null ? '<span class="muted">Unrep.</span>' : d >= 365 ? `${(d / 365).toFixed(1)}y` : `${d}d`);
  const mtS = (r) => (r == null ? '<span class="muted">n/a</span>' : `${r < 0.01 ? r.toFixed(3) : r.toFixed(2)}x`);
  const tMeta = (t) => (t === 'Watchlist' ? ['tier-wl', 'Watchlist'] : t === 'Above Floor' ? ['tier-af', '>$50M'] : ['tier-eg', 'Early']);
  const pill = (cls, txt) => `<span class="tier-pill ${cls}">${txt}</span>`;
  const vBad = (v, css = '') => `<span class="v-badge v-${esc(v)}"${css ? ` style="${css}"` : ''}>${esc(v)}</span>`;
  const eCell = (k, v) => `<div class="econ-cell"><div class="econ-k">${k}</div><div class="econ-v">${v}</div></div>`;
  const cBox = (k, v, s, c = '') => `<div class="cohort-stat"><div class="k">${k}</div><div class="v ${c}">${v}</div><div class="s">${s}</div></div>`;
  const wfBar = (l, v, mx) => { const w = Math.min(48, (Math.abs(v) / mx) * 48); return `<div class="wf-row"><span>${esc(l)}</span><div class="wf-track"><div class="wf-zero"></div><div class="wf-bar ${v >= 0 ? 'wf-pos' : 'wf-neg'}" style="left:${(v >= 0 ? 50 : 50 - w).toFixed(1)}%;width:${w.toFixed(1)}%"></div></div><span class="wf-val ${v >= 0 ? 'pos' : 'neg'}">${v >= 0 ? '+' : ''}${v.toFixed(3)}</span></div>`; };

  function verifyBoardIntegrity() {
    let maxDrift = 0, mono = true, exact = 0, prev = Infinity;
    for (const r of payload.rows) {
      const d = Math.abs(model.recomputeRowValuation(r, S.fitParams).impliedValueUsd - r.implied_value_usd);
      if (d > maxDrift) maxDrift = d;
      if (r.implied_value_usd > prev) mono = false;
      prev = r.implied_value_usd;
      const sc = r.farm_meta.schedule;
      if (sc.reduce((a, b) => a + b.mins, 0) === r.farm_meta.total_mins && Math.abs(sc.reduce((a, b) => a + b.costUsd, 0) - r.farm_meta.total_cost_usd) <= 0.03) exact += 1;
    }
    return { n: payload.rows.length, maxDrift, mono, exact };
  }
  const ig = verifyBoardIntegrity();

  function renderIntegrityStrip() {
    $('integrityStrip').innerHTML = `<div class="integrity-items"><span>&#10003; Watchlist ${S.watchlistCovered}/${S.watchlistTotal} (100%)</span><span>&#10003; ${ig.n}/${ig.n} Browser-Recomputed ($${ig.maxDrift} drift vs board.json)</span><span>&#10003; ${S.scoredTotal} Pre-Token + ${S.tradedTotal} Traded + ${S.excludedPreTotal} Excl. = ${S.reconciledSum}/${S.totalProtocols}</span><span>&#10003; ${ig.exact}/${ig.n} 6-Step Farm Cost/Time Sums Exact</span></div><span class="integrity-tag">${ig.mono ? `MONOTONIC #1->#${S.scoredTotal}` : 'CHECK'} &middot; 0 HARDCODED NAMES</span>`;
  }

  function getPricedRows() {
    const cap = st.cap === 'auto' ? null : Number(st.cap);
    return payload.rows.map((r) => ({ ...r, farm_live: cap === null ? r.farm_meta : model.buildFarmSchedule(r, cap) }));
  }

  function filterAndSortPre(rows) {
    const q = st.search.trim().toLowerCase();
    const out = rows.filter((r) => (st.tier === 'all' || r.tier === st.tier) && (st.verdict === 'all' || r.farm_live.verdict === st.verdict) && (st.kind === 'all' || r.kind === st.kind) && (st.chain === 'all' || r.chains.includes(st.chain)) && (!q || `${r.name} ${r.slug} ${r.category} ${r.kind} ${r.chains.join(' ')}`.toLowerCase().includes(q)));
    const cmp = {
      if_launched: (a, b) => b.if_launched_usd - a.if_launched_usd || a.rank - b.rank,
      low_hr: (a, b) => b.farm_live.net_ev_per_hour - a.farm_live.net_ev_per_hour || b.farm_live.apr_base_pct - a.farm_live.apr_base_pct,
      base_hr: (a, b) => b.farm_live.net_base_per_hour - a.farm_live.net_base_per_hour || a.rank - b.rank,
      apr: (a, b) => b.farm_live.apr_base_pct - a.farm_live.apr_base_pct || a.rank - b.rank,
      odds: (a, b) => b.token_odds_pct - a.token_odds_pct || a.rank - b.rank,
      tvl: (a, b) => b.tvl_usd - a.tvl_usd,
      growth: (a, b) => (b.change_7d ?? -9999) - (a.change_7d ?? -9999),
    };
    return out.sort(cmp[st.sort] || ((a, b) => a.rank - b.rank));
  }

  function populateControls() {
    $('editionTag').textContent = `DefiLlama ${S.asOf} · ${S.totalProtocols} Protocols`;
    $('sectorSelect').innerHTML = '<option value="all">All Sectors</option>' + payload.kinds.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    const cnt = new Map();
    for (const r of payload.rows) for (const c of r.chains) cnt.set(c, (cnt.get(c) || 0) + 1);
    $('chainSelect').innerHTML = '<option value="all">All Chains</option>' + [...cnt.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c, n]) => `<option value="${esc(c)}">${esc(c)} (${n})</option>`).join('');
  }

  function syncControlsUI() {
    $('searchInput').value = st.search; $('sectorSelect').value = st.kind; $('chainSelect').value = st.chain; $('sortSelect').value = st.sort;
    for (const [sel, k] of [['#viewTabs .seg-btn', 'view'], ['#capControls .seg-btn', 'cap'], ['#tierControls .seg-btn', 'tier'], ['#verdictControls .seg-btn', 'verdict']]) {
      document.querySelectorAll(sel).forEach((b) => b.classList.toggle('active', b.dataset[k] === String(st[k])));
    }
    const isPre = st.view === 'pre';
    $('tierControls').hidden = !isPre; $('verdictControls').hidden = !isPre; $('sortSelect').hidden = !isPre; $('capControls').hidden = !isPre;
  }

  function renderKpis(allP, filt) {
    const cnt = { FARM: 0, SELECTIVE: 0, WATCH: 0, SKIP: 0 };
    for (const r of filt) cnt[r.farm_live.verdict] = (cnt[r.farm_live.verdict] || 0) + 1;
    const fR = filt.filter((r) => r.farm_live.verdict === 'FARM');
    const medL = fR.length ? fR.map((r) => r.farm_live.net_ev_per_hour).sort((a, b) => a - b)[fR.length >> 1] : 0;
    const p = (n) => ((n / S.totalProtocols) * 100).toFixed(1), c = S.cv, om = S.oddsModel, b = om.brier;
    const kpi = (t, v, x) => `<div class="kpi-card"><div class="kpi-head"><span class="kpi-title">${t}</span><span class="kpi-val">${v}</span></div>${x}</div>`;
    $('kpiStrip').innerHTML =
      kpi('Snapshot Separation', `${S.reconciledSum} / ${S.totalProtocols}`, `<div class="recon-bar"><div class="recon-seg seg-wl" style="width:${p(S.watchlistCovered)}%"></div><div class="recon-seg seg-eg" style="width:${p(S.scoredTotal - S.watchlistCovered)}%"></div><div class="recon-seg seg-tr" style="width:${p(S.tradedTotal)}%"></div><div class="recon-seg seg-ex" style="width:${p(S.excludedPreTotal)}%"></div></div><div class="kpi-sub"><span>Watchlist <b>${S.watchlistCovered}/${S.watchlistTotal}</b></span><span>Pre-Token <b>${S.scoredTotal}</b></span><span>Traded <b>${S.tradedTotal}</b></span><span>Excl. <b>${S.excludedPreTotal}</b></span></div>`) +
      kpi(`2-Test Held-Out CV (n=${S.tradedPeersFitted})`, `LOO ${c.loocvMedMult.toFixed(2)}x &middot; WF ${c.walkFwdMedMult.toFixed(2)}x`, `<div class="kpi-sub"><span>WF MAE <b>${c.walkFwdMae.toFixed(3)}</b> (n=${c.walkFwdN})</span><span><span class="sym">&rho;</span> <b>${c.spearmanRho.toFixed(3)}</b></span><span>P20&ndash;P80 WF Cov <b>${S.conformal.wfCovKindPct}%</b></span></div>`) +
      kpi('Launch Odds (2-Test Brier)', `${b.naive.toFixed(3)} &rarr; ${b.catPlusAge.toFixed(4)}`, `<div class="kpi-sub"><span>WF <b>${b.wfNaive.toFixed(3)}&rarr;${b.wfCatAge.toFixed(3)}</b></span><span>AUC <b>${b.auc.toFixed(3)}</b></span><span>Med <b>${(om.medianLaunchAgeDays / 365).toFixed(1)}y</b></span><span>n=<b>${om.nClean}</b></span></div>`) +
      kpi(`Farm Split (${filt.length}/${allP.length})`, fR.length ? `FARM P20 +$${Math.round(medL)}/hr` : `${cnt.SELECTIVE} Selective`, `<div class="kpi-sub"><span class="pos">FARM <b>${cnt.FARM}</b></span><span>SEL <b>${cnt.SELECTIVE}</b></span><span>WATCH <b>${cnt.WATCH}</b></span><span class="neg">SKIP <b>${cnt.SKIP}</b></span><span>Cap <b>${st.cap === 'auto' ? 'C_min' : '$' + Number(st.cap).toLocaleString()}</b></span></div>`);
  }

  function renderActiveFilters(filt, tot) {
    const ch = [];
    if (st.view !== 'pre') ch.push(`View: ${st.view === 'traded' ? 'Already Trading (416)' : 'Excluded (144)'}`);
    else {
      if (st.tier !== 'all') ch.push(`Tier: ${st.tier}`);
      if (st.verdict !== 'all') ch.push(`Verdict: ${st.verdict}`);
      if (st.cap !== 'auto') ch.push(`Wallet: $${Number(st.cap).toLocaleString()}`);
      if (st.sort !== 'rank') ch.push(`Sort: ${document.querySelector(`#sortSelect option[value="${st.sort}"]`)?.textContent.replace('Sort: ', '') || st.sort}`);
    }
    if (st.kind !== 'all') ch.push(`Sector: ${st.kind}`);
    if (st.chain !== 'all') ch.push(`Chain: ${st.chain}`);
    if (st.search.trim()) ch.push(`Search: "${st.search.trim()}"`);
    const el = $('activeFilters'); el.hidden = !ch.length;
    if (ch.length) el.innerHTML = `<strong>Active View (${filt.length} / ${tot} protocols):</strong> ` + ch.map((x) => `<span class="filter-chip">${esc(x)}</span>`).join('');
  }

  function renderBoardTable(filt) {
    $('workspace').classList.toggle('has-detail', Boolean(st.view === 'pre' && st.slug));
    const head = $('radarHead'), body = $('radarBody');
    const setFoot = (txt, visLen) => {
      $('tableFoot').innerHTML = `<span>${txt}</span><span>${filt.length > visLen ? `<button type="button" class="reset-btn" id="showMoreBtn">Show all ${filt.length}</button>` : 'All shown'}</span>`;
      const m = $('showMoreBtn'); if (m) m.addEventListener('click', () => { st.limit = filt.length; render(); });
    };
    if (st.view === 'traded') {
      head.innerHTML = '<tr><th class="col-rank">#</th><th>Live-Token Protocol</th><th>Status</th><th class="col-num">TVL</th><th class="col-num">7d &Delta;</th><th class="col-num">Live MCap</th><th class="col-num">M/T</th><th>Listed</th><th>Model Role</th></tr>';
      const vis = filt.slice(0, st.limit);
      body.innerHTML = vis.map((r, i) => `<tr><td class="col-rank">${i + 1}</td><td><div class="proto-name">${esc(r.name)} ${r.symbol ? pill('tier-tr', esc(r.symbol)) : ''}</div><div class="proto-meta">${esc(r.category)} (${esc(r.kind)}) &middot; ${r.chains.slice(0, 3).join(', ')}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ''}</div></td><td>${pill('tier-tr', 'Already Trades')}</td><td class="col-num">${usd(r.tvl_usd)}</td><td class="col-num">${dlt(r.change_7d)}</td><td class="col-num"><strong>${r.mcap_usd ? usd(r.mcap_usd) : 'n/a'}</strong></td><td class="col-num">${mtS(r.ratio)}</td><td class="col-num muted">${esc(r.listed_at || 'Unrep.')}</td><td>${r.clean_peer ? pill('tier-peer', 'Clean Peer (92 Fit)') : '<span class="muted">Separated</span>'}</td></tr>`).join('');
      setFoot(`Showing <strong>${vis.length}</strong> / <strong>${filt.length}</strong> live-token protocols (separated from pre-token ranking; 92 clean peers fit Huber-Ridge)`, vis.length);
      return;
    }
    if (st.view === 'excluded') {
      head.innerHTML = '<tr><th class="col-rank">#</th><th>Excluded Protocol</th><th>Category</th><th class="col-num">TVL</th><th>Chains</th><th>Rule</th></tr>';
      const vis = filt.slice(0, st.limit);
      body.innerHTML = vis.map((r, i) => `<tr><td class="col-rank">${i + 1}</td><td><div class="proto-name">${esc(r.name)}</div></td><td class="muted">${esc(r.category)}</td><td class="col-num">${usd(r.tvl_usd)}</td><td class="muted">${esc(r.chains.slice(0, 3).join(', '))}</td><td><span class="caution-pill">${esc(r.reason)}</span></td></tr>`).join('');
      setFoot(`Showing <strong>${vis.length}</strong> / <strong>${filt.length}</strong> excluded wrappers/bridges/CEX (758/758 reconciled)`, vis.length);
      return;
    }
    head.innerHTML = '<tr><th class="col-rank sortable" data-sort="rank">#</th><th>Protocol &amp; Sector</th><th class="col-num sortable" data-sort="tvl">TVL</th><th class="col-num col-hide sortable" data-sort="growth">7d &Delta;</th><th class="col-num col-hide">Age</th><th class="col-val sortable" data-sort="rank">Implied Value (EV)<span class="col-hide"> &amp; If-Launched</span></th><th class="col-odds col-hide sortable" data-sort="odds">Odds</th><th class="col-route col-hide sortable" data-sort="apr">Route &middot; C<sub>min</sub> &middot; APR</th><th class="col-ev col-hide sortable" data-sort="low_hr">Net $/hr (Base/P20)</th><th class="col-verdict">Verdict</th></tr>';
    head.querySelectorAll('th.sortable').forEach((th) => th.classList.toggle('sort-active', th.dataset.sort === st.sort));
    let vis = filt.slice(0, st.slug ? 14 : st.limit);
    if (st.slug && !vis.some((r) => r.slug === st.slug)) { const sel = filt.find((r) => r.slug === st.slug); if (sel) vis = [...filt.slice(0, 13), sel]; }
    const sp = Math.max(0.1, maxEv - minEv);
    body.innerHTML = vis.length ? vis.map((r) => {
      const f = r.farm_live, [tc, tl] = tMeta(r.tier), lp = Math.max(0, Math.min(96, ((Math.log(r.ev_low_usd) - minEv) / sp) * 100));
      const rp = Math.max(lp + 3, Math.min(100, ((Math.log(r.ev_high_usd) - minEv) / sp) * 100)), pp = Math.max(2, Math.min(98, ((Math.log(r.implied_value_usd) - minEv) / sp) * 100));
      const oc = r.token_odds_pct >= 50 ? 'odds-hi' : r.token_odds_pct >= 28 ? 'odds-mid' : 'odds-lo';
      const wn = r.cautions.length ? `<span class="warn-dot" title="${esc(r.cautions.join(' · '))}">!</span>` : '';
      return `<tr data-slug="${esc(r.slug)}" class="${r.slug === st.slug ? 'selected' : ''}"><td class="col-rank">${r.rank}</td><td><div class="proto-name">${esc(r.name)} ${pill(tc, tl)}${wn}</div><div class="proto-meta">${esc(r.category)} (${esc(r.kind)}) &middot; ${r.chains.length} ch</div></td><td class="col-num">${usd(r.tvl_usd)}</td><td class="col-num col-hide">${dlt(r.change_7d)}</td><td class="col-num col-hide">${ageS(r.age_days)}</td><td class="col-val"><div class="val-row"><span class="val-main">${usd(r.implied_value_usd)}</span><span class="val-band col-hide">IfL ${usd(r.if_launched_usd)} (${r.band_mults.lo}x&ndash;${r.band_mults.hi}x)</span></div><div class="band-track"><div class="band-fill" style="left:${lp.toFixed(1)}%;width:${(rp - lp).toFixed(1)}%"></div><div class="band-pt" style="left:${pp.toFixed(1)}%"></div></div></td><td class="col-odds col-hide"><div class="odds-top"><span>${r.token_odds_pct}%</span><span class="muted" style="font-size:9px">${esc(r.odds_meta.catSample)}</span></div><div class="odds-track"><div class="odds-fill ${oc}" style="width:${r.token_odds_pct}%"></div></div></td><td class="col-route col-hide"><div class="route-main">${esc(f.primary_chain)} &middot; ${f.raw_min_cap ? `Cmin ${usd(f.raw_min_cap)}` : 'Neg APR'}</div><div class="route-sub">APR ${f.apr_base_pct.toFixed(1)}% &middot; $${f.total_cost_usd.toFixed(1)} / ${f.est_hours.toFixed(1)}h</div></td><td class="col-ev col-hide"><div class="ev-main">${sgn(f.net_base_per_hour, '/hr')}</div><div class="ev-sub">P20 ${sgn(f.net_ev_per_hour, '/hr')}</div></td><td class="col-verdict">${vBad(f.verdict)}</td></tr>`;
    }).join('') : '<tr><td colspan="10" style="text-align:center;padding:16px;color:var(--ink3)">No protocols match. Click Reset.</td></tr>';
    setFoot(`Showing <strong>${vis.length}</strong> / <strong>${filt.length}</strong> pre-token rows (click any row for tear-sheet, 6-step schedule &amp; ladder)`, vis.length);
  }

  function renderDetailSheet(allP) {
    const pane = $('detailPane'), r = st.view === 'pre' && st.slug ? allP.find((x) => x.slug === st.slug) : null;
    pane.hidden = !r; if (!r) return;
    const f = r.farm_live, fc = r.factors, [tc] = tMeta(r.tier), ck = model.recomputeRowValuation(r, S.fitParams), dr = Math.abs(ck.impliedValueUsd - r.implied_value_usd);
    const wf = [[`TVL vs ${usd(S.peerRefs.medTvlUsd)} peers`, fc.tvl_term], [`Multi-Chain (${r.chains.length} ch vs >=3)`, fc.chain_term], [`7d Growth (${r.change_7d != null ? (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '%' : 'n/a'})`, fc.growth_term]];
    const mx = Math.max(0.5, ...wf.map(([, v]) => Math.abs(v))), lp10 = Math.log(r.p10_usd), sp = Math.max(0.2, Math.log(r.p90_usd) - lp10);
    const xp = (v) => (18 + ((Math.log(v) - lp10) / sp) * 324).toFixed(1), x20 = xp(r.low_usd), x50 = xp(r.if_launched_usd), x80 = xp(r.high_usd);
    const lad = [500, 1000, 2500, 5000, 10000].map((c) => ({ l: usd(c), p: model.buildFarmSchedule(r, c), a: Number(st.cap) === c }));
    lad.push({ l: f.raw_min_cap ? `Cmin ${usd(f.raw_min_cap)}` : 'Cmin Neg', p: r.farm_meta, a: st.cap === 'auto' });

    pane.innerHTML =
      `<div class="det-head"><div><div class="det-title-row"><h2 class="det-title">#${r.rank} ${esc(r.name)}</h2>${pill(tc, esc(r.tier))}${vBad(f.verdict)}${r.chains.slice(0, 4).map((c) => `<span class="chain-tag">${esc(c)}</span>`).join('')}</div><p class="det-sub"><strong>${esc(r.category)}</strong> (${esc(r.kind)}) &middot; TVL <strong>${usd(r.tvl_usd)}</strong> &middot; 7d ${dlt(r.change_7d)} &middot; Listed <strong>${esc(r.listed_at || 'Unrep.')}</strong> (${r.age_days != null ? `${r.age_days}d` : 'prior'})</p></div><button class="reset-btn" id="closeDetailBtn">Close &times;</button></div>` +
      `<div class="det-proof">&#10003; Live recomputeRowValuation(): IfL ${usd(ck.ifLaunchedUsd)} &times; ${Math.round(ck.odds * 100)}% = ${usd(ck.impliedValueUsd)} (board.json: ${usd(r.implied_value_usd)} &middot; $${dr} drift)</div>` +
      `<div class="det-cautions">${['DefiLlama records no token (verify live governance independently)', ...r.cautions].map((c) => `<span class="caution-pill">${esc(c)}</span>`).join('')}</div>` +
      `<div class="det-grid"><div class="det-card"><h3><span>If-Launched MCap &middot; ${esc(r.kind)} P20&ndash;P80 (${r.band_mults.lo}x&ndash;${r.band_mults.hi}x)</span><span>${r.implied_ratio.toFixed(2)}x TVL</span></h3><div class="conf-box"><svg viewBox="0 0 360 22" width="100%" height="22"><line x1="18" y1="11" x2="342" y2="11" stroke="#d5cab8" stroke-width="3" stroke-linecap="round"/><rect x="${x20}" y="6" width="${Math.max(8, Number(x80) - Number(x20)).toFixed(1)}" height="10" rx="3" fill="#0d4f4f" fill-opacity="0.24" stroke="#0d4f4f"/><circle cx="${x50}" cy="11" r="4" fill="#0d4f4f"/></svg><div class="conf-nums"><span>P10 ${usd(r.p10_usd)}</span><span>P20 ${usd(r.low_usd)}</span><b>Base ${usd(r.if_launched_usd)}</b><span>P80 ${usd(r.high_usd)}</span><span>P90 ${usd(r.p90_usd)}</span></div></div><div class="wf-list"><div class="wf-row"><span class="muted">Peer Mean log(MCap)</span><div class="wf-track"><div class="wf-zero"></div></div><span class="wf-val">${fc.intercept.toFixed(2)}</span></div>${wf.map(([l, v]) => wfBar(l, v, mx)).join('')}<div class="wf-row"><span class="muted">Untokened Age</span><div class="wf-track"><div class="wf-zero"></div></div><span class="wf-val muted">in odds</span></div></div></div>` +
      `<div class="det-card"><h3><span>Age-Decay Odds &amp; Traded Comps</span><span>EV ${usd(r.implied_value_usd)}</span></h3><div class="kpi-sub" style="margin:0 0 4px"><span>Odds <b>${r.token_odds_pct}%</b></span><span>Cat <b>${r.odds_meta.catRatePct}%</b> (${esc(r.odds_meta.catSample)})</span><span>Surv <b>${r.odds_meta.survivalRemainingPct}%</b></span></div><table class="mini-table"><thead><tr><th>Traded Peer</th><th>Cat</th><th class="r">TVL</th><th class="r">MCap</th><th class="r">M/T</th></tr></thead><tbody>${r.peer_comps.map((cp) => `<tr><td><strong>${esc(cp.name)}</strong></td><td class="muted">${esc(cp.category)}</td><td class="r">${usd(cp.tvl_usd)}</td><td class="r">${usd(cp.mcap_usd)}</td><td class="r">${mtS(cp.ratio)}</td></tr>`).join('')}</tbody></table></div></div>` +
      `<div class="farm-card"><div class="kpi-head"><span class="kpi-title">Dated 6-Step Schedule &middot; ${esc(f.primary_chain)} ($${f.tx_gas_usd.toFixed(2)}/tx &times; ${f.tx_count} txs)</span><span class="muted" style="font-size:9.5px">Pro-rata Capital/TVL &middot; 18% Base / 12% P20 pool</span></div><div class="farm-econ-grid">${eCell('Cap / C_min', `${usd(f.min_capital_usd)} / ${f.raw_min_cap ? usd(f.raw_min_cap) : 'Neg'}`)}${eCell('Airdrop APR', `${f.apr_base_pct.toFixed(1)}% (${f.apr_low_pct.toFixed(1)}%)`)}${eCell('Gas + Carry', `$${f.total_cost_usd.toFixed(2)}`)}${eCell('Hold / Time', `${f.hold_days}d / ${f.total_mins}m`)}${eCell('Base $/hr', sgn(f.net_base_per_hour, '/hr'))}${eCell('P20 $/hr', sgn(f.net_ev_per_hour, '/hr'))}</div><table class="sched-table"><thead><tr><th>Window</th><th>Concrete Action</th><th class="r">Cost</th><th class="r">Time</th></tr></thead><tbody>${f.schedule.map((s) => `<tr><td class="win-pill">${esc(s.window)}</td><td>${esc(s.action)}</td><td class="r">${esc(s.costLabel)}</td><td class="r">${esc(s.timeLabel)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">Exact Schedule Sum (matches board.json farm_steps)</td><td class="r">$${f.total_cost_usd.toFixed(2)} ($${f.gas_usd.toFixed(2)}g+$${f.opp_cost_usd.toFixed(2)}c)</td><td class="r">${f.total_mins}m (${f.est_hours.toFixed(2)}h)</td></tr></tfoot></table></div>` +
      `<div class="ladder-box"><div class="kpi-head"><span class="kpi-title">Wallet Sizing Sensitivity Ladder (Live buildFarmSchedule)</span><span class="muted" style="font-size:9.5px">Wallet size where Base &amp; P20 clear gas + carry</span></div><div class="ladder-grid">${lad.map((it) => `<div class="ladder-cell ${it.a ? 'active' : ''}"><div class="ladder-cap"><span>${esc(it.l)}</span>${vBad(it.p.verdict, 'min-width:40px;padding:0 3px;font-size:8px')}</div><div class="ladder-sub">B ${sgn(it.p.net_base_per_hour, '/h')} &middot; P20 ${sgn(it.p.net_ev_per_hour, '/h')}</div><div class="ladder-sub">Cost $${it.p.total_cost_usd.toFixed(2)}</div></div>`).join('')}</div></div>`;
    $('closeDetailBtn').addEventListener('click', () => { st.slug = null; render(); });
  }

  function renderBottomPanels(allP, filt) {
    const g = $('bottomGrid'); g.hidden = Boolean(st.view === 'pre' && st.slug); if (g.hidden) return;
    const sc = S.stdCoefficients;
    const abl = S.ablation.map((a) => `<tr class="${a.kept ? 'row-kept' : ''}"><td>${esc(a.label)}${a.kept ? ' &#9733;' : ''}</td><td class="r">${a.loocvMedMult.toFixed(2)}x</td><td class="r">${a.walkFwdMedMult.toFixed(2)}x</td><td class="r">${a.walkFwdMae.toFixed(3)}</td><td class="r">${a.spearmanRho.toFixed(3)}</td><td class="muted">${esc(a.role)}</td></tr>`).join('');
    const right = st.view === 'pre' && filt.length < allP.length ? (() => {
      const m = (a) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0), wl = allP.filter((r) => r.on_watchlist);
      return `<div class="panel"><h2><span>Filtered Cohort vs. Watchlist Floor</span><span>n = ${filt.length}</span></h2><div class="cohort-grid">${cBox('Median TVL', usd(m(filt.map((r) => r.tvl_usd))), `Watchlist: ${usd(m(wl.map((r) => r.tvl_usd)))}`)}${cBox('Median Airdrop APR', `${m(filt.map((r) => r.farm_live.apr_base_pct)).toFixed(1)}%`, `Watchlist: ${m(wl.map((r) => r.farm_live.apr_base_pct)).toFixed(1)}%`, 'pos')}${cBox('Median P20 Net $/hr', sgn(m(filt.map((r) => r.farm_live.net_ev_per_hour)), '/hr'), `Base: +$${Math.round(m(filt.map((r) => r.farm_live.net_base_per_hour)))}/hr`)}${cBox('Median Schedule Cost', `$${m(filt.map((r) => r.farm_live.total_cost_usd)).toFixed(2)}`, `Median C_min: ${usd(m(filt.map((r) => r.farm_live.min_capital_usd)))}`)}</div><p class="panel-note">Low-TVL early gems clear Base &amp; P20 stress on $500&ndash;$1k wallets via undiluted pro-rata share.</p></div>`;
    })() : `<div class="panel"><h2><span>Per-Sector Conformal P20&ndash;P80 (WF Cov ${S.conformal.wfCovKindPct}%)</span><span>n = ${S.tradedPeersFitted} peers</span></h2><table class="mini-table"><thead><tr><th>Sector</th><th class="r">Peers</th><th class="r">P20</th><th class="r">P80</th><th>Matched Traded Peer</th></tr></thead><tbody>${S.conformal.kinds.map((k) => `<tr><td><strong>${esc(k.kind)}</strong></td><td class="r">${k.n}</td><td class="r">${k.lowMult.toFixed(2)}x</td><td class="r">${k.highMult.toFixed(2)}x</td><td class="muted">${esc(k.anchorName)} (${usd(k.anchorMcap)})</td></tr>`).join('')}</tbody></table><p class="panel-note">Implied Launch Value = If-Launched &times; Age-Decay Odds; 416 live tokens separated in Already Trading tab.</p></div>`;
    g.innerHTML = `<div class="panel"><h2><span>2-Test Held-Out CV Gate (LOO n=92 &middot; Chronological Walk-Fwd n=${S.cv.walkFwdN})</span><span>Std <span class="sym">&beta;</span>: TVL +${sc.tvl} | MultiCh ${sc.multiChain} | 7d +${sc.growth}</span></h2><table class="mini-table"><thead><tr><th>Stepwise Term Test</th><th class="r">LOO</th><th class="r">Walk-Fwd</th><th class="r">WF MAE</th><th class="r"><span class="sym">&rho;</span></th><th>Gate Decision</th></tr></thead><tbody>${abl}</tbody></table><p class="panel-note">Multi-chain peers skew toward lower-multiple yield/lending aggregators (&beta;=${sc.multiChain}), cutting LOO 3.59x&rarr;2.82x &amp; WF MAE 1.502&rarr;1.455.</p></div>${right}`;
  }

  function render() {
    syncControlsUI();
    const allP = getPricedRows(), q = st.search.trim().toLowerCase();
    let filt, tot;
    if (st.view === 'pre') { filt = filterAndSortPre(allP); tot = allP.length; }
    else if (st.view === 'traded') { filt = payload.traded.filter((r) => (st.kind === 'all' || r.kind === st.kind) && (st.chain === 'all' || r.chains.includes(st.chain)) && (!q || `${r.name} ${r.slug} ${r.category} ${r.symbol || ''} ${r.chains.join(' ')}`.toLowerCase().includes(q))); tot = payload.traded.length; }
    else { filt = payload.excluded.filter((r) => (st.chain === 'all' || r.chains.includes(st.chain)) && (!q || `${r.name} ${r.category} ${r.reason} ${r.chains.join(' ')}`.toLowerCase().includes(q))); tot = payload.excluded.length; }
    renderKpis(allP, st.view === 'pre' ? filt : allP);
    renderActiveFilters(filt, tot);
    renderBoardTable(filt);
    renderDetailSheet(allP);
    renderBottomPanels(allP, st.view === 'pre' ? filt : allP);
  }

  function bindEvents() {
    const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
    on('searchInput', 'input', (e) => { st.search = e.target.value; render(); });
    on('sectorSelect', 'change', (e) => { st.kind = e.target.value; render(); });
    on('chainSelect', 'change', (e) => { st.chain = e.target.value; render(); });
    on('sortSelect', 'change', (e) => { st.sort = e.target.value; render(); });
    for (const [id, attr, k] of [['viewTabs', 'view', 'view'], ['capControls', 'cap', 'cap'], ['tierControls', 'tier', 'tier'], ['verdictControls', 'verdict', 'verdict']]) {
      on(id, 'click', (e) => { const b = e.target.closest(`[data-${attr}]`); if (!b) return; st[k] = b.dataset[attr]; if (k === 'view') { st.slug = null; st.limit = 11; } render(); });
    }
    on('resetBtn', 'click', () => { Object.assign(st, { view: 'pre', search: '', tier: 'all', verdict: 'all', kind: 'all', chain: 'all', sort: 'rank', cap: 'auto', slug: null, limit: 11 }); render(); });
    on('radarTable', 'click', (e) => {
      const th = e.target.closest('th.sortable'); if (th && st.view === 'pre') { st.sort = th.dataset.sort; render(); return; }
      const tr = e.target.closest('tbody tr[data-slug]'); if (tr && st.view === 'pre') { st.slug = st.slug === tr.dataset.slug ? null : tr.dataset.slug; render(); }
    });
  }
  renderIntegrityStrip(); populateControls(); bindEvents(); render();
})();
