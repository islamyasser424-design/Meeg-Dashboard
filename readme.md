# MEEG Operations, Annotation & Certification Dashboard

A fast, zero-build, static 4-page Operations & Annotation Analytics Dashboard built with vanilla HTML5, CSS3, ES6+ JavaScript, **Chart.js**, and **PapaParse**, styled with the **MEEG (Micro Engineering Egypt)** petrol-teal and cyan visual identity.

## Pages & Features

1. **Analytics Overview:**
   - Executive KPIs (Total Tasks, Active Agents, Completed/Skipped/Abandoned %, Flagged %, Avg Open For, Avg Gulp Time, % Interactive Efficiency, Avg SPL, Objects Created, Total Edits).
   - 5 interactive Chart.js charts (Tasks & Result Breakdown by Shift, Time Efficiency by Shift, Daily Shift Trend by `Opened` Date, Workload by Queue & Stage, Skip & Abandon Reasons).
   - Sortable Shift Leaderboard and 50-rows/page searchable Task Detail table with **Export Filtered CSV** (excluding `National ID`).
2. **Not Certified Compliance Audit:**
   - Syncs live from the `certificate` Google Sheet (`Lane Line` tab `gid=0` & `Lidar QA` tab `gid=296270349`) via `/export?format=csv` every 5 minutes alongside the operations sheet.
   - Audits all non-View modes (`Mode` not containing `view`) via `YubiKey`:
     - **Lane Line QA (`SellMappingQA`):** Allowed only if `YubiKey` is in `Lane Line` tab with Column `G` = `QA` or `New QA`.
     - **Lane Line FP (`SellMapping`):** Allowed if `YubiKey` is in `Lane Line` tab (both FP-only and QA/New QA agents).
     - **LIDAR QA (`SellIvandarQA`):** Allowed only if `YubiKey` is in `Lidar QA` tab.
   - Shows violation KPIs, quick-filter track pills, grouped Non-Certified Agents Summary with `Open / Sub / Skip` result breakdown, paginated Task Log, and **Export Not Certified CSV**.
3. **Abandon Audit (Unauthorized Abandons):**
   - Audits all `Abandoned` tasks and flags every abandon **except** when the agent was Not Certified for that track (excused).
   - Displays Unauthorized vs. Excused KPIs, Top Abandon Reason, per-agent Abandon Rate %, paginated Task Log with `Abandon Reason` & `Abandon Note`, and **Export Abandons CSV**.
4. **Deleted Objects Tracker:**
   - Aggregates per-agent `Total Tasks`, `Tasks w/ Deletes`, `Total Deleted`, `Avg / Task`, `Max in 1 Task`, `Objects Created`, and `Delete Ratio %`.
   - Includes a **Total Deleted Range** filter (`Min` – `Max` + quick presets `All`, `> 0`, `≥ 10`, `≥ 50`, `≥ 100`), full sorting on every column, task-level deletion log, and CSV exports.
5. **Smart Date & Stage Mapping:**
   - Primary `Opened Date` range filter with one-click **`Today`**, **`Yesterday`**, and **`All`** presets, plus **`Shift Day`** as an additional filter.
   - Automatic `Stage` mapping from `Tool`: `SellIvandar2D` → `LIDAR FP`, `SellIvandarQA` → `LIDAR QA`, `SellMapping` → `Lane Line FP`, `SellMappingQA` → `Lane Line QA`.

## Deployment on GitHub Pages

Upload `index.html`, `styles.css`, `app.js`, and `README.md` directly to the root of your GitHub repository and enable GitHub Pages (`main` branch, `/ (root)`). Ensure the HTML file is named **`index.html`** (lowercase).