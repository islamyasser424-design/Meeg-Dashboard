"use strict";

/* ==========================================================================
   Top-Level Configuration Constants
   ========================================================================== */
const PRIMARY_CSV_URL =
  "https://docs.google.com/spreadsheets/d/1hbwEYiyNTAP_Ckf662N0bO7Aauh_HDNmPMPIAIvQ3LE/gviz/tq?tqx=out:csv";
const FALLBACK_CSV_URL =
  "https://docs.google.com/spreadsheets/d/1hbwEYiyNTAP_Ckf662N0bO7Aauh_HDNmPMPIAIvQ3LE/export?format=csv";
// Default points to the live data tab (2026-12-22); override via ?gid=... or edit here
const SHEET_GID = new URLSearchParams(window.location.search).get("gid") || "487132068";

// Certificate Google Sheet (2 tabs: Lane Line gid=0, Lidar QA gid=296270349)
// Uses /export?format=csv as primary so active Google Sheet UI filters never hide certified rows
const CERT_LANE_LINE_PRIMARY_URL =
  "https://docs.google.com/spreadsheets/d/1xzHyNhwf9nyd_z13TS46jcTVavlH5HcDoF9LoYevVGk/export?format=csv&gid=0";
const CERT_LANE_LINE_FALLBACK_URL =
  "https://docs.google.com/spreadsheets/d/1xzHyNhwf9nyd_z13TS46jcTVavlH5HcDoF9LoYevVGk/gviz/tq?tqx=out:csv&gid=0";
const CERT_LIDAR_QA_PRIMARY_URL =
  "https://docs.google.com/spreadsheets/d/1xzHyNhwf9nyd_z13TS46jcTVavlH5HcDoF9LoYevVGk/export?format=csv&gid=296270349";
const CERT_LIDAR_QA_FALLBACK_URL =
  "https://docs.google.com/spreadsheets/d/1xzHyNhwf9nyd_z13TS46jcTVavlH5HcDoF9LoYevVGk/gviz/tq?tqx=out:csv&gid=296270349";

const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 20000;
const PAGE_SIZE = 50;
const THEME_STORAGE_KEY = "meeg_ops_theme";

// Training Queues: Excluded from ALL production calculations; flagged in Warning Training if Submitted
const TRAINING_QUEUES = new Set([
  "gs_sc3_full_scene_mapless_3d_only",
  "gs_sc3_full_scene_mapless_lanes_3d_em4",
  "multi_frame_lidar_box_primary",
  "single_frame_partial_scene_ous_v2",
]);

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
  activePage: "overview",
  rawRows: [],
  filteredRows: [],
  certs: {
    loaded: false,
    laneLineFP: new Set(),
    laneLineQA: new Set(),
    lidarQA: new Set(),
  },
  payloadFingerprint: "",
  lastSyncAt: 0,
  nextRefreshAt: 0,
  autoRefreshEnabled: true,
  isFetching: false,
  hasLoadedOnce: false,
  countdownTimerId: null,
  filters: {
    openedStart: "",
    openedEnd: "",
    timeStart: "",
    timeEnd: "",
    shiftWindow: "",
    shiftDay: "",
    shift: "",
    room: "",
    project: "",
    queue: "",
    stage: "",
    mode: "",
    result: "",
    flagged: "",
    name: "",
    reason: "",
  },
  availableNames: [],
  tableSearch: "",
  taskSort: { key: "opened", dir: "desc" },
  leaderboardSort: { key: "tasks", dir: "desc" },
  currentPage: 1,
  // Not Certified page state
  ncCategoryFilter: "",
  ncSearch: "",
  ncAgentSort: { key: "tasks", dir: "desc" },
  ncTaskSort: { key: "opened", dir: "desc" },
  ncCurrentPage: 1,
  // Abandon Audit page state
  abSearch: "",
  abAgentSort: { key: "abandons", dir: "desc" },
  abTaskSort: { key: "opened", dir: "desc" },
  abCurrentPage: 1,
  // Deleted Objects page state
  delMin: null,
  delMax: null,
  delPreset: "all",
  delAgentSearch: "",
  delTaskSearch: "",
  delAgentSort: { key: "totalDeleted", dir: "desc" },
  delTaskSort: { key: "deleted", dir: "desc" },
  delCurrentPage: 1,
  // Warning Training page state
  wtSearch: "",
  wtAgentSort: { key: "submittedCount", dir: "desc" },
  wtTaskSort: { key: "opened", dir: "desc" },
  wtCurrentPage: 1,
  // Idle Time page state
  idleScope: "open", // "open" | "all"
  idleSignal: "all", // "all" | "stuck" | "overhead" | "low-output"
  idleMinMin: 30,
  idleAgentSearch: "",
  idleTaskSearch: "",
  idleAgentSort: { key: "totalGulpMin", dir: "desc" },
  idleTaskSort: { key: "gulpMin", dir: "desc" },
  idleCurrentPage: 1,
  // Over Shift page state
  osType: "all", // "all" | "late-submit" | "new-task"
  osGraceMin: 5,
  osAgentSearch: "",
  osTaskSearch: "",
  osAgentSort: { key: "maxOverMin", dir: "desc" },
  osTaskSort: { key: "overMin", dir: "desc" },
  osCurrentPage: 1,
  // Overview Command Matrix state
  ovActionMode: "submitted", // "submitted" | "skipped" | "total"
  ovMatrixMode: "labelers", // "labelers" | "count" | "avg" 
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
    "navOverviewBtn",
    "navNotCertBtn",
    "navNotCertBadge",
    "pageOverview",
    "pageNotCertified",
    "errorBanner",
    "errorBannerTitle",
    "errorBannerMessage",
    "errorRetryBtn",
    "emptyBanner",
    "emptyResetBtn",
    "activeFilterBadge",
    "rowCountSummary",
    "resetFiltersBtn",
    "filterOpenedStart",
    "filterOpenedEnd",
    "filterTimeStart",
    "filterTimeEnd",
    "filterShiftDay",
    "filterShift",
    "filterRoom",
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
    // Not Certified DOM
    "ncTotalTasks",
    "ncRateSub",
    "ncUniqueAgents",
    "ncAgentSub",
    "ncTrackTop",
    "ncTrackBreakdown",
    "certSyncTag",
    "ncRosterTotal",
    "ncRosterBreakdown",
    "ncPillAll",
    "ncPillLLQA",
    "ncPillLLFP",
    "ncPillLidarQA",
    "ncAgentBody",
    "ncSearchInput",
    "exportNcCsvBtn",
    "ncTaskBody",
    "ncPaginationInfo",
    "ncPageFirstBtn",
    "ncPagePrevBtn",
    "ncPageIndicator",
    "ncPageNextBtn",
    "ncPageLastBtn",
    "navAbandonBtn",
    "navAbandonBadge",
    "navDeletedBtn",
    "navDeletedBadge",
    "presetTodayBtn",
    "presetYesterdayBtn",
    "presetAllDatesBtn",
    "pageAbandonAudit",
    "abUnauthorizedCount",
    "abUnauthorizedRate",
    "abUniqueAgents",
    "abAgentSub",
    "abExcusedCount",
    "abExcusedSub",
    "abTopReason",
    "abTopReasonSub",
    "abAgentCountBadge",
    "abAgentTable",
    "abAgentBody",
    "abSearchInput",
    "exportAbCsvBtn",
    "abTaskTable",
    "abTaskBody",
    "abPaginationInfo",
    "abPageFirstBtn",
    "abPagePrevBtn",
    "abPageIndicator",
    "abPageNextBtn",
    "abPageLastBtn",
    "pageDeletedObjects",
    "delTotalObjects",
    "delTotalSub",
    "delTasksWithDeletes",
    "delTasksSub",
    "delAgentsCount",
    "delAgentsSub",
    "delAvgPerTask",
    "delMaxSingleSub",
    "delAgentSearchInput",
    "exportDelAgentsCsvBtn",
    "delMinInput",
    "delMaxInput",
    "delAgentTable",
    "delAgentBody",
    "delTaskSearchInput",
    "exportDelTasksCsvBtn",
    "delTaskTable",
    "delTaskBody",
    "delPaginationInfo",
    "delPageFirstBtn",
    "delPagePrevBtn",
    "delPageIndicator",
    "delPageNextBtn",
    "delPageLastBtn",
    "navTrainingBtn",
    "navTrainingBadge",
    "pageWarningTraining",
    "wtSubmittedCount",
    "wtSubmittedSub",
    "wtUniqueAgents",
    "wtAgentSub",
    "wtTotalExcluded",
    "wtExcludedSub",
    "wtQueuesCount",
    "wtQueuesSub",
    "wtAgentCountBadge",
    "wtAgentTable",
    "wtAgentBody",
    "wtSearchInput",
    "exportWtCsvBtn",
    "wtTaskTable",
    "wtTaskBody",
    "wtPaginationInfo",
    "wtPageFirstBtn",
    "wtPagePrevBtn",
    "wtPageIndicator",
    "wtPageNextBtn",
    "wtPageLastBtn",
    "navIdleBtn",
    "navIdleBadge",
    "pageIdleTime",
    "idleFlaggedCount",
    "idleFlaggedSub",
    "idleUniqueAgents",
    "idleAgentsSub",
    "idleTotalOvhHours",
    "idleAvgOvhSub",
    "idleMaxGulpMin",
    "idleMaxGulpSub",
    "idleAgentSearchInput",
    "exportIdleAgentsCsvBtn",
    "idleMinInput",
    "idleAgentTable",
    "idleAgentBody",
    "idleTaskSearchInput",
    "exportIdleTasksCsvBtn",
    "idleTaskTable",
    "idleTaskBody",
    "idlePaginationInfo",
    "idlePageFirstBtn",
    "idlePagePrevBtn",
    "idlePageIndicator",
    "idlePageNextBtn",
    "idlePageLastBtn",
    "navOverShiftBtn",
    "navOverShiftBadge",
    "pageOverShift",
    "osTotalCount",
    "osTotalSub",
    "osUniqueAgents",
    "osTypeSub",
    "osTotalHours",
    "osAvgOverSub",
    "osRuleValue",
    "osRuleSub",
    "osAgentSearchInput",
    "exportOsAgentsCsvBtn",
    "osAgentTable",
    "osAgentBody",
    "osTaskSearchInput",
    "exportOsTasksCsvBtn",
    "osTaskTable",
    "osTaskBody",
    "osPaginationInfo",
    "osPageFirstBtn",
    "osPagePrevBtn",
    "osPageIndicator",
    "osPageNextBtn",
    "osPageLastBtn",
    "tkLaneFpAgents",
    "tkLaneFpCount",
    "tkLaneFpAvg",
    "tkLaneQaAgents",
    "tkLaneQaCount",
    "tkLaneQaAvg",
    "tkLidarFpAgents",
    "tkLidarFpCount",
    "tkLidarFpAvg",
    "tkLidarQaAgents",
    "tkLidarQaCount",
    "tkLidarQaAvg",
    "tkTotalAgents",
    "tkTotalCount",
    "tkTotalAvg",
    "byShiftMatrixSub",
    "byShiftMatrixBody",
    "byUnitMatrixSub",
    "byUnitMatrixBody",
    "laneQueuesBadge",
    "laneQueuesBody",
    "lidarQueuesBadge",
    "lidarQueuesBody",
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

function normalizeYubiKey(val) {
  return trimStr(val).toLowerCase();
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

function parseDateToISO(raw) {
  const s = trimStr(raw);
  if (!s) return "";
  // Handles "2026-12-23" and "2026-12-23 3:05:02 AM"
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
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
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
      dt.getDate()
    ).padStart(2, "0")}`;
  }
  return "";
}

const CANONICAL_ROOMS = ["102", "103", "104", "105", "106", "107", "108", "Floor 4", "ME-MONTAZAH", "ME-WLA"];

function normalizeRoomFromPC(pc) {
  const s = trimStr(pc).toUpperCase();
  if (!s) return "Other";
  if (s.includes("MONT") || s.includes("MOUNT")) return "ME-MONTAZAH";
  if (s.includes("WLA")) return "ME-WLA";
  // ME-N3 (e.g., ME-N3-111) -> Floor 4
  if (/(?:^|[-_\s])N-?3(?:$|[-_\s])/.test(s)) return "Floor 4";
  const m3 = s.match(/(?:^|[-_\sCN])(10[2-8])(?:$|[-_\s])/);
  if (m3) return m3[1];
  const m1 = s.match(/(?:^|[-_\s])[CN]-?([2-8])(?:$|[-_\s])/);
  if (m1) return `10${m1[1]}`;
  return "Other";
}

function parseSheetDateTime(str) {
  const s = trimStr(str);
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?$/i);
  if (m) {
    let yr = +m[1], mo = +m[2] - 1, dy = +m[3], hr = +m[4], mn = +m[5], sc = +(m[6] || 0);
    const ap = (m[7] || "").toUpperCase();
    if (ap === "PM" && hr < 12) hr += 12;
    if (ap === "AM" && hr === 12) hr = 0;
    return new Date(yr, mo, dy, hr, mn, sc);
  }
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?$/i);
  if (m) {
    let mo = +m[1] - 1, dy = +m[2], yr = +m[3], hr = +m[4], mn = +m[5], sc = +(m[6] || 0);
    const ap = (m[7] || "").toUpperCase();
    if (ap === "PM" && hr < 12) hr += 12;
    if (ap === "AM" && hr === 12) hr = 0;
    return new Date(yr, mo, dy, hr, mn, sc);
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function deriveStage(tool, rawStage) {
  const t = trimStr(tool).toLowerCase();
  if (t === "sellivandar2d") return "LIDAR FP";
  if (t === "sellivandarqa") return "LIDAR QA";
  if (t === "sellmapping") return "Lane Line FP";
  if (t === "sellmappingqa") return "Lane Line QA";
  return trimStr(rawStage) || trimStr(tool) || "Unspecified";
}

function getLocalIsoDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function syncDatePresetChips() {
  const today = getLocalIsoDate(0);
  const yesterday = getLocalIsoDate(-1);
  const s = state.filters.openedStart;
  const e = state.filters.openedEnd;
  const isAll = !s && !e;
  const isToday = s === today && e === today;
  const isYesterday = s === yesterday && e === yesterday;

  if (dom.presetTodayBtn) dom.presetTodayBtn.classList.toggle("active", isToday);
  if (dom.presetYesterdayBtn) dom.presetYesterdayBtn.classList.toggle("active", isYesterday);
  if (dom.presetAllDatesBtn) dom.presetAllDatesBtn.classList.toggle("active", isAll);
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
function buildFetchUrl(baseUrl, gidOverride = "") {
  const sep = baseUrl.includes("?") ? "&" : "?";
  const gidParam = gidOverride && !baseUrl.includes("gid=")
    ? `gid=${encodeURIComponent(gidOverride)}&`
    : "";
  return `${baseUrl}${sep}${gidParam}_t=${Date.now()}`;
}

async function fetchCsvText(baseUrl, gidOverride = "") {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const url = buildFetchUrl(baseUrl, gidOverride);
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

async function fetchWithFallback(primaryUrl, fallbackUrl, gidOverride = "") {
  try {
    return await fetchCsvText(primaryUrl, gidOverride);
  } catch (primaryErr) {
    try {
      return await fetchCsvText(fallbackUrl, gidOverride);
    } catch (fallbackErr) {
      throw new Error(
        `Primary failed (${primaryErr.message}); Fallback failed (${fallbackErr.message})`
      );
    }
  }
}

/* ==========================================================================
   Certificate Sheet Parsing & Compliance Rules
   ========================================================================== */
function parseCertificateSheets(laneLineCsv, lidarQaCsv) {
  const laneLineFP = new Set();
  const laneLineQA = new Set();
  const lidarQA = new Set();

  if (laneLineCsv) {
    const parsedLL = Papa.parse(laneLineCsv, { header: false, skipEmptyLines: "greedy" });
    for (let i = 0; i < parsedLL.data.length; i++) {
      const row = parsedLL.data[i];
      if (!Array.isArray(row) || row.length === 0) continue;
      const yubi = normalizeYubiKey(row[0]);
      if (!yubi || yubi === "labelers" || yubi === "yubikey") continue;
      laneLineFP.add(yubi);
      const colG = trimStr(row[6]).toLowerCase();
      if (colG === "qa" || colG === "new qa") {
        laneLineQA.add(yubi);
      }
    }
  }

  if (lidarQaCsv) {
    const parsedLidar = Papa.parse(lidarQaCsv, { header: false, skipEmptyLines: "greedy" });
    for (let i = 0; i < parsedLidar.data.length; i++) {
      const row = parsedLidar.data[i];
      if (!Array.isArray(row) || row.length === 0) continue;
      const yubi = normalizeYubiKey(row[0]);
      if (!yubi || yubi === "yubikey" || yubi === "labelers") continue;
      lidarQA.add(yubi);
    }
  }

  return {
    loaded: Boolean(laneLineCsv || lidarQaCsv),
    laneLineFP,
    laneLineQA,
    lidarQA,
  };
}

/**
 * Classifies a row's certification requirement and checks compliance.
 * Only audits non-View modes (anything that does NOT contain "view").
 */
function evaluateCertification(row, certs, { includeView = false } = {}) {
  // Exclude any View mode for Not Certified audit ("Viewing (other)", "Viewing (submitted)", etc.)
  if (!includeView && row.modeLower.includes("view")) {
    return { audited: false, violation: false, category: "", reason: "" };
  }

  const toolLower = row.toolLower;
  const stageLower = row.stageLower;
  const yubi = row.yubiKeyLower;

  let category = "";
  if (
    toolLower === "sellmappingqa" ||
    stageLower === "lane line qa" ||
    (toolLower.includes("mapping") && stageLower.includes("qa"))
  ) {
    category = "Lane Line QA";
  } else if (
    toolLower === "sellmapping" ||
    stageLower === "lane line fp" ||
    (toolLower.includes("mapping") && !stageLower.includes("qa"))
  ) {
    category = "Lane Line FP";
  } else if (
    toolLower === "sellivandarqa" ||
    stageLower === "lidar qa" ||
    (toolLower.includes("ivandar") && stageLower.includes("qa"))
  ) {
    category = "LiDAR QA";
  }

  if (!category) {
    return { audited: false, violation: false, category: "", reason: "" };
  }

  if (!certs.loaded) {
    return { audited: true, violation: false, category, reason: "" };
  }

  if (!yubi) {
    return {
      audited: true,
      violation: true,
      category,
      reason: "Missing YubiKey",
    };
  }

  if (category === "Lane Line QA") {
    if (certs.laneLineQA.has(yubi)) {
      return { audited: true, violation: false, category, reason: "" };
    }
    const reason = certs.laneLineFP.has(yubi)
      ? "Lane Line FP Only (Not QA / New QA)"
      : "Not in Lane Line Certificate Sheet";
    return { audited: true, violation: true, category, reason };
  }

  if (category === "Lane Line FP") {
    // Both FP-only and QA/New QA agents in Lane Line tab are allowed on Lane Line FP
    if (certs.laneLineFP.has(yubi) || certs.laneLineQA.has(yubi)) {
      return { audited: true, violation: false, category, reason: "" };
    }
    return {
      audited: true,
      violation: true,
      category,
      reason: "Not in Lane Line Certificate Sheet",
    };
  }

  if (category === "LiDAR QA") {
    if (certs.lidarQA.has(yubi)) {
      return { audited: true, violation: false, category, reason: "" };
    }
    return {
      audited: true,
      violation: true,
      category,
      reason: "Not in LiDAR QA Certificate Sheet",
    };
  }

  return { audited: false, violation: false, category: "", reason: "" };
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
    const opened = trimStr(raw["Opened"]);
    const name = trimStr(raw["Name"]);
    const taskId = trimStr(raw["Task ID"]);
    const shift = trimStr(raw["Shift"]);
    if (!shiftDay && !opened && !name && !taskId && !shift) continue;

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
    const tool = trimStr(raw["Tool"]);
    const stage = deriveStage(tool, raw["Stage"]);
    const mode = trimStr(raw["Mode"]) || "Unspecified";
    const yubiKey = trimStr(raw["YubiKey"]);
    const initialObjects = parseNullableNumber(raw["Initial Objects"]);
    const finalObjects = parseNullableNumber(raw["Final Objects"]);
    const abandonNote = trimStr(raw["Abandon Note"]);

    rows.push({
      raw,
      opened,
      openedDateISO: parseDateToISO(opened),
      openedDt: parseSheetDateTime(opened),
      closed: trimStr(raw["Closed"]),
      closedDt: parseSheetDateTime(raw["Closed"]),
      pc: trimStr(raw["PC"]),
      room: normalizeRoomFromPC(raw["PC"]),
      effectiveShift: (() => {
        const sh = shift || "Unspecified";
        const oDt = parseSheetDateTime(opened);
        const cDt = parseSheetDateTime(trimStr(raw["Closed"]));
        const rm = normalizeRoomFromPC(raw["PC"]);
        if (!mode.toLowerCase().includes("view") && oDt) {
          const sched = getRoomShiftEnd(sh, rm, oDt);
          if (sched) {
            const endMs = sched.endDt.getTime();
            const graceMs = 5 * 60000;
            if (classifyResult(result) === "completed" && cDt && cDt.getTime() > endMs + graceMs) {
              return "Over Shift";
            }
            if (oDt.getTime() > endMs + graceMs) {
              return "Over Shift";
            }
          }
        }
        return sh;
      })(),
      shiftDay,
      shiftDayISO: parseDateToISO(shiftDay),
      name,
      nationalId: trimStr(raw["National ID"]),
      yubiKey,
      yubiKeyLower: normalizeYubiKey(yubiKey),
      tool,
      toolLower: tool.toLowerCase(),
      shift: shift || "Unspecified",
      project: trimStr(raw["Project"]) || "Unspecified",
      queue: trimStr(raw["Queue"]) || "Unspecified",
      isTraining: TRAINING_QUEUES.has(trimStr(raw["Queue"]).toLowerCase()),
      stage,
      stageLower: stage.toLowerCase(),
      mode,
      modeLower: mode.toLowerCase(),
      result: result || "Unspecified",
      resultBucket: classifyResult(result),
      flagged,
      openForMin,
      gulpTime: trimStr(raw["Gulp Time"]),
      gulpSeconds,
      interactiveSeconds,
      overheadSeconds,
      spl,
      initialObjects,
      finalObjects,
      objectsCreated,
      deleted,
      attributeEdits,
      geometryEdits,
      frames,
      taskId,
      taskUrl: sanitizeHttpUrl(raw["Task URL"]),
      skipReason: trimStr(raw["Skip Reason"]),
      abandonReason: trimStr(raw["Abandon Reason"]),
      abandonNote,
      searchBlob: `${opened} ${shiftDay} ${shift} ${name} ${yubiKey} ${tool} ${raw["Project"] || ""} ${raw["Queue"] || ""} ${stage} ${mode} ${result} ${taskId} ${trimStr(raw["Abandon Reason"])} ${abandonNote}`.toLowerCase(),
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
    setSyncVisual("loading", "Loading live sheets…");
  } else if (source === "manual") {
    setSyncVisual("loading", "Refreshing…");
  }

  try {
    // Fetch main operations CSV + both certificate tabs concurrently
    const [mainCsv, certLLResult, certLidarResult] = await Promise.all([
      fetchWithFallback(PRIMARY_CSV_URL, FALLBACK_CSV_URL, SHEET_GID),
      fetchWithFallback(CERT_LANE_LINE_PRIMARY_URL, CERT_LANE_LINE_FALLBACK_URL).catch((e) => {
        console.warn("[MEEG Dashboard] Lane Line cert fetch warning:", e);
        return null;
      }),
      fetchWithFallback(CERT_LIDAR_QA_PRIMARY_URL, CERT_LIDAR_QA_FALLBACK_URL).catch((e) => {
        console.warn("[MEEG Dashboard] LiDAR QA cert fetch warning:", e);
        return null;
      }),
    ]);

    const combinedFingerprint = hashPayload(
      `${mainCsv}||${certLLResult || ""}||${certLidarResult || ""}`
    );
    const now = Date.now();
    state.lastSyncAt = now;
    state.nextRefreshAt = now + REFRESH_INTERVAL_MS;
    dom.lastUpdatedValue.textContent = formatClockTime(now);
    updateCountdownDisplay();

    const changed = combinedFingerprint !== state.payloadFingerprint;
    if (changed || !state.hasLoadedOnce) {
      const scrollX = window.scrollX;
      const scrollY = window.scrollY;

      state.payloadFingerprint = combinedFingerprint;
      state.rawRows = parseCsvRows(mainCsv);
      if (certLLResult !== null || certLidarResult !== null) {
        state.certs = parseCertificateSheets(certLLResult, certLidarResult);
      }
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
        showToast("Dashboard & certificate roster updated with fresh data.", "success");
      }
    } else if (source === "manual") {
      showToast("Data is already up to date (no changes detected).", "info");
    }

    if (!state.certs.loaded) {
      dom.certSyncTag.textContent = "Cert Unavailable";
      dom.certSyncTag.className = "kpi-tag kpi-tag-warn";
    } else {
      dom.certSyncTag.textContent = "Synced";
      dom.certSyncTag.className = "kpi-tag kpi-tag-success";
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
  const shiftDays = new Set();
  const shifts = new Set();
  const projects = new Set();
  const queues = new Set();
  const stages = new Set();
  const modes = new Set();
  const results = new Set();
  const names = new Set();

  for (let i = 0; i < state.rawRows.length; i++) {
    const r = state.rawRows[i];
    if (r.shiftDay) shiftDays.add(r.shiftDay);
    if (r.shift) shifts.add(r.shift);
    if (r.project) projects.add(r.project);
    if (r.queue && !r.isTraining) queues.add(r.queue);
    if (r.stage) stages.add(r.stage);
    if (r.mode) modes.add(r.mode);
    if (r.result) results.add(r.result);
    if (r.name) names.add(r.name);
  }

  populateSelectPreservingValue(
    dom.filterShiftDay,
    shiftDays,
    state.filters.shiftDay,
    "All Shift Days"
  );
  shifts.add("Over Shift");
  populateSelectPreservingValue(dom.filterShift, shifts, state.filters.shift, "All Shifts");
  const roomsPresent = new Set(state.rawRows.filter((r) => !r.isTraining).map((r) => r.room));
  const orderedRooms = CANONICAL_ROOMS.filter((rm) => roomsPresent.has(rm));
  if (roomsPresent.has("Other")) orderedRooms.push("Other");
  populateSelectPreservingValue(dom.filterRoom, orderedRooms, state.filters.room, "All Rooms");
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
  if (f.openedStart || f.openedEnd) count++;
  if (f.shiftDay) count++;
  if (f.shift) count++;
  if (f.project) count++;
  if (f.queue) count++;
  if (f.stage) count++;
  if (f.mode) count++;
  if (f.result) count++;
  if (f.flagged) count++;
  if (f.name) count++;
  if (f.reason) count++;
  return count;
}

function getFilterCacheKey() {
  return JSON.stringify(state.filters) + "|" + state.payloadFingerprint;
}

/* ==========================================================================
   Memoized Single-Pass Filtering, Analytics & Compliance Aggregation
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

  // Not Certified audit accumulators
  let ncAuditedCount = 0;
  const ncTasks = [];
  const ncUniqueYubis = new Set();
  const ncByCategory = { "Lane Line QA": 0, "Lane Line FP": 0, "LiDAR QA": 0 };
  const ncAgentMap = new Map();

  // Abandon Audit accumulators
  let abTotalAbandons = 0;
  let abExcusedCount = 0;
  const abUnauthorizedTasks = [];
  const abAgentMap = new Map();
  const abReasonCounts = new Map();
  const agentTotalTasksMap = new Map();

  // Deleted Objects accumulators (LIDAR FP only)
  let delLidarFpTasksCount = 0;
  let delTotalObjects = 0;
  let delTasksWithDeletesCount = 0;
  let delMaxSingleTask = 0;
  const delTasksList = [];
  const delAgentMap = new Map();

  // Warning Training accumulators (excluded from ALL production metrics)
  let wtTotalExcluded = 0;
  const wtSubmittedTasks = [];
  const wtAgentMap = new Map();

  for (let i = 0; i < state.rawRows.length; i++) {
    const r = state.rawRows[i];

    // Primary Date & Time-Window Filter: Opened Date + optional From/To Time
    if (f.openedStart || f.openedEnd) {
      if (f.timeStart || f.timeEnd) {
        if (!r.openedDt) continue;
        if (f.openedStart) {
          const sDt = new Date(`${f.openedStart}T${f.timeStart || "00:00"}:00`);
          if (!Number.isNaN(sDt.getTime()) && r.openedDt.getTime() < sDt.getTime()) continue;
        }
        if (f.openedEnd) {
          const eDt = new Date(`${f.openedEnd}T${f.timeEnd || "23:59"}:59`);
          if (!Number.isNaN(eDt.getTime()) && r.openedDt.getTime() > eDt.getTime()) continue;
        }
      } else {
        if (f.openedStart && (!r.openedDateISO || r.openedDateISO < f.openedStart)) continue;
        if (f.openedEnd && (!r.openedDateISO || r.openedDateISO > f.openedEnd)) continue;
      }
    } else if (f.timeStart || f.timeEnd) {
      if (!r.openedDt) continue;
      const mins = r.openedDt.getHours() * 60 + r.openedDt.getMinutes();
      const parseHM = (hm) => {
        const [h, m] = hm.split(":").map(Number);
        return h * 60 + m;
      };
      const sMin = f.timeStart ? parseHM(f.timeStart) : 0;
      const eMin = f.timeEnd ? parseHM(f.timeEnd) : 23 * 60 + 59;
      if (sMin <= eMin) {
        if (mins < sMin || mins > eMin) continue;
      } else {
        if (mins < sMin && mins > eMin) continue;
      }
    }
    // Additional Shift Day filter
    if (f.shiftDay && r.shiftDay !== f.shiftDay) continue;
    if (f.shiftWindow && r.effectiveShift !== f.shiftWindow && r.effectiveShift !== "Over Shift") continue;
    if (f.shift && (f.shift === "Over Shift" ? r.effectiveShift !== "Over Shift" : r.effectiveShift !== f.shift)) continue;
    if (f.room && r.room !== f.room) continue;
    if (f.project && r.project !== f.project) continue;
    if (f.stage && r.stage !== f.stage) continue;
    if (f.mode && r.mode !== f.mode) continue;
    if (f.flagged === "true" && !r.flagged) continue;
    if (f.flagged === "false" && r.flagged) continue;
    if (f.name && r.name !== f.name) continue;

    // Isolate Training Queues: NEVER include in any production calculation
    if (r.isTraining) {
      wtTotalExcluded++;
      const resLower = (r.result || "").toLowerCase();
      if (r.resultBucket === "completed" || resLower.includes("submit")) {
        wtSubmittedTasks.push({
          opened: r.opened || r.shiftDay || "—",
          shiftDay: r.shiftDay || "—",
          shift: r.shift,
          name: r.name || "Unknown Agent",
          yubiKey: r.yubiKey || "—",
          stage: r.stage,
          queue: r.queue,
          mode: r.mode,
          result: r.result,
          openForMin: r.openForMin,
          taskId: r.taskId || "—",
          taskUrl: r.taskUrl,
          searchBlob: `${r.name} ${r.yubiKey} ${r.shift} ${r.stage} ${r.queue} ${r.mode} ${r.result} ${r.taskId}`.toLowerCase(),
        });

        const wtKey = `${r.name || "Unknown Agent"}|||${r.yubiKeyLower || ""}|||${r.shift}|||${r.queue}`;
        let wtAgg = wtAgentMap.get(wtKey);
        if (!wtAgg) {
          wtAgg = {
            name: r.name || "Unknown Agent",
            yubiKey: r.yubiKey || "—",
            shift: r.shift,
            queue: r.queue,
            submittedCount: 0,
            lastOpened: r.opened || r.shiftDay || "—",
          };
          wtAgentMap.set(wtKey, wtAgg);
        }
        wtAgg.submittedCount++;
        if (r.opened && r.opened > wtAgg.lastOpened) {
          wtAgg.lastOpened = r.opened;
        }
      }
      continue;
    }

    if (f.queue && r.queue !== f.queue) continue;
    if (f.result && r.result !== f.result) continue;
    if (f.reason) {
      const skipLbl = r.skipReason ? `Skip: ${r.skipReason}` : "";
      const abLbl = r.abandonReason ? `Abandon: ${r.abandonReason}` : "";
      if (skipLbl !== f.reason && abLbl !== f.reason) continue;
    }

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

    // By Shift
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

    // Daily Trend grouped by Opened Date (fallback to Shift Day if Opened blank)
    const dayKey = r.openedDateISO || r.shiftDayISO || "Unknown";
    let dAgg = byDay.get(dayKey);
    if (!dAgg) {
      dAgg = { day: dayKey, label: dayKey, shifts: new Map(), flagged: 0 };
      byDay.set(dayKey, dAgg);
    }
    dAgg.shifts.set(r.shift, (dAgg.shifts.get(r.shift) || 0) + 1);
    if (r.flagged) dAgg.flagged++;

    // Queue & Stage
    allStages.add(r.stage);
    let qAgg = byQueueStage.get(r.queue);
    if (!qAgg) {
      qAgg = { queue: r.queue, total: 0, stages: new Map() };
      byQueueStage.set(r.queue, qAgg);
    }
    qAgg.total++;
    qAgg.stages.set(r.stage, (qAgg.stages.get(r.stage) || 0) + 1);

    // Skip & Abandon Reasons
    if (r.skipReason) {
      const key = `Skip: ${r.skipReason}`;
      reasonCounts.set(key, (reasonCounts.get(key) || 0) + 1);
    }
    if (r.abandonReason) {
      const key = `Abandon: ${r.abandonReason}`;
      reasonCounts.set(key, (reasonCounts.get(key) || 0) + 1);
    }

    // Leaderboard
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

    // Certification Compliance Audit (Non-View modes only)
    const certCheck = evaluateCertification(r, state.certs);
    if (certCheck.audited) {
      ncAuditedCount++;
      if (certCheck.violation) {
        const ncRow = {
          opened: r.opened,
          shiftDay: r.shiftDay,
          shift: r.shift,
          name: r.name || "Unknown Agent",
          yubiKey: r.yubiKey || "—",
          tool: r.tool || "—",
          stage: r.stage,
          mode: r.mode,
          category: certCheck.category,
          reason: certCheck.reason,
          result: r.result,
          resultBucket: r.resultBucket,
          taskId: r.taskId,
          taskUrl: r.taskUrl,
          raw: r.raw,
          searchBlob: `${r.opened} ${r.shiftDay} ${r.shift} ${r.name} ${r.yubiKey} ${r.tool} ${r.stage} ${r.mode} ${certCheck.category} ${certCheck.reason} ${r.result} ${r.taskId}`.toLowerCase(),
        };
        ncTasks.push(ncRow);
        ncUniqueYubis.add(r.yubiKeyLower || r.name || "unknown");
        if (ncByCategory[certCheck.category] !== undefined) {
          ncByCategory[certCheck.category]++;
        }

        const aggKey = `${r.yubiKeyLower || r.name}|||${r.shift}|||${certCheck.category}`;
        let aAgg = ncAgentMap.get(aggKey);
        if (!aAgg) {
          aAgg = {
            name: r.name || "Unknown Agent",
            yubiKey: r.yubiKey || "—",
            shift: r.shift,
            category: certCheck.category,
            reason: certCheck.reason,
            tasks: 0,
            openCount: 0,
            submittedCount: 0,
            skippedCount: 0,
            lastOpened: r.opened || r.shiftDay || "—",
          };
          ncAgentMap.set(aggKey, aAgg);
        }
        aAgg.tasks++;
        const resLow = (r.result || "").toLowerCase();
        if (resLow === "open") aAgg.openCount++;
        else if (r.resultBucket === "completed") aAgg.submittedCount++;
        else if (r.resultBucket === "skipped") aAgg.skippedCount++;
        if (r.opened && r.opened > aAgg.lastOpened) {
          aAgg.lastOpened = r.opened;
        }
      }
    }

    // Per-agent total tasks counter (for Abandon Rate & Deleted Objects)
    const agentIdentityKey = `${r.name || "Unknown Agent"}|||${r.yubiKeyLower || ""}`;
    agentTotalTasksMap.set(agentIdentityKey, (agentTotalTasksMap.get(agentIdentityKey) || 0) + 1);

    // Abandon Audit: Allowed ONLY if agent is Not Certified for that track
    if (r.resultBucket === "abandoned") {
      abTotalAbandons++;
      const abCertCheck = evaluateCertification(r, state.certs, { includeView: true });
      if (abCertCheck.violation) {
        abExcusedCount++;
      } else {
        const reasonText = r.abandonReason || "Unspecified";
        abReasonCounts.set(reasonText, (abReasonCounts.get(reasonText) || 0) + 1);
        abUnauthorizedTasks.push({
          opened: r.opened || r.shiftDay || "—",
          shiftDay: r.shiftDay || "—",
          shift: r.shift,
          name: r.name || "Unknown Agent",
          yubiKey: r.yubiKey || "—",
          stage: r.stage,
          queue: r.queue,
          mode: r.mode,
          abandonReason: reasonText,
          abandonNote: r.abandonNote || "—",
          openForMin: r.openForMin,
          taskId: r.taskId || "—",
          taskUrl: r.taskUrl,
          searchBlob: `${r.name} ${r.yubiKey} ${r.shift} ${r.stage} ${r.queue} ${reasonText} ${r.abandonNote} ${r.taskId}`.toLowerCase(),
        });

        const abKey = `${r.name || "Unknown Agent"}|||${r.yubiKeyLower || ""}|||${r.shift}`;
        let abAgg = abAgentMap.get(abKey);
        if (!abAgg) {
          abAgg = {
            agentIdentityKey,
            name: r.name || "Unknown Agent",
            yubiKey: r.yubiKey || "—",
            shift: r.shift,
            abandons: 0,
            reasons: new Map(),
            lastOpened: r.opened || r.shiftDay || "—",
          };
          abAgentMap.set(abKey, abAgg);
        }
        abAgg.abandons++;
        abAgg.reasons.set(reasonText, (abAgg.reasons.get(reasonText) || 0) + 1);
        if (r.opened && r.opened > abAgg.lastOpened) {
          abAgg.lastOpened = r.opened;
        }
      }
    }

    // Deleted Objects Tracker (LIDAR FP only — per-agent + task-level)
    if (r.stage === "LIDAR FP") {
      delLidarFpTasksCount++;
      const delVal = r.deleted !== null && r.deleted > 0 ? r.deleted : 0;
      const createdVal = r.objectsCreated !== null && r.objectsCreated > 0 ? r.objectsCreated : 0;
      const delKey = `${r.name || "Unknown Agent"}|||${r.yubiKeyLower || ""}|||${r.shift}`;
      let delAgg = delAgentMap.get(delKey);
      if (!delAgg) {
        delAgg = {
          name: r.name || "Unknown Agent",
          yubiKey: r.yubiKey || "—",
          shift: r.shift,
          totalTasks: 0,
          tasksWithDeletes: 0,
          totalDeleted: 0,
          maxDeleted: 0,
          objectsCreated: 0,
        };
        delAgentMap.set(delKey, delAgg);
      }
      delAgg.totalTasks++;
      delAgg.objectsCreated += createdVal;
      if (delVal > 0) {
        delTotalObjects += delVal;
        delTasksWithDeletesCount++;
        if (delVal > delMaxSingleTask) delMaxSingleTask = delVal;
        delAgg.tasksWithDeletes++;
        delAgg.totalDeleted += delVal;
        if (delVal > delAgg.maxDeleted) delAgg.maxDeleted = delVal;

        delTasksList.push({
          opened: r.opened || r.shiftDay || "—",
          shiftDay: r.shiftDay || "—",
          shift: r.shift,
          name: r.name || "Unknown Agent",
          yubiKey: r.yubiKey || "—",
          stage: r.stage,
          queue: r.queue,
          result: r.result,
          initialObjects: r.initialObjects !== null ? r.initialObjects : 0,
          finalObjects: r.finalObjects !== null ? r.finalObjects : 0,
          objectsCreated: createdVal,
          deleted: delVal,
          taskId: r.taskId || "—",
          taskUrl: r.taskUrl,
          searchBlob: `${r.name} ${r.yubiKey} ${r.shift} ${r.stage} ${r.queue} ${r.result} ${r.taskId}`.toLowerCase(),
        });
      }
    }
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
    notCertified: {
      auditedCount: ncAuditedCount,
      tasks: ncTasks,
      uniqueAgents: ncUniqueYubis.size,
      byCategory: ncByCategory,
      agents: Array.from(ncAgentMap.values()),
    },
    abandonAudit: {
      totalAbandons: abTotalAbandons,
      excusedCount: abExcusedCount,
      tasks: abUnauthorizedTasks,
      uniqueAgents: new Set(abUnauthorizedTasks.map((t) => `${t.name}|||${t.yubiKey}`)).size,
      topReason: Array.from(abReasonCounts.entries()).sort((a, b) => b[1] - a[1])[0] || null,
      agents: Array.from(abAgentMap.values()).map((a) => {
        const totalForAgent = agentTotalTasksMap.get(a.agentIdentityKey) || a.abandons;
        const topEntry = Array.from(a.reasons.entries()).sort((x, y) => y[1] - x[1])[0];
        return {
          name: a.name,
          yubiKey: a.yubiKey,
          shift: a.shift,
          abandons: a.abandons,
          totalTasks: totalForAgent,
          abandonRate: totalForAgent > 0 ? (a.abandons / totalForAgent) * 100 : 0,
          topReason: topEntry ? `${topEntry[0]} (${topEntry[1]})` : "—",
          lastOpened: a.lastOpened,
        };
      }),
    },
    deletedObjects: {
      totalObjects: delTotalObjects,
      tasksWithDeletes: delTasksWithDeletesCount,
      totalFilteredTasks: delLidarFpTasksCount,
      maxSingleTask: delMaxSingleTask,
      avgPerTask: delLidarFpTasksCount > 0 ? delTotalObjects / delLidarFpTasksCount : 0,
      tasks: delTasksList,
      agents: Array.from(delAgentMap.values()).map((d) => ({
        ...d,
        avgDeleted: d.totalTasks > 0 ? d.totalDeleted / d.totalTasks : 0,
        deleteRatio: d.objectsCreated > 0 ? (d.totalDeleted / d.objectsCreated) * 100 : 0,
      })),
    },
    warningTraining: {
      totalExcluded: wtTotalExcluded,
      tasks: wtSubmittedTasks,
      uniqueAgents: new Set(wtSubmittedTasks.map((t) => `${t.name}|||${t.yubiKey}`)).size,
      agents: Array.from(wtAgentMap.values()),
    },
  };

  state.filteredRows = filtered;
  state.aggregationCache = { key: cacheKey, data: result };
  return result;
}

/* ==========================================================================
   Rendering: Overview Page (KPIs, Charts, Leaderboard, Task Table)
   ========================================================================== */
function clearKpiSkeletons() {
  const cards = dom.kpiGrid.querySelectorAll(".kpi-card");
  cards.forEach((c) => c.removeAttribute("data-loading"));
}

function renderFilterSummary(filteredCount) {
  const activeCount = countActiveFilters();
  dom.activeFilterBadge.textContent = `${activeCount} active`;
  dom.activeFilterBadge.className = `badge ${activeCount > 0 ? "badge-active" : "badge-neutral"}`;
  dom.resetFiltersBtn.disabled = activeCount === 0 && !state.tableSearch && !state.ncSearch;
  const prodTotal = state.rawRows.filter((r) => !r.isTraining).length;
  dom.rowCountSummary.textContent = `Showing ${formatInt(filteredCount)} of ${formatInt(prodTotal)} tasks`;
  dom.exportCsvBtn.disabled = filteredCount === 0;

  if (state.hasLoadedOnce && filteredCount === 0 && state.rawRows.length > 0) {
    dom.emptyBanner.classList.remove("hidden");
  } else {
    dom.emptyBanner.classList.add("hidden");
  }
}

function matchesOvAction(r, actionMode) {
  if (actionMode === "submitted") return r.resultBucket === "completed";
  if (actionMode === "skipped") return r.resultBucket === "skipped";
  return true; // "total"
}

function getOvActionLabel(actionMode) {
  if (actionMode === "submitted") return "Submitted";
  if (actionMode === "skipped") return "Skipped";
  return "Total Tasks";
}

function renderOverviewCommandMatrix(filteredRows) {
  const actionMode = state.ovActionMode || "submitted";
  const matrixMode = state.ovMatrixMode || "labelers";
  const actionLabel = getOvActionLabel(actionMode);

  // Sync quick shift pills with state.filters.shift
  document.querySelectorAll("[data-ov-shift]").forEach((btn) => {
    btn.classList.toggle("active", (btn.dataset.ovShift || "") === (state.filters.shift || ""));
  });
  document.querySelectorAll(".ov-action-label").forEach((el) => {
    el.textContent = actionLabel;
  });
  document.querySelectorAll(".ov-action-col").forEach((el) => {
    el.textContent = actionLabel;
  });

  const matrixSubLabel =
    matrixMode === "labelers"
      ? "Active Labelers"
      : matrixMode === "count"
      ? actionLabel
      : `Avg ${actionLabel} / Labeler`;
  dom.byShiftMatrixSub.textContent = `Click any shift row to filter • Showing ${matrixSubLabel}`;
  dom.byUnitMatrixSub.textContent = `Click any room row to filter • Showing ${matrixSubLabel}`;

  const TRACKS = ["Lane Line FP", "Lane Line QA", "LIDAR FP", "LIDAR QA"];
  const makeBucket = () => ({ agents: new Set(), count: 0 });
  const trackMap = {
    "Lane Line FP": makeBucket(),
    "Lane Line QA": makeBucket(),
    "LIDAR FP": makeBucket(),
    "LIDAR QA": makeBucket(),
  };
  const totalTrack = makeBucket();

  const SHIFT_ROWS = ["Overnight Shift", "Morning Shift", "Night Shift", "Over Shift"];
  const shiftMatrix = new Map();
  for (const s of SHIFT_ROWS) {
    shiftMatrix.set(s, {
      "Lane Line FP": makeBucket(),
      "Lane Line QA": makeBucket(),
      "LIDAR FP": makeBucket(),
      "LIDAR QA": makeBucket(),
      total: makeBucket(),
    });
  }

  const unitMatrix = new Map();
  const getUnitRow = (rm) => {
    if (!unitMatrix.has(rm)) {
      unitMatrix.set(rm, {
        "Lane Line FP": makeBucket(),
        "Lane Line QA": makeBucket(),
        "LIDAR FP": makeBucket(),
        "LIDAR QA": makeBucket(),
        total: makeBucket(),
      });
    }
    return unitMatrix.get(rm);
  };

  const laneQueues = new Map();
  const lidarQueues = new Map();
  const getQRow = (map, qName) => {
    if (!map.has(qName)) {
      map.set(qName, { fpAgents: new Set(), qaAgents: new Set(), allAgents: new Set(), count: 0 });
    }
    return map.get(qName);
  };

  const rows = filteredRows || [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.modeLower.includes("view")) continue;
    const agentId = r.yubiKeyLower || (r.name || "").toLowerCase();
    const isMatchAction = matchesOvAction(r, actionMode);
    const st = r.stage;
    const isKnownTrack = Object.prototype.hasOwnProperty.call(trackMap, st);

    if (isKnownTrack) {
      if (agentId) {
        trackMap[st].agents.add(agentId);
        totalTrack.agents.add(agentId);
      }
      if (isMatchAction) {
        trackMap[st].count++;
        totalTrack.count++;
      }

      // Shift matrix
      const effShift = SHIFT_ROWS.includes(r.effectiveShift) ? r.effectiveShift : "Overnight Shift";
      const sRow = shiftMatrix.get(effShift);
      if (sRow) {
        if (agentId) {
          sRow[st].agents.add(agentId);
          sRow.total.agents.add(agentId);
        }
        if (isMatchAction) {
          sRow[st].count++;
          sRow.total.count++;
        }
      }

      // Unit / Room matrix
      const uRow = getUnitRow(r.room || "Other");
      if (agentId) {
        uRow[st].agents.add(agentId);
        uRow.total.agents.add(agentId);
      }
      if (isMatchAction) {
        uRow[st].count++;
        uRow.total.count++;
      }

      // Split Queues (Lane vs LIDAR)
      const qName = r.queue || "Unspecified";
      if (st === "Lane Line FP" || st === "Lane Line QA") {
        const qRow = getQRow(laneQueues, qName);
        if (agentId) {
          if (st === "Lane Line FP") qRow.fpAgents.add(agentId);
          else qRow.qaAgents.add(agentId);
          qRow.allAgents.add(agentId);
        }
        if (isMatchAction) qRow.count++;
      } else if (st === "LIDAR FP" || st === "LIDAR QA") {
        const qRow = getQRow(lidarQueues, qName);
        if (agentId) {
          if (st === "LIDAR FP") qRow.fpAgents.add(agentId);
          else qRow.qaAgents.add(agentId);
          qRow.allAgents.add(agentId);
        }
        if (isMatchAction) qRow.count++;
      }
    }
  }

  // Render 5 Track Cards
  const setTrackCard = (bucket, agEl, cntEl, avgEl) => {
    const ag = bucket.agents.size;
    const cnt = bucket.count;
    agEl.textContent = formatInt(ag);
    cntEl.textContent = formatInt(cnt);
    avgEl.textContent = ag > 0 ? formatDecimal(cnt / ag, 2) : "0.00";
  };
  setTrackCard(trackMap["Lane Line FP"], dom.tkLaneFpAgents, dom.tkLaneFpCount, dom.tkLaneFpAvg);
  setTrackCard(trackMap["Lane Line QA"], dom.tkLaneQaAgents, dom.tkLaneQaCount, dom.tkLaneQaAvg);
  setTrackCard(trackMap["LIDAR FP"], dom.tkLidarFpAgents, dom.tkLidarFpCount, dom.tkLidarFpAvg);
  setTrackCard(trackMap["LIDAR QA"], dom.tkLidarQaAgents, dom.tkLidarQaCount, dom.tkLidarQaAvg);
  setTrackCard(totalTrack, dom.tkTotalAgents, dom.tkTotalCount, dom.tkTotalAvg);

  const fmtCell = (b) => {
    if (matrixMode === "labelers") return b.agents.size > 0 ? formatInt(b.agents.size) : "0";
    if (matrixMode === "count") return b.count > 0 ? formatInt(b.count) : "0";
    return b.agents.size > 0 ? formatDecimal(b.count / b.agents.size, 2) : "0.00";
  };

  // Render By Shift Matrix
  dom.byShiftMatrixBody.textContent = "";
  const sFrag = document.createDocumentFragment();
  for (const sName of SHIFT_ROWS) {
    const rowData = shiftMatrix.get(sName);
    const tr = document.createElement("tr");
    tr.className = "matrix-clickable" + (state.filters.shift === sName ? " matrix-row-active" : "");
    tr.onclick = () => {
      state.filters.shift = state.filters.shift === sName ? "" : sName;
      dom.filterShift.value = state.filters.shift;
      state.currentPage = 1;
      applyFiltersAndRender({ chartMode: "none" });
    };
    const tdLabel = document.createElement("td");
    tdLabel.textContent = sName === "Over Shift" ? "Over Shift" : sName.replace(" Shift", "");
    tr.appendChild(tdLabel);
    for (const st of TRACKS) {
      const td = document.createElement("td");
      td.className = "num mono";
      td.textContent = fmtCell(rowData[st]);
      tr.appendChild(td);
    }
    const tdTot = document.createElement("td");
    tdTot.className = "num mono";
    tdTot.style.fontWeight = "700";
    tdTot.textContent = fmtCell(rowData.total);
    tr.appendChild(tdTot);
    sFrag.appendChild(tr);
  }
  // Total row for Shift Matrix
  const sTotTr = document.createElement("tr");
  sTotTr.className = "matrix-total-row";
  const sTotLbl = document.createElement("td");
  sTotLbl.textContent = "TOTAL";
  sTotTr.appendChild(sTotLbl);
  for (const st of TRACKS) {
    const td = document.createElement("td");
    td.className = "num mono";
    td.textContent = fmtCell(trackMap[st]);
    sTotTr.appendChild(td);
  }
  const sGrandTd = document.createElement("td");
  sGrandTd.className = "num mono";
  sGrandTd.textContent = fmtCell(totalTrack);
  sTotTr.appendChild(sGrandTd);
  sFrag.appendChild(sTotTr);
  dom.byShiftMatrixBody.appendChild(sFrag);

  // Render By Unit / Room Matrix
  dom.byUnitMatrixBody.textContent = "";
  const uFrag = document.createDocumentFragment();
  const orderedUnits = CANONICAL_ROOMS.filter((rm) => unitMatrix.has(rm));
  if (unitMatrix.has("Other")) orderedUnits.push("Other");

  if (orderedUnits.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 6;
    td.className = "table-placeholder";
    td.textContent = "No room data for current filters.";
    tr.appendChild(td);
    uFrag.appendChild(tr);
  } else {
    for (const rm of orderedUnits) {
      const rowData = unitMatrix.get(rm);
      const tr = document.createElement("tr");
      tr.className = "matrix-clickable" + (state.filters.room === rm ? " matrix-row-active" : "");
      tr.onclick = () => {
        state.filters.room = state.filters.room === rm ? "" : rm;
        dom.filterRoom.value = state.filters.room;
        state.currentPage = 1;
        applyFiltersAndRender({ chartMode: "none" });
      };
      const tdLabel = document.createElement("td");
      tdLabel.className = "mono";
      tdLabel.textContent = rm;
      tr.appendChild(tdLabel);
      for (const st of TRACKS) {
        const td = document.createElement("td");
        td.className = "num mono";
        td.textContent = fmtCell(rowData[st]);
        tr.appendChild(td);
      }
      const tdTot = document.createElement("td");
      tdTot.className = "num mono";
      tdTot.style.fontWeight = "700";
      tdTot.textContent = fmtCell(rowData.total);
      tr.appendChild(tdTot);
      uFrag.appendChild(tr);
    }
    const uTotTr = document.createElement("tr");
    uTotTr.className = "matrix-total-row";
    const uTotLbl = document.createElement("td");
    uTotLbl.textContent = "TOTAL";
    uTotTr.appendChild(uTotLbl);
    for (const st of TRACKS) {
      const td = document.createElement("td");
      td.className = "num mono";
      td.textContent = fmtCell(trackMap[st]);
      uTotTr.appendChild(td);
    }
    const uGrandTd = document.createElement("td");
    uGrandTd.className = "num mono";
    uGrandTd.textContent = fmtCell(totalTrack);
    uTotTr.appendChild(uGrandTd);
    uFrag.appendChild(uTotTr);
  }
  dom.byUnitMatrixBody.appendChild(uFrag);

  // Render Split Queues (Lane & LIDAR)
  const renderQueueTable = (qMap, tbody, badgeEl) => {
    const entries = Array.from(qMap.entries()).sort((a, b) => b[1].allAgents.size - a[1].allAgents.size || b[1].count - a[1].count);
    badgeEl.textContent = `${entries.length} ${entries.length === 1 ? "queue" : "queues"}`;
    tbody.textContent = "";
    if (entries.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 5;
      td.className = "table-placeholder";
      td.textContent = "No active queues in current filter.";
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }
    const frag = document.createDocumentFragment();
    let totFp = new Set(), totQa = new Set(), totAll = new Set(), totCnt = 0;
    for (const [qName, q] of entries) {
      q.fpAgents.forEach((x) => totFp.add(x));
      q.qaAgents.forEach((x) => totQa.add(x));
      q.allAgents.forEach((x) => totAll.add(x));
      totCnt += q.count;

      const tr = document.createElement("tr");
      const tdQ = document.createElement("td");
      tdQ.className = "queue-name-cell mono";
      tdQ.title = qName;
      tdQ.textContent = qName;
      tr.appendChild(tdQ);

      const addNum = (val) => {
        const td = document.createElement("td");
        td.className = "num mono";
        td.textContent = val;
        tr.appendChild(td);
      };
      addNum(q.fpAgents.size > 0 ? formatInt(q.fpAgents.size) : "—");
      addNum(q.qaAgents.size > 0 ? formatInt(q.qaAgents.size) : "—");
      addNum(formatInt(q.count));
      addNum(q.allAgents.size > 0 ? formatDecimal(q.count / q.allAgents.size, 2) : "0.00");
      frag.appendChild(tr);
    }
    const tTr = document.createElement("tr");
    tTr.className = "matrix-total-row";
    const tLbl = document.createElement("td");
    tLbl.textContent = "TOTAL";
    tTr.appendChild(tLbl);
    const addTNum = (val) => {
      const td = document.createElement("td");
      td.className = "num mono";
      td.textContent = val;
      tTr.appendChild(td);
    };
    addTNum(formatInt(totFp.size));
    addTNum(formatInt(totQa.size));
    addTNum(formatInt(totCnt));
    addTNum(totAll.size > 0 ? formatDecimal(totCnt / totAll.size, 2) : "0.00");
    frag.appendChild(tTr);
    tbody.appendChild(frag);
  };

  renderQueueTable(laneQueues, dom.laneQueuesBody, dom.laneQueuesBadge);
  renderQueueTable(lidarQueues, dom.lidarQueuesBody, dom.lidarQueuesBadge);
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
    text: isDark ? "#E2E8F0" : "#0B1220",
    muted: isDark ? "#8B9BB4" : "#64748B",
    grid: isDark ? "rgba(255, 255, 255, 0.07)" : "rgba(15, 23, 42, 0.07)",
    tooltipBg: isDark ? "#1E293B" : "#0B1220",
    tooltipText: "#F8FAFC",
    tealDeep: isDark ? "#1D4ED8" : "#0434D8",
    tealMid: isDark ? "#3B82F6" : "#0B5FFF",
    tealCyan: isDark ? "#60A5FA" : "#38BDF8",
    success: isDark ? "#10B981" : "#059669",
    warning: isDark ? "#F59E0B" : "#D97706",
    danger: isDark ? "#F87171" : "#DC2626",
    slate: isDark ? "#64748B" : "#94A3B8",
    accentSeries: isDark
      ? ["#3B82F6", "#60A5FA", "#6366F1", "#10B981", "#F59E0B", "#38BDF8", "#94A3B8"]
      : ["#0B5FFF", "#0434D8", "#4F46E5", "#0284C7", "#D97706", "#059669", "#475569"],
  };
}

function syncChartCardActiveState(canvasEl, activeLabel, onClear) {
  if (!canvasEl) return;
  const card = canvasEl.closest(".chart-card");
  if (!card) return;
  const header = card.querySelector(".panel-header");
  if (!header) return;

  card.classList.toggle("chart-card-active", Boolean(activeLabel));

  let chip = header.querySelector(".chart-active-chip");
  if (!activeLabel) {
    if (chip) chip.remove();
    return;
  }

  if (!chip) {
    chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chart-active-chip";
    chip.title = "Click to clear chart filter";
    header.appendChild(chip);
  }
  chip.textContent = "";
  const txt = document.createElement("span");
  txt.textContent = `Active: ${activeLabel}`;
  const x = document.createElement("span");
  x.className = "chip-x";
  x.setAttribute("aria-hidden", "true");
  x.textContent = "×";
  chip.appendChild(txt);
  chip.appendChild(x);
  chip.onclick = () => onClear();
}

function toggleShiftFromChart(shiftValue) {
  if (!shiftValue) return;
  state.filters.shift = state.filters.shift === shiftValue ? "" : shiftValue;
  dom.filterShift.value = state.filters.shift;
  state.currentPage = 1;
  state.ncCurrentPage = 1;
  state.abCurrentPage = 1;
  state.wtSearch = "";
  state.delCurrentPage = 1;
  state.wtCurrentPage = 1;
  applyFiltersAndRender({ chartMode: "none" });
}

function toggleOpenedDateFromChart(dayIso) {
  if (!dayIso) return;
  const isSame =
    state.filters.openedStart === dayIso && state.filters.openedEnd === dayIso;
  state.filters.openedStart = isSame ? "" : dayIso;
  state.filters.openedEnd = isSame ? "" : dayIso;
  dom.filterOpenedStart.value = state.filters.openedStart;
  dom.filterOpenedEnd.value = state.filters.openedEnd;
  state.currentPage = 1;
  state.ncCurrentPage = 1;
  state.abCurrentPage = 1;
  state.delCurrentPage = 1;
  applyFiltersAndRender({ chartMode: "none" });
}

function toggleQueueStageFromChart(queueName, stageName) {
  if (!queueName) return;
  const isSame =
    state.filters.queue === queueName &&
    (!stageName || state.filters.stage === stageName);
  if (isSame) {
    state.filters.queue = "";
    state.filters.stage = "";
  } else {
    state.filters.queue = queueName;
    if (stageName) state.filters.stage = stageName;
  }
  dom.filterQueue.value = state.filters.queue;
  dom.filterStage.value = state.filters.stage;
  state.currentPage = 1;
  state.ncCurrentPage = 1;
  state.abCurrentPage = 1;
  state.delCurrentPage = 1;
  applyFiltersAndRender({ chartMode: "none" });
}

function toggleReasonFromChart(reasonLabel) {
  if (!reasonLabel || reasonLabel === "No Skip/Abandon Reasons") return;
  state.filters.reason = state.filters.reason === reasonLabel ? "" : reasonLabel;
  state.currentPage = 1;
  state.ncCurrentPage = 1;
  state.abCurrentPage = 1;
  state.delCurrentPage = 1;
  applyFiltersAndRender({ chartMode: "none" });
}

function chartHoverPointer(event, elements) {
  if (event && event.native && event.native.target) {
    event.native.target.style.cursor = elements.length > 0 ? "pointer" : "default";
  }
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
        font: { family: "Inter, sans-serif", size: 12 },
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

  const activeShift = state.filters.shift;
  syncChartCardActiveState(dom.chartShiftResults, activeShift, () => toggleShiftFromChart(activeShift));
  shiftDatasets.forEach((ds) => {
    ds.borderWidth = shiftLabels.map((lbl) => (activeShift && lbl === activeShift ? 2.5 : 0));
    ds.borderColor = c.text;
  });

  upsertChart(
    "shiftResults",
    dom.chartShiftResults,
    {
      type: "bar",
      data: { labels: shiftLabels, datasets: shiftDatasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        onHover: chartHoverPointer,
        onClick: (_evt, elements) => {
          if (!elements.length) return;
          const idx = elements[0].index;
          toggleShiftFromChart(shiftLabels[idx]);
        },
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

  syncChartCardActiveState(dom.chartShiftEfficiency, activeShift, () => toggleShiftFromChart(activeShift));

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
        onHover: chartHoverPointer,
        onClick: (_evt, elements) => {
          if (!elements.length) return;
          const idx = elements[0].index;
          toggleShiftFromChart(shiftLabels[idx]);
        },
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

  const activeDay =
    state.filters.openedStart && state.filters.openedStart === state.filters.openedEnd
      ? state.filters.openedStart
      : "";
  syncChartCardActiveState(dom.chartDailyTrend, activeDay, () => toggleOpenedDateFromChart(activeDay));

  upsertChart(
    "dailyTrend",
    dom.chartDailyTrend,
    {
      type: "bar",
      data: { labels: dayLabels, datasets: dailyDatasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        onHover: chartHoverPointer,
        onClick: (_evt, elements) => {
          if (!elements.length) return;
          const idx = elements[0].index;
          toggleOpenedDateFromChart(dayLabels[idx]);
        },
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

  const activeQueueStageLabel =
    state.filters.queue && state.filters.stage
      ? `${state.filters.stage} • ${state.filters.queue.slice(0, 18)}`
      : state.filters.queue
      ? state.filters.queue.slice(0, 24)
      : state.filters.stage || "";
  syncChartCardActiveState(dom.chartQueueStage, activeQueueStageLabel, () => {
    state.filters.queue = "";
    state.filters.stage = "";
    dom.filterQueue.value = "";
    dom.filterStage.value = "";
    state.currentPage = 1;
    state.ncCurrentPage = 1;
    state.abCurrentPage = 1;
    state.delCurrentPage = 1;
    applyFiltersAndRender({ chartMode: "none" });
  });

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
        onHover: chartHoverPointer,
        onClick: (_evt, elements) => {
          if (!elements.length) return;
          const { datasetIndex, index } = elements[0];
          const qObj = topQueues[index];
          const stageName = agg.stagesList[datasetIndex] || "";
          if (qObj) toggleQueueStageFromChart(qObj.queue, stageName);
        },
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

  const reasonLabels =
    agg.reasons.length > 0 ? agg.reasons.map((r) => r.label) : ["No Skip/Abandon Reasons"];
  const reasonData = agg.reasons.length > 0 ? agg.reasons.map((r) => r.count) : [0];
  const reasonColors =
    agg.reasons.length > 0
      ? agg.reasons.map((r) => (r.label.startsWith("Abandon:") ? c.danger : c.warning))
      : [c.slate];

  const activeReason = state.filters.reason;
  syncChartCardActiveState(dom.chartSkipAbandon, activeReason, () => toggleReasonFromChart(activeReason));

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
            borderWidth: reasonLabels.map((lbl) => (activeReason && lbl === activeReason ? 2.5 : 0)),
            borderColor: c.text,
            borderRadius: 3,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        onHover: chartHoverPointer,
        onClick: (_evt, elements) => {
          if (!elements.length) return;
          const idx = elements[0].index;
          toggleReasonFromChart(reasonLabels[idx]);
        },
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
    td.colSpan = 15;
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

    appendTextTd(r.opened || "—", "mono");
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

/* ==========================================================================
   Rendering: Page 2 — Not Certified Compliance Audit
   ========================================================================== */
function getFilteredNcTasks(nc) {
  let rows = nc.tasks;
  if (state.ncCategoryFilter) {
    rows = rows.filter((r) => r.category === state.ncCategoryFilter);
  }
  const q = state.ncSearch.trim().toLowerCase();
  if (q) {
    rows = rows.filter((r) => r.searchBlob.includes(q));
  }
  return rows;
}

function renderNotCertifiedPage(nc) {
  const totalViolations = nc.tasks.length;
  dom.navNotCertBadge.textContent = formatInt(totalViolations);
  dom.navNotCertBadge.className = `badge mono ${
    totalViolations > 0 ? "badge-danger" : "badge-success"
  }`;

  dom.ncTotalTasks.textContent = formatInt(totalViolations);
  const pct = nc.auditedCount > 0 ? (totalViolations / nc.auditedCount) * 100 : 0;
  dom.ncRateSub.textContent = `${formatPercent(pct)} of ${formatInt(nc.auditedCount)} audited non-View tasks`;

  dom.ncUniqueAgents.textContent = formatInt(nc.uniqueAgents);
  dom.ncAgentSub.textContent = `Across ${formatInt(nc.agents.length)} agent-track pairs`;

  const llqa = nc.byCategory["Lane Line QA"] || 0;
  const llfp = nc.byCategory["Lane Line FP"] || 0;
  const lidarQa = nc.byCategory["LiDAR QA"] || 0;
  const topEntry = [
    ["Lane Line QA", llqa],
    ["Lane Line FP", llfp],
    ["LiDAR QA", lidarQa],
  ].sort((a, b) => b[1] - a[1])[0];
  dom.ncTrackTop.textContent = topEntry[1] > 0 ? `${topEntry[0]} (${formatInt(topEntry[1])})` : "All Clear";
  dom.ncTrackBreakdown.textContent = `LL QA: ${formatInt(llqa)} • LL FP: ${formatInt(llfp)} • LiDAR QA: ${formatInt(lidarQa)}`;

  const totalRoster = new Set([
    ...state.certs.laneLineFP,
    ...state.certs.laneLineQA,
    ...state.certs.lidarQA,
  ]).size;
  dom.ncRosterTotal.textContent = formatInt(totalRoster);
  dom.ncRosterBreakdown.textContent = `LL FP: ${formatInt(state.certs.laneLineFP.size)} • LL QA: ${formatInt(state.certs.laneLineQA.size)} • LiDAR QA: ${formatInt(state.certs.lidarQA.size)}`;

  dom.ncPillAll.textContent = formatInt(totalViolations);
  dom.ncPillLLQA.textContent = formatInt(llqa);
  dom.ncPillLLFP.textContent = formatInt(llfp);
  dom.ncPillLidarQA.textContent = formatInt(lidarQa);

  // Agents summary table
  let agentsList = nc.agents;
  if (state.ncCategoryFilter) {
    agentsList = agentsList.filter((a) => a.category === state.ncCategoryFilter);
  }
  const sortedAgents = sortArray(
    agentsList,
    state.ncAgentSort,
    new Set(["tasks", "openCount", "submittedCount", "skippedCount"])
  );
  updateSortIndicators("ncAgents", state.ncAgentSort);

  dom.ncAgentBody.textContent = "";
  if (sortedAgents.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 8;
    td.className = "table-placeholder";
    td.textContent = state.certs.loaded
      ? "Zero certification violations found for the current filter selection."
      : "Certificate sheet not loaded yet.";
    tr.appendChild(td);
    dom.ncAgentBody.appendChild(tr);
  } else {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < sortedAgents.length; i++) {
      const a = sortedAgents[i];
      const tr = document.createElement("tr");

      const addTd = (text, cls = "") => {
        const td = document.createElement("td");
        if (cls) td.className = cls;
        td.textContent = text;
        tr.appendChild(td);
      };

      addTd(a.name);
      addTd(a.yubiKey, "mono");
      addTd(a.shift);

      const tdCat = document.createElement("td");
      const badge = document.createElement("span");
      badge.className = `badge ${a.category.includes("QA") ? "badge-danger" : "badge-warning"}`;
      badge.textContent = a.category;
      tdCat.appendChild(badge);
      tr.appendChild(tdCat);

      addTd(a.reason);
      addTd(formatInt(a.tasks), "num mono");

      const tdRes = document.createElement("td");
      const wrap = document.createElement("div");
      wrap.className = "result-pills-inline";
      if (a.openCount > 0) {
        const p = document.createElement("span");
        p.className = "mini-pill mini-pill-open";
        p.textContent = `Open: ${a.openCount}`;
        wrap.appendChild(p);
      }
      if (a.submittedCount > 0) {
        const p = document.createElement("span");
        p.className = "mini-pill mini-pill-sub";
        p.textContent = `Sub: ${a.submittedCount}`;
        wrap.appendChild(p);
      }
      if (a.skippedCount > 0) {
        const p = document.createElement("span");
        p.className = "mini-pill mini-pill-skip";
        p.textContent = `Skip: ${a.skippedCount}`;
        wrap.appendChild(p);
      }
      if (wrap.childNodes.length === 0) {
        wrap.textContent = "—";
      }
      tdRes.appendChild(wrap);
      tr.appendChild(tdRes);

      addTd(a.lastOpened, "mono");

      frag.appendChild(tr);
    }
    dom.ncAgentBody.appendChild(frag);
  }

  // Task-level Not Certified table
  const filteredTasks = getFilteredNcTasks(nc);
  dom.exportNcCsvBtn.disabled = filteredTasks.length === 0;
  const sortedTasks = sortArray(filteredTasks, state.ncTaskSort, new Set());
  updateSortIndicators("ncTasks", state.ncTaskSort);

  const total = sortedTasks.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (state.ncCurrentPage > totalPages) state.ncCurrentPage = totalPages;
  if (state.ncCurrentPage < 1) state.ncCurrentPage = 1;

  const startIdx = (state.ncCurrentPage - 1) * PAGE_SIZE;
  const endIdx = Math.min(total, startIdx + PAGE_SIZE);
  const pageSlice = sortedTasks.slice(startIdx, endIdx);

  dom.ncPaginationInfo.textContent =
    total > 0
      ? `Showing ${formatInt(startIdx + 1)}–${formatInt(endIdx)} of ${formatInt(total)}`
      : "Showing 0–0 of 0";
  dom.ncPageIndicator.textContent = `Page ${state.ncCurrentPage} / ${totalPages}`;
  dom.ncPageFirstBtn.disabled = state.ncCurrentPage <= 1;
  dom.ncPagePrevBtn.disabled = state.ncCurrentPage <= 1;
  dom.ncPageNextBtn.disabled = state.ncCurrentPage >= totalPages;
  dom.ncPageLastBtn.disabled = state.ncCurrentPage >= totalPages;

  dom.ncTaskBody.textContent = "";
  if (pageSlice.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 12;
    td.className = "table-placeholder";
    td.textContent = "No non-certified tasks match this filter.";
    tr.appendChild(td);
    dom.ncTaskBody.appendChild(tr);
    return;
  }

  const frag = document.createDocumentFragment();
  for (let i = 0; i < pageSlice.length; i++) {
    const r = pageSlice[i];
    const tr = document.createElement("tr");

    const addTd = (text, cls = "") => {
      const td = document.createElement("td");
      if (cls) td.className = cls;
      td.textContent = text;
      tr.appendChild(td);
    };

    addTd(r.opened || "—", "mono");
    addTd(r.shiftDay || "—", "mono");
    addTd(r.shift);
    addTd(r.name);
    addTd(r.yubiKey, "mono");
    addTd(r.tool, "mono");
    addTd(r.stage);
    addTd(r.mode);

    const tdCat = document.createElement("td");
    const catBadge = document.createElement("span");
    catBadge.className = `badge ${r.category.includes("QA") ? "badge-danger" : "badge-warning"}`;
    catBadge.textContent = r.category;
    tdCat.appendChild(catBadge);
    tr.appendChild(tdCat);

    addTd(r.reason);

    const tdRes = document.createElement("td");
    const resBadge = document.createElement("span");
    resBadge.className = `badge ${
      r.resultBucket === "completed"
        ? "badge-success"
        : r.resultBucket === "skipped"
        ? "badge-warning"
        : r.resultBucket === "abandoned"
        ? "badge-danger"
        : "badge-neutral"
    }`;
    resBadge.textContent = r.result;
    tdRes.appendChild(resBadge);
    tr.appendChild(tdRes);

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
  dom.ncTaskBody.appendChild(frag);
}

/* ==========================================================================
   Rendering: Abandon Audit Page (Unauthorized Abandons)
   ========================================================================== */
function getSearchedAbandonTasks(ab) {
  const q = trimStr(state.abSearch).toLowerCase();
  if (!q) return ab.tasks;
  return ab.tasks.filter((t) => t.searchBlob.includes(q));
}

function renderAbandonAuditPage(ab) {
  const unauthCount = ab.tasks.length;
  dom.navAbandonBadge.textContent = formatInt(unauthCount);

  dom.abUnauthorizedCount.textContent = formatInt(unauthCount);
  const unauthPct = ab.totalAbandons > 0 ? (unauthCount / ab.totalAbandons) * 100 : 0;
  dom.abUnauthorizedRate.textContent = `${formatPercent(unauthPct)} of ${formatInt(ab.totalAbandons)} total abandons`;

  dom.abUniqueAgents.textContent = formatInt(ab.uniqueAgents);
  dom.abAgentSub.textContent = `Across ${formatInt(ab.agents.length)} agent-shift entries`;

  dom.abExcusedCount.textContent = formatInt(ab.excusedCount);
  dom.abExcusedSub.textContent = "Allowed because agent lacked track cert";

  if (ab.topReason) {
    dom.abTopReason.textContent = ab.topReason[0];
    dom.abTopReasonSub.textContent = `${formatInt(ab.topReason[1])} unauthorized abandons`;
  } else {
    dom.abTopReason.textContent = "None";
    dom.abTopReasonSub.textContent = "Zero unauthorized abandons";
  }

  dom.abAgentCountBadge.textContent = `${formatInt(ab.agents.length)} agents`;

  const sortedAgents = sortArray(
    ab.agents,
    state.abAgentSort,
    new Set(["abandons", "totalTasks", "abandonRate"])
  );
  updateSortIndicators("abAgents", state.abAgentSort);

  dom.abAgentBody.textContent = "";
  if (sortedAgents.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 8;
    td.className = "table-placeholder";
    td.textContent = "Zero unauthorized abandons found for the current filter selection.";
    tr.appendChild(td);
    dom.abAgentBody.appendChild(tr);
  } else {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < sortedAgents.length; i++) {
      const a = sortedAgents[i];
      const tr = document.createElement("tr");
      const addTd = (text, cls = "") => {
        const td = document.createElement("td");
        if (cls) td.className = cls;
        td.textContent = text;
        tr.appendChild(td);
      };
      addTd(a.name);
      addTd(a.yubiKey, "mono");
      addTd(a.shift);
      addTd(formatInt(a.abandons), "num mono");
      addTd(formatInt(a.totalTasks), "num mono");
      addTd(formatPercent(a.abandonRate), "num mono");
      addTd(a.topReason);
      addTd(a.lastOpened, "mono");
      frag.appendChild(tr);
    }
    dom.abAgentBody.appendChild(frag);
  }

  const searchedTasks = getSearchedAbandonTasks(ab);
  dom.exportAbCsvBtn.disabled = searchedTasks.length === 0;
  const sortedTasks = sortArray(searchedTasks, state.abTaskSort, new Set(["openForMin"]));
  updateSortIndicators("abTasks", state.abTaskSort);

  const total = sortedTasks.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (state.abCurrentPage > totalPages) state.abCurrentPage = totalPages;
  if (state.abCurrentPage < 1) state.abCurrentPage = 1;

  const startIdx = (state.abCurrentPage - 1) * PAGE_SIZE;
  const endIdx = Math.min(total, startIdx + PAGE_SIZE);
  const pageSlice = sortedTasks.slice(startIdx, endIdx);

  dom.abPaginationInfo.textContent =
    total === 0
      ? "Showing 0–0 of 0"
      : `Showing ${formatInt(startIdx + 1)}–${formatInt(endIdx)} of ${formatInt(total)}`;
  dom.abPageIndicator.textContent = `Page ${state.abCurrentPage} / ${totalPages}`;
  dom.abPageFirstBtn.disabled = state.abCurrentPage <= 1;
  dom.abPagePrevBtn.disabled = state.abCurrentPage <= 1;
  dom.abPageNextBtn.disabled = state.abCurrentPage >= totalPages;
  dom.abPageLastBtn.disabled = state.abCurrentPage >= totalPages;

  dom.abTaskBody.textContent = "";
  if (pageSlice.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 12;
    td.className = "table-placeholder";
    td.textContent = "No unauthorized abandoned tasks match the current filters.";
    tr.appendChild(td);
    dom.abTaskBody.appendChild(tr);
    return;
  }

  const frag = document.createDocumentFragment();
  for (let i = 0; i < pageSlice.length; i++) {
    const t = pageSlice[i];
    const tr = document.createElement("tr");
    const addTd = (text, cls = "") => {
      const td = document.createElement("td");
      if (cls) td.className = cls;
      td.textContent = text;
      tr.appendChild(td);
    };
    addTd(t.opened, "mono");
    addTd(t.shiftDay, "mono");
    addTd(t.shift);
    addTd(t.name);
    addTd(t.yubiKey, "mono");
    addTd(t.stage);
    addTd(t.queue);
    addTd(t.mode);
    addTd(t.abandonReason);
    addTd(t.abandonNote);
    addTd(t.openForMin !== null ? formatDecimal(t.openForMin, 1) : "—", "num mono");

    const tdTask = document.createElement("td");
    tdTask.className = "mono";
    if (t.taskUrl) {
      const a = document.createElement("a");
      a.href = t.taskUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.className = "task-link";
      a.textContent = t.taskId || "Open Task";
      tdTask.appendChild(a);
    } else {
      tdTask.textContent = t.taskId || "—";
    }
    tr.appendChild(tdTask);
    frag.appendChild(tr);
  }
  dom.abTaskBody.appendChild(frag);
}

/* ==========================================================================
   Rendering: Deleted Objects Tracker Page
   ========================================================================== */
function getFilteredDeletedAgents(del) {
  const q = trimStr(state.delAgentSearch).toLowerCase();
  const minVal = state.delMin;
  const maxVal = state.delMax;
  return del.agents.filter((a) => {
    if (minVal !== null && a.totalDeleted < minVal) return false;
    if (maxVal !== null && a.totalDeleted > maxVal) return false;
    if (q) {
      const hay = `${a.name} ${a.yubiKey} ${a.shift}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function getSearchedDeletedTasks(del) {
  const q = trimStr(state.delTaskSearch).toLowerCase();
  if (!q) return del.tasks;
  return del.tasks.filter((t) => t.searchBlob.includes(q));
}

function renderDeletedObjectsPage(del) {
  dom.navDeletedBadge.textContent = formatInt(del.totalObjects);

  dom.delTotalObjects.textContent = formatInt(del.totalObjects);
  dom.delTotalSub.textContent = `Across ${formatInt(del.totalFilteredTasks)} LIDAR FP tasks`;

  dom.delTasksWithDeletes.textContent = formatInt(del.tasksWithDeletes);
  const taskPct = del.totalFilteredTasks > 0 ? (del.tasksWithDeletes / del.totalFilteredTasks) * 100 : 0;
  dom.delTasksSub.textContent = `${formatPercent(taskPct)} of LIDAR FP tasks`;

  const filteredAgents = getFilteredDeletedAgents(del);
  const agentsWithAnyDel = del.agents.filter((a) => a.totalDeleted > 0).length;
  dom.delAgentsCount.textContent = formatInt(filteredAgents.length);
  dom.delAgentsSub.textContent = `${formatInt(agentsWithAnyDel)} with >0 deletes • ${formatInt(del.agents.length)} LIDAR FP agents`;

  dom.delAvgPerTask.textContent = formatDecimal(del.avgPerTask, 2);
  dom.delMaxSingleSub.textContent = `Max in 1 task: ${formatInt(del.maxSingleTask)}`;

  dom.exportDelAgentsCsvBtn.disabled = filteredAgents.length === 0;
  const sortedAgents = sortArray(
    filteredAgents,
    state.delAgentSort,
    new Set([
      "totalTasks",
      "tasksWithDeletes",
      "totalDeleted",
      "avgDeleted",
      "maxDeleted",
      "objectsCreated",
      "deleteRatio",
    ])
  );
  updateSortIndicators("delAgents", state.delAgentSort);

  dom.delAgentBody.textContent = "";
  if (sortedAgents.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 10;
    td.className = "table-placeholder";
    td.textContent = "No agents match the current deleted objects range and filters.";
    tr.appendChild(td);
    dom.delAgentBody.appendChild(tr);
  } else {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < sortedAgents.length; i++) {
      const a = sortedAgents[i];
      const tr = document.createElement("tr");
      const addTd = (text, cls = "") => {
        const td = document.createElement("td");
        if (cls) td.className = cls;
        td.textContent = text;
        tr.appendChild(td);
      };
      addTd(a.name);
      addTd(a.yubiKey, "mono");
      addTd(a.shift);
      addTd(formatInt(a.totalTasks), "num mono");
      addTd(formatInt(a.tasksWithDeletes), "num mono");
      addTd(formatInt(a.totalDeleted), "num mono");
      addTd(formatDecimal(a.avgDeleted, 2), "num mono");
      addTd(formatInt(a.maxDeleted), "num mono");
      addTd(formatInt(a.objectsCreated), "num mono");
      addTd(formatPercent(a.deleteRatio, 1), "num mono");
      frag.appendChild(tr);
    }
    dom.delAgentBody.appendChild(frag);
  }

  const searchedTasks = getSearchedDeletedTasks(del);
  dom.exportDelTasksCsvBtn.disabled = searchedTasks.length === 0;
  const sortedTasks = sortArray(
    searchedTasks,
    state.delTaskSort,
    new Set(["initialObjects", "finalObjects", "objectsCreated", "deleted"])
  );
  updateSortIndicators("delTasks", state.delTaskSort);

  const total = sortedTasks.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (state.delCurrentPage > totalPages) state.delCurrentPage = totalPages;
  if (state.delCurrentPage < 1) state.delCurrentPage = 1;

  const startIdx = (state.delCurrentPage - 1) * PAGE_SIZE;
  const endIdx = Math.min(total, startIdx + PAGE_SIZE);
  const pageSlice = sortedTasks.slice(startIdx, endIdx);

  dom.delPaginationInfo.textContent =
    total === 0
      ? "Showing 0–0 of 0"
      : `Showing ${formatInt(startIdx + 1)}–${formatInt(endIdx)} of ${formatInt(total)}`;
  dom.delPageIndicator.textContent = `Page ${state.delCurrentPage} / ${totalPages}`;
  dom.delPageFirstBtn.disabled = state.delCurrentPage <= 1;
  dom.delPagePrevBtn.disabled = state.delCurrentPage <= 1;
  dom.delPageNextBtn.disabled = state.delCurrentPage >= totalPages;
  dom.delPageLastBtn.disabled = state.delCurrentPage >= totalPages;

  dom.delTaskBody.textContent = "";
  if (pageSlice.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 12;
    td.className = "table-placeholder";
    td.textContent = "No tasks with Deleted > 0 match the current filters.";
    tr.appendChild(td);
    dom.delTaskBody.appendChild(tr);
    return;
  }

  const frag = document.createDocumentFragment();
  for (let i = 0; i < pageSlice.length; i++) {
    const t = pageSlice[i];
    const tr = document.createElement("tr");
    const addTd = (text, cls = "") => {
      const td = document.createElement("td");
      if (cls) td.className = cls;
      td.textContent = text;
      tr.appendChild(td);
    };
    addTd(t.opened, "mono");
    addTd(t.shiftDay, "mono");
    addTd(t.shift);
    addTd(t.name);
    addTd(t.stage);
    addTd(t.queue);
    addTd(t.result);
    addTd(formatInt(t.initialObjects), "num mono");
    addTd(formatInt(t.finalObjects), "num mono");
    addTd(formatInt(t.objectsCreated), "num mono");
    addTd(formatInt(t.deleted), "num mono");

    const tdTask = document.createElement("td");
    tdTask.className = "mono";
    if (t.taskUrl) {
      const a = document.createElement("a");
      a.href = t.taskUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.className = "task-link";
      a.textContent = t.taskId || "Open Task";
      tdTask.appendChild(a);
    } else {
      tdTask.textContent = t.taskId || "—";
    }
    tr.appendChild(tdTask);
    frag.appendChild(tr);
  }
  dom.delTaskBody.appendChild(frag);
}

function applyFiltersAndRender({ chartMode = "none" } = {}) {
  const agg = computeFilteredAndAggregated();
  syncDatePresetChips();
  renderFilterSummary(agg.filtered.length);
  renderOverviewCommandMatrix(agg.filtered);
  renderKpis(agg.kpis);
  renderCharts(agg, chartMode);
  renderLeaderboard(agg.leaderboard);
  renderTaskTable();
  renderNotCertifiedPage(agg.notCertified);
  renderAbandonAuditPage(agg.abandonAudit);
  renderDeletedObjectsPage(agg.deletedObjects);
  renderWarningTrainingPage(agg.warningTraining);
  renderIdleTimePage(agg.filtered);
  renderOverShiftPage(agg.filtered);
}

/* ==========================================================================
   Rendering: Warning Training Page (Submitted Training Tasks)
   ========================================================================== */
function getSearchedWtTasks(wt) {
  const q = trimStr(state.wtSearch).toLowerCase();
  if (!q) return wt.tasks;
  return wt.tasks.filter((t) => t.searchBlob.includes(q));
}

function renderWarningTrainingPage(wt) {
  const subCount = wt.tasks.length;
  dom.navTrainingBadge.textContent = formatInt(subCount);

  dom.wtSubmittedCount.textContent = formatInt(subCount);
  dom.wtSubmittedSub.textContent =
    subCount > 0
      ? `${formatInt(subCount)} training task(s) submitted — action required`
      : "All clear — 0 training tasks submitted";

  dom.wtUniqueAgents.textContent = formatInt(wt.uniqueAgents);
  dom.wtAgentSub.textContent = `Across ${formatInt(wt.agents.length)} agent-queue entries`;

  dom.wtTotalExcluded.textContent = formatInt(wt.totalExcluded);
  dom.wtExcludedSub.textContent = "Safely excluded from all production KPIs & charts";

  dom.wtAgentCountBadge.textContent = `${formatInt(wt.agents.length)} agents`;

  const sortedAgents = sortArray(wt.agents, state.wtAgentSort, new Set(["submittedCount"]));
  updateSortIndicators("wtAgents", state.wtAgentSort);

  dom.wtAgentBody.textContent = "";
  if (sortedAgents.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 6;
    td.className = "table-placeholder";
    td.textContent = `All clear — 0 agents submitted a training task (${formatInt(
      wt.totalExcluded
    )} training rows safely excluded from production metrics).`;
    tr.appendChild(td);
    dom.wtAgentBody.appendChild(tr);
  } else {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < sortedAgents.length; i++) {
      const a = sortedAgents[i];
      const tr = document.createElement("tr");
      const addTd = (text, cls = "") => {
        const td = document.createElement("td");
        if (cls) td.className = cls;
        td.textContent = text;
        tr.appendChild(td);
      };
      addTd(a.name);
      addTd(a.yubiKey, "mono");
      addTd(a.shift);
      addTd(a.queue, "mono");
      addTd(formatInt(a.submittedCount), "num mono");
      addTd(a.lastOpened, "mono");
      frag.appendChild(tr);
    }
    dom.wtAgentBody.appendChild(frag);
  }

  const searchedTasks = getSearchedWtTasks(wt);
  dom.exportWtCsvBtn.disabled = searchedTasks.length === 0;
  const sortedTasks = sortArray(searchedTasks, state.wtTaskSort, new Set(["openForMin"]));
  updateSortIndicators("wtTasks", state.wtTaskSort);

  const total = sortedTasks.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (state.wtCurrentPage > totalPages) state.wtCurrentPage = totalPages;
  if (state.wtCurrentPage < 1) state.wtCurrentPage = 1;

  const startIdx = (state.wtCurrentPage - 1) * PAGE_SIZE;
  const endIdx = Math.min(total, startIdx + PAGE_SIZE);
  const pageSlice = sortedTasks.slice(startIdx, endIdx);

  dom.wtPaginationInfo.textContent =
    total === 0
      ? "Showing 0–0 of 0"
      : `Showing ${formatInt(startIdx + 1)}–${formatInt(endIdx)} of ${formatInt(total)}`;
  dom.wtPageIndicator.textContent = `Page ${state.wtCurrentPage} / ${totalPages}`;
  dom.wtPageFirstBtn.disabled = state.wtCurrentPage <= 1;
  dom.wtPagePrevBtn.disabled = state.wtCurrentPage <= 1;
  dom.wtPageNextBtn.disabled = state.wtCurrentPage >= totalPages;
  dom.wtPageLastBtn.disabled = state.wtCurrentPage >= totalPages;

  dom.wtTaskBody.textContent = "";
  if (pageSlice.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 11;
    td.className = "table-placeholder";
    td.textContent = "Zero submitted training tasks in the selected period.";
    tr.appendChild(td);
    dom.wtTaskBody.appendChild(tr);
    return;
  }

  const frag = document.createDocumentFragment();
  for (let i = 0; i < pageSlice.length; i++) {
    const t = pageSlice[i];
    const tr = document.createElement("tr");
    const addTd = (text, cls = "") => {
      const td = document.createElement("td");
      if (cls) td.className = cls;
      td.textContent = text;
      tr.appendChild(td);
    };
    addTd(t.opened, "mono");
    addTd(t.shiftDay, "mono");
    addTd(t.shift);
    addTd(t.name);
    addTd(t.yubiKey, "mono");
    addTd(t.stage);
    addTd(t.queue, "mono");
    addTd(t.mode);

    const tdRes = document.createElement("td");
    const b = document.createElement("span");
    b.className = "badge badge-danger";
    b.textContent = t.result;
    tdRes.appendChild(b);
    tr.appendChild(tdRes);

    addTd(t.openForMin !== null ? formatDecimal(t.openForMin, 1) : "—", "num mono");

    const tdTask = document.createElement("td");
    tdTask.className = "mono";
    if (t.taskUrl) {
      const a = document.createElement("a");
      a.href = t.taskUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.className = "task-link";
      a.textContent = t.taskId || "Open Task";
      tdTask.appendChild(a);
    } else {
      tdTask.textContent = t.taskId || "—";
    }
    tr.appendChild(tdTask);
    frag.appendChild(tr);
  }
  dom.wtTaskBody.appendChild(frag);
}

/* ==========================================================================
   Computation & Rendering: Idle Time & Stagnant Tasks Page
   ========================================================================== */
function computeIdleTimeData(filteredRows) {
  const minMin = Number.isFinite(state.idleMinMin) && state.idleMinMin > 0 ? state.idleMinMin : 30;
  const scope = state.idleScope || "open";
  const signalFilter = state.idleSignal || "all";

  let scopedNonViewTotal = 0;
  const allFlaggedTasks = [];

  for (let i = 0; i < filteredRows.length; i++) {
    const r = filteredRows[i];
    if (r.modeLower.includes("view")) continue;
    const isOpen = (r.result || "").toLowerCase() === "open";
    if (scope === "open" && !isOpen) continue;

    scopedNonViewTotal++;

    const gulpSec = r.gulpSeconds !== null ? r.gulpSeconds : (r.openForMin !== null ? r.openForMin * 60 : 0);
    const gulpMin = gulpSec / 60;
    if (gulpMin < minMin) continue;

    const interSec = r.interactiveSeconds !== null ? r.interactiveSeconds : 0;
    const ovhSec = r.overheadSeconds !== null ? r.overheadSeconds : 0;
    const ovhMin = ovhSec / 60;
    const timeDenom = interSec + ovhSec;
    const overheadPct = timeDenom > 0 ? (ovhSec / timeDenom) * 100 : 0;

    const initObj = r.initialObjects !== null ? r.initialObjects : 0;
    const finObj = r.finalObjects !== null ? r.finalObjects : 0;
    const netDelta = finObj - initObj;
    const created = r.objectsCreated !== null ? r.objectsCreated : 0;
    const edits = (r.attributeEdits || 0) + (r.geometryEdits || 0) + (r.deleted || 0);
    const objPerHr = gulpMin > 0 ? created / (gulpMin / 60) : 0;

    const isStuck = created === 0 || (r.initialObjects !== null && r.finalObjects !== null && finObj <= initObj);
    const isHighOverhead = overheadPct >= 40 || ovhMin >= 30;
    const isLowOutput = objPerHr < 5 && (edits > 0 || created === 0);

    if (!isStuck && !isHighOverhead && !isLowOutput) continue;

    let signalCode = "low-output";
    let signalLabel = "Long Edit / Low Output";
    if (isStuck && isHighOverhead) {
      signalCode = "stuck";
      signalLabel = "Stuck + High Idle";
    } else if (isStuck) {
      signalCode = "stuck";
      signalLabel = "Stuck Objects";
    } else if (isHighOverhead) {
      signalCode = "overhead";
      signalLabel = "High Overhead";
    }

    if (signalFilter === "stuck" && !isStuck) continue;
    if (signalFilter === "overhead" && !isHighOverhead) continue;
    if (signalFilter === "low-output" && !isLowOutput) continue;

    allFlaggedTasks.push({
      opened: r.opened || r.shiftDay || "—",
      shift: r.shift,
      name: r.name || "Unknown Agent",
      yubiKey: r.yubiKey || "—",
      yubiKeyLower: r.yubiKeyLower || "",
      stage: r.stage,
      queue: r.queue,
      result: r.result,
      signalCode,
      signalLabel,
      isStuck,
      isHighOverhead,
      isLowOutput,
      gulpMin,
      overheadMin: ovhMin,
      overheadPct,
      initObj,
      finObj,
      netDelta,
      created,
      edits,
      objPerHr,
      taskId: r.taskId || "—",
      taskUrl: r.taskUrl,
      searchBlob: `${r.name} ${r.yubiKey} ${r.shift} ${r.stage} ${r.queue} ${r.result} ${signalLabel} ${r.taskId}`.toLowerCase(),
    });
  }

  // Group per-agent summary
  const agentMap = new Map();
  let totalOvhMin = 0;
  let ovhPctSum = 0;
  let maxTask = null;

  for (const t of allFlaggedTasks) {
    totalOvhMin += t.overheadMin;
    ovhPctSum += t.overheadPct;
    if (!maxTask || t.gulpMin > maxTask.gulpMin) maxTask = t;

    const key = `${t.name}|||${t.yubiKeyLower}|||${t.shift}`;
    let ag = agentMap.get(key);
    if (!ag) {
      ag = {
        name: t.name,
        yubiKey: t.yubiKey,
        shift: t.shift,
        flaggedTasks: 0,
        stuckTasks: 0,
        totalGulpMin: 0,
        totalOverheadMin: 0,
        ovhPctSum: 0,
        totalCreated: 0,
        totalEdits: 0,
        maxGulpMin: 0,
      };
      agentMap.set(key, ag);
    }
    ag.flaggedTasks++;
    if (t.isStuck) ag.stuckTasks++;
    ag.totalGulpMin += t.gulpMin;
    ag.totalOverheadMin += t.overheadMin;
    ag.ovhPctSum += t.overheadPct;
    ag.totalCreated += t.created;
    ag.totalEdits += t.edits;
    if (t.gulpMin > ag.maxGulpMin) ag.maxGulpMin = t.gulpMin;
  }

  const agents = Array.from(agentMap.values()).map((a) => ({
    ...a,
    avgOverheadPct: a.flaggedTasks > 0 ? a.ovhPctSum / a.flaggedTasks : 0,
  }));

  return {
    scopedNonViewTotal,
    tasks: allFlaggedTasks,
    agents,
    totalOvhHours: totalOvhMin / 60,
    avgOverheadPct: allFlaggedTasks.length > 0 ? ovhPctSum / allFlaggedTasks.length : 0,
    maxTask,
  };
}

function getSearchedIdleAgents(idleData) {
  const q = trimStr(state.idleAgentSearch).toLowerCase();
  if (!q) return idleData.agents;
  return idleData.agents.filter((a) => `${a.name} ${a.yubiKey} ${a.shift}`.toLowerCase().includes(q));
}

function getSearchedIdleTasks(idleData) {
  const q = trimStr(state.idleTaskSearch).toLowerCase();
  if (!q) return idleData.tasks;
  return idleData.tasks.filter((t) => t.searchBlob.includes(q));
}

function renderIdleTimePage(filteredRows) {
  const idle = computeIdleTimeData(filteredRows || state.filteredRows);

  dom.navIdleBadge.textContent = formatInt(idle.tasks.length);
  dom.idleFlaggedCount.textContent = formatInt(idle.tasks.length);
  const pct = idle.scopedNonViewTotal > 0 ? (idle.tasks.length / idle.scopedNonViewTotal) * 100 : 0;
  const scopeLabel = state.idleScope === "open" ? "Open working tasks" : "non-View tasks";
  dom.idleFlaggedSub.textContent = `${formatPercent(pct)} of ${formatInt(idle.scopedNonViewTotal)} ${scopeLabel}`;

  const agentsWithStuck = idle.agents.filter((a) => a.stuckTasks > 0).length;
  dom.idleUniqueAgents.textContent = formatInt(idle.agents.length);
  dom.idleAgentsSub.textContent = `${formatInt(agentsWithStuck)} with stuck object count`;

  dom.idleTotalOvhHours.textContent = `${formatDecimal(idle.totalOvhHours, 1)} h`;
  dom.idleAvgOvhSub.textContent = `Avg Overhead: ${formatPercent(idle.avgOverheadPct)}`;

  if (idle.maxTask) {
    dom.idleMaxGulpMin.textContent = `${formatDecimal(idle.maxTask.gulpMin, 1)} min`;
    const deltaSign = idle.maxTask.netDelta > 0 ? `+${idle.maxTask.netDelta}` : `${idle.maxTask.netDelta}`;
    dom.idleMaxGulpSub.textContent = `${idle.maxTask.name} (${idle.maxTask.initObj}→${idle.maxTask.finObj}, Δ${deltaSign})`;
  } else {
    dom.idleMaxGulpMin.textContent = "0 min";
    dom.idleMaxGulpSub.textContent = "No flagged tasks";
  }

  // Render Agent Summary Table
  const searchedAgents = getSearchedIdleAgents(idle);
  dom.exportIdleAgentsCsvBtn.disabled = searchedAgents.length === 0;
  const sortedAgents = sortArray(
    searchedAgents,
    state.idleAgentSort,
    new Set([
      "flaggedTasks",
      "stuckTasks",
      "totalGulpMin",
      "totalOverheadMin",
      "avgOverheadPct",
      "totalCreated",
      "totalEdits",
      "maxGulpMin",
    ])
  );
  updateSortIndicators("idleAgents", state.idleAgentSort);

  dom.idleAgentBody.textContent = "";
  if (sortedAgents.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 11;
    td.className = "table-placeholder";
    td.textContent = "No agents match the current idle time threshold and filters.";
    tr.appendChild(td);
    dom.idleAgentBody.appendChild(tr);
  } else {
    const frag = document.createDocumentFragment();
    for (const a of sortedAgents) {
      const tr = document.createElement("tr");
      const addTd = (val, cls = "") => {
        const td = document.createElement("td");
        if (cls) td.className = cls;
        td.textContent = val;
        tr.appendChild(td);
      };
      addTd(a.name);
      addTd(a.yubiKey, "mono");
      addTd(a.shift);
      addTd(formatInt(a.flaggedTasks), "num mono");
      addTd(formatInt(a.stuckTasks), "num mono");
      addTd(formatDecimal(a.totalGulpMin, 1), "num mono");
      addTd(formatDecimal(a.totalOverheadMin, 1), "num mono");
      addTd(formatPercent(a.avgOverheadPct), "num mono");
      addTd(formatInt(a.totalCreated), "num mono");
      addTd(formatInt(a.totalEdits), "num mono");
      addTd(formatDecimal(a.maxGulpMin, 1), "num mono");
      frag.appendChild(tr);
    }
    dom.idleAgentBody.appendChild(frag);
  }

  // Render Task-Level Log Table
  const searchedTasks = getSearchedIdleTasks(idle);
  dom.exportIdleTasksCsvBtn.disabled = searchedTasks.length === 0;
  const sortedTasks = sortArray(
    searchedTasks,
    state.idleTaskSort,
    new Set(["gulpMin", "overheadMin", "netDelta", "created", "edits"])
  );
  updateSortIndicators("idleTasks", state.idleTaskSort);

  const total = sortedTasks.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (state.idleCurrentPage > totalPages) state.idleCurrentPage = totalPages;
  if (state.idleCurrentPage < 1) state.idleCurrentPage = 1;

  const startIdx = (state.idleCurrentPage - 1) * PAGE_SIZE;
  const endIdx = Math.min(startIdx + PAGE_SIZE, total);
  const pageSlice = sortedTasks.slice(startIdx, endIdx);

  dom.idlePaginationInfo.textContent =
    total === 0
      ? "Showing 0–0 of 0"
      : `Showing ${formatInt(startIdx + 1)}–${formatInt(endIdx)} of ${formatInt(total)}`;
  dom.idlePageIndicator.textContent = `Page ${state.idleCurrentPage} / ${totalPages}`;
  dom.idlePageFirstBtn.disabled = state.idleCurrentPage <= 1;
  dom.idlePagePrevBtn.disabled = state.idleCurrentPage <= 1;
  dom.idlePageNextBtn.disabled = state.idleCurrentPage >= totalPages;
  dom.idlePageLastBtn.disabled = state.idleCurrentPage >= totalPages;

  dom.idleTaskBody.textContent = "";
  if (pageSlice.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 12;
    td.className = "table-placeholder";
    td.textContent = "No idle or stagnant tasks match the current filters.";
    tr.appendChild(td);
    dom.idleTaskBody.appendChild(tr);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const t of pageSlice) {
    const tr = document.createElement("tr");
    const addTd = (val, cls = "") => {
      const td = document.createElement("td");
      if (cls) td.className = cls;
      td.textContent = val;
      tr.appendChild(td);
    };
    addTd(t.opened, "mono");
    addTd(t.shift);
    addTd(t.name);
    addTd(t.stage);

    const tdStatus = document.createElement("td");
    const stPill = document.createElement("span");
    stPill.className = `status-pill ${t.result.toLowerCase() === "open" ? "status-open" : "status-completed"}`;
    stPill.textContent = t.result;
    tdStatus.appendChild(stPill);
    tr.appendChild(tdStatus);

    const tdSig = document.createElement("td");
    const sigPill = document.createElement("span");
    sigPill.className = `status-pill ${t.isStuck ? "status-abandoned" : "status-skipped"}`;
    sigPill.textContent = t.signalLabel;
    tdSig.appendChild(sigPill);
    tr.appendChild(tdSig);

    addTd(formatDecimal(t.gulpMin, 1), "num mono");
    addTd(`${formatDecimal(t.overheadMin, 1)}m (${formatPercent(t.overheadPct)})`, "num mono");
    const deltaSign = t.netDelta > 0 ? `+${t.netDelta}` : `${t.netDelta}`;
    addTd(`${t.initObj} → ${t.finObj} (${deltaSign})`, "num mono");
    addTd(formatInt(t.created), "num mono");
    addTd(formatInt(t.edits), "num mono");

    const tdTask = document.createElement("td");
    tdTask.className = "mono";
    if (t.taskUrl) {
      const a = document.createElement("a");
      a.href = t.taskUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.className = "task-link";
      a.textContent = t.taskId || "Open Task";
      tdTask.appendChild(a);
    } else {
      tdTask.textContent = t.taskId || "—";
    }
    tr.appendChild(tdTask);
    frag.appendChild(tr);
  }
  dom.idleTaskBody.appendChild(frag);
}

function exportIdleAgentsCsv() {
  const idle = computeIdleTimeData(state.filteredRows);
  const agents = getSearchedIdleAgents(idle);
  const headers = [
    "Name", "YubiKey", "Shift", "Flagged Tasks", "Stuck Tasks",
    "Total Gulp (min)", "Total Overhead (min)", "Avg Overhead %",
    "Objects Created", "Total Edits", "Longest Task (min)",
  ];
  const lines = [headers.map(csvEscape).join(",")];
  for (const a of agents) {
    lines.push([
      a.name, a.yubiKey, a.shift, a.flaggedTasks, a.stuckTasks,
      formatDecimal(a.totalGulpMin, 1), formatDecimal(a.totalOverheadMin, 1),
      formatDecimal(a.avgOverheadPct, 1), a.totalCreated, a.totalEdits,
      formatDecimal(a.maxGulpMin, 1),
    ].map(csvEscape).join(","));
  }
  triggerCsvDownload(lines, "meti-idle-time-agents");
  showToast(`Exported ${formatInt(agents.length)} idle-time agent rows to CSV.`, "success");
}

function exportIdleTasksCsv() {
  const idle = computeIdleTimeData(state.filteredRows);
  const tasks = getSearchedIdleTasks(idle);
  const headers = [
    "Opened", "Shift", "Name", "YubiKey", "Stage", "Queue", "Status", "Signal",
    "Gulp (min)", "Overhead (min)", "Overhead %", "Initial Objects", "Final Objects",
    "Net Delta", "Objects Created", "Total Edits", "Task ID", "Task URL",
  ];
  const lines = [headers.map(csvEscape).join(",")];
  for (const t of tasks) {
    lines.push([
      t.opened, t.shift, t.name, t.yubiKey, t.stage, t.queue, t.result, t.signalLabel,
      formatDecimal(t.gulpMin, 1), formatDecimal(t.overheadMin, 1), formatDecimal(t.overheadPct, 1),
      t.initObj, t.finObj, t.netDelta, t.created, t.edits, t.taskId, t.taskUrl || "",
    ].map(csvEscape).join(","));
  }
  triggerCsvDownload(lines, "meti-idle-time-tasks");
  showToast(`Exported ${formatInt(tasks.length)} idle-time tasks to CSV.`, "success");
}

/* ==========================================================================
   Computation & Rendering: Over Shift Audit Page (Room-Based Schedule)
   ========================================================================== */
function getRoomShiftEnd(shift, room, openedDt) {
  if (!openedDt) return null;
  const sLow = (shift || "").toLowerCase();
  const extraMin = room === "102" ? 30 : 0;
  const yr = openedDt.getFullYear();
  const mo = openedDt.getMonth();
  const dy = openedDt.getDate();
  const hr = openedDt.getHours();

  if (sLow.includes("overnight")) {
    const shiftDayOffset = hr >= 22 ? 1 : 0;
    const endDt = new Date(yr, mo, dy + shiftDayOffset, 8, extraMin, 0);
    return { endDt, label: extraMin === 30 ? "08:30 AM" : "08:00 AM" };
  }
  if (sLow.includes("morning")) {
    const endDt = new Date(yr, mo, dy, 16, extraMin, 0);
    return { endDt, label: extraMin === 30 ? "04:30 PM" : "04:00 PM" };
  }
  if (sLow.includes("night")) {
    const dayOffset = hr < 7 ? 0 : 1;
    const endDt = new Date(yr, mo, dy + dayOffset, 0, extraMin, 0);
    return { endDt, label: extraMin === 30 ? "12:30 AM" : "12:00 AM" };
  }
  return null;
}

function computeOverShiftData(filteredRows) {
  const grace = Number.isFinite(state.osGraceMin) ? state.osGraceMin : 5;
  const typeFilter = state.osType || "all";

  const tasks = [];
  let lateSubmitCount = 0;
  let newTaskCount = 0;
  let totalOverMin = 0;

  for (let i = 0; i < filteredRows.length; i++) {
    const r = filteredRows[i];
    if (r.modeLower.includes("view")) continue;
    if (r.resultBucket !== "completed") continue;
    if (!r.openedDt || !r.closedDt) continue;

    const sched = getRoomShiftEnd(r.shift, r.room, r.openedDt);
    if (!sched) continue;

    const overMin = (r.closedDt.getTime() - sched.endDt.getTime()) / 60000;
    if (overMin <= grace) continue;

    const isNewTask = r.openedDt.getTime() > sched.endDt.getTime();
    const typeCode = isNewTask ? "new-task" : "late-submit";
    const typeLabel = isNewTask ? "New Task Over Shift" : "Late Submit";

    if (typeFilter !== "all" && typeFilter !== typeCode) continue;

    if (isNewTask) newTaskCount++;
    else lateSubmitCount++;
    totalOverMin += overMin;

    tasks.push({
      opened: r.opened || "—",
      closed: r.closed || "—",
      shift: r.shift,
      room: r.room,
      pc: r.pc || "—",
      name: r.name || "Unknown Agent",
      yubiKey: r.yubiKey || "—",
      yubiKeyLower: r.yubiKeyLower || "",
      stage: r.stage,
      shiftEndLabel: sched.label,
      overMin,
      typeCode,
      typeLabel,
      taskId: r.taskId || "—",
      taskUrl: r.taskUrl,
      searchBlob: `${r.name} ${r.yubiKey} ${r.shift} ${r.room} ${r.pc} ${r.stage} ${typeLabel} ${r.taskId}`.toLowerCase(),
    });
  }

  const agentMap = new Map();
  for (const t of tasks) {
    const key = `${t.name}|||${t.yubiKeyLower}|||${t.shift}|||${t.room}`;
    let ag = agentMap.get(key);
    if (!ag) {
      ag = {
        name: t.name,
        yubiKey: t.yubiKey,
        shift: t.shift,
        room: t.room,
        tasks: 0,
        lateSubmits: 0,
        newTasks: 0,
        maxOverMin: 0,
        lastClosed: t.closed,
      };
      agentMap.set(key, ag);
    }
    ag.tasks++;
    if (t.typeCode === "late-submit") ag.lateSubmits++;
    else ag.newTasks++;
    if (t.overMin > ag.maxOverMin) ag.maxOverMin = t.overMin;
    if (t.closed > ag.lastClosed) ag.lastClosed = t.closed;
  }

  return {
    tasks,
    agents: Array.from(agentMap.values()),
    lateSubmitCount,
    newTaskCount,
    totalOverHours: totalOverMin / 60,
    avgOverMin: tasks.length > 0 ? totalOverMin / tasks.length : 0,
  };
}

function getSearchedOsAgents(os) {
  const q = trimStr(state.osAgentSearch).toLowerCase();
  if (!q) return os.agents;
  return os.agents.filter((a) => `${a.name} ${a.yubiKey} ${a.shift} ${a.room}`.toLowerCase().includes(q));
}

function getSearchedOsTasks(os) {
  const q = trimStr(state.osTaskSearch).toLowerCase();
  if (!q) return os.tasks;
  return os.tasks.filter((t) => t.searchBlob.includes(q));
}

function renderOverShiftPage(filteredRows) {
  const os = computeOverShiftData(filteredRows || state.filteredRows);

  if (dom.navOverShiftBadge) dom.navOverShiftBadge.textContent = formatInt(os.tasks.length);
  dom.osTotalCount.textContent = formatInt(os.tasks.length);
  dom.osTotalSub.textContent = `Grace period: ${state.osGraceMin} min past room end`;
  dom.osUniqueAgents.textContent = formatInt(os.agents.length);
  dom.osTypeSub.textContent = `${formatInt(os.newTaskCount)} New Task • ${formatInt(os.lateSubmitCount)} Late Submit`;
  dom.osTotalHours.textContent = `${formatDecimal(os.totalOverHours, 1)} h`;
  dom.osAvgOverSub.textContent = `Avg: ${formatDecimal(os.avgOverMin, 1)} min past shift end`;

  const searchedAgents = getSearchedOsAgents(os);
  dom.exportOsAgentsCsvBtn.disabled = searchedAgents.length === 0;
  const sortedAgents = sortArray(
    searchedAgents,
    state.osAgentSort,
    new Set(["tasks", "lateSubmits", "newTasks", "maxOverMin"])
  );
  updateSortIndicators("osAgents", state.osAgentSort);

  dom.osAgentBody.textContent = "";
  if (sortedAgents.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 9;
    td.className = "table-placeholder";
    td.textContent = "No over shift agents match the current filters.";
    tr.appendChild(td);
    dom.osAgentBody.appendChild(tr);
  } else {
    const frag = document.createDocumentFragment();
    for (const a of sortedAgents) {
      const tr = document.createElement("tr");
      const addTd = (val, cls = "") => {
        const td = document.createElement("td");
        if (cls) td.className = cls;
        td.textContent = val;
        tr.appendChild(td);
      };
      addTd(a.name);
      addTd(a.yubiKey, "mono");
      addTd(a.shift);
      addTd(a.room, "mono");
      addTd(formatInt(a.tasks), "num mono");
      addTd(formatInt(a.lateSubmits), "num mono");
      addTd(formatInt(a.newTasks), "num mono");
      addTd(`+${formatDecimal(a.maxOverMin, 1)}`, "num mono");
      addTd(a.lastClosed, "mono");
      frag.appendChild(tr);
    }
    dom.osAgentBody.appendChild(frag);
  }

  const searchedTasks = getSearchedOsTasks(os);
  dom.exportOsTasksCsvBtn.disabled = searchedTasks.length === 0;
  const sortedTasks = sortArray(searchedTasks, state.osTaskSort, new Set(["overMin"]));
  updateSortIndicators("osTasks", state.osTaskSort);

  const total = sortedTasks.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (state.osCurrentPage > totalPages) state.osCurrentPage = totalPages;
  if (state.osCurrentPage < 1) state.osCurrentPage = 1;

  const startIdx = (state.osCurrentPage - 1) * PAGE_SIZE;
  const endIdx = Math.min(startIdx + PAGE_SIZE, total);
  const pageSlice = sortedTasks.slice(startIdx, endIdx);

  dom.osPaginationInfo.textContent =
    total === 0
      ? "Showing 0–0 of 0"
      : `Showing ${formatInt(startIdx + 1)}–${formatInt(endIdx)} of ${formatInt(total)}`;
  dom.osPageIndicator.textContent = `Page ${state.osCurrentPage} / ${totalPages}`;
  dom.osPageFirstBtn.disabled = state.osCurrentPage <= 1;
  dom.osPagePrevBtn.disabled = state.osCurrentPage <= 1;
  dom.osPageNextBtn.disabled = state.osCurrentPage >= totalPages;
  dom.osPageLastBtn.disabled = state.osCurrentPage >= totalPages;

  dom.osTaskBody.textContent = "";
  if (pageSlice.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 10;
    td.className = "table-placeholder";
    td.textContent = "No over shift tasks match the current filters.";
    tr.appendChild(td);
    dom.osTaskBody.appendChild(tr);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const t of pageSlice) {
    const tr = document.createElement("tr");
    const addTd = (val, cls = "") => {
      const td = document.createElement("td");
      if (cls) td.className = cls;
      td.textContent = val;
      tr.appendChild(td);
    };
    addTd(t.opened, "mono");
    addTd(t.closed, "mono");
    addTd(t.shift);
    addTd(t.room, "mono");
    addTd(t.name);
    addTd(t.stage);
    addTd(t.shiftEndLabel, "mono");
    addTd(`+${formatDecimal(t.overMin, 1)}`, "num mono");

    const tdType = document.createElement("td");
    const pill = document.createElement("span");
    pill.className = `status-pill ${t.typeCode === "new-task" ? "status-abandoned" : "status-skipped"}`;
    pill.textContent = t.typeLabel;
    tdType.appendChild(pill);
    tr.appendChild(tdType);

    const tdTask = document.createElement("td");
    tdTask.className = "mono";
    if (t.taskUrl) {
      const a = document.createElement("a");
      a.href = t.taskUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.className = "task-link";
      a.textContent = t.taskId || "Open Task";
      tdTask.appendChild(a);
    } else {
      tdTask.textContent = t.taskId || "—";
    }
    tr.appendChild(tdTask);
    frag.appendChild(tr);
  }
  dom.osTaskBody.appendChild(frag);
}

function exportOsAgentsCsv() {
  const os = computeOverShiftData(state.filteredRows);
  const agents = getSearchedOsAgents(os);
  const headers = ["Name", "YubiKey", "Shift", "Room", "Over Shift Tasks", "Late Submit", "New After Shift", "Max Over (min)", "Last Submit"];
  const lines = [headers.map(csvEscape).join(",")];
  for (const a of agents) {
    lines.push([a.name, a.yubiKey, a.shift, a.room, a.tasks, a.lateSubmits, a.newTasks, formatDecimal(a.maxOverMin, 1), a.lastClosed].map(csvEscape).join(","));
  }
  triggerCsvDownload(lines, "meti-over-shift-agents");
  showToast(`Exported ${formatInt(agents.length)} over shift agent rows to CSV.`, "success");
}

function exportOsTasksCsv() {
  const os = computeOverShiftData(state.filteredRows);
  const tasks = getSearchedOsTasks(os);
  const headers = ["Opened", "Closed", "Shift", "Room", "PC", "Name", "YubiKey", "Stage", "Shift End", "Over By (min)", "Type", "Task ID", "Task URL"];
  const lines = [headers.map(csvEscape).join(",")];
  for (const t of tasks) {
    lines.push([t.opened, t.closed, t.shift, t.room, t.pc, t.name, t.yubiKey, t.stage, t.shiftEndLabel, formatDecimal(t.overMin, 1), t.typeLabel, t.taskId, t.taskUrl || ""].map(csvEscape).join(","));
  }
  triggerCsvDownload(lines, "meti-over-shift-tasks");
  showToast(`Exported ${formatInt(tasks.length)} over shift tasks to CSV.`, "success");
}

/* ==========================================================================
   Page Switching
   ========================================================================== */
function switchPage(pageName) {
  state.activePage = pageName;
  const pages = [
    ["overview", dom.pageOverview, dom.navOverviewBtn],
    ["not-certified", dom.pageNotCertified, dom.navNotCertBtn],
    ["abandon-audit", dom.pageAbandonAudit, dom.navAbandonBtn],
    ["deleted-objects", dom.pageDeletedObjects, dom.navDeletedBtn],
    ["warning-training", dom.pageWarningTraining, dom.navTrainingBtn],
    ["idle-time", dom.pageIdleTime, dom.navIdleBtn],
  ];

  for (const [key, panelEl, btnEl] of pages) {
    const active = pageName === key;
    if (panelEl) panelEl.classList.toggle("hidden", !active);
    if (btnEl) {
      btnEl.classList.toggle("active", active);
      btnEl.setAttribute("aria-selected", String(active));
    }
  }

  if (pageName === "overview" && state.hasLoadedOnce) {
    Object.values(state.charts).forEach((ch) => {
      if (ch) ch.resize();
    });
  }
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
  state.abSearch = "";
  state.delAgentSearch = "";
  state.delTaskSearch = "";
  state.currentPage = 1;
  state.ncCurrentPage = 1;
  state.abCurrentPage = 1;
  state.delCurrentPage = 1;
  applyFiltersAndRender({ chartMode: "none" });
}

/* ==========================================================================
   CSV Exports (RFC-4180, Excluding National ID for Privacy)
   ========================================================================== */
function csvEscape(val) {
  const s = val == null ? "" : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function triggerCsvDownload(lines, filenamePrefix) {
  const csvContent = "\uFEFF" + lines.join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filenamePrefix}-${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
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

  triggerCsvDownload(lines, "meeg-operations-filtered");
  showToast(`Exported ${formatInt(rowsToExport.length)} filtered rows to CSV.`, "success");
}

function exportNotCertifiedCsv() {
  const nc = computeFilteredAndAggregated().notCertified;
  const rowsToExport = getFilteredNcTasks(nc);
  if (rowsToExport.length === 0) {
    showToast("No non-certified rows to export.", "warn");
    return;
  }

  const headers = [
    "Opened",
    "Shift Day",
    "Shift",
    "Name",
    "YubiKey",
    "Tool",
    "Queue",
    "Stage",
    "Mode",
    "Required Cert",
    "Violation Reason",
    "Result",
    "Task ID",
    "Task URL",
  ];
  const lines = [headers.map(csvEscape).join(",")];
  for (let i = 0; i < rowsToExport.length; i++) {
    const r = rowsToExport[i];
    lines.push(
      [
        r.opened,
        r.shiftDay,
        r.shift,
        r.name,
        r.yubiKey,
        r.tool,
        r.raw["Queue"] || "",
        r.stage,
        r.mode,
        r.category,
        r.reason,
        r.result,
        r.taskId,
        r.taskUrl,
      ]
        .map(csvEscape)
        .join(",")
    );
  }

  triggerCsvDownload(lines, "meeg-not-certified");
  showToast(`Exported ${formatInt(rowsToExport.length)} non-certified rows to CSV.`, "success");
}

/* ==========================================================================
   Toast Notifications
   ========================================================================== */
function exportAbandonAuditCsv() {
  const ab = computeFilteredAndAggregated().abandonAudit;
  const tasks = getSearchedAbandonTasks(ab);
  if (!tasks.length) return;
  const headers = [
    "Opened", "Shift Day", "Shift", "Name", "YubiKey", "Stage",
    "Queue", "Mode", "Abandon Reason", "Abandon Note", "Open For (min)", "Task ID", "Task URL",
  ];
  const lines = [headers.map(csvEscape).join(",")];
  for (const t of tasks) {
    lines.push([
      t.opened, t.shiftDay, t.shift, t.name, t.yubiKey, t.stage,
      t.queue, t.mode, t.abandonReason, t.abandonNote,
      t.openForMin !== null ? t.openForMin : "", t.taskId, t.taskUrl || "",
    ].map(csvEscape).join(","));
  }
  triggerCsvDownload(lines, "meeg-unauthorized-abandons");
  showToast(`Exported ${formatInt(tasks.length)} unauthorized abandons to CSV.`, "success");
}

function exportDeletedAgentsCsv() {
  const del = computeFilteredAndAggregated().deletedObjects;
  const agents = getFilteredDeletedAgents(del);
  if (!agents.length) return;
  const headers = [
    "Name", "YubiKey", "Shift", "Total Tasks", "Tasks With Deletes",
    "Total Deleted", "Avg Deleted / Task", "Max Deleted in 1 Task", "Objects Created", "Delete Ratio %",
  ];
  const lines = [headers.map(csvEscape).join(",")];
  for (const a of agents) {
    lines.push([
      a.name, a.yubiKey, a.shift, a.totalTasks, a.tasksWithDeletes,
      a.totalDeleted, formatDecimal(a.avgDeleted, 2), a.maxDeleted,
      a.objectsCreated, formatDecimal(a.deleteRatio, 1),
    ].map(csvEscape).join(","));
  }
  triggerCsvDownload(lines, "meeg-deleted-objects-by-agent");
  showToast(`Exported ${formatInt(agents.length)} agent deleted-objects rows to CSV.`, "success");
}

function exportDeletedTasksCsv() {
  const del = computeFilteredAndAggregated().deletedObjects;
  const tasks = getSearchedDeletedTasks(del);
  if (!tasks.length) return;
  const headers = [
    "Opened", "Shift Day", "Shift", "Name", "YubiKey", "Stage",
    "Queue", "Result", "Initial Objects", "Final Objects", "Objects Created", "Deleted", "Task ID", "Task URL",
  ];
  const lines = [headers.map(csvEscape).join(",")];
  for (const t of tasks) {
    lines.push([
      t.opened, t.shiftDay, t.shift, t.name, t.yubiKey, t.stage,
      t.queue, t.result, t.initialObjects, t.finalObjects, t.objectsCreated,
      t.deleted, t.taskId, t.taskUrl || "",
    ].map(csvEscape).join(","));
  }
  triggerCsvDownload(lines, "meeg-deleted-objects-tasks");
  showToast(`Exported ${formatInt(tasks.length)} tasks with deleted objects to CSV.`, "success");
}

function exportWarningTrainingCsv() {
  const wt = computeFilteredAndAggregated().warningTraining;
  const tasks = getSearchedWtTasks(wt);
  if (!tasks.length) return;
  const headers = [
    "Opened", "Shift Day", "Shift", "Name", "YubiKey", "Stage",
    "Training Queue", "Mode", "Result", "Open For (min)", "Task ID", "Task URL",
  ];
  const lines = [headers.map(csvEscape).join(",")];
  for (const t of tasks) {
    lines.push([
      t.opened, t.shiftDay, t.shift, t.name, t.yubiKey, t.stage,
      t.queue, t.mode, t.result, t.openForMin !== null ? t.openForMin : "", t.taskId, t.taskUrl || "",
    ].map(csvEscape).join(","));
  }
  triggerCsvDownload(lines, "meeg-warning-training");
  showToast(`Exported ${formatInt(tasks.length)} submitted training alerts to CSV.`, "success");
}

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
    openedStart: "",
    openedEnd: "",
    timeStart: "",
    timeEnd: "",
    shiftWindow: "",
    shiftDay: "",
    shift: "",
    room: "",
    project: "",
    queue: "",
    stage: "",
    mode: "",
    result: "",
    flagged: "",
    name: "",
    reason: "",
  };
  state.tableSearch = "";
  state.ncSearch = "";
  state.ncCategoryFilter = "";
  state.currentPage = 1;
  state.ncCurrentPage = 1;

  dom.filterOpenedStart.value = "";
  dom.filterOpenedEnd.value = "";
  dom.filterTimeStart.value = "";
  dom.filterTimeEnd.value = "";
  document.querySelectorAll("[data-shift-win]").forEach((b) => b.classList.remove("active"));
  dom.filterShiftDay.value = "";
  dom.filterShift.value = "";
  dom.filterRoom.value = "";
  dom.filterProject.value = "";
  dom.filterQueue.value = "";
  dom.filterStage.value = "";
  dom.filterMode.value = "";
  dom.filterResult.value = "";
  dom.filterFlagged.value = "";
  dom.filterNameInput.value = "";
  dom.clearNameBtn.classList.add("hidden");
  dom.tableSearchInput.value = "";
  dom.ncSearchInput.value = "";
  dom.abSearchInput.value = "";
  dom.delAgentSearchInput.value = "";
  dom.delTaskSearchInput.value = "";
  dom.wtSearchInput.value = "";

  document.querySelectorAll(".pill-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.ncCat === "");
  });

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
  // Page Tabs
  dom.navOverviewBtn.addEventListener("click", () => switchPage("overview"));
  dom.navNotCertBtn.addEventListener("click", () => switchPage("not-certified"));
  dom.navAbandonBtn.addEventListener("click", () => switchPage("abandon-audit"));
  dom.navDeletedBtn.addEventListener("click", () => switchPage("deleted-objects"));
  dom.navTrainingBtn.addEventListener("click", () => switchPage("warning-training"));
  dom.navIdleBtn.addEventListener("click", () => switchPage("idle-time"));

  // Quick Date Presets (Today / Yesterday / All)
  const applyDatePreset = (preset) => {
    if (preset === "today") {
      const d = getLocalIsoDate(0);
      state.filters.openedStart = d;
      state.filters.openedEnd = d;
    } else if (preset === "yesterday") {
      const d = getLocalIsoDate(-1);
      state.filters.openedStart = d;
      state.filters.openedEnd = d;
    } else {
      state.filters.openedStart = "";
      state.filters.openedEnd = "";
    }
    state.filters.timeStart = "";
    state.filters.timeEnd = "";
    state.filters.shiftWindow = "";
    dom.filterOpenedStart.value = state.filters.openedStart;
    dom.filterOpenedEnd.value = state.filters.openedEnd;
    if (dom.filterTimeStart) dom.filterTimeStart.value = "";
    if (dom.filterTimeEnd) dom.filterTimeEnd.value = "";
    document.querySelectorAll("[data-shift-win]").forEach((b) => b.classList.remove("active"));
    state.currentPage = 1;
    state.ncCurrentPage = 1;
    state.abCurrentPage = 1;
    state.delCurrentPage = 1;
    applyFiltersAndRender({ chartMode: "none" });
  };
  dom.presetTodayBtn.addEventListener("click", () => applyDatePreset("today"));
  dom.presetYesterdayBtn.addEventListener("click", () => applyDatePreset("yesterday"));
  dom.presetAllDatesBtn.addEventListener("click", () => applyDatePreset("all"));

  // Header Controls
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

  // Filters (Opened Date primary + Shift Day additional + 7 other dimensions)
  const filterBindings = [
    [dom.filterOpenedStart, "openedStart", "change"],
    [dom.filterOpenedEnd, "openedEnd", "change"],
    [dom.filterTimeStart, "timeStart", "change"],
    [dom.filterTimeEnd, "timeEnd", "change"],
    [dom.filterShiftDay, "shiftDay", "change"],
    [dom.filterShift, "shift", "change"],
    [dom.filterRoom, "room", "change"],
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
      state.ncCurrentPage = 1;
      applyFiltersAndRender({ chartMode: "none" });
    });
  }

  // Searchable Name Combobox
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

  // Overview Table Search & Export
  const debouncedTableSearch = debounce(() => {
    state.tableSearch = dom.tableSearchInput.value;
    state.currentPage = 1;
    renderFilterSummary(state.filteredRows.length);
    renderTaskTable();
  }, 180);
  dom.tableSearchInput.addEventListener("input", debouncedTableSearch);
  dom.exportCsvBtn.addEventListener("click", exportFilteredCsv);

  // Not Certified Search, Category Pills & Export
  const debouncedNcSearch = debounce(() => {
    state.ncSearch = dom.ncSearchInput.value;
    state.ncCurrentPage = 1;
    renderNotCertifiedPage(computeFilteredAndAggregated().notCertified);
  }, 180);
  dom.ncSearchInput.addEventListener("input", debouncedNcSearch);
  dom.exportNcCsvBtn.addEventListener("click", exportNotCertifiedCsv);

  document.querySelectorAll("[data-nc-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.ncCategoryFilter = btn.dataset.ncCat || "";
      state.ncCurrentPage = 1;
      document.querySelectorAll("[data-nc-cat]").forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
      renderNotCertifiedPage(computeFilteredAndAggregated().notCertified);
    });
  });

  // Abandon Audit Search & Export
  const debouncedAbSearch = debounce(() => {
    state.abSearch = dom.abSearchInput.value;
    state.abCurrentPage = 1;
    renderAbandonAuditPage(computeFilteredAndAggregated().abandonAudit);
  }, 180);
  dom.abSearchInput.addEventListener("input", debouncedAbSearch);
  dom.exportAbCsvBtn.addEventListener("click", exportAbandonAuditCsv);

  // Deleted Objects Range Inputs, Presets, Search & Exports
  const syncDeletedRangeFromInputs = debounce(() => {
    const rawMin = dom.delMinInput.value.trim();
    const rawMax = dom.delMaxInput.value.trim();
    state.delMin = rawMin === "" ? null : Math.max(0, Number(rawMin));
    state.delMax = rawMax === "" ? null : Math.max(0, Number(rawMax));
    state.delPreset = "custom";
    document.querySelectorAll("[data-del-preset]").forEach((b) => b.classList.remove("active"));
    renderDeletedObjectsPage(computeFilteredAndAggregated().deletedObjects);
  }, 160);
  dom.delMinInput.addEventListener("input", syncDeletedRangeFromInputs);
  dom.delMaxInput.addEventListener("input", syncDeletedRangeFromInputs);

  document.querySelectorAll("[data-del-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const preset = btn.dataset.delPreset || "all";
      state.delPreset = preset;
      if (preset === "all") {
        state.delMin = null;
        state.delMax = null;
      } else if (preset === "gte50") {
        state.delMin = 50;
        state.delMax = null;
      } else if (preset === "gte100") {
        state.delMin = 100;
        state.delMax = null;
      } else if (preset === "gte200") {
        state.delMin = 200;
        state.delMax = null;
      } else if (preset === "gte500") {
        state.delMin = 500;
        state.delMax = null;
      } else if (preset === "gte1000") {
        state.delMin = 1000;
        state.delMax = null;
      }
      dom.delMinInput.value = state.delMin !== null ? String(state.delMin) : "";
      dom.delMaxInput.value = state.delMax !== null ? String(state.delMax) : "";
      document.querySelectorAll("[data-del-preset]").forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
      renderDeletedObjectsPage(computeFilteredAndAggregated().deletedObjects);
    });
  });

  const debouncedDelAgentSearch = debounce(() => {
    state.delAgentSearch = dom.delAgentSearchInput.value;
    renderDeletedObjectsPage(computeFilteredAndAggregated().deletedObjects);
  }, 180);
  dom.delAgentSearchInput.addEventListener("input", debouncedDelAgentSearch);

  const debouncedDelTaskSearch = debounce(() => {
    state.delTaskSearch = dom.delTaskSearchInput.value;
    state.delCurrentPage = 1;
    renderDeletedObjectsPage(computeFilteredAndAggregated().deletedObjects);
  }, 180);
  dom.delTaskSearchInput.addEventListener("input", debouncedDelTaskSearch);

  dom.exportDelAgentsCsvBtn.addEventListener("click", exportDeletedAgentsCsv);
  dom.exportDelTasksCsvBtn.addEventListener("click", exportDeletedTasksCsv);

  // Abandon Audit Pagination
  dom.abPageFirstBtn.addEventListener("click", () => {
    state.abCurrentPage = 1;
    renderAbandonAuditPage(computeFilteredAndAggregated().abandonAudit);
  });
  dom.abPagePrevBtn.addEventListener("click", () => {
    state.abCurrentPage = Math.max(1, state.abCurrentPage - 1);
    renderAbandonAuditPage(computeFilteredAndAggregated().abandonAudit);
  });
  dom.abPageNextBtn.addEventListener("click", () => {
    state.abCurrentPage++;
    renderAbandonAuditPage(computeFilteredAndAggregated().abandonAudit);
  });
  dom.abPageLastBtn.addEventListener("click", () => {
    const ab = computeFilteredAndAggregated().abandonAudit;
    state.abCurrentPage = Math.max(1, Math.ceil(getSearchedAbandonTasks(ab).length / PAGE_SIZE));
    renderAbandonAuditPage(ab);
  });

  // Deleted Objects Task Pagination
  dom.delPageFirstBtn.addEventListener("click", () => {
    state.delCurrentPage = 1;
    renderDeletedObjectsPage(computeFilteredAndAggregated().deletedObjects);
  });
  dom.delPagePrevBtn.addEventListener("click", () => {
    state.delCurrentPage = Math.max(1, state.delCurrentPage - 1);
    renderDeletedObjectsPage(computeFilteredAndAggregated().deletedObjects);
  });
  dom.delPageNextBtn.addEventListener("click", () => {
    state.delCurrentPage++;
    renderDeletedObjectsPage(computeFilteredAndAggregated().deletedObjects);
  });
  dom.delPageLastBtn.addEventListener("click", () => {
    const del = computeFilteredAndAggregated().deletedObjects;
    state.delCurrentPage = Math.max(1, Math.ceil(getSearchedDeletedTasks(del).length / PAGE_SIZE));
    renderDeletedObjectsPage(del);
  });

  // Warning Training Search, Export & Pagination
  const debouncedWtSearch = debounce(() => {
    state.wtSearch = dom.wtSearchInput.value;
    state.wtCurrentPage = 1;
    renderWarningTrainingPage(computeFilteredAndAggregated().warningTraining);
  }, 180);
  dom.wtSearchInput.addEventListener("input", debouncedWtSearch);
  dom.exportWtCsvBtn.addEventListener("click", exportWarningTrainingCsv);

  dom.wtPageFirstBtn.addEventListener("click", () => {
    state.wtCurrentPage = 1;
    renderWarningTrainingPage(computeFilteredAndAggregated().warningTraining);
  });
  dom.wtPagePrevBtn.addEventListener("click", () => {
    state.wtCurrentPage = Math.max(1, state.wtCurrentPage - 1);
    renderWarningTrainingPage(computeFilteredAndAggregated().warningTraining);
  });
  dom.wtPageNextBtn.addEventListener("click", () => {
    state.wtCurrentPage++;
    renderWarningTrainingPage(computeFilteredAndAggregated().warningTraining);
  });
  dom.wtPageLastBtn.addEventListener("click", () => {
    const wt = computeFilteredAndAggregated().warningTraining;
    state.wtCurrentPage = Math.max(1, Math.ceil(getSearchedWtTasks(wt).length / PAGE_SIZE));
    renderWarningTrainingPage(wt);
  });

  // Sortable Table Headers (All 4 Tables)
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".sort-btn");
    if (!btn) return;
    const table = btn.dataset.table;
    const key = btn.dataset.key;

    if (table === "leaderboard") {
      state.leaderboardSort =
        state.leaderboardSort.key === key
          ? { key, dir: state.leaderboardSort.dir === "asc" ? "desc" : "asc" }
          : { key, dir: "desc" };
      renderLeaderboard(computeFilteredAndAggregated().leaderboard);
    } else if (table === "tasks") {
      state.taskSort =
        state.taskSort.key === key
          ? { key, dir: state.taskSort.dir === "asc" ? "desc" : "asc" }
          : { key, dir: "desc" };
      state.currentPage = 1;
      renderTaskTable();
    } else if (table === "ncAgents") {
      state.ncAgentSort =
        state.ncAgentSort.key === key
          ? { key, dir: state.ncAgentSort.dir === "asc" ? "desc" : "asc" }
          : { key, dir: "desc" };
      renderNotCertifiedPage(computeFilteredAndAggregated().notCertified);
    } else if (table === "ncTasks") {
      state.ncTaskSort =
        state.ncTaskSort.key === key
          ? { key, dir: state.ncTaskSort.dir === "asc" ? "desc" : "asc" }
          : { key, dir: "desc" };
      state.ncCurrentPage = 1;
      renderNotCertifiedPage(computeFilteredAndAggregated().notCertified);
    } else if (table === "abAgents") {
      state.abAgentSort =
        state.abAgentSort.key === key
          ? { key, dir: state.abAgentSort.dir === "asc" ? "desc" : "asc" }
          : { key, dir: "desc" };
      renderAbandonAuditPage(computeFilteredAndAggregated().abandonAudit);
    } else if (table === "abTasks") {
      state.abTaskSort =
        state.abTaskSort.key === key
          ? { key, dir: state.abTaskSort.dir === "asc" ? "desc" : "asc" }
          : { key, dir: "desc" };
      state.abCurrentPage = 1;
      renderAbandonAuditPage(computeFilteredAndAggregated().abandonAudit);
    } else if (table === "delAgents") {
      state.delAgentSort =
        state.delAgentSort.key === key
          ? { key, dir: state.delAgentSort.dir === "asc" ? "desc" : "asc" }
          : { key, dir: "desc" };
      renderDeletedObjectsPage(computeFilteredAndAggregated().deletedObjects);
    } else if (table === "delTasks") {
      state.delTaskSort =
        state.delTaskSort.key === key
          ? { key, dir: state.delTaskSort.dir === "asc" ? "desc" : "asc" }
          : { key, dir: "desc" };
      state.delCurrentPage = 1;
      renderDeletedObjectsPage(computeFilteredAndAggregated().deletedObjects);
    } else if (table === "wtAgents") {
      state.wtAgentSort =
        state.wtAgentSort.key === key
          ? { key, dir: state.wtAgentSort.dir === "asc" ? "desc" : "asc" }
          : { key, dir: "desc" };
      renderWarningTrainingPage(computeFilteredAndAggregated().warningTraining);
    } else if (table === "wtTasks") {
      state.wtTaskSort =
        state.wtTaskSort.key === key
          ? { key, dir: state.wtTaskSort.dir === "asc" ? "desc" : "asc" }
          : { key, dir: "desc" };
      state.wtCurrentPage = 1;
      renderWarningTrainingPage(computeFilteredAndAggregated().warningTraining);
    } else if (table === "idleAgents") {
      state.idleAgentSort =
        state.idleAgentSort.key === key
          ? { key, dir: state.idleAgentSort.dir === "asc" ? "desc" : "asc" }
          : { key, dir: "desc" };
      renderIdleTimePage();
    } else if (table === "idleTasks") {
      state.idleTaskSort =
        state.idleTaskSort.key === key
          ? { key, dir: state.idleTaskSort.dir === "asc" ? "desc" : "asc" }
          : { key, dir: "desc" };
      state.idleCurrentPage = 1;
      renderIdleTimePage();
    } else if (table === "osAgents") {
      state.osAgentSort =
        state.osAgentSort.key === key
          ? { key, dir: state.osAgentSort.dir === "asc" ? "desc" : "asc" }
          : { key, dir: "desc" };
      renderOverShiftPage();
    } else if (table === "osTasks") {
      state.osTaskSort =
        state.osTaskSort.key === key
          ? { key, dir: state.osTaskSort.dir === "asc" ? "desc" : "asc" }
          : { key, dir: "desc" };
      state.osCurrentPage = 1;
      renderOverShiftPage();
    }
  });

  // Idle Time Controls, Presets, Search, Exports & Pagination
  document.querySelectorAll("[data-idle-scope]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.idleScope = btn.dataset.idleScope || "open";
      document.querySelectorAll("[data-idle-scope]").forEach((b) => b.classList.toggle("active", b === btn));
      state.idleCurrentPage = 1;
      renderIdleTimePage();
    });
  });

  document.querySelectorAll("[data-idle-signal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.idleSignal = btn.dataset.idleSignal || "all";
      document.querySelectorAll("[data-idle-signal]").forEach((b) => b.classList.toggle("active", b === btn));
      state.idleCurrentPage = 1;
      renderIdleTimePage();
    });
  });

  document.querySelectorAll("[data-idle-min]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = Number(btn.dataset.idleMin);
      if (Number.isFinite(val) && val > 0) {
        state.idleMinMin = val;
        dom.idleMinInput.value = String(val);
        document.querySelectorAll("[data-idle-min]").forEach((b) => b.classList.toggle("active", b === btn));
        state.idleCurrentPage = 1;
        renderIdleTimePage();
      }
    });
  });

  dom.idleMinInput.addEventListener(
    "input",
    debounce(() => {
      const val = Number(dom.idleMinInput.value);
      if (Number.isFinite(val) && val > 0) {
        state.idleMinMin = val;
        document.querySelectorAll("[data-idle-min]").forEach((b) => {
          b.classList.toggle("active", Number(b.dataset.idleMin) === val);
        });
        state.idleCurrentPage = 1;
        renderIdleTimePage();
      }
    }, 180)
  );

  dom.idleAgentSearchInput.addEventListener(
    "input",
    debounce((e) => {
      state.idleAgentSearch = e.target.value;
      renderIdleTimePage();
    }, 180)
  );

  dom.idleTaskSearchInput.addEventListener(
    "input",
    debounce((e) => {
      state.idleTaskSearch = e.target.value;
      state.idleCurrentPage = 1;
      renderIdleTimePage();
    }, 180)
  );

  dom.exportIdleAgentsCsvBtn.addEventListener("click", exportIdleAgentsCsv);
  dom.exportIdleTasksCsvBtn.addEventListener("click", exportIdleTasksCsv);

  dom.idlePageFirstBtn.addEventListener("click", () => {
    state.idleCurrentPage = 1;
    renderIdleTimePage();
  });
  dom.idlePagePrevBtn.addEventListener("click", () => {
    state.idleCurrentPage = Math.max(1, state.idleCurrentPage - 1);
    renderIdleTimePage();
  });
  dom.idlePageNextBtn.addEventListener("click", () => {
    state.idleCurrentPage++;
    renderIdleTimePage();
  });
  dom.idlePageLastBtn.addEventListener("click", () => {
    const idle = computeIdleTimeData(state.filteredRows);
    state.idleCurrentPage = Math.max(1, Math.ceil(getSearchedIdleTasks(idle).length / PAGE_SIZE));
    renderIdleTimePage();
  });

  // Over Shift Controls, Search, Exports & Pagination
  document.querySelectorAll("[data-os-type]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.osType = btn.dataset.osType || "all";
      document.querySelectorAll("[data-os-type]").forEach((b) => b.classList.toggle("active", b === btn));
      state.osCurrentPage = 1;
      renderOverShiftPage();
    });
  });

  document.querySelectorAll("[data-os-grace]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = Number(btn.dataset.osGrace);
      if (Number.isFinite(val) && val >= 0) {
        state.osGraceMin = val;
        document.querySelectorAll("[data-os-grace]").forEach((b) => b.classList.toggle("active", b === btn));
        state.osCurrentPage = 1;
        renderOverShiftPage();
      }
    });
  });

  dom.osAgentSearchInput.addEventListener(
    "input",
    debounce((e) => {
      state.osAgentSearch = e.target.value;
      renderOverShiftPage();
    }, 180)
  );

  dom.osTaskSearchInput.addEventListener(
    "input",
    debounce((e) => {
      state.osTaskSearch = e.target.value;
      state.osCurrentPage = 1;
      renderOverShiftPage();
    }, 180)
  );

  dom.exportOsAgentsCsvBtn.addEventListener("click", exportOsAgentsCsv);
  dom.exportOsTasksCsvBtn.addEventListener("click", exportOsTasksCsv);

  dom.osPageFirstBtn.addEventListener("click", () => {
    state.osCurrentPage = 1;
    renderOverShiftPage();
  });
  dom.osPagePrevBtn.addEventListener("click", () => {
    state.osCurrentPage = Math.max(1, state.osCurrentPage - 1);
    renderOverShiftPage();
  });
  dom.osPageNextBtn.addEventListener("click", () => {
    state.osCurrentPage++;
    renderOverShiftPage();
  });
  dom.osPageLastBtn.addEventListener("click", () => {
    const os = computeOverShiftData(state.filteredRows);
    state.osCurrentPage = Math.max(1, Math.ceil(getSearchedOsTasks(os).length / PAGE_SIZE));
    renderOverShiftPage();
  });

  // Overview Command Strip Controls (Shift Pills, Submitted/Skipped/Total, Matrix Mode)
  document.querySelectorAll("[data-ov-shift]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = btn.dataset.ovShift || "";
      state.filters.shift = val;
      dom.filterShift.value = val;
      state.currentPage = 1;
      applyFiltersAndRender({ chartMode: "none" });
    });
  });

  document.querySelectorAll("[data-ov-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.ovActionMode = btn.dataset.ovAction || "submitted";
      document.querySelectorAll("[data-ov-action]").forEach((b) => b.classList.toggle("active", b === btn));
      renderOverviewCommandMatrix(state.filteredRows);
    });
  });

  document.querySelectorAll("[data-ov-matrix]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.ovMatrixMode = btn.dataset.ovMatrix || "labelers";
      document.querySelectorAll("[data-ov-matrix]").forEach((b) => b.classList.toggle("active", b === btn));
      renderOverviewCommandMatrix(state.filteredRows);
    });
  });

  // Shift Time-Window Presets (ON 12-8:30a / AM 8a-4:30p / PM 4p-12:30a — includes Over Shift!)
  document.querySelectorAll("[data-shift-win]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const win = btn.dataset.shiftWin;
      const baseDate = state.filters.openedStart || getLocalIsoDate(0);
      const addDaysIso = (iso, delta) => {
        const [y, m, d] = iso.split("-").map(Number);
        const dt = new Date(y, m - 1, d + delta);
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      };

      if (win === "overnight") {
        state.filters.openedStart = baseDate;
        state.filters.openedEnd = baseDate;
        state.filters.timeStart = "00:00";
        state.filters.timeEnd = "08:30";
        state.filters.shiftWindow = "Overnight Shift";
      } else if (win === "morning") {
        state.filters.openedStart = baseDate;
        state.filters.openedEnd = baseDate;
        state.filters.timeStart = "08:00";
        state.filters.timeEnd = "16:30";
        state.filters.shiftWindow = "Morning Shift";
      } else if (win === "night") {
        state.filters.openedStart = baseDate;
        state.filters.openedEnd = addDaysIso(baseDate, 1);
        state.filters.timeStart = "16:00";
        state.filters.timeEnd = "00:30";
        state.filters.shiftWindow = "Night Shift";
      }

      // Clear shift filter so both regular shift AND Over Shift people in that window appear together
      state.filters.shift = "";
      dom.filterShift.value = "";
      dom.filterOpenedStart.value = state.filters.openedStart;
      dom.filterOpenedEnd.value = state.filters.openedEnd;
      dom.filterTimeStart.value = state.filters.timeStart;
      dom.filterTimeEnd.value = state.filters.timeEnd;

      document.querySelectorAll("[data-shift-win]").forEach((b) => b.classList.toggle("active", b === btn));
      state.currentPage = 1;
      applyFiltersAndRender({ chartMode: "none" });
    });
  });

  // Overview Pagination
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
    state.currentPage = Math.max(1, Math.ceil(getSearchedTasks().length / PAGE_SIZE));
    renderTaskTable();
  });

  // Not Certified Pagination
  dom.ncPageFirstBtn.addEventListener("click", () => {
    state.ncCurrentPage = 1;
    renderNotCertifiedPage(computeFilteredAndAggregated().notCertified);
  });
  dom.ncPagePrevBtn.addEventListener("click", () => {
    state.ncCurrentPage = Math.max(1, state.ncCurrentPage - 1);
    renderNotCertifiedPage(computeFilteredAndAggregated().notCertified);
  });
  dom.ncPageNextBtn.addEventListener("click", () => {
    state.ncCurrentPage++;
    renderNotCertifiedPage(computeFilteredAndAggregated().notCertified);
  });
  dom.ncPageLastBtn.addEventListener("click", () => {
    const nc = computeFilteredAndAggregated().notCertified;
    state.ncCurrentPage = Math.max(1, Math.ceil(getFilteredNcTasks(nc).length / PAGE_SIZE));
    renderNotCertifiedPage(nc);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  cacheDom();
  bindEvents();
  startCountdownLoop();
  syncData({ silent: false, source: "initial" });
});