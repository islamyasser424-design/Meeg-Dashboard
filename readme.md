# METI Operations, Annotation & Compliance Telemetry Dashboard

Lightweight, zero-build static web dashboard (HTML5, CSS3, ES6+ JavaScript + PapaParse) designed for direct **GitHub Pages** deployment.

## Key Features (v9 — Auto Daily Tabs & Ultra-Fast UX)
- **Automatic Daily Tab Discovery (`YYYY-MM-DD`)**: Automatically probes and merges recent daily tabs (`Today + 1` down to `Today - 7`) plus any custom date chosen in `Opened Date` via `gviz/tq?tqx=out:csv&sheet=YYYY-MM-DD` — zero daily code edits required. Rejects `_README` fallbacks automatically and deduplicates rows by `Session ID`.
- **Streamlined, High-Speed Analytics Overview**:
  - Operations Command Strip (Quick Shift pills, `Submitted` / `Skipped` / `Total` toggle, `Labelers` / `Tasks` / `Avg / Labeler` matrix view)
  - 5 Track KPI Cards (`Lane FP`, `Lane QA`, `LIDAR FP`, `LIDAR QA`, `Total`)
  - Click-to-filter `By Shift` & `By Unit / Room` matrices (10 standardized rooms + `Floor 4`)
  - Split `Lane Queues` & `LIDAR Queues` tables
  - 8 Executive KPI cards + unified **Over Shift Audit** (Room `102` `+30 min` rule, `0m`–`15m` grace period, 4-case shift windows)
- **Ultra-Smooth Performance**: Zero Chart.js overhead, single-pass row normalization, lazy active-page rendering (hidden tabs render on-demand in `<10ms`), and a collapsible Filter panel (`Hide Filters` / `Show Filters`).
- **5 Dedicated Audit Tabs**: `Not Certified`, `Abandon Audit`, `Deleted Objects` (`LIDAR FP` only), `Warning Training` (4 training queues excluded from all production metrics), and `Idle Time`.
- **Live Background Sync**: 5-minute auto-refresh with cache-busting, FNV-1a payload diffing, and `visibilityState` pause/resume. `National ID` is strictly masked from all tables and CSV exports.

## Deploy to GitHub Pages
Upload `index.html`, `styles.css`, `app.js`, and `README.md` to your repository root (e.g., `islamyasser424-design/Meeg-Dashboard`) and enable GitHub Pages on the `main` branch.
