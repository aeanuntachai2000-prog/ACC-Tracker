/* =========================================================
   ACC TRACKER - หน้างาน / งานของบริษัท / ค้นหา บนมือถือ (จอไม่เกิน 700px)
   - ตามงาน: เลือกงานหนึ่งอย่าง เห็นทุกบริษัท แตะวงกลม = เสร็จ
   - แถวที่เพิ่งแก้ค้างอยู่ที่เดิมจนออกจากหน้า กันแถวเลื่อนขึ้นมาแล้วแตะผิดบริษัท
   ========================================================= */
const AccMobile = (function () {
"use strict";
const PHONE = window.matchMedia("(max-width:700px)");
const FILING = ["ยื่นแบบรายเดือน", "ยื่นแบบประจำปี"];
const VIEW_KEY = "acc-task-view";
const e = value => escapeHTML(value);      // ไฟล์นี้โหลดก่อน app.js จึงเรียกของใน app.js ได้เฉพาะตอนฟังก์ชันทำงาน
const level = t => V2_LEVEL_CLASS[statusLevel(t.status)] || "todo";
const isOpen = t => ["todo", "doing"].includes(level(t));
const find = id => tasks.find(t => String(t.task_id) === String(id));
const doneStatus = type => statusOptionsFor(type).find(s => statusLevel(s) === "เสร็จแล้ว");
const pillText = s => ({ "รับแล้ว รอบันทึก": "รอบันทึก", "กำลังดำเนินการ": "กำลังทำ" })[s] || s;

let view = null, type = null;
let ctx = "";                    // หน้า + งวดที่ touched อ้างถึง
const touched = new Map();       // งานที่แก้ในหน้านี้: task_id → สถานะก่อนแก้
const busy = new Map();          // งานที่กำลังบันทึก: task_id → สถานะใหม่
const expanded = new Set();      // กลุ่มที่กดเปิดดู

function useContext(key) {
  const next = `${key}|${currentBuddhistYear}-${currentMonthIndex}`;
  if (next !== ctx) { ctx = next; touched.clear(); expanded.clear(); }
}

/** เรียกทุกครั้งที่เปลี่ยนหน้า (setActive) */
function leave() { ctx = ""; touched.clear(); expanded.clear(); head(null); }

/** แถบบน: ชื่อเรื่องพร้อมปุ่มย้อนกลับ หรือ null = แบบปกติ */
function head(title) {
  const bar = document.querySelector(".topbar");
  if (!bar) return;
  bar.classList.toggle("mb-sub", !!title);
  if (title) document.getElementById("pageCrumb").textContent = title;
}

/* ---------- แถวงาน ---------- */

function row(t, title, sub) {
  const id = e(t.task_id);
  const saving = busy.has(String(t.task_id)) && busy.get(String(t.task_id)) !== t.status;
  const status = saving ? busy.get(String(t.task_id)) : t.status;
  const cls = V2_LEVEL_CLASS[statusLevel(status)] || "todo";
  return `
    <div class="mb-row ${cls} ${saving ? "busy" : ""}">
      <button type="button" class="mb-check" aria-pressed="${cls === "done"}" aria-label="${e(title)} เสร็จแล้ว" onclick="AccMobile.tick('${id}')"><i aria-hidden="true">${cls === "done" ? "✓" : ""}</i></button>
      <button type="button" class="mb-main" onclick="AccMobile.sheet('${id}')">
        <span class="mb-name">${e(title)}${sub ? `<small>${e(sub)}</small>` : ""}</span>
        <span class="mb-pill ${cls}">${e(pillText(status))}</span>
      </button>
    </div>`;
}

function fold(key, title, rows) {
  if (!rows.length) return "";
  const on = expanded.has(key);
  return `
    <button type="button" class="mb-fold" aria-expanded="${on}" onclick="AccMobile.fold('${key}')"><span>${title} ${rows.length}</span><i aria-hidden="true">›</i></button>
    ${on ? rows.join("") : ""}`;
}

/* ---------- หน้างาน ---------- */

function currentView() {
  if (!view) { try { view = localStorage.getItem(VIEW_KEY); } catch (err) {} }
  return view === "company" ? "company" : "type";
}

function setView(next) {
  view = next;
  try { localStorage.setItem(VIEW_KEY, next); } catch (err) {}
  renderCompanyList();
  window.scrollTo(0, 0);
}

function typesInPeriod(list) {
  return taskTypes.map(x => x.name)
    .map(name => ({ name, items: list.filter(t => t.task_type === name) }))
    .map(x => ({ ...x, s: v2Stats(x.items) }))
    .filter(x => x.s.required);
}

/** งานที่เปิดให้ก่อน: แบบภาษีที่ยังค้างและส่งเร็วที่สุด ถ้าไม่มีใช้งานแรกที่ยังค้าง */
function firstType(types) {
  const tax = v2TaxRows(types.flatMap(x => x.items)).find(r => r.s.left > 0);
  return tax ? tax.type : (types.find(x => x.s.left) || types[0]).name;
}

function renderTasks() {
  currentPage = "companyList";
  const now = currentView();
  const seg = [["company", "ตามบริษัท"], ["type", "ตามงาน"]].map(([k, label]) =>
    `<button type="button" class="${now === k ? "on" : ""}" aria-pressed="${now === k}" onclick="AccMobile.setView('${k}')">${label}</button>`).join("");
  const oldChips = document.querySelector(".mb-chips");
  const chipLeft = oldChips ? oldChips.scrollLeft : null;

  pageContent.innerHTML = `
    <div class="v2 mb">
      ${v2MonthSwitcher()}
      <div class="mb-seg" role="group" aria-label="มุมมอง">${seg}</div>
      ${now === "type" ? byType() : byCompany()}
    </div>`;

  // ย้อนกลับมา: มุมมอง กลุ่มที่เปิด และแถวที่เพิ่งแก้ ต้องอยู่เหมือนเดิม ตำแหน่งเลื่อนจึงจะตรง
  const kept = { view: now, type, ctx, expanded: [...expanded], touched: [...touched] };
  v2Here = {
    label: "งาน",
    restore: () => {
      setActive("tasks");
      ({ view, type, ctx } = kept);
      kept.expanded.forEach(k => expanded.add(k));
      kept.touched.forEach(([id, before]) => touched.set(id, before));
      renderCompanyList();
    }
  };
  if (v2Stack.length) head("งาน");
  const chips = document.querySelector(".mb-chips");
  if (chips) {
    if (chipLeft !== null) chips.scrollLeft = chipLeft;
    const on = chips.querySelector(".on");
    if (on && (on.offsetLeft < chips.scrollLeft || on.offsetLeft + on.offsetWidth > chips.scrollLeft + chips.clientWidth)) {
      chips.scrollLeft = on.offsetLeft - 16;
    }
  }
}

function byCompany() {
  const mode = v2ListMode();
  return `
    <div class="v2-list-tools">
      <input class="v2-search" type="search" placeholder="ค้นหาบริษัท" value="${e(v2CompanySearch)}"
        oninput="v2CompanySearch=this.value;v2FilterCompanies()">
      <div class="v2-seg" role="group" aria-label="รูปแบบรายการ">
        ${v2ListModes().map(m => `
        <button type="button" class="${mode === m ? "on" : ""}" aria-pressed="${mode === m}" aria-label="${V2_LIST_ICONS[m][0]}" onclick="v2SetListMode('${m}')">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${V2_LIST_ICONS[m][1]}</svg></button>`).join("")}
      </div>
    </div>
    <section class="v2-list ${mode === "rows" ? "v2-rows" : ""}" id="v2CompanyList">${v2CompanyListBody()}</section>
    <button class="v2-link" onclick="v2Go('search')">ค้นหางานทุกเดือน →</button>`;
}

function byType() {
  const types = typesInPeriod(v2PeriodTasks());
  if (!types.length) return `<p class="v2-empty">ไม่มีงานในงวดนี้</p>`;
  if (!types.some(x => x.name === type)) type = firstType(types);
  useContext("type:" + type);

  const { items, s } = types.find(x => x.name === type);
  const list = items.slice().sort((a, b) => String(a.company_id).localeCompare(String(b.company_id)));
  const here = t => isOpen(t) || touched.has(String(t.task_id));
  const line = t => row(t, v2CompanyName(t.company_id), t.note);
  const filing = FILING.includes(taskGroupOf(type));
  const next = list.find(isOpen);
  const due = next && v2DueDate(next);

  return `
    <div class="mb-chips" role="group" aria-label="งาน">
      ${types.map(x => `<button type="button" class="${x.name === type ? "on" : ""}" aria-pressed="${x.name === type}" onclick="AccMobile.setType('${e(x.name)}')">${e(x.name)}<b>${x.s.left || "✓"}</b></button>`).join("")}
    </div>
    <section class="v2-card mb-card">
      <div class="mb-h">
        <span>${s.left ? `${filing ? "ยังไม่ได้ยื่น" : "ยังค้าง"} ${s.left} บริษัท` : "ครบทุกบริษัทแล้ว ✓"}</span>
        ${due ? `<em class="${v2DaysLeftText(due).cls}">${v2DueLabel(next)} · ${v2DaysLeftText(due).text}</em>` : `<em>${s.done}/${s.required}</em>`}
      </div>
      ${list.filter(here).map(line).join("")}
      ${fold("done", filing ? "ยื่นแล้ว" : "เสร็จแล้ว", list.filter(t => !here(t) && level(t) === "done").map(line))}
      ${fold("na", "ไม่เกี่ยวข้อง", list.filter(t => !here(t) && level(t) === "na").map(line))}
    </section>`;
}

/** งานค้างของงวดก่อน (จากหน้าหลัก): ทุกงานที่ยังค้างในหน้าเดียว แยกตามงาน */
function renderLeft() {
  currentPage = "leftover";
  useContext("left");
  const list = v2PeriodTasks();
  const here = t => isOpen(t) || touched.has(String(t.task_id));
  const left = v2Stats(list).left;
  const types = typesInPeriod(list).map(x => ({ ...x, rows: x.items.filter(here) })).filter(x => x.rows.length);
  pageContent.innerHTML = `
    <div class="v2 mb">
      ${v2MonthSwitcher()}
      ${types.map(x => `
      <section class="v2-card mb-card">
        <div class="mb-h"><span>${e(x.name)}</span><em>${x.s.left ? `ค้าง ${x.s.left}` : "ครบแล้ว ✓"}</em></div>
        ${x.rows.sort((a, b) => String(a.company_id).localeCompare(String(b.company_id))).map(t => row(t, v2CompanyName(t.company_id), t.note)).join("")}
      </section>`).join("") || `<p class="v2-empty">ไม่มีงานค้างในงวดนี้</p>`}
    </div>`;
  v2Here = { label: "งานค้าง", restore: () => { setActive("tasks"); PHONE.matches ? renderLeft() : renderCompanyList(); } };
  head(left ? `งานค้าง ${left} รายการ` : "งานค้าง");
}

function setType(name) {
  type = name;
  const y = window.scrollY;
  renderCompanyList();
  window.scrollTo(0, y);
}

/** จากหน้าหลัก: เปิดหน้างานที่แบบนั้นเลย */
function openType(name) {
  v2PushHere();
  view = "type";
  type = name;
  setActive("tasks");
  renderCompanyList();
  window.scrollTo(0, 0);
}

/* ---------- งานของบริษัท ---------- */

function renderCompany(companyId, keepScroll) {
  currentPage = "companyTasks";
  v2Here = null;
  currentCompanyId = companyId;
  useContext("company:" + companyId);

  const period = v2PeriodTasks();
  const order = t => TASK_GROUP_ORDER.indexOf(taskGroupOf(t.task_type)) * 1000 + taskTypeOrder(t.task_type);
  const list = period.filter(t => String(t.company_id) === String(companyId)).sort((a, b) => order(a) - order(b));
  const s = v2Stats(list);
  const here = t => isOpen(t) || touched.has(String(t.task_id));
  const line = t => row(t, t.task_type, [isOpen(t) ? v2DueLabel(t) : "", t.note].filter(Boolean).join(" · "));
  const next = v2CompaniesInMonth(period).find(c => c.cid > String(companyId) && c.stats.left);

  pageContent.innerHTML = `
    <div class="v2 mb">
      ${v2MonthSwitcher()}
      ${list.length ? `
      <div class="mb-sum">
        <div><span>เสร็จ ${s.done} จาก ${s.required}</span><b>${s.pct}%</b></div>
        <div class="mb-bar" aria-hidden="true">${["done", "doing", "todo"].filter(k => s[k]).map(k => `<i class="${k}" style="flex:${s[k]}"></i>`).join("")}</div>
      </div>
      <section class="v2-card mb-card">
        <div class="mb-h"><span>${s.left ? `ยังค้าง ${s.left}` : "ครบทุกงานแล้ว ✓"}</span></div>
        ${list.filter(here).map(line).join("")}
        ${fold("done", "เสร็จแล้ว", list.filter(t => !here(t) && level(t) === "done").map(line))}
        ${fold("na", "ไม่เกี่ยวข้อง", list.filter(t => !here(t) && level(t) === "na").map(line))}
      </section>` : `<p class="v2-empty">ไม่มีงานของบริษัทนี้ในงวดนี้</p>`}
      ${next ? `<button type="button" class="mb-next" onclick="renderCompanyTasks('${e(next.cid)}')"><span>บริษัทถัดไป: ${e(next.name)}</span><i aria-hidden="true">›</i></button>` : ""}
    </div>`;
  head(v2CompanyName(companyId));
  if (!keepScroll) window.scrollTo(0, 0);
}

/* ---------- บันทึกสถานะ ---------- */

async function save(taskId, status, offerUndo = true) {
  const id = String(taskId), t = find(id);
  if (!t || busy.has(id) || t.status === status) return;
  const before = t.status, wasTouched = touched.has(id);
  if (!wasTouched) touched.set(id, before);
  busy.set(id, status);
  rerenderCurrentView();
  try {
    await updateTaskStatus(id, status, { disabled: false, value: "" });
  } finally {
    busy.delete(id);
  }
  if (t.status !== status) {            // บันทึกไม่สำเร็จ: updateTaskStatus แจ้งสาเหตุแล้ว
    if (!wasTouched) touched.delete(id);
    rerenderCurrentView();
    return;
  }
  // ถ้าบันทึกประวัติไม่สำเร็จ ให้ข้อความเตือนนั้นค้างไว้
  if (toast.textContent !== "บันทึกสถานะงานและประวัติเรียบร้อย") return;
  const text = `${v2CompanyName(t.company_id)} · ${t.task_type}: ${pillText(status)}`;
  if (offerUndo && statusOptionsFor(t.task_type).includes(before)) undoToast(text, () => save(id, before, false));
  else showToast(text);
}

function undoToast(text, undo) {
  showToast(text);
  clearTimeout(toastTimer);
  toast.classList.add("act");
  toast.innerHTML = `<span>${e(text)}</span><button type="button">เลิกทำ</button>`;
  toast.querySelector("button").onclick = () => { toast.classList.remove("show", "act"); undo(); };
  toastTimer = setTimeout(() => toast.classList.remove("show", "act"), 6000);
}

/** แตะวงกลม: ยังไม่เสร็จ → เสร็จ · เพิ่งติ๊กในหน้านี้ → กลับเป็นสถานะเดิม · เสร็จอยู่ก่อนแล้ว → ให้เลือกเอง */
function tick(taskId) {
  const id = String(taskId), t = find(id);
  if (!t || busy.has(id)) return;
  const done = doneStatus(t.task_type);
  if (isOpen(t) && done) { save(id, done); return; }
  const before = touched.get(id);
  if (level(t) === "done" && before && before !== t.status && statusOptionsFor(t.task_type).includes(before)) { save(id, before); return; }
  sheet(id);
}

/* ---------- แผ่นเลือกสถานะ ---------- */

let box = null;
function closeSheet() {
  if (!box || !box.open) return false;
  box.close();
  return true;
}

function sheet(taskId) {
  const t = find(taskId);
  if (!t || busy.has(String(taskId))) return;
  if (!box) {
    box = document.createElement("dialog");
    box.className = "mb-sheet";
    box.addEventListener("click", ev => {
      if (ev.target === box) { box.close(); return; }
      const b = ev.target.closest("button");
      if (!b) return;
      box.close();
      if (b.dataset.status) save(box.dataset.task, b.dataset.status);
      if (b.dataset.company) v2OpenCompany(b.dataset.company);
    });
    document.body.append(box);
  }
  box.dataset.task = t.task_id;
  const inPeriod = currentPage !== "companyTasks" && v2PeriodTasks().includes(t);
  box.innerHTML = `
    <div class="mb-sheet-in">
      <h2>${e(t.task_type)}</h2>
      <p>${e(v2CompanyName(t.company_id))} · งวด ${THAI_MONTHS_SHORT[Number(t.month) - 1]} ${String(t.buddhist_year).slice(2)}</p>
      ${t.note ? `<p>${e(t.note)}</p>` : ""}
      ${statusOptionsFor(t.task_type).map(s => `
        <button type="button" class="mb-opt ${V2_LEVEL_CLASS[statusLevel(s)] || "todo"} ${s === t.status ? "on" : ""}" aria-pressed="${s === t.status}" data-status="${e(s)}"><i aria-hidden="true"></i>${e(s)}</button>`).join("")}
      ${inPeriod ? `<button type="button" class="mb-more" data-company="${e(t.company_id)}">ดูงานทั้งหมดของบริษัทนี้ ›</button>` : ""}
      <button type="button" class="mb-more dim">ปิด</button>
    </div>`;
  box.showModal();
}

/* ---------- ค้นหางานทุกเดือน ---------- */

const NO_FILTER = { q: "", year: "", month: "", type: "", status: "" };
let f = null, shown = 50;

function renderSearch() {
  if (!f) f = { ...NO_FILTER, year: String(getTaxMonth().year) };
  const years = [...new Set(tasks.map(t => String(t.buddhist_year)))].sort((a, b) => b - a);
  const pick = (key, all, options) => `
    <label class="${f[key] ? "on" : ""}"><select aria-label="${all}" onchange="AccMobile.filter('${key}',this.value,this)">
      <option value="">${all}</option>
      ${options.map(([v, label]) => `<option value="${e(v)}" ${f[key] === String(v) ? "selected" : ""}>${e(label)}</option>`).join("")}
    </select></label>`;
  pageContent.innerHTML = `
    <div class="v2 mb">
      <input class="v2-search" type="search" enterkeyhint="search" placeholder="ชื่อบริษัท หรืองาน เช่น ภ.พ.30" value="${e(f.q)}"
        oninput="AccMobile.filter('q',this.value)" onkeydown="if(event.key==='Enter')this.blur()">
      <div class="mb-picks">
        ${pick("year", "ทุกปี", years.map(y => [y, "ปี " + y]))}
        ${pick("month", "ทุกเดือน", THAI_MONTHS.map((m, i) => [i + 1, m]))}
        ${pick("type", "ทุกงาน", taskTypes.map(x => x.name).filter(n => tasks.some(t => t.task_type === n)).map(n => [n, n]))}
        ${pick("status", "ทุกสถานะ", allStatusNames().map(s => [s, s]))}
      </div>
      <div id="mbResults"></div>
    </div>`;
  shown = 50;
  results();
}

function filter(key, value, select) {
  f[key] = value;
  if (select) select.parentElement.classList.toggle("on", !!value);
  shown = 50;
  results();
}

/** งวดปัจจุบันขึ้นก่อน แล้วย้อนอดีต งวดที่ยังไม่ถึงอยู่ท้าย */
function results() {
  const el = document.getElementById("mbResults");
  if (!el) return;
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length && !f.month && !f.type && !f.status) {
    el.innerHTML = `<p class="v2-empty">พิมพ์ชื่อบริษัท หรือเลือกเดือน งาน หรือสถานะ</p>`;
    return;
  }
  const tax = getTaxMonth(), now = tax.year * 12 + tax.month;
  const at = t => Number(t.buddhist_year) * 12 + Number(t.month);
  const rank = t => at(t) <= now ? now - at(t) : 1e6 + at(t);
  const found = tasks.filter(t => {
    if (f.year && String(t.buddhist_year) !== f.year) return false;
    if (f.month && String(t.month) !== f.month) return false;
    if (f.type && t.task_type !== f.type) return false;
    if (f.status && t.status !== f.status) return false;
    const text = `${getTaskCompanyName(t)} ${v2CompanyName(t.company_id)} ${t.company_code || ""} ${t.company_id} ${t.task_type}`.toLowerCase();
    return words.every(w => text.includes(w));
  }).sort((a, b) => rank(a) - rank(b));       // งวดเดียวกันคงลำดับบริษัท/งานเดิม

  el.innerHTML = !found.length ? `<p class="v2-empty">ไม่พบงานที่ตรงกับที่ค้นหา</p>` : `
    <p class="mb-count">พบ ${formatNumber(found.length)} งาน</p>
    <section class="v2-card mb-card">
      ${found.slice(0, shown).map(t => row(t, v2CompanyName(t.company_id), `${t.task_type} · ${THAI_MONTHS_SHORT[Number(t.month) - 1]} ${String(t.buddhist_year).slice(2)}`)).join("")}
    </section>
    ${found.length > shown ? `<button type="button" class="mb-next center" onclick="AccMobile.more()">แสดงเพิ่ม</button>` : ""}`;
}

/* ---------- กลับมาที่แอป: ดึงเฉพาะงานที่เปลี่ยน ---------- */

let checkedAt = Date.now(), checking = false;
async function refresh() {
  if (checking || !currentUser || !tasks.length) return;
  checking = true;
  try {
    let since = tasks.reduce((max, t) => String(t.last_modified_at || "") > max ? String(t.last_modified_at) : max, "");
    const rows = [];
    for (;;) {
      const { data, error } = await sbClient.from("work_tasks").select("*")
        .gt("last_modified_at", since).order("last_modified_at", { ascending: true }).order("task_id", { ascending: true })
        .range(rows.length, rows.length + 999);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 1000) break;
    }
    checkedAt = Date.now();
    const byId = new Map(tasks.map(t => [String(t.task_id), t]));
    let changed = false;
    rows.forEach(r => {
      const t = byId.get(String(r.task_id));
      if (!t) { tasks.push(r); changed = true; return; }
      if (busy.has(String(r.task_id))) return;
      if (Object.keys(r).some(k => k !== "last_modified_at" && r[k] !== t[k])) changed = true;
      Object.assign(t, r);
    });
    if (!changed) return;
    sortTasks();
    updateNavigationCounts();
    // กำลังพิมพ์หรือเปิดหน้าต่างอยู่: ไม่วาดทับ ข้อมูลใหม่ขึ้นตอนวาดครั้งถัดไป
    const typing = document.activeElement && document.activeElement.matches("input,select,textarea");
    if (!typing && !document.querySelector("dialog[open]")) rerenderCurrentView();
  } catch (err) {
    console.warn("refresh failed:", err && err.message);     // เน็ตหลุด: ใช้ข้อมูลเดิมต่อ ลองใหม่ครั้งหน้า
  } finally {
    checking = false;
  }
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && PHONE.matches && Date.now() - checkedAt > 15000) refresh();
});

/* หมุนจอข้ามเส้น 700px: วาดใหม่ให้ตรงกับขนาดจอ */
PHONE.addEventListener("change", () => {
  closeSheet();
  head(null);
  if (currentPage === "leftover" || currentPage === "companyList") v2Peek && PHONE.matches ? renderLeft() : renderCompanyList();
  if (currentPage === "companyTasks") renderCompanyTasks(currentCompanyId, true);
  if (currentPage === "search") renderTasksPage();
});

return {
  on: () => PHONE.matches,
  leave, renderTasks, renderLeft, renderCompany, renderSearch, results, setView, setType, openType, tick, sheet, closeSheet, filter, refresh,
  fold(key) { expanded.has(key) ? expanded.delete(key) : expanded.add(key); rerenderCurrentView(); },
  more() { shown += 50; results(); }
};
})();
