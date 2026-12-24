/* =========================================================
   ACC TRACKER - ตัวอ่านใบเสร็จรับเงิน/ใบกำกับภาษีของ Grab (PDF)
   ส่วนคำนวณล้วน ไม่ยุ่งกับหน้าจอ ไม่เรียกฐานข้อมูล platform.js เป็นผู้เรียก
   - Service Fee      = ค่าบริการ หัก ณ ที่จ่าย 3%
   - Advertising fees = ค่าโฆษณา  หัก ณ ที่จ่าย 2%
   - ก่อน VAT, VAT และยอดรวมใช้ตามที่พิมพ์ในใบ ส่วนหัก ณ ที่จ่ายไม่มีในใบ จึงคำนวณเป็นรายใบ
   ========================================================= */
(function (root) {
"use strict";
const r2 = n => Math.round((n + Number.EPSILON * Math.sign(n)) * 100) / 100 || 0;
const p2 = n => String(n).padStart(2, "0");
const KIND = { svc: { name: "ค่าบริการ", rate: 3 }, ads: { name: "ค่าโฆษณา", rate: 2 } };
// ชื่อผู้ให้บริการในใบเป็นรูปภาพ อ่านเป็นตัวอักษรไม่ได้ จึงระบุไว้ตรงนี้
const SELLER = { name: "บริษัท แกร็บแท็กซี่ (ประเทศไทย) จำกัด", tax: "0105556090377", br: "00000" };
const money = s => parseFloat(s.replace(/,/g, ""));
function day(y, m, d) { const t = new Date(+y, m - 1, +d); return t.getMonth() === m - 1 && t.getDate() === +d ? `${y}-${p2(m)}-${p2(d)}` : ""; }

/** L = บรรทัดจาก pdfLines คืน [] ถ้าไม่ใช่ใบกำกับของ Grab อ่านยอดไม่ครบให้ throw ไม่เดา */
function parse(L, file) {
  // ไฟล์ที่รวมหลายใบ: แต่ละใบจบที่ Page n of n
  const parts = []; let from = 0;
  L.forEach((l, i) => { if (/^Page (\d+) of \1$/.test(l)) { parts.push(L.slice(from, i + 1)); from = i + 1; } });
  if (from < L.length) parts.push(L.slice(from));
  return parts.flatMap(p => one(p, file));
}
function one(L, file) {
  const s = L.join("\n"), head = L.slice(0, 6).join("\n");
  if (!/@grab\.com/i.test(s) || !/Partner ID/.test(s) || !/TAX INVOICE|CREDIT NOTE|DEBIT NOTE|RECEIPT/i.test(head)) return [];
  if (/CREDIT NOTE|DEBIT NOTE/i.test(head)) throw new Error("เป็นใบลดหนี้หรือใบเพิ่มหนี้ของ Grab ยังไม่รองรับ จึงไม่ได้นำมาคิด");
  if (!/TAX INVOICE/i.test(head)) throw new Error("เป็นเอกสาร Grab ที่ไม่ใช่ใบกำกับภาษี ยังไม่รองรับ");
  const need = (re, name) => { const m = s.match(re); if (!m) throw new Error(`อ่าน${name}ในใบกำกับ Grab ไม่ได้`); return m; };
  const no = need(/\/No\.\s+([A-Z]+\d{6,})/, "เลขที่")[1], d = need(/\/Date\s+(\d{2})\/(\d{2})\/(\d{4})/, "วันที่"), date = day(d[3], d[2], d[1]);
  if (!date) throw new Error("วันที่ในใบกำกับ Grab ไม่ถูกต้อง");
  const a = L.findIndex(l => /^Item No\./.test(l)), z = L.findIndex((l, i) => i > a && /^If there is any/.test(l));
  if (a < 0 || z < 0 || !/VAT 7 ?%/.test(s)) throw new Error("อ่านตารางยอดในใบกำกับ Grab ไม่ได้");
  const items = [], amts = [];
  for (const l of L.slice(a + 1, z)) {
    const m = l.match(/^\d+\s+(.+?)\s+[\d,.]+\s+-?[\d,]+\.\d{2}\s+(-?[\d,]+\.\d{2})$/);
    if (m) items.push({ text: m[1], amt: money(m[2]) }); else amts.push(...(l.match(/-?[\d,]+\.\d{2}(?!\d)/g) || []).map(money));
  }
  if (!items.length || amts.length !== 3) throw new Error("อ่านยอดในใบกำกับ Grab ไม่ครบ");
  const kinds = new Set(items.map(x => /advertis/i.test(x.text) ? "ads" : /service fee/i.test(x.text) ? "svc" : ""));
  if (kinds.has("")) throw new Error(`ใบกำกับ Grab มีรายการที่ยังไม่รู้จัก: ${items.map(x => x.text).join(", ")}`);
  if (kinds.size > 1) throw new Error("ใบกำกับ Grab มีทั้งค่าบริการและค่าโฆษณาในใบเดียว ยังไม่รองรับ");
  // วันที่ใช้บริการอยู่ในชื่อรายการ เขียนได้สองแบบ ใช้จับคู่กับรายงานรายวัน
  const x = items[0].text, u = x.match(/(\d{4})-(\d{2})-(\d{2})/), v = x.match(/(\d{2})-(\d{2})-(\d{4})/), [base, vat, total] = amts;
  return [{
    no, kind: [...kinds][0], date, used: (u ? day(u[1], u[2], u[3]) : v ? day(v[3], v[2], v[1]) : "") || date,
    bTax: (s.match(/Tax ID\s+(\d{13})/) || ["", ""])[1], bBr: (s.match(/Partner Branch ID\s+(\d{5})/) || ["", ""])[1], partner: (s.match(/Partner ID\s+(\S+)/) || ["", ""])[1],
    base, vat, total, items: r2(items.reduce((t, i) => t + i.amt, 0)), file
  }];
}

const wht = o => r2(o.base * KIND[o.kind].rate / 100), net = o => r2(o.total - wht(o));
/** เหตุที่ต้องตรวจใบนี้ ว่างคือยอดในใบลงตัว */
function issue(o) {
  if (Math.abs(r2(o.items - o.base)) > .005) return "รายการรวมไม่เท่ายอดก่อน VAT";
  if (Math.abs(r2(o.base + o.vat - o.total)) > .005) return "ก่อน VAT บวก VAT ไม่เท่ายอดรวม";
  return Math.abs(o.vat - o.base * .07) > .05 ? "VAT ไม่ใช่ 7%" : "";
}
function total(rows) {
  const t = { n: rows.length }, add = fn => r2(rows.reduce((s, o) => s + fn(o), 0));
  for (const k of ["base", "vat", "total"]) t[k] = add(o => o[k]);
  t.wht = add(wht); t.net = add(net); return t;
}
const sort = rows => [...rows].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.no < b.no ? -1 : a.no > b.no ? 1 : 0);
/** ครบทุกวันของเดือน วันที่ไม่มีใบเป็นศูนย์ */
function days(rows, per) {
  const [y, m] = per.split("-").map(Number);
  return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => { const date = `${per}-${p2(i + 1)}`; return { date, ...total(rows.filter(o => o.date === date)) }; });
}

root.GrabBills = { parse, issue, total, sort, days, wht, net, KIND, SELLER };
})(typeof window !== "undefined" ? window : globalThis);
