# meridian-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/LeVietXuanKG/meridian-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/LeVietXuanKG/meridian-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Meridian Launch Radar v10 prices all 190 pre-token DeFi protocols from the sealed DefiLlama snapshot (`40/40` watchlist, `416` already-trading tokens separated with an `88`-peer Priced Comps audit, `152` excluded bridges/CEX/BTC-staked wrappers/version forks/traded siblings = `758/758` reconciled, `0` hardcoded protocol names). Implied Value = Huber-Ridge (`δ=0.5`) If-Launched MCap (`ln(TVL) + Multi-Chain + Category EB k=24`, 4-way blind CV: LOO MAE `1.450` / `×2.93`, Walk-Forward MAE `1.478` / `×2.34` vs `×4.41` flat, 10-Fold `1.479`, LOCO `1.469`, 5-perm placebo rejected, Walk-Forward conformal `53%` P25–P75 & `79%` P10–P90) × Monotone Survival Odds with empirical `P90` (`3.86y`) Legacy cohort mapping (`10F` Brier `0.1850` / `72%` right, WF Brier `0.2015` / `67%` vs `0.2479` base, strictly decreasing to `P95 4.42y`). Features 2 inline SVG charts on the cover (Fitted Size Curve & Survival Odds vs Untokened Age), a full-width protocol Tear Sheet with clickable 2D farm sensitivity matrix, 6 sector-specific chain-costed farm playbooks (`Trading`, `Credit`, `Yield`, `RWA`, `Staking`, `Infra`; `25 FARM / 82 THIN / 83 SKIP`, exact `C_min`, P05 TVL risk stop), and live browser-side `190/190` `$0` drift verification. 100% of the unified model and desk (`dashboard/app.js`, `index.html`, `model.js`, `styles.css` = `65,526 / 65,536 B`) fits untruncated inside `dossier.json`.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kits/token-radar-01-kit/input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=678h3ekp&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
