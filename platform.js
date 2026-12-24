/* =========================================================
   ACC TRACKER - หน้า "แพลตฟอร์ม"
   - อ่านรายงานรายวันของ GrabFood (PDF) แล้วสรุปเป็นภาษีขายและภาษีซื้อ (ค่าธรรมเนียม) รายเดือน
   - อ่านไฟล์คำสั่งซื้อ Shopee (Excel) แล้วสรุปรายได้และลดหนี้รายวัน ส่วนคำนวณอยู่ใน shopee-core.js เก็บเฉพาะยอดรายวัน
   - อ่านใบกำกับภาษี Shopee และใบเสร็จ SPX (PDF) เป็นภาษีซื้อและค่าใช้จ่าย ตัวอ่านอยู่ใน shopee-bills.js
   - อ่านใบกำกับภาษีของ Grab (PDF) เป็นค่าบริการและค่าโฆษณา ตัวอ่านอยู่ใน grab-bills.js มีใบแล้วใช้ยอดในใบแทนยอดประมาณของวันนั้น
   - ใช้รายชื่อบริษัทและงานจาก app.js แบบอ่านอย่างเดียว ไม่แก้ข้อมูลเดิม
   - หัวรายงาน (ชื่อเต็ม เลขภาษี สาขา ที่อยู่) มาจากแท็บ บริษัท ในชีต ช่องไหนชีตว่างจึงใช้ค่าที่พิมพ์ในหน้านี้
   - ข้อมูลที่อ่านได้เก็บใน IndexedDB แยกตามบัญชีที่ล็อกอิน และซิงก์กับ Supabase ผ่าน cloud.js ไม่เก็บตัวไฟล์
   - app.js เรียกผ่าน AccPlatform.render() จุดเดียว
   ========================================================= */
(function () {
"use strict";

/* ---------- เครื่องมือ ---------- */
const $ = id => document.getElementById(id);
const esc = escapeHTML;
const r2 = n => Math.round((n + Number.EPSILON * Math.sign(n)) * 100) / 100 || 0;
const f = n => (Math.abs(n) < .005 ? 0 : n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const z = n => Math.abs(n) < .005 ? "–" : f(n);
const sum = (a, k) => r2(a.reduce((s, x) => s + (typeof k === "function" ? k(x) : x[k] || 0), 0));
const p2 = n => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const perName = p => `${THAI_MONTHS[+p.slice(5) - 1]} ${+p.slice(0, 4) + 543}`;
const dayName = d => `${+d.slice(8)} ${THAI_MONTHS[+d.slice(5, 7) - 1]} ${+d.slice(0, 4) + 543}`;
const dmy = d => d.split("-").reverse().join("/");
const num = v => { const s = String(v ?? "").replace(/[,\s฿]/g, ""); return s === "" ? 0 : /^-?\d+(\.\d+)?$/.test(s) ? parseFloat(s) : null; };
const isoDate = (y, m, d) => { y = +y; if (y > 2400) y -= 543; const t = new Date(y, m - 1, d); return t.getMonth() === m - 1 && +d > 0 ? `${y}-${p2(m)}-${p2(d)}` : ""; };
const taxOK = t => /^\d{13}$/.test(t || "") && (11 - [...t].slice(0, 12).reduce((s, d, i) => s + d * (13 - i), 0) % 11) % 10 === +t[12];
const branch = b => !b ? "" : b === "00000" ? "สำนักงานใหญ่" : "สาขาที่ " + b;

/* ---------- เก็บข้อมูลในเครื่อง ---------- */
let idb = null, opened = null, ready = null; // ready = โหลดครั้งแรกเสร็จ
function openDB() {
  return opened = opened || new Promise(ok => {
    try {
      const q = indexedDB.open("acc-platform-" + (currentUser?.id || "local"), 1);
      q.onupgradeneeded = () => q.result.createObjectStore("kv");
      q.onsuccess = () => { idb = q.result; ok(); };
      q.onerror = q.onblocked = () => ok();
    } catch (e) { ok(); }
  });
}
let doc = null, cloudText = "", cloudBad = false; // doc = ตัวเก็บและซิงก์จาก cloud.js
async function kv(m, ...a) {
  if (!idb) return;
  if (m === "get") return doc.get(a[0]);
  if (!await doc.put(a[1], a[0])) showToast("บันทึกในเครื่องไม่สำเร็จ พื้นที่อาจเต็ม");
}
const shared = m => ({ shop: m.shop || {}, spShop: m.spShop || {} }); // ส่วนของ meta ที่ใช้ร่วมกันทุกเครื่อง
const openDoc = () => AccCloud.open({
  page: "platform", uid: String(currentUser?.id || "local"), idb,
  pack: (k, d) => k === "meta" ? shared(d) : d,
  unpack: (k, r, d) => k === "meta" ? { ...d, ...shared(r) } : r,
  merge: (k, r, d) => k === "meta" ? { shop: { ...r.shop, ...d.shop }, spShop: { ...r.spShop, ...d.spShop } } : null,
  blank: (k, d) => k === "meta" ? !Object.keys(d.shop).length && !Object.keys(d.spShop).length : JSON.stringify({ ...blank(), ...d }) === JSON.stringify(blank()),
  name: k => `แพลตฟอร์ม ${coName(k.slice(3)) || k.slice(3)}`,
  sum: d => `ยอดรายวัน ${(d.grab?.length || 0) + (d.sp?.length || 0)} แถว เอกสารค่าใช้จ่าย ${(d.bill?.length || 0) + (d.gb?.length || 0)} ใบ`,
  active: () => !!here(),
  status: (t, bad) => { cloudText = t; cloudBad = bad; const b = $("pfCloud"); if (b) { b.textContent = t; b.classList.toggle("pf-bad", bad); } },
  changed: async keys => {
    if (keys.includes("meta")) { const was = JSON.stringify(shared(meta)); await doc.reload("meta", () => JSON.stringify(shared(meta)) === was, d => Object.assign(meta, shared(d))); }
    if (!keys.includes("co:" + S.co) || dlg?.open) return;
    const id = S.co, was = D, text = JSON.stringify(D);
    await doc.reload("co:" + id, () => S.co === id && D === was && !dlg?.open && JSON.stringify(D) === text, d => { setD(id, d); if (!shopsOf().includes(S.shop)) S.shop = ""; draw(); });
  }
});
const blank = () => ({ grab: [], sp: [], spInfo: {}, bill: [], gb: [], inv: {}, head: { tax: "", br: "", addr: "", vat: "" } });
let meta = { shop: {}, spShop: {}, co: "", ch: "all", side: "s" }, S = { co: "", per: "", side: "s", ch: "all", shop: "" }, D = blank(), queue = [], notes = [], busy = false, seq = 0;
const save = () => Promise.all([kv("put", D, "co:" + S.co), saveMeta()]);
const saveMeta = () => { Object.assign(meta, { co: S.co, ch: S.ch, side: S.side }); return kv("put", meta, "meta"); };
async function loadCompany(id) { S.co = id; S.shop = ""; setD(id, await kv("get", "co:" + id)); }
function setD(id, d) { const b = blank(); D = d ? { ...b, ...d, head: { ...b.head, ...d.head } } : b; if (d) doc.seen("co:" + id, D); }

/* ---------- อ่าน PDF ของ GrabFood ---------- */
// ไลบรารีโหลดเฉพาะตอนใช้ ระบุเวอร์ชันและตรวจลายเซ็นไฟล์ทุกครั้ง
const LIBS = {
  pdf: ["https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js", "sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e"],
  worker: ["https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js", "sha384-SnzOobpRMLXZ52iJvZm/C0fYw0OQemTXzTjIsdsfMcrCtCEe9qgzxTd3RSklO5x2"],
  excel: ["https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js", "sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz"]
};
const loading = {};
const lib = k => loading[k] = loading[k] || new Promise((ok, no) => {
  const s = document.createElement("script"); [s.src, s.integrity] = LIBS[k]; s.crossOrigin = "anonymous";
  s.onload = ok; s.onerror = () => { delete loading[k]; s.remove(); no(new Error("โหลดตัวอ่านไฟล์ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่")); };
  document.head.append(s);
});
// ฟอนต์ไทยบางตัวเก็บสระและวรรณยุกต์เป็นรหัสพิเศษ แปลงกลับเป็นอักษรปกติ
const PUA = "ฐ\u0E34\u0E35\u0E36\u0E37\u0E48\u0E49\u0E4A\u0E4B\u0E4C\u0E48\u0E49\u0E4A\u0E4B\u0E4Cญ\u0E31\u0E4D\u0E47\u0E48\u0E49\u0E4A\u0E4B\u0E4C\u0E38\u0E39\u0E3A";
const clean = s => String(s ?? "").replace(/[\uF700-\uF71A]/g, c => PUA[c.charCodeAt(0) - 0xF700]).replace(/[\x00-\x1F\x7F\u200B-\u200D\uFEFF]/g, "").replace(/[\u00A0\s]+/g, " ").trim();

async function pdfLines(file) {
  await lib("pdf"); await lib("worker");
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise, out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const it = (await (await doc.getPage(p)).getTextContent()).items
      .map(i => ({ s: clean(i.str), x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || 8 })).filter(i => i.s).sort((a, b) => b.y - a.y);
    const rows = [];
    for (const i of it) { const r = rows[rows.length - 1]; r && Math.abs(r.y - i.y) <= Math.max(2, i.h * .35) ? r.a.push(i) : rows.push({ y: i.y, a: [i] }); }
    for (const r of rows) {
      r.a.sort((a, b) => a.x - b.x); let t = "", end = null;
      for (const i of r.a) { const gap = end === null ? 0 : i.x - end; t += (end !== null && gap > i.h * .22 ? (gap > i.h * 4 ? "\t" : " ") : "") + i.s; end = Math.max(end ?? -1e9, i.x + i.w); }
      out.push(t.trim());
    }
  }
  await doc.destroy();
  return out;
}

const NUM = ["gross", "vat", "service", "promo", "comm", "mkt", "deliv", "ads", "net", "owed"];
const COLS = ["ยอดรายการ", "", "ค่าบริการ", "โปรโมชัน", "คอมมิช", "การตลาด", "จัดส่ง", "โฆษณา", "รายรับทั้งหมด", "ค้างชำระ"];
const bone = s => s.replace(/[^ก-ฮ]/g, ""), MB = THAI_MONTHS.map(bone), EN = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const val = t => /^[-–−]$/.test(t) ? 0 : /^[-–−]?\(?[\d,]+\.\d{2}\)?$/.test(t) ? parseFloat(t.replace(/[–−]/, "-").replace(/[,()]/g, "")) || 0 : null;
function lineDate(l) {
  l = l.replace(/^(\D{0,3}[0-3])\s(?=\d\D)/, "$1").replace(/((?:20|25))\s?(\d)\s?(\d)(?!\d)/, "$1$2$3");
  const m = l.match(/^\D{0,3}(\d{1,2})\s*(\D{3,30}?)\s*((?:20|25)\d\d)(?!\d)/); if (!m) return "";
  let k = MB.indexOf(bone(m[2])); if (k < 0) k = EN.indexOf(m[2].trim().slice(0, 3).toLowerCase());
  return k < 0 ? "" : isoDate(m[3], k + 1, +m[1]);
}
/** คืน [] ถ้าไม่ใช่รายงานธุรกิจรายวันของ GrabFood */
function parseGrab(L, name) {
  if (!L.some(l => /grab/i.test(l)) || !L.some(l => bone(l).includes(bone("คอมมิช")))) return [];
  // บางวัน Grab อาจไม่แสดงบางคอลัมน์ จึงดูหัวตารางว่ามีคอลัมน์ไหนบ้าง
  const nums = L.map((l, i) => {
    const v = l.split(/\s+/).map(val); if (v.length < 5 || v.length > 10 || v.some(x => x === null)) return null; if (v.length === 10) return v;
    const h = bone(L.slice(Math.max(0, i - 3), i).join("")), has = COLS.map(c => c === "" || h.includes(bone(c)));
    if (has.filter(Boolean).length !== v.length) return null; let k = 0; return has.map(x => x ? v[k++] : 0);
  });
  let from = 0;
  const heads = nums.flatMap((v, i) => v ? [i] : []).map(i => { let h = -1, d = ""; for (let j = i; j >= from; j--) if (d = lineDate(L[j])) { h = j; break; } from = i + 1; return { i, h, d }; });
  return heads.map((H, n) => {
    const o = { file: name }; NUM.forEach((k, j) => o[k] = nums[H.i][j]);
    const nx = heads[n + 1], stop = nx ? (nx.h < 0 ? nx.i : nx.h) : L.length; let c = 0, s = 0, av = 0, as = 0;
    for (let j = H.i + 1; j < stop; j++) {
      const m = L[j].match(/\bG[A-Z]?-\w+\s+(\S+)/); if (m) { const v = val(m[1]); if (v !== null) { c++; s += v; } }
      const q = L[j].split(/\s+/).slice(-3).map(val); if (q.length === 3 && q.every(x => x !== null && x < 0) && Math.abs(q[0] + q[1] - q[2]) < .02) { av += q[1]; as += q[2]; }
    }
    o.adsVat = as && Math.abs(as - o.ads) < .02 ? r2(av) : null; o.orders = c; o.ordSum = r2(s); o.date = H.d;
    if (!o.date) { const m = name.match(/(20\d\d)-(\d\d)-(\d\d)/); o.date = m ? isoDate(m[1], +m[2], +m[3]) : ""; }
    const nm = H.h >= 0 ? L.slice(H.h + 1, H.i).map(l => l.split("\t")[0].trim()).find(l => l && !/^\+?[\d\s-]+$/.test(l) && !/^Grab/i.test(l)) : "";
    o.shop = nm || "ไม่ทราบชื่อร้าน"; return o;
  });
}

/* ---------- คำนวณ ---------- */
const sales = o => r2(o.gross + o.vat + o.service + o.promo);
const issue = o => {
  const d = r2(sales(o) + o.comm + o.mkt + o.deliv + o.ads - o.net);
  return Math.abs(d) > .05 ? "เงินโอนไม่ตรง " + f(d) : o.ordSum !== null && Math.abs(o.ordSum - o.gross) > .05 ? "ออเดอร์รวมได้ " + f(o.ordSum) : "";
};
/** ถอด VAT รายวันโดยปัดเศษให้ผลรวมทุกวันเท่ากับยอดทั้งเดือนพอดี */
function split(rows, vat) {
  let cum = 0, prev = 0;
  return rows.map(o => { const n = sales(o); cum = r2(cum + n); const b = vat ? r2(cum / 1.07) : cum, base = r2(b - prev); prev = b; return { o, n, base, vat: r2(n - base) }; });
}
const FEES = [["comm", "ค่าคอมมิชชัน"], ["mkt", "ค่าธรรมเนียมการตลาด"], ["ads", "ค่าโฆษณา"]];
/** ใบกำกับ Grab ตัดยอดประมาณของวันและชนิดเดียวกันออก ใบที่ยอดน้อยกว่ารายงานเหลือส่วนที่ยังไม่มีใบไว้ */
function realFees(rows, gb) {
  const E = { svc: o => -(o.comm + o.mkt), ads: o => -o.ads }, left = {}, off = new Set(); let owe = 0;
  for (const day of new Set(gb.map(o => o.used))) {
    const rep = rows.filter(o => o.date === day); left[day] = {};
    for (const k in E) {
      const mine = gb.filter(o => o.used === day && o.kind === k); if (!mine.length) continue;
      const got = sum(mine, "total"), est = sum(rep, E[k]);
      if (!rep.length) owe = r2(owe + got); else if (Math.abs(est - got) > 1) off.add(day);
      left[day][k] = est - got > 1 ? (est - got) / est : 0;
    }
  }
  return { owe, off: [...off].sort(), rows: rows.map(o => { const l = left[o.date]; if (!l) return o; const a = l.svc ?? 1, b = l.ads ?? 1; return { ...o, comm: o.comm * a, mkt: o.mkt * a, ads: o.ads * b, adsVat: o.adsVat == null ? null : o.adsVat * b }; }) };
}
function calc(rows, vat, inv, gb = []) {
  const real = realFees(rows, gb), t = { rows, days: split(rows, vat), orders: rows.reduce((s, o) => s + (o.orders || 0), 0) };
  NUM.forEach(k => t[k] = sum(rows, k));
  t.sales = sum(t.days, "n"); t.base = sum(t.days, "base"); t.out = sum(t.days, "vat");
  t.fees = FEES.map(([k, name]) => {
    const g = r2(-sum(real.rows, k));
    const b = !vat ? g : k === "ads" ? r2(real.rows.reduce((s, o) => s + (o.adsVat != null ? -(o.ads - o.adsVat) : -o.ads / 1.07), 0)) : r2(g / 1.07);
    return { k, name, g, b, v: r2(g - b), no: (inv[k] || {}).no || "" };
  }).filter(x => x.g);
  if (t.deliv) t.fees.push({ k: "deliv", name: "ส่วนลดค่าจัดส่งโดยร้าน", g: r2(-t.deliv), b: r2(-t.deliv), v: 0, no: "", plain: 1 });
  t.fees.unshift(...Object.entries(GrabBills.KIND).map(([k, d]) => { const x = GrabBills.total(gb.filter(o => o.kind === k)); return { k, name: d.name, g: x.total, b: vat ? x.base : x.total, v: vat ? x.vat : 0, no: x.n ? `ใบกำกับภาษี ${x.n} ใบ` : "", real: 1 }; }).filter(x => x.no));
  t.owe = real.owe; t.off = real.off;
  t.fee = sum(t.fees, "g"); t.feeBase = sum(t.fees, "b"); t.inn = sum(t.fees, "v"); t.innOk = sum(t.fees.filter(x => x.no), "v");
  t.diff = r2(t.sales - t.fee + t.owe - t.net);
  t.j = [["ลูกหนี้ Grab", t.net], ...t.fees.map(x => [x.name, x.b]), ["ภาษีซื้อ (มีใบกำกับแล้ว)", t.innOk], ["ภาษีซื้อยังไม่ถึงกำหนด", r2(t.inn - t.innOk)], ["ส่วนต่างที่ต้องตรวจ", t.diff], ["ค้างจ่าย Grab (วันที่ยังไม่มีรายงาน)", -t.owe], ["รายได้จากการขาย", -t.base], ["ภาษีขาย", -t.out]]
    .filter(x => Math.abs(x[1]) >= .005).map(([n, v]) => [n, v > 0 ? v : 0, v < 0 ? -v : 0]);
  return t;
}
function missing(rows, per) {
  const [y, m] = per.split("-").map(Number), t = today().split("-").map(Number);
  const last = y === t[0] && m === t[1] ? t[2] - 1 : per > today().slice(0, 7) ? 0 : new Date(y, m, 0).getDate();
  const have = new Set(rows.map(o => +o.date.slice(8))), g = [];
  for (let d = 1; d <= last; d++) if (!have.has(d)) { const l = g[g.length - 1]; l && l[1] === d - 1 ? l[1] = d : g.push([d, d]); }
  return g.map(([a, b]) => a === b ? a : a + "-" + b).join(", ");
}
/** สถานะ VAT: ที่ตั้งเองมาก่อน ไม่ได้ตั้งให้ดูจากงาน ภ.พ.30 ของบริษัท */
function vatOf() {
  if (D.head.vat) return { on: D.head.vat === "y", src: "set" };
  const t = tasks.filter(x => String(x.company_id) === S.co && String(x.task_type).includes("ภ.พ.30"));
  return !t.length ? { on: true, src: "none" } : { on: t.some(x => x.status !== "ไม่เกี่ยวข้อง"), src: "task" };
}
const shopsOf = () => [...new Set([...(S.ch === "sp" || S.side === "p" && D.gb.length ? [] : D.grab), ...(S.ch === "grab" ? [] : S.side === "p" ? D.bill : D.sp)].map(o => o.shop))].sort();
/* Shopee: D.sp เก็บยอดรายวันต่อร้าน D.spInfo["ร้าน|งวด"] เก็บข้อมูลไว้ตรวจว่าไฟล์ครบเดือน */
const SP = "Shopee", spRows = () => D.sp.filter(o => o.date.slice(0, 7) === S.per && (!S.shop || o.shop === S.shop));
function calcSp(vat) {
  const rows = spRows(), sale = ShopeeCore.table(rows, S.per, vat, ""), back = ShopeeCore.table(rows, S.per, vat, "r"), a = sale.total, b = back.total;
  return { rows, sale, back, shops: [...new Set(rows.map(o => o.shop))].sort(), net: r2(a.net - b.net), base: a.base - b.base, vat: a.vat - b.vat };
}
/* ค่าใช้จ่าย Shopee: D.bill เก็บเอกสารละแถว fee = ใบกำกับภาษี Shopee, ship = ใบเสร็จ SPX */
const billRows = () => ShopeeBills.sort(D.bill.filter(o => o.date.slice(0, 7) === S.per && (!S.shop || o.shop === S.shop)));
function calcBill(rows = billRows()) {
  const fee = rows.filter(o => o.kind === "vat"), ship = rows.filter(o => o.kind === "exp");
  return { rows, fee, ship, f: ShopeeBills.total(fee), s: ShopeeBills.total(ship), all: ShopeeBills.total(rows) };
}
/** วันที่ไม่มีเอกสาร แยกตามร้านและชนิดเอกสาร */
function billGaps(rows, per) {
  const out = [];
  for (const shop of [...new Set(rows.map(o => o.shop))]) for (const [k, n] of [["vat", "ใบกำกับภาษี Shopee"], ["exp", "ใบเสร็จ SPX"]]) {
    const r = rows.filter(o => o.shop === shop && o.kind === k), m = r.length && missing(r, per); if (m) out.push(`ร้าน ${shop} ไม่มี${n} วันที่ ${m} ตรวจว่าไฟล์ขาดหรือวันนั้นไม่มีเอกสาร`);
  }
  return out;
}
/* ใบกำกับ Grab: D.gb เก็บใบละแถว ออกให้ทั้งบริษัท ไม่มีชื่อร้าน จึงไม่ใช้ตอนกรองทีละร้าน */
const gbRows = () => S.shop ? [] : GrabBills.sort(D.gb.filter(o => o.date.slice(0, 7) === S.per));
const gbKinds = rows => Object.entries(GrabBills.KIND).map(([k, d]) => { const r = rows.filter(o => o.kind === k); return { k, ...d, rows: r, t: GrabBills.total(r) }; });
const gbGaps = (rows, per) => gbKinds(rows).flatMap(x => { const m = x.rows.length && missing(x.rows, per); return m ? [`ไม่มีใบกำกับ${x.name} Grab วันที่ ${m} ตรวจว่าไฟล์ขาดหรือวันนั้นไม่มีค่าใช้จ่าย`] : []; });
/** คำเตือนของร้านหนึ่งในงวดหนึ่ง ใช้ทั้งตอนก่อนนำเข้าและหลังนำเข้า */
const spWarn = (rows, info, per) => {
  const out = ShopeeCore.gaps(rows, info, per, today());
  if (info.other) out.push(`มี ${info.other} ออเดอร์ที่มีสถานะการคืนแบบอื่น ยังไม่นับเป็นลดหนี้`);
  if (rows.some(o => o.code)) out.push("มีโค้ดส่วนลดที่ผู้ขายจ่าย ระบบหักจากยอดเงินสุทธิออเดอร์ละครั้ง ตรวจยอดนี้กับ Shopee ก่อนใช้");
  return out;
};
const rowsOf = () => D.grab.filter(o => o.date.slice(0, 7) === S.per && (!S.shop || o.shop === S.shop)).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.shop < b.shop ? -1 : 1);
const coName = id => { const c = companies.find(x => String(x.company_id) === String(id)); return c ? getCompanyName(c) : ""; };
const coTax = id => String(companies.find(c => String(c.company_id) === String(id))?.tax_id ?? "").replace(/\D/g, "");
/** ข้อมูลบริษัทจากชีต (ผ่าน companies) */
function sheetHead() {
  const c = companies.find(x => String(x.company_id) === S.co) || {}, t = v => String(v ?? "").trim(), br = t(c.branch_no).replace(/\D/g, "");
  return { name: t(c.full_name), tax: t(c.tax_id).replace(/\D/g, ""), br: br && br.padStart(5, "0"), addr: t(c.address).replace(/\s+/g, " ") };
}
/** หัวรายงานที่ใช้จริง: ชีตมาก่อน ช่องที่ชีตว่างใช้ค่าที่พิมพ์ไว้ในเครื่อง */
function headOf() {
  const s = sheetHead(), h = D.head;
  return { name: s.name || coName(S.co), tax: s.tax || h.tax, br: s.br || h.br, addr: s.addr || h.addr };
}

/* ---------- แสดงผล ---------- */
const CH = [["all", "ทุกแพลตฟอร์ม"], ["grab", "GrabFood"], ["sp", "Shopee"]];
const opt = (v, t, s) => `<option value="${esc(v)}"${String(v) === String(s) ? " selected" : ""}>${esc(t)}</option>`;
const coOpts = sel => companies.map(c => opt(c.company_id, `${getCompanyName(c)}`, sel)).join("");
function periods() {
  const s = new Set([S.per, ...[...D.grab, ...D.sp, ...D.bill, ...D.gb].map(o => o.date.slice(0, 7))]), n = new Date();
  for (let i = 0; i < 18; i++) { const d = new Date(n.getFullYear(), n.getMonth() - i, 1); s.add(`${d.getFullYear()}-${p2(d.getMonth() + 1)}`); }
  return [...s].sort().reverse();
}
const here = () => currentPage === "platform" && $("pf");

function draw() {
  if (!here()) return;
  const vat = vatOf(), rows = rowsOf(), t = calc(rows, vat.on, D.inv[S.per] || {}, S.ch === "sp" ? [] : gbRows()), gb = S.ch === "grab" && S.side === "p" ? gbRows() : [], gt = GrabBills.total(gb), sale = S.side === "s", shops = shopsOf(), sp = calcSp(vat.on), onSp = S.ch === "sp", both = S.ch === "all" && sp.rows.length;
  const seen = new Set([...D.grab, ...D.sp, ...D.bill, ...D.gb].map(o => o.date.slice(0, 7))), bill = calcBill(S.ch === "grab" ? [] : undefined), bf = { fee: r2(bill.f.total + bill.s.total), vat: vat.on ? bill.f.vat : 0 };
  const fig = (a, v, on) => `<div class="v2-card pf-fig${on ? " on" : ""}"><span>${a}</span><b>${f(v)}</b></div>`;
  const inc = vat.on ? "รวม VAT" : "", x = both ? sp : { net: 0, vat: 0 }, canExport = onSp ? (sale ? sp : bill).rows.length : t.rows.length || (sale ? both : bill.rows.length || t.fees.length);
  const figs = onSp && !sale
    ? fig("ค่าธรรมเนียมก่อน VAT", bill.f.base) + fig("ภาษีซื้อ", bf.vat, 1) + fig("ค่าธรรมเนียมรวม VAT", bill.f.total) + fig("ค่าขนส่ง SPX", bill.s.total) + fig("หัก ณ ที่จ่าย", bill.all.wht)
    : gb.length ? gbKinds(gb).map(k => fig(k.name + "ก่อน VAT", k.t.base)).join("") + fig("ภาษีซื้อตามใบกำกับ", vat.on ? gt.vat : 0, 1) + fig("หัก ณ ที่จ่าย", gt.wht) + fig("ยอดรวมสุทธิ", gt.net)
    : onSp ? fig("รายได้" + inc, sp.sale.total.net) + fig("ภาษีขาย", sp.sale.total.vat, sale) + fig("ลดหนี้" + inc, sp.back.total.net) + fig("ภาษีขายที่ลด", sp.back.total.vat, sale) + fig("สุทธิหลังลดหนี้", sp.net)
    : fig("ยอดขาย" + inc, t.sales + x.net) + fig("ภาษีขาย", t.out + x.vat, sale) + fig("ค่าธรรมเนียม" + inc, t.fee + bf.fee) + fig("ภาษีซื้อ", t.inn + bf.vat, !sale) + fig("เงินโอนสุทธิ" + (both || bill.rows.length ? " GrabFood" : ""), t.net);
  $("pf").innerHTML = `
    <div class="v2-company-head"><h1>แพลตฟอร์ม</h1><span class="v2-muted">รายได้และค่าธรรมเนียมจากแพลตฟอร์ม</span><button class="pf-link pf-cloud${cloudBad ? " pf-bad" : ""}" id="pfCloud" title="กดเพื่อซิงก์กับฐานข้อมูลอีกครั้ง">${esc(cloudText)}</button></div>
    <div class="pf-bar">
      <label class="pf-co">บริษัท<select id="pfCo">${coOpts(S.co)}</select></label>
      <label class="pf-per">งวด<select id="pfPer">${periods().map(p => opt(p, perName(p) + (seen.has(p) ? " •" : ""), S.per)).join("")}</select></label>
      <button class="pf-btn main" id="pfXls"${canExport ? "" : " disabled"}>ส่งออกรายงาน${!sale ? (onSp ? "ค่าใช้จ่าย" : gb.length ? "ค่าบริการและค่าโฆษณา" : "ภาษีซื้อ") : onSp ? (sp.back.total.orders ? "รายได้และลดหนี้" : "รายได้") : "ภาษีขาย"}</button>
    </div>
    <div class="pf-side" role="group" aria-label="เลือกภาษีขายหรือภาษีซื้อ">
      <button data-pf-side="s" aria-pressed="${sale}"><b>ภาษีขาย</b><span>ยอดขายผ่านแพลตฟอร์ม</span></button>
      <button data-pf-side="p" aria-pressed="${!sale}"><b>ภาษีซื้อ</b><span>ค่าธรรมเนียมที่แพลตฟอร์มเก็บ</span></button>
    </div>
    <div class="pf-figs">${figs}</div>
    <label class="pf-drop" id="pfDrop"><input type="file" id="pfFile" accept=".pdf,.xlsx,.xls,.csv" multiple><span><b id="pfDropT">ลากไฟล์จากแพลตฟอร์มมาวาง หรือกดเพื่อเลือกไฟล์</b><small id="pfDropS">วางปนกันได้หลายไฟล์ ตอนนี้อ่านได้ PDF รายงานรายวันของ GrabFood และใบกำกับภาษี Grab, Excel คำสั่งซื้อของ Shopee และ PDF ใบกำกับภาษี Shopee กับใบเสร็จ SPX</small></span></label>
    <div id="pfQueue">${queue.map(card).join("")}${notes.map((n, i) => `<div class="pf-note bad"><span>${esc(n.msg)}</span>${n.shape ? `<button class="pf-link" data-pf-shape="${i}">คัดลอกรูปแบบไฟล์ (ปิดชื่อและตัวเลขแล้ว)</button>` : ""}<button class="pf-link" data-pf-note="${i}">ปิด</button></div>`).join("")}</div>
    <div class="pf-tabs">${CH.map(([k, n]) => `<button data-pf-ch="${k}" aria-pressed="${S.ch === k}">${n}</button>`).join("")}${shops.length > 1 ? `<select id="pfShop" aria-label="ร้าน">${opt("", "ทุกร้าน", S.shop)}${shops.map(s => opt(s, s, S.shop)).join("")}</select>` : ""}</div>
    ${onSp ? checks(t, vat, sp) : ""}
    ${onSp ? (sale ? spView(sp, vat.on) : billView(bill)) : sale ? saleView(t, vat.on, sp) : gb.length ? gbView(gb) + (t.fees.some(x => !x.real) ? buyView(t, vat.on, bill) : "") : buyView(t, vat.on, bill)}
    ${onSp ? "" : checks(t, vat, sp)}
    <div class="pf-foot v2-muted"><span>ยอดหน้านี้เก็บในฐานข้อมูล ล็อกอินบัญชีเดิมจากเครื่องไหนก็เห็น ไม่ส่งไปที่ ภ.พ.30 หรือ Google Sheet</span>
      <button class="pf-link" id="pfHead">ข้อมูลหัวรายงานและ VAT</button><button class="pf-link" id="pfBackup">สำรองเป็นไฟล์</button><label class="pf-link">เปิดไฟล์สำรอง<input type="file" id="pfRestore" accept=".json" hidden></label></div>`;
}
const empty = n => `<tr><td colspan="${n}" class="pf-empty">งวดนี้ยังไม่มีไฟล์ วาง PDF ด้านบนเพื่อเริ่ม</td></tr>`;
function spView(sp, vat) {
  const inc = vat ? "ยอดเงินสุทธิรวม VAT" : "ยอดเงินสุทธิ", cells = o => `<td>${o.orders ? o.orders.toLocaleString("en-US") : "–"}</td><td>${z(o.sale)}</td><td>${z(o.code)}</td><td>${z(o.ship)}</td><td>${z(o.net)}</td><td>${z(o.base)}</td><td>${z(o.vat)}</td>`;
  const tbl = (T, days, total, none, act = "") => `<section class="v2-card pf-card"><div class="pf-h"><h2>${T} Shopee ${perName(S.per)}</h2>${act}</div><div class="pf-scroll"><table><thead><tr><th>วันที่สั่งซื้อ</th><th>ออเดอร์</th><th>ราคาขายสุทธิ</th><th>โค้ดส่วนลดผู้ขาย</th><th>ค่าส่งที่ผู้ซื้อจ่าย</th><th>${inc}</th><th>มูลค่าสินค้า</th><th>VAT</th></tr></thead><tbody>${days.map(o => `<tr><th>${dayName(o.date)}</th>${cells(o)}</tr>`).join("") || `<tr><td colspan="8" class="pf-empty">${none}</td></tr>`}</tbody>${days.length ? `<tfoot><tr><th>รวม</th>${cells(total)}</tr></tfoot>` : ""}</table></div></section>`;
  if (!sp.rows.length) return tbl("รายได้", [], null, "งวดนี้ยังไม่มีไฟล์ วาง Excel คำสั่งซื้อของ Shopee ด้านบนเพื่อเริ่ม");
  return tbl("รายได้", sp.sale.days, sp.sale.total, "", '<button class="pf-link" id="pfSpDel">ลบข้อมูลงวดนี้</button>') + tbl("ลดหนี้", sp.back.days.filter(o => o.orders), sp.back.total, "งวดนี้ไม่มีออเดอร์ที่คืนเงินหรือคืนสินค้า");
}
function billView(b) {
  const many = new Set(b.rows.map(o => o.shop)).size > 1, cells = o => `<td>${z(o.base)}</td><td>${z(o.vat)}</td><td>${z(o.total)}</td><td>${z(o.wht)}</td>`;
  const tbl = (T, rows, t, none, act = "") => `<section class="v2-card pf-card"><div class="pf-h"><h2>${T} ${perName(S.per)}</h2>${act}</div><div class="pf-scroll"><table><thead><tr><th>วันที่</th><th>เลขที่เอกสาร</th><th>ก่อน VAT</th><th>VAT</th><th>ยอดรวม</th><th>หัก ณ ที่จ่าย</th><th>ตรวจยอด</th></tr></thead><tbody>${rows.map(o => { const e = ShopeeBills.issue(o); return `<tr><th title="${esc(o.file)}">${dayName(o.date)}${many ? `<small>${esc(o.shop)}</small>` : ""}</th><td>${esc(o.no)}</td>${cells(o)}<td class="${e ? "pf-bad" : "pf-ok"}">${esc(e || "ตรง")}</td></tr>`; }).join("") || `<tr><td colspan="7" class="pf-empty">${none}</td></tr>`}</tbody>${rows.length ? `<tfoot><tr><th>รวม</th><td>${t.n} ใบ</td>${cells(t)}<td></td></tr></tfoot>` : ""}</table></div></section>`;
  const none = n => `งวดนี้ยังไม่มี${n} วาง PDF ด้านบนได้ทั้งเดือนพร้อมกัน`;
  return tbl("ค่าธรรมเนียม Shopee", b.fee, b.f, none("ใบกำกับภาษี Shopee"), b.rows.length ? '<button class="pf-link" id="pfBillDel">ลบข้อมูลงวดนี้</button>' : "") + tbl("ค่าขนส่ง SPX", b.ship, b.s, none("ใบเสร็จ SPX"));
}
function gbView(gb) {
  const cells = (b, v, w, n) => `<td>${z(b)}</td><td>${z(v)}</td><td>${z(w)}</td><td>${z(n)}</td>`;
  return gbKinds(gb).filter(x => x.rows.length).map((x, i) => `<section class="v2-card pf-card"><div class="pf-h"><h2>${x.name} Grab ${perName(S.per)}</h2>${i ? "" : '<button class="pf-link" id="pfGbDel">ลบใบกำกับ Grab งวดนี้</button>'}</div><div class="pf-scroll"><table><thead><tr><th>วันที่</th><th>เลขที่ใบกำกับ</th><th>${x.name}</th><th>VAT</th><th>หัก ณ ที่จ่าย ${x.rate}%</th><th>ยอดรวมสุทธิ</th><th>ตรวจยอด</th></tr></thead><tbody>${x.rows.map(o => { const e = GrabBills.issue(o); return `<tr><th title="${esc(o.file)}">${dayName(o.date)}</th><td>${esc(o.no)}</td>${cells(o.base, o.vat, GrabBills.wht(o), GrabBills.net(o))}<td class="${e ? "pf-bad" : "pf-ok"}">${e || "ตรง"}</td></tr>`; }).join("")}</tbody><tfoot><tr><th>รวม</th><td>${x.t.n} ใบ</td>${cells(x.t.base, x.t.vat, x.t.wht, x.t.net)}<td></td></tr></tfoot></table></div></section>`).join("");
}
function saleView(t, vat, sp) {
  const T = `ภาษีขาย ${S.ch === "all" ? "ทุกแพลตฟอร์ม" : "GrabFood"} ${perName(S.per)}`, h = vat ? "ยอดขายรวม VAT" : "ยอดขาย";
  if (S.ch === "all") return `<section class="v2-card pf-card"><h2>${T}</h2><div class="pf-scroll"><table><thead><tr><th>แพลตฟอร์ม</th><th>${h}</th><th>มูลค่าก่อน VAT</th><th>ภาษีขาย</th></tr></thead><tbody><tr><th>GrabFood</th><td>${z(t.sales)}</td><td>${z(t.base)}</td><td>${z(t.out)}</td></tr><tr><th>Shopee รายได้</th><td>${z(sp.sale.total.net)}</td><td>${z(sp.sale.total.base)}</td><td>${z(sp.sale.total.vat)}</td></tr><tr><th>Shopee ลดหนี้</th><td>${z(-sp.back.total.net)}</td><td>${z(-sp.back.total.base)}</td><td>${z(-sp.back.total.vat)}</td></tr><tr class="off"><th>LINE MAN</th><td colspan="3">ยังไม่รองรับ</td></tr></tbody><tfoot><tr><th>รวม</th><td>${f(t.sales + sp.net)}</td><td>${f(t.base + sp.base)}</td><td>${f(t.out + sp.vat)}</td></tr></tfoot></table></div></section>`;
  const many = !S.shop && shopsOf().length > 1;
  return `<section class="v2-card pf-card"><div class="pf-h"><h2>${T}</h2><button class="pf-btn" id="pfAdd">เพิ่มวันเอง</button></div><div class="pf-scroll"><table><thead><tr><th>วันที่</th><th>ออเดอร์</th><th>ยอดรายการ</th><th>ส่วนลดร้าน</th><th>${h}</th><th>มูลค่าก่อน VAT</th><th>ภาษีขาย</th><th>ตรวจยอด</th><th></th></tr></thead><tbody>${t.days.map(({ o, n, base, vat }) => { const e = issue(o); return `<tr><th title="${esc(o.file || "")}">${dayName(o.date)}${many ? `<small>${esc(o.shop)}</small>` : ""}</th><td>${o.orders || "–"}</td><td>${z(o.gross)}</td><td>${z(o.promo)}</td><td>${z(n)}</td><td>${z(base)}</td><td>${z(vat)}</td><td class="${e ? "pf-bad" : "pf-ok"}">${e || (o.manual ? "แก้ไขเอง" : "ตรง")}</td><td><button class="pf-link" data-pf-edit="${D.grab.indexOf(o)}">แก้ไข</button></td></tr>`; }).join("") || empty(9)}</tbody>${t.rows.length ? `<tfoot><tr><th>รวม ${new Set(t.rows.map(o => o.date)).size} วัน</th><td>${t.orders}</td><td>${f(t.gross)}</td><td>${z(t.promo)}</td><td>${f(t.sales)}</td><td>${f(t.base)}</td><td>${f(t.out)}</td><td></td><td></td></tr></tfoot>` : ""}</table></div></section>`;
}
function buyView(t, vat, bill) {
  const more = [["ค่าธรรมเนียม Shopee", "ใบกำกับภาษี", bill.f, vat], ["ค่าขนส่ง SPX", "ใบเสร็จ", bill.s, false]].filter(x => x[2].n).map(([n, d, x, v]) => ({ n, d: `${d} ${x.n} ใบ`, b: v ? x.base : x.total, v: v ? x.vat : 0, ok: v }));
  return `<section class="v2-card pf-card"><h2>ภาษีซื้อ ${S.ch === "all" ? "ทุกแพลตฟอร์ม" : "GrabFood"} ${perName(S.per)}</h2><p>${t.fees.some(x => !x.real) ? `${more.length || t.fees.some(x => x.real) ? "รายการที่มีใบใช้ยอดตามเอกสารจริง รายการ GrabFood ที่ไม่มีใบเป็น" : ""}ยอดประมาณจากค่าธรรมเนียมในรายงานรายวัน ใช้เทียบกับใบกำกับภาษีจริง` : more.length || t.fees.length ? "ใช้ยอดตามเอกสารจริงทุกรายการ" : "วาง PDF ใบกำกับภาษีได้ทั้งเดือนพร้อมกัน"}</p><div class="pf-scroll"><table><thead><tr><th>รายการ</th><th>เลขที่ใบกำกับ</th><th>มูลค่าก่อน VAT</th><th>ภาษีซื้อ</th><th>สถานะ</th><th></th></tr></thead><tbody>${t.fees.map(x => `<tr><th>${x.name}<small>${x.real ? "Grab " + x.no : "GrabFood"}</small></th><td>${esc(!x.real && x.no || "–")}</td><td>${z(x.b)}</td><td>${z(x.v)}</td><td class="${x.plain || !vat ? "" : x.no ? "pf-ok" : "pf-bad"}">${x.plain || !vat ? "ไม่มีภาษีซื้อ" : x.no ? "มีใบแล้ว" : "ยังไม่มีใบ"}</td><td>${x.plain || x.real || !vat ? "" : `<button class="pf-link" data-pf-inv="${x.k}">${x.no ? "แก้เลขที่" : "ใส่เลขที่"}</button>`}</td></tr>`).join("") + more.map(x => `<tr><th>${x.n}<small>${x.d}</small></th><td>–</td><td>${z(x.b)}</td><td>${z(x.v)}</td><td class="${x.ok ? "pf-ok" : ""}">${x.ok ? "มีใบแล้ว" : "ไม่มีภาษีซื้อ"}</td><td></td></tr>`).join("") || empty(6)}</tbody>${t.fees.length || more.length ? `<tfoot><tr><th>รวม</th><td></td><td>${f(t.feeBase + sum(more, "b"))}</td><td>${f(t.inn + sum(more, "v"))}</td><td></td><td></td></tr></tfoot>` : ""}</table></div></section>`;
}
function checks(t, vat, sp) {
  if (S.ch === "sp") t = { rows: [], fees: [] };
  if (S.ch === "grab" || S.side !== "s") sp = { rows: [], shops: [] };
  const bill = calcBill(S.ch === "grab" || S.side === "s" ? [] : undefined), gb = S.ch === "sp" || S.side === "s" ? [] : gbRows();
  if (!t.rows.length && !sp.rows.length && !bill.rows.length && !gb.length && vat.src !== "none") return "";
  const L = [], add = (bad, s) => L.push(`<div class="pf-note${bad ? " bad" : ""}"><b>${bad ? "ต้องตรวจ" : "ผ่าน"}</b><span>${s}</span></div>`);
  if (vat.src === "none") add(1, "ไม่พบงาน ภ.พ.30 ของบริษัทนี้ จึงคำนวณแบบจด VAT ไว้ก่อน ตั้งสถานะได้ที่ ข้อมูลหัวรายงานและ VAT ด้านล่าง");
  else if (!vat.on) add(0, "คำนวณแบบไม่จด VAT ค่าธรรมเนียมจึงเป็นค่าใช้จ่ายเต็มจำนวน");
  if (t.rows.length && S.side === "s") {
    const shops = [...new Set(t.rows.map(o => o.shop))];
    for (const s of shops) { const m = missing(t.rows.filter(o => o.shop === s), S.per); add(m, `${esc(s)} ${m ? `ยังไม่มีรายงานวันที่ ${m} ตรวจว่าร้านหยุดหรือไฟล์ขาด` : "มีรายงานครบทุกวัน"}`); }
    const e = t.rows.filter(issue).length; if (e) add(1, `มี ${e} วันที่ยอดในรายงานไม่ตรงกัน ดูช่องตรวจยอดในแท็บ GrabFood แล้วเทียบกับ PDF`);
    if (t.owed) add(1, `มียอดค้างชำระ Grab ${f(t.owed)} บาท ยังไม่รวมในรายการบัญชี`);
  }
  for (const s of sp.shops) {
    const w = spWarn(sp.rows.filter(o => o.shop === s), D.spInfo[s + "|" + S.per] || {}, S.per), n = s === SP ? SP : `${SP} ${esc(s)}`;
    if (w.length) w.forEach(m => add(1, `${n}: ${esc(m)}`)); else add(0, `${n}: ไม่พบสัญญาณว่าไฟล์ขาดช่วง`);
  }
  if (gb.length) {
    const tax = headOf().tax, w = gb.filter(o => tax && o.bTax && o.bTax !== tax).length, e = gb.filter(GrabBills.issue).length, g = gbGaps(gb, S.per);
    if (w) add(1, `มีใบกำกับ Grab ${w} ใบที่ออกให้เลขผู้เสียภาษีอื่น ไม่ใช่ ${esc(tax)} ของบริษัทนี้`);
    if (e) add(1, `มีใบกำกับ Grab ${e} ใบที่ยอดในใบไม่ลงตัว ดูช่องตรวจยอดในแท็บ GrabFood แล้วเทียบกับ PDF`);
    g.forEach(m => add(1, esc(m))); if (!w && !e && !g.length) add(0, "ใบกำกับ Grab ครบทุกวัน และยอดในใบลงตัวทุกใบ");
    if (t.off.length) add(1, `ยอดในใบกำกับ Grab ไม่ตรงกับรายงานรายวันของวันที่ ${t.off.map(d => +d.slice(8)).join(", ")}`);
    add(0, `ภาษีหัก ณ ที่จ่าย Grab ${f(GrabBills.total(gb).wht)} บาท คำนวณ 3% จากค่าบริการ และ 2% จากค่าโฆษณา ในใบกำกับไม่ได้ระบุ`);
  }
  if (t.rows.length && S.side === "p" && vat.on) { const w = r2(t.inn - t.innOk); add(w, w ? `ภาษีซื้อ ${f(w)} บาทยังไม่มีใบกำกับภาษี จึงยังใช้ไม่ได้` : "มีเลขที่ใบกำกับครบทุกรายการ"); }
  if (bill.rows.length) {
    const tax = headOf().tax, e = bill.rows.filter(ShopeeBills.issue).length, w = bill.rows.filter(o => tax && o.bTax && o.bTax !== tax).length, g = billGaps(bill.rows, S.per);
    if (w) add(1, `มีเอกสาร Shopee ${w} ใบที่ออกให้เลขผู้เสียภาษีอื่น ไม่ใช่ ${esc(tax)} ของบริษัทนี้`);
    if (e) add(1, `มีเอกสาร Shopee ${e} ใบที่ยอดในใบไม่ลงตัว ดูช่องตรวจยอดในแท็บ Shopee แล้วเทียบกับ PDF`);
    g.forEach(m => add(1, esc(m))); if (!w && !e && !g.length) add(0, "เอกสาร Shopee ครบทุกวัน และยอดในใบลงตัวทุกใบ");
    if (bill.all.wht) add(0, `ภาษีหัก ณ ที่จ่าย ${f(bill.all.wht)} บาท ตามหมายเหตุในใบ Shopee และ SPX แจ้งว่านำส่งแทนให้แล้ว`);
  }
  return L.join("");
}
function spCard(q) {
  const m = ShopeeCore.months(q.orders), pers = Object.keys(m).sort(), { days, info } = ShopeeCore.build(q.orders, q.per), t = k => sum(days, k), rest = pers.filter(p => p !== q.per);
  return `<section class="v2-card pf-card pf-q"><h2>Shopee ${esc(q.files.join(", "))}</h2>
    <p>${perName(q.per)} ${t("orders").toLocaleString("en-US")} ออเดอร์ รายได้ ${f(t("sale") - t("code") + t("ship"))} ลดหนี้ ${f(t("rSale") - t("rCode") + t("rShip"))} (${t("rOrders")} ออเดอร์)${rest.length ? `<br>ไฟล์นี้มีออเดอร์ที่สั่งเดือนอื่นด้วย จะไม่นำเข้า: ${rest.map(p => `${perName(p)} ${m[p].toLocaleString("en-US")} ออเดอร์`).join(", ")}` : ""}</p>
    ${q.files.length > 1 ? `<p>รวม ${q.files.length} ไฟล์เป็นร้านเดียว ออเดอร์ซ้ำนับครั้งเดียว ถ้าเป็นคนละร้านให้วางทีละไฟล์</p>` : ""}
    ${[...(q.clash ? [`มี ${q.clash} ออเดอร์ที่ซ้ำกันแต่ข้อมูลไม่ตรงกัน ใช้ข้อมูลจากไฟล์หลังสุด`] : []), ...spWarn(days, info, q.per), "ไฟล์ Shopee ไม่บอกชื่อร้าน ตรวจว่าเลือกบริษัทถูก"].map(w => `<p class="pf-bad">${esc(w)}</p>`).join("")}
    <div class="pf-bar"><label class="pf-co">นำเข้าให้บริษัท<select data-pf-qco="${q.id}">${coOpts(q.co)}</select></label>${pers.length > 1 ? `<label class="pf-per">งวด<select data-pf-qper="${q.id}">${pers.map(p => opt(p, perName(p), q.per)).join("")}</select></label>` : ""}<label class="pf-per">ชื่อร้านท้ายหัวรายงาน<input data-pf-qshop="${q.id}" value="${esc(q.shop ?? meta.spShop[q.co] ?? "")}" maxlength="60" placeholder="ไม่ใส่ก็ได้"></label><button class="pf-btn main" data-pf-imp="${q.id}">นำเข้า</button><button class="pf-btn" data-pf-del="${q.id}">ไม่เอาไฟล์นี้</button></div></section>`;
}
function billCard(q) {
  const pers = [...new Set(q.bills.map(o => o.date.slice(0, 7)))].sort(), tax = coTax(q.co), bad = q.bills.filter(ShopeeBills.issue).length, warn = [];
  if (q.bTax && tax && q.bTax !== tax) warn.push(`เอกสารออกให้เลขผู้เสียภาษี ${q.bTax} แต่บริษัทที่เลือกคือ ${tax}`);
  else if (!q.bTax || !tax) warn.push("เทียบเลขผู้เสียภาษีกับบริษัทไม่ได้ ตรวจว่าเลือกบริษัทถูก");
  if (bad) warn.push(`มี ${bad} ใบที่ยอดในใบไม่ลงตัว`); if (q.dup) warn.push(`มีไฟล์ซ้ำ ${q.dup} ใบ นับครั้งเดียว`);
  return `<section class="v2-card pf-card pf-q"><h2>ค่าใช้จ่าย Shopee ${q.bills.length} ใบ</h2>
    <p>${pers.map(p => { const b = calcBill(q.bills.filter(o => o.date.slice(0, 7) === p)); warn.push(...billGaps(b.rows, p).map(m => `${perName(p)} ${m}`)); return `${perName(p)} ใบกำกับภาษี Shopee ${b.f.n} ใบ ก่อน VAT ${f(b.f.base)} VAT ${f(b.f.vat)} ใบเสร็จ SPX ${b.s.n} ใบ ${f(b.s.total)}`; }).join("<br>")}</p>
    ${warn.map(w => `<p class="pf-bad">${esc(w)}</p>`).join("")}
    <div class="pf-bar"><label class="pf-co">นำเข้าให้บริษัท<select data-pf-qco="${q.id}">${coOpts(q.co)}</select></label><button class="pf-btn main" data-pf-imp="${q.id}">นำเข้า</button><button class="pf-btn" data-pf-del="${q.id}">ไม่เอาไฟล์นี้</button></div></section>`;
}
function gbCard(q) {
  const pers = [...new Set(q.gb.map(o => o.date.slice(0, 7)))].sort(), tax = coTax(q.co), bad = q.gb.filter(GrabBills.issue).length, warn = [];
  if (q.bTax && tax && q.bTax !== tax) warn.push(`ใบกำกับออกให้เลขผู้เสียภาษี ${q.bTax} แต่บริษัทที่เลือกคือ ${tax}`);
  else if (!q.bTax || !tax) warn.push("เทียบเลขผู้เสียภาษีกับบริษัทไม่ได้ ตรวจว่าเลือกบริษัทถูก");
  if (bad) warn.push(`มี ${bad} ใบที่ยอดในใบไม่ลงตัว`); if (q.dup) warn.push(`มีไฟล์ซ้ำ ${q.dup} ใบ นับครั้งเดียว`);
  return `<section class="v2-card pf-card pf-q"><h2>ใบกำกับภาษี Grab ${q.gb.length} ใบ</h2>
    <p>${pers.map(p => { const r = q.gb.filter(o => o.date.slice(0, 7) === p); warn.push(...gbGaps(r, p).map(m => `${perName(p)} ${m}`)); return perName(p) + " " + gbKinds(r).filter(x => x.t.n).map(x => `${x.name} ${x.t.n} ใบ ก่อน VAT ${f(x.t.base)} VAT ${f(x.t.vat)}`).join(" "); }).join("<br>")}</p>
    ${warn.map(w => `<p class="pf-bad">${esc(w)}</p>`).join("")}
    <div class="pf-bar"><label class="pf-co">นำเข้าให้บริษัท<select data-pf-qco="${q.id}">${coOpts(q.co)}</select></label><button class="pf-btn main" data-pf-imp="${q.id}">นำเข้า</button><button class="pf-btn" data-pf-del="${q.id}">ไม่เอาไฟล์นี้</button></div></section>`;
}
function card(q) {
  if (q.gb) return gbCard(q);
  if (q.bills) return billCard(q);
  if (q.orders) return spCard(q);
  const per = [...new Set(q.rows.map(o => o.date.slice(0, 7)))].sort(), bad = q.rows.filter(issue).length;
  return `<section class="v2-card pf-card pf-q"><h2>GrabFood ${esc(q.shop)}</h2><p>${per.map(p => { const r = q.rows.filter(o => o.date.slice(0, 7) === p), m = missing(r, p); return `${perName(p)} ${r.length} วัน ยอดขาย ${f(sum(r, sales))}${m ? ` ขาดวันที่ ${m}` : " ครบทุกวัน"}`; }).join("<br>")}</p>
    ${bad ? `<p class="pf-bad">มี ${bad} วันที่ยอดในรายงานไม่ตรงกัน</p>` : ""}${q.dup.length ? `<p class="pf-bad">วันซ้ำในไฟล์ชุดนี้: ${esc(q.dup.join(", "))}</p>` : ""}${q.known ? "" : `<p class="pf-bad">ร้านนี้ยังไม่เคยนำเข้า ตรวจว่าเลือกบริษัทถูก</p>`}
    <div class="pf-bar"><label class="pf-co">นำเข้าให้บริษัท<select data-pf-qco="${q.id}">${coOpts(q.co)}</select></label><button class="pf-btn main" data-pf-imp="${q.id}">นำเข้า</button><button class="pf-btn" data-pf-del="${q.id}">ไม่เอาไฟล์นี้</button></div></section>`;
}

/* ---------- รับไฟล์ ---------- */
// รูปแบบไฟล์ที่ปิดข้อมูลแล้ว: เก็บเฉพาะหัวตาราง ที่เหลือแทนด้วย ก A 9
const mask = s => String(s).replace(/\d/g, "9").replace(/[ก-ฮ]/g, "ก").replace(/[ะ-ฺเ-๎]/g, "").replace(/[A-Za-z]/g, "A");
function shape(grid) {
  const h = grid.slice(0, 30).findIndex(r => { const v = r.map(x => String(x ?? "").trim()).filter(Boolean); return v.length >= 5 && v.every(x => !/\d{3}/.test(x) && x.length < 60); });
  return grid.slice(0, 14).map((r, i) => (i === h ? "[หัวตาราง] " + r.map(clean).join(" | ") : r.map(x => mask(clean(x))).join(" | "))).join("\n");
}
async function layoutOf(file, lines) {
  if (lines) return shape(lines.map(l => l.split(/\t|\s{2,}/)));
  if (!window.XLSX) return "";
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array", sheetRows: 40 });
  return wb.SheetNames.slice(0, 4).map(n => `[ชีต]\n` + shape(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: "" }))).join("\n\n");
}
/** คืนออเดอร์จากไฟล์ Shopee หรือ null ถ้าไม่ใช่ ดูหัวตารางก่อน เพราะไฟล์จริงมักใหญ่หลายเมกะไบต์ */
async function shopeeOrders(file) {
  if (!/\.xlsx?$/i.test(file.name) || !window.XLSX) return null;
  const buf = await file.arrayBuffer(), grid = (wb, n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: "" });
  const peek = XLSX.read(buf, { type: "array", sheetRows: 10 }), n = peek.SheetNames.find(k => ShopeeCore.headRow(grid(peek, k)) >= 0);
  if (!n) return null;
  await new Promise(ok => setTimeout(ok, 30)); // ให้ข้อความกำลังอ่านขึ้นก่อน
  const o = ShopeeCore.read(grid(XLSX.read(buf, { type: "array", dense: true, sheets: n }), n));
  if (!Object.keys(ShopeeCore.months(o)).length) throw new Error("ไม่มีออเดอร์ที่สำเร็จแล้วในไฟล์นี้");
  return o;
}
/** รวมเอกสารของผู้ซื้อรายเดียวกันเป็นการ์ดเดียว และเลือกบริษัทจากเลขผู้เสียภาษีในใบ */
function queueBills(list, kind = "bills") {
  for (const o of list) {
    if (kind === "bills") o.shop = o.shop || SP; let q = queue.find(x => x[kind] && x.bTax === o.bTax);
    if (!q) { const own = o.bTax && coTax(S.co) !== o.bTax && companies.find(c => coTax(c.company_id) === o.bTax); queue.push(q = { id: "q" + ++seq, [kind]: [], bTax: o.bTax, dup: 0, co: own ? String(own.company_id) : S.co }); }
    const k = q[kind].findIndex(x => x.no === o.no); if (k < 0) q[kind].push(o); else { q[kind][k] = o; q.dup++; }
  }
}
async function take(files) {
  files = [...files]; if (!files.length) return; if (busy) return showToast("กำลังอ่านไฟล์ชุดก่อนหน้า รอสักครู่");
  busy = true; notes = []; let sp = null;
  for (const [i, file] of files.entries()) {
    if ($("pfDropT")) { $("pfDropT").textContent = `กำลังอ่าน ${i + 1} จาก ${files.length} ไฟล์`; $("pfDropS").textContent = file.name; }
    try {
      const pdf = /\.pdf$/i.test(file.name) || file.type === "application/pdf", L = pdf ? await pdfLines(file) : null;
      if (pdf && !L.length) throw new Error("เป็นภาพสแกน ไม่มีตัวอักษรให้อ่าน");
      const bills = pdf ? ShopeeBills.parse(L, file.name) : []; if (bills.length) { queueBills(bills); continue; }
      const gb = pdf ? GrabBills.parse(L, file.name) : []; if (gb.length) { queueBills(gb, "gb"); continue; }
      const got = pdf ? parseGrab(L, file.name) : [];
      const orders = pdf ? null : await shopeeOrders(file);
      if (orders) {
        if (!sp) queue.push(sp = { id: "q" + ++seq, orders: new Map(), files: [], clash: 0, co: S.co, shop: null });
        sp.clash += ShopeeCore.merge(sp.orders, orders); sp.files.push(file.name);
        sp.per = Object.entries(ShopeeCore.months(sp.orders)).sort((a, b) => b[1] - a[1])[0][0]; continue;
      }
      if (!got.length) { notes.push({ msg: `${file.name}: ยังไม่รู้จักไฟล์รูปแบบนี้ ตอนนี้อ่านได้รายงานรายวันของ GrabFood ใบกำกับภาษี Grab ไฟล์คำสั่งซื้อของ Shopee ใบกำกับภาษี Shopee และใบเสร็จ SPX`, shape: await layoutOf(file, L).catch(() => "") }); continue; }
      for (const o of got) {
        if (!o.date) { notes.push({ msg: `${file.name}: อ่านวันที่ในรายงานไม่ได้ เปลี่ยนชื่อไฟล์ให้มีวันที่แบบ 2026-11-12 แล้วลองใหม่ หรือเพิ่มวันเองในแท็บ GrabFood` }); continue; }
        const own = meta.shop[o.shop], known = own && coName(own);
        let q = queue.find(x => x.rows && x.shop === o.shop); if (!q) queue.push(q = { id: "q" + ++seq, shop: o.shop, rows: [], dup: [], co: known ? String(own) : S.co, known: !!known });
        const k = q.rows.findIndex(x => x.date === o.date);
        if (k < 0) q.rows.push(o); else { q.dup.push(`${dayName(o.date)} ใช้ ${o.file} แทน ${q.rows[k].file}`); q.rows[k] = o; }
      }
    } catch (e) { console.error("Platform file error:", e); notes.push({ msg: `${file.name}: ${e.name === "PasswordException" ? "ไฟล์ติดรหัสผ่าน" : e.name === "InvalidPDFException" ? "ไฟล์เสียหรือไม่ใช่ PDF" : e.message}` }); }
  }
  busy = false; draw(); $("pfQueue")?.scrollIntoView({ block: "nearest" });
}
async function importShopee(q) {
  if (q.co !== S.co) await loadCompany(q.co);
  const name = (q.shop ?? meta.spShop[q.co] ?? "").trim(), shop = name || SP, inPer = o => o.date.slice(0, 7) === q.per;
  const had = [...new Set(D.sp.filter(inPer).map(o => o.shop))], more = had.filter(s => s !== shop);
  if (more.length && !confirm(`${perName(q.per)} มีข้อมูล Shopee ของร้าน ${more.join(", ")} อยู่แล้ว\nกดตกลงถ้า ${shop} เป็นอีกร้าน ยอดจะรวมกัน ถ้าเป็นร้านเดิมให้ยกเลิกแล้วใช้ชื่อร้านเดิม`)) return draw();
  const { days, info } = ShopeeCore.build(q.orders, q.per);
  D.sp = D.sp.filter(o => o.shop !== shop || !inPer(o)).concat(days.map(o => ({ shop, ...o }))); D.spInfo[shop + "|" + q.per] = info; meta.spShop[q.co] = name;
  S.per = q.per; S.ch = "sp"; S.side = "s"; S.shop = ""; queue = queue.filter(x => x !== q);
  await save(); draw(); showToast(`นำเข้า Shopee ${perName(q.per)} แล้ว${had.includes(shop) ? " แทนที่ของเดิม" : ""}`);
}
async function importBills(q, kind = "bills") {
  const grab = kind === "gb", store = grab ? "gb" : "bill", list = q[kind], tax = coTax(q.co);
  if (q.bTax && tax && q.bTax !== tax && !confirm(`เอกสารออกให้เลขผู้เสียภาษี ${q.bTax}\nแต่ ${coName(q.co)} คือ ${tax}\nกดตกลงถ้าแน่ใจว่านำเข้าถูกบริษัท`)) return draw();
  if (q.co !== S.co) await loadCompany(q.co);
  const nos = new Set(list.map(o => o.no)), had = D[store].filter(o => nos.has(o.no)).length, n = {}; list.forEach(o => { const p = o.date.slice(0, 7); n[p] = (n[p] || 0) + 1; });
  D[store] = D[store].filter(o => !nos.has(o.no)).concat(list);
  S.per = Object.entries(n).sort((a, b) => b[1] - a[1])[0][0]; S.ch = grab ? "grab" : "sp"; S.side = "p"; S.shop = ""; queue = queue.filter(x => x !== q);
  await save(); draw(); showToast(`นำเข้า${grab ? "ใบกำกับภาษี Grab" : "ค่าใช้จ่าย Shopee"} ${list.length} ใบ${had ? ` แทนที่ของเดิม ${had} ใบ` : ""}`);
}
async function deleteBills() {
  if (!confirm(`ลบค่าใช้จ่าย Shopee ${perName(S.per)}${S.shop ? " ร้าน " + S.shop : ""} ออกจากระบบ จะหายจากทุกเครื่องที่ใช้บัญชีนี้`)) return;
  const gone = new Set(billRows()); D.bill = D.bill.filter(o => !gone.has(o)); S.shop = ""; await save(); draw();
}
async function deleteGb() {
  if (!confirm(`ลบใบกำกับภาษี Grab ${perName(S.per)} ออกจากระบบ จะหายจากทุกเครื่องที่ใช้บัญชีนี้`)) return;
  const gone = new Set(gbRows()); D.gb = D.gb.filter(o => !gone.has(o)); await save(); draw();
}
async function deleteShopee() {
  if (!confirm(`ลบข้อมูล Shopee ${perName(S.per)}${S.shop ? " ร้าน " + S.shop : ""} ออกจากระบบ จะหายจากทุกเครื่องที่ใช้บัญชีนี้`)) return;
  const gone = spRows(); D.sp = D.sp.filter(o => !gone.includes(o)); gone.forEach(o => delete D.spInfo[o.shop + "|" + S.per]); S.shop = ""; await save(); draw();
}
async function importCard(q) {
  if (q.bills) return importBills(q);
  if (q.gb) return importBills(q, "gb");
  if (q.orders) return importShopee(q);
  if (q.co !== S.co) await loadCompany(q.co);
  const days = new Set(q.rows.map(o => o.date)), old = D.grab.filter(o => o.shop === q.shop && days.has(o.date)).length;
  D.grab = D.grab.filter(o => o.shop !== q.shop || !days.has(o.date)).concat(q.rows); meta.shop[q.shop] = q.co;
  S.per = q.rows.map(o => o.date.slice(0, 7)).sort().pop(); S.ch = "grab"; S.shop = ""; queue = queue.filter(x => x !== q);
  await save(); draw(); showToast(`นำเข้า ${q.rows.length} วัน${old ? ` แทนที่ของเดิม ${old} วัน` : ""}`);
}

/* ---------- กล่องแก้ไข ---------- */
let dlg, onOK;
function openDlg(html, ok) {
  if (!dlg) {
    dlg = document.createElement("dialog"); dlg.className = "pf-dlg"; document.body.append(dlg);
    dlg.addEventListener("submit", async e => { e.preventDefault(); const k = e.submitter?.value; if (k === "x" || await onOK(k) !== false) dlg.close(); });
  }
  dlg.innerHTML = `<form method="dialog">${html}<p class="pf-bad" id="pfErr" role="alert"></p></form>`; onOK = ok; dlg.showModal();
}
const err = s => { $("pfErr").textContent = s; return false; };
const btns = del => `<div class="pf-bar"><button class="pf-btn main" value="ok">บันทึก</button><button class="pf-btn" value="x" formnovalidate>ยกเลิก</button>${del ? '<button class="pf-link" value="del" formnovalidate>ลบวันนี้</button>' : ""}</div>`;
const fld = (id, t, v, x = "") => `<label>${t}<input id="${id}" value="${esc(v)}" ${x}></label>`;
const EF = [["gross", "ยอดรายการ", 1], ["net", "เงินโอนสุทธิ", 1], ["comm", "ค่าคอมมิชชันและภาษี", -1], ["mkt", "ค่าธรรมเนียมการตลาด", -1], ["ads", "โฆษณา (รวมภาษี)", -1], ["promo", "ส่วนลดที่ร้านออก", -1], ["deliv", "ส่วนลดค่าจัดส่งโดยร้าน", -1], ["service", "ค่าบริการของร้าน", 1], ["vat", "VAT ในรายงาน", 1], ["owed", "ค้างชำระ Grab", 1]];
function editDay(o) {
  const x = o || { shop: S.shop || shopsOf()[0] || coName(S.co), date: "", orders: 0 };
  openDlg(`<h2>${o ? "แก้ไขยอดรายวัน" : "เพิ่มยอดรายวัน"}</h2><p>ใส่ค่าธรรมเนียมและส่วนลดเป็นตัวเลขบวก</p><div class="pf-grid">${fld("pe-shop", "ร้าน", x.shop, "required")}${fld("pe-date", "วันที่", x.date, 'type="date" required')}${fld("pe-orders", "จำนวนออเดอร์", x.orders || 0, 'inputmode="numeric"')}${EF.map(([k, t, s]) => fld("pe-" + k, t, r2((x[k] || 0) * s), 'inputmode="decimal"')).join("")}</div>${btns(!!o)}`, async k => {
    if (k === "del") { D.grab = D.grab.filter(y => y !== o); await save(); draw(); return; }
    const n = { file: x.file || "", manual: true, ordSum: null, adsVat: null, shop: $("pe-shop").value.trim(), date: $("pe-date").value, orders: num($("pe-orders").value) || 0 };
    for (const [q, t, s] of EF) { const v = num($("pe-" + q).value); if (v === null) return err(`${t} ต้องเป็นตัวเลข`); n[q] = r2(v * s); }
    if (!n.shop || !/^20\d\d-\d\d-\d\d$/.test(n.date)) return err("ตรวจชื่อร้านและวันที่อีกครั้ง");
    if (D.grab.some(y => y !== o && y.shop === n.shop && y.date === n.date)) return err("วันนี้มียอดอยู่แล้ว ให้แก้ที่รายการเดิม");
    D.grab = D.grab.filter(y => y !== o).concat(n); S.per = n.date.slice(0, 7); await save(); draw();
  });
}
function editInv(k) {
  const m = D.inv[S.per] = D.inv[S.per] || {}, x = m[k] || {}, p = S.per;
  openDlg(`<h2>${FEES.find(q => q[0] === k)[1]} ${perName(p)}</h2><p>ใส่เมื่อได้รับใบกำกับภาษีเต็มรูปที่ออกให้บริษัทนี้แล้ว ถ้ายังไม่มีให้เว้นว่าง</p><div class="pf-grid">${fld("pi-no", "เลขที่ใบกำกับภาษี", x.no || "", 'maxlength="60"')}${fld("pi-date", "วันที่ในใบกำกับ", x.date || "", 'type="date"')}</div>${btns()}`, async () => {
    const no = $("pi-no").value.trim(); if (no) m[k] = { no, date: $("pi-date").value }; else delete m[k]; await save(); draw();
  });
}
function editHead() {
  const h = D.head, s = sheetHead(), v = vatOf();
  // ช่องที่มีในชีตแก้ที่นี่ไม่ได้ เพื่อให้แก้ที่เดียว
  const from = (k, t, x) => fld("ph-" + k, t + (s[k] ? " (จากชีต)" : ""), s[k] || h[k], s[k] ? "readonly" : x);
  const old = [["tax", "เลขผู้เสียภาษี"], ["br", "สาขา"], ["addr", "ที่อยู่"]].filter(([k]) => s[k] && h[k] && h[k] !== s[k]).map(([k, t]) => `${t} ${h[k]}`);
  openDlg(`<h2>ข้อมูลหัวรายงานและ VAT</h2><p>${esc(headOf().name)}</p><p class="v2-muted">ข้อมูลมาจากแท็บ บริษัท ใน Google Sheet${s.name ? "" : " ยังไม่มีชื่อเต็มในชีต จึงใช้ชื่อย่อ"} ช่องที่ชีตยังว่างพิมพ์ที่นี่ได้ และจะเก็บในแอปนี้ ไม่ส่งกลับไปที่ชีต</p>${old.length ? `<p class="pf-bad">เคยพิมพ์ในหน้านี้ไว้ไม่ตรงกับชีต: ${esc(old.join(", "))} ถ้าค่านี้ถูก ให้แก้ในชีต</p>` : ""}<div class="pf-grid">${from("tax", "เลขประจำตัวผู้เสียภาษี 13 หลัก", 'inputmode="numeric" maxlength="20"')}${from("br", "สาขา (สำนักงานใหญ่ใส่ 00000)", 'inputmode="numeric" maxlength="5" placeholder="00000"')}<div class="w">${from("addr", "ที่อยู่สถานประกอบการ", 'maxlength="300"')}</div><label class="w">สถานะ VAT<select id="ph-vat">${opt("", `ดูจากงาน ภ.พ.30 ในระบบ (${v.src === "set" ? "อัตโนมัติ" : v.on ? "จด VAT" : "ไม่จด VAT"})`, h.vat)}${opt("y", "จด VAT", h.vat)}${opt("n", "ไม่จด VAT", h.vat)}</select></label></div>${btns()}`, async () => {
    const tax = s.tax ? h.tax : $("ph-tax").value.replace(/\D/g, ""), br = s.br ? h.br : $("ph-br").value.replace(/\D/g, "");
    if (!s.tax && tax && !taxOK(tax) && $("pfErr").dataset.t !== tax) { $("pfErr").dataset.t = tax; return err(`เลขผู้เสียภาษี ${tax.length !== 13 ? `มี ${tax.length} หลัก ต้องมี 13 หลัก` : "ไม่ผ่านการตรวจหลักสุดท้าย อาจพิมพ์ผิด"} กดบันทึกอีกครั้งถ้าแน่ใจ`); }
    D.head = { tax, br: br ? br.padStart(5, "0") : "", addr: s.addr ? h.addr : $("ph-addr").value.trim(), vat: $("ph-vat").value }; await save(); draw();
  });
}

/* ---------- ส่งออก ---------- */
function download(name, data, type) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name.replace(/[\\/:*?"<>|]/g, " "); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
/** part = "รายได้" หรือ "ลดหนี้" คือไฟล์ของ Shopee ไม่ระบุคือ GrabFood */
async function book(E, part) {
  const vat = vatOf().on, t = calc(rowsOf(), vat, D.inv[S.per] || {}, gbRows()), sale = S.side === "s", W = new E.Workbook(), fmt = '#,##0.00;-#,##0.00;"-"', L = "ABCDEFGHIJKLMN", h = headOf(), name = h.name;
  const thin = { style: "thin", color: { argb: "FFBFBFBF" } }, box = { top: thin, left: thin, bottom: thin, right: thin }, F = (formula, result) => ({ formula, result });
  const mk = (n, w, o) => { const x = W.addWorksheet(n, o); x.columns = w.map(width => ({ width })); return x; };
  const paint = (x, r, k, o = {}) => { for (let i = 1; i <= k; i++) { const e = x.getCell(r, i); e.font = { name: "Arial", size: 10, bold: !!o.bold }; e.border = box; if (o.fill) e.fill = { type: "pattern", pattern: "solid", fgColor: { argb: o.fill } }; if (!o.head && !(o.text || [1]).includes(i)) e.numFmt = fmt; if (o.head) e.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; } };
  const HEAD = { bold: 1, fill: "FFE2EFDA", head: 1 }, TOT = { bold: 1, fill: "FFD9E1F2" };
  const title = (x, k, tt, noShop) => [tt, name + (h.br ? ` (${branch(h.br)})` : "") + (S.shop && !noShop ? " / " + S.shop : ""), "ที่อยู่สถานประกอบการ   " + h.addr, "เลขประจำตัวผู้เสียภาษี   " + h.tax, "เดือนภาษี " + perName(S.per)].forEach((v, i) => { x.mergeCells(i + 1, 1, i + 1, k); const c = x.getCell(i + 1, 1); c.value = v; c.font = { name: "Arial", bold: true, size: i ? 11 : 16 }; c.alignment = { horizontal: i === 4 ? "right" : "center" }; });
  const page = { pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0 }, views: [{ state: "frozen", ySplit: 6 }] };
  if (part) {
    const sp = calcSp(vat), nf = "#,##0.00;[Red]\\-#,##0.00;\\-", shop = sp.shops.filter(s => s !== SP).join(", ");
    // แบบเดียวกับรายงานที่ผู้ใช้ทำเอง: ครบทุกวันของเดือน แล้วสรุปรวม VAT และก่อน VAT ท้ายตาราง
    const T = part === "ลดหนี้" ? sp.back : sp.sale, a = mk(part, [18, 18, 28, 26, 18, 18, 14], { ...page, views: [] }), n = T.days.length, e = 6 + n, q = e + 1, t = T.total, ex = v => vat ? v / 1.07 : v;
    const row = (r, vals, bold, fill, first) => { a.getRow(r).values = vals; paint(a, r, 7, { bold, fill }); for (let i = 1; i <= 7; i++) { const c = a.getCell(r, i); c.alignment = { horizontal: i > 1 ? "right" : first, vertical: "middle" }; if (i > 1) c.numFmt = nf; } };
    title(a, 7, "รายงานภาษีขาย (Shopee)" + (shop ? " " + shop : "") + (part === "ลดหนี้" ? " - ลดหนี้" : ""), 1);
    a.getRow(6).values = ["วันที่ทำการสั่งซื้อ", "ราคาขายสุทธิ", "โค้ดส่วนลดชำระโดยผู้ขาย", "ค่าจัดส่งที่ชำระโดยผู้ซื้อ", "ยอดเงินสุทธิ", "มูลค่าสินค้า", "Vat"]; paint(a, 6, 7, HEAD); a.getRow(6).height = 22;
    T.days.forEach((o, i) => { const r = 7 + i; row(r, [dmy(o.date), o.sale, o.code, o.ship, F(`B${r}-C${r}+D${r}`, o.net), F(vat ? `E${r}/1.07` : `E${r}`, o.base), F(`E${r}-F${r}`, o.vat)], false, "", "center"); });
    row(q, ["", ...[t.sale, t.code, t.ship, t.net, t.base, t.vat].map((v, i) => F(`SUM(${L[i + 1]}7:${L[i + 1]}${e})`, v))], true, "FFD9E2F3", "left");
    const trio = (r, s, form, val) => row(r, [s, form("B"), "", form("D"), form("E"), "", ""].map((x, i) => i && x ? F(x, val([0, t.sale, 0, t.ship, t.net][i])) : x), true, "", "left"), d = vat ? "/1.07" : "";
    trio(q + 1, "รายได้รวม", c => `${c}${q}`, v => v); trio(q + 2, "VAT", c => `${c}${q}-${c}${q}${d}`, v => v - ex(v)); trio(q + 3, "ก่อนVAT", c => `${c}${q}${d}`, ex);
    return W.xlsx.writeBuffer();
  }
  if (sale) {
    const a = mk("รายงานภาษีขาย", [14, 16, 16, 18, 17, 16, 14], page), n = t.days.length, e = 6 + n, q = e + 1; title(a, 7, "รายงานภาษีขาย (GrabFood)");
    a.getRow(6).values = ["วันที่", "ยอดรายการ", "ส่วนลดร้าน", "ค่าบริการของร้าน", "ยอดเงินสุทธิ", "มูลค่าสินค้า", "VAT"]; paint(a, 6, 7, HEAD);
    t.days.forEach((x, i) => { const r = 7 + i, o = x.o; a.getRow(r).values = [dmy(o.date), o.gross, o.promo, r2(o.service + o.vat), F(`SUM(B${r}:D${r})`, x.n), vat ? F(`ROUND(SUM(E$7:E${r})/1.07,2)-SUM(F$6:F${r - 1})`, x.base) : F(`E${r}`, x.base), F(`E${r}-F${r}`, x.vat)]; paint(a, r, 7); });
    a.getRow(q).values = ["รวม", ...[t.gross, t.promo, r2(t.service + t.vat), t.sales, t.base, t.out].map((v, i) => F(`SUM(${L[i + 1]}7:${L[i + 1]}${e})`, v))]; paint(a, q, 7, TOT);
    const d = mk("รายวัน", [13, 30, 10, ...Array(10).fill(16), 24, 30], { views: [{ state: "frozen", ySplit: 1 }] });
    d.addRow(["วันที่", "ร้าน", "ออเดอร์", "ยอดรายการ", "VAT ในรายงาน", "ค่าบริการของร้าน", "ส่วนลดร้าน", "ค่าคอมมิชชันและภาษี", "การตลาด", "ส่วนลดค่าจัดส่ง", "โฆษณา", "เงินโอนสุทธิ", "ค้างชำระ Grab", "ตรวจยอด", "ไฟล์"]); paint(d, 1, 15, HEAD);
    t.rows.forEach(o => { d.addRow([dmy(o.date), o.shop, o.orders, ...NUM.map(k => o[k]), issue(o) || (o.manual ? "แก้ไขเอง" : "ตรง"), o.file || ""]); paint(d, d.rowCount, 15, { text: [1, 2, 3, 14, 15] }); });
  } else {
    const a = mk("รายงานภาษีซื้อ", [13, 22, 32, 18, 14, 18], page), ok = t.fees.filter(x => x.no), no = t.fees.filter(x => !x.no), put = (x, s) => { const v = (D.inv[S.per] || {})[x.k] || {}; a.addRow([v.date ? dmy(v.date) : "", x.no, x.name + " (GrabFood)", x.b, x.v, s]); paint(a, a.rowCount, 6, { text: [1, 2, 3, 6] }); };
    title(a, 6, "รายงานภาษีซื้อ (GrabFood)"); a.getRow(6).values = ["วันที่", "เลขที่ใบกำกับ", "รายการ", "มูลค่าก่อน VAT", "ภาษีซื้อ", "สถานะ"]; paint(a, 6, 6, HEAD);
    ok.forEach(x => put(x, "มีใบแล้ว")); const e = a.rowCount;
    a.addRow(["รวมที่มีใบกำกับ", "", "", ok.length ? F(`SUM(D7:D${e})`, sum(ok, "b")) : 0, ok.length ? F(`SUM(E7:E${e})`, t.innOk) : 0, ""]); paint(a, a.rowCount, 6, { ...TOT, text: [1, 2, 3, 6] });
    if (no.length) { a.addRow([]); a.addRow(["ยังใช้เป็นภาษีซื้อไม่ได้"]).font = { name: "Arial", bold: true, size: 11 }; no.forEach(x => put(x, x.plain || !vat ? "ไม่มีภาษีซื้อ" : "ยังไม่มีใบ")); }
    a.addRow([]); a.addRow(["ยอดประมาณจากรายงานรายวัน ใช้ยอดตามใบกำกับภาษีจริงเมื่อยื่น"]).font = { name: "Arial", size: 10, italic: true };
  }
  const b = mk("บัญชี", [38, 18, 18]); b.addRow(["รายการบันทึกบัญชี GrabFood " + perName(S.per)]).font = { bold: true, size: 14 }; b.addRow([name]); b.addRow([]); b.addRow(["บัญชี", "เดบิต", "เครดิต"]); paint(b, 4, 3, HEAD);
  t.j.forEach(([n, d, c]) => { b.addRow([n, d || null, c || null]); paint(b, b.rowCount, 3); }); const last = b.rowCount; b.addRow(["รวม", F(`SUM(B5:B${last})`, sum(t.j, x => x[1])), F(`SUM(C5:C${last})`, sum(t.j, x => x[2]))]); paint(b, last + 1, 3, TOT);
  return W.xlsx.writeBuffer();
}
/** ค่าใช้จ่าย Shopee แบบเดียวกับไฟล์ Shopee_Export ที่ผู้ใช้ใช้อยู่ เพิ่มยอดรวมในชีต Expense และคอลัมน์หัก ณ ที่จ่าย */
async function billBook(E) {
  const W = new E.Workbook(), b = calcBill(), h = headOf(), nf = '_-* #,##0.00_-;\\-* #,##0.00_-;_-* "-"??_-;_-@_-', thin = { style: "thin" }, box = { top: thin, left: thin, bottom: thin, right: thin }, font = { name: "Calibri", size: 11 };
  const sheet = (name, top, w, baseHead, rows, t) => {
    const x = W.addWorksheet(name, { pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } }), hd = top + 3; x.columns = w.map(width => ({ width }));
    const put = (r, vals) => vals.forEach((v, i) => { const c = x.getCell(r, i + 1); if (v !== "") c.value = v; c.font = font; });
    put(top, ["ชื่อสถานประกอบการ " + h.name, "", "", "", "เลขประจำตัวผู้เสียภาษี", h.tax]); put(top + 1, ["ที่อยู่ " + h.addr, "", "", "", branch(h.br)]);
    const line = (r, vals, bold) => vals.forEach((v, i) => { const c = x.getCell(r, i + 1); c.value = v; c.font = { ...font, bold }; c.border = box; c.alignment = { horizontal: "center", vertical: "middle", wrapText: bold }; if (i > 5) c.numFmt = nf; if (bold) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF26326" } }; });
    line(hd, ["ลำดับ", "วันที่\nใบกำกับภาษี", "เลขที่ใบกำกับภาษี", "ชื่อผู้ให้บริการ", "หมายเลขผู้เสียภาษี\nผู้ให้บริการ", "สำนักงานใหญ่\n/สาขา", baseHead, "ภาษีมูลค่าเพิ่ม 7%", "มูลค่าบริการรวม\nภาษีมูลค่าเพิ่ม", "ภาษีหัก ณ ที่จ่าย"], true); x.getRow(hd).height = 30;
    rows.forEach((o, i) => line(hd + 1 + i, [i + 1, o.date, o.no, o.seller, o.sTax, branch(o.sBr), o.base, o.vat, o.total, o.wht], false));
    if (rows.length) ["base", "vat", "total", "wht"].forEach((k, i) => { const c = x.getCell(hd + rows.length + 2, 7 + i), l = "GHIJ"[i]; c.value = { formula: `SUM(${l}${hd + 1}:${l}${hd + rows.length})`, result: t[k] }; c.font = { ...font, size: 12, bold: true }; c.numFmt = nf; });
  };
  sheet("VAT", 1, [7.4, 17.7, 34, 28, 24.3, 19.4, 19.1, 23, 21.9, 19], "ยอดก่อน\nภาษีมูลค่าเพิ่ม", b.fee, b.f);
  sheet("Expense", 2, [10, 13.1, 34, 31, 20.6, 14.9, 21, 20.3, 20.1, 19], "ยอดก่อนภาษีมูลค่าเพิ่ม", b.ship, b.s);
  return W.xlsx.writeBuffer();
}
/** ค่าบริการหรือค่าโฆษณา Grab แบบเดียวกับฟอร์มที่ผู้ใช้กรอกเอง: วันละแถวครบเดือน แยกไฟล์ละชนิด เลขที่ใบอยู่ชีตที่สอง */
async function gbBook(E, kind) {
  const W = new E.Workbook(), x = gbKinds(gbRows()).find(k => k.k === kind), h = headOf(), nf = '#,##0.00;-#,##0.00;"-"', thin = { style: "thin" }, box = { top: thin, left: thin, bottom: thin, right: thin }, F = (formula, result) => ({ formula, result });
  const page = { pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } }, serial = d => new Date(d + "T00:00:00Z");
  const sheet = (name, w, title) => { const s = W.addWorksheet(name, page), k = w.length; s.columns = w.map(width => ({ width })); [title, h.name, h.addr, "เลขผู้เสียภาษี " + h.tax + (h.br ? ` (${branch(h.br)})` : ""), "เดือน " + perName(S.per)].forEach((v, i) => { s.mergeCells(i + 1, 1, i + 1, k); const c = s.getCell(i + 1, 1); c.value = v; c.font = { name: "Tahoma", size: 11, bold: true }; c.alignment = { horizontal: i === 4 ? "right" : "center" }; }); return s; };
  const row = (s, r, vals, bold, from) => vals.forEach((v, i) => { const c = s.getCell(r, i + 1); c.value = v; c.font = { name: "Tahoma", size: 10, bold }; c.border = box; if (r > 7) c.alignment = { horizontal: i + 1 < from ? "center" : "right" }; else c.alignment = { horizontal: "center", vertical: "middle" }; if (r > 7) c.numFmt = v instanceof Date ? "d/m/yyyy" : i + 1 >= from ? nf : "General"; });
  const cols = [x.name, "ยอด Vat", `หัก ณ ที่จ่าย ${x.rate}%`, "ยอดรวมสุทธิ"], days = GrabBills.days(x.rows, S.per), t = x.t;
  const a = sheet(x.name, [14, 18, 16, 20, 18], `สรุป${x.name} ${GrabBills.SELLER.name}`); row(a, 7, ["วันที่", ...cols], true, 2);
  days.forEach((d, i) => { const r = 8 + i; row(a, r, [serial(d.date), d.base, d.vat, d.wht, F(`B${r}+C${r}-D${r}`, d.net)], false, 2); });
  const sumRow = (s, r, lead, first, vals) => { row(s, r, [...lead, ...vals.map((v, i) => { const l = "ABCDEFG"[lead.length + i]; return F(`SUM(${l}${first}:${l}${r - 1})`, v); })], true, lead.length + 1); };
  sumRow(a, 8 + days.length, ["รวม"], 8, [t.base, t.vat, t.wht, t.net]);
  const b = sheet("ใบกำกับภาษี", [14, 26, 18, 16, 20, 18], `ใบกำกับภาษี${x.name} ${GrabBills.SELLER.name} เลขผู้เสียภาษี ${GrabBills.SELLER.tax}`); row(b, 7, ["วันที่", "เลขที่ใบกำกับภาษี", ...cols], true, 3);
  x.rows.forEach((o, i) => { const r = 8 + i; row(b, r, [serial(o.date), o.no, o.base, o.vat, F(`ROUND(C${r}*${x.rate}%,2)`, GrabBills.wht(o)), F(`C${r}+D${r}-E${r}`, GrabBills.net(o))], false, 3); });
  sumRow(b, 8 + x.rows.length, ["รวม", `${t.n} ใบ`], 8, [t.base, t.vat, t.wht, t.net]);
  return W.xlsx.writeBuffer();
}
async function exportXls() {
  const h = headOf(), miss = [!sheetHead().name && "ชื่อเต็ม", !h.tax && "เลขผู้เสียภาษี", !h.br && "สาขา", !h.addr && "ที่อยู่"].filter(Boolean);
  if (miss.length && !confirm(`หัวรายงานยังขาด ${miss.join(", ")}\nกดตกลงเพื่อส่งออกแบบเว้นว่าง หรือยกเลิกเพื่อกรอกก่อน`)) return editHead();
  const b = $("pfXls"); b.disabled = true;
  // Shopee แยกไฟล์รายได้กับลดหนี้ เดือนที่ไม่มีลดหนี้ออกเฉพาะไฟล์รายได้
  const sp = S.side === "s" && S.ch !== "grab" ? spRows() : [], out = [];
  if (sp.length) out.push(["รายได้ Shopee", "รายได้"]);
  if (sp.some(o => o.rOrders)) out.push(["ลดหนี้ Shopee", "ลดหนี้"]);
  // มีใบกำกับ Grab แล้วส่งออกตามใบ แยกไฟล์ค่าบริการกับค่าโฆษณา ไม่มีใบจึงส่งออกยอดประมาณ
  const gb = S.side === "p" && S.ch !== "sp" ? gbKinds(gbRows()).filter(x => x.t.n) : []; gb.forEach(x => out.push([x.name + " Grab", x.k]));
  if (S.ch !== "sp" && rowsOf().length && !gb.length) out.push([(S.side === "s" ? "ภาษีขาย" : "ภาษีซื้อ") + " Grab"]);
  if (S.side === "p" && S.ch !== "grab" && billRows().length) out.push(["ค่าใช้จ่าย Shopee", "ค่าใช้จ่าย"]);
  try {
    await lib("excel"); const files = [], tail = `${coName(S.co)} ${S.per}.xlsx`; // สร้างให้ครบก่อนค่อยดาวน์โหลด
    for (const [n, part] of out) files.push([`${n} ${tail}`, await (part === "ค่าใช้จ่าย" ? billBook(ExcelJS) : GrabBills.KIND[part] ? gbBook(ExcelJS, part) : book(ExcelJS, part))]);
    for (const [i, [n, data]] of files.entries()) { if (i) await new Promise(ok => setTimeout(ok, 600)); download(n, data, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"); }
    showToast(files.length > 1 ? `บันทึก Excel ${files.length} ไฟล์แล้ว` : "บันทึก Excel แล้ว");
  }
  catch (e) { console.error("Platform export error:", e); showToast(e.message || "สร้างไฟล์ไม่สำเร็จ"); }
  if ($("pfXls")) $("pfXls").disabled = false;
}
async function backup() {
  const out = { accPlatform: 1, at: new Date().toISOString(), shop: meta.shop, companies: {} };
  for (const c of companies) { const d = await kv("get", "co:" + c.company_id); if (d) out.companies[c.company_id] = d; }
  download(`สำรองแพลตฟอร์ม ${today()}.json`, JSON.stringify(out), "application/json"); showToast(`สำรอง ${Object.keys(out.companies).length} บริษัทแล้ว`);
}
async function restore(file) {
  try {
    const j = JSON.parse(await file.text()), T = (v, n = 300) => String(v ?? "").slice(0, n); if (!j.accPlatform || typeof j.companies !== "object") throw 0;
    const ids = Object.keys(j.companies).filter(coName); if (!ids.length) return showToast("ไม่พบบริษัทในไฟล์ที่ตรงกับในระบบ");
    if (!confirm(`เปิดไฟล์สำรอง ${ids.length} บริษัท ข้อมูลแพลตฟอร์มเดิมของบริษัทเหล่านี้จะถูกแทนที่ในทุกเครื่อง`)) return;
    for (const id of ids) {
      const s = j.companies[id], d = blank(), H = s.head || {};
      d.grab = (Array.isArray(s.grab) ? s.grab : []).filter(o => /^20\d\d-\d\d-\d\d$/.test(o.date)).map(o => { const x = { shop: T(o.shop), date: o.date, file: T(o.file), orders: +o.orders || 0, ordSum: typeof o.ordSum === "number" ? o.ordSum : null, adsVat: typeof o.adsVat === "number" ? o.adsVat : null }; NUM.forEach(k => x[k] = +o[k] || 0); if (o.manual) x.manual = true; return x; });
      const DAY = ["orders", "sale", "code", "ship", "rOrders", "rSale", "rCode", "rShip"];
      d.sp = (Array.isArray(s.sp) ? s.sp : []).filter(o => /^20\d\d-\d\d-\d\d$/.test(o.date)).map(o => { const x = { shop: T(o.shop, 60) || SP, date: o.date }; DAY.forEach(k => x[k] = +o[k] || 0); return x; });
      for (const o of d.sp) { const k = o.shop + "|" + o.date.slice(0, 7), i = s.spInfo?.[k] || {}; d.spInfo[k] = { maxDone: /^20\d\d-\d\d-\d\d$/.test(i.maxDone) ? i.maxDone : "", open: +i.open || 0, other: +i.other || 0 }; if (o.shop !== SP) meta.spShop[id] = o.shop; }
      d.bill = (Array.isArray(s.bill) ? s.bill : []).filter(o => /^20\d\d-\d\d-\d\d$/.test(o.date) && o.no && ["vat", "exp"].includes(o.kind)).map(o => { const x = { no: T(o.no, 60), kind: o.kind, date: o.date }; ["seller", "sTax", "sBr", "bTax", "shop", "file"].forEach(k => x[k] = T(o[k])); ["base", "vat", "total", "rate", "wht"].forEach(k => x[k] = +o[k] || 0); return x; });
      d.gb = (Array.isArray(s.gb) ? s.gb : []).filter(o => /^20\d\d-\d\d-\d\d$/.test(o.date) && o.no && Object.hasOwn(GrabBills.KIND, o.kind)).map(o => { const x = { no: T(o.no, 60), kind: o.kind, date: o.date, used: /^20\d\d-\d\d-\d\d$/.test(o.used) ? o.used : o.date }; ["bTax", "bBr", "partner", "file"].forEach(k => x[k] = T(o[k])); ["base", "vat", "total", "items"].forEach(k => x[k] = +o[k] || 0); return x; });
      for (const p in s.inv || {}) if (/^20\d\d-\d\d$/.test(p)) { d.inv[p] = {}; for (const [k] of FEES) if (s.inv[p][k]?.no) d.inv[p][k] = { no: T(s.inv[p][k].no, 60), date: /^20\d\d-\d\d-\d\d$/.test(s.inv[p][k].date) ? s.inv[p][k].date : "" }; }
      d.head = { tax: T(H.tax, 13), br: T(H.br, 5), addr: T(H.addr), vat: ["y", "n"].includes(H.vat) ? H.vat : "" }; await kv("put", d, "co:" + id);
      d.grab.forEach(o => meta.shop[o.shop] = id);
    }
    await loadCompany(S.co); await saveMeta(); draw(); showToast(`เปิดไฟล์สำรอง ${ids.length} บริษัทแล้ว`);
  } catch (e) { showToast("ไฟล์นี้ไม่ใช่ไฟล์สำรองของหน้าแพลตฟอร์ม"); }
}

/* ---------- เหตุการณ์ (ผูกกับกล่องของหน้านี้เท่านั้น) ---------- */
function bind(root) {
  root.addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (d.pfSide) { S.side = d.pfSide; if (!shopsOf().includes(S.shop)) S.shop = ""; saveMeta(); draw(); root.querySelector(`[data-pf-side="${S.side}"]`)?.focus(); }
    else if (d.pfCh) { S.ch = d.pfCh; S.shop = ""; saveMeta(); draw(); root.querySelector(`[data-pf-ch="${S.ch}"]`)?.focus(); }
    else if (d.pfEdit) editDay(D.grab[+d.pfEdit]);
    else if (d.pfInv) editInv(d.pfInv);
    else if (d.pfImp) { b.disabled = true; importCard(queue.find(q => q.id === d.pfImp)); }
    else if (d.pfDel) { queue = queue.filter(q => q.id !== d.pfDel); draw(); }
    else if (d.pfNote) { notes.splice(+d.pfNote, 1); draw(); }
    else if (d.pfShape) { try { await navigator.clipboard.writeText(notes[+d.pfShape].shape); showToast("คัดลอกแล้ว ตรวจว่าไม่มีข้อมูลลูกค้าก่อนส่งต่อ"); } catch (x) { showToast("เบราว์เซอร์ไม่ยอมให้คัดลอก"); } }
    else if (b.id === "pfAdd") editDay(); else if (b.id === "pfSpDel") deleteShopee(); else if (b.id === "pfBillDel") deleteBills(); else if (b.id === "pfGbDel") deleteGb(); else if (b.id === "pfHead") editHead(); else if (b.id === "pfXls") exportXls(); else if (b.id === "pfBackup") backup(); else if (b.id === "pfCloud") doc.recheck();
  });
  root.addEventListener("change", async e => {
    const t = e.target;
    if (t.id === "pfCo") { await loadCompany(t.value); saveMeta(); draw(); $("pfCo")?.focus(); }
    else if (t.id === "pfPer") { S.per = t.value; draw(); $("pfPer")?.focus(); }
    else if (t.id === "pfShop") { S.shop = t.value; draw(); $("pfShop")?.focus(); }
    else if (t.id === "pfFile") take(t.files); else if (t.id === "pfRestore") { if (t.files[0]) restore(t.files[0]); }
    else if (t.dataset.pfQco) { const q = queue.find(q => q.id === t.dataset.pfQco); q.co = t.value; if (q.orders || q.bills || q.gb) { draw(); root.querySelector(`[data-pf-qco="${q.id}"]`)?.focus(); } }
    else if (t.dataset.pfQper) { const q = queue.find(q => q.id === t.dataset.pfQper); q.per = t.value; draw(); root.querySelector(`[data-pf-qper="${q.id}"]`)?.focus(); }
    else if (t.dataset.pfQshop) queue.find(q => q.id === t.dataset.pfQshop).shop = t.value;
  });
  root.addEventListener("dragover", e => { e.preventDefault(); $("pfDrop")?.classList.add("on"); });
  root.addEventListener("dragleave", e => { if (!root.contains(e.relatedTarget)) $("pfDrop")?.classList.remove("on"); });
  root.addEventListener("drop", e => { e.preventDefault(); $("pfDrop")?.classList.remove("on"); take(e.dataTransfer.files); });
}

async function render() {
  currentPage = "platform";
  pageContent.innerHTML = '<div class="v2 v2-more pf" id="pf"></div>'; bind($("pf")); location.hash = "platform";
  if (!companies.length) { $("pf").innerHTML = '<div class="v2-company-head"><h1>แพลตฟอร์ม</h1></div><section class="v2-card pf-card"><p>ยังไม่มีรายชื่อบริษัทในระบบ</p></section>'; return; }
  if (!ready) await (ready = (async () => {
    await openDB(); doc = openDoc(); if (here()) $("pf").innerHTML = '<p class="v2-muted">กำลังโหลดข้อมูล</p>'; await doc.first(6000);
    const m = await kv("get", "meta"); if (m) meta = { ...meta, ...m };
    S.side = meta.side === "p" ? "p" : "s"; S.ch = CH.some(c => c[0] === meta.ch) ? meta.ch : "all";
    await loadCompany(coName(meta.co) ? String(meta.co) : String(companies[0].company_id));
    if (!idb) notes.push({ msg: "เบราว์เซอร์นี้เก็บข้อมูลไม่ได้ ข้อมูลจะหายเมื่อปิดหน้า ให้ส่งออก Excel ก่อนปิด" });
  })()); else { await ready; doc.sync(); }
  if (!here()) return;
  // เปิดที่งวดเดียวกับหน้าหลักเสมอ
  const x = getTaxMonth(); S.per = `${x.year - 543}-${p2(x.month)}`; draw();
}
window.AccPlatform = { render, _test: { parseGrab, calc, split, missing, shape, taxOK, book, billBook, gbBook, state: () => ({ S, D, meta }) } };
})();
