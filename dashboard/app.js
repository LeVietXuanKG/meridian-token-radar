// Meridian Launch Radar — Interactive UI Controller (zero external dependencies or URLs).
// Recomputes farm unit economics live via MeridianModel.priceFarmPlan() as wallet size changes.
(function initMeridianApp() {
  const payload = window.__MERIDIAN_RADAR__, model = window.MeridianModel;
  if (!payload || !model) return;

  const $ = (id) => document.getElementById(id);
  const state = { search: '', tier: 'all', verdict: 'all', sector: 'all', chain: 'all', sort: 'rank', cap: 'auto', selectedSlug: null, showAudit: false, limit: 8 };
  const params = new URLSearchParams(window.location.search);
  for (const k of ['tier', 'verdict', 'sector', 'chain', 'sort', 'cap']) if (params.get(k)) state[k] = params.get(k);
  if (params.get('slug')) state.selectedSlug = params.get('slug');
  if (params.get('q')) state.search = params.get('q');
  if (params.get('limit')) state.limit = Math.max(6, Number(params.get('limit')) || 8);
  if (params.get('audit') === '1') state.showAudit = true;

  const S = payload.summary;
  const maxLogHigh = Math.max(...payload.rows.map((r) => Math.log(r.high_usd)));
  const minLogLow = Math.min(...payload.rows.map((r) => Math.log(r.low_usd)));

  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const fmtUsd = (n) => model.fmtUsd(n);
  const fmtSign = (v, suf = '') => { const c = Math.abs(v) < 0.5 ? 0 : v; return `<span class="${c > 0 ? 'pos' : c < 0 ? 'neg' : 'muted'}">${c >= 0 ? '+' : '-'}$${Math.abs(Math.round(c))}${suf}</span>`; };
  const fmtDelta = (d) => d == null ? '<span class="muted">n/a</span>' : `<span class="${d >= 0 ? 'pos' : 'neg'}">${d >= 0 ? '+' : ''}${d.toFixed(1)}%</span>${Math.abs(d) > 100 ? ' <span class="muted">tanh</span>' : ''}`;
  const fmtAge = (d) => d == null ? '<span class="muted">Unrep.</span>' : d >= 365 ? `${(d / 365).toFixed(1)}y` : `${d}d`;
  const fmtMt = (r) => `${r < 0.01 ? r.toFixed(3) : r.toFixed(2)}x`;
  const tierMeta = (t) => t === 'Watchlist' ? ['tier-wl', 'Watchlist'] : t === 'Above Floor' ? ['tier-af', '>$50M'] : ['tier-eg', 'Early'];
  const econCell = (k, v) => `<div class="econ-cell"><div class="econ-k">${k}</div><div class="econ-v">${v}</div></div>`;
  const cohortBox = (k, v, s, cls = '') => `<div class="cohort-stat"><div class="k">${k}</div><div class="v ${cls}">${v}</div><div class="s">${s}</div></div>`;

  function getPricedRows() {
    const capNum = state.cap === 'auto' ? null : Number(state.cap);
    return payload.rows.map((row) => ({ ...row, farm_live: capNum === null ? row.farm_meta : model.priceFarmPlan(row, capNum) }));
  }

  function filterAndSort(rows) {
    const q = state.search.trim().toLowerCase();
    const out = rows.filter((r) => (
      (state.tier === 'all' || r.tier === state.tier) &&
      (state.verdict === 'all' || r.farm_live.verdict === state.verdict) &&
      (state.sector === 'all' || r.sector === state.sector) &&
      (state.chain === 'all' || r.chains.includes(state.chain)) &&
      (!q || `${r.name} ${r.slug} ${r.category} ${r.sector} ${r.chains.join(' ')}`.toLowerCase().includes(q))
    ));
    const cmp = {
      base_hr: (a, b) => b.farm_live.net_base_per_hour - a.farm_live.net_base_per_hour || a.rank - b.rank,
      low_hr: (a, b) => b.farm_live.net_ev_per_hour - a.farm_live.net_ev_per_hour || a.rank - b.rank,
      odds: (a, b) => b.token_odds_pct - a.token_odds_pct || a.rank - b.rank,
      tvl: (a, b) => b.tvl_usd - a.tvl_usd,
      growth: (a, b) => (b.change_7d ?? -9999) - (a.change_7d ?? -9999),
      age: (a, b) => (a.age_days ?? 99999) - (b.age_days ?? 99999),
    };
    return out.sort(cmp[state.sort] || ((a, b) => a.rank - b.rank));
  }

  function populateDropdowns() {
    $('editionTag').textContent = `DefiLlama ${S.asOf} · ${S.totalProtocols} Reconciled`;
    $('sectorSelect').innerHTML = '<option value="all">All Sectors</option>' + payload.sectors.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    const cnt = new Map();
    for (const r of payload.rows) for (const c of r.chains) cnt.set(c, (cnt.get(c) || 0) + 1);
    $('chainSelect').innerHTML = '<option value="all">All Chains</option>' +
      [...cnt.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c, n]) => `<option value="${esc(c)}">${esc(c)} (${n})</option>`).join('');
  }

  function syncControlsUI() {
    $('searchInput').value = state.search; $('sectorSelect').value = state.sector;
    $('chainSelect').value = state.chain; $('sortSelect').value = state.sort;
    document.querySelectorAll('#capControls .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.cap === String(state.cap)));
    document.querySelectorAll('#tierControls .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.tier === state.tier));
    document.querySelectorAll('#verdictControls .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.verdict === state.verdict));
    $('toggleAuditBtn').classList.toggle('active', state.showAudit);
    document.querySelectorAll('.radar-table thead th.sortable').forEach((th) => th.classList.toggle('sort-active', th.dataset.sort === state.sort));
  }

  function renderKpis(allPriced, filtered) {
    const cnt = { FARM: 0, SELECTIVE: 0, WATCH: 0, SKIP: 0 };
    for (const r of filtered) cnt[r.farm_live.verdict] = (cnt[r.farm_live.verdict] || 0) + 1;
    const fRows = filtered.filter((r) => r.farm_live.verdict === 'FARM');
    const medHr = fRows.length ? fRows.map((r) => r.farm_live.net_base_per_hour).sort((a, b) => a - b)[fRows.length >> 1] : 0;
    const pct = (n) => ((n / S.totalProtocols) * 100).toFixed(1), c = S.cv, cb = S.conformalBand, om = S.oddsModel;
    $('kpiStrip').innerHTML =
      `<div class="kpi-card"><div class="kpi-head"><span class="kpi-title">Snapshot Reconciliation</span><span class="kpi-val">${S.reconciledSum} / ${S.totalProtocols}</span></div>` +
      `<div class="recon-bar"><div class="recon-seg seg-wl" style="width:${pct(S.watchlistCovered)}%"></div><div class="recon-seg seg-eg" style="width:${pct(S.scoredTotal - S.watchlistCovered)}%"></div><div class="recon-seg seg-tr" style="width:${pct(S.tradedTotal)}%"></div><div class="recon-seg seg-ex" style="width:${pct(S.excludedPreTotal)}%"></div></div>` +
      `<div class="kpi-sub"><span>Watchlist <b>${S.watchlistCovered}/${S.watchlistTotal}</b></span><span>Scored <b>${S.scoredTotal}</b></span><span>Traded <b>${S.tradedTotal}</b> (${S.tradedPeersFitted} fit)</span><span>Excl. <b>${S.excludedPreTotal}</b></span></div></div>` +
      `<div class="kpi-card"><div class="kpi-head"><span class="kpi-title">3-Way Held-Out CV (n=${S.tradedPeersFitted})</span><span class="kpi-val">LOO ${c.loocvMedMult.toFixed(2)}x &middot; <span class="sym">&rho;</span> ${c.spearmanRho.toFixed(3)}</span></div>` +
      `<div class="kpi-sub"><span>10-Fold <b>${c.k10MedMult.toFixed(2)}x</b></span><span>Walk-Fwd <b>${c.walkFwdMedMult.toFixed(2)}x</b> (MAE ${c.walkFwdMae.toFixed(3)})</span><span>P20&ndash;P80 <b>${cb.lowMult}x&ndash;${cb.highMult}x</b></span><span>WF Cov <b>${cb.wfCov60Pct}%</b></span></div></div>` +
      `<div class="kpi-card"><div class="kpi-head"><span class="kpi-title">Cure-Fraction Launch Odds</span><span class="kpi-val">Brier ${om.brierScore.toFixed(3)}</span></div>` +
      `<div class="kpi-sub"><span>Clean Sample <b>n=444</b></span><span>Global Rate <b>${om.globalRatePct}%</b></span><span>Med Age <b>${om.medianLaunchAgeDays}d</b></span><span>Curators <b>12.8%</b></span></div></div>` +
      `<div class="kpi-card"><div class="kpi-head"><span class="kpi-title">Active View (${filtered.length} of ${allPriced.length})</span><span class="kpi-val">${fRows.length ? `Med +$${Math.round(medHr)}/hr` : `${cnt.SELECTIVE} Selective`}</span></div>` +
      `<div class="kpi-sub"><span class="pos">FARM <b>${cnt.FARM}</b></span><span>SEL <b>${cnt.SELECTIVE}</b></span><span>WATCH <b>${cnt.WATCH}</b></span><span class="neg">SKIP <b>${cnt.SKIP}</b></span><span>Cap <b>${state.cap === 'auto' ? 'Tiered' : '$' + Number(state.cap).toLocaleString()}</b></span></div></div>`;
  }

  function renderActiveFilters(filtered, total) {
    const chips = [];
    if (state.tier !== 'all') chips.push(`Tier: ${state.tier}`);
    if (state.verdict !== 'all') chips.push(`Verdict: ${state.verdict}`);
    if (state.sector !== 'all') chips.push(`Sector: ${state.sector}`);
    if (state.chain !== 'all') chips.push(`Chain: ${state.chain}`);
    if (state.search.trim()) chips.push(`Search: "${state.search.trim()}"`);
    if (state.cap !== 'auto') chips.push(`Wallet: $${Number(state.cap).toLocaleString()}`);
    if (state.sort !== 'rank') chips.push(`Sort: ${document.querySelector(`#sortSelect option[value="${state.sort}"]`)?.textContent.replace('Sort: ', '') || state.sort}`);
    const el = $('activeFilters');
    el.hidden = !chips.length;
    if (chips.length) el.innerHTML = `<strong>Active Filters (${filtered.length} / ${total} protocols):</strong> ` + chips.map((c) => `<span class="filter-chip">${esc(c)}</span>`).join('');
  }

  function renderTable(filtered) {
    $('workspace').classList.toggle('has-detail', Boolean(state.selectedSlug));
    const visible = filtered.slice(0, state.selectedSlug ? 8 : state.limit), span = Math.max(0.1, maxLogHigh - minLogLow);
    $('radarBody').innerHTML = visible.length ? visible.map((r) => {
      const f = r.farm_live, [tCls, tLbl] = tierMeta(r.tier);
      const lp = Math.max(0, Math.min(96, ((Math.log(r.low_usd) - minLogLow) / span) * 100));
      const rp = Math.max(lp + 3, Math.min(100, ((Math.log(r.high_usd) - minLogLow) / span) * 100));
      const pp = Math.max(2, Math.min(98, ((Math.log(r.implied_value_usd) - minLogLow) / span) * 100));
      const oCls = r.token_odds_pct >= 45 ? 'odds-hi' : r.token_odds_pct >= 25 ? 'odds-mid' : 'odds-lo';
      const warn = r.cautions.length ? `<span class="warn-dot" title="${esc(r.cautions.join(' · '))}">!</span>` : '';
      return `<tr data-slug="${esc(r.slug)}" class="${r.slug === state.selectedSlug ? 'selected' : ''}">` +
        `<td class="col-rank">${r.rank}</td>` +
        `<td class="col-proto"><div class="proto-name">${esc(r.name)} <span class="tier-pill ${tCls}">${tLbl}</span>${warn}</div><div class="proto-meta">${esc(r.category)} &middot; ${r.chains.length} ch (${esc(r.chains[0] || 'Multi')})</div></td>` +
        `<td class="col-num">${fmtUsd(r.tvl_usd)}</td><td class="col-num col-hide">${fmtDelta(r.change_7d)}</td><td class="col-num col-hide">${fmtAge(r.age_days)}</td>` +
        `<td class="col-val"><div class="val-row"><span class="val-main">${fmtUsd(r.implied_value_usd)}</span><span class="val-band">${fmtUsd(r.low_usd)}&ndash;${fmtUsd(r.high_usd)}</span></div><div class="band-track"><div class="band-fill" style="left:${lp.toFixed(1)}%;width:${(rp - lp).toFixed(1)}%"></div><div class="band-pt" style="left:${pp.toFixed(1)}%"></div></div></td>` +
        `<td class="col-odds col-hide"><div class="odds-top"><span>${r.token_odds_pct}%</span><span class="muted" style="font-weight:400;font-size:9px">${esc(r.odds_meta.catSample)}</span></div><div class="odds-track"><div class="odds-fill ${oCls}" style="width:${r.token_odds_pct}%"></div></div></td>` +
        `<td class="col-route col-hide"><div class="route-main">${esc(f.primary_chain)} &middot; ${fmtUsd(f.min_capital_usd)}</div><div class="route-sub">$${f.total_cost_usd.toFixed(1)} cost &middot; ${f.est_hours.toFixed(1)}h / ${f.hold_days}d</div></td>` +
        `<td class="col-ev col-hide"><div class="ev-main">${fmtSign(f.net_base_per_hour, '/hr')}</div><div class="ev-sub">P20 ${fmtSign(f.net_ev_per_hour, '/hr')}</div></td>` +
        `<td class="col-verdict"><span class="v-badge v-${esc(f.verdict)}">${esc(f.verdict)}</span></td></tr>`;
    }).join('') : '<tr><td colspan="10" style="text-align:center;padding:22px;color:var(--ink3)">No protocols match active filters. Click Reset to restore all 198 pre-token protocols.</td></tr>';

    $('tableFoot').innerHTML = `<span>Showing <strong>${visible.length}</strong> of <strong>${filtered.length}</strong> pre-token protocols (click any row for tear-sheet)</span>` +
      `<span>${filtered.length > visible.length ? `<button type="button" class="reset-btn" id="showMoreBtn">Show all ${filtered.length}</button>` : 'All matching shown'}</span>`;
    const more = $('showMoreBtn');
    if (more) more.addEventListener('click', () => { state.limit = filtered.length; render(); });
  }

  function renderDetail(allPriced) {
    const pane = $('detailPane'), row = state.selectedSlug ? allPriced.find((r) => r.slug === state.selectedSlug) : null;
    pane.hidden = !row;
    if (!row) return;
    const f = row.farm_live, fac = row.factors, pr = S.peerRefs, [tCls] = tierMeta(row.tier);
    const wf = [
      [`TVL vs ${fmtUsd(pr.medTvlUsd)} peers`, fac.tvl_term],
      [`7d Δ (${row.change_7d != null ? row.change_7d.toFixed(1) + '%' : 'n/a'} vs ${pr.med7dPct}%)`, fac.mom_term],
      [`Age (${row.age_days != null ? row.age_days + 'd' : 'prior'} vs ${pr.medAgeDays}d)`, fac.age_term],
      [`Focus (${row.chains.length} ch vs ≥3-ch)`, fac.chain_term],
      [`Sector EB (${row.sector.split(' ')[0]})`, fac.sector_adj],
    ];
    const maxAbs = Math.max(0.6, ...wf.map(([, v]) => Math.abs(v)));
    const lp10 = Math.log(row.p10_usd), lSpan = Math.max(0.2, Math.log(row.p90_usd) - lp10);
    const xP = (v) => (18 + ((Math.log(v) - lp10) / lSpan) * 324).toFixed(1);
    const x20 = xP(row.low_usd), x50 = xP(row.implied_value_usd), x80 = xP(row.high_usd);
    const cautions = ['DefiLlama records no token (verify live governance/parent status independently)', ...row.cautions];

    pane.innerHTML =
      `<div class="det-head"><div><div class="det-title-row"><h2 class="det-title">#${row.rank} ${esc(row.name)}</h2><span class="tier-pill ${tCls}">${esc(row.tier)}</span><span class="v-badge v-${esc(f.verdict)}">${esc(f.verdict)}</span></div>` +
      `<p class="det-sub"><strong>${esc(row.category)}</strong> (${esc(row.sector)}) &middot; TVL <strong>${fmtUsd(row.tvl_usd)}</strong> &middot; 7d ${fmtDelta(row.change_7d)} &middot; Listed <strong>${esc(row.listed_at || 'Unreported')}</strong> (${row.age_days != null ? `${row.age_days}d untokened` : 'age prior'})</p>` +
      `<div class="det-chains">${row.chains.slice(0, 8).map((c) => `<span class="chain-tag">${esc(c)}</span>`).join('')}${row.chains.length > 8 ? `<span class="chain-tag">+${row.chains.length - 8} more</span>` : ''}</div></div>` +
      `<button type="button" class="reset-btn" id="closeDetailBtn">Close &times;</button></div>` +
      `<div class="det-cautions">${cautions.map((c) => `<span class="caution-pill">${esc(c)}</span>`).join('')}</div>` +
      `<div class="det-grid"><div class="det-card"><h3><span>Implied Circulating MCap &amp; Conformal Band</span><span>${row.implied_ratio.toFixed(2)}x TVL</span></h3>` +
      `<div class="conf-box"><svg viewBox="0 0 360 32" width="100%" height="32"><line x1="18" y1="16" x2="342" y2="16" stroke="#d5cab8" stroke-width="3" stroke-linecap="round"/><rect x="${x20}" y="10" width="${Math.max(8, Number(x80) - Number(x20)).toFixed(1)}" height="12" rx="4" fill="#0e5858" fill-opacity="0.24" stroke="#0e5858"/><circle cx="${x50}" cy="16" r="5" fill="#0e5858"/></svg>` +
      `<div class="conf-nums"><span>P10 ${fmtUsd(row.p10_usd)}</span><span>P20 ${fmtUsd(row.low_usd)}</span><b>Base ${fmtUsd(row.implied_value_usd)}</b><span>P80 ${fmtUsd(row.high_usd)}</span><span>P90 ${fmtUsd(row.p90_usd)}</span></div></div>` +
      `<div class="wf-list"><div class="wf-row"><span class="muted">Peer Mean log(MCap)</span><div class="wf-track"><div class="wf-zero"></div></div><span class="wf-val">${fac.intercept.toFixed(2)}</span></div>` +
      wf.map(([lbl, val]) => { const w = Math.min(48, (Math.abs(val) / maxAbs) * 48); return `<div class="wf-row"><span>${esc(lbl)}</span><div class="wf-track"><div class="wf-zero"></div><div class="wf-bar ${val >= 0 ? 'wf-pos' : 'wf-neg'}" style="left:${(val >= 0 ? 50 : 50 - w).toFixed(1)}%;width:${w.toFixed(1)}%"></div></div><span class="wf-val ${val >= 0 ? 'pos' : 'neg'}">${val >= 0 ? '+' : ''}${val.toFixed(3)}</span></div>`; }).join('') +
      `</div></div><div class="det-card"><h3><span>Cure-Fraction Launch Odds &amp; Traded Comps</span><span>EV MCap ${fmtUsd(row.expected_mcap_usd)}</span></h3>` +
      `<div class="kpi-sub" style="margin:0 0 6px"><span>Cond. Odds <b>${row.token_odds_pct}%</b></span><span>Cat. Rate <b>${row.odds_meta.catRatePct}%</b> (${esc(row.odds_meta.catSample)})</span><span>Survival <b>${row.odds_meta.survivalRemainingPct}%</b></span></div>` +
      `<table class="mini-table"><thead><tr><th>Nearest Traded Peer</th><th>Category</th><th class="r">TVL</th><th class="r">MCap</th><th class="r">M/T</th></tr></thead><tbody>` +
      row.peer_comps.map((cp) => `<tr><td><strong>${esc(cp.name)}</strong></td><td class="muted">${esc(cp.category)}</td><td class="r">${fmtUsd(cp.tvl_usd)}</td><td class="r">${fmtUsd(cp.mcap_usd)}</td><td class="r">${fmtMt(cp.ratio)}</td></tr>`).join('') +
      `</tbody></table></div></div><div class="farm-card"><div class="kpi-head"><span class="kpi-title">Chain-Costed 5-Step Farm Playbook &middot; ${esc(f.primary_chain)} ($${f.tx_gas_usd.toFixed(2)}/tx &times; ${f.tx_count} txs)</span><span class="micro-label">22% Base / 15% P20 Circ. Pool &middot; ${f.active_mult.toFixed(1)}x Active &middot; ${f.anti_whale_mult.toFixed(2)}x Tier</span></div>` +
      `<div class="farm-econ-grid">${econCell('Min Capital', fmtUsd(f.min_capital_usd))}${econCell('Gas + Drag', `$${f.total_cost_usd.toFixed(2)}`)}${econCell('Horizon / Time', `${f.hold_days}d / ${f.est_hours.toFixed(1)}h`)}${econCell('Base Net EV', fmtSign(f.net_base_ev))}${econCell('Base Net $/hr', fmtSign(f.net_base_per_hour, '/hr'))}${econCell('P20 Stress $/hr', fmtSign(f.net_ev_per_hour, '/hr'))}</div>` +
      `<ol class="steps-list">${f.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div>`;
    $('closeDetailBtn').addEventListener('click', () => { state.selectedSlug = null; render(); });
  }

  function renderBottomPanels(allPriced, filtered) {
    const grid = $('bottomGrid');
    grid.hidden = Boolean(state.selectedSlug && !state.showAudit);
    if (grid.hidden) return;
    const sc = S.stdCoefficients;
    const abl = S.ablation.map((a) => `<tr class="${a.kept ? 'row-kept' : ''}"><td>${esc(a.label)}${a.kept ? ' &#9733;' : ''}</td><td class="r">${a.loocvMedMult.toFixed(2)}x</td><td class="r">${a.k10MedMult.toFixed(2)}x</td><td class="r">${a.walkFwdMae.toFixed(3)}</td><td class="r">${a.spearmanRho.toFixed(3)}</td><td class="muted">${esc(a.note)}</td></tr>`).join('');

    const right = filtered.length < allPriced.length ? (() => {
      const med = (a) => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0;
      const wl = allPriced.filter((r) => r.on_watchlist);
      return `<div class="panel"><h2><span>Filtered Cohort vs. Watchlist Floor</span><span>n = ${filtered.length}</span></h2><div class="cohort-grid">` +
        cohortBox('Median TVL', fmtUsd(med(filtered.map((r) => r.tvl_usd))), `Watchlist: ${fmtUsd(med(wl.map((r) => r.tvl_usd)))}`) +
        cohortBox('Median Launch Odds', `${Math.round(med(filtered.map((r) => r.token_odds_pct)))}%`, `Watchlist: ${Math.round(med(wl.map((r) => r.token_odds_pct)))}%`) +
        cohortBox('Median Base Net $/hr', `+$${Math.round(med(filtered.map((r) => r.farm_live.net_base_per_hour)))}/hr`, `Watchlist: +$${Math.round(med(wl.map((r) => r.farm_live.net_base_per_hour)))}/hr`, 'pos') +
        cohortBox('Median Farm Cost', `$${med(filtered.map((r) => r.farm_live.total_cost_usd)).toFixed(2)}`, `Watchlist: $${med(wl.map((r) => r.farm_live.total_cost_usd)).toFixed(2)}`) +
        `</div><p class="panel-note">Sub-$50M low-fee farms outperform diluted multi-billion TVL Watchlist curators on net $/hr.</p></div>`;
    })() : `<div class="panel"><h2><span>Traded DeFi Comps Separated (${S.tradedPeersFitted} Fit / ${S.tradedTotal} Total)</span><span>Top TVL</span></h2>` +
      `<table class="mini-table"><thead><tr><th>Traded Protocol</th><th>Category</th><th class="r">TVL</th><th class="r">MCap</th><th class="r">M/T</th></tr></thead><tbody>` +
      payload.tradedSample.map((t) => `<tr><td><strong>${esc(t.name)}</strong></td><td class="muted">${esc(t.category)}</td><td class="r">${fmtUsd(t.tvl_usd)}</td><td class="r">${fmtUsd(t.mcap_usd)}</td><td class="r">${fmtMt(t.ratio)}</td></tr>`).join('') +
      `</tbody></table><p class="panel-note">Extreme MCap/TVL outliers (0.0006x&ndash;400x) are retained in fit and downweighted via Huber IRLS (<span class="sym">&delta;</span>=0.65).</p></div>`;

    grid.innerHTML = `<div class="panel"><h2><span>3-Way Held-Out CV Ablation Gate (LOOCV &middot; 10-Fold &middot; Walk-Forward)</span><span>Std <span class="sym">&beta;</span>: TVL +${sc.tvl} | 7d +${sc.mom7d} | Age ${sc.age} | MultiCh ${sc.multiChain}</span></h2>` +
      `<table class="mini-table"><thead><tr><th>Model Specification</th><th class="r">LOO</th><th class="r">10-Fold</th><th class="r">WF MAE</th><th class="r">Spearman <span class="sym">&rho;</span></th><th>Gate Verdict</th></tr></thead><tbody>${abl}</tbody></table></div>${right}`;
  }

  function render() {
    syncControlsUI();
    const allPriced = getPricedRows(), filtered = filterAndSort(allPriced);
    renderKpis(allPriced, filtered); renderActiveFilters(filtered, allPriced.length);
    renderTable(filtered); renderDetail(allPriced); renderBottomPanels(allPriced, filtered);
  }

  function bindEvents() {
    $('searchInput').addEventListener('input', (e) => { state.search = e.target.value; render(); });
    $('sectorSelect').addEventListener('change', (e) => { state.sector = e.target.value; render(); });
    $('chainSelect').addEventListener('change', (e) => { state.chain = e.target.value; render(); });
    $('sortSelect').addEventListener('change', (e) => { state.sort = e.target.value; render(); });
    $('toggleAuditBtn').addEventListener('click', () => { state.showAudit = !state.showAudit; render(); });
    $('capControls').addEventListener('click', (e) => { const b = e.target.closest('[data-cap]'); if (b) { state.cap = b.dataset.cap; render(); } });
    $('tierControls').addEventListener('click', (e) => { const b = e.target.closest('[data-tier]'); if (b) { state.tier = b.dataset.tier; render(); } });
    $('verdictControls').addEventListener('click', (e) => { const b = e.target.closest('[data-verdict]'); if (b) { state.verdict = b.dataset.verdict; render(); } });
    $('resetBtn').addEventListener('click', () => { Object.assign(state, { search: '', tier: 'all', verdict: 'all', sector: 'all', chain: 'all', sort: 'rank', cap: 'auto', selectedSlug: null, limit: 8 }); render(); });
    $('radarTable').addEventListener('click', (e) => {
      const th = e.target.closest('th.sortable'); if (th) { state.sort = th.dataset.sort; render(); return; }
      const tr = e.target.closest('tbody tr[data-slug]'); if (tr) { state.selectedSlug = state.selectedSlug === tr.dataset.slug ? null : tr.dataset.slug; render(); }
    });
  }

  populateDropdowns(); bindEvents(); render();
})();
