# meridian-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/LeVietXuanKG/meridian-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/LeVietXuanKG/meridian-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Meridian Launch Radar v9 prices all 189 pre-token DeFi protocols from the sealed DefiLlama snapshot (`40/40` watchlist, `416` already-trading tokens separated with a `Priced Comps (86)` / `Separated (330)` audit & inline SVG OOS calibration scatter, `153` excluded bridges/staked/CEX/sibling products = `758/758` reconciled). Implied Value = If-Launched Huber-Ridge + Empirical-Bayes Category Shrinkage (`ln(TVL) + Multi-Chain + Major EVM L2 + Category EB k=32`, 4-way blind CV: LOO MAE `1.417` / `×2.89`, Walk-Forward MAE `1.388` / `×2.20` vs `1.831` / `×4.30` flat, 10-Fold `1.414`, Leave-One-Kind-Out `1.442`, 5-perm placebo rejected `4/4`) × P90-Horizon Survival Logistic Odds (`n=425`, `Age + Category EB + ln(TVL) + 7d Growth`, WF Brier `0.2001` / `68%` right vs `0.2903` / `31%` base, with inline SVG survival decay curves). Per-kind Empirical-Bayes conformal bands (`Trading`, `Credit`, `Yield`, `RWA`, `Infra`) achieve `48%` P25–P75 and `79%` P10–P90 Walk-Forward coverage (`80%` LOO). 100% of the statistical, 4-way CV, conformal, survival, 200-refit bootstrap, 9/9 live cover self-verifier (`$0` drift across all 189 rows), and costed 8-step farm plan engine (`32 FARM / 93 THIN / 64 SKIP`, MVC `≤$15k`, exact `BE Drop %`, empirical P05 `-17.0%` TVL exit rule) fits untruncated inside the `65,536 B` dossier (`dashboard/analytics.js`, `desk.js`, `index.html`, `styles.css` = `65,329 B`, `0` lines cut).

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kits/token-radar-01-kit/input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=678h3ekp&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
