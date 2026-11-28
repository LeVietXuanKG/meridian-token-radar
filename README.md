# meridian-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/LeVietXuanKG/meridian-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/LeVietXuanKG/meridian-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Meridian Launch Radar v7 prices all 198 pre-token DeFi protocols from the sealed DefiLlama snapshot (40/40 watchlist, 416 already-trading tokens separated with a Priced Comps (92) / Separated (324) filter, TVL-sorted peer audit & live Huber IRLS weights, 144 excluded products = 758/758 reconciled). Implied Value = If-Launched Huber-Ridge + Empirical-Bayes Category Shrinkage (`TVL + Multi-Chain + Category EB k=32`, LOO MAE `1.446` / `2.92x`, Walk-Fwd MAE `1.447` / `2.43x` vs `1.906` / `4.03x` flat, `54%` P25-P75 & `80%` P10-P90 WF coverage) x Conditional Survival Logistic Odds (`n=442`, `Age + Category + TVL + 7d Growth`, WF Brier `0.1999` / `69%` right vs `0.2864` / `30%` base). 100% of the statistical, CV, 5-permutation Fisher-Yates placebo, 200-refit bootstrap, `$0`-drift browser verifier, and T-bill-gated farm plan engine lives untruncated inside `dashboard/model.js` (`63,931 / 65,536 B` dossier text), with transparent deposit caps (`Plan <=$25k`), full-width tear sheets, empirical P05 (`-17.0%`) TVL exit triggers, clickable 12-cell `drop share x deposit` matrices, CSV/JSON export, and exact reconciled farm plans (`14 FARM / 80 MARGINAL / 104 SKIP`).

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kits/token-radar-01-kit/input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=678h3ekp&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
