/* =========================================================
   ACC TRACKER
   Supabase Authentication + Database
   ========================================================= */


/* 1. SUPABASE CONFIGURATION */

const SUPABASE_URL = "https://qdbilhxwwreiirlteqfw.supabase.co";

const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_eTUJI_8P2gvA6xEoIACFrQ_GdVzbccy";

if (!window.supabase) {
  throw new Error("Supabase SDK not loaded");
}

const sbClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);

window.accSupabaseClient = sbClient;


/* 2. GLOBAL STATE */

const pageMeta = {
  dashboard: ["หน้าหลัก", "ความคืบหน้างานของงวดนี้", "▦"],
  companies: ["บริษัท", "ข้อมูลบริษัททั้งหมด", "▤"],
  tasks: ["งาน", "งานแยกตามบริษัท", "☷"],
  search: ["ค้นหา", "ค้นหางานทุกเดือนด้วยตัวกรอง", "☷"],
  import: ["ซิงก์", "ข้อมูลซิงก์กับ Google Sheet อัตโนมัติ", "⇄"],
  calendar: ["กำหนดส่ง", "กำหนดส่งแบบภาษีของงวดนี้", "▦"],
  platform: ["แพลตฟอร์ม", "ภาษีขายและภาษีซื้อจากแพลตฟอร์ม", "▤"],
  vat: ["ภาษีมูลค่าเพิ่ม", "กระทบยอด ภ.พ.30 ทั้งปี", "▥"],
  audit: ["ตรวจงบ", "ตรวจกระดาษทำการก่อนปิดงบ", "▤"]
};

const pageContent = document.getElementById("pageContent");
const sidebar = document.getElementById("sidebar");
const scrim = document.getElementById("scrim");
const toast = document.getElementById("toast");

let toastTimer;
let isLoading;
let taskTypes = [];
let taskStatuses = [];
let taskStatusGroups = [];
let companies = [];
let tasks = [];
let currentUser = null;
let currentPage = "dashboard";
let currentCompanyId = null;
let currentTaskListFilter = null;

let currentMonthIndex = new Date().getMonth();
let currentBuddhistYear = new Date().getFullYear() + 543;

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
];

const TASK_STATUSES = [
  "ยังไม่เริ่ม",
  "กำลังดำเนินการ",
  "เสร็จแล้ว",
  "ไม่เกี่ยวข้อง"
];


/* 3. UTILITIES */

function showToast(message) {
  if (!toast) return;

  toast.classList.remove("act");
  toast.textContent = message;
  toast.classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
  }, 2500);
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString("th-TH");
}

function getCompanyName(company) {
  return company.company_name ||
    company.name ||
    company.company ||
    company.company_code ||
    company.company_id ||
    "ไม่ระบุชื่อบริษัท";
}

function getCompanyCode(company) {
  return company.company_code ||
    company.code ||
    company.company_id ||
    company.id ||
    "-";
}

function getTaskCompanyName(task) {
  const company = companies.find(c =>
    String(c.company_id) === String(task.company_id)
  );

  return task.company_name ||
    (company ? getCompanyName(company) : task.company_id) ||
    "ไม่ระบุบริษัท";
}

function getTaskPeriod(task) {
  const month = task.month ?? "";
  const year = task.buddhist_year ?? "";

  return [month, year].filter(Boolean).join(" / ") || "-";
}


/* 4. CONNECTION STATUS */

function setConnectionStatus(title, description, connected = false) {
  const titleEl = document.getElementById("connectionTitle");
  const descEl = document.getElementById("connectionDescription");
  const statusEl = document.getElementById("connectionStatus");
  const dbStatus = document.getElementById("databaseStatus");

  if (titleEl) titleEl.textContent = title;
  if (descEl) descEl.textContent = description;
  if (dbStatus) dbStatus.textContent = connected ? "ONLINE" : "OFFLINE";

  if (statusEl) {
    statusEl.classList.toggle("connected", connected);
  }
}

function fadeOutLoadingScreen() {
  const loading = document.getElementById("accLoadingScreen");

  if (!loading) {
    return Promise.resolve();
  }

  loading.classList.add("fade-out");

  return new Promise(resolve => {
    let finished = false;

    const onEnd = () => {
      if (finished) return;
      finished = true;

      clearTimeout(fallbackTimer);
      loading.removeEventListener("transitionend", onEnd);
      loading.remove();
      resolve();
    };

    // Fallback: on some phones transitionend never fires
    // (reduced motion / low power mode), which left the loading
    // screen stuck and the app locked.
    const fallbackTimer = setTimeout(onEnd, 800);

    loading.addEventListener("transitionend", onEnd, { once: true });
  });
}

async function unlockApp() {
  const shell = document.querySelector(".app-shell");

  if (shell) {
    shell.classList.add("auth-ready");
  }

  await fadeOutLoadingScreen();
}


/* 5. LOGIN SCREEN */

function createLoginScreen() {
  if (document.getElementById("accLoginOverlay")) return;

  const overlay = document.createElement("div");

  overlay.id = "accLoginOverlay";

  overlay.innerHTML = `
    <style>
      #accLoginOverlay {
        position: fixed;
        inset: 0;
        z-index: 99999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: #111416;
        color: #fff;
        font-family: inherit;
      }

      #accLoginOverlay .login-card {
        width: 100%;
        max-width: 390px;
        padding: 34px;
        border: 1px solid rgba(255,255,255,.1);
        border-radius: 18px;
        background: #1b2021;
        box-shadow: 0 20px 70px rgba(0,0,0,.4);
      }

      #accLoginOverlay .login-brand {
        text-align: center;
        margin-bottom: 30px;
      }

      #accLoginOverlay .login-logo {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 58px;
        height: 58px;
        border-radius: 16px;
        background: #15181b;
        border: 1.5px solid #4a4130;
        margin-bottom: 14px;
      }

      #accLoginOverlay .login-logo svg { width: 44px; height: 44px; }

      #accLoginOverlay h2 {
        margin: 0;
        font-size: 23px;
      }

      #accLoginOverlay .login-subtitle {
        color: #a0a7a5;
        font-size: 13px;
        margin-top: 8px;
      }

      #accLoginOverlay label {
        display: block;
        margin: 16px 0 7px;
        color: #c5c9c6;
        font-size: 13px;
      }

      #accLoginOverlay input {
        box-sizing: border-box;
        width: 100%;
        padding: 13px 14px;
        border: 1px solid #3a4140;
        border-radius: 9px;
        outline: none;
        background: #131718;
        color: #fff;
        font-size: 15px;
      }

      #accLoginOverlay input:focus {
        border-color: #b99a60;
      }

      #accLoginOverlay button {
        width: 100%;
        margin-top: 23px;
        padding: 14px;
        border: 0;
        border-radius: 9px;
        background: #b99a60;
        color: #171717;
        font-size: 15px;
        font-weight: 700;
        cursor: pointer;
      }

      #accLoginOverlay button:disabled {
        opacity: .6;
        cursor: wait;
      }

      #accLoginError {
        display: none;
        margin-top: 14px;
        padding: 10px;
        border-radius: 8px;
        background: rgba(220,70,70,.12);
        color: #ff9292;
        font-size: 13px;
      }
    </style>

    <div class="login-card">
      <div class="login-brand">
        <div class="login-logo"><svg viewBox="0 0 64 64" aria-hidden="true">
            <g class="ic-outer"><circle cx="32" cy="32" r="21" fill="none" stroke="#e2c987" stroke-width="4"/>
            <path d="M32 7v5M32 52v5M7 32h5M52 32h5" stroke="#c6a45b" stroke-width="3" stroke-linecap="round"/></g>
            <circle cx="32" cy="32" r="13" fill="none" stroke="#7d6a43" stroke-width="4"/>
            <circle class="ic-core" cx="32" cy="32" r="6" fill="#e2c987"/>
          </svg></div>
        <h2>ACC Tracker</h2>
        <div class="login-subtitle">
          ครบถ้วน · ทันเวลา · ถูกต้อง
        </div>
      </div>

      <form id="accLoginForm">
        <label for="accLoginEmail">อีเมล</label>
        <input
          type="email"
          id="accLoginEmail"
          placeholder="Enter your email"
          autocomplete="username"
          required
        >

        <label for="accLoginPassword">รหัสผ่าน</label>
        <input
          type="password"
          id="accLoginPassword"
          placeholder="Enter your password"
          autocomplete="current-password"
          required
        >

        <button type="submit" id="accLoginButton">
          เข้าสู่ระบบ
        </button>

        <div id="accLoginError"></div>
      </form>
    </div>
  `;

  document.body.appendChild(overlay);

  document.getElementById("accLoginForm")
    .addEventListener("submit", handleLogin);
}

function showLoginError(message) {
  const error = document.getElementById("accLoginError");

  if (!error) return;

  error.textContent = message;
  error.style.display = "block";
}

async function handleLogin(event) {
  event.preventDefault();

  const email = document.getElementById("accLoginEmail").value.trim();
  const password = document.getElementById("accLoginPassword").value;
  const button = document.getElementById("accLoginButton");
  const error = document.getElementById("accLoginError");

  error.style.display = "none";
  button.disabled = true;
  button.textContent = "กำลังเข้าสู่ระบบ...";

  try {
    const { data, error: loginError } =
      await sbClient.auth.signInWithPassword({
        email,
        password
      });

    if (loginError) throw loginError;

    currentUser = data.user;

    button.textContent = "กำลังโหลดข้อมูล...";

    // โหลดข้อมูลให้เสร็จก่อน แล้วค่อยเปิดแอป (ไม่ให้เห็นหน้าว่าง/หน้าเก่า)
    await startApplication();

    document.getElementById("accLoginOverlay")?.remove();

    await unlockApp();

  } catch (err) {
    showLoginError(err.message || "ไม่สามารถเข้าสู่ระบบได้");

  } finally {
    button.disabled = false;
    button.textContent = "เข้าสู่ระบบ";
  }
}


/* 6. AUTHENTICATION */

async function checkAuthentication() {
  setConnectionStatus("Connecting...", "Checking authentication");

  try {
    const { data, error } = await sbClient.auth.getSession();

    if (error) throw error;

    if (!data.session) {
      await fadeOutLoadingScreen();
      createLoginScreen();
      return false;
    }

    currentUser = data.session.user;

    // ยังไม่ปิดหน้าโหลด: รอให้ข้อมูลมาครบก่อน (initialize → startApplication → unlockApp)
    return true;

  } catch (err) {
    console.error("Authentication error:", err);

    setConnectionStatus(
      "Connection error",
      "ตรวจสอบการเชื่อมต่อ"
    );

    await fadeOutLoadingScreen();
    createLoginScreen();
    showLoginError(err.message);

    return false;
  }
}

async function logout() {
  const confirmed = confirm("ต้องการออกจากระบบหรือไม่?");

  if (!confirmed) return;

  const { error } = await sbClient.auth.signOut();

  if (error) {
    showToast("ออกจากระบบไม่สำเร็จ");
    return;
  }

  companies = [];
  tasks = [];
  currentUser = null;

  location.reload();
}


/* 7. LOAD COMPANIES */

async function loadCompanies() {
  const { data, error } = await sbClient
    .from("companies")
    .select("*")
    .order("company_id", { ascending: true });

  if (error) throw error;

  companies = data || [];

  return companies;
}


/* 8. LOAD ALL TASKS WITH PAGINATION */

async function loadTasks() {
  const pageSize = 1000;
  const query = (from, withCount) => sbClient
    .from("work_tasks")
    .select("*", withCount ? { count: "exact" } : undefined)
    .order("task_id", { ascending: true })
    .range(from, from + pageSize - 1);

  // หน้าแรกพร้อมจำนวนทั้งหมด → หน้าที่เหลือโหลดพร้อมกัน
  const first = await query(0, true);
  if (first.error) throw first.error;

  let allTasks = first.data || [];
  const total = Number(first.count);

  if (Number.isFinite(total) && total > allTasks.length) {
    const starts = [];
    for (let from = pageSize; from < total; from += pageSize) starts.push(from);
    const pages = await Promise.all(starts.map(from => query(from, false)));
    pages.forEach(page => {
      if (page.error) throw page.error;
      allTasks = allTasks.concat(page.data || []);
    });
  } else if (!Number.isFinite(total) && allTasks.length === pageSize) {
    // ไม่ได้จำนวนทั้งหมด → โหลดทีละหน้าแบบเดิม
    for (let from = pageSize; ; from += pageSize) {
      const page = await query(from, false);
      if (page.error) throw page.error;
      allTasks = allTasks.concat(page.data || []);
      if ((page.data || []).length < pageSize) break;
    }
  }

  tasks = allTasks;

  return tasks;
}

/* 10. LOAD TASK TYPES FROM SUPABASE */
async function loadTaskTypes() {
  const { data, error } = await sbClient
    .from("task_types")
    .select("*")
    .order("sort_order", { ascending: true });

  if (error) throw error;

  // Store with 'name' column from Supabase task_types table
  taskTypes = data || [];
  return taskTypes;
}

/* 11. LOAD TASK STATUSES FROM SUPABASE */
async function loadTaskStatuses() {
  const { data, error } = await sbClient
    .from("task_statuses")
    .select("*")
    .order("sort_order", { ascending: true });

  if (error) throw error;

  // Store with 'name' column from Supabase task_statuses table
  taskStatuses = data || [];
  return taskStatuses;
}

/* 11b. STATUS SETS PER TASK GROUP (task_status_groups) */
const TASK_GROUP_ORDER = [
  "เริ่มต้นเดือน", "รับเอกสาร", "ออกเอกสาร", "ยื่นแบบรายเดือน", "ยื่นแบบประจำปี", "อื่น ๆ"
];

async function loadTaskStatusGroups() {
  const { data, error } = await sbClient
    .from("task_status_groups")
    .select("*")
    .order("sort_order", { ascending: true });

  if (error) {
    console.warn("task_status_groups not available:", error.message);
    taskStatusGroups = [];
    return taskStatusGroups;
  }

  taskStatusGroups = data || [];
  return taskStatusGroups;
}

/** กลุ่มของประเภทงาน (จาก task_types.group_name) */
function taskGroupOf(taskType) {
  const type = taskTypes.find(t => t.name === taskType);
  return (type && type.group_name) || "อื่น ๆ";
}

/** ลำดับของประเภทงาน (จาก task_types.sort_order) */
function taskTypeOrder(taskType) {
  const type = taskTypes.find(t => t.name === taskType);
  return type ? Number(type.sort_order) || 0 : 999;
}

/** สถานะที่เลือกได้สำหรับงานประเภทนี้ */
function statusOptionsFor(taskType) {
  const group = taskGroupOf(taskType);
  // ชุดของงานนั้นเอง (เช่น Statement) มาก่อนชุดของกลุ่ม
  let list = taskStatusGroups.filter(s => s.group_name === taskType);
  if (!list.length) list = taskStatusGroups.filter(s => s.group_name === group);
  if (!list.length) list = taskStatusGroups.filter(s => s.group_name === "*");
  return list.length ? list.map(s => s.status) : TASK_STATUSES;
}

/** สถานะนี้นับเป็นสถานะหลักไหน (ยังไม่เริ่ม / กำลังดำเนินการ / เสร็จแล้ว / ไม่เกี่ยวข้อง) */
function statusLevel(status) {
  const found = taskStatuses.find(s => s.name === status);
  return (found && found.count_as) || status;
}

/** ทุกสถานะที่ใช้งาน (สำหรับตัวกรอง) */
function allStatusNames() {
  const active = taskStatuses.filter(s => s.is_active !== false).map(s => s.name);
  return active.length ? active : TASK_STATUSES;
}


/* 9. UPDATE NAVIGATION COUNTS */

function updateNavigationCounts() {
  const companyCount = document.getElementById("companyNavCount");
  const taskCount = document.getElementById("taskNavCount");

  if (companyCount) {
    companyCount.textContent = formatNumber(companies.length);
  }

  if (taskCount) {
    taskCount.textContent = formatNumber(v2Stats(v2PeriodTasks()).left);
  }
}


/* 10. DASHBOARD */

function getTaxMonth(monthIndex = currentMonthIndex, year = currentBuddhistYear) {
  let taxMonthIndex = monthIndex - 1;
  let taxYear = year;

  if (taxMonthIndex < 0) {
    taxMonthIndex = 11;
    taxYear -= 1;
  }

  return { year: taxYear, month: taxMonthIndex + 1 };
}

/* year/month = เดือนภาษี (งวด) → แบบรายเดือนต้องยื่นภายในเดือนถัดไป */
function getFilingMonth(year, month) {
  const y = Number(year);
  const m = Number(month);

  return m >= 12
    ? { year: y + 1, month: 1 }
    : { year: y, month: m + 1 };
}

function getDueDateText(taskType, year, month) {
  const tt = String(taskType || "");
  const due = getFilingMonth(year, month);
  const dueMonthText = THAI_MONTHS[due.month - 1] + " " + due.year;

  if (tt.includes("ภ.พ.30") || tt === "VAT") {
    return "กำหนดส่ง: 23 " + dueMonthText;
  }

  if (tt.includes("ภ.ง.ด.")) {
    if (tt === "ภ.ง.ด.50" || tt === "ภ.ง.ด.51") {
      return "กำหนดส่ง: ระบุตามกฎหมาย";
    }
    return "กำหนดส่ง: 15 " + dueMonthText;
  }

  if (tt === "ภ.พ.36") {
    return "กำหนดส่ง: ระบุตามกฎหมาย";
  }

  return "-";
}

function renderDashboardData() {
  const tax = getTaxMonth();
  const taxYear = tax.year;
  const taxMonth = tax.month;

  const filteredTasks = tasks.filter(t =>
    String(t.buddhist_year) === String(taxYear) &&
    String(t.month) === String(taxMonth)
  );

  const totalCompanies = companies.length;
  const totalTasks = filteredTasks.length;

  // Count by status using fetched taskStatuses
  const statusMap = {};
  TASK_STATUSES.forEach(name => { statusMap[name] = 0; });
  filteredTasks.forEach(t => {
    const level = statusLevel(t.status);
    if (statusMap[level] !== undefined) {
      statusMap[level]++;
    }
  });

  const completed = statusMap["เสร็จแล้ว"] || 0;
  const pending = (statusMap["ยังไม่เริ่ม"] || 0) +
                  (statusMap["กำลังดำเนินการ"] || 0);
  const irrelevant = statusMap["ไม่เกี่ยวข้อง"] || 0;

  // งานที่ต้องดำเนินการจริง
  const requiredTasks = Math.max(totalTasks - irrelevant, 0);

  // งานที่เหลือหลังหักงานที่เสร็จแล้ว
  const remainingTasks = Math.max(requiredTasks - completed, 0);

  // เปอร์เซ็นต์ความคืบหน้า
  const percent = requiredTasks > 0
    ? (completed / requiredTasks) * 100
    : 0;

  setText("statCompanies", formatNumber(totalCompanies));
  setText("statTasks", formatNumber(totalTasks));
  setText("statCompleted", formatNumber(completed));
  setText("statPending", formatNumber(pending));
  setText("completedPercent", percent.toFixed(1) + "%");
  setText("progressPercent", percent.toFixed(1) + "%");
  setText("progressDone", formatNumber(completed));
  setText("progressPending", formatNumber(remainingTasks));

  const progressFill = document.getElementById("progressFill");
  if (progressFill) {
    progressFill.style.width = percent + "%";
  }


  const taskViewMode = window.accDashboardTaskViewMode || "month";

  // กำหนดประเภทงานที่แสดงในแต่ละมุมมอง
  const monthlyTaskTypes = [
    "ภ.ง.ด.1",
    "ภ.ง.ด.3",
    "ภ.ง.ด.53",
    "ภ.พ.30",
    "ประกันสังคม"
  ];

  const yearlyTaskTypes = [
    "ภ.ง.ด.50"
  ];

  const visibleTaskTypes = taskViewMode === "year"
    ? yearlyTaskTypes
    : monthlyTaskTypes;

  // เลือกข้อมูลงานตามปี เดือน และประเภทงาน
  const taskViewTasks = tasks.filter(t => {
    const sameYear =
      String(t.buddhist_year) === String(taxYear);

    const sameMonth =
      String(t.month) === String(taxMonth);

    const allowedType =
      visibleTaskTypes.includes(t.task_type);

    if (taskViewMode === "year") {
      return sameYear && allowedType;
    }

    return sameYear && sameMonth && allowedType;
  });

  // จัดกลุ่มงานตามประเภท
  const taskGroups = {};

  visibleTaskTypes.forEach(type => {
    taskGroups[type] = [];
  });

  taskViewTasks.forEach(t => {
    if (taskGroups[t.task_type]) {
      taskGroups[t.task_type].push(t);
    }
  });

  const list = document.getElementById("dashboardTaskList");
  
  if (list) {
    let html = "";

    
    // ปุ่มเลือกมุมมองรายเดือน / รายปี
    html = `
      <div class="task-view-controls">
        <button type="button"
          class="task-view-button ${taskViewMode === "month" ? "active" : ""}"
          data-task-view="month">
          รายเดือน
        </button>
        <button type="button"
          class="task-view-button ${taskViewMode === "year" ? "active" : ""}"
          data-task-view="year">
          รายปี
        </button>
      </div>
    `;

    Object.entries(taskGroups).forEach(([taskType, typeTasks]) => {
      const companyGroups = {};

      typeTasks.forEach(task => {
        const companyId = String(task.company_id);

        if (!companyGroups[companyId]) {
          companyGroups[companyId] = {
            name: getTaskCompanyName(task),
            code: task.company_code || "",
            tasks: []
          };
        }

        companyGroups[companyId].tasks.push(task);
      });

      // จำนวนบริษัทที่มีงานและไม่ใช่สถานะไม่เกี่ยวข้อง
      const relevantCompanies = Object.values(companyGroups).filter(company =>
        company.tasks.some(task => statusLevel(task.status) !== "ไม่เกี่ยวข้อง")
      );

      // จำนวนบริษัทที่ทำงานเสร็จแล้ว
      const typeCompleted = relevantCompanies.filter(company =>
        company.tasks.every(task => statusLevel(task.status) === "เสร็จแล้ว" || statusLevel(task.status) === "ไม่เกี่ยวข้อง")
      ).length;

      // จำนวนบริษัทที่ต้องทำงานจริง
      const totalTypeCompanies = relevantCompanies.length;

      // คำนวณความคืบหน้า
      const typePercent = totalTypeCompanies
        ? (typeCompleted / totalTypeCompanies) * 100
        : 0;

      html += `
        <details class="task-group">
          <summary class="task-group-header">
            <div class="task-group-heading">
              <span class="task-group-type">${escapeHTML(taskType)}</span>
              <span class="task-group-count">${Object.keys(companyGroups).length}</span>
            </div>

            <div class="task-group-progress">
              <div class="task-group-progress-info">
                <span>เสร็จแล้ว ${typeCompleted}/${totalTypeCompanies} บริษัท</span>
                <span>${typePercent.toFixed(0)}%</span>
              </div>
              <div class="task-group-progress-track">
                <div class="task-group-progress-fill"
                  style="width: ${typePercent}%"></div>
              </div>
            </div>

            <span class="task-group-chevron" aria-hidden="true">⌄</span>
          </summary>

          <div class="task-group-items">
            ${Object.values(companyGroups).map(company => {
              const companyCompleted = company.tasks.filter(
                task => statusLevel(task.status) === "เสร็จแล้ว"
              ).length;

              if (taskViewMode === "month") {
                const task = company.tasks[0];

                // ไม่แสดงบริษัทที่สถานะไม่เกี่ยวข้อง
                if (!task || statusLevel(task.status) === "ไม่เกี่ยวข้อง") {
                  return "";
                }

                const statusClass = statusLevel(task.status) === "เสร็จแล้ว"
                  ? "status-done"
                  : "";

                return `
                  <div class="task-row">
                    <div class="task-symbol doc">☷</div>
                    <div class="task-info">
                      <strong>${escapeHTML(company.name)}</strong>
                      <div class="muted small">${escapeHTML(company.code)}</div>
                    </div>
                    <div class="task-meta">
                      <span class="status-pill ${statusClass}">${escapeHTML(task.status)}</span>
                      <span class="due-date">${getDueDateText(taskType, taxYear, taxMonth)}</span>
                    </div>
                  </div>
                `;
              }

              return `
                <details class="task-year-company">
                  <summary>
                    <div class="task-info">
                      <strong>${escapeHTML(company.name)}</strong>
                      <div class="muted small">${escapeHTML(company.code)}</div>
                    </div>
                    <span class="task-year-count">
                      เสร็จ ${companyCompleted}/${company.tasks.length}
                    </span>
                  </summary>

                  <div class="task-year-months">
                    ${company.tasks.slice()
                      .sort((a, b) => Number(a.month) - Number(b.month))
                      .map(task => `
                        <div class="task-row">
                          <div class="task-info">
                            <strong>${THAI_MONTHS[Number(task.month) - 1] || ""}</strong>
                            <div class="muted small">${task.buddhist_year}</div>
                          </div>
                          <div class="task-meta">
                            <span class="status-pill">${escapeHTML(task.status)}</span>
                          </div>
                        </div>
                      `).join("")}
                  </div>
                </details>
              `;
            }).join("")}
          </div>
        </details>
      `;
    });

    if (taskViewTasks.length === 0) {
      html += `
        <div class="task-row">
          <div class="task-info">
            <strong>ไม่พบงานในช่วงเวลานี้</strong>
            <span>
              ${taskViewMode === "year"
                ? "ปี " + taxYear
                : "เดือนภาษี " + THAI_MONTHS[taxMonth - 1] + " " + taxYear}
            </span>
          </div>
        </div>
      `;
    }

    list.innerHTML = html;

    list.querySelectorAll("[data-task-view]").forEach(button => {
      button.addEventListener("click", () => {
        window.accDashboardTaskViewMode = button.dataset.taskView;
        renderDashboardData();
      });
    });
  }


  // รายงานบริษัทที่มีงานในเดือนภาษีนี้
  const companyMap = {};
  filteredTasks.forEach(t => {
    const cid = String(t.company_id);
    if (!companyMap[cid]) {
      companyMap[cid] = {
        name: getTaskCompanyName(t),
        code: t.company_code || "",
        total: 0,
        completed: 0,
        pending: 0,
        tasks: []
      };
    }
    companyMap[cid].total++;
    if (statusLevel(t.status) === "เสร็จแล้ว") companyMap[cid].completed++;
    if (statusLevel(t.status) === "ยังไม่เริ่ม" || statusLevel(t.status) === "กำลังดำเนินการ") companyMap[cid].pending++;
    companyMap[cid].tasks.push(t);
  });

  const companyList = document.getElementById("dashboardCompanyList");
  if (companyList) {
    const companiesSorted = Object.entries(companyMap)
      .sort((a, b) => b[1].pending - a[1].pending);

    let companyHtml = `
      <div class="section-heading" style="margin-top:20px">
        <div>
          <span class="section-kicker">COMPANIES</span>
          <h2>สรุปตามบริษัท</h2>
        </div>
      </div>
      <div class="company-list">
        ${companiesSorted.map(([cid, comp]) => {
          const pct = comp.total ? (comp.completed / comp.total * 100) : 0;
          return `
            <div class="task-company-card" onclick="renderCompanyDashboard('${escapeHTML(cid)}')">
              <div class="task-company-header">
                <span class="task-company-name">${escapeHTML(comp.name)}</span>
                <span class="task-company-code">${escapeHTML(comp.code)}</span>
                <span class="task-company-progress">${pct.toFixed(0)}%</span>
              </div>
              <div class="task-company-stats">
                <span>${comp.total} งาน</span>
                <span class="green-text">เสร็จ ${comp.completed}</span>
                <span class="red-text">ค้าง ${comp.pending}</span>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
    companyList.innerHTML = companyHtml;
  }

  setText("lastUpdated", "เดือนภาษี: " + THAI_MONTHS[tax.month - 1] + " " + taxYear + " • โหลดจาก Supabase เรียบร้อยแล้ว");

  setConnectionStatus("Connected", "Supabase database", true);
}

function renderPendingTasks() {
  currentPage = "pending";

  const tax = getTaxMonth();
  const taxYear = tax.year;
  const taxMonth = tax.month;

  const allMonthTasks = tasks.filter(t =>
    String(t.buddhist_year) === String(taxYear) &&
    String(t.month) === String(taxMonth)
  );

  const pendingTasks = allMonthTasks.filter(t =>
    statusLevel(t.status) === "ยังไม่เริ่ม" || statusLevel(t.status) === "กำลังดำเนินการ"
  );

  function countByStatus(taskList) {
    return {
      total: taskList.length,
      completed: taskList.filter(t => statusLevel(t.status) === "เสร็จแล้ว").length,
      inProgress: taskList.filter(t => statusLevel(t.status) === "กำลังดำเนินการ").length,
      notStarted: taskList.filter(t => statusLevel(t.status) === "ยังไม่เริ่ม").length,
      notRelevant: taskList.filter(t => statusLevel(t.status) === "ไม่เกี่ยวข้อง").length
    };
  }

  function progressPercent(taskList) {
    const relevant = taskList.filter(t => statusLevel(t.status) !== "ไม่เกี่ยวข้อง").length;
    const completed = taskList.filter(t => statusLevel(t.status) === "เสร็จแล้ว").length;
    return relevant ? (completed / relevant * 100) : 0;
  }

  function categorizeTaskType(taskType) {
    return taskGroupOf(taskType);
  }

  const categoryOrder = TASK_GROUP_ORDER;

  const allTaskTypes = [...new Set(pendingTasks.map(t => t.task_type).filter(Boolean))];

  const categories = {};
  categoryOrder.forEach(cat => { categories[cat] = []; });
  allTaskTypes.forEach(tt => {
    const cat = categorizeTaskType(tt);
    if (!categories[cat]) categories[cat] = [];
    if (!categories[cat].includes(tt)) categories[cat].push(tt);
  });

  const overallStats = countByStatus(allMonthTasks);

  pageContent.innerHTML = `
    <div class="page-heading">
      <div>
        <div class="eyebrow">ACC TRACKER / WORKSPACE</div>
        <h1>งานยังไม่เสร็จ</h1>
        <p>เดือนภาษี ${THAI_MONTHS[tax.month - 1]} ${taxYear} • รายการงานที่ค้างดำเนินการ</p>
      </div>
      <button class="text-button" onclick="renderDashboard()">กลับสู่ Dashboard</button>
    </div>

    <div class="module-view">
      <div class="progress-summary-card">
        <div class="progress-stats">
          <div class="stat-item">
            <span class="stat-label">งานทั้งหมด</span>
            <span class="stat-value">${overallStats.total}</span>
          </div>
          <div class="stat-item">
            <span class="stat-label">เสร็จแล้ว</span>
            <span class="stat-value green-text">${overallStats.completed}</span>
          </div>
          <div class="stat-item">
            <span class="stat-label">กำลังดำเนินการ</span>
            <span class="stat-value amber-text">${overallStats.inProgress}</span>
          </div>
          <div class="stat-item">
            <span class="stat-label">ยังไม่เริ่ม</span>
            <span class="stat-value red-text">${overallStats.notStarted}</span>
          </div>
          <div class="stat-item">
            <span class="stat-label">งานคงเหลือ</span>
            <span class="stat-value">${overallStats.inProgress + overallStats.notStarted}</span>
          </div>
        </div>
        <div class="progress-overall">
          <div class="progress-label">ความคืบหน้ารวม: <span id="pendingOverallPercent">${progressPercent(allMonthTasks).toFixed(1)}%</span></div>
          <div class="progress-track">
            <div class="progress-fill" id="pendingOverallFill" style="width:${progressPercent(allMonthTasks)}%"></div>
          </div>
        </div>
      </div>

      ${categoryOrder.map(category => {
        const typeTaskTypes = categories[category] || [];
        if (typeTaskTypes.length === 0) return "";

        const categoryPending = pendingTasks.filter(t => categorizeTaskType(t.task_type) === category);

        const companies = {};
        categoryPending.forEach(t => {
          const cid = String(t.company_id);
          if (!companies[cid]) {
            companies[cid] = { name: getTaskCompanyName(t), code: t.company_code || "", tasks: [] };
          }
          companies[cid].tasks.push(t);
        });

        return `
          <div class="task-type-section">
            <div class="task-type-header">
              <span class="task-type-name">${escapeHTML(category)}</span>
              <span class="task-type-stats">
                ${typeTaskTypes.join(", ")} • ${categoryPending.length} รายการค้าง
              </span>
              <span class="task-type-progress">${progressPercent(categoryPending).toFixed(1)}%</span>
            </div>
            <div class="task-type-progress-bar">
              <div class="progress-fill" style="width:${progressPercent(categoryPending)}%"></div>
            </div>
            <div class="task-companies">
              ${Object.entries(companies).map(([cid, comp]) => {
                const compTasks = comp.tasks.filter(t => categorizeTaskType(t.task_type) === category);
                const compPending = compTasks.filter(t => statusLevel(t.status) === "ยังไม่เริ่ม" || statusLevel(t.status) === "กำลังดำเนินการ");
                if (compPending.length === 0) return "";

                return `
                  <div class="task-company-card" onclick="filterPendingByCompany('${escapeHTML(cid)}')">
                    <div class="task-company-header">
                      <span class="task-company-name">${escapeHTML(comp.name)}</span>
                      <span class="task-company-code">${escapeHTML(comp.code)}</span>
                      <span class="task-company-progress">${compPending.length} รายการ</span>
                    </div>
                    <div class="task-company-stats">
                      <span>${compTasks.length} งานในหมวดนี้</span>
                      <span class="red-text">ค้าง ${compPending.length}</span>
                    </div>
                    <div class="task-company-items">
                      ${compPending.map(task => `
                        <div class="task-row">
                          <div class="task-symbol doc">☷</div>
                          <div class="task-info">
                            <strong>${escapeHTML(task.task_type)}</strong>
                            <div class="muted small">${escapeHTML(task.status)}</div>
                          </div>
                          <div class="task-meta">
                            <select class="filter-chip task-status-select" data-task-id="${escapeHTML(task.task_id)}" style="max-width:170px">
                              ${statusOptionsFor(task.task_type).map(status => `
                                <option value="${escapeHTML(status)}" ${task.status === status ? "selected" : ""}>
                                  ${escapeHTML(status)}
                                </option>
                              `).join("")}
                            </select>
                            <span class="due-date">${getDueDateText(task.task_type, taxYear, taxMonth)}</span>
                            ${task.notes ? `<span class="task-note">${escapeHTML(task.notes)}</span>` : ""}
                          </div>
                        </div>
                      `).join("")}
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
        `;
      }).join("")}

      ${pendingTasks.length === 0 ? `
        <div class="module-empty">
          <div class="empty-icon">✓</div>
          <strong>ไม่มีงานค้างในรอบนี้</strong>
          <p>งานทั้งหมดในเดือนภาษี ${THAI_MONTHS[tax.month - 1]} ${taxYear} เสร็จแล้วหรือไม่เกี่ยวข้อง</p>
        </div>
      ` : ""}
    </div>

    <div class="footer-note">
      ACC TRACKER <span>•</span> VERSION 0.2
    </div>
  `;

  pageContent.querySelectorAll(".task-status-select").forEach(select => {
    select.addEventListener("change", async event => {
      await updateTaskStatus(
        event.target.dataset.taskId,
        event.target.value,
        event.target
      );
      renderPendingTasks();
    });
  });

  setHash("pending");
}

function renderTasksByStatus(filterType) {
  currentPage = "tasklist";
  currentTaskListFilter = filterType;

  const tax = getTaxMonth();
  const taxYear = tax.year;
  const taxMonth = tax.month;

  const allMonthTasks = tasks.filter(t =>
    String(t.buddhist_year) === String(taxYear) &&
    String(t.month) === String(taxMonth)
  );

  let filteredTasks = [];
  let title = "";

  if (filterType === "completed") {
    filteredTasks = allMonthTasks.filter(t => statusLevel(t.status) === "เสร็จแล้ว");
    title = "งานเสร็จแล้ว";
  } else if (filterType === "pending") {
    filteredTasks = allMonthTasks.filter(t =>
      statusLevel(t.status) === "ยังไม่เริ่ม" || statusLevel(t.status) === "กำลังดำเนินการ"
    );
    title = "งานยังไม่เสร็จ";
  } else {
    filteredTasks = allMonthTasks;
    title = "งานทั้งหมด";
  }

  function categorizeTaskType(taskType) {
    return taskGroupOf(taskType);
  }

  const categoryOrder = TASK_GROUP_ORDER;

  pageContent.innerHTML = `
    <div class="page-heading">
      <div>
        <div class="eyebrow">ACC TRACKER / WORKSPACE</div>
        <h1>${escapeHTML(title)}</h1>
        <p>เดือนภาษี ${THAI_MONTHS[tax.month - 1]} ${taxYear} • ${filteredTasks.length} รายการ</p>
      </div>
      <button class="text-button" onclick="renderDashboard()">กลับสู่ Dashboard</button>
    </div>

    <div class="module-view">
      ${categoryOrder.map(category => {
        const typeTasks = filteredTasks.filter(t => categorizeTaskType(t.task_type) === category);
        if (typeTasks.length === 0) return "";

        return `
          <div class="task-type-section">
            <div class="task-type-header">
              <span class="task-type-name">${escapeHTML(category)}</span>
              <span class="task-type-stats">${typeTasks.length} รายการ</span>
            </div>
            <div class="task-company-items">
              ${typeTasks.map(task => `
                <div class="task-row">
                  <div class="task-symbol doc">☷</div>
                  <div class="task-info">
                    <strong>${escapeHTML(getTaskCompanyName(task))}</strong>
                    <div class="muted small">${escapeHTML(task.company_code || "")} • ${escapeHTML(task.task_type)}</div>
                  </div>
                  <div class="task-meta">
                    <span class="status-pill ${task.status === 'เสร็จแล้ว' ? 'green-text' : ''}">${escapeHTML(task.status)}</span>
                    <span class="due-date">${getDueDateText(task.task_type, taxYear, taxMonth)}</span>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        `;
      }).join("")}

      ${filteredTasks.length === 0 ? `
        <div class="module-empty">
          <div class="empty-icon">✓</div>
          <strong>ไม่พบงานในหมวดนี้</strong>
          <p>เดือนภาษี ${THAI_MONTHS[tax.month - 1]} ${taxYear}</p>
        </div>
      ` : ""}
    </div>

    <div class="footer-note">
      ACC TRACKER <span>•</span> VERSION 0.2
    </div>
  `;

  setHash("tasklist-" + filterType);
}

function renderCompanyDashboard(companyId) {
  currentPage = "company";
  currentCompanyId = companyId;

  const tax = getTaxMonth();
  const taxYear = tax.year;
  const taxMonth = tax.month;

  const companyTasks = tasks.filter(t =>
    String(t.buddhist_year) === String(taxYear) &&
    String(t.month) === String(taxMonth) &&
    String(t.company_id) === String(companyId)
  );

  const companyName = companyTasks[0] ? getTaskCompanyName(companyTasks[0]) : companyId;
  const companyCode = companyTasks[0]?.company_code || "";

  const total = companyTasks.length;
  const completed = companyTasks.filter(t => statusLevel(t.status) === "เสร็จแล้ว").length;
  const pending = companyTasks.filter(t =>
    statusLevel(t.status) === "ยังไม่เริ่ม" || statusLevel(t.status) === "กำลังดำเนินการ"
  ).length;
  const pct = total ? (completed / total * 100) : 0;

  function categorizeTaskType(taskType) {
    return taskGroupOf(taskType);
  }

  const categoryOrder = TASK_GROUP_ORDER;

  pageContent.innerHTML = `
    <div class="page-heading">
      <div>
        <div class="eyebrow">ACC TRACKER / WORKSPACE</div>
        <h1>งานของ ${escapeHTML(companyName)}</h1>
        <p>${escapeHTML(companyCode)} • เดือนภาษี ${THAI_MONTHS[tax.month - 1]} ${taxYear}</p>
      </div>
      <button class="text-button" onclick="renderDashboard()">กลับสู่ Dashboard</button>
    </div>

    <div class="module-view">
      <div class="progress-summary-card">
        <div class="progress-stats">
          <div class="stat-item">
            <span class="stat-label">งานทั้งหมด</span>
            <span class="stat-value">${total}</span>
          </div>
          <div class="stat-item">
            <span class="stat-label">เสร็จแล้ว</span>
            <span class="stat-value green-text">${completed}</span>
          </div>
          <div class="stat-item">
            <span class="stat-label">ค้างดำเนินการ</span>
            <span class="stat-value red-text">${pending}</span>
          </div>
        </div>
        <div class="progress-overall">
          <div class="progress-label">ความคืบหน้า: <span>${pct.toFixed(1)}%</span></div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%"></div>
          </div>
        </div>
      </div>

      ${categoryOrder.map(category => {
        const typeTasks = companyTasks.filter(t => categorizeTaskType(t.task_type) === category);
        if (typeTasks.length === 0) return "";

        const typeCompleted = typeTasks.filter(t => statusLevel(t.status) === "เสร็จแล้ว").length;
        const typePct = typeTasks.length ? (typeCompleted / typeTasks.length * 100) : 0;

        return `
          <div class="task-type-section">
            <div class="task-type-header">
              <span class="task-type-name">${escapeHTML(category)}</span>
              <span class="task-type-stats">${typeTasks.length} รายการ • เสร็จ ${typeCompleted}</span>
              <span class="task-type-progress">${typePct.toFixed(1)}%</span>
            </div>
            <div class="task-type-progress-bar">
              <div class="progress-fill" style="width:${typePct}%"></div>
            </div>
            <div class="task-company-items">
              ${typeTasks.map(task => `
                <div class="task-row">
                  <div class="task-symbol doc">☷</div>
                  <div class="task-info">
                    <strong>${escapeHTML(task.task_type)}</strong>
                    <div class="muted small">${escapeHTML(task.status)}</div>
                  </div>
                  <div class="task-meta">
                    <select class="filter-chip task-status-select" data-task-id="${escapeHTML(task.task_id)}" style="max-width:170px">
                      ${statusOptionsFor(task.task_type).map(status => `
                        <option value="${escapeHTML(status)}" ${task.status === status ? "selected" : ""}>
                          ${escapeHTML(status)}
                        </option>
                      `).join("")}
                    </select>
                    <span class="due-date">${getDueDateText(task.task_type, taxYear, taxMonth)}</span>
                    ${task.notes ? `<span class="task-note">${escapeHTML(task.notes)}</span>` : ""}
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        `;
      }).join("")}

      ${companyTasks.length === 0 ? `
        <div class="module-empty">
          <div class="empty-icon">📭</div>
          <strong>ไม่มีงานของบริษัทนี้ในเดือนนี้</strong>
        </div>
      ` : ""}
    </div>

    <div class="footer-note">
      ACC TRACKER <span>•</span> VERSION 0.2
    </div>
  `;

  pageContent.querySelectorAll(".task-status-select").forEach(select => {
    select.addEventListener("change", async event => {
      await updateTaskStatus(
        event.target.dataset.taskId,
        event.target.value,
        event.target
      );
      renderCompanyDashboard(companyId);
    });
  });

  setHash("company-" + companyId);
}

function filterPendingByCompany(companyId) {
  currentPage = "pendingCompany";
  currentCompanyId = companyId;

  const tax = getTaxMonth();
  const taxYear = tax.year;
  const taxMonth = tax.month;

  const companyTasks = tasks.filter(t =>
    String(t.buddhist_year) === String(taxYear) &&
    String(t.month) === String(taxMonth) &&
    String(t.company_id) === String(companyId) &&
    (statusLevel(t.status) === "ยังไม่เริ่ม" || statusLevel(t.status) === "กำลังดำเนินการ")
  );

  const companyName = getTaskCompanyName(companyTasks[0]) || companyId;
  const companyCode = companyTasks[0]?.company_code || "";

  function categorizeTaskType(taskType) {
    return taskGroupOf(taskType);
  }

  const categoryOrder = TASK_GROUP_ORDER;

  pageContent.innerHTML = `
    <div class="page-heading">
      <div>
        <div class="eyebrow">ACC TRACKER / WORKSPACE</div>
        <h1>งานของ ${escapeHTML(companyName)}</h1>
        <p>${escapeHTML(companyCode)} • เดือนภาษี ${THAI_MONTHS[tax.month - 1]} ${taxYear}</p>
      </div>
      <button class="text-button" onclick="renderPendingTasks()">กลับหน้างานค้าง</button>
    </div>

    <div class="module-view">
      ${categoryOrder.map(category => {
        const typeTasks = companyTasks.filter(t => categorizeTaskType(t.task_type) === category);
        if (typeTasks.length === 0) return "";

        return `
          <div class="task-type-section">
            <div class="task-type-header">
              <span class="task-type-name">${escapeHTML(category)}</span>
              <span class="task-type-stats">${typeTasks.length} รายการ</span>
            </div>
            <div class="task-company-items">
              ${typeTasks.map(task => `
                <div class="task-row">
                  <div class="task-symbol doc">☷</div>
                  <div class="task-info">
                    <strong>${escapeHTML(task.task_type)}</strong>
                    <div class="muted small">${escapeHTML(task.status)}</div>
                  </div>
                  <div class="task-meta">
                    <select class="filter-chip task-status-select" data-task-id="${escapeHTML(task.task_id)}" style="max-width:170px">
                      ${statusOptionsFor(task.task_type).map(status => `
                        <option value="${escapeHTML(status)}" ${task.status === status ? "selected" : ""}>
                          ${escapeHTML(status)}
                        </option>
                      `).join("")}
                    </select>
                    <span class="due-date">${getDueDateText(task.task_type, taxYear, taxMonth)}</span>
                    ${task.notes ? `<span class="task-note">${escapeHTML(task.notes)}</span>` : ""}
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        `;
      }).join("")}

      ${companyTasks.length === 0 ? `
        <div class="module-empty">
          <div class="empty-icon">✓</div>
          <strong>ไม่มีงานค้างของบริษัทนี้ในเดือนนี้</strong>
        </div>
      ` : ""}
    </div>

    <div class="footer-note">
      ACC TRACKER <span>•</span> VERSION 0.2
    </div>
  `;

  pageContent.querySelectorAll(".task-status-select").forEach(select => {
    select.addEventListener("change", async event => {
      await updateTaskStatus(
        event.target.dataset.taskId,
        event.target.value,
        event.target
      );
      filterPendingByCompany(companyId);
    });
  });

  setHash("pending-" + companyId);
}

function setText(id, value) {
  const element = document.getElementById(id);

  if (element) element.textContent = value;
}

function getTaxMonthDisplay() {
  let taxMonthIndex = currentMonthIndex - 1;
  let taxYear = currentBuddhistYear;

  if (taxMonthIndex < 0) {
    taxMonthIndex = 11;
    taxYear -= 1;
  }

  return "เดือนภาษี: " + THAI_MONTHS[taxMonthIndex] + " " + taxYear;
}

function updateMonthDisplay() {
  const processingEl = document.getElementById("processingMonthDisplay");
  const taxEl = document.getElementById("taxMonthDisplay");

  if (processingEl) {
    processingEl.textContent = THAI_MONTHS[currentMonthIndex] + " " + currentBuddhistYear;
  }

  if (taxEl) {
    taxEl.textContent = getTaxMonthDisplay();
  }
}


function initMonthControl() {
  const prevBtn = document.getElementById("prevMonth");
  const nextBtn = document.getElementById("nextMonth");
  const todayBtn = document.getElementById("todayButton");

  if (prevBtn) {
    prevBtn.addEventListener("click", () => {
      currentMonthIndex -= 1;

      if (currentMonthIndex < 0) {
        currentMonthIndex = 11;
        currentBuddhistYear -= 1;
      }

      updateMonthDisplay();
      renderDashboardData();
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener("click", () => {
      currentMonthIndex += 1;

      if (currentMonthIndex > 11) {
        currentMonthIndex = 0;
        currentBuddhistYear += 1;
      }

      updateMonthDisplay();
      renderDashboardData();
    });
  }

  if (todayBtn) {
    todayBtn.addEventListener("click", () => {
      const today = new Date();

      currentMonthIndex = today.getMonth();
      currentBuddhistYear = today.getFullYear() + 543;

      updateMonthDisplay();
      renderDashboardData();

      showToast("กลับสู่เดือนปัจจุบันแล้ว");
    });
  }

  updateMonthDisplay();
  renderDashboardData();
}



/* 11. NAVIGATION */

function setActive(page) {
  currentPage = page;
  navPage = page;
  AccMobile.leave();
  v2RenderTopbarPeriod(false);    // หน้าที่ใช้งวดจะแสดงแถบเองตอนวาด

  document.querySelectorAll("[data-page]").forEach(el => {
    el.classList.toggle("active", el.dataset.page === page);
  });

  // แถบล่าง: หน้าที่เปิดจากเมนู ให้ปุ่มเพิ่มเติมสว่าง
  document.getElementById("mobileMore")
    ?.classList.toggle("active", !["dashboard", "tasks", "calendar"].includes(page));

  const crumb = document.getElementById("pageCrumb");

  if (crumb) {
    crumb.textContent = pageMeta[page][0];
  }
}

function renderDashboard() {
  const template = document.getElementById("dashboardTemplate");

  if (!template || !pageContent) {
    console.error("Dashboard template or pageContent not found");
    return;
  }

  pageContent.innerHTML = template.innerHTML;

  renderDashboardData();

  initMonthControl();
}

// ==========================================
// ACC TRACKER - EXCEL IMPORT PREVIEW
// READ ONLY: ยังไม่เขียนข้อมูลลง Supabase
// ==========================================

let accImportPreviewResult = null;
let accImportChangeFilter = "all";
let accImportApprovedRows = new Set();
let accImportNewApprovedRows = new Set();

function accImportValue(value) {
  return String(value ?? "").trim();
}

function accImportNumber(value) {
  if (value === "" || value === null || value === undefined) return NaN;
  return Number(value);
}

function accImportOptionNames(items) {
  return new Set((items || [])
    .filter(item => item && item.is_active !== false)
    .map(item => accImportValue(
      typeof item === "string" ? item : item.name
    ))
    .filter(Boolean));
}

function accImportDate(value) {
  if (value === "" || value === null || value === undefined) return "";

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }

  if (typeof value === "number" && window.XLSX) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) {
      const date = new Date(Date.UTC(
        parsed.y, parsed.m - 1, parsed.d,
        parsed.H || 0, parsed.M || 0, Math.floor(parsed.S || 0)
      ));
      return date.toISOString();
    }
  }

  const text = accImportValue(value);
  const thaiDate = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);

  if (thaiDate) {
    let year = Number(thaiDate[3]);
    if (year > 2400) year -= 543;

    const date = new Date(Date.UTC(
      year, Number(thaiDate[2]) - 1, Number(thaiDate[1])
    ));

    return Number.isNaN(date.getTime()) ? "" : date.toISOString();
  }

  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function accImportKey(row) {
  return [
    row.buddhist_year,
    row.month,
    row.company_id,
    row.task_type
  ].join("|");
}

function accImportNormalize(row) {
  return {
    buddhist_year: Number(row.buddhist_year),
    month: Number(row.month),
    company_id: accImportValue(row.company_id),
    company_code: accImportValue(row.company_code),
    company_name: accImportValue(row.company_name),
    task_type: accImportValue(row.task_type),
    status: accImportValue(row.status),
    source_updated_at: accImportDate(row.source_updated_at),
    note: accImportValue(row.note)
  };
}

function accImportCompare(excelRow, dbRow) {
  const fields = [
    "buddhist_year",
    "month",
    "company_id",
    "company_code",
    "company_name",
    "task_type",
    "status",
    "source_updated_at",
    "note"
  ];

  return fields
    .map(field => {
      const newValue = excelRow[field] ?? "";
      const oldValue = field === "source_updated_at"
        ? accImportDate(dbRow[field])
        : (dbRow[field] ?? "");

      if (String(newValue) === String(oldValue)) {
        return null;
      }

      return {
        field,
        oldValue,
        newValue
      };
    })
    .filter(Boolean);
}

function accSetImportChangeFilter(value) {
  accImportChangeFilter = value || "all";
  accRenderExcelPreviewResult();
}

function renderExcelImportPage() {
  pageContent.innerHTML = `
    <section class="import-page">
      <div class="panel import-upload-panel">
        <div class="panel-header">
          <div>
            <h2>Excel Import Preview</h2>
            <p>ตรวจสอบข้อมูล Excel เทียบกับฐานข้อมูล ACC Tracker</p>
          </div>
        </div>

        <div class="import-file-area">
          <label for="accImportFile">เลือกไฟล์ Excel</label>
          <input id="accImportFile" type="file" accept=".xlsx,.xls,.xlsm,.xlsb">
          <p class="muted">รองรับชีตชื่อ “รายการงาน” และจะยังไม่มีการบันทึกข้อมูล</p>
        </div>

        <div id="accImportResult">
          <p class="muted">เลือกไฟล์ Excel เพื่อเริ่มตรวจสอบ</p>
        </div>
      </div>
    </section>
  `;

  const fileInput = document.getElementById("accImportFile");
  fileInput.addEventListener("change", accHandleExcelPreview);
}

/* แยกแถว Excel เป็น invalid / new / unchanged / changed เทียบกับ tasks ในแอป */
function accBuildImportGroups(normalizedRows) {
  const companyIds = new Set((companies || []).map(
    company => accImportValue(company.company_id)
  ));
  const validTaskTypes = accImportOptionNames(taskTypes);
  const validStatuses = accImportOptionNames(taskStatuses);

  const keyCounts = new Map();
  normalizedRows.forEach(row => {
    const key = accImportKey(row);
    keyCounts.set(key, (keyCounts.get(key) || 0) + 1);
  });

  const dbByKey = new Map(
    (tasks || []).map(task => [accImportKey(task), task])
  );

  const groups = {
    invalid: [],
    new: [],
    unchanged: [],
    changed: []
  };

  normalizedRows.forEach(row => {
    const reasons = [];
    const key = accImportKey(row);

    if (!Number.isInteger(row.buddhist_year) ||
        row.buddhist_year < 2400 || row.buddhist_year > 2700) {
      reasons.push("ปี พ.ศ. ไม่ถูกต้อง");
    }

    if (!Number.isInteger(row.month) ||
        row.month < 1 || row.month > 12) {
      reasons.push("เดือนไม่ถูกต้อง");
    }

    if (!row.company_id || !companyIds.has(row.company_id)) {
      reasons.push("ไม่พบ CompanyID ในระบบ");
    }

    if (!row.task_type || !validTaskTypes.has(row.task_type)) {
      reasons.push("ไม่พบประเภทงานหรือประเภทงานไม่ได้เปิดใช้งาน");
    }

    if (!row.status || !validStatuses.has(row.status)) {
      reasons.push("ไม่พบสถานะหรือสถานะไม่ได้เปิดใช้งาน");
    }

    if ((keyCounts.get(key) || 0) > 1) {
      reasons.push("พบ Composite Key ซ้ำในไฟล์ Excel");
    }

    if (reasons.length) {
      groups.invalid.push({ ...row, reasons });
      return;
    }

    const existing = dbByKey.get(key);

    if (!existing) {
      groups.new.push(row);
      return;
    }

    const differences = accImportCompare(row, existing);

    if (differences.length) {
      groups.changed.push({
        ...row,

        // รหัสรายการเดิมใน Supabase
        task_id: existing.task_id,

        // ค่าเดิมจาก Supabase เฉพาะฟิลด์ที่เปลี่ยน
        old_values: Object.fromEntries(
          differences.map(diff => [
            diff.field,
            diff.oldValue
          ])
        ),

        // ค่าใหม่จาก Excel เฉพาะฟิลด์ที่เปลี่ยน
        new_values: Object.fromEntries(
          differences.map(diff => [
            diff.field,
            diff.newValue
          ])
        ),

        differences
      });
    } else {
      groups.unchanged.push(row);
    }
  });

  return groups;
}


async function accHandleExcelPreview(event) {
  const file = event.target.files?.[0];
  // ล้างรายการอนุมัติจากไฟล์ก่อนหน้า
accImportApprovedRows.clear();
accImportNewApprovedRows.clear();
  const resultBox = document.getElementById("accImportResult");

  if (!file || !resultBox) return;

  if (!window.XLSX) {
    resultBox.innerHTML = `<p class="import-error">ไม่พบไลบรารี XLSX กรุณาตรวจสอบการโหลด SheetJS</p>`;
    return;
  }

  resultBox.innerHTML = `<p class="muted">กำลังอ่านและตรวจสอบไฟล์...</p>`;

  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, {
      type: "array",
      cellDates: true
    });

    const sheet = workbook.Sheets["รายการงาน"];

    if (!sheet) {
      throw new Error('ไม่พบชีตชื่อ "รายการงาน" ในไฟล์ Excel');
    }

    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      raw: true,
      defval: ""
    }).filter(row =>
      row.some(value => String(value ?? "").trim() !== "")
    );

    if (rows.length < 2) {
      throw new Error("ไม่พบแถวข้อมูลในไฟล์ Excel");
    }

    const expectedHeaders = [
      "ปี พ.ศ.", "เดือน", "CompanyID", "Company Code",
      "บริษัท", "ประเภทงาน", "สถานะ", "อัปเดตเมื่อ", "หมายเหตุ"
    ];

    const headers = rows[0].map(accImportValue);
    const missingHeaders = expectedHeaders.filter(
      header => !headers.includes(header)
    );

    if (missingHeaders.length) {
      throw new Error("หัวตารางไม่ครบ: " + missingHeaders.join(", "));
    }

    const column = Object.fromEntries(
      expectedHeaders.map(header => [header, headers.indexOf(header)])
    );

    const excelRows = rows.slice(1).map((cells, index) => ({
      excel_row: index + 2,
      buddhist_year: cells[column["ปี พ.ศ."]],
      month: cells[column["เดือน"]],
      company_id: cells[column["CompanyID"]],
      company_code: cells[column["Company Code"]],
      company_name: cells[column["บริษัท"]],
      task_type: cells[column["ประเภทงาน"]],
      status: cells[column["สถานะ"]],
      source_updated_at: cells[column["อัปเดตเมื่อ"]],
      note: cells[column["หมายเหตุ"]]
    })).filter(row => Object.values(row).some(value => accImportValue(value)));

    const normalizedRows = excelRows.map(row => ({
      ...row,
      ...accImportNormalize(row)
    }));

    const groups = accBuildImportGroups(normalizedRows);

    accImportApprovedRows.clear();
    accImportPreviewResult = {
      fileName: file.name,
      total: normalizedRows.length,
      normalizedRows,
      groups
    };

    accRenderExcelPreviewResult();
  } catch (error) {
    resultBox.innerHTML = `
      <p class="import-error">${escapeHTML(error.message || "เกิดข้อผิดพลาดในการอ่านไฟล์")}</p>
    `;
  }
}


function accSetImportRowApproval(excelRow, checked) {
  const rowNumber = Number(excelRow);

  if (!Number.isInteger(rowNumber)) return;

  if (checked) {
    accImportApprovedRows.add(rowNumber);
  } else {
    accImportApprovedRows.delete(rowNumber);
  }

  accRenderExcelPreviewResult();
}


function accSetImportNewRowApproval(excelRow, checked) {
  const rowNumber = Number(excelRow);
  if (!Number.isInteger(rowNumber)) return;

  if (checked) {
    accImportNewApprovedRows.add(rowNumber);
  } else {
    accImportNewApprovedRows.delete(rowNumber);
  }

  accRenderExcelPreviewResult();
}

function accSetImportNewBulkApproval(checked) {
  if (!accImportPreviewResult) return;

  const rows = accImportPreviewResult.groups.new;

  rows.forEach(row => {
    if (checked) {
      accImportNewApprovedRows.add(Number(row.excel_row));
    } else {
      accImportNewApprovedRows.delete(Number(row.excel_row));
    }
  });

  accRenderExcelPreviewResult();
}


function accSetImportBulkApproval(checked) {
  if (!accImportPreviewResult) return;

  const { groups } = accImportPreviewResult;

  const rows = groups.changed.filter(row =>
    accImportChangeFilter === "all" ||
    (row.differences || []).some(
      diff => diff.field === accImportChangeFilter
    )
  );

  rows.forEach(row => {
    if (checked) {
      accImportApprovedRows.add(Number(row.excel_row));
    } else {
      accImportApprovedRows.delete(Number(row.excel_row));
    }
  });

  accRenderExcelPreviewResult();
}



function accRenderExcelPreviewResult() {
  const box = document.getElementById("accImportResult");
  if (!box || !accImportPreviewResult) return;

  const { total, groups, fileName } = accImportPreviewResult;

  const changeFilterOptions = [
    ["all", "ทุกฟิลด์ที่เปลี่ยนแปลง"],
    ["status", "สถานะ"],
    ["company_code", "Company Code"],
    ["company_name", "ชื่อบริษัท"],
    ["company_id", "CompanyID"],
    ["task_type", "ประเภทงาน"],
    ["note", "หมายเหตุ"],
    ["source_updated_at", "วันที่อัปเดต"],
    ["buddhist_year", "ปี พ.ศ."],
    ["month", "เดือน"]
  ];

  const changedItems = groups.changed.filter(row =>
    accImportChangeFilter === "all" ||
    (row.differences || []).some(
      diff => diff.field === accImportChangeFilter
    )
  );

  const approvedCount = groups.changed.filter(row =>
    accImportApprovedRows.has(Number(row.excel_row))
  ).length;

  const approvedItems = groups.changed.filter(row =>
    accImportApprovedRows.has(Number(row.excel_row))
  );

  const approvedNewItems = groups.new.filter(row =>
    accImportNewApprovedRows.has(Number(row.excel_row))
  );

  const filteredApprovedCount = changedItems.filter(row =>
    accImportApprovedRows.has(Number(row.excel_row))
  ).length;

  const allFilteredApproved =
    changedItems.length > 0 &&
    changedItems.every(row =>
      accImportApprovedRows.has(Number(row.excel_row))
    );

  const fieldLabels = {
    buddhist_year: "ปี พ.ศ.",
    month: "เดือน",
    company_id: "CompanyID",
    company_code: "Company Code",
    company_name: "ชื่อบริษัท",
    task_type: "ประเภทงาน",
    status: "สถานะ",
    source_updated_at: "อัปเดตเมื่อ",
    note: "หมายเหตุ"
  };

  const summary = [
    ["ข้อมูลใหม่", groups.new.length],
    ["ข้อมูลเหมือนเดิม", groups.unchanged.length],
    ["ข้อมูลเปลี่ยนแปลง", groups.changed.length],
    ["ข้อมูลผิดปกติ", groups.invalid.length]
  ];

  const details = [
    ["ข้อมูลใหม่", groups.new],
    ["ข้อมูลเปลี่ยนแปลง", changedItems],
    ["ข้อมูลผิดปกติ", groups.invalid]
  ];


  const statusChangedCount = groups.changed.filter(row =>
    (row.differences || []).some(diff => diff.field === "status")
  ).length;

  const otherChangedCount = groups.changed.filter(row =>
    (row.differences || []).some(diff => diff.field !== "status")
  ).length;

  const importPlan = [
    {
      label: "รายการใหม่",
      count: groups.new.length,
      action: "เตรียมเพิ่มข้อมูลใหม่",
      detail: "จะเพิ่มด้วย Composite Key และไม่เขียนทับข้อมูลเดิม"
    },
    {
      label: "รายการเหมือนเดิม",
      count: groups.unchanged.length,
      action: "ข้ามรายการ",
      detail: "ไม่มีความจำเป็นต้องบันทึกซ้ำ"
    },
    {
      label: "รายการเปลี่ยนแปลง",
      count: groups.changed.length,
      action: "รออนุมัติ",
      detail: "ต้องเลือกและตรวจสอบก่อนเปลี่ยนข้อมูล"
    },
    {
      label: "รายการผิดปกติ",
      count: groups.invalid.length,
      action: "ระงับการนำเข้า",
      detail: "ต้องแก้ไขข้อมูลก่อน"
    }
  ];


  box.innerHTML = `
    <div class="import-summary">
      <p>ไฟล์: <strong>${escapeHTML(fileName)}</strong></p>
      <p>จำนวนแถวข้อมูลทั้งหมด:
        <strong>${formatNumber(total)}</strong>
      </p>

      <div class="import-summary-grid">
        ${summary.map(([label, count]) => `
          <div class="import-summary-card">
            <span>${label}</span>
            <strong>${formatNumber(count)}</strong>
          </div>
        `).join("")}
      </div>
    </div>

    ${details.map(([label, items]) => `
      <div class="import-detail-group">
        <h3>${label} (${formatNumber(items.length)})</h3>
        
        ${label === "ข้อมูลเปลี่ยนแปลง" ? `
          <div class="import-change-filter">
            <label for="accImportChangeFilter">
              กรองรายการตามฟิลด์ที่เปลี่ยน
            </label>
            <select
              id="accImportChangeFilter"
              onchange="accSetImportChangeFilter(this.value)"
            >
              ${changeFilterOptions.map(([value, text]) => `
                <option
                  value="${value}"
                  ${accImportChangeFilter === value ? "selected" : ""}
                >${text}</option>
              `).join("")}
            </select>
            
            <span class="muted">
              แสดง ${formatNumber(items.length)}
              จาก ${formatNumber(groups.changed.length)} รายการ
            </span>

            <div class="import-selection-actions">
              <button
                type="button"
                class="btn btn-secondary"
                onclick="accSetImportBulkApproval(true)"
              >
                เลือกทั้งหมดตามตัวกรอง
              </button>

              <button
                type="button"
                class="btn btn-secondary"
                onclick="accSetImportBulkApproval(false)"
              >
                ยกเลิกทั้งหมดตามตัวกรอง
              </button>
            </div>

            <p class="import-selection-count">
              เลือกแล้ว ${formatNumber(filteredApprovedCount)}
              จาก ${formatNumber(items.length)} รายการที่แสดง
              <br>
              รวมเลือกแล้ว ${formatNumber(approvedCount)}
              จาก ${formatNumber(groups.changed.length)} รายการ
            </p>

          </div>
        ` : ""}

        ${label === "ข้อมูลใหม่" ? `
          <div class="import-selection-actions">
            <button
              type="button"
              class="btn btn-secondary"
              onclick="accSetImportNewBulkApproval(true)"
            >
              เลือกข้อมูลใหม่ทั้งหมด
            </button>

            <button
              type="button"
              class="btn btn-secondary"
              onclick="accSetImportNewBulkApproval(false)"
            >
              ยกเลิกข้อมูลใหม่ทั้งหมด
            </button>
          </div>

          <p class="import-selection-count">
            เลือกแล้ว ${formatNumber(approvedNewItems.length)}
            จาก ${formatNumber(groups.new.length)} รายการ
          </p>
        ` : ""}

        ${items.length ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  ${["ข้อมูลเปลี่ยนแปลง", "ข้อมูลใหม่"].includes(label) ? `
                    <th>
                      <input
                        type="checkbox"
                        aria-label="เลือกทั้งหมด"
                        ${
                          label === "ข้อมูลเปลี่ยนแปลง"
                            ? (allFilteredApproved ? "checked" : "")
                            : (
                                items.length > 0 &&
                                items.every(row =>
                                  accImportNewApprovedRows.has(Number(row.excel_row))
                                )
                                  ? "checked"
                                  : ""
                              )
                        }
                        onchange="${
                          label === "ข้อมูลเปลี่ยนแปลง"
                            ? "accSetImportBulkApproval(this.checked)"
                            : "accSetImportNewBulkApproval(this.checked)"
                        }"
                      >
                    </th>
                  ` : ""}
                  <th>แถว Excel</th>
                  <th>ปี</th>
                  <th>เดือน</th>
                  <th>บริษัท</th>
                  <th>ประเภทงาน</th>
                  <th>สถานะ</th>
                  <th>รายละเอียด</th>
                </tr>
              </thead>

              
              <tbody>
                ${items.slice(0, 100).map(row => `
                  <tr>
                    ${label === "ข้อมูลเปลี่ยนแปลง" ? `
                      <td>
                        <input
                          type="checkbox"
                          aria-label="เลือกแถว Excel ${row.excel_row}"
                          ${
                            label === "ข้อมูลเปลี่ยนแปลง"
                              ? (accImportApprovedRows.has(Number(row.excel_row)) ? "checked" : "")
                              : (accImportNewApprovedRows.has(Number(row.excel_row)) ? "checked" : "")
                          }
                          onchange="${
                            label === "ข้อมูลเปลี่ยนแปลง"
                              ? `accSetImportRowApproval(${Number(row.excel_row)}, this.checked)`
                              : `accSetImportNewRowApproval(${Number(row.excel_row)}, this.checked)`
                          }"
                        >
                      </td>
                    ` : ""}
                    <td>${row.excel_row}</td>
                    <td>${escapeHTML(row.buddhist_year)}</td>
                    <td>${escapeHTML(row.month)}</td>
                    <td>${escapeHTML(row.company_name)}</td>
                    <td>${escapeHTML(row.task_type)}</td>
                    <td>${escapeHTML(row.status)}</td>
                    <td>

                      ${
                        row.differences?.length
                          ? `
                            <details>
                              <summary>
                                ดูความแตกต่าง (${row.differences.length})
                              </summary>
                              <table class="data-table">
                                <thead>
                                  <tr>
                                    <th>ฟิลด์</th>
                                    <th>ค่าเดิม (Supabase)</th>
                                    <th>ค่าใหม่ (Excel)</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  ${row.differences.map(diff => `
                                    <tr>
                                      <td>${fieldLabels[diff.field] || escapeHTML(diff.field)}</td>
                                      <td>${escapeHTML(String(diff.oldValue ?? "") || "(ว่าง)")}</td>
                                      <td>${escapeHTML(String(diff.newValue ?? "") || "(ว่าง)")}</td>
                                    </tr>
                                  `).join("")}
                                </tbody>
                              </table>
                            </details>
                          `
                          : escapeHTML(
                              (row.reasons || []).join(", ") || "-"
                            )
                      }
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>

          ${items.length > 100
            ? `<p class="muted">
                แสดง 100 รายการแรกจากทั้งหมด
                ${formatNumber(items.length)} รายการ
              </p>`
            : ""}
        ` : `<p class="muted">ไม่มีรายการ</p>`}
      </div>
    `).join("")}

    <div class="import-approval-preview">
      <h3>ตรวจสอบรายการที่เลือก (${formatNumber(approvedItems.length)})</h3>

      ${
        approvedItems.length
          ? approvedItems.map(row => `
            <div class="import-approval-item">
              <h4>
                Excel แถว ${row.excel_row} -
                ${escapeHTML(row.company_name)}
              </h4>

              <p class="muted">
                ปี ${escapeHTML(row.buddhist_year)}
                เดือน ${escapeHTML(row.month)}
                | ${escapeHTML(row.task_type)}
              </p>

              <table class="data-table">
                <thead>
                  <tr>
                    <th>ฟิลด์</th>
                    <th>ค่าเดิม (Supabase)</th>
                    <th>ค่าใหม่ (Excel)</th>
                  </tr>
                </thead>
                <tbody>
                  ${(row.differences || []).map(diff => `
                    <tr>
                      <td>${fieldLabels[diff.field] || escapeHTML(diff.field)}</td>
                      <td>${escapeHTML(String(diff.oldValue ?? "") || "(ว่าง)")}</td>
                      <td>${escapeHTML(String(diff.newValue ?? "") || "(ว่าง)")}</td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          `).join("")
          : `<p class="muted">ยังไม่มีรายการที่เลือก กรุณาติ๊กเลือกรายการจากตารางด้านบน</p>`
      }

      <div class="import-approval-actions">
        <button
          type="button"
          class="btn btn-primary"
          id="accImportApplyButton"
          ${approvedItems.length === 0 ? "disabled" : ""}
          onclick="accApplyApprovedExcelChanges()"
        >
          อนุมัติและบันทึก ${formatNumber(approvedItems.length)} รายการ
        </button>

        <p id="accImportSaveStatus" class="muted"></p>
      </div>

      <p class="import-readonly-note">
        รายการนี้เป็นเพียงตัวอย่างการเปลี่ยนแปลงที่เลือกไว้
        ยังไม่มีการบันทึกข้อมูลลง Supabase
      </p>
    </div>

    <div class="import-approval-preview">
      <h3>ตรวจสอบข้อมูลใหม่ที่เลือก (${formatNumber(approvedNewItems.length)})</h3>

      ${
        approvedNewItems.length
          ? approvedNewItems.map(row => `
            <div class="import-approval-item">
              <h4>
                Excel แถว ${row.excel_row} -
                ${escapeHTML(row.company_name)}
              </h4>
              <p class="muted">
                ปี ${escapeHTML(row.buddhist_year)}
                เดือน ${escapeHTML(row.month)}
                | ${escapeHTML(row.task_type)}
              </p>
              <p>สถานะ: ${escapeHTML(row.status)}</p>
            </div>
          `).join("")
          : `<p class="muted">ยังไม่มีข้อมูลใหม่ที่เลือก กรุณาติ๊กเลือกรายการจากตารางด้านบน</p>`
      }

      <div class="import-approval-actions">
        <button
          type="button"
          class="btn btn-primary"
          id="accImportNewApplyButton"
          ${approvedNewItems.length === 0 ? "disabled" : ""}
          onclick="accApplyApprovedNewExcelRows()"
        >
          เพิ่มข้อมูลใหม่ ${formatNumber(approvedNewItems.length)} รายการ
        </button>
        <p id="accImportNewSaveStatus" class="muted"></p>
      </div>
    </div>

    <div class="import-plan">
      <div class="import-plan-header">
        <h3>Import Plan</h3>
        <span class="muted">แผนการนำเข้าข้อมูล</span>
      </div>

      <div class="import-plan-grid">
        ${importPlan.map(item => `
          <div class="import-plan-card">
            <span>${item.label}</span>
            <strong>${formatNumber(item.count)}</strong>
            <b>${item.action}</b>
            <small>${item.detail}</small>
          </div>
        `).join("")}
      </div>

      <div class="import-plan-status">
        <h4>รายละเอียดการเปลี่ยนแปลง</h4>
        <p>
          เปลี่ยนสถานะ:
          <strong>${formatNumber(statusChangedCount)}</strong> รายการ
        </p>
        <p>
          เปลี่ยนฟิลด์อื่น:
          <strong>${formatNumber(otherChangedCount)}</strong> รายการ
        </p>
        <p class="muted">
          รายการที่มีการเปลี่ยนทั้งสถานะและฟิลด์อื่น
          อาจถูกนับอยู่ในทั้งสองประเภท
        </p>
      </div>

      <div class="import-plan-warning">
        <strong>ยังไม่เริ่มนำเข้าข้อมูล</strong>
        <p>
          แผนนี้เป็นการประเมินจากไฟล์ Excel เทียบกับ Supabase เท่านั้น
          ยังไม่มีการ INSERT, UPDATE หรือ DELETE ข้อมูล
        </p>
      </div>
    </div>

    <p class="import-readonly-note">
      ผลลัพธ์นี้เป็นการตรวจสอบแบบ Read Only
      ยังไม่มีการเปลี่ยนแปลงข้อมูลใน Supabase
    </p>

  `;
}


function renderModule(page) {
  if (page === "dashboard") {
    renderOverview();
    setHash("dashboard");
    return;
  }

  if (page === "search") {
    renderTasksPage();
    return;
  }

  if (page === "calendar") {
    renderDueCalendar();
    return;
  }

  if (page === "companies") {
    AccCompany.render();
    return;
  }

  if (page === "tasks") {
    renderCompanyList();
    return;
  }

  if (page === "import") {
    renderSyncInfoPage();
    return;
  }

  if (page === "platform" && window.AccPlatform) {
    AccPlatform.render();
    return;
  }

  if (page === "vat" && window.AccVat) {
    AccVat.render();
    return;
  }

  if (page === "audit" && window.AccAudit) {
    AccAudit.render();
    return;
  }

  const [title, desc, icon] = pageMeta[page];

  pageContent.innerHTML = `
    <div class="page-heading">
      <div>
        <div class="eyebrow">ACC TRACKER / WORKSPACE</div>
        <h1>${escapeHTML(title)}</h1>
        <p>${escapeHTML(desc)}</p>
      </div>
    </div>

    <div class="module-view">
      <div class="module-empty">
        <div class="empty-icon">${escapeHTML(icon)}</div>
        <strong>${escapeHTML(title)}</strong>
        <p>โมดูลนี้จะพัฒนาในขั้นตอนถัดไป</p>
      </div>
    </div>

    <div class="footer-note">
      ACC TRACKER <span>•</span> VERSION 0.2
    </div>
  `;

  setHash(page);
}


/* 11c. SYNC INFO PAGE (แทนหน้า Excel Import เดิม) */
function renderSyncInfoPage() {
  currentPage = "import";
  const latest = tasks
    .map(t => t.last_modified_at)
    .filter(Boolean)
    .sort()
    .pop();
  const latestText = latest
    ? new Date(latest).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })
    : "-";

  pageContent.innerHTML = `
    <div class="v2 v2-more">
      <div class="v2-company-head">
        <h1>ซิงก์กับ Google Sheet</h1>
        <span class="v2-muted">อัตโนมัติทุก 10 นาที</span>
      </div>
      <section class="v2-card v2-info">
        <div class="v2-info-row"><span>ข้อมูลล่าสุดในแอป</span><strong>${escapeHTML(latestText)}</strong></div>
        <div class="v2-info-row"><span>งานทั้งหมด</span><strong>${formatNumber(tasks.length)} รายการ</strong></div>
        <div class="v2-info-row"><span>ชีต</span><strong class="v2-ellipsis">AE ACCOUNTING WORK TRACKER</strong></div>
      </section>
      <h2 class="v2-h">แก้ได้ทั้งสองที่</h2>
      <section class="v2-card v2-info">
        <p>เปลี่ยนสถานะในแอป → ชีตอัปเดตในรอบซิงก์ถัดไป</p>
        <p>แก้ในชีต → แอปเห็นหลังซิงก์ หรือกดเมนู ⚔️ SYSTEM → 🔄 Sync กับแอปตอนนี้</p>
        <p>ถ้าแก้งานเดียวกันทั้งสองที่ ระบบใช้ค่าที่แก้ล่าสุด</p>
      </section>
      <button class="v2-more-btn" onclick="location.reload()">โหลดข้อมูลใหม่</button>
    </div>
  `;

  setHash("import");
}


/* 12. COMPANIES PAGE → company.js */


/* 13. TASKS PAGE */


function renderTasksPage() {
  if (AccMobile.on()) {
    AccMobile.renderSearch();
    setHash("search");
    return;
  }

  pageContent.innerHTML = `
    <div class="page-heading">
      <div>
        <div class="eyebrow">ACC TRACKER / WORKSPACE</div>
        <h1>งานทั้งหมด</h1>
        <p>ค้นหาและจัดการรายการงานบัญชี</p>
      </div>
    </div>

    <div class="module-view">
      <div class="module-toolbar" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;">

        <input
          class="search-box"
          type="search"
          id="taskSearch"
          placeholder="ค้นหาบริษัท / Company Code / ประเภทงาน"
        >

        <select class="filter-chip" id="taskYearFilter">
          <option value="">ทุกปี</option>
          ${[...new Set(tasks.map(t => String(t.buddhist_year)))].sort((a,b) => Number(b)-Number(a)).map(year => `
            <option value="${escapeHTML(year)}">${escapeHTML(year)}</option>
          `).join("")}
        </select>

        <select class="filter-chip" id="taskMonthFilter">
          <option value="">ทุกเดือน</option>
          ${Array.from({length:12},(_,i) => i+1).map(month => `
            <option value="${month}">${month}</option>
          `).join("")}
        </select>

        <select class="filter-chip" id="taskCompanyFilter">
          <option value="">ทุกบริษัท</option>
          ${companies.map(company => `
            <option value="${escapeHTML(String(company.company_id))}">
              ${escapeHTML(company.company_name || company.company_code || company.company_id)}
            </option>
          `).join("")}
        </select>

        <select class="filter-chip" id="taskTypeFilter">
          <option value="">ทุกประเภทงาน</option>
          ${[...new Set(tasks.map(t => t.task_type).filter(Boolean))].sort().map(type => `
            <option value="${escapeHTML(type)}">
              ${escapeHTML(type)}
            </option>
          `).join("")}
        </select>

        <select class="filter-chip" id="taskStatusFilter">
          <option value="">ทุกสถานะ</option>
          ${allStatusNames().map(status => `
            <option value="${escapeHTML(status)}">
              ${escapeHTML(status)}
            </option>
          `).join("")}
        </select>
      </div>

      <div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap;">
        <button class="btn btn-primary" id="taskSearchButton">
          ค้นหา
        </button>

        <button class="btn btn-secondary" id="taskResetButton">
          ล้างตัวกรอง
        </button>
      </div>

      <div id="taskTableContainer" style="margin-top:18px;">
        <div class="module-empty">
          <strong>ยังไม่ได้ค้นหา</strong>
          <p>เลือกตัวกรองแล้วกดค้นหาเพื่อแสดงรายการงาน</p>
        </div>
      </div>
    </div>

    <div class="footer-note">
      ACC TRACKER <span>•</span> LIVE DATABASE
    </div>
  `;

  document.getElementById("taskSearchButton")
    .addEventListener("click", renderTaskTable);

  document.getElementById("taskSearch")
    .addEventListener("keydown", event => {
      if (event.key === "Enter") renderTaskTable();
    });

  document.getElementById("taskResetButton")
    .addEventListener("click", () => {
      document.getElementById("taskSearch").value = "";
      document.getElementById("taskYearFilter").value = "";
      document.getElementById("taskMonthFilter").value = "";
      document.getElementById("taskCompanyFilter").value = "";
      document.getElementById("taskTypeFilter").value = "";
      document.getElementById("taskStatusFilter").value = "";

      const container = document.getElementById("taskTableContainer");

      container.innerHTML = `
        <div class="module-empty">
          <strong>ยังไม่ได้ค้นหา</strong>
          <p>เลือกตัวกรองแล้วกดค้นหาเพื่อแสดงรายการงาน</p>
        </div>
      `;
    });

  setHash("tasks");
}



function renderTaskTable() {
  const query = (
    document.getElementById("taskSearch")?.value || ""
  ).trim().toLowerCase();

  const yearFilter =
    document.getElementById("taskYearFilter")?.value || "";

  const monthFilter =
    document.getElementById("taskMonthFilter")?.value || "";

  const companyFilter =
    document.getElementById("taskCompanyFilter")?.value || "";

  const typeFilter =
    document.getElementById("taskTypeFilter")?.value || "";

  const statusFilter =
    document.getElementById("taskStatusFilter")?.value || "";

  const filtered = tasks.filter(task => {
    const companyName = getTaskCompanyName(task).toLowerCase();
    const taskType = String(task.task_type || "").toLowerCase();
    const companyCode = String(task.company_code || "").toLowerCase();

    const matchesQuery =
      !query ||
      companyName.includes(query) ||
      taskType.includes(query) ||
      companyCode.includes(query);

    const matchesYear =
      !yearFilter ||
      String(task.buddhist_year) === yearFilter;

    const matchesMonth =
      !monthFilter ||
      String(task.month) === monthFilter;

    const matchesCompany =
      !companyFilter ||
      String(task.company_id) === companyFilter;

    const matchesType =
      !typeFilter ||
      task.task_type === typeFilter;

    const matchesStatus =
      !statusFilter ||
      task.status === statusFilter;

    return (
      matchesQuery &&
      matchesYear &&
      matchesMonth &&
      matchesCompany &&
      matchesType &&
      matchesStatus
    );
  });

  const container = document.getElementById("taskTableContainer");

  if (!container) return;

  if (!filtered.length) {
    container.innerHTML = `
      <div class="module-empty">
        <strong>ไม่พบรายการงาน</strong>
        <p>ไม่พบข้อมูลที่ตรงกับตัวกรองที่เลือก</p>
      </div>
    `;
    return;
  }

  const displayRows = filtered.slice(0, 200);

  container.innerHTML = `
    <div style="overflow-x:auto">
      <table style="width:100%;border-collapse:collapse;min-width:700px">
        <thead>
          <tr>
            <th style="text-align:left;padding:12px">บริษัท</th>
            <th style="text-align:left;padding:12px">ประเภทงาน</th>
            <th style="text-align:left;padding:12px">รอบ</th>
            <th style="text-align:left;padding:12px">สถานะ</th>
          </tr>
        </thead>

        <tbody>
          ${displayRows.map(task => `
            <tr style="border-top:1px solid rgba(255,255,255,.08)">
              <td style="padding:12px">
                <strong>${escapeHTML(getTaskCompanyName(task))}</strong>
                <div class="muted small">
                  ${escapeHTML(task.company_code || "")}
                </div>
              </td>

              <td style="padding:12px">
                ${escapeHTML(task.task_type || "-")}
              </td>

              <td style="padding:12px">
                ${escapeHTML(getTaskPeriod(task))}
              </td>

              <td style="padding:12px">
                <select
                  class="filter-chip task-status-select"
                  data-task-id="${escapeHTML(task.task_id)}"
                  style="max-width:170px"
                >
                  ${statusOptionsFor(task.task_type).map(status => `
                    <option
                      value="${escapeHTML(status)}"
                      ${task.status === status ? "selected" : ""}
                    >
                      ${escapeHTML(status)}
                    </option>
                  `).join("")}
                </select>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>

    <p class="muted small" style="padding:12px">
      แสดง ${formatNumber(displayRows.length)} รายการ
      จาก ${formatNumber(filtered.length)} รายการที่ค้นพบ
      ${filtered.length > 200 ? " (จำกัดการแสดงผล 200 รายการแรก)" : ""}
    </p>
  `;

  container.querySelectorAll(".task-status-select").forEach(select => {
    select.addEventListener("change", async event => {
      await updateTaskStatus(
        event.target.dataset.taskId,
        event.target.value,
        event.target
      );
    });
  });
}



/* 14. UPDATE TASK STATUS */

async function updateTaskStatus(taskId, newStatus, selectElement) {
  const task = tasks.find(t =>
    String(t.task_id) === String(taskId)
  );

  if (!task) {
    showToast("ไม่พบข้อมูลงาน");
    return;
  }

  if (!statusOptionsFor(task.task_type).includes(newStatus)) return;

  const previousStatus = task.status;

  if (previousStatus === newStatus) return;

  const changedBy = currentUser?.id || null;

  selectElement.disabled = true;

  // Step 1: UPDATE work_tasks
  // .select() ให้ฐานข้อมูลส่งแถวที่แก้จริงกลับมา: ถ้าไม่มีแถวกลับมา (เช่นหมดเวลาเข้าสู่ระบบ
  // หรือไม่มีสิทธิ์) ถือว่าไม่สำเร็จ ไม่ใช่ขึ้นว่าบันทึกแล้วทั้งที่ข้อมูลไม่เข้า
  const { data: savedRows, error: updateError } = await sbClient
    .from("work_tasks")
    .update({ status: newStatus })
    .eq("task_id", taskId)
    .select("task_id,status");

  const saved = !updateError && Array.isArray(savedRows) && savedRows.length === 1 && savedRows[0].status === newStatus;

  if (!saved) {
    console.error("Update task error:", updateError || savedRows);
    showToast(updateError
      ? "บันทึกไม่สำเร็จ: " + updateError.message
      : "บันทึกไม่สำเร็จ: ฐานข้อมูลไม่ได้รับการแก้ไข ลองเข้าสู่ระบบใหม่");

    selectElement.value = previousStatus;
    selectElement.disabled = false;
    return;
  }

  // UPDATE สำเร็จแล้ว จึงปรับข้อมูลในแอป
  const sameCompany = () => v2PeriodTasks().filter(t => String(t.company_id) === String(task.company_id));
  const wasComplete = v2Stats(sameCompany()).left === 0;
  task.status = newStatus;
  // บริษัทนี้ปิดงานครบงวดพอดี → วาร์ปพื้นหลัง
  const nowStats = v2Stats(sameCompany());
  if (!wasComplete && nowStats.required > 0 && nowStats.left === 0 && window.ACCSpace) window.ACCSpace.warp(1100);

  // Step 2: INSERT task_history
  const { error: historyError } = await sbClient
    .from("task_history")
    .insert([{
      task_id: taskId,
      old_status: previousStatus,
      new_status: newStatus,
      changed_by: changedBy,
      change_note: null
    }]);

  if (historyError) {
    console.error("History insert error:", historyError);
    showToast(
      "เปลี่ยนสถานะสำเร็จ แต่บันทึกประวัติไม่สำเร็จ: " +
      historyError.message
    );
  } else {
    showToast("บันทึกสถานะงานและประวัติเรียบร้อย");
  }
   
  selectElement.disabled = false;

  // Step 3: Re-render หน้าที่เกี่ยวข้อง
  rerenderCurrentView();
}

/* วาดหน้าปัจจุบันใหม่หลังข้อมูลเปลี่ยน (เปลี่ยนสถานะ / import) */
function rerenderCurrentView() {
  updateNavigationCounts();

  switch (currentPage) {
    case "overview":
      renderOverview();
      break;
    case "companyList":
      renderCompanyList();
      break;
    case "leftover":
      AccMobile.renderLeft();
      break;
    case "companies":
      AccCompany.redraw();
      break;
    case "calendar":
      renderDueCalendar();
      break;
    case "taxPending":
      if (v2Here) v2Here.restore();
      break;
    case "companyTasks":
      if (currentCompanyId != null) renderCompanyTasks(currentCompanyId, true);
      break;
    case "search":
      if (AccMobile.on()) AccMobile.results();
      else renderTaskTable();
      break;
    case "tasks":
      renderTaskTable();
      break;
    case "dashboard":
      renderDashboardData();
      break;
    case "pending":
      renderPendingTasks();
      break;
    case "pendingCompany":
      if (currentCompanyId != null) filterPendingByCompany(currentCompanyId);
      break;
    case "company":
      if (currentCompanyId != null) renderCompanyDashboard(currentCompanyId);
      break;
    case "tasklist":
      if (currentTaskListFilter != null) renderTasksByStatus(currentTaskListFilter);
      break;
  }
}


/* 15. MOBILE SIDEBAR */

function openMenu() {
  sidebar?.classList.add("open");
  scrim?.classList.add("show");
}

function closeMenu() {
  sidebar?.classList.remove("open");
  scrim?.classList.remove("show");
}

document.getElementById("menuToggle")
  ?.addEventListener("click", openMenu);

document.getElementById("closeSidebar")
  ?.addEventListener("click", closeMenu);

scrim?.addEventListener("click", closeMenu);

document.getElementById("mobileMore")
  ?.addEventListener("click", openMenu);


/* 16. GLOBAL PAGE CLICK */

document.addEventListener("click", event => {
  const target = event.target.closest("[data-page]");

  if (!target) return;

  const page = target.dataset.page;

  if (!pageMeta[page]) return;

  v2Go(page);
  closeMenu();
});

document.addEventListener("click", event => {
  const target = event.target.closest("[data-click]");

  if (!target) return;

  const action = target.dataset.click;

  if (action === "pending") {
    renderPendingTasks();
    closeMenu();
  }
});

document.addEventListener("click", event => {
  const target = event.target.closest("[data-filter]");

  if (!target) return;

  const filter = target.dataset.filter;

  if (filter === "all") {
    renderTasksByStatus("all");
    closeMenu();
  }

  if (filter === "completed") {
    renderTasksByStatus("completed");
    closeMenu();
  }
});


/* 17. DATE */
document.getElementById("todayButton")
  ?.addEventListener("click", () => {
    const today = new Date();

    currentMonthIndex = today.getMonth();
    currentBuddhistYear = today.getFullYear() + 543;

    updateMonthDisplay();
    renderDashboardData();

    showToast("กลับสู่เดือนปัจจุบันแล้ว");
  });

/* 18. INSTALL PWA */

let deferredPrompt;

const installButton =
  document.getElementById("installButton");

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();

  deferredPrompt = event;

  if (installButton) {
    installButton.hidden = false;
  }
});

installButton?.addEventListener("click", async () => {
  if (!deferredPrompt) {
    showToast("ใช้เมนู Add to Home Screen ในเบราว์เซอร์ได้เลย");
    return;
  }

  deferredPrompt.prompt();

  await deferredPrompt.userChoice;

  deferredPrompt = null;
  installButton.hidden = true;
});


/* 19. SERVICE WORKER */

if (
  "serviceWorker" in navigator &&
  (location.protocol === "https:" || location.hostname === "localhost")
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch(error => console.warn("SW registration failed", error));
  });
}


/* 19b. THEME (อวกาศ / ขาวเงิน / ทอง) — จำไว้ในเครื่อง สลับแล้วโหลดหน้าใหม่ให้ทุกส่วนเปลี่ยนพร้อมกัน */
(function setupThemeSwitch() {
  const current = document.documentElement.getAttribute("data-theme") || "space";
  document.querySelectorAll("[data-theme-opt]").forEach(btn => {
    btn.classList.toggle("on", btn.dataset.themeOpt === current);
    btn.setAttribute("aria-pressed", btn.dataset.themeOpt === current ? "true" : "false");
    btn.addEventListener("click", () => {
      if (btn.dataset.themeOpt === current) return;
      try { localStorage.setItem("acc-theme", btn.dataset.themeOpt); } catch (e) {}
      location.reload();
    });
  });
})();

/* 20. START APPLICATION */

function sortTasks() {
  tasks.sort((a, b) =>
    (Number(a.buddhist_year) - Number(b.buddhist_year)) ||
    (Number(a.month) - Number(b.month)) ||
    String(a.company_id).localeCompare(String(b.company_id)) ||
    (taskTypeOrder(a.task_type) - taskTypeOrder(b.task_type))
  );
}

async function startApplication() {
  if (isLoading) return;

  isLoading = true;

  try {
    setConnectionStatus("Loading...", "กำลังโหลดข้อมูล");

    await Promise.all([
      loadCompanies(),
      AccCompany.load(),
      loadTasks(),
      loadTaskTypes(),
      loadTaskStatuses(),
      loadTaskStatusGroups()
    ]);

    // เรียงงานตาม ปี → เดือน → บริษัท → ลำดับประเภทงาน (เหมือนในชีต)
    sortTasks();

    updateNavigationCounts();

    const profileName = document.getElementById("profileName");

    if (profileName && currentUser) {
      profileName.textContent =
        currentUser.email || "Workspace User";
    }

    const logoutButton =
      document.getElementById("logoutButton");

    if (logoutButton) {
      logoutButton.hidden = false;

      logoutButton.addEventListener("click", logout);
    }

    // เปิดแอปที่หน้าหลักทุกครั้ง
    setHash("dashboard");

    navStart();
    setActive("dashboard");
    renderModule("dashboard");

    setConnectionStatus("ออนไลน์", "เชื่อมต่อฐานข้อมูลแล้ว", true);
    showToast("เชื่อมต่อ ACC Tracker สำเร็จ");

  } catch (error) {
    console.error("Application startup error:", error);

    setConnectionStatus(
      "Database error",
      "ตรวจสอบข้อมูลและสิทธิ์"
    );

    if (pageContent) {
      pageContent.innerHTML = `
        <div class="page-heading">
          <h1>ไม่สามารถโหลดข้อมูลได้</h1>
          <p>เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล</p>
        </div>

        <div class="module-empty">
          <strong>Database Error</strong>
          <p>${escapeHTML(error.message)}</p>
          <button onclick="location.reload()">ลองอีกครั้ง</button>
        </div>
      `;
    }

  } finally {
    isLoading = false;
  }
}


/* 21. INITIAL AUTH CHECK */

(async function initialize() {
  const authenticated = await checkAuthentication();

  if (authenticated) {
    try {
      await startApplication();
    } finally {
      // ปิดหน้าโหลดหลังวาดหน้าหลักเสร็จ (หรือหลังแสดงข้อความ error)
      await unlockApp();
    }
  }
})();

async function accApplyApprovedExcelChanges() {
  const button = document.getElementById("accImportApplyButton");
  const statusBox = document.getElementById("accImportSaveStatus");

  if (!accImportPreviewResult || !button || !statusBox) return;

  const approvedItems = accImportPreviewResult.groups.changed.filter(row =>
    accImportApprovedRows.has(Number(row.excel_row))
  );

  if (!approvedItems.length) {
    statusBox.textContent = "กรุณาเลือกรายการที่ต้องการอนุมัติก่อน";
    return;
  }

  const confirmed = window.confirm(
    `ยืนยันการอัปเดตข้อมูล ${approvedItems.length} รายการลง Supabase หรือไม่?\n\n` +
    "ระบบจะเปลี่ยนเฉพาะรายการที่เลือก และบันทึกประวัติเมื่อมีการเปลี่ยนสถานะ\n\n" +
    "การบันทึกสำเร็จแล้วจะไม่สามารถย้อนกลับด้วยปุ่มยกเลิกได้"
  );

  if (!confirmed) return;

  button.disabled = true;
  statusBox.textContent = "กำลังตรวจสอบและบันทึกข้อมูล...";

  try {
    const { data: sessionData, error: sessionError } =
      await sbClient.auth.getSession();

    if (sessionError) throw sessionError;

    if (!sessionData?.session) {
      throw new Error("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่");
    }

    const payload = approvedItems.map(row => ({
      task_id: row.task_id,
      old_values: row.old_values,
      new_values: row.new_values
    }));

    const { data, error } = await sbClient.rpc(
      "acc_apply_excel_changes",
      { p_items: payload }
    );

    if (error) throw error;

    if (!data || data.success !== true) {
      throw new Error("Supabase ไม่ได้ยืนยันผลการบันทึก");
    }

    // ล้างรายการที่เลือกหลังบันทึกสำเร็จ
    approvedItems.forEach(row => {
      accImportApprovedRows.delete(Number(row.excel_row));
    });

    let successMessage =
      `บันทึกสำเร็จ ${formatNumber(data.updated_count)} รายการ` +
      ` | เพิ่มประวัติสถานะ ${formatNumber(data.history_count)} รายการ`;

    statusBox.textContent = successMessage + " | กำลังโหลดข้อมูลล่าสุด...";

    try {
      await accRefreshAfterImport();
      successMessage += " | ตรวจสอบกับข้อมูลล่าสุดแล้ว";
    } catch (refreshError) {
      console.error("ACC reload after import error:", refreshError);
      successMessage += " | โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณารีเฟรชหน้า";
    }

    accRenderExcelPreviewResult();

    const updatedStatusBox =
      document.getElementById("accImportSaveStatus");

    if (updatedStatusBox) {
      updatedStatusBox.textContent = successMessage;
    }

  } catch (error) {
    console.error("ACC Excel Import Error:", error);

    statusBox.textContent =
      "บันทึกไม่สำเร็จ: " + (error.message || "เกิดข้อผิดพลาด");

  } finally {
    button.disabled = false;
  }
}


async function accApplyApprovedNewExcelRows() {
  const button = document.getElementById("accImportNewApplyButton");
  const statusBox = document.getElementById("accImportNewSaveStatus");

  if (!accImportPreviewResult || !button || !statusBox) return;

  const approvedNewItems = accImportPreviewResult.groups.new.filter(row =>
    accImportNewApprovedRows.has(Number(row.excel_row))
  );

  if (!approvedNewItems.length) {
    statusBox.textContent = "กรุณาเลือกข้อมูลใหม่ที่ต้องการเพิ่มก่อน";
    return;
  }

  const confirmed = window.confirm(
    `ยืนยันการเพิ่มข้อมูลใหม่ ${approvedNewItems.length} รายการลง Supabase หรือไม่?\n\n` +
    "ระบบจะเพิ่มเฉพาะรายการใหม่ และไม่เขียนทับข้อมูลเดิม"
  );

  if (!confirmed) return;

  button.disabled = true;
  statusBox.textContent = "กำลังตรวจสอบและเพิ่มข้อมูลใหม่...";

  try {
    const { data: sessionData, error: sessionError } =
      await sbClient.auth.getSession();

    if (sessionError) throw sessionError;

    if (!sessionData?.session) {
      throw new Error("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่");
    }

    const payload = approvedNewItems.map(row => ({
      buddhist_year: row.buddhist_year,
      month: row.month,
      company_id: row.company_id,
      company_code: row.company_code,
      company_name: row.company_name,
      task_type: row.task_type,
      status: row.status,
      source_updated_at: row.source_updated_at || null,
      note: row.note || null,
      source_file: accImportPreviewResult.fileName,
      source_sheet: "รายการงาน",
      source_row: Number(row.excel_row)
    }));

    const { data, error } = await sbClient.rpc(
      "acc_insert_excel_new",
      { p_items: payload }
    );

    if (error) throw error;

    if (!data || data.success !== true) {
      throw new Error("Supabase ไม่ได้ยืนยันผลการเพิ่มข้อมูล");
    }

    approvedNewItems.forEach(row => {
      accImportNewApprovedRows.delete(Number(row.excel_row));
    });

    let successMessage =
      `เพิ่มข้อมูลสำเร็จ ${formatNumber(data.inserted_count)} รายการ`;

    statusBox.textContent = successMessage + " | กำลังโหลดข้อมูลล่าสุด...";

    try {
      await accRefreshAfterImport();
      successMessage += " | ตรวจสอบกับข้อมูลล่าสุดแล้ว";
    } catch (refreshError) {
      console.error("ACC reload after import error:", refreshError);
      successMessage += " | โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณารีเฟรชหน้า";
    }

    accRenderExcelPreviewResult();

    const updatedStatusBox =
      document.getElementById("accImportNewSaveStatus");

    if (updatedStatusBox) {
      updatedStatusBox.textContent = successMessage;
    }

  } catch (error) {
    console.error("ACC Excel New Import Error:", error);

    statusBox.textContent =
      "เพิ่มข้อมูลไม่สำเร็จ: " + (error.message || "เกิดข้อผิดพลาด");

  } finally {
    const currentButton =
      document.getElementById("accImportNewApplyButton");

    if (currentButton) currentButton.disabled = false;
  }
}


/* หลังบันทึกลง Supabase: โหลด tasks ใหม่ แล้วเทียบไฟล์เดิมกับข้อมูลล่าสุด */
async function accRefreshAfterImport() {
  await loadTasks();
  updateNavigationCounts();

  if (accImportPreviewResult?.normalizedRows) {
    accImportPreviewResult.groups =
      accBuildImportGroups(accImportPreviewResult.normalizedRows);
  }
}


/* =========================================================
   22. V2 VIEWS — ภาพรวม (Dashboard) + งานแบบรายบริษัท
   ========================================================= */

const V2_LEVEL_CLASS = {
  "เสร็จแล้ว": "done",
  "กำลังดำเนินการ": "doing",
  "ยังไม่เริ่ม": "todo",
  "ไม่เกี่ยวข้อง": "na"
};

const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
];

function v2MonthTasks(monthIndex, year) {
  const tax = getTaxMonth(monthIndex, year);
  return tasks.filter(t =>
    Number(t.buddhist_year) === Number(tax.year) &&
    Number(t.month) === Number(tax.month)
  );
}

/** สรุปตัวเลขของชุดงาน: ไม่นับงาน "ไม่เกี่ยวข้อง" ในฐาน % */
function v2Stats(list) {
  const s = { total: list.length, done: 0, doing: 0, todo: 0, na: 0, waitRecord: 0 };
  list.forEach(t => {
    const cls = V2_LEVEL_CLASS[statusLevel(t.status)] || "todo";
    s[cls]++;
    if (t.status === "รับแล้ว รอบันทึก") s.waitRecord++;
  });
  s.required = s.total - s.na;
  s.left = s.required - s.done;
  s.pct = s.required ? Math.round(s.done / s.required * 100) : 0;
  return s;
}

let v2BarSeq = 0;

/** หลอดความคืบหน้า: ยังไม่ครบ = มีแสงวิ่งผ่าน (เหลื่อมเวลากันแต่ละหลอด) · ครบแล้ว = นิ่ง */
function v2Bar(pct, extraClass = "") {
  const w = Math.max(0, Math.min(100, Number(pct) || 0));
  const state = w >= 100 ? "full" : w > 0 ? "shine" : "";
  const delay = ((v2BarSeq++ * 0.37) % 2.4).toFixed(2);
  return `<div class="v2-bar ${extraClass} ${state}"><span style="width:${w}%;--shine-delay:${delay}s"></span></div>`;
}

/* ---------- แบบภาษีประจำปี (ภ.ง.ด.50 / 51): แสดงตั้งแต่ปิดรอบจนถึงกำหนดส่ง ---------- */

function v2FiscalYearEnd(companyId) {
  const c = companies.find(x => String(x.company_id) === String(companyId));
  const m = c ? Number(c.fiscal_year_end_month) : 12;
  return m >= 1 && m <= 12 ? m : 12;
}

/** ช่วงเวลาของแบบประจำปี: start = วันถัดจากปิดรอบ (ครึ่งปี/ทั้งปี), due = กำหนดส่ง (Date ค.ศ.) */
function v2FilingWindow(task) {
  if (taskGroupOf(task.task_type) !== "ยื่นแบบประจำปี") return null;
  const y = Number(task.buddhist_year) - 543;          // ปี ค.ศ. ของแถว
  const m = Number(task.month);                         // เดือนที่ต้องยื่น (ตามแถว)
  const fye = v2FiscalYearEnd(task.company_id);
  const type = String(task.task_type);

  if (type.includes("50")) {
    // ภายใน 150 วันนับจากวันสุดท้ายของรอบบัญชี
    const endYear = m > fye ? y : y - 1;
    const end = new Date(endYear, fye, 0);               // วันสุดท้ายของเดือนปิดรอบ
    const due = new Date(end); due.setDate(due.getDate() + 150);
    const start = new Date(end); start.setDate(start.getDate() + 1);
    const opened = v2CompanyStart(task.company_id);
    return { start, due, notRequired: !!opened && opened > end };   // รอบบัญชีนี้ยังไม่ได้เปิดบริษัท
  }

  // ภ.ง.ด.51: ภายใน 2 เดือนนับจากวันสุดท้ายของครึ่งปีแรก
  const half = ((fye - 7 + 12) % 12) + 1;               // เดือนสิ้นครึ่งปี (ปิด 12 → 6, ปิด 6 → 12)
  const halfYear = m > half ? y : y - 1;
  const halfEnd = new Date(halfYear, half, 0);
  const start = new Date(halfEnd); start.setDate(start.getDate() + 1);
  const due = new Date(y, m, 0);                         // สิ้นเดือนที่ต้องยื่น
  // รอบบัญชีแรกที่ไม่ครบ 12 เดือน (เปิดบริษัทหลังวันเริ่มรอบ) ไม่ต้องยื่น ภ.ง.ด.51
  const fyStart = new Date(halfYear, half - 6, 1);
  const opened = v2CompanyStart(task.company_id);
  return { start, due, notRequired: !!opened && opened > fyStart };
}

/**
 * งานของงวดที่เลือก:
 *  - งานรายเดือนของเดือนภาษีนั้น
 *  - แบบประจำปี เมื่อเดือนทำงานอยู่ในช่วง ปิดรอบ → กำหนดส่ง (หรือเลยกำหนดแล้วแต่ยังไม่เสร็จ)
 */
function v2PeriodTasks() {
  const list = v2TasksOf(currentMonthIndex, currentBuddhistYear);
  if (!v2Peek) return list;
  // เปิดดูงานค้างงวดก่อน: แบบประจำปีที่ยังแสดงในงวดหลักอยู่แล้ว ไม่นับว่าเป็นงานค้างของงวดก่อน
  const main = new Set(v2TasksOf(v2Peek.monthIndex, v2Peek.year));
  return list.filter(t => !main.has(t));
}

/** งานของงวดที่ทำในเดือน monthIndex (0-11) ปี พ.ศ. year */
function v2TasksOf(monthIndex, year) {
  const workStart = new Date(year - 543, monthIndex, 1);
  const monthly = v2MonthTasks(monthIndex, year).filter(t => taskGroupOf(t.task_type) !== "ยื่นแบบประจำปี");
  // แบบประจำปี: แสดงเฉพาะรอบบัญชีปัจจุบัน — ตั้งแต่งวดแรกหลังปิดรอบ (ครึ่งปี/ทั้งปี) ถึงเดือนที่ครบกำหนด
  // รอบที่ผ่านไปแล้วไม่แสดงซ้ำ และข้ามรอบที่บริษัทยังไม่ได้เริ่มกิจการ
  // เริ่มแสดงตั้งแต่งวดภาษีแรกหลังปิดรอบ (ปิด 31 ธ.ค. → เริ่มงวด ม.ค. ซึ่งทำงานใน ก.พ.)
  const tax = getTaxMonth(monthIndex, year);
  const taxStart = new Date(tax.year - 543, tax.month - 1, 1);
  const annual = tasks.filter(t => {
    const w = v2FilingWindow(t);
    if (!w || w.notRequired) return false;
    const dueMonthEnd = new Date(w.due.getFullYear(), w.due.getMonth() + 1, 0);
    return w.start <= taxStart && dueMonthEnd >= workStart;
  });
  return monthly.concat(annual);
}

/** วันเริ่มกิจการ: วันจดทะเบียนที่กรอกในหน้าบริษัท ถ้าไม่มีใช้ companies.start_date หรือ null */
function v2CompanyStart(companyId) {
  const c = companies.find(x => String(x.company_id) === String(companyId));
  const started = AccCompany.registeredOn(companyId) || (c && c.start_date);
  if (!started) return null;
  const d = new Date(started);
  return isNaN(d) ? null : d;
}

/** "ส่ง 15 ธ.ค." สำหรับงานยื่นแบบรายเดือน */
function v2DueDay(taskType) {
  if (taskGroupOf(taskType) !== "ยื่นแบบรายเดือน") return null;
  return String(taskType).includes("ภ.พ.30") ? 23 : 15;
}

function v2DueLabel(task) {
  const d = v2DueDate(task);
  if (!d) return "";
  return `ส่ง ${d.getDate()} ${THAI_MONTHS_SHORT[d.getMonth()]}${d.getFullYear() + 543 !== currentBuddhistYear ? " " + String(d.getFullYear() + 543).slice(2) : ""}`;
}

function v2MonthSwitcher() {
  // แถบงวดย้ายไปอยู่บนแถบด้านบน (ข้างจุดสถานะการเชื่อมต่อ)
  v2RenderTopbarPeriod(true);
  return "";
}

function v2RenderTopbarPeriod(show) {
  const slot = document.getElementById("topbarPeriod");
  if (!slot) return;
  slot.hidden = !show;
  if (!show) { slot.innerHTML = ""; return; }
  const tax = getTaxMonth();
  slot.innerHTML = `
    <button class="tp-btn" onclick="v2ShiftMonth(-1)" aria-label="งวดก่อนหน้า">‹</button>
    <span class="tp-text" title="ทำงานเดือน ${THAI_MONTHS[currentMonthIndex]} ${currentBuddhistYear}">
      <small>งวด</small> ${THAI_MONTHS_SHORT[tax.month - 1]} ${String(tax.year).slice(2)}
    </span>
    <button class="tp-btn" onclick="v2ShiftMonth(1)" aria-label="งวดถัดไป">›</button>`;
}

/* ---------- งานค้างของงวดก่อน (บรรทัดบนหน้าหลัก) ----------
   กดแล้วเลื่อนไปงวดก่อนชั่วคราว v2Peek จำงวดหลักไว้ พอย้อนกลับหรือไปเมนูอื่นจะกลับมางวดหลักเอง */
let v2Peek = null;           // { monthIndex, year, onlyOpen } ของงวดหลัก

const v2PeriodNow = () => ({ monthIndex: currentMonthIndex, year: currentBuddhistYear, onlyOpen: v2OnlyOpen });

function v2UsePeriod(p, peek) {
  currentMonthIndex = p.monthIndex;
  currentBuddhistYear = p.year;
  v2OnlyOpen = p.onlyOpen;
  v2Peek = peek;
  updateNavigationCounts();
}

/** งวดก่อนของงวดที่เลือก พร้อมจำนวนที่ยังค้าง · null = ไม่ต้องแสดง (ไม่มีค้าง หรือกำลังย้อนดูงวดเก่า) */
function v2PrevLeft() {
  const today = new Date();
  if (currentBuddhistYear * 12 + currentMonthIndex < (today.getFullYear() + 543) * 12 + today.getMonth()) return null;
  const monthIndex = (currentMonthIndex + 11) % 12;
  const year = currentBuddhistYear - (currentMonthIndex === 0 ? 1 : 0);
  const main = new Set(v2TasksOf(currentMonthIndex, currentBuddhistYear));
  const left = v2Stats(v2TasksOf(monthIndex, year).filter(t => !main.has(t))).left;
  return left ? { monthIndex, year, left } : null;
}

function v2PrevLeftButton(cls) {
  const prev = v2PrevLeft();
  if (!prev) return "";
  const tax = getTaxMonth(prev.monthIndex, prev.year);
  return `<button type="button" class="${cls}" onclick="v2OpenPrevLeft()"><span>งวดก่อน (${THAI_MONTHS_SHORT[tax.month - 1]} ${String(tax.year).slice(2)}) ค้าง <b>${formatNumber(prev.left)}</b> รายการ</span><i aria-hidden="true">›</i></button>`;
}

function v2OpenPrevLeft() {
  const prev = v2PrevLeft();
  if (!prev) return;
  v2PushHere();
  v2UsePeriod({ ...prev, onlyOpen: true }, v2PeriodNow());
  v2CompanySearch = "";
  setActive("tasks");
  if (AccMobile.on()) AccMobile.renderLeft();
  else renderCompanyList();
  window.scrollTo(0, 0);
}

function v2ShiftMonth(delta) {
  v2Peek = null;             // เลือกงวดเองแล้ว อยู่งวดนั้นต่อ
  currentMonthIndex += delta;
  if (currentMonthIndex < 0) { currentMonthIndex = 11; currentBuddhistYear -= 1; }
  if (currentMonthIndex > 11) { currentMonthIndex = 0; currentBuddhistYear += 1; }
  rerenderCurrentView();
}

function v2CompanyName(cid) {
  const c = companies.find(x => String(x.company_id) === String(cid));
  return c ? getCompanyName(c) : String(cid);
}

function v2CompaniesInMonth(monthTasks) {
  const map = new Map();
  monthTasks.forEach(t => {
    const cid = String(t.company_id);
    if (!map.has(cid)) map.set(cid, []);
    map.get(cid).push(t);
  });
  return [...map.entries()]
    .map(([cid, list]) => ({ cid, name: v2CompanyName(cid), list, stats: v2Stats(list) }))
    .filter(c => c.stats.required > 0)            // บริษัทที่งวดนี้ไม่มีงานต้องทำ (เช่น ปิดงบอย่างเดียว) ไม่ต้องแสดง
    .sort((a, b) => a.cid.localeCompare(b.cid));
}

/* ---------- ภาพรวม ---------- */

/* ---------- วงแหวนความคืบหน้า (หน้าหลัก) ----------
   ไล่สีตามแนววงด้วย conic gradient เส้นเดียว หัวจางเข้ามาจากราง ปลายมนความหนาเท่าวง
   ครบ 100% → ค่อย ๆ กลายเป็นสีเขียวล้วนทั้งวง + เรืองแสง */
let v2RingKey = "";
const V2_RING = {
  big:  { th: 16, stops: [[0, "#0e7f78"], [.45, "#36d6c4"], [.86, "#f0dca6"], [1, "#f0dca6"]] },
  mini: { th: 9,  stops: [[0, "#8a6a2e"], [.55, "#d9bc78"], [.9, "#f0dca6"], [1, "#f0dca6"]] },
  miniNear: [[0, "#8a6a2e"], [.55, "#d9bc78"], [.9, "#fff3cf"], [1, "#fff3cf"]],
  done: [[0, "#0e7f78"], [.55, "#36d6c4"], [.9, "#b9fff4"], [1, "#b9fff4"]],
  solid: "47,212,196",
};
const v2Hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function v2Mix(stops, t) {
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [a0, c0] = stops[i - 1], [a1, c1] = stops[i], k = (t - a0) / Math.max(1e-6, a1 - a0);
      const x = v2Hex(c0), y = v2Hex(c1);
      return x.map((v, j) => Math.round(v + (y[j] - v) * k)).join(",");
    }
  }
  return v2Hex(stops[stops.length - 1][1]).join(",");
}
function v2DrawRing(cv, frac, th, stops, solidA) {
  const S = cv.clientWidth; if (!S) return;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(S * dpr)) cv.width = cv.height = Math.round(S * dpr);
  const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, S, S);
  const c = S / 2, r = c - th / 2, start = -Math.PI / 2, end = start + frac * 2 * Math.PI;
  g.lineWidth = th; g.lineCap = "butt"; g.strokeStyle = "rgba(255,255,255,.08)";
  g.beginPath(); g.arc(c, c, r, 0, 2 * Math.PI); g.stroke();
  cv.classList.toggle("glow", frac >= 0.999);
  if (frac <= 0) return;
  const span = end - start, fr = span / (2 * Math.PI);
  if (g.createConicGradient) {
    const grad = g.createConicGradient(start, c, c), fadeT = Math.min(.5, .25 / span);
    grad.addColorStop(0, `rgba(${v2Mix(stops, 0)},0)`);
    grad.addColorStop(fadeT * fr, `rgb(${v2Mix(stops, fadeT)})`);
    stops.forEach(([t]) => { if (t > fadeT) grad.addColorStop(t * fr, `rgb(${v2Mix(stops, t)})`); });
    grad.addColorStop(Math.min(1, fr + .002), `rgb(${v2Mix(stops, 1)})`);
    if (fr < .998) grad.addColorStop(Math.min(1, fr + .003), "rgba(0,0,0,0)");
    g.strokeStyle = grad;
  } else g.strokeStyle = `rgb(${v2Mix(stops, 1)})`;
  g.beginPath(); g.arc(c, c, r, start, end); g.stroke();
  g.lineCap = "round"; g.strokeStyle = `rgb(${v2Mix(stops, 1)})`;
  g.beginPath(); g.arc(c, c, r, end - .001, end); g.stroke();
  if (frac >= 0.999 && solidA > 0) {
    g.lineCap = "butt"; g.strokeStyle = `rgba(${V2_RING.solid},${solidA})`;
    g.beginPath(); g.arc(c, c, r, 0, 2 * Math.PI); g.stroke();
  }
}
const V2_RING_SILVER = {
  big: [[0, "#3A3A3F"], [.45, "#8E8E93"], [.86, "#F5F5F7"], [1, "#F5F5F7"]],
  mini: [[0, "#3A3A3F"], [.55, "#AEAEB2"], [.9, "#F5F5F7"], [1, "#F5F5F7"]],
  solid: "110,139,255",
};
const V2_RING_GOLD = {
  big: [[0, "#5A4520"], [.45, "#A98340"], [.86, "#D4AE5E"], [1, "#D4AE5E"]],
  mini: [[0, "#5A4520"], [.55, "#A98340"], [.9, "#D4AE5E"], [1, "#D4AE5E"]],
  solid: "212,174,94",
};
const V2_RING_THEMES = { silver: V2_RING_SILVER, gold: V2_RING_GOLD };
function v2PaintRings(root, e, solidA) {
  const themed = V2_RING_THEMES[document.documentElement.getAttribute("data-theme")];
  if (themed) {
    V2_RING.solid = themed.solid;
    root.querySelectorAll("canvas[data-ring]").forEach(cv => {
      const pct = Math.max(0, Math.min(100, Number(cv.dataset.pct) || 0));
      const big = cv.dataset.ring === "big";
      v2DrawRing(cv, pct / 100 * e, big ? V2_RING.big.th : V2_RING.mini.th, big ? themed.big : themed.mini, solidA);
    });
    return;
  }
  V2_RING.solid = "47,212,196";
  root.querySelectorAll("canvas[data-ring]").forEach(cv => {
    const pct = Math.max(0, Math.min(100, Number(cv.dataset.pct) || 0));
    if (cv.dataset.ring === "big") return v2DrawRing(cv, pct / 100 * e, V2_RING.big.th, V2_RING.big.stops, solidA);
    const stops = pct >= 100 ? V2_RING.done : pct >= 90 ? V2_RING.miniNear : V2_RING.mini.stops;
    v2DrawRing(cv, pct / 100 * e, V2_RING.mini.th, stops, solidA);
  });
}
/** วาดวงแหวน + นับตัวเลขขึ้น (เฉพาะตอนเปิดหน้า/เปลี่ยนงวด) แล้วค่อยเปลี่ยนวงที่ครบเป็นสีเดียว */
function v2PaintHome(animate) {
  const root = pageContent.querySelector(".v2-home"); if (!root) return;
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nums = root.querySelectorAll("[data-count]");
  if (!animate || reduce) { v2PaintRings(root, 1, 1); return; }
  const t0 = performance.now(), dur = 1000;
  (function tick(now) {
    if (!root.isConnected) return;
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    nums.forEach(el => { el.textContent = formatNumber(Math.round(Number(el.dataset.count) * e)); });
    v2PaintRings(root, e, 0);
    if (k < 1) return requestAnimationFrame(tick);
    const s0 = performance.now() + 250;
    (function fade(n2) {
      if (!root.isConnected) return;
      const a = Math.max(0, Math.min(1, (n2 - s0) / 600));
      v2PaintRings(root, 1, a);
      if (a < 1) requestAnimationFrame(fade);
    })(performance.now());
  })(t0);
}

/* หน้าหลัก: ถ้าเนื้อหาพอดีจอ ล็อกการเลื่อน (กัน iPhone เด้งขึ้นลง) — หน้าอื่น/จอเล็กเลื่อนได้ตามปกติ */
function v2UpdateScrollLock() {
  const root = document.documentElement;
  root.classList.remove("v2-lock");
  const home = currentPage === "overview" && pageContent && pageContent.querySelector(".v2-home");
  if (!home || window.innerWidth > 700) return;
  const nav = document.querySelector(".mobile-nav");
  const limit = nav ? nav.getBoundingClientRect().top : window.innerHeight;
  const bottom = Math.max(...[...home.children].map(el => el.getBoundingClientRect().bottom + window.scrollY));
  if (bottom <= limit + 2) { window.scrollTo(0, 0); root.classList.add("v2-lock"); }
}
(function () {
  let raf = 0;
  const run = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(v2UpdateScrollLock); };
  window.addEventListener("resize", run);
  window.addEventListener("orientationchange", run);
  if (pageContent) new MutationObserver(run).observe(pageContent, { childList: true });
})();

/* ---------- หน้าหลักบนเดสท็อป: แดชบอร์ดเต็มจอ (ข้อมูลชุดเดียวกับแท็บ Dashboard ในชีต) ---------- */

const V2_DESKTOP = window.matchMedia("(min-width:1180px)");
V2_DESKTOP.addEventListener("change", () => {
  if (currentPage === "overview") renderOverview();
  if (currentPage === "companyList") renderCompanyList();
  if (currentPage === "companies") AccCompany.redraw();
});

const DESK_TAX_GROUPS = ["ยื่นแบบรายเดือน", "ยื่นแบบประจำปี"];
const DESK_LEVELS = [["done", "เสร็จแล้ว"], ["doing", "กำลังทำ"], ["todo", "ยังไม่เริ่ม"]];

/** หลอดแบ่งช่วงตามสถานะ: เสร็จ / กำลังทำ / ยังไม่เริ่ม (ไม่นับที่ไม่เกี่ยวข้อง) */
function deskBar(s) {
  const text = DESK_LEVELS.map(([cls, label]) => `${label} ${s[cls]}`).join(" · ");
  return `<span class="dk-bar" role="img" title="${text}" aria-label="${text}">${
    DESK_LEVELS.map(([cls]) => s[cls] ? `<i class="${cls}" style="flex-grow:${s[cls]}"></i>` : "").join("")}</span>`;
}

/** วงแหวนสัดส่วนสถานะ: หนึ่งสีต่อหนึ่งชิ้น เว้นช่องกว้างเท่ากันตลอดแนว ถ้ามีสถานะเดียวเป็นวงเต็มไม่มีช่อง */
function deskRing(s) {
  // soft = ความมนของมุม (วาดเป็นเส้นขอบสีเดียวกัน)
  const outer = 84, inner = 59, gap = 6, soft = 3;
  const parts = DESK_LEVELS.filter(([cls]) => s[cls]);
  const point = (r, a) => `${(84 + r * Math.sin(a)).toFixed(2)} ${(84 - r * Math.cos(a)).toFixed(2)}`;
  const block = (cls, from, to) => {
    const R = outer - soft / 2, r = inner + soft / 2, half = (gap + soft) / 2;
    const [a, b] = [from * 2 * Math.PI, to * 2 * Math.PI];
    const [A, B] = [Math.asin(half / R), Math.asin(half / r)];
    const large = to - from > .5 ? 1 : 0;
    return `<path class="${cls}" stroke-width="${soft}" d="M${point(R, a + A)}A${R} ${R} 0 ${large} 1 ${point(R, b - A)}L${point(r, b - B)}A${r} ${r} 0 ${large} 0 ${point(r, a + B)}Z"/>`;
  };
  // ช่วงที่มีงานเดียวยังต้องเห็นเป็นชิ้น จึงมีความกว้างขั้นต่ำ
  const share = cls => Math.max(s[cls] / s.required, .045);
  const sum = parts.reduce((n, [cls]) => n + share(cls), 0);
  let at = 0;
  const blocks = parts.length > 1
    ? parts.map(([cls]) => block(cls, at, at += share(cls) / sum))
    : [`<circle class="${parts[0]?.[0] || "none"} whole" cx="84" cy="84" r="${(outer + inner) / 2}" stroke-width="${outer - inner}"/>`];
  return `<svg viewBox="0 0 168 168" aria-hidden="true">${blocks.join("")}</svg>`;
}

function deskDateText(date) {
  return `${date.getDate()} ${THAI_MONTHS_SHORT[date.getMonth()]}`;
}

/** การ์ดรายประเภทงาน: ที่ยังค้างอยู่บน (ค้างมากก่อน) ที่ครบแล้วเหลือบรรทัดเดียว */
function deskTypePanel(title, list, isTax) {
  const rows = taskTypes
    .filter(t => t.is_active !== false && DESK_TAX_GROUPS.includes(t.group_name) === isTax)
    .map(t => {
      const items = list.filter(x => x.task_type === t.name);
      return { type: t.name, items, s: v2Stats(items) };
    });
  const open = rows.filter(r => r.s.left).sort((a, b) => b.s.left - a.s.left);
  const done = rows.filter(r => r.s.required && !r.s.left);
  const idle = rows.filter(r => !r.s.required).map(r => escapeHTML(r.type));
  const note = ({ s, items }) => {
    const due = items.map(v2DueDate).filter(Boolean).sort((a, b) => a - b)[0];
    const parts = [];
    if (s.todo) parts.push(`<span class="todo">ยังไม่เริ่ม ${s.todo}</span>`);
    if (s.waitRecord) parts.push(`<span class="doing">รอบันทึก ${s.waitRecord}</span>`);
    if (s.doing > s.waitRecord) parts.push(`<span class="doing">กำลังทำ ${s.doing - s.waitRecord}</span>`);
    if (due) parts.push(`<em>ส่ง ${deskDateText(due)}</em>`);
    return parts.join("");
  };
  return `
    <section class="dk-card dk-types">
      <h2>${escapeHTML(title)} <span>${open.length ? `ยังไม่ครบ ${open.length} จาก ${open.length + done.length}` : done.length ? "ครบทุกรายการ" : ""}</span></h2>
      <div class="dk-rows">
        ${open.map(r => `
          <button type="button" class="dk-row" onclick="v2OpenTax('${escapeHTML(r.type)}')">
            <strong>${escapeHTML(r.type)}</strong>
            <span class="dk-count"><i>เสร็จ </i>${r.s.done}<i> จาก </i><u>/</u>${r.s.required}</span>
            ${deskBar(r.s)}
            <span class="dk-notes">${note(r)}</span>
          </button>`).join("")}
        ${done.map(r => `
          <button type="button" class="dk-okrow" onclick="v2OpenTax('${escapeHTML(r.type)}')">
            <i aria-hidden="true">✓</i><strong>${escapeHTML(r.type)}</strong><span class="dk-count">ครบ ${r.s.required}</span>
          </button>`).join("")}
        ${open.length || done.length ? "" : `<p class="dk-empty">งวดนี้ไม่มีงาน</p>`}
      </div>
      ${idle.length ? `<p class="dk-foot">งวดนี้ไม่มี ${idle.join(" · ")}</p>` : ""}
    </section>`;
}

/** ประโยคสรุปใต้ชื่อหน้า: กำหนดส่งที่ใกล้สุดที่ยังค้าง + ประเภทงานที่ค้างมากที่สุด */
function deskFocus(list) {
  const isOpen = t => !["เสร็จแล้ว", "ไม่เกี่ยวข้อง"].includes(statusLevel(t.status));
  const open = list.filter(isOpen);
  if (!open.length) return "ปิดงานครบทุกบริษัทแล้ว";
  const parts = [];
  const dated = open.map(t => ({ t, d: v2DueDate(t) })).filter(x => x.d).sort((a, b) => a.d - b.d);
  if (dated.length) {
    const first = dated.filter(x => x.d.getTime() === dated[0].d.getTime());
    const types = [...new Set(first.map(x => x.t.task_type))];
    parts.push(`<b>${types.map(escapeHTML).join(", ")}</b> ค้าง ${first.length} รายการ กำหนดส่ง ${deskDateText(dated[0].d)} (${v2DaysLeftText(dated[0].d).text})`);
  }
  const byType = new Map();
  open.filter(t => !v2DueDate(t)).forEach(t => byType.set(t.task_type, (byType.get(t.task_type) || 0) + 1));
  const top = [...byType.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top) parts.push(`<b>${escapeHTML(top[0])}</b> ค้างมากที่สุด ${top[1]} บริษัท`);
  return parts.join('<span class="sep"></span>');
}

/** กำหนดส่งของงวด: ที่ยังค้างมาก่อน สูงสุด 3 วัน แล้วเรียงตามวันที่ */
function deskDuePanel(list) {
  const byDate = new Map();
  list.forEach(t => {
    const d = v2DueDate(t);
    if (d) byDate.set(d.getTime(), (byDate.get(d.getTime()) || []).concat(t));
  });
  const days = [...byDate.entries()]
    .map(([time, items]) => ({ date: new Date(time), items, s: v2Stats(items) }))
    .filter(x => x.s.required)
    .sort((a, b) => (!a.s.left - !b.s.left) || (a.date - b.date))
    .slice(0, 3)
    .sort((a, b) => a.date - b.date);
  return `
    <section class="dk-card dk-due">
      <h2>กำหนดส่ง</h2>
      <div class="dk-rows">
        ${days.map(({ date, items, s }) => {
          const left = v2DaysLeftText(date);
          const types = [...new Set(items.filter(t => statusLevel(t.status) !== "ไม่เกี่ยวข้อง").map(t => t.task_type))]
            .sort((a, b) => taskTypeOrder(a) - taskTypeOrder(b));
          return `
          <button type="button" class="dk-day" onclick="v2Go('calendar')">
            <span class="dk-date"><b>${date.getDate()}</b>${THAI_MONTHS_SHORT[date.getMonth()]}</span>
            <span class="dk-day-body"><strong>${s.left ? `ค้าง ${s.left} รายการ` : "ส่งครบแล้ว"}</strong><span class="v2-ellipsis">${types.map(escapeHTML).join(" · ")}</span></span>
            <span class="dk-tag ${s.left ? left.cls : "ok"}">${s.left ? left.text : "✓ ครบ"}</span>
          </button>`;
        }).join("") || `<p class="dk-empty">งวดนี้ไม่มีแบบที่ต้องยื่น</p>`}
      </div>
    </section>`;
}

/** งานที่เหลือของบริษัท: เหลือไม่กี่งานบอกชื่อทุกงาน เหลือมากบอกเฉพาะที่กำลังทำกับจำนวนที่เหลือ */
function deskCompanyNote(open) {
  const cls = t => V2_LEVEL_CLASS[statusLevel(t.status)] || "todo";
  const tag = t => `<span class="${cls(t)}">${escapeHTML(t.task_type)}</span>`;
  if (open.length <= 3) return open.map(tag).join("");
  const doing = open.filter(t => cls(t) === "doing");
  const shown = doing.slice(0, 2);
  const more = doing.length - shown.length;
  const todo = open.length - doing.length;
  return shown.map(tag).join("") + (more ? `<em>+${more}</em>` : "") + (todo ? `<em>ยังไม่เริ่ม ${todo}</em>` : "");
}

/** บริษัทที่ยังมีงานค้าง: ที่เริ่มแล้วบรรทัดละบริษัท ที่ยังไม่เริ่มเลยรวมเป็นกลุ่มเดียว
    ปกติกลุ่มที่เริ่มแล้วอยู่บน แต่ถ้าใกล้กำหนดส่ง (ไม่เกิน 5 วัน) กลุ่มที่ยังไม่เริ่มขึ้นมาก่อน */
function deskPendingPanel(comps) {
  const rows = comps.filter(c => c.stats.left).map(c => {
    const open = c.list
      .filter(t => !["เสร็จแล้ว", "ไม่เกี่ยวข้อง"].includes(statusLevel(t.status)))
      .sort((a, b) => taskTypeOrder(a.task_type) - taskTypeOrder(b.task_type));
    const due = Math.min(...open.map(t => v2DueDate(t)?.getTime() ?? Infinity));
    return { ...c, open, due };
  }).sort((a, b) => (a.due === b.due ? 0 : a.due - b.due) || (b.stats.left - a.stats.left) || a.cid.localeCompare(b.cid));
  const started = rows.filter(c => c.stats.done || c.stats.doing);
  const idle = rows.filter(c => !c.stats.done && !c.stats.doing);
  const urgent = idle.some(c => c.due !== Infinity && ["soon", "late"].includes(v2DaysLeftText(new Date(c.due)).cls));
  const startedHTML = started.length ? `
        ${idle.length ? `<h3>เริ่มแล้ว <span>${started.length} บริษัท</span></h3>` : ""}
        ${started.map(c => `
          <button type="button" class="dk-co" onclick="v2OpenCompany('${escapeHTML(c.cid)}')" title="${escapeHTML(c.open.map(t => `${t.task_type}: ${t.status}`).join("\n"))}">
            <strong class="v2-ellipsis">${escapeHTML(c.name)}</strong>
            ${deskBar(c.stats)}
            <span class="dk-count">${c.stats.done}/${c.stats.required}</span>
            <span class="dk-tasks">${deskCompanyNote(c.open)}</span>
          </button>`).join("")}` : "";
  const idleHTML = idle.length ? `
        <h3>ยังไม่เริ่ม <span>${idle.length} บริษัท</span></h3>
        <div class="dk-idle">
          ${idle.map(c => `<button type="button" class="v2-ellipsis" onclick="v2OpenCompany('${escapeHTML(c.cid)}')" title="${escapeHTML(c.name)} · ${c.stats.left} งาน">${escapeHTML(c.name)}</button>`).join("")}
        </div>` : "";
  return `
    <section class="dk-card dk-pending">
      <h2>บริษัทที่ต้องตาม <span>${rows.length} บริษัท</span></h2>
      <div class="dk-rows">
        ${rows.length ? (urgent ? idleHTML + startedHTML : startedHTML + idleHTML) : `<p class="dk-empty">ปิดงานครบทุกบริษัทแล้ว</p>`}
      </div>
    </section>`;
}

function renderDeskOverview() {
  v2RenderTopbarPeriod(true);
  const list = v2PeriodTasks();
  const all = v2Stats(list);
  const comps = v2CompaniesInMonth(list);
  const finished = comps.filter(c => c.stats.left === 0).length;
  // รับเอกสารครบ = ไม่มีเอกสารที่ "ยังไม่ได้รับ" (รับแล้วรอบันทึกนับว่ารับแล้ว เหมือนในชีต)
  const docs = list.filter(t => taskGroupOf(t.task_type) === "รับเอกสาร");
  const waiting = new Set(docs.filter(t => statusLevel(t.status) === "ยังไม่เริ่ม").map(t => String(t.company_id)));
  const docCompanies = new Set(docs.map(t => String(t.company_id)));
  const docsIn = [...docCompanies].filter(id => !waiting.has(id)).length;
  const tax = getTaxMonth();

  pageContent.innerHTML = `
    <div class="desk">
      <header class="dk-head">
        <h1>ภาพรวมงานบัญชีและภาษี</h1>
        <p>งวด${THAI_MONTHS[tax.month - 1]} ${tax.year}</p>
      </header>

      <p class="dk-focus"><strong>ต้องทำก่อน</strong><span>${deskFocus(list)}</span>${v2PrevLeftButton("dk-prev")}</p>

      <section class="dk-card dk-summary">
        <div class="dk-hero${all.pct === 100 ? " full" : ""}">${deskRing(all)}<b>${all.pct}<small>%</small></b><span>${formatNumber(all.done)}/${formatNumber(all.required)}<i> งาน</i></span></div>
        <div class="dk-split">
          <ul>
            ${DESK_LEVELS.map(([cls, label]) => `<li class="${cls}"><span>${label}</span><b>${formatNumber(all[cls])}</b>${
              cls === "doing" && all.waitRecord ? `<small>รอบันทึก ${formatNumber(all.waitRecord)}</small>` : ""}</li>`).join("")}
            <li class="fact"><span>บริษัทปิดงานครบ</span><b>${finished}<small>/${comps.length}</small></b></li>
            <li class="fact"><span>บริษัทรับเอกสารครบ</span><b>${docsIn}<small>/${docCompanies.size}</small></b></li>
          </ul>
        </div>
      </section>
      ${deskDuePanel(list)}
      ${deskTypePanel("แบบภาษี", list, true)}
      ${deskTypePanel("งานเอกสาร", list, false)}
      ${deskPendingPanel(comps)}
    </div>`;
  deskFit();
}

/**
 * ให้หน้าหลักพอดีจอโดยไม่ต้องเลื่อน: งานค้างหลายประเภท (เช่นต้นเดือน) ทำให้การ์ดยาวขึ้น
 * จึงลองจากแบบโปร่งไปแบบแน่น (data-fit 0-5) แล้วหยุดที่แบบแรกที่พอดี
 */
function deskFit() {
  const desk = pageContent.querySelector(".desk");
  if (!desk) return;
  for (let level = 0; level <= 5; level++) {
    desk.dataset.fit = level;
    if (document.documentElement.scrollHeight <= window.innerHeight) return;
  }
}
window.addEventListener("resize", deskFit);
document.fonts?.ready.then(deskFit);

function renderOverview() {
  currentPage = "overview";
  v2Here = { label: "หน้าหลัก", restore: () => { setActive("dashboard"); renderOverview(); } };
  if (V2_DESKTOP.matches) { renderDeskOverview(); return; }
  const monthTasks = v2PeriodTasks();
  const all = v2Stats(monthTasks);
  const comps = v2CompaniesInMonth(monthTasks);
  const finished = comps.filter(c => c.stats.left === 0 && c.stats.required > 0).length;
  const TAX_GROUPS = ["ยื่นแบบรายเดือน", "ยื่นแบบประจำปี"];

  const groups = TASK_GROUP_ORDER
    .filter(g => !TAX_GROUPS.includes(g))
    .map(g => ({ g, stats: v2Stats(monthTasks.filter(t => taskGroupOf(t.task_type) === g)) }))
    .filter(x => x.stats.total > 0);

  const taxRows = v2TaxRows(monthTasks);

  const ringKey = `${currentBuddhistYear}-${currentMonthIndex}`;
  const animateRings = v2RingKey !== ringKey;      // แอนิเมชันเฉพาะตอนเปิดหน้า/เปลี่ยนงวด ไม่เล่นซ้ำตอนข้อมูลรีเฟรช
  v2RingKey = ringKey;
  const dot = (cls) => `<i class="v2-sdot ${cls}"></i>`;

  pageContent.innerHTML = `
    <div class="v2 v2-home">
      ${v2MonthSwitcher()}

      <h2 class="v2-h v2-h-first">ภาพรวม</h2>
      <section class="v2-hero v2-hero-ring ${all.required && all.left === 0 ? "full" : ""}">
        <div class="v2-ring big">
          <canvas data-ring="big" data-pct="${all.pct}"></canvas>
          <div class="v2-ring-c"><div><b data-count="${all.pct}">${all.pct}</b><small>%</small><em>${all.required && all.left === 0 ? "ครบทุกงาน" : "งวดนี้"}</em></div></div>
        </div>
        <div class="v2-hero-stats">
          <div class="v2-hstat">${dot("done")}เสร็จ<b data-count="${all.done}">${formatNumber(all.done)}</b></div>
          <div class="v2-hstat">${dot("doing")}กำลังทำ<b data-count="${all.doing}">${formatNumber(all.doing)}</b></div>
          <div class="v2-hstat">${dot("todo")}ยังไม่เริ่ม<b data-count="${all.todo}">${formatNumber(all.todo)}</b></div>
          <div class="v2-hstat co">บริษัทครบ<b>${finished}/${comps.length}</b></div>
        </div>
        ${all.waitRecord
          ? `<div class="v2-note">📥 รับเอกสารแล้ว รอบันทึก ${formatNumber(all.waitRecord)} รายการ</div>`
          : (all.required && all.left === 0 ? `<div class="v2-note ok">✓ ปิดงานครบทุกบริษัทในงวดนี้</div>` : "")}
      </section>
      ${v2PrevLeftButton("v2-prev")}

      ${groups.length ? `
        <h2 class="v2-h">งานประจำเดือน</h2>
        <section class="v2-tiles" style="--n:${Math.min(groups.length, 3)}">
          ${groups.map(({ g, stats }) => `
            <div class="v2-card v2-tile ${stats.required && stats.left === 0 ? "done" : stats.pct === 0 ? "zero" : ""}">
              <div class="v2-ring mini">
                <canvas data-ring="mini" data-pct="${stats.pct}"></canvas>
                <span data-count="${stats.pct}">${stats.pct}</span>
              </div>
              <b>${escapeHTML(g)}</b>
              <small>${stats.done}/${stats.required}</small>
            </div>
          `).join("")}
        </section>` : ""}

      ${taxRows.length ? `
        <h2 class="v2-h">แบบภาษี</h2>
        <section class="v2-card v2-tax v2-tax-thin">
          ${taxRows.map(r => `
            <button class="v2-tax-row ${r.cls} ${r.s.pct === 0 ? "zero" : ""}" onclick="v2OpenTax('${escapeHTML(r.type)}')">
              <div class="v2-row">
                <strong>${escapeHTML(r.type)}</strong>
                <span class="v2-frac">${r.s.done}/${r.s.required}</span>
                <b class="v2-pct">${r.s.pct}%</b>
              </div>
              ${v2Bar(r.s.pct, "thin")}
            </button>
          `).join("")}
        </section>` : ""}
    </div>
  `;
  v2PaintHome(animateRings);
}

/** หลอดแบบภาษี: 1 แถวต่อ 1 แบบ เรียงตามวันส่ง (ไม่นับบริษัทที่ "ไม่เกี่ยวข้อง") */
function v2TaxRows(list) {
  const byType = new Map();
  list.forEach(t => {
    const g = taskGroupOf(t.task_type);
    if (g !== "ยื่นแบบรายเดือน" && g !== "ยื่นแบบประจำปี") return;
    if (!byType.has(t.task_type)) byType.set(t.task_type, []);
    byType.get(t.task_type).push(t);
  });
  return [...byType.entries()].map(([type, items]) => {
    const s = v2Stats(items);
    const open = items.filter(t => !["เสร็จแล้ว", "ไม่เกี่ยวข้อง"].includes(statusLevel(t.status)));
    const dates = (open.length ? open : items).map(v2DueDate).filter(Boolean).sort((a, b) => a - b);
    const due = dates[0] || null;
    let cls = "";
    if (s.required && s.left === 0) cls = "done";
    else if (due && s.left > 0) {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const days = Math.round((due - today) / 86400000);
      cls = days < 0 ? "late" : days <= 5 ? "soon" : "";
    }
    const dueText = due ? `${due.getDate()} ${THAI_MONTHS_SHORT[due.getMonth()]}` : "";
    return { type, s, due, cls, dueText };
  })
  .filter(r => r.s.required > 0)
  .sort((a, b) => ((a.due || 0) - (b.due || 0)) || (taxTypeSort(a.type) - taxTypeSort(b.type)));
}

function taxTypeSort(type) { return taskTypeOrder(type); }

/* ---------- บริษัทที่ยังไม่ได้ยื่นแบบหนึ่ง ---------- */

function renderTaxPending(type) {
  currentPage = "taxPending";
  v2Here = { label: type, restore: () => { setActive("dashboard"); renderTaxPending(type); } };
  v2MonthSwitcher();
  const items = v2PeriodTasks().filter(t => t.task_type === type);
  const s = v2Stats(items);
  const filed = ["ยื่นแบบรายเดือน", "ยื่นแบบประจำปี"].includes(taskGroupOf(type)) ? "ยื่นแล้ว" : "เสร็จแล้ว";
  const open = items.filter(t => !["เสร็จแล้ว", "ไม่เกี่ยวข้อง"].includes(statusLevel(t.status)))
    .sort((a, b) => String(a.company_id).localeCompare(String(b.company_id)));
  const doneList = items.filter(t => statusLevel(t.status) === "เสร็จแล้ว");
  const row = t => `
    <button class="v2-company" onclick="v2OpenCompany('${escapeHTML(t.company_id)}')">
      <div class="v2-row">
        <strong class="v2-ellipsis">${escapeHTML(v2CompanyName(t.company_id))}</strong>
        <span class="v2-c-meta ${statusLevel(t.status) === "เสร็จแล้ว" ? "done" : ""}">${escapeHTML(t.status)}</span>
        <span class="v2-tax-due">${escapeHTML(v2DueLabel(t))}</span>
      </div>
    </button>`;

  pageContent.innerHTML = `
    <div class="v2 v2-taxp">
      <button class="v2-back" onclick="v2Back()">‹ ${escapeHTML(v2BackLabel())}</button>
      <div class="v2-company-head">
        <h1>${escapeHTML(type)}</h1>
        <span class="v2-muted">${filed} ${s.done}/${s.required} บริษัท</span>
      </div>
      ${v2Bar(s.pct)}
      <h2 class="v2-h">${filed === "ยื่นแล้ว" ? "ยังไม่ได้ยื่น" : "ยังไม่เสร็จ"} ${open.length} บริษัท</h2>
      <section class="v2-list">${open.map(row).join("") || `<p class="v2-empty">ครบทุกบริษัทแล้ว</p>`}</section>
      ${doneList.length ? `
        <h2 class="v2-h">${filed} ${doneList.length} บริษัท</h2>
        <section class="v2-list">${doneList.map(row).join("")}</section>` : ""}
    </div>`;
  window.scrollTo(0, 0);
}

/* ---------- รายการบริษัท ---------- */

let v2CompanySearch = "";

function v2CompanyCard(c) {
  const s = c.stats;
  const done = s.left === 0 && s.required > 0;
  const meta = done
    ? `<span class="v2-c-meta done">ครบ</span>`
    : `<span class="v2-c-meta">เหลือ ${s.left}${s.waitRecord ? ` · รอบันทึก ${s.waitRecord}` : ""}</span>`;
  return `
    <button class="v2-company" onclick="v2OpenCompany('${escapeHTML(c.cid)}')">
      <div class="v2-row">
        <strong class="v2-ellipsis">${escapeHTML(c.name)}</strong>
        ${meta}
        <b class="v2-pct">${s.pct}%</b>
        <span class="v2-chev" aria-hidden="true">›</span>
      </div>
      ${v2Bar(s.pct, "thin")}
    </button>`;
}

/* รูปแบบหน้างาน: "rows" (แถวชิด) "cards" (การ์ด) หรือ "table" (ตาราง เฉพาะเดสท็อป) — จำแยกกันระหว่างจอเล็กกับเดสท็อป */
const V2_LIST_ICONS = {
  table: ["แบบตาราง", '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M9.5 4.5v15"/>'],
  rows: ["แบบแถว", '<path d="M4 7h16M4 12h16M4 17h16"/>'],
  cards: ["แบบการ์ด", '<rect x="4" y="4.5" width="16" height="6" rx="1.8"/><rect x="4" y="13.5" width="16" height="6" rx="1.8"/>'],
};
const v2ListModes = () => V2_DESKTOP.matches ? ["table", "rows", "cards"] : ["rows", "cards"];
const v2ListKey = () => V2_DESKTOP.matches ? "acc-list-mode-desk" : "acc-list-mode";
function v2ListMode() {
  let saved = null;
  try { saved = localStorage.getItem(v2ListKey()); } catch (e) {}
  return v2ListModes().includes(saved) ? saved : v2ListModes()[0];
}
function v2SetListMode(mode) {
  try { localStorage.setItem(v2ListKey(), mode); } catch (e) {}
  const y = window.scrollY;
  renderCompanyList();
  window.scrollTo(0, y);
}

let v2OnlyOpen = false;      // ตาราง: แสดงเฉพาะบริษัทที่ยังค้าง
function v2ToggleOnlyOpen() {
  v2OnlyOpen = !v2OnlyOpen;
  renderCompanyList();
}

/** ช่องสถานะในตาราง: เห็นเป็นป้ายสั้น กดแล้วเลือกสถานะใหม่ได้ทันที */
function v2TableCell(task, company) {
  if (!task) return `<td></td>`;
  const cls = V2_LEVEL_CLASS[statusLevel(task.status)] || "todo";
  const label = { done: "✓", na: "–" }[cls] || (task.status === "รับแล้ว รอบันทึก" ? "รอบันทึก" : task.status === "กำลังดำเนินการ" ? "กำลังทำ" : task.status);
  const options = statusOptionsFor(task.task_type);
  const all = options.includes(task.status) ? options : [task.status, ...options];
  return `
    <td><span class="tk-cell ${cls}"><span aria-hidden="true">${escapeHTML(label)}</span>
      <select title="${escapeHTML(task.status)}" aria-label="${escapeHTML(`${company.name} ${task.task_type}`)}"
        onchange="updateTaskStatus('${escapeHTML(task.task_id)}', this.value, this)">${all.map(st =>
          `<option value="${escapeHTML(st)}" ${st === task.status ? "selected" : ""}>${escapeHTML(st)}</option>`).join("")}</select></span></td>`;
}

function v2CompanyTable(comps) {
  const list = v2PeriodTasks();
  const types = taskTypes.map(t => t.name)
    .map(type => {
      const items = list.filter(t => t.task_type === type);
      // กำหนดส่งที่ใกล้สุดของงานที่ยังค้าง (แบบรายปีแต่ละบริษัทอาจไม่ตรงกัน)
      const due = items.filter(t => !["เสร็จแล้ว", "ไม่เกี่ยวข้อง"].includes(statusLevel(t.status)))
        .map(v2DueDate).filter(Boolean).sort((a, b) => a - b)[0];
      return { type, s: v2Stats(items), due };
    })
    .filter(x => x.s.required);
  const dueText = due => due ? `<small class="due ${v2DaysLeftText(due).cls}" title="${v2DaysLeftText(due).text}">ส่ง ${deskDateText(due)}</small>` : "";
  const rows = v2OnlyOpen ? comps.filter(c => c.stats.left) : comps;
  if (!rows.length) return `<p class="v2-empty">${comps.length ? "ไม่มีบริษัทที่ยังค้าง" : "ไม่พบบริษัท"}</p>`;
  return `
    <table class="tk-table">
      <thead><tr>
        <th class="name">บริษัท</th>
        ${types.map(({ type, s, due }) => `<th>${escapeHTML(type)}<small class="${s.left ? "" : "ok"}">${s.left ? `ค้าง ${s.left}` : "ครบ"}</small>${dueText(due)}</th>`).join("")}
        <th>ค้าง</th>
      </tr></thead>
      <tbody>${rows.map(c => {
        const byType = new Map(c.list.map(t => [t.task_type, t]));
        return `
        <tr>
          <th class="name" scope="row"><button type="button" onclick="v2OpenCompany('${escapeHTML(c.cid)}')">${escapeHTML(c.name)}</button></th>
          ${types.map(({ type }) => v2TableCell(byType.get(type), c)).join("")}
          <td class="left">${c.stats.left || "✓"}</td>
        </tr>`;
      }).join("")}</tbody>
    </table>`;
}

function v2CompanyListBody() {
  const q = v2CompanySearch.trim().toLowerCase();
  const all = v2CompaniesInMonth(v2PeriodTasks());
  const openOnly = v2Peek && v2ListMode() !== "table";     // ตารางมีปุ่ม "เฉพาะที่ยังค้าง" ของตัวเอง
  const shown = all.filter(c => (!openOnly || c.stats.left) && (!q || (c.name + " " + c.cid).toLowerCase().includes(q)));
  if (!shown.length) return `<p class="v2-empty">${all.length ? "ไม่พบบริษัท" : "ไม่มีงานในงวดนี้"}</p>`;
  return v2ListMode() === "table" ? v2CompanyTable(shown) : shown.map(v2CompanyCard).join("");
}

function renderCompanyList() {
  if (AccMobile.on()) { AccMobile.renderTasks(); return; }
  currentPage = "companyList";
  v2Here = { label: "บริษัททั้งหมด", restore: () => { setActive("tasks"); renderCompanyList(); } };
  const mode = v2ListMode();

  pageContent.innerHTML = `
    <div class="v2">
      ${v2MonthSwitcher()}
      <div class="v2-list-tools">
        <input class="v2-search" type="search" placeholder="ค้นหาบริษัท"
          value="${escapeHTML(v2CompanySearch)}"
          oninput="v2CompanySearch=this.value;v2FilterCompanies()">
        ${mode === "table" ? `<button type="button" class="tk-filter ${v2OnlyOpen ? "on" : ""}" aria-pressed="${v2OnlyOpen}" onclick="v2ToggleOnlyOpen()">เฉพาะที่ยังค้าง</button>` : ""}
        <div class="v2-seg" role="group" aria-label="รูปแบบรายการ">
          ${v2ListModes().map(m => `
          <button type="button" class="${mode === m ? "on" : ""}" aria-pressed="${mode === m}" aria-label="${V2_LIST_ICONS[m][0]}" title="${V2_LIST_ICONS[m][0]}" onclick="v2SetListMode('${m}')">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${V2_LIST_ICONS[m][1]}</svg></button>`).join("")}
        </div>
      </div>
      <section class="${mode === "table" ? "tk" : `v2-list ${mode === "rows" ? "v2-rows" : ""}`}" id="v2CompanyList">
        ${v2CompanyListBody()}
      </section>
      <button class="v2-link" onclick="v2Go('search')">ค้นหางานทุกเดือน (ตัวกรองละเอียด) →</button>
    </div>
  `;
}

/** กรองรายการโดยไม่วาดช่องค้นหาใหม่ (คีย์บอร์ดไม่หุบ) */
function v2FilterCompanies() {
  const box = document.getElementById("v2CompanyList");
  if (box) box.innerHTML = v2CompanyListBody();
}

/* ---------- งานของบริษัท ---------- */

function renderCompanyTasks(companyId, keepScroll = false) {
  if (AccMobile.on()) { AccMobile.renderCompany(companyId, keepScroll); return; }
  currentPage = "companyTasks";
  v2Here = null;
  currentCompanyId = companyId;
  const list = v2PeriodTasks().filter(t => String(t.company_id) === String(companyId));
  const s = v2Stats(list);

  const groups = TASK_GROUP_ORDER.map(g => ({
    g,
    items: list.filter(t => taskGroupOf(t.task_type) === g)
      .sort((a, b) => taskTypeOrder(a.task_type) - taskTypeOrder(b.task_type))
  })).filter(x => x.items.length);

  // เดสท็อป: ซ้าย = งานเอกสาร, ขวา = ยื่นแบบ + อื่น ๆ (จอเล็กเรียงต่อกันตามลำดับเดิม)
  const splitAt = TASK_GROUP_ORDER.indexOf("ยื่นแบบรายเดือน");
  const columns = [
    groups.filter(x => TASK_GROUP_ORDER.indexOf(x.g) < splitAt),
    groups.filter(x => TASK_GROUP_ORDER.indexOf(x.g) >= splitAt)
  ].filter(col => col.length);

  pageContent.innerHTML = `
    <div class="v2 v2-ctasks">
      <button class="v2-back" onclick="v2Back()">‹ ${escapeHTML(v2BackLabel())}</button>
      <div class="v2-company-head">
        <h1>${escapeHTML(v2CompanyName(companyId))}</h1>
        <span class="v2-muted">${escapeHTML(companyId)}</span>
      </div>
      ${v2MonthSwitcher()}
      <section class="v2-card">
        <div class="v2-row">
          <span>เสร็จ ${s.done}/${s.required}${s.waitRecord ? ` · รอบันทึก ${s.waitRecord}` : ""}</span>
          <b class="v2-pct">${s.pct}%</b>
        </div>
        ${v2Bar(s.pct)}
      </section>

      ${columns.length ? columns.map(col => `<div class="v2-task-col">${col.map(({ g, items }) => `
        <h2 class="v2-h">${escapeHTML(g)}</h2>
        <section class="v2-card v2-tasks">
          ${items.map(t => `
            <div class="v2-task">
              <div class="v2-row">
                <strong>${escapeHTML(t.task_type)}</strong>
                ${v2DueLabel(t) ? `<span class="v2-due-chip">${v2DueLabel(t)}</span>` : ""}
              </div>
              <div class="v2-status-set">
                ${statusOptionsFor(t.task_type).map(st => `
                  <button
                    class="v2-st ${V2_LEVEL_CLASS[statusLevel(st)] || "todo"} ${t.status === st ? "on" : ""}"
                    onclick="v2SetStatus('${escapeHTML(t.task_id)}', '${escapeHTML(st)}', this)"
                  >${escapeHTML(st)}</button>
                `).join("")}
              </div>
              ${t.note ? `<p class="v2-task-note">📝 ${escapeHTML(t.note)}</p>` : ""}
            </div>
          `).join("")}
        </section>
      `).join("")}</div>`).join("") : `<p class="v2-empty">ไม่มีงานของบริษัทนี้ในงวดนี้</p>`}
    </div>
  `;
  if (!keepScroll) window.scrollTo(0, 0);
}

async function v2SetStatus(taskId, status, button) {
  const holder = { disabled: false, value: "" };
  const set = button.closest(".v2-status-set");
  set?.classList.add("busy");
  await updateTaskStatus(taskId, status, holder);
  set?.classList.remove("busy");
}


/* ---------- กำหนดส่ง (ปฏิทินแบบรายการ) ---------- */

/** วันกำหนดส่งของงาน (Date แบบ ค.ศ.) — null ถ้าไม่ใช่แบบภาษี */
function v2DueDate(task) {
  const group = taskGroupOf(task.task_type);
  const y = Number(task.buddhist_year), m = Number(task.month);
  if (group === "ยื่นแบบรายเดือน") {
    const due = getFilingMonth(y, m);
    return new Date(due.year - 543, due.month - 1, v2DueDay(task.task_type));
  }
  if (group === "ยื่นแบบประจำปี") {
    return v2FilingWindow(task).due;
  }
  return null;
}

function v2DaysLeftText(date) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((date - today) / 86400000);
  if (days > 1) return { text: `อีก ${days} วัน`, cls: days <= 5 ? "soon" : "" };
  if (days === 1) return { text: "พรุ่งนี้", cls: "soon" };
  if (days === 0) return { text: "วันนี้", cls: "soon" };
  return { text: `เลยมา ${-days} วัน`, cls: "late" };
}

/* การ์ดกำหนดส่ง: เปิดอัตโนมัติเฉพาะวันที่ใกล้สุดที่ยังมีงานค้าง + วันที่เลยกำหนดแต่ยังค้าง
   กดหัวการ์ดเพื่อเปิด/ปิดเองได้ (จำไว้จนกว่าจะปิดแอป) */
const v2DueOverride = {};
function v2DueToggle(key, el) {
  const card = el.closest(".v2-due-card");
  const open = !card.classList.contains("open");
  card.classList.toggle("open", open);
  el.setAttribute("aria-expanded", String(open));
  v2DueOverride[key] = open;
}

function renderDueCalendar() {
  currentPage = "calendar";
  v2Here = { label: "กำหนดส่ง", restore: () => { setActive("calendar"); renderDueCalendar(); } };
  const monthTasks = v2PeriodTasks();
  const byDate = new Map();
  monthTasks.forEach(t => {
    const d = v2DueDate(t);
    if (!d) return;
    const key = d.getTime();
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key).push(t);
  });
  const days = [...byDate.entries()].sort((a, b) => a[0] - b[0]);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const hasLeft = list => v2Stats(list).left > 0;
  const nextDay = days.find(([time, list]) => time >= today.getTime() && hasLeft(list));
  const autoOpen = (time, list) => (time < today.getTime() && hasLeft(list)) || (nextDay && nextDay[0] === time);

  const dayCard = ([time, list]) => {
    const date = new Date(time);
    const s = v2Stats(list);
    const left = v2DaysLeftText(date);
    const pendingByCompany = v2CompaniesInMonth(
      list.filter(t => !["เสร็จแล้ว", "ไม่เกี่ยวข้อง"].includes(statusLevel(t.status)))
    );
    const types = [...new Set(list.map(t => t.task_type))]
      .sort((a, b) => taskTypeOrder(a) - taskTypeOrder(b));
    const key = `${currentBuddhistYear}-${currentMonthIndex}-${time}`;
    const open = key in v2DueOverride ? v2DueOverride[key] : autoOpen(time, list);
    return `
      <section class="v2-card v2-due-card ${open ? "open" : ""}">
        <div class="v2-due v2-due-head" role="button" tabindex="0" aria-expanded="${open}" onclick="v2DueToggle('${key}', this)">
          <div class="v2-due-date"><b>${date.getDate()}</b><span>${THAI_MONTHS_SHORT[date.getMonth()]}</span></div>
          <div class="v2-due-body">
            <strong>${s.left ? `ค้าง ${s.left} รายการ` : "ครบแล้ว ✓"}</strong>
            <span>${types.map(escapeHTML).join(" · ")}</span>
          </div>
          ${s.left ? `<span class="v2-days ${left.cls}">${left.text}</span>` : ""}
          ${pendingByCompany.length ? `<span class="v2-due-chev" aria-hidden="true">›</span>` : ""}
        </div>
        ${v2Bar(s.pct)}
        ${pendingByCompany.length ? `
          <div class="v2-due-companies">
            ${pendingByCompany.map(c => `
              <button class="v2-due-company" onclick="v2OpenCompany('${escapeHTML(c.cid)}')">
                <strong class="v2-ellipsis">${escapeHTML(c.name)}</strong>
                <span>${c.list.map(t => escapeHTML(t.task_type)).join(" · ")}</span>
              </button>
            `).join("")}
          </div>` : ""}
      </section>`;
  };

  pageContent.innerHTML = `
    <div class="v2">
      ${v2MonthSwitcher()}
      ${days.length ? days.map(dayCard).join("") : `<p class="v2-empty">งวดนี้ไม่มีแบบภาษีที่ต้องยื่น</p>`}
      <p class="v2-muted v2-center">ใช้กำหนดยื่นออนไลน์: วันที่ 15 = ภ.ง.ด. / ภ.พ.36 / ประกันสังคม · วันที่ 23 = ภ.พ.30 · ภ.ง.ด.50 = 150 วันหลังปิดรอบ · ภ.ง.ด.51 = 2 เดือนหลังครึ่งปี (แสดงเฉพาะรอบบัญชีปัจจุบัน)</p>
    </div>
  `;
}


/* ---------- เปิดบริษัท / ย้อนกลับไปตำแหน่งเดิม ---------- */

let v2Here = null;     // หน้าปัจจุบันที่กลับมาได้ { label, restore }
let v2Stack = [];      // ประวัติ: กดย้อนกลับแล้วกลับไปหน้าและตำแหน่งเดิม

function v2PushHere() {
  navPush();
  if (v2Here) v2Stack.push({ ...v2Here, scroll: window.scrollY });
}

function v2OpenCompany(companyId) {
  v2PushHere();
  renderCompanyTasks(companyId);
}

function v2OpenTax(type) {
  if (AccMobile.on()) { AccMobile.openType(type); return; }
  v2PushHere();
  renderTaxPending(type);
}

function v2BackLabel() {
  const top = v2Stack[v2Stack.length - 1];
  return top ? top.label : "บริษัททั้งหมด";
}

function v2Back() {
  if (v2Stack.length && navIndex > 0) { history.back(); return; }     // popstate พากลับพร้อมตำแหน่งเดิม
  const top = v2Stack.pop();
  if (top) {
    top.restore();
    requestAnimationFrame(() => window.scrollTo(0, top.scroll || 0));
  } else {
    setActive("tasks");
    renderModule("tasks");
  }
}


/* ---------- ปุ่มย้อนกลับของเครื่อง / ปัดขอบจอ ----------
   ทุกครั้งที่ไปหน้าใหม่ จำหน้าที่จากมาไว้ใน navSnaps[ลำดับ] แล้วเพิ่มประวัติของเบราว์เซอร์หนึ่งขั้น */

const NAV_BOOT = Date.now();     // แยกประวัติของรอบนี้จากก่อนโหลดหน้าใหม่
var navPage = "dashboard";       // เมนูที่เปิดอยู่
let navIndex = 0;
let navSnaps = [];

function setHash(value) {
  history.replaceState(history.state, "", "#" + value);
}

function navStart() {
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  navIndex = 0;
  navSnaps = [];
  history.replaceState({ acc: 0, boot: NAV_BOOT }, "");
}

function navSnapshot() {
  const page = navPage, companyId = currentCompanyId;
  let restore = () => { setActive(page); renderModule(page); };
  if (currentPage === "companyTasks") restore = () => { setActive(page); renderCompanyTasks(companyId); };
  else if (v2Here && ["overview", "companyList", "leftover", "calendar", "taxPending", "companies"].includes(currentPage)) restore = v2Here.restore;
  return { restore, stack: v2Stack.slice(), scroll: window.scrollY, period: v2PeriodNow(), peek: v2Peek };
}

function navPush() {
  navSnaps[navIndex] = navSnapshot();
  navIndex += 1;
  navSnaps.length = navIndex;
  history.pushState({ acc: navIndex, boot: NAV_BOOT }, "");
}

/** ไปเมนูอื่น = เริ่มเส้นทางใหม่ */
function v2Go(page) {
  const samePage = page === navPage && !v2Stack.length;
  if (!samePage) navPush();
  if (v2Peek) v2UsePeriod(v2Peek, null);
  v2Stack = [];
  setActive(page);
  renderModule(page);
  if (AccMobile.on()) window.scrollTo(0, 0);
}

window.addEventListener("popstate", event => {
  const state = event.state;
  if (!state || typeof state.acc !== "number") return;
  if (state.boot !== NAV_BOOT) {            // ประวัติก่อนโหลดหน้าใหม่: กลับหน้าหลัก
    if (!currentUser) return;
    navStart();
    v2Stack = [];
    setActive("dashboard");
    renderModule("dashboard");
    return;
  }
  if (state.acc === navIndex) return;
  // มีหน้าต่างเปิดอยู่ (เช่น กำลังแก้ข้อมูลบริษัท): ไม่ออกจากหน้า · แผ่นเลือกสถานะแค่ปิด
  if (AccMobile.closeSheet() || document.querySelector("dialog[open]")) {
    history.go(navIndex - state.acc);
    return;
  }
  closeMenu();
  const snap = navSnaps[state.acc];
  navSnaps[navIndex] = navSnapshot();
  navIndex = state.acc;
  if (!snap) return;
  if (v2Peek || snap.peek) v2UsePeriod(snap.period, snap.peek);
  v2Stack = snap.stack.slice();
  snap.restore();
  requestAnimationFrame(() => window.scrollTo(0, snap.scroll));
});
