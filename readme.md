# MEEG Operations, Annotation & Certification Dashboard

A fast, zero-build, static multi-page Operations & Annotation Analytics Dashboard built with vanilla HTML5, CSS3, ES6+ JavaScript, **Chart.js**, and **PapaParse**, styled with the **MEEG (Micro Engineering Egypt)** petrol-teal and cyan visual identity.

## Pages & Features

1. **Analytics Overview:**
   - Executive KPIs (Total Tasks, Active Agents, Completed/Skipped/Abandoned %, Flagged %, Avg Open For, Avg Gulp Time, % Interactive Efficiency, Avg SPL, Objects Created, Total Edits).
   - 5 interactive Chart.js charts (Tasks & Result Breakdown by Shift, Time Efficiency by Shift, Daily Shift Trend by `Opened` Date, Workload by Queue & Stage, Skip & Abandon Reasons).
   - Sortable Shift Leaderboard and 50-rows/page searchable Task Detail table with **Export Filtered CSV** (excluding `National ID`).
2. **Not Certified Compliance Audit:**
   - Syncs live from the `certificate` Google Sheet (`Lane Line` tab `gid=0` & `Lidar QA` tab `gid=296270349`) every 5 minutes alongside the operations sheet.
   - Audits all non-View modes (`Mode` not containing `view`) via `YubiKey`:
     - **Lane Line QA (`SellMappingQA`):** Allowed only if `YubiKey` is in `Lane Line` tab with Column `G` = `QA` or `New QA`.
     - **Lane Line FP (`SellMapping`):** Allowed if `YubiKey` is in `Lane Line` tab (both FP-only and QA/New QA agents).
     - **LiDAR QA (`SellIvandarQA`):** Allowed only if `YubiKey` is in `Lidar QA` tab.
   - Displays violation KPIs, track quick-filter pills, grouped Non-Certified Agents Summary, paginated Task Log with clickable `Task ID` links, and **Export Not Certified CSV**.
3. **Date & Cross-Filtering:**
   - Primary date range filter uses **`Opened`** date, with **`Shift Day`** available as an additional filter alongside `Shift`, `Project`, `Queue`, `Stage`, `Mode`, `Result`, `Flagged`, and searchable `Name`.

## Local Preview & GitHub Pages

```bash
python3 -m http.server 8080
```

Upload `index.html`, `styles.css`, `app.js`, and `README.md` to the root of your GitHub repository and enable **Settings → Pages → Deploy from a branch (`main` / `root`)**.