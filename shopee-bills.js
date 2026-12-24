/* =========================================================
   ACC TRACKER - ตัวอ่านเอกสารค่าใช้จ่าย Shopee (PDF)
   ส่วนคำนวณล้วน ไม่ยุ่งกับหน้าจอ ไม่เรียกฐานข้อมูล platform.js เป็นผู้เรียก
   - ใบเสร็จรับเงิน/ใบกำกับภาษี ของ Shopee (มี VAT) = ภาษีซื้อ
   - ใบเสร็จรับเงิน ของ SPX Express (ไม่มี VAT)     = ค่าใช้จ่าย
   - ใช้ยอดตามที่พิมพ์ในใบเสมอ ไม่คำนวณ VAT ใหม่ เพราะ Shopee ปัดเศษต่างจาก 7% ได้ 1-2 สตางค์
   - ยอดหัก ณ ที่จ่ายมีเฉพาะในหมายเหตุท้ายใบ
   ========================================================= */
(function (root) {
"use strict";
const r2 = n => Math.round((n + Number.EPSILON * Math.sign(n)) * 100) / 100 || 0;
const p2 = n => String(n).padStart(2, "0");
const NO = "((?:TR|RC)[A-Z]+\\d+-\\d+-\\d{2})", AMT = "(-?[\\d,]+\\.\\d{2})";
const money = s => parseFloat(s.replace(/,/g, ""));

/** L = บรรทัดจาก pdfLines คืน [] ถ้าไม่ใช่เอกสารของ Shopee หรือ SPX อ่านยอดไม่ครบให้ throw ไม่เดา */
function parse(L, file) {
  const from = L.flatMap((l, i) => /^Page\(s\) 1\/\d+/.test(l) ? [i] : []);
  return (from.length ? from : [0]).flatMap((a, i, all) => one(L.slice(a, all[i + 1]), file));
}
function one(L, file) {
  const s = L.join("\n"), head = L.slice(0, 6).join("\n"), who = head.match(/(Shopee|SPX Express) \(Thailand\)[^\t\n]*/);
  if (!who || !/ใบเสร็จรับเงิน|ใบกำกับภาษี|ใบลดหนี้|Receipt|Invoice|Credit Note/i.test(head)) return [];
  if (/ใบลดหนี้|Credit Note/i.test(head)) throw new Error("เป็นใบลดหนี้ ยังไม่รองรับ จึงไม่ได้นำมาหักจากค่าใช้จ่าย");
  const need = (re, name, text = s) => { const m = text.match(re); if (!m) throw new Error(`อ่าน${name}ในเอกสารไม่ได้`); return m; };
  // เลขที่เอกสารพิมพ์แยกสองบรรทัด ครึ่งหลังอยู่ท้ายบรรทัดถัดไป
  const a = L.findIndex(l => /No\. /.test(l) && new RegExp(NO + "$").test(l)), tail = a < 0 ? null : L.slice(a + 1, a + 4).map(l => l.match(/(?:^|\s)(\d{4}-\d{7})$/)).find(Boolean);
  const whole = s.match(/(?:TR|RC)[A-Z]+\d+-\d+-\d{6}-\d{7}/);
  if (!whole && !tail) throw new Error("อ่านเลขที่เอกสารไม่ได้");
  const no = whole ? whole[0] : L[a].match(new RegExp(NO + "$"))[1] + tail[1];
  const d = need(/Date\s+(\d{2})\/(\d{2})\/(\d{4})/, "วันที่"), y = +d[3] > 2400 ? +d[3] - 543 : +d[3], t = new Date(y, d[2] - 1, +d[1]);
  if (t.getMonth() !== d[2] - 1 || t.getDate() !== +d[1]) throw new Error("วันที่ในเอกสารไม่ถูกต้อง");
  const vat = /ใบกำกับภาษี|Tax Invoice/i.test(head), at = L.findIndex(l => /Customer name/.test(l)), seller = L.slice(0, at < 0 ? 6 : at).join("\n"), buyer = L.slice(Math.max(at, 0)).join("\n");
  const o = {
    no, kind: vat ? "vat" : "exp", date: `${y}-${p2(d[2])}-${p2(d[1])}`, seller: who[0].trim(),
    sTax: need(/Tax ID No\.\s*(\d{13})/, "เลขผู้เสียภาษีผู้ให้บริการ", seller)[1],
    sBr: /Head Office/i.test(seller) ? "00000" : (seller.match(/Branch\D*(\d{1,5})/i) || ["", ""])[1].replace(/^\d+$/, b => b.padStart(5, "0")),
    bTax: (buyer.match(/Tax ID\s+(\d{13})/) || ["", ""])[1], shop: (buyer.match(/Username\s+(\S+)/) || ["", ""])[1], file
  };
  if (vat) {
    const base = [...s.matchAll(new RegExp("\\(Excluded VAT\\)(?: after discount)?\\s+" + AMT, "g"))]; if (!base.length) throw new Error("อ่านยอดก่อน VAT ในเอกสารไม่ได้");
    o.base = money(base[base.length - 1][1]);
    o.vat = money(need(new RegExp("VAT 7%\\s+" + AMT), "ยอด VAT")[1]); o.total = money(need(new RegExp("\\(Included VAT\\)\\s+" + AMT), "ยอดรวม")[1]);
  } else { o.base = o.total = money(need(new RegExp("Total amount\\s+" + AMT), "ยอดรวม")[1]); o.vat = 0; }
  const w = s.match(new RegExp("deducted\\s+(\\d+(?:\\.\\d+)?)%\\s+withholding tax[^\\n]*?\\sat\\s+" + AMT)) || s.match(new RegExp("ร้อยละ\\s*(\\d+(?:\\.\\d+)?)\\s*เป็นจำนวนเงิน\\s*" + AMT));
  o.rate = w ? +w[1] : 0; o.wht = w ? money(w[2]) : 0;
  return [o];
}

/** เหตุที่ต้องตรวจเอกสารใบนี้ ว่างคือยอดในใบลงตัว */
function issue(o) {
  if (Math.abs(r2(o.base + o.vat - o.total)) > .005) return "ก่อน VAT บวก VAT ไม่เท่ายอดรวม";
  if (o.kind === "vat" && Math.abs(o.vat - o.base * .07) > .05) return "VAT ไม่ใช่ 7%";
  if (Math.abs(o.wht - o.base * o.rate / 100) > .05) return `หัก ณ ที่จ่ายไม่ตรงกับ ${o.rate}%`;
  return "";
}
const total = rows => { const t = { n: rows.length }; for (const k of ["base", "vat", "total", "wht"]) t[k] = r2(rows.reduce((s, o) => s + o[k], 0)); return t; };
const sort = rows => [...rows].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.no < b.no ? -1 : a.no > b.no ? 1 : 0);

root.ShopeeBills = { parse, issue, total, sort };
})(typeof window !== "undefined" ? window : globalThis);
