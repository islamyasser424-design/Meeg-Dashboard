"use strict";

/* ==========================================================================
   Top-Level Configuration Constants
   ========================================================================== */
const PRIMARY_CSV_URL =
  "https://docs.google.com/spreadsheets/d/1hbwEYiyNTAP_Ckf662N0bO7Aauh_HDNmPMPIAIvQ3LE/gviz/tq?tqx=out:csv";
const FALLBACK_CSV_URL =
  "https://docs.google.com/spreadsheets/d/1hbwEYiyNTAP_Ckf662N0bO7Aauh_HDNmPMPIAIvQ3LE/export?format=csv";
// Default points to the live data tab (2026-12-22); override via ?gid=... or change here
const SHEET_GID = new URLSearchParams(window.location.search).get("gid") || "487132068";
const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 20000;
const PAGE_SIZE = 50;
const THEME_STORAGE_KEY = "meeg_ops_theme";

/* Exact 36-Column Google Sheet Schema */
const SCHEMA_COLUMNS = Object.freeze([
  "Shift Day",
  "Opened",
  "Closed",
  "Open For (min)",
  "Name",
  "National ID",
  "Shift",
  "Project",
  "PC",
  "YubiKey",
  "Tool",
  "Queue",
  "Stage",
  "Task ID",
  "Task URL",
  "Segment ID",
  "Mode",
  "Result",
  "Flagged",
  "Gulp Time",
  "Gulp Seconds",
  "Interactive Seconds",
  "Overhead Seconds",
  "SPL",
  "Objects Created",
  "Deleted",
  "Attribute Edits",
  "Geometry Edits",
  "Saves",
  "Initial Objects",
  "Final Objects",
  "Frames",
  "Skip Reason",
  "Abandon Reason",
  "Abandon Note",
  "Session ID",
]);

const EXPORT_COLUMNS = SCHEMA_COLUMNS.filter((col) => col !== "National ID");

/* ==========================================================================
   Application State
   ========================================================================== */
const state = {
  rawRows: [],
  filteredRows: [],
  payloadFingerprint: "",
  lastSyncAt: 0,
  nextRefreshAt: 0,
  autoRefreshEnabled: true,
  isFetching: false,
  hasLoadedOnce: false,
  countdownTimerId: null,
  filters: {
    dateStart: "",
    dateEnd: "",
    shift: "",
    project: "",
    queue: "",
    stage: "",
    mode: "",
    result: "",
    flagged: "",
    name: "",
  },
  availableNames: [],
  tableSearch: "",
  taskSort: { key: "shiftDay", dir: "desc" },
  leaderboardSort: { key: "tasks", dir: "desc" },
  currentPage: 1,
  aggregationCache: { key: "", data: null },
  charts: {
    shiftResults: null,
    shiftEfficiency: null,
    dailyTrend: null,
    queueStage: null,
    skipAbandon: null,
  },
};

/* ==========================================================================
   DOM References
   ========================================================================== */
const dom = {};

function cacheDom() {
  const ids = [
    "syncStatusDot",
    "syncStatusText",
    "lastUpdatedValue",
    "countdownValue",
    "autoRefreshToggle",
    "autoRefreshLabel",
    "refreshNowBtn",
    "refreshSpinner",
    "themeToggleBtn",
    "errorBanner",
    "errorBannerTitle",
    "errorBannerMessage",
    "errorRetryBtn",
    "emptyBanner",
    "emptyResetBtn",
    "activeFilterBadge",
    "rowCountSummary",
    "resetFiltersBtn",
    "filterDateStart",
    "filterDateEnd",
    "filterShift",
    "filterProject",
    "filterQueue",
    "filterStage",
    "filterMode",
    "filterResult",
    "filterFlagged",
    "filterNameInput",
    "clearNameBtn",
    "nameComboboxList",
    "kpiGrid",
    "kpiTotalTasks",
    "kpiActiveAgents",
    "kpiCompletedRate",
    "kpiCompletedCount",
    "kpiSkipAbandonRate",
    "kpiSkipAbandonDetail",
    "kpiFlaggedCount",
    "kpiFlaggedRate",
    "kpiAvgOpenFor",
    "kpiAvgOpenForSub",
    "kpiAvgGulpTime",
    "kpiAvgGulpSec",
    "kpiInteractivePct",
    "kpiEfficiencyHours",
    "kpiAvgSpl",
    "kpiObjectsEdits",
    "chartShiftResults",
    "chartShiftEfficiency",
    "chartDailyTrend",
    "chartQueueStage",
    "chartSkipAbandon",
    "leaderboardCount",
    "leaderboardBody",
    "tableSearchInput",
    "exportCsvBtn",
    "taskTableBody",
    "paginationInfo",
    "pageFirstBtn",
    "pagePrevBtn",
    "pageIndicator",
    "pageNextBtn",
    "pageLastBtn",
    "toastRegion",
  ];
  for (const id of ids) {
    dom[id] = document.getElementById(id);
  }
}

/* ==========================================================================
   Pure Parsing, Formatting & Utility Helpers
   ========================================================================== */
function trimStr(val) {
  return val == null ? "" : String(val).trim();
}

function parseNullableNumber(val) {
  const s = trimStr(val).replace(/,/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseFlagged(val) {
  const s = trimStr(val).toLowerCase();
  if (!s) return false;
  return s === "true" || s === "yes" || s === "1" || s === "y" || s === "flagged";
}

function classifyResult(resultStr) {
  const s = resultStr.toLowerCase();
  if (!s) return "other";
  if (
    s.includes("complete") ||
    s.includes("submit") ||
    s === "done" ||
    s === "approved" ||
    s === "ok"
  ) {
    return "completed";
  }
  if (s.includes("skip")) return "skipped";
  if (s.includes("abandon")) return "abandoned";
  return "other";
}

function parseShiftDayToISO(raw) {
  const s = trimStr(raw);
  if (!s) return "";
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, "0");
    const d = isoMatch[3].padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const slashMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (slashMatch) {
    let a = Number(slashMatch[1]);
    let b = Number(slashMatch[2]);
    const y = slashMatch[3];
    if (a > 12 && b <= 12) {
      const tmp = a;
      a = b;
      b = tmp;
    }
    return `${y}-${String(a).padStart(2, "0")}-${String(b).padStart(2, "0")}`;
  }
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    const dt = new Date(parsed);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const d = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return "";
}

function hashPayload(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${str.length}:${(h >>> 0).toString(16)}`;
}

function formatInt(n) {
  return Math.round(n || 0).toLocaleString();
}

function formatDecimal(n, digits = 2) {
  if (n == null || !Number.isFinite(n)) return "0.00";
  return n.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatPercent(n, digits = 1) {
  if (n == null || !Number.isFinite(n)) return "0.0%";
  return `${n.toFixed(digits)}%`;
}

function formatDuration(seconds) {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "00:00";
  const total = Math.round(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatClockTime(ts) {
  if (!ts) return "--:--:--";
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function sanitizeHttpUrl(url) {
  const s = trimStr(url);
  if (!s) return "";
  try {
    const parsed = new URL(s);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch (_) {}
  return "";
}

function debounce(fn, waitMs) {
  let timer = null;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), waitMs);
  };
}

/* ==========================================================================
   CSV Fetch, Cache-Busting & CORS Fallback Engine
   ========================================================================== */
function buildFetchUrl(baseUrl) {
  const sep = baseUrl.includes("?") ? "&" : "?";
  const gidParam = SHEET_GID ? `gid=${encodeURIComponent(SHEET_GID)}&` : "";
  return `${baseUrl}${sep}${gidParam}_t=${Date.now()}`;
}

async function fetchCsvText(baseUrl) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const url = buildFetchUrl(baseUrl);
    const response = await fetch(url, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    const text = await response.text();
    const trimmed = text.trim();
    if (!trimmed || /^<!doctype html|^<html/i.test(trimmed)) {
      throw new Error("Received HTML instead of CSV (check sheet sharing access)");
    }
    return text;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchLiveCsvWithFallback() {
  try {
    return await fetchCsvText(PRIMARY_CSV_URL);
  } catch (primaryErr) {
    try {
      return await fetchCsvText(FALLBACK_CSV_URL);
    } catch (fallbackErr) {
      throw new Error(
        `Primary failed (${primaryErr.message}); Fallback failed (${fallbackErr.message})`
      );
    }
  }
}

function parseCsvRows(csvText) {
  const parsed = Papa.parse(csvText, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => trimStr(h),
    transform: (v) => trimStr(v),
  });

  const rows = [];
  for (let i = 0; i < parsed.data.length; i++) {
    const raw = parsed.data[i];
    if (!raw || typeof raw !== "object") continue;

    const shiftDay = trimStr(raw["Shift Day"]);
    const name = trimStr(raw["Name"]);
    const taskId = trimStr(raw["Task ID"]);
    const shift = trimStr(raw["Shift"]);
    if (!shiftDay && !name && !taskId && !shift) continue;

    const openForMin = parseNullableNumber(raw["Open For (min)"]);
    const gulpSeconds = parseNullableNumber(raw["Gulp Seconds"]);
    const interactiveSeconds = parseNullableNumber(raw["Interactive Seconds"]);
    const overheadSeconds = parseNullableNumber(raw["Overhead Seconds"]);
    const spl = parseNullableNumber(raw["SPL"]);
    const objectsCreated = parseNullableNumber(raw["Objects Created"]);
    const deleted = parseNullableNumber(raw["Deleted"]);
    const attributeEdits = parseNullableNumber(raw["Attribute Edits"]);
    const geometryEdits = parseNullableNumber(raw["Geometry Edits"]);
    const frames = parseNullableNumber(raw["Frames"]);
    const result = trimStr(raw["Result"]);
    const flagged = parseFlagged(raw["Flagged"]);

    rows.push({
      raw,
      shiftDay,
      shiftDayISO: parseShiftDayToISO(shiftDay),
      name,
      nationalId: trimStr(raw["National ID"]),
      shift: shift || "Unspecified",
      project: trimStr(raw["Project"]) || "Unspecified",
      queue: trimStr(raw["Queue"]) || "Unspecified",
      stage: trimStr(raw["Stage"]) || "Unspecified",
      mode: trimStr(raw["Mode"]) || "Unspecified",
      result: result || "Unspecified",
      resultBucket: classifyResult(result),
      flagged,
      openForMin,
      gulpTime: trimStr(raw["Gulp Time"]),
      gulpSeconds,
      interactiveSeconds,
      overheadSeconds,
      spl,
      objectsCreated,
      deleted,
      attributeEdits,
      geometryEdits,
      frames,
      taskId,
      taskUrl: sanitizeHttpUrl(raw["Task URL"]),
      skipReason: trimStr(raw["Skip Reason"]),
      abandonReason: trimStr(raw["Abandon Reason"]),
      searchBlob: `${shiftDay} ${shift} ${name} ${raw["Project"] || ""} ${raw["Queue"] || ""} ${raw["Stage"] || ""} ${raw["Mode"] || ""} ${result} ${taskId}`.toLowerCase(),
    });
  }
  return rows;
}

/* ==========================================================================
   Sync Lifecycle, Countdown & Visibility Guard
   ========================================================================== */
function setSyncVisual(mode, label) {
  dom.syncStatusDot.className = `status-dot status-${mode}`;
  dom.syncStatusText.textContent = label;
}

function updateCountdownDisplay() {
  if (!state.autoRefreshEnabled) {
    dom.countdownValue.textContent = "Paused";
    return;
  }
  if (!state.nextRefreshAt) {
    dom.countdownValue.textContent = formatDuration(REFRESH_INTERVAL_MS / 1000);
    return;
  }
  const remainingSec = Math.max(0, Math.ceil((state.nextRefreshAt - Date.now()) / 1000));
  dom.countdownValue.textContent = formatDuration(remainingSec);
}

function startCountdownLoop() {
  if (state.countdownTimerId) clearInterval(state.countdownTimerId);
  state.countdownTimerId = setInterval(() => {
    if (document.visibilityState === "hidden") return;
    updateCountdownDisplay();
    if (
      state.autoRefreshEnabled &&
      !state.isFetching &&
      state.nextRefreshAt > 0 &&
      Date.now() >= state.nextRefreshAt
    ) {
      syncData({ silent: true, source: "auto" });
    }
  }, 1000);
}

async function syncData({ silent = false, source = "manual" } = {}) {
  if (state.isFetching) return;
  state.isFetching = true;

  dom.refreshNowBtn.disabled = true;
  dom.refreshSpinner.classList.add("spin");
  if (!state.hasLoadedOnce) {
    setSyncVisual("loading", "Loading live sheet…");
  } else if (source === "manual") {
    setSyncVisual("loading", "Refreshing…");
  }

  try {
    const csvText = await fetchLiveCsvWithFallback();
    const fingerprint = hashPayload(csvText);
    const now = Date.now();
    state.lastSyncAt = now;
    state.nextRefreshAt = now + REFRESH_INTERVAL_MS;
    dom.lastUpdatedValue.textContent = formatClockTime(now);
    updateCountdownDisplay();

    const changed = fingerprint !== state.payloadFingerprint;
    if (changed || !state.hasLoadedOnce) {
      const scrollX = window.scrollX;
      const scrollY = window.scrollY;

      state.payloadFingerprint = fingerprint;
      state.rawRows = parseCsvRows(csvText);
      state.hasLoadedOnce = true;
      state.aggregationCache = { key: "", data: null };

      dom.errorBanner.classList.add("hidden");
      clearKpiSkeletons();
      syncFilterOptionsPreservingState();
      applyFiltersAndRender({ chartMode: "none" });

      if (silent) {
        window.scrollTo(scrollX, scrollY);
      }
      if (source === "manual" && silent) {
        showToast("Dashboard updated with fresh Google Sheet data.", "success");
      }
    } else if (source === "manual") {
      showToast("Data is already up to date (no changes detected).", "info");
    }

    setSyncVisual(
      state.autoRefreshEnabled ? "live" : "paused",
      state.autoRefreshEnabled ? "Live" : "Paused"
    );
  } catch (err) {
    const now = Date.now();
    state.nextRefreshAt = now + REFRESH_INTERVAL_MS;
    updateCountdownDisplay();

    if (!state.hasLoadedOnce) {
      setSyncVisual("error", "Load failed");
      clearKpiSkeletons();
      dom.errorBannerMessage.textContent =
        "Could not fetch CSV from Google Sheets. Please verify the sheet is publicly viewable and try again.";
      dom.errorBanner.classList.remove("hidden");
    } else {
      setSyncVisual("stale", "Sync failed (showing cached)");
      showToast("Background refresh failed — keeping last valid dataset visible.", "warn");
    }
    console.error("[MEEG Dashboard] CSV sync error:", err);
  } finally {
    state.isFetching = false;
    dom.refreshNowBtn.disabled = false;
    dom.refreshSpinner.classList.remove("spin");
  }
}

function handleVisibilityChange() {
  if (document.visibilityState === "visible") {
    updateCountdownDisplay();
    if (
      state.autoRefreshEnabled &&
      state.hasLoadedOnce &&
      !state.isFetching &&
      Date.now() - state.lastSyncAt >= REFRESH_INTERVAL_MS
    ) {
      syncData({ silent: true, source: "visibility" });
    }
  }
}

/* ==========================================================================
   Filter Options & State Preservation Across Refreshes
   ========================================================================== */
function populateSelectPreservingValue(selectEl, valuesSet, currentValue, defaultLabel) {
  const sorted = Array.from(valuesSet).filter(Boolean).sort((a, b) => a.localeCompare(b));
  if (currentValue && !valuesSet.has(currentValue)) {
    sorted.unshift(currentValue);
  }

  const frag = document.createDocumentFragment();
  const defOpt = document.createElement("option");
  defOpt.value = "";
  defOpt.textContent = defaultLabel;
  frag.appendChild(defOpt);

  for (const val of sorted) {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = val;
    frag.appendChild(opt);
  }

  selectEl.textContent = "";
  selectEl.appendChild(frag);
  selectEl.value = currentValue;
}

function syncFilterOptionsPreservingState() {
  const shifts = new Set();
  const projects = new Set();
  const queues = new Set();
  const stages = new Set();
  const modes = new Set();
  const results = new Set();
  const names = new Set();

  for (let i = 0; i < state.rawRows.length; i++) {
    const r = state.rawRows[i];
    if (r.shift) shifts.add(r.shift);
    if (r.project) projects.add(r.project);
    if (r.queue) queues.add(r.queue);
    if (r.stage) stages.add(r.stage);
    if (r.mode) modes.add(r.mode);
    if (r.result) results.add(r.result);
    if (r.name) names.add(r.name);
  }

  populateSelectPreservingValue(dom.filterShift, shifts, state.filters.shift, "All Shifts");
  populateSelectPreservingValue(dom.filterProject, projects, state.filters.project, "All Projects");
  populateSelectPreservingValue(dom.filterQueue, queues, state.filters.queue, "All Queues");
  populateSelectPreservingValue(dom.filterStage, stages, state.filters.stage, "All Stages");
  populateSelectPreservingValue(dom.filterMode, modes, state.filters.mode, "All Modes");
  populateSelectPreservingValue(dom.filterResult, results, state.filters.result, "All Results");

  if (state.filters.name) {
    names.add(state.filters.name);
  }
  state.availableNames = Array.from(names).sort((a, b) => a.localeCompare(b));
}

function countActiveFilters() {
  let count = 0;
  const f = state.filters;
  if (f.dateStart || f.dateEnd) count++;
  if (f.shift) count++;
  if (f.project) count++;
  if (f.queue) count++;
  if (f.stage) count++;
  if (f.mode) count++;
  if (f.result) count++;
  if (f.flagged) count++;
  if (f.name) count++;
  return count;
}

function getFilterCacheKey() {
  return JSON.stringify(state.filters) + "|" + state.payloadFingerprint;
}

/* ==========================================================================
   Memoized Single-Pass Filtering & Aggregation (10,000+ Row Optimized)
   ========================================================================== */
function computeFilteredAndAggregated() {
  const cacheKey = getFilterCacheKey();
  if (state.aggregationCache.key === cacheKey && state.aggregationCache.data) {
    return state.aggregationCache.data;
  }

  const f = state.filters;
  const filtered = [];

  const distinctAgents = new Set();
  let completedCount = 0;
  let skippedCount = 0;
  let abandonedCount = 0;
  let otherResultCount = 0;
  let flaggedCount = 0;

  let openForSum = 0;
  let openForCount = 0;
  let gulpSum = 0;
  let gulpCount = 0;
  let interactiveSum = 0;
  let overheadSum = 0;
  let splSum = 0;
  let splCount = 0;
  let objectsCreatedSum = 0;
  let totalEditsSum = 0;

  const byShift = new Map();
  const byDay = new Map();
  const allShiftsInFiltered = new Set();
  const byQueueStage = new Map();
  const allStages = new Set();
  const reasonCounts = new Map();
  const byAgentShift = new Map();

  for (let i = 0; i < state.rawRows.length; i++) {
    const r = state.rawRows[i];

    if (f.dateStart && (!r.shiftDayISO || r.shiftDayISO < f.dateStart)) continue;
    if (f.dateEnd && (!r.shiftDayISO || r.shiftDayISO > f.dateEnd)) continue;
    if (f.shift && r.shift !== f.shift) continue;
    if (f.project && r.project !== f.project) continue;
    if (f.queue && r.queue !== f.queue) continue;
    if (f.stage && r.stage !== f.stage) continue;
    if (f.mode && r.mode !== f.mode) continue;
    if (f.result && r.result !== f.result) continue;
    if (f.flagged === "true" && !r.flagged) continue;
    if (f.flagged === "false" && r.flagged) continue;
    if (f.name && r.name !== f.name) continue;

    filtered.push(r);

    const agentKey = r.name || r.nationalId;
    if (agentKey) distinctAgents.add(agentKey);

    if (r.resultBucket === "completed") completedCount++;
    else if (r.resultBucket === "skipped") skippedCount++;
    else if (r.resultBucket === "abandoned") abandonedCount++;
    else otherResultCount++;

    if (r.flagged) flaggedCount++;

    if (r.openForMin !== null) {
      openForSum += r.openForMin;
      openForCount++;
    }
    if (r.gulpSeconds !== null) {
      gulpSum += r.gulpSeconds;
      gulpCount++;
    }
    if (r.interactiveSeconds !== null) interactiveSum += r.interactiveSeconds;
    if (r.overheadSeconds !== null) overheadSum += r.overheadSeconds;
    if (r.spl !== null) {
      splSum += r.spl;
      splCount++;
    }
    if (r.objectsCreated !== null) objectsCreatedSum += r.objectsCreated;
    totalEditsSum +=
      (r.attributeEdits || 0) + (r.geometryEdits || 0) + (r.deleted || 0);

    allShiftsInFiltered.add(r.shift);
    let sAgg = byShift.get(r.shift);
    if (!sAgg) {
      sAgg = {
        shift: r.shift,
        completed: 0,
        skipped: 0,
        abandoned: 0,
        other: 0,
        interactiveSec: 0,
        overheadSec: 0,
        openForSum: 0,
        openForCount: 0,
      };
      byShift.set(r.shift, sAgg);
    }
    sAgg[r.resultBucket]++;
    if (r.interactiveSeconds !== null) sAgg.interactiveSec += r.interactiveSeconds;
    if (r.overheadSeconds !== null) sAgg.overheadSec += r.overheadSeconds;
    if (r.openForMin !== null) {
      sAgg.openForSum += r.openForMin;
      sAgg.openForCount++;
    }

    const dayKey = r.shiftDayISO || r.shiftDay || "Unknown";
    let dAgg = byDay.get(dayKey);
    if (!dAgg) {
      dAgg = { day: dayKey, label: r.shiftDay || dayKey, shifts: new Map(), flagged: 0 };
      byDay.set(dayKey, dAgg);
    }
    dAgg.shifts.set(r.shift, (dAgg.shifts.get(r.shift) || 0) + 1);
    if (r.flagged) dAgg.flagged++;

    allStages.add(r.stage);
    let qAgg = byQueueStage.get(r.queue);
    if (!qAgg) {
      qAgg = { queue: r.queue, total: 0, stages: new Map() };
      byQueueStage.set(r.queue, qAgg);
    }
    qAgg.total++;
    qAgg.stages.set(r.stage, (qAgg.stages.get(r.stage) || 0) + 1);

    if (r.skipReason) {
      const key = `Skip: ${r.skipReason}`;
      reasonCounts.set(key, (reasonCounts.get(key) || 0) + 1);
    }
    if (r.abandonReason) {
      const key = `Abandon: ${r.abandonReason}`;
      reasonCounts.set(key, (reasonCounts.get(key) || 0) + 1);
    }

    const lbName = r.name || "Unknown Agent";
    const lbKey = `${lbName}|||${r.shift}`;
    let lb = byAgentShift.get(lbKey);
    if (!lb) {
      lb = {
        name: lbName,
        shift: r.shift,
        tasks: 0,
        splSum: 0,
        splCount: 0,
        gulpSum: 0,
        gulpCount: 0,
        interactiveSec: 0,
        overheadSec: 0,
        flagged: 0,
        skips: 0,
        abandons: 0,
      };
      byAgentShift.set(lbKey, lb);
    }
    lb.tasks++;
    if (r.spl !== null) {
      lb.splSum += r.spl;
      lb.splCount++;
    }
    if (r.gulpSeconds !== null) {
      lb.gulpSum += r.gulpSeconds;
      lb.gulpCount++;
    }
    if (r.interactiveSeconds !== null) lb.interactiveSec += r.interactiveSeconds;
    if (r.overheadSeconds !== null) lb.overheadSec += r.overheadSeconds;
    if (r.flagged) lb.flagged++;
    if (r.resultBucket === "skipped") lb.skips++;
    if (r.resultBucket === "abandoned") lb.abandons++;
  }

  const totalTasks = filtered.length;
  const effDenom = interactiveSum + overheadSum;

  const leaderboard = Array.from(byAgentShift.values()).map((lb) => {
    const denom = lb.interactiveSec + lb.overheadSec;
    return {
      name: lb.name,
      shift: lb.shift,
      tasks: lb.tasks,
      avgSpl: lb.splCount > 0 ? lb.splSum / lb.splCount : 0,
      avgGulp: lb.gulpCount > 0 ? lb.gulpSum / lb.gulpCount : 0,
      interactivePct: denom > 0 ? (lb.interactiveSec / denom) * 100 : 0,
      flaggedPct: lb.tasks > 0 ? (lb.flagged / lb.tasks) * 100 : 0,
      skips: lb.skips,
      abandons: lb.abandons,
      skipsAbandons: lb.skips + lb.abandons,
    };
  });

  const result = {
    filtered,
    kpis: {
      totalTasks,
      activeAgents: distinctAgents.size,
      completedCount,
      completedRate: totalTasks > 0 ? (completedCount / totalTasks) * 100 : 0,
      skippedCount,
      skippedRate: totalTasks > 0 ? (skippedCount / totalTasks) * 100 : 0,
      abandonedCount,
      abandonedRate: totalTasks > 0 ? (abandonedCount / totalTasks) * 100 : 0,
      otherResultCount,
      flaggedCount,
      flaggedRate: totalTasks > 0 ? (flaggedCount / totalTasks) * 100 : 0,
      avgOpenFor: openForCount > 0 ? openForSum / openForCount : 0,
      openForCount,
      avgGulpSeconds: gulpCount > 0 ? gulpSum / gulpCount : 0,
      interactivePct: effDenom > 0 ? (interactiveSum / effDenom) * 100 : 0,
      interactiveHours: interactiveSum / 3600,
      overheadHours: overheadSum / 3600,
      avgSpl: splCount > 0 ? splSum / splCount : 0,
      objectsCreated: objectsCreatedSum,
      totalEdits: totalEditsSum,
    },
    byShift: Array.from(byShift.values()).sort((a, b) => a.shift.localeCompare(b.shift)),
    byDay: Array.from(byDay.values()).sort((a, b) => a.day.localeCompare(b.day)),
    shiftsList: Array.from(allShiftsInFiltered).sort((a, b) => a.localeCompare(b)),
    byQueueStage: Array.from(byQueueStage.values()).sort((a, b) => b.total - a.total),
    stagesList: Array.from(allStages).sort((a, b) => a.localeCompare(b)),
    reasons: Array.from(reasonCounts.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12),
    leaderboard,
  };

  state.filteredRows = filtered;
  state.aggregationCache = { key: cacheKey, data: result };
  return result;
}

/* ==========================================================================
   Rendering: KPIs, Charts, Leaderboard & Paginated Task Table
   ========================================================================== */
function clearKpiSkeletons() {
  const cards = dom.kpiGrid.querySelectorAll(".kpi-card");
  cards.forEach((c) => c.removeAttribute("data-loading"));
}

function renderFilterSummary(filteredCount) {
  const activeCount = countActiveFilters();
  dom.activeFilterBadge.textContent = `${activeCount} active`;
  dom.activeFilterBadge.className = `badge ${activeCount > 0 ? "badge-active" : "badge-neutral"}`;
  dom.resetFiltersBtn.disabled = activeCount === 0 && !state.tableSearch;
  dom.rowCountSummary.textContent = `Showing ${formatInt(filteredCount)} of ${formatInt(state.rawRows.length)} tasks`;
  dom.exportCsvBtn.disabled = filteredCount === 0;

  if (state.hasLoadedOnce && filteredCount === 0 && state.rawRows.length > 0) {
    dom.emptyBanner.classList.remove("hidden");
  } else {
    dom.emptyBanner.classList.add("hidden");
  }
}

function renderKpis(kpis) {
  dom.kpiTotalTasks.textContent = formatInt(kpis.totalTasks);
  dom.kpiActiveAgents.innerHTML = `Active Agents: <strong class="mono">${formatInt(kpis.activeAgents)}</strong>`;

  dom.kpiCompletedRate.textContent = formatPercent(kpis.completedRate);
  dom.kpiCompletedCount.textContent = `${formatInt(kpis.completedCount)} completed / submitted`;

  const attritionPct = kpis.skippedRate + kpis.abandonedRate;
  dom.kpiSkipAbandonRate.textContent = formatPercent(attritionPct);
  dom.kpiSkipAbandonDetail.textContent = `Skip: ${formatPercent(kpis.skippedRate)} (${formatInt(kpis.skippedCount)}) • Abandon: ${formatPercent(kpis.abandonedRate)} (${formatInt(kpis.abandonedCount)})`;

  dom.kpiFlaggedCount.textContent = formatInt(kpis.flaggedCount);
  dom.kpiFlaggedRate.innerHTML = `Flagged Rate: <strong class="mono">${formatPercent(kpis.flaggedRate)}</strong>`;

  dom.kpiAvgOpenFor.textContent = `${formatDecimal(kpis.avgOpenFor, 1)} min`;
  dom.kpiAvgOpenForSub.textContent = `Across ${formatInt(kpis.openForCount)} timed tasks`;

  dom.kpiAvgGulpTime.textContent = formatDuration(kpis.avgGulpSeconds);
  dom.kpiAvgGulpSec.textContent = `${formatDecimal(kpis.avgGulpSeconds, 1)}s avg gulp`;

  dom.kpiInteractivePct.textContent = formatPercent(kpis.interactivePct);
  dom.kpiEfficiencyHours.textContent = `Int: ${formatDecimal(kpis.interactiveHours, 1)}h • Ovh: ${formatDecimal(kpis.overheadHours, 1)}h`;

  dom.kpiAvgSpl.textContent = formatDecimal(kpis.avgSpl, 2);
  dom.kpiObjectsEdits.textContent = `Obj: ${formatInt(kpis.objectsCreated)} • Edits: ${formatInt(kpis.totalEdits)}`;
}

function getThemeChartColors() {
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  return {
    text: isDark ? "#CBE2E8" : "#2B3438",
    muted: isDark ? "#8EB0BA" : "#476068",
    grid: isDark ? "rgba(142, 176, 186, 0.14)" : "rgba(6, 64, 77, 0.10)",
    tooltipBg: isDark ? "#0D2B36" : "#06242C",
    tooltipText: "#EEF8FA",
    tealDeep: isDark ? "#0F8FA3" : "#06404D",
    tealMid: isDark ? "#14B3C4" : "#0D7A8C",
    tealCyan: isDark ? "#38DFEE" : "#14B3C4",
    success: isDark ? "#2DD4BF" : "#0F766E",
    warning: isDark ? "#FBBF24" : "#D97706",
    danger: isDark ? "#F87171" : "#DC2626",
    slate: isDark ? "#64748B" : "#64748B",
    accentSeries: isDark
      ? ["#2FD6E8", "#0F8FA3", "#2DD4BF", "#FBBF24", "#FB923C", "#A78BFA", "#38BDF8"]
      : ["#06404D", "#0D7A8C", "#14B3C4", "#0F766E", "#D97706", "#4F46E5", "#2B3438"],
  };
}

function upsertChart(key, canvas, config, updateMode) {
  if (!window.Chart) return;
  const existing = state.charts[key];
  if (!existing) {
    state.charts[key] = new Chart(canvas.getContext("2d"), config);
    return;
  }
  existing.data = config.data;
  existing.options = config.options;
  existing.update(updateMode);
}

function renderCharts(agg, chartMode = "none") {
  const c = getThemeChartColors();
  const basePlugins = {
    legend: {
      position: "top",
      labels: {
        color: c.text,
        boxWidth: 12,
        padding: 12,
        font: { family: "Fira Sans, sans-serif", size: 12 },
      },
    },
    tooltip: {
      backgroundColor: c.tooltipBg,
      titleColor: c.tooltipText,
      bodyColor: c.tooltipText,
      padding: 10,
      cornerRadius: 6,
    },
  };

  // 1. Tasks & Result Breakdown by Shift (Stacked Bar)
  const shiftLabels = agg.byShift.map((s) => s.shift);
  const shiftDatasets = [
    {
      label: "Completed / Submitted",
      data: agg.byShift.map((s) => s.completed),
      backgroundColor: c.tealMid,
      borderRadius: 3,
    },
    {
      label: "Skipped",
      data: agg.byShift.map((s) => s.skipped),
      backgroundColor: c.warning,
      borderRadius: 3,
    },
    {
      label: "Abandoned",
      data: agg.byShift.map((s) => s.abandoned),
      backgroundColor: c.danger,
      borderRadius: 3,
    },
  ];
  if (agg.byShift.some((s) => s.other > 0)) {
    shiftDatasets.push({
      label: "Open / Other",
      data: agg.byShift.map((s) => s.other),
      backgroundColor: c.slate,
      borderRadius: 3,
    });
  }

  upsertChart(
    "shiftResults",
    dom.chartShiftResults,
    {
      type: "bar",
      data: { labels: shiftLabels, datasets: shiftDatasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: basePlugins,
        scales: {
          x: { stacked: true, ticks: { color: c.text }, grid: { display: false } },
          y: {
            stacked: true,
            beginAtZero: true,
            ticks: { color: c.muted },
            grid: { color: c.grid },
            title: { display: true, text: "Tasks", color: c.muted },
          },
        },
      },
    },
    chartMode
  );

  // 2. Time Efficiency by Shift (Stacked Hours + Avg Open For min Line)
  upsertChart(
    "shiftEfficiency",
    dom.chartShiftEfficiency,
    {
      type: "bar",
      data: {
        labels: shiftLabels,
        datasets: [
          {
            type: "bar",
            label: "Interactive Hours",
            data: agg.byShift.map((s) => Number((s.interactiveSec / 3600).toFixed(2))),
            backgroundColor: c.tealCyan,
            stack: "hours",
            yAxisID: "y",
            borderRadius: 3,
          },
          {
            type: "bar",
            label: "Overhead Hours",
            data: agg.byShift.map((s) => Number((s.overheadSec / 3600).toFixed(2))),
            backgroundColor: c.tealDeep,
            stack: "hours",
            yAxisID: "y",
            borderRadius: 3,
          },
          {
            type: "line",
            label: "Avg Open For (min)",
            data: agg.byShift.map((s) =>
              s.openForCount > 0 ? Number((s.openForSum / s.openForCount).toFixed(1)) : 0
            ),
            borderColor: c.warning,
            backgroundColor: c.warning,
            borderWidth: 2.5,
            pointRadius: 4,
            tension: 0.25,
            yAxisID: "y1",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: basePlugins,
        scales: {
          x: { stacked: true, ticks: { color: c.text }, grid: { display: false } },
          y: {
            stacked: true,
            beginAtZero: true,
            position: "left",
            ticks: { color: c.muted },
            grid: { color: c.grid },
            title: { display: true, text: "Hours", color: c.muted },
          },
          y1: {
            beginAtZero: true,
            position: "right",
            ticks: { color: c.warning },
            grid: { drawOnChartArea: false },
            title: { display: true, text: "Avg Open For (min)", color: c.warning },
          },
        },
      },
    },
    chartMode
  );

  // 3. Daily Shift Trend (Volume by Shift + Flagged Overlay)
  const dayLabels = agg.byDay.map((d) => d.label);
  const dailyDatasets = agg.shiftsList.map((shiftName, idx) => ({
    type: "bar",
    label: shiftName,
    data: agg.byDay.map((d) => d.shifts.get(shiftName) || 0),
    backgroundColor: c.accentSeries[idx % c.accentSeries.length],
    stack: "daily",
    yAxisID: "y",
    borderRadius: 2,
  }));
  dailyDatasets.push({
    type: "line",
    label: "Flagged Tasks",
    data: agg.byDay.map((d) => d.flagged),
    borderColor: c.danger,
    backgroundColor: c.danger,
    borderWidth: 2.5,
    pointRadius: 3,
    tension: 0.2,
    yAxisID: "y1",
  });

  upsertChart(
    "dailyTrend",
    dom.chartDailyTrend,
    {
      type: "bar",
      data: { labels: dayLabels, datasets: dailyDatasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: basePlugins,
        scales: {
          x: {
            stacked: true,
            ticks: { color: c.text, maxRotation: 40, autoSkip: true },
            grid: { display: false },
          },
          y: {
            stacked: true,
            beginAtZero: true,
            position: "left",
            ticks: { color: c.muted },
            grid: { color: c.grid },
            title: { display: true, text: "Tasks", color: c.muted },
          },
          y1: {
            beginAtZero: true,
            position: "right",
            ticks: { color: c.danger, precision: 0 },
            grid: { drawOnChartArea: false },
            title: { display: true, text: "Flagged", color: c.danger },
          },
        },
      },
    },
    chartMode
  );

  // 4. Workload Distribution by Queue & Stage (Horizontal Stacked Bar, top 12 queues)
  const topQueues = agg.byQueueStage.slice(0, 12);
  const queueLabels = topQueues.map((q) =>
    q.queue.length > 34 ? q.queue.slice(0, 31) + "…" : q.queue
  );
  const stageDatasets = agg.stagesList.map((stage, idx) => ({
    label: stage,
    data: topQueues.map((q) => q.stages.get(stage) || 0),
    backgroundColor: c.accentSeries[idx % c.accentSeries.length],
    borderRadius: 2,
  }));

  upsertChart(
    "queueStage",
    dom.chartQueueStage,
    {
      type: "bar",
      data: { labels: queueLabels, datasets: stageDatasets },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: basePlugins,
        scales: {
          x: {
            stacked: true,
            beginAtZero: true,
            ticks: { color: c.muted },
            grid: { color: c.grid },
          },
          y: {
            stacked: true,
            ticks: { color: c.text, autoSkip: false, font: { size: 11 } },
            grid: { display: false },
          },
        },
      },
    },
    chartMode
  );

  // 5. Skip & Abandon Reasons Breakdown (Horizontal Bar)
  const reasonLabels =
    agg.reasons.length > 0 ? agg.reasons.map((r) => r.label) : ["No Skip/Abandon Reasons"];
  const reasonData = agg.reasons.length > 0 ? agg.reasons.map((r) => r.count) : [0];
  const reasonColors =
    agg.reasons.length > 0
      ? agg.reasons.map((r) => (r.label.startsWith("Abandon:") ? c.danger : c.warning))
      : [c.slate];

  upsertChart(
    "skipAbandon",
    dom.chartSkipAbandon,
    {
      type: "bar",
      data: {
        labels: reasonLabels,
        datasets: [
          {
            label: "Occurrences",
            data: reasonData,
            backgroundColor: reasonColors,
            borderRadius: 3,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          ...basePlugins,
          legend: { display: false },
        },
        scales: {
          x: {
            beginAtZero: true,
            ticks: { color: c.muted, precision: 0 },
            grid: { color: c.grid },
          },
          y: {
            ticks: { color: c.text, autoSkip: false, font: { size: 11 } },
            grid: { display: false },
          },
        },
      },
    },
    chartMode
  );
}

function sortArray(items, sortState, numericKeys) {
  const { key, dir } = sortState;
  const mult = dir === "asc" ? 1 : -1;
  const isNum = numericKeys.has(key);

  return items.slice().sort((a, b) => {
    const va = a[key];
    const vb = b[key];
    if (isNum) {
      const na = va == null ? -Infinity : Number(va);
      const nb = vb == null ? -Infinity : Number(vb);
      return (na - nb) * mult;
    }
    return String(va || "").localeCompare(String(vb || "")) * mult;
  });
}

function updateSortIndicators(tableName, sortState) {
  const buttons = document.querySelectorAll(`.sort-btn[data-table="${tableName}"]`);
  buttons.forEach((btn) => {
    const th = btn.closest("th");
    const ind = btn.querySelector(".sort-ind");
    if (btn.dataset.key === sortState.key) {
      th.setAttribute("aria-sort", sortState.dir === "asc" ? "ascending" : "descending");
      ind.textContent = sortState.dir === "asc" ? "▲" : "▼";
    } else {
      th.setAttribute("aria-sort", "none");
      ind.textContent = "";
    }
  });
}

function renderLeaderboard(leaderboardRows) {
  const sorted = sortArray(
    leaderboardRows,
    state.leaderboardSort,
    new Set(["tasks", "avgSpl", "avgGulp", "interactivePct", "flaggedPct", "skipsAbandons"])
  );

  dom.leaderboardCount.textContent = `${formatInt(sorted.length)} rows`;
  updateSortIndicators("leaderboard", state.leaderboardSort);

  const tbody = dom.leaderboardBody;
  tbody.textContent = "";

  if (sorted.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 8;
    td.className = "table-placeholder";
    td.textContent = "No agent records for the current filter selection.";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  const frag = document.createDocumentFragment();
  for (let i = 0; i < sorted.length; i++) {
    const row = sorted[i];
    const tr = document.createElement("tr");

    const cells = [
      { text: row.name },
      { text: row.shift },
      { text: formatInt(row.tasks), cls: "num mono" },
      { text: formatDecimal(row.avgSpl, 2), cls: "num mono" },
      { text: formatDuration(row.avgGulp), cls: "num mono" },
      { text: formatPercent(row.interactivePct), cls: "num mono" },
      { text: formatPercent(row.flaggedPct), cls: "num mono" },
      { text: `${formatInt(row.skips)} / ${formatInt(row.abandons)}`, cls: "num mono" },
    ];

    for (const cell of cells) {
      const td = document.createElement("td");
      if (cell.cls) td.className = cell.cls;
      td.textContent = cell.text;
      tr.appendChild(td);
    }
    frag.appendChild(tr);
  }
  tbody.appendChild(frag);
}

function getSearchedTasks() {
  const q = state.tableSearch.trim().toLowerCase();
  if (!q) return state.filteredRows;
  return state.filteredRows.filter((r) => r.searchBlob.includes(q));
}

function renderTaskTable() {
  const searched = getSearchedTasks();
  const sorted = sortArray(
    searched,
    state.taskSort,
    new Set(["openForMin", "gulpSeconds", "spl", "frames", "flagged"])
  );

  updateSortIndicators("tasks", state.taskSort);

  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (state.currentPage > totalPages) state.currentPage = totalPages;
  if (state.currentPage < 1) state.currentPage = 1;

  const startIdx = (state.currentPage - 1) * PAGE_SIZE;
  const endIdx = Math.min(total, startIdx + PAGE_SIZE);
  const pageSlice = sorted.slice(startIdx, endIdx);

  dom.paginationInfo.textContent =
    total > 0
      ? `Showing ${formatInt(startIdx + 1)}–${formatInt(endIdx)} of ${formatInt(total)}`
      : "Showing 0–0 of 0";
  dom.pageIndicator.textContent = `Page ${state.currentPage} / ${totalPages}`;
  dom.pageFirstBtn.disabled = state.currentPage <= 1;
  dom.pagePrevBtn.disabled = state.currentPage <= 1;
  dom.pageNextBtn.disabled = state.currentPage >= totalPages;
  dom.pageLastBtn.disabled = state.currentPage >= totalPages;

  const tbody = dom.taskTableBody;
  tbody.textContent = "";

  if (pageSlice.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 14;
    td.className = "table-placeholder";
    td.textContent = "No tasks found.";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  const frag = document.createDocumentFragment();
  for (let i = 0; i < pageSlice.length; i++) {
    const r = pageSlice[i];
    const tr = document.createElement("tr");

    const appendTextTd = (text, cls = "") => {
      const td = document.createElement("td");
      if (cls) td.className = cls;
      td.textContent = text;
      tr.appendChild(td);
    };

    appendTextTd(r.shiftDay || "—", "mono");
    appendTextTd(r.shift);
    appendTextTd(r.name || "—");
    appendTextTd(r.project);
    appendTextTd(r.queue);
    appendTextTd(r.stage);
    appendTextTd(r.mode);

    const tdResult = document.createElement("td");
    const resBadge = document.createElement("span");
    const bucketClass =
      r.resultBucket === "completed"
        ? "badge-success"
        : r.resultBucket === "skipped"
        ? "badge-warning"
        : r.resultBucket === "abandoned"
        ? "badge-danger"
        : "badge-neutral";
    resBadge.className = `badge ${bucketClass}`;
    resBadge.textContent = r.result;
    tdResult.appendChild(resBadge);
    tr.appendChild(tdResult);

    const tdFlag = document.createElement("td");
    const flagBadge = document.createElement("span");
    flagBadge.className = `badge ${r.flagged ? "badge-danger" : "badge-neutral"}`;
    flagBadge.textContent = r.flagged ? "Flagged" : "No";
    tdFlag.appendChild(flagBadge);
    tr.appendChild(tdFlag);

    appendTextTd(r.openForMin !== null ? formatDecimal(r.openForMin, 1) : "—", "num mono");
    appendTextTd(
      r.gulpTime || (r.gulpSeconds !== null ? formatDuration(r.gulpSeconds) : "—"),
      "num mono"
    );
    appendTextTd(r.spl !== null ? formatDecimal(r.spl, 2) : "—", "num mono");
    appendTextTd(r.frames !== null ? formatInt(r.frames) : "—", "num mono");

    const tdTask = document.createElement("td");
    tdTask.className = "mono";
    if (r.taskUrl && r.taskId) {
      const a = document.createElement("a");
      a.href = r.taskUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.className = "task-link";
      a.textContent = r.taskId;
      tdTask.appendChild(a);
    } else {
      tdTask.textContent = r.taskId || "—";
    }
    tr.appendChild(tdTask);

    frag.appendChild(tr);
  }

  tbody.appendChild(frag);
}

function applyFiltersAndRender({ chartMode = "none" } = {}) {
  const agg = computeFilteredAndAggregated();
  renderFilterSummary(agg.filtered.length);
  renderKpis(agg.kpis);
  renderCharts(agg, chartMode);
  renderLeaderboard(agg.leaderboard);
  renderTaskTable();
}

/* ==========================================================================
   Searchable Name Combobox
   ========================================================================== */
function renderNameComboboxList(queryText) {
  const q = trimStr(queryText).toLowerCase();
  const matches = q
    ? state.availableNames.filter((n) => n.toLowerCase().includes(q))
    : state.availableNames;

  const list = dom.nameComboboxList;
  list.textContent = "";

  const allOpt = document.createElement("li");
  allOpt.className = "combobox-option";
  allOpt.setAttribute("role", "option");
  allOpt.setAttribute("aria-selected", state.filters.name === "" ? "true" : "false");
  allOpt.dataset.value = "";
  allOpt.textContent = "All Agents";
  list.appendChild(allOpt);

  if (matches.length === 0) {
    const empty = document.createElement("li");
    empty.className = "combobox-empty";
    empty.textContent = "No matching agent names";
    list.appendChild(empty);
  } else {
    const cap = Math.min(matches.length, 150);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < cap; i++) {
      const name = matches[i];
      const li = document.createElement("li");
      li.className = "combobox-option";
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", state.filters.name === name ? "true" : "false");
      li.dataset.value = name;
      li.textContent = name;
      frag.appendChild(li);
    }
    list.appendChild(frag);
  }
}

function openNameCombobox() {
  renderNameComboboxList(
    dom.filterNameInput.value === state.filters.name ? "" : dom.filterNameInput.value
  );
  dom.nameComboboxList.classList.remove("hidden");
  dom.filterNameInput.setAttribute("aria-expanded", "true");
}

function closeNameCombobox() {
  dom.nameComboboxList.classList.add("hidden");
  dom.filterNameInput.setAttribute("aria-expanded", "false");
  dom.filterNameInput.value = state.filters.name;
}

function selectAgentName(name) {
  state.filters.name = name;
  dom.filterNameInput.value = name;
  dom.clearNameBtn.classList.toggle("hidden", !name);
  closeNameCombobox();
  state.currentPage = 1;
  applyFiltersAndRender({ chartMode: "none" });
}

/* ==========================================================================
   CSV Export (RFC-4180, Excluding National ID for Privacy)
   ========================================================================== */
function csvEscape(val) {
  const s = val == null ? "" : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function exportFilteredCsv() {
  const rowsToExport = getSearchedTasks();
  if (rowsToExport.length === 0) {
    showToast("No filtered rows to export.", "warn");
    return;
  }

  const lines = [EXPORT_COLUMNS.map(csvEscape).join(",")];
  for (let i = 0; i < rowsToExport.length; i++) {
    const raw = rowsToExport[i].raw;
    const rowValues = EXPORT_COLUMNS.map((col) => csvEscape(raw[col] ?? ""));
    lines.push(rowValues.join(","));
  }

  const csvContent = "\uFEFF" + lines.join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const a = document.createElement("a");
  a.href = url;
  a.download = `meeg-operations-filtered-${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  showToast(`Exported ${formatInt(rowsToExport.length)} filtered rows to CSV.`, "success");
}

/* ==========================================================================
   Toast Notifications
   ========================================================================== */
function showToast(message, variant = "info") {
  const toast = document.createElement("div");
  toast.className = `toast toast-${variant}`;

  const text = document.createElement("span");
  text.textContent = message;

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "toast-close";
  closeBtn.setAttribute("aria-label", "Dismiss notification");
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", () => toast.remove());

  toast.appendChild(text);
  toast.appendChild(closeBtn);
  dom.toastRegion.appendChild(toast);

  setTimeout(() => {
    if (toast.isConnected) toast.remove();
  }, 4500);
}

/* ==========================================================================
   Reset & Theme Controls
   ========================================================================== */
function resetAllFilters() {
  state.filters = {
    dateStart: "",
    dateEnd: "",
    shift: "",
    project: "",
    queue: "",
    stage: "",
    mode: "",
    result: "",
    flagged: "",
    name: "",
  };
  state.tableSearch = "";
  state.currentPage = 1;

  dom.filterDateStart.value = "";
  dom.filterDateEnd.value = "";
  dom.filterShift.value = "";
  dom.filterProject.value = "";
  dom.filterQueue.value = "";
  dom.filterStage.value = "";
  dom.filterMode.value = "";
  dom.filterResult.value = "";
  dom.filterFlagged.value = "";
  dom.filterNameInput.value = "";
  dom.clearNameBtn.classList.add("hidden");
  dom.tableSearchInput.value = "";

  applyFiltersAndRender({ chartMode: "none" });
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch (_) {}

  if (state.hasLoadedOnce) {
    const agg = computeFilteredAndAggregated();
    renderCharts(agg, "none");
  }
}

/* ==========================================================================
   Event Wiring & Initialization
   ========================================================================== */
function bindEvents() {
  dom.refreshNowBtn.addEventListener("click", () => {
    syncData({ silent: true, source: "manual" });
  });

  dom.errorRetryBtn.addEventListener("click", () => {
    syncData({ silent: false, source: "manual" });
  });

  dom.autoRefreshToggle.addEventListener("click", () => {
    state.autoRefreshEnabled = !state.autoRefreshEnabled;
    dom.autoRefreshToggle.setAttribute("aria-pressed", String(state.autoRefreshEnabled));
    dom.autoRefreshLabel.textContent = state.autoRefreshEnabled ? "Auto: On" : "Auto: Off";
    if (state.autoRefreshEnabled) {
      state.nextRefreshAt = Date.now() + REFRESH_INTERVAL_MS;
      setSyncVisual("live", "Live");
    } else {
      setSyncVisual("paused", "Auto-refresh paused");
    }
    updateCountdownDisplay();
  });

  dom.themeToggleBtn.addEventListener("click", toggleTheme);
  document.addEventListener("visibilitychange", handleVisibilityChange);

  const filterBindings = [
    [dom.filterDateStart, "dateStart", "change"],
    [dom.filterDateEnd, "dateEnd", "change"],
    [dom.filterShift, "shift", "change"],
    [dom.filterProject, "project", "change"],
    [dom.filterQueue, "queue", "change"],
    [dom.filterStage, "stage", "change"],
    [dom.filterMode, "mode", "change"],
    [dom.filterResult, "result", "change"],
    [dom.filterFlagged, "flagged", "change"],
  ];

  for (const [el, key, evt] of filterBindings) {
    el.addEventListener(evt, () => {
      state.filters[key] = el.value;
      state.currentPage = 1;
      applyFiltersAndRender({ chartMode: "none" });
    });
  }

  const debouncedNameSearch = debounce(() => {
    renderNameComboboxList(dom.filterNameInput.value);
    dom.nameComboboxList.classList.remove("hidden");
    dom.filterNameInput.setAttribute("aria-expanded", "true");
  }, 140);

  dom.filterNameInput.addEventListener("focus", openNameCombobox);
  dom.filterNameInput.addEventListener("input", debouncedNameSearch);
  dom.filterNameInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeNameCombobox();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const firstMatch = dom.nameComboboxList.querySelector(
        ".combobox-option[data-value]:not([data-value=''])"
      );
      if (dom.filterNameInput.value.trim() === "") {
        selectAgentName("");
      } else if (firstMatch) {
        selectAgentName(firstMatch.dataset.value);
      }
    }
  });

  dom.nameComboboxList.addEventListener("mousedown", (e) => {
    const opt = e.target.closest(".combobox-option");
    if (!opt) return;
    e.preventDefault();
    selectAgentName(opt.dataset.value || "");
  });

  dom.clearNameBtn.addEventListener("click", () => selectAgentName(""));

  document.addEventListener("click", (e) => {
    if (!e.target.closest("#nameCombobox")) {
      closeNameCombobox();
    }
  });

  dom.resetFiltersBtn.addEventListener("click", resetAllFilters);
  dom.emptyResetBtn.addEventListener("click", resetAllFilters);

  const debouncedTableSearch = debounce(() => {
    state.tableSearch = dom.tableSearchInput.value;
    state.currentPage = 1;
    renderFilterSummary(state.filteredRows.length);
    renderTaskTable();
  }, 180);

  dom.tableSearchInput.addEventListener("input", debouncedTableSearch);

  dom.exportCsvBtn.addEventListener("click", exportFilteredCsv);

  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".sort-btn");
    if (!btn) return;
    const table = btn.dataset.table;
    const key = btn.dataset.key;
    if (table === "leaderboard") {
      if (state.leaderboardSort.key === key) {
        state.leaderboardSort.dir = state.leaderboardSort.dir === "asc" ? "desc" : "asc";
      } else {
        state.leaderboardSort = { key, dir: "desc" };
      }
      renderLeaderboard(computeFilteredAndAggregated().leaderboard);
    } else if (table === "tasks") {
      if (state.taskSort.key === key) {
        state.taskSort.dir = state.taskSort.dir === "asc" ? "desc" : "asc";
      } else {
        state.taskSort = { key, dir: "desc" };
      }
      state.currentPage = 1;
      renderTaskTable();
    }
  });

  dom.pageFirstBtn.addEventListener("click", () => {
    state.currentPage = 1;
    renderTaskTable();
  });
  dom.pagePrevBtn.addEventListener("click", () => {
    state.currentPage = Math.max(1, state.currentPage - 1);
    renderTaskTable();
  });
  dom.pageNextBtn.addEventListener("click", () => {
    state.currentPage++;
    renderTaskTable();
  });
  dom.pageLastBtn.addEventListener("click", () => {
    const totalPages = Math.max(1, Math.ceil(getSearchedTasks().length / PAGE_SIZE));
    state.currentPage = totalPages;
    renderTaskTable();
  });
}

document.addEventListener("DOMContentLoaded", () => {
  cacheDom();
  bindEvents();
  startCountdownLoop();
  syncData({ silent: false, source: "initial" });
});