/* =========================================================
   ACC TRACKER - หน้า "บริษัท": ข้อมูลบริษัทและฟอร์มแก้ไข
   - ชื่อ เลขภาษี สาขา ที่อยู่ รอบบัญชี มาจากตาราง companies (แก้ในชีต แท็บ บริษัท)
   - VAT ประเภทกิจการ วันจดทะเบียน ผู้ติดต่อ โน้ต อยู่ในตาราง company_profiles (แก้ในแอป)
   - จด VAT หรือไม่: ถ้ายังไม่ระบุ ดูจากงาน ภ.พ.30 เดือนล่าสุดที่ลงสถานะแล้ว
   ========================================================= */
window.AccCompany = (function () {
"use strict";
const TABLE = "company_profiles";
const FIELDS = ["vat_registered", "vat_date", "business_type", "registered_on", "contact_name", "contact_phone", "contact_email", "note"];
const FILTERS = [
  ["all", "ทั้งหมด", () => true],
  ["vat", "จด VAT", id => vatOf(id).on === true],
  ["novat", "ไม่จด", id => vatOf(id).on === false],
  ["sso", "ปกส.", id => formsOf(id).files.includes("ประกันสังคม")]
];
let profiles = new Map(), loadFailed = false;
let query = "", filter = "all", selected = null, detailOnly = false;

// ไฟล์นี้โหลดก่อน app.js จึงเรียกของใน app.js ได้เฉพาะตอนฟังก์ชันทำงาน
const e = v => escapeHTML(v);
const byId = id => companies.find(c => String(c.company_id) === String(id));
const profileOf = id => profiles.get(String(id)) || {};
const shortName = id => { const c = byId(id); return c ? getCompanyName(c) : String(id); };

/* ---------- ข้อมูล ---------- */

/** โหลดไม่สำเร็จไม่ให้ทั้งแอปล้ม แต่จะไม่เปิดให้แก้ไข เพราะไม่รู้ค่าเดิม */
async function load() {
  try {
    const { data, error } = await sbClient.from(TABLE).select("company_id," + FIELDS.join(","));
    if (error) throw error;
    profiles = new Map((data || []).map(r => [String(r.company_id), r]));
    loadFailed = false;
  } catch (err) {
    console.error("Load company profiles error:", err);
    loadFailed = true;
  }
}

/** "2563-09-03" ไม่ผ่าน new Date() เพื่อไม่ให้วันเลื่อนตามเขตเวลา */
function thaiDate(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${Number(m[3])} ${THAI_MONTHS_SHORT[Number(m[2]) - 1]} ${Number(m[1]) + 543}` : "";
}
const dateText = d => `${d.getDate()} ${THAI_MONTHS_SHORT[d.getMonth()]} ${d.getFullYear() + 543}`;

const periodKey = t => Number(t.buddhist_year) * 12 + Number(t.month);

/** งานยื่นแบบรายเดือนของบริษัทที่ลงสถานะแล้ว ไม่เกินงวดที่เลือก ใหม่สุดก่อน */
function filedTasks(id) {
  const tax = getTaxMonth(), now = tax.year * 12 + tax.month;
  return tasks.filter(t => String(t.company_id) === String(id) && periodKey(t) <= now &&
      taskGroupOf(t.task_type) === "ยื่นแบบรายเดือน" && statusLevel(t.status) !== "ยังไม่เริ่ม")
    .sort((a, b) => periodKey(b) - periodKey(a));
}

/** แบบที่บริษัทนี้ยื่น / ไม่ต้องยื่น ดูจาก 3 งวดล่าสุดที่ลงสถานะแล้วของแต่ละแบบ */
function formsOf(id) {
  const byType = new Map();
  filedTasks(id).forEach(t => {
    const list = byType.get(t.task_type) || byType.set(t.task_type, []).get(t.task_type);
    if (list.length < 3) list.push(statusLevel(t.status));
  });
  const types = [...byType.keys()].sort((a, b) => taskTypeOrder(a) - taskTypeOrder(b));
  const files = types.filter(t => byType.get(t).some(s => s !== "ไม่เกี่ยวข้อง"));
  return { files, skips: types.filter(t => !files.includes(t)) };
}

/** on: true / false / null (ไม่รู้) · guessed = ดูจาก ภ.พ.30 ยังไม่ได้ยืนยัน */
function vatOf(id) {
  const set = profileOf(id).vat_registered;
  if (typeof set === "boolean") return { on: set, guessed: false };
  const last = filedTasks(id).find(t => t.task_type === "ภ.พ.30");
  return { on: last ? statusLevel(last.status) !== "ไม่เกี่ยวข้อง" : null, guessed: !!last };
}

/** กำหนดยื่นแบบประจำปีครั้งถัดไปที่ยังไม่เสร็จ */
function nextFiling(id, type) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const due = tasks.filter(t => String(t.company_id) === String(id) && t.task_type === type &&
      !["เสร็จแล้ว", "ไม่เกี่ยวข้อง"].includes(statusLevel(t.status)))
    .map(v2FilingWindow).filter(w => w && !w.notRequired && w.due >= today)
    .map(w => w.due).sort((a, b) => a - b)[0];
  return due ? "ภายใน " + dateText(due) : "";
}

function legalType(c) {
  const n = String(c.full_name || "");
  return n.startsWith("ห้างหุ้นส่วนจำกัด") ? "ห้างหุ้นส่วนจำกัด" : n.startsWith("บริษัท") ? "บริษัทจำกัด" : "";
}
function branchText(c) {
  const no = String(c.branch_no || "").trim();
  if (/^0+$/.test(no)) return "สำนักงานใหญ่";
  if (no) return "สาขาที่ " + no.padStart(5, "0");
  return String(c.branch_name || "").trim();
}

/* ---------- แสดงผล ---------- */

const vatTag = id => {
  const v = vatOf(id).on;
  return v === null ? "" : `<span class="cp-tag ${v ? "ok" : ""}">${v ? "จด VAT" : "ไม่จด VAT"}</span>`;
};

function shown() {
  const q = query.trim().toLowerCase(), digits = q.replace(/\D/g, "");
  const test = (FILTERS.find(f => f[0] === filter) || FILTERS[0])[2];
  return companies.filter(c => test(c.company_id) && (!q ||
    [getCompanyName(c), getCompanyCode(c), c.full_name].join(" ").toLowerCase().includes(q) ||
    (digits.length >= 3 && String(c.tax_id || "").includes(digits))));
}

function listBody() {
  const rows = shown();
  if (!rows.length) return `<p class="v2-empty">ไม่พบบริษัท</p>`;
  return rows.map(c => {
    const m = v2FiscalYearEnd(c.company_id), on = V2_DESKTOP.matches && String(c.company_id) === String(selected);
    return `<button type="button" class="cp-item ${on ? "on" : ""}" ${on ? 'aria-current="true"' : ""} data-open="${e(c.company_id)}">
      <strong>${e(getCompanyName(c))}</strong>
      ${m !== 12 ? `<span class="cp-tag gold">ปิด ${THAI_MONTHS_SHORT[m - 1]}</span>` : ""}${vatTag(c.company_id)}
    </button>`;
  }).join("");
}

const chips = () => FILTERS.map(([k, label, test]) =>
  `<button type="button" class="cp-chip ${filter === k ? "on" : ""}" aria-pressed="${filter === k}" data-filter="${k}">${label} ${companies.filter(c => test(c.company_id)).length}</button>`).join("");

const listCard = () => `
  <section class="dk-card cp-list">
    <input class="v2-search" type="search" id="companySearch" placeholder="ค้นหาชื่อ รหัส หรือเลขผู้เสียภาษี" aria-label="ค้นหาบริษัท" value="${e(query)}">
    <div class="cp-chips" id="companyChips">${chips()}</div>
    <div class="cp-items" id="companyItems">${listBody()}</div>
  </section>`;

const row = (label, value, side = "") =>
  `<div class="cp-row"><span>${label}</span><div>${value}</div>${side}</div>`;
const none = `<em>ยังไม่ได้กรอก</em>`;

/** ค่าจากชีต: มีค่า = ปุ่มคัดลอก, ไม่มี = บอกให้เติมในชีต */
const sheetRow = (label, value) => value
  ? row(label, e(value), `<button type="button" class="cp-act" data-copy="${e(value)}" aria-label="คัดลอก${label}">คัดลอก</button>`)
  : row(label, `<em>ยังไม่มี เติมได้ในชีต แท็บ บริษัท</em>`);

/** ค่าที่กรอกในแอป */
const appRow = (label, html, field) => html
  ? row(label, html)
  : row(label, none, `<button type="button" class="cp-act" data-edit="${field}" aria-label="เพิ่ม${label}">+ เพิ่ม</button>`);

function phoneHTML(text) {
  if (!text) return "";
  const digits = text.replace(/[\s-]/g, "");
  return /^\+?\d{9,12}$/.test(digits) ? `<a href="tel:${digits}">${e(text)}</a>` : e(text);
}
const emailHTML = text => !text ? "" : /^[^\s@]+@[^\s@]+$/.test(text) ? `<a href="mailto:${e(text)}">${e(text)}</a>` : e(text);

function docText(c) {
  return [c.full_name || getCompanyName(c), c.address,
    [c.tax_id && "เลขประจำตัวผู้เสียภาษี " + c.tax_id, branchText(c)].filter(Boolean).join(" ")].filter(Boolean).join("\n");
}

function periodCard(id) {
  const list = v2PeriodTasks().filter(t => String(t.company_id) === String(id)), s = v2Stats(list), tax = getTaxMonth();
  const open = list.filter(t => !["เสร็จแล้ว", "ไม่เกี่ยวข้อง"].includes(statusLevel(t.status)))
    .sort((a, b) => taskTypeOrder(a.task_type) - taskTypeOrder(b.task_type));
  return `<section class="dk-card cp-wide">
    <h2>งวด ${THAI_MONTHS_SHORT[tax.month - 1]} ${String(tax.year).slice(2)}<button type="button" class="cp-btn" data-tasks="${e(id)}">เปิดงาน</button></h2>
    ${s.required ? `<div class="cp-now"><b>${s.pct}%</b><span class="cp-bar"><i style="width:${s.pct}%"></i></span><span>เสร็จ ${s.done} จาก ${s.required}</span></div>
    <div class="cp-open">${open.map(t => `<span class="${V2_LEVEL_CLASS[statusLevel(t.status)] || "todo"}">${e(t.task_type)} <small>${e(t.status)}</small></span>`).join("") || "ปิดงานครบแล้ว"}</div>`
    : `<p class="cp-quiet">ไม่มีงานของบริษัทนี้ในงวดนี้</p>`}
  </section>`;
}

/** ผลตรวจงบล่าสุดของเครื่องนี้ (จำนวนอย่างเดียว) */
function auditCard(id) {
  const b = window.AccAudit?.brief(id);
  return `<section class="dk-card">
    <h2>ปิดงบการเงิน<button type="button" class="cp-btn" data-audit="${e(String(id))}">เปิดตรวจงบ</button></h2>
    ${b ? row("รอบบัญชี", e(b.label)) + row("ไม่ตรง", `${b.bad} บัญชี`) + row("ต้องตรวจเพิ่ม", `${b.ask} บัญชี`) + row("รอเอกสาร", `${b.miss} บัญชี`) : `<p class="cp-quiet">ยังไม่มีผลตรวจในเครื่องนี้</p>`}
  </section>`;
}

function detail(id) {
  const c = byId(id);
  if (!c) return `<p class="v2-empty">เลือกบริษัทเพื่อดูข้อมูล</p>`;
  const p = profileOf(id), vat = vatOf(id), forms = formsOf(id), type = legalType(c), fye = v2FiscalYearEnd(id);
  const lastDay = new Date(2001, fye, 0).getDate();   // ปีที่ ก.พ. มี 28 วัน
  const registered = p.registered_on || c.start_date;
  const vatHTML = vat.on === null ? "" : (vat.on ? "จดทะเบียนแล้ว" : "ไม่ได้จด") + (vat.guessed ? ` <small>ดูจากงาน ภ.พ.30</small>` : "");
  return `
    <header class="cp-head">
      <h1>${e(getCompanyName(c))}</h1>
      ${vatTag(id)}${type ? `<span class="cp-tag gold">${type}</span>` : ""}<span class="cp-tag">${e(getCompanyCode(c))}</span>
      <button type="button" class="cp-btn plain" data-edit="">แก้ไขข้อมูล</button>
    </header>
    ${loadFailed ? `<p class="cp-warn">โหลดข้อมูลที่กรอกในแอปไม่สำเร็จ จึงยังแก้ไขไม่ได้ ลองเปิดแอปใหม่</p>` : ""}
    <div class="cp-cards">
      ${periodCard(id)}
      <section class="dk-card">
        <h2>ข้อมูลออกเอกสาร<button type="button" class="cp-btn" data-copy="${e(docText(c))}">คัดลอกทั้งหมด</button></h2>
        ${sheetRow("ชื่อเต็ม", c.full_name)}${sheetRow("เลขผู้เสียภาษี", c.tax_id)}${sheetRow("สาขา", branchText(c))}${sheetRow("ที่อยู่", c.address)}
      </section>
      <section class="dk-card">
        <h2>ภาษี</h2>
        ${appRow("VAT", vatHTML, "vat_registered")}
        ${vat.on === false ? "" : appRow("วันที่จด VAT", thaiDate(p.vat_date), "vat_date")}
        ${row("แบบที่ยื่น", forms.files.length ? `<div class="cp-forms">${forms.files.map(t => `<span>${e(t)} <small>วันที่ ${v2DueDay(t)}</small></span>`).join("")}</div>` : `<em>ยังไม่มีงานที่ลงสถานะ</em>`)}
        ${forms.skips.length ? row("ไม่ต้องยื่น", `<small>${e(forms.skips.join(", "))}</small>`) : ""}
      </section>
      <section class="dk-card">
        <h2>กิจการและรอบบัญชี</h2>
        ${appRow("ประเภทกิจการ", e(p.business_type || ""), "business_type")}
        ${appRow("วันจดทะเบียน", thaiDate(registered), "registered_on")}
        ${row("ปิดรอบบัญชี", `${lastDay} ${THAI_MONTHS[fye - 1]}`)}
        ${["ภ.ง.ด.50", "ภ.ง.ด.51"].map(t => { const due = nextFiling(id, t); return due ? row(t + " ถัดไป", due) : ""; }).join("")}
      </section>
      ${auditCard(id)}
      <div class="cp-stack">
        <section class="dk-card">
          <h2>ผู้ติดต่อ</h2>
          ${appRow("ชื่อผู้ติดต่อ", e(p.contact_name || ""), "contact_name")}${appRow("โทร / LINE", phoneHTML(p.contact_phone), "contact_phone")}${appRow("อีเมล", emailHTML(p.contact_email), "contact_email")}
        </section>
        <section class="dk-card">
          <h2>โน้ต${p.note ? "" : `<button type="button" class="cp-act" data-edit="note" aria-label="เพิ่มโน้ต">+ เพิ่ม</button>`}</h2>
          ${p.note ? `<p class="cp-note">${e(p.note)}</p>` : `<p class="cp-quiet">ยังไม่มีโน้ต</p>`}
        </section>
      </div>
    </div>`;
}

function draw() {
  currentPage = "companies";
  setHash("companies");
  const desktop = V2_DESKTOP.matches;
  if (desktop && !byId(selected)) selected = companies[0]?.company_id ?? null;
  const single = !desktop && detailOnly && byId(selected);
  const id = selected, only = !!single;
  v2Here = { label: only ? shortName(id) : "บริษัท", restore: () => { setActive("companies"); selected = id; detailOnly = only; draw(); } };
  v2MonthSwitcher();
  const title = `<div class="cp-title"><h1>บริษัท</h1><p>ทั้งหมด ${formatNumber(companies.length)} บริษัท</p></div>`;
  pageContent.innerHTML = `<div class="cp">${
    desktop ? `${title}<div class="cp-grid">${listCard()}<div id="companyDetail">${detail(id)}</div></div>`
    : single ? `<button type="button" class="v2-back" data-back>‹ บริษัท</button><div id="companyDetail">${detail(id)}</div>`
    : title + listCard()}</div>`;
  const root = pageContent.firstElementChild;
  root.addEventListener("click", onClick);
  root.querySelector("#companySearch")?.addEventListener("input", ev => { query = ev.target.value; refreshList(); });
}

function refreshList() {
  const items = document.getElementById("companyItems"), bar = document.getElementById("companyChips");
  if (items) items.innerHTML = listBody();
  if (bar) bar.innerHTML = chips();
}

function onClick(ev) {
  const b = ev.target.closest("button");
  if (!b) return;
  if (b.dataset.open !== undefined) open(b.dataset.open);
  else if (b.dataset.filter) { filter = b.dataset.filter; refreshList(); }
  else if (b.dataset.copy !== undefined) copy(b.dataset.copy);
  else if (b.dataset.tasks !== undefined) v2OpenCompany(b.dataset.tasks);
  else if (b.dataset.edit !== undefined) edit(selected, b.dataset.edit);
  else if (b.dataset.audit !== undefined) { navPush(); v2Stack = []; setActive("audit"); AccAudit.render(b.dataset.audit); }
  else if (b.dataset.back !== undefined) { detailOnly = false; v2Back(); }
}

function open(id) {
  if (V2_DESKTOP.matches) {
    selected = id;
    refreshList();
    document.getElementById("companyDetail").innerHTML = detail(id);
    v2Here = { label: "บริษัท", restore: () => { setActive("companies"); selected = id; detailOnly = false; draw(); } };
    return;
  }
  v2PushHere();
  selected = id; detailOnly = true;
  draw();
  window.scrollTo(0, 0);
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); showToast("คัดลอกแล้ว"); }
  catch { showToast("คัดลอกไม่สำเร็จ ลองกดค้างที่ข้อความแทน"); }
}

/* ---------- แก้ไข ---------- */

function edit(id, focus) {
  if (loadFailed) return showToast("ยังแก้ไขไม่ได้ เพราะโหลดข้อมูลเดิมไม่สำเร็จ ลองเปิดแอปใหม่");
  const p = profileOf(id), guess = vatOf(id);
  const text = (k, label, extra = "") => `<label>${label}<input name="${k}" value="${e(p[k] ?? "")}" autocomplete="off" ${extra}></label>`;
  const date = (k, label) => `<label>${label}<input type="date" name="${k}" value="${e(p[k] ?? "")}"><small data-hint="${k}">${thaiDate(p[k])}</small></label>`;
  const d = document.createElement("dialog");
  d.className = "cp-dlg";
  d.innerHTML = `<form novalidate>
    <h2>${e(shortName(id))}</h2>
    <div class="cp-fields">
      <label>VAT<select name="vat_registered">
        <option value="">ยังไม่ระบุ${guess.guessed ? ` (จาก ภ.พ.30: ${guess.on ? "จด" : "ไม่จด"})` : ""}</option>
        <option value="true" ${p.vat_registered === true ? "selected" : ""}>จด VAT</option>
        <option value="false" ${p.vat_registered === false ? "selected" : ""}>ไม่จด VAT</option></select></label>
      ${date("vat_date", "วันที่จด VAT")}
      ${text("business_type", "ประเภทกิจการ", 'maxlength="300"')}
      ${date("registered_on", "วันจดทะเบียน")}
      ${text("contact_name", "ชื่อผู้ติดต่อ", 'maxlength="200"')}
      ${text("contact_phone", "โทร / LINE", 'maxlength="200"')}
      ${text("contact_email", "อีเมล", 'maxlength="200" inputmode="email"')}
      <label class="wide">โน้ต<textarea name="note" rows="4" maxlength="4000">${e(p.note ?? "")}</textarea></label>
    </div>
    <p class="cp-quiet">ชื่อ เลขภาษี ที่อยู่ และรอบบัญชี แก้ในชีต แท็บ บริษัท</p>
    <p class="cp-warn" role="alert" hidden></p>
    <div class="cp-foot"><button type="button" class="cp-btn plain" data-cancel>ยกเลิก</button><button type="submit" class="cp-btn save">บันทึก</button></div>
  </form>`;
  const form = d.querySelector("form"), warn = d.querySelector(".cp-warn"), save = d.querySelector(".save");
  const read = () => {
    const out = {};
    FIELDS.forEach(k => {
      const v = form.elements[k].value.trim();
      out[k] = k === "vat_registered" ? (v === "" ? null : v === "true") : isDate(k) ? toCE(v) : v || null;
    });
    return out;
  };
  // ส่งเฉพาะช่องที่แก้ อีกเครื่องแก้ช่องอื่นไว้จะไม่ถูกทับ
  const changes = () => Object.fromEntries(Object.entries(read()).filter(([k, v]) => v !== (p[k] ?? null)));
  form.addEventListener("input", ev => {
    const hint = d.querySelector(`[data-hint="${ev.target.name}"]`);
    if (hint) hint.textContent = thaiDate(toCE(ev.target.value));
  });
  const close = () => { if (!save.disabled && (!Object.keys(changes()).length || confirm("ปิดโดยไม่บันทึกที่แก้ไว้?"))) d.close(); };
  d.querySelector("[data-cancel]").addEventListener("click", close);
  d.addEventListener("cancel", ev => { ev.preventDefault(); close(); });
  d.addEventListener("close", () => d.remove());
  form.addEventListener("submit", async ev => {
    ev.preventDefault();
    if (save.disabled) return;
    warn.hidden = true;
    const bad = [...form.querySelectorAll('input[type="date"]')].find(i => i.validity.badInput);
    if (bad) { warn.textContent = "กรอกวันที่ให้ครบทั้งวัน เดือน และปี"; warn.hidden = false; bad.focus(); return; }
    const diff = changes();
    if (!Object.keys(diff).length) return d.close();
    save.disabled = true; save.textContent = "กำลังบันทึก";
    try {
      const { data, error } = await sbClient.from(TABLE)
        .upsert({ company_id: id, ...diff, updated_at: new Date().toISOString() }, { onConflict: "user_id,company_id" })
        .select("company_id," + FIELDS.join(","));
      if (error) throw error;
      // ต้องได้แถวที่บันทึกจริงกลับมา ไม่อย่างนั้นถือว่าไม่สำเร็จ
      if (!data || data.length !== 1) throw new Error("ฐานข้อมูลไม่ได้รับการแก้ไข ลองเข้าสู่ระบบใหม่");
      profiles.set(String(id), data[0]);
      d.close();
      updateNavigationCounts();
      if (currentPage === "companies") draw();
      showToast("บันทึกแล้ว");
    } catch (err) {
      console.error("Save company profile error:", err);
      warn.textContent = "บันทึกไม่สำเร็จ: " + (err.message || "ลองอีกครั้ง"); warn.hidden = false;
      save.disabled = false; save.textContent = "บันทึก";
    }
  });
  document.body.append(d);
  d.showModal();
  if (focus) form.elements[focus]?.focus();
}
const isDate = k => k === "vat_date" || k === "registered_on";
/** ช่องวันที่ใช้ปี ค.ศ. ถ้าพิมพ์ปี พ.ศ. มา แปลงให้ */
function toCE(v) {
  const m = String(v || "").match(/^(\d{4})(-\d{2}-\d{2})$/);
  if (!m) return null;
  return (Number(m[1]) > 2400 ? Number(m[1]) - 543 : m[1]) + m[2];
}

return {
  load,
  render() { detailOnly = false; draw(); },
  redraw: draw,
  registeredOn: id => profileOf(id).registered_on || null
};
})();
