# METI Operations, Annotation & Compliance Dashboard

A fast, zero-build, static 7-page Operations, Annotation & Compliance Telemetry Dashboard built with vanilla HTML5, CSS3, ES6+ JavaScript, **Chart.js**, and **PapaParse**, styled with the **METI (Micro Engineering Tech Inc.)** Cobalt & Obsidian visual identity.

## Pages & Features

1. **Analytics Overview:**
   * Operations Command Strip with quick Shift pills (`All`, `Overnight`, `Morning`, `Night`, `Over Shift`), Action metric toggle (`Submitted` / `Skipped` / `Total`), and Matrix View toggle (`Labelers` / `Tasks` / `Avg / Labeler`).
   * 5 Track KPI Cards (`Lane FP`, `Lane QA`, `LIDAR FP`, `LIDAR QA`, `Total`) showing Active Labelers, Submitted/Skipped/Total counts, and Avg per Labeler.
   * Side-by-side interactive **`By Shift`** and **`By Unit / Room`** matrices (standardized rooms: `102`, `103`, `104`, `105`, `106`, `107`, `108`, `Floor 4`, `ME-MONTAZAH`, `ME-WLA`) plus split **`Lane Queues`** and **`LIDAR Queues`** breakdowns.
   * Executive KPIs, 5 Power BI-style interactive cross-filtering Chart.js charts, sortable Shift Leaderboard, and 50-rows/page searchable Task Detail table with **Export Filtered CSV** (excluding `National ID`).

2. **Not Certified Compliance Audit:**
   * Syncs live from the `certificate` Google Sheet (`Lane Line` tab `gid=0` & `Lidar QA` tab `gid=296270349`) via `/export?format=csv` every 5 minutes alongside the operations sheet.
   * Audits all non-View modes via `YubiKey` across `Lane Line QA`, `Lane Line FP`, and `LIDAR QA` with `Open / Sub / Skip` result breakdown and CSV export.

3. **Abandon Audit (Unauthorized Abandons):**
   * Audits all `Abandoned` tasks and flags every abandon **except** when the agent was Not Certified for that track (excused).

4. **Deleted Objects Tracker (`LIDAR FP` Only):**
   * Scoped exclusively to **`LIDAR FP`** (`SellIvandar2D`) tasks with per-agent aggregation, `Min`–`Max` Total Deleted range filter + presets (`All`, `≥ 50`, `≥ 100`, `≥ 200`, `≥ 500`, `≥ 1,000`), full sorting, and CSV exports.

5. **Warning Training:**
   * Isolates the 4 training queues from all production metrics and flags any submitted/completed training task.

6. **Idle Time & Stagnant Tasks Monitor:**
   * Detects active working tasks (`Open Only` or `All Results`) exceeding configurable duration thresholds (`≥ 15m` to `≥ 120m`, default `≥ 30m`) with `Stuck Objects`, `High Overhead (≥40%)`, or `Long Edit / Low Output` signals.

7. **Over Shift Audit:**
   * Room-based shift end enforcement (`102` / `ME-C2` ends +30 min at `08:30 AM` / `04:30 PM` / `12:30 AM`; all other rooms end on the hour at `08:00 AM` / `04:00 PM` / `12:00 AM`) with configurable Grace Period (`0m` / `5m` / `10m` / `15m`) and `Late Submit` vs. `New Task After Shift` classification.

## Deployment on GitHub Pages

Upload `index.html`, `styles.css`, `app.js`, and `README.md` directly to the root of your GitHub repository and enable GitHub Pages (`main` branch, `/ (root)`). Ensure the HTML file is named **`index.html`** (lowercase).