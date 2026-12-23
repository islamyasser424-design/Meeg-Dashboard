# ⚡ METI Operations, Annotation & Compliance Telemetry Dashboard

&lt;div align=&quot;center&quot;&gt;

[Live Interactive Dashboard](https://www.google.com/search?q=https%3A%2F%2Fislamyasser424-design.github.io%2FMeeg-Dashboard%2F)
[]()
[]()
[]()
[]()
[]()
[]()
[Portfolio](https://www.google.com/search?q=https%3A%2F%2Fislamyasser424-design.github.io%2Fportfolio-%2F)

&lt;p align=&quot;center&quot;&gt;
  &lt;strong&gt;A zero-build, real-time operations intelligence and compliance auditing platform for METI (Micro Engineering Tech Inc.) annotation floors — unifying live Google Sheets multi-tab auto-discovery, shift-window telemetry, 100f/200f workload tracking, certification enforcement, room-schedule Over Shift detection, and idle-time diagnostics across 6 specialized views.&lt;/strong&gt;
&lt;/p&gt;

[🌐 Open Live Dashboard](https://www.google.com/search?q=https%3A%2F%2Fislamyasser424-design.github.io%2FMeeg-Dashboard%2F) • [**🏛️ System Architecture**](#-system-architecture--live-sync-pipeline) • [**🧭 6-View Walkthrough**](#-in-depth-walkthrough-of-the-6-dashboard-views) • [**⚙️ Business Rules**](#-core-business-rules--data-logic) • [**📖 الدليل باللغة العربية**](#-الدليل-التحليلي-والتشغيلي-الشامل-باللغة-العربية)

&lt;/div&gt;

---

## 📑 Table of Contents
- [Executive Overview & Operational Mission](#-executive-overview--operational-mission)
- [Engineering Highlights & Performance Architecture](#-engineering-highlights--performance-architecture)
- [System Architecture & Live Sync Pipeline](#-system-architecture--live-sync-pipeline)
- [In-Depth Walkthrough of the 6 Dashboard Views](#-in-depth-walkthrough-of-the-6-dashboard-views)
  - [View 1: Analytics Overview & Operations Command Matrix](#view-1-analytics-overview--operations-command-matrix)
  - [View 2: Not Certified Compliance Audit](#view-2-not-certified-compliance-audit)
  - [View 3: Abandon Audit](#view-3-abandon-audit)
  - [View 4: Deleted Objects Tracker (LIDAR FP Only)](#view-4-deleted-objects-tracker-lidar-fp-only)
  - [View 5: Warning Training Guard](#view-5-warning-training-guard)
  - [View 6: Idle Time & Stagnant Task Diagnostics](#view-6-idle-time--stagnant-task-diagnostics)
- [Core Business Rules & Data Logic](#-core-business-rules--data-logic)
- [Privacy, Security & Zero-Leak Guardrails](#-privacy-security--zero-leak-guardrails)
- [Repository Structure](#-repository-structure)
- [Deployment & Local Usage](#-deployment--local-usage)
- [الدليل التحليلي والتشغيلي الشامل (باللغة العربية)](#-الدليل-التحليلي-والتشغيلي-الشامل-باللغة-العربية)
- [Author & Professional Connect](#-author--professional-connect)

---

## 📌 Executive Overview & Operational Mission

High-volume 3D LIDAR and Lane Line annotation floors run across three continuous shifts (`Overnight`, `Morning`, `Night`) spanning multiple production rooms and queues. Operations leads and shift supervisors need immediate, accurate visibility into:

* **Live Headcount & Throughput**: How many active labelers are working on each track (`Lane FP`, `Lane QA`, `LIDAR FP`, `LIDAR QA`), split cleanly between **100-frame (`100f`)** and **200-frame (`200f`)** queues, alongside `Submitted`, `Skipped`, and `Avg / Labeler` rates.
* **Shift-Window & Over Shift Accuracy**: Filtering a shift window (e.g., Night Shift `4:00 PM – 12:30 AM`) while capturing true Over Shift work based on per-room end times (`Room 102` ends `+30 min` later than standard rooms) without leaking regular agents from adjacent shifts.
* **Real-Time Compliance Auditing**: Catching non-certified YubiKeys working on restricted tracks, unauthorized task abandons, excessive object deletions in `LIDAR FP`, accidental training-queue submissions, and stagnant/idle open sessions.
* **Zero Daily Maintenance**: Automatically discovering and merging newly created daily Google Sheet tabs (`YYYY-MM-DD`) every day without editing a single line of code.

---

## 🚀 Engineering Highlights & Performance Architecture

Built as a pure static frontend (**HTML5 + CSS3 + ES6+ JavaScript + PapaParse**) with **zero build tools, zero frameworks, and zero backend servers**, engineered for instant responsiveness even on 6,000+ live rows:

| Engineering Dimension | Implementation | Operational Impact |
| :--- | :--- | :--- |
| **Auto Daily Tab Discovery** | Parallel rolling 9-day probe (`Today + 1` to `Today - 7`) + on-demand custom date probing via `gviz/tq?tqx=out:csv&sheet=YYYY-MM-DD` | Automatically loads each new daily tab with **zero daily code edits**; rejects `_README` fallbacks and deduplicates rows by `Session ID` |
| **Live Background Sync** | 5-minute auto-refresh with cache-busting (`&_t=`), FNV-1a payload diffing, and `document.visibilityState` pause/resume | Updates seamlessly in the background without jarring scroll jumps or wasted redraws when data is unchanged |
| **Lazy Active-Page Rendering** | `dirtyPages` state tracking updates only lightweight nav badges for hidden tabs and renders inactive pages on-demand when clicked (`~50ms`) | Cuts filter click latency by **5x–8x** compared to full multi-page DOM rebuilds |
| **Single-Pass Normalization** | Parses timestamps, room codes, stages, and effective shift classification once per row on ingest | Eliminates thousands of redundant regex/Date allocations per sync cycle |
| **Zero-Bloat Frontend** | No bundler, no heavy charting runtime, collapsible Filter Bar (`Hide Filters` / `Show Filters`), 50 rows/page pagination, and `?v=` asset cache-busting | Loads in under 2 seconds on GitHub Pages with clean Light & Dark themes |

---

## 🏛️ System Architecture & Live Sync Pipeline

```mermaid
flowchart TD
    subgraph S1["Phase 1: Multi-Source Live Google Sheets Ingestion"]
        A1["Operations Google Sheet<br/>Auto-Discovered Daily Tabs (YYYY-MM-DD)<br/>36-Column Telemetry Schema"] --> B1["Parallel Rolling Tab Prober<br/>(D+1 .. D-7 + Custom Selected Dates)"]
        A2["Certificate Google Sheet<br/>Lane Line (gid=0) &amp; LiDAR QA (gid=296270349)"] --> B2["Dual-Endpoint CSV Fetcher<br/>(/export primary + /gviz fallback)"]
    end

    subgraph S2["Phase 2: Client-Side ETL & Normalization (app.js)"]
        B1 --> C1["Header Validation (Reject _README)<br/>&amp; Session ID Deduplication"]
        C1 --> C2["Single-Pass Row Normalization<br/>• Room Standardization (10 Rooms + Floor 4)<br/>• Training Queue Isolation (4 Queues)<br/>• Room-Schedule Over Shift Tagging<br/>• 100f vs 200f Queue Classification"]
        B2 --> C3["YubiKey Certification Sets<br/>(Lane Line FP / QA &amp; LiDAR QA)"]
    end

    subgraph S3["Phase 3: Reactive Filtering & Lazy Render Engine"]
        C2 & C3 --> D1["FNV-1a Diff Check &amp; Cached Aggregation"]
        D1 --> D2["4-Case Shift Window &amp; Multi-Dimension Filters<br/>(Date/Time, Shift, Room, Queue, Stage, Agent)"]
        D2 --> E1["Instant Active-Page Render<br/>+ On-Demand Lazy Tab Hydration"]
    end

    subgraph S4["Phase 4: 6 Operational & Compliance Views"]
        E1 --> F1["Analytics Overview &amp; Command Matrix"]
        E1 --> F2["Not Certified &amp; Abandon Audits"]
        E1 --> F3["Deleted Objects (LIDAR FP) &amp; Warning Training"]
        E1 --> F4["Idle Time Diagnostics &amp; Masked CSV Exports"]
    end
```

---

## 🧭 In-Depth Walkthrough of the 6 Dashboard Views

### View 1: Analytics Overview & Operations Command Matrix
* **Operations Command Strip**: Instant one-click toggles for **Shift** (`All`, `Overnight`, `Morning`, `Night`, `Over Shift`), **Action Metric** (`Submitted`, `Skipped`, `Total`), and **Matrix View** (`Labelers`, `Tasks`, `Avg / Labeler`).
* **5 High-Contrast Track KPI Cards** (`Lane FP`, `Lane QA`, `LIDAR FP`, `LIDAR QA`, `Total`):
  * Prominent active labeler count split immediately into **`100f Labelers`** and **`200f Labelers`**.
  * Side-by-side **`Submitted`** (or `Skipped`/`Total`) and **`Avg / Lab`** metric boxes, paired with **`100f Submitted`** and **`200f Submitted`** breakdown cards.
* **Interactive Click-to-Filter Matrices**:
  * **`By Shift`** (`Overnight`, `Morning`, `Night`, `Over Shift`, `TOTAL`) — click any row to cross-filter the entire dashboard.
  * **`By Unit / Room`** (10 standardized rooms + `Floor 4`, `ME-MONTAZAH`, `ME-WLA`, `Other`) — click any room row to filter.
  * **Split `Lane Queues` & `LIDAR Queues`** — click any queue row to filter; displays `FP Lab`, `QA Lab`, `Submitted`, `100f`, `200f`, and `Avg` per queue.
* **Executive KPIs & Over Shift Summary**: 8 core productivity/efficiency KPIs (`Total Tasks`, `Completion %`, `Skip/Abandon %`, `Flagged`, `Avg Open For`, `Avg Gulp Time`, `Interactive %`, `Avg SPL`) plus 4 compact **Over Shift** KPI cards.

### View 2: Not Certified Compliance Audit
* Live-synced against the official `certificate` Google Sheet (`Lane Line` + `Lidar QA` tabs).
* Audits all non-View tasks via `YubiKey` across `Lane Line FP`, `Lane Line QA`, and `LIDAR QA`.
* Provides category filter pills, per-agent violation breakdown (`Open / Sub / Skip`), searchable paginated task log, and masked CSV export.

### View 3: Abandon Audit
* Isolates all `Abandoned` production tasks while automatically excluding excused abandons triggered by non-certified agents.
* Summarizes top agents by abandon volume with searchable reason/note inspection and CSV export.

### View 4: Deleted Objects Tracker (`LIDAR FP` Only)
* Scoped strictly to **`LIDAR FP`** (`SellIvandar2D`) tasks.
* Includes `Min`–`Max` Total Deleted range inputs, quick threshold presets (`All`, `≥ 50`, `≥ 100`, `≥ 200`, `≥ 500`, `≥ 1,000`), sortable agent & task tables, and CSV exports.

### View 5: Warning Training Guard
* Excludes all **4 training queues** from every production metric, matrix, and filter dropdown across the platform.
* Actively monitors and flags any training task that was mistakenly `Submitted` / `Completed`, with agent-level alerts and CSV export.

### View 6: Idle Time & Stagnant Task Diagnostics
* Detects stagnant or idle sessions (`Open Only` by default, or `All Results`) exceeding a configurable duration threshold (`≥ 15m` to `≥ 120m`, default `≥ 30m`).
* Flags three distinct stagnation signals: **`Stuck Objects`** (zero progress), **`High Overhead ≥ 40%`**, and **`Long Edit / Low Output (< 5 obj/hr)`**, with agent summaries and task-level CSV exports.

---

## ⚙️ Core Business Rules & Data Logic

| Rule Domain | Exact Logic Enforced in `app.js` |
| :--- | :--- |
| **100f vs 200f Queue Split** | Queue name contains `100frames` (case-insensitive) → **`100f`**; all other production queues → **`200f`**. Applied to both active labelers and submitted counts. |
| **Stage Normalization** | `SellIvandar2D` → `LIDAR FP` • `SellIvandarQA` → `LIDAR QA` • `SellMapping` → `Lane Line FP` • `SellMappingQA` → `Lane Line QA`. |
| **Standardized Rooms** | Maps raw `PC` hostnames into 10 canonical rooms: `102` (`ME-C2`/`ME-N2`), `103`–`108`, **`Floor 4`** (`ME-N3-*`), `ME-MONTAZAH` (including typo variants), and `ME-WLA`. |
| **Room Shift End Times** | Standard rooms end on the hour (`Overnight: 08:00 AM`, `Morning: 04:00 PM`, `Night: 12:00 AM`); **Room `102` (`ME-C2`) ends `+30 min` later** (`08:30 AM`, `04:30 PM`, `12:30 AM`). |
| **4-Case Shift Windows** | Quick window presets (`ON 12–8:30a`, `AM 8a–4:30p`, `PM 4p–12:30a`) include **Target Shift** (within its room schedule) + **True Over Shift** (agents working past their own room's shift end + grace period), while excluding adjacent regular shifts within their normal hours. |
| **Excluded Training Queues** | `gs_sc3_full_scene_mapless_3d_only`, `gs_sc3_full_scene_mapless_lanes_3d_em4`, `multi_frame_lidar_box_primary`, `single_frame_partial_scene_OUS_v2`. |

---

## 🔒 Privacy, Security & Zero-Leak Guardrails

* **National ID Privacy Masking**: The `National ID` column is excluded from every rendered table, search index, and exported CSV (`EXPORT_COLUMNS` explicitly strips `National ID`).
* **URL Sanitization**: Every `Task URL` is validated through `sanitizeHttpUrl()` allowing strictly `http://` and `https://` protocols to prevent `javascript:` XSS vectors.
* **Zero Client Secrets**: Connects exclusively via public read-only CSV endpoints with no API keys, OAuth tokens, or credentials stored in the repository.

---

## 📁 Repository Structure

```plaintext
Meeg-Dashboard/
├── index.html      # Semantic 6-view dashboard layout, collapsible Filter Bar & SVG METI brand mark
├── styles.css      # Light/Dark design tokens, responsive grids, high-contrast Track Cards & matrices
├── app.js          # Auto daily tab discovery, single-pass ETL, lazy rendering, 6-page logic & CSV exports
└── README.md       # Bilingual technical & operational documentation (EN / AR)
```

---

## 🚀 Deployment & Local Usage

### 1. Live Web Access (GitHub Pages)
Open directly in any desktop or mobile browser with zero setup:
👉 [https://islamyasser424-design.github.io/Meeg-Dashboard/](https://www.google.com/search?q=https%3A%2F%2Fislamyasser424-design.github.io%2FMeeg-Dashboard%2F)

### 2. Deploy Your Own Fork
1. Clone or upload `index.html`, `styles.css`, `app.js`, and `README.md` to your repository root.
2. Go to **Settings → Pages → Build and deployment** and select the `main` branch (`/ (root)`).
3. Optional URL overrides:
   * Force a specific tab name: `?sheet=2026-12-23`
   * Force a specific tab GID: `?gid=1405973331`

---

## 📖 الدليل التحليلي والتشغيلي الشامل (باللغة العربية)

### ما هو مشروع METI Operations & Compliance Telemetry Dashboard؟
لوحة تحكم تشغيلية ورقابية حية (Real-Time) مبنية بالكامل بـ **HTML5 + CSS3 + Vanilla JavaScript** ومستضافة مباشرة على **GitHub Pages** بدون أي سيرفر أو Build Tools. صُممت لمتابعة فرق الـ **Lane Line** والـ **LIDAR** عبر الشيفتات الثلاثة (`Overnight` / `Morning` / `Night`) وربطها مباشرة بجوجل شيت العمليات وشيت الشهادات (`Certificate Sheet`) مع تحديث تلقائي كل 5 دقائق.

### أبرز المزايا الهندسية والتشغيلية:
1. **اكتشاف التابات اليومية تلقائياً (`YYYY-MM-DD`) بدون تعديل كود**:
   - تفحص المنصة أوتوماتيكياً التابات اليومية الحديثة (آخر 7 أيام + اليوم + الغد) وأي تاريخ يختاره المشرف في `Opened Date`، وتستبعد تاب `_README` تلقائياً وتمنع تكرار الصفوف عبر `Session ID`.
2. **تقسيم الـ `100f` و`200f` من اسم الكيو (للـ Labelers وللـ Submitted)**:
   - أي كيو يحتوي على `100frames` يُصنّف **`100f`**، وباقي كيوهات الإنتاج تُصنّف **`200f`**، مع عرض عدد الـ Labelers وعدد التاسكات الـ Submitted لكل نوع في كل كارت تراك (`Lane FP`, `Lane QA`, `LIDAR FP`, `LIDAR QA`, `Total`) وجداول الكيوهات.
3. **قواعد الغرف والـ Over Shift الدقيقة**:
   - توحيد أسماء أجهزة الـ PC إلى 10 غرف قياسية (`102`–`108`، `Floor 4` لـ `ME-N3-*`، `ME-MONTAZAH`، `ME-WLA`).
   - تطبيق قاعدة نهاية الشيفت لكل غرفة (`Room 102` ينتهي بعد `+30 دقيقة` من باقي الغرف)، مع فلاتر نوافذ الشيفت (`ON 12–8:30a` / `AM 8a–4:30p` / `PM 4p–12:30a`) التي تجمع الشيفت المستهدف + حالات الـ Over Shift الحقيقية فقط دون تداخل مع الشيفتات المجاورة.
4. **6 صفحات تشغيلية ورقابية متكاملة**:
   - **Analytics Overview**: لوحة القيادة اليومية، كروت التراكات، جداول `By Shift` و`By Unit / Room` و`Lane/LIDAR Queues` التفاعلية (Click-to-Filter)، وملخص الـ KPIs والـ Over Shift.
   - **Not Certified**: تدقيق فوري عبر الـ `YubiKey` ضد شيت الشهادات للتأكد من اعتماد العاملين على `Lane Line FP/QA` و`LIDAR QA`.
   - **Abandon Audit**: حصر حالات الـ Abandon غير المبررة.
   - **Deleted Objects**: متابعة الحذف في تاسكات **`LIDAR FP`** فقط مع فلاتر مدى مرنة.
   - **Warning Training**: عزل كيوهات التدريب الأربعة عن أرقام الإنتاج تماماً والتنبيه عند تسليم أي تاسك تدريبي بالخطأ.
   - **Idle Time**: رصد التاسكات الخاملة أو المتوقفة وفق 3 مؤشرات (`Stuck Objects`, `High Overhead ≥ 40%`, `Low Output < 5 obj/hr`).
5. **أداء فائق وخصوصية كاملة**:
   - تفعيل **Lazy Rendering** للتابات المخفية + شريط فلاتر قابل للطي (`Hide Filters / Show Filters`) + إخفاء كامل لعمود **`National ID`** من جميع الجداول وملفات الـ CSV المصدّرة.

---

## 👨‍💻 Author & Professional Connect

**Islam Yasser**  
*Data Analyst & Business Intelligence Specialist*

* 🌐 **Live Portfolio Website**: [islamyasser424-design.github.io/portfolio-/](https://www.google.com/search?q=https%3A%2F%2Fislamyasser424-design.github.io%2Fportfolio-%2F)
* 💼 **LinkedIn Profile**: [linkedin.com/in/islam-yasser-55048b378](https://www.google.com/search?q=https%3A%2F%2Fwww.linkedin.com%2Fin%2Fislam-yasser-55048b378%2F)
* 🐙 **GitHub Profile**: [github.com/islamyasser424-design](https://www.google.com/search?q=https%3A%2F%2Fgithub.com%2Fislamyasser424-design)
* ⚡ **Live METI Dashboard**: [islamyasser424-design.github.io/Meeg-Dashboard/](https://www.google.com/search?q=https%3A%2F%2Fislamyasser424-design.github.io%2FMeeg-Dashboard%2F)

---

&lt;div align=&quot;center&quot;&gt;
  &lt;sub&gt;Built for real-time annotation floor visibility, compliance rigor, and zero-maintenance operations. © 2026 Islam Yasser.&lt;/sub&gt;
&lt;/div&gt;