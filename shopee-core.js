/* =========================================================
   ACC TRACKER - ตัวอ่านไฟล์คำสั่งซื้อ Shopee (Seller Centre > ส่งออกคำสั่งซื้อ .xls/.xlsx)
   ส่วนคำนวณล้วน ไม่ยุ่งกับหน้าจอ ไม่เรียกฐานข้อมูล platform.js เป็นผู้เรียก
   วิธีคิดที่ตกลงกันไว้:
   - รายได้  = ออเดอร์ที่ "วันที่ทำการสั่งซื้อ" อยู่ในงวด และสำเร็จแล้ว รวมราคาขายสุทธิทุกบรรทัด
     สำเร็จแล้ว = สถานะ "สำเร็จแล้ว" หรือ "ผู้ซื้อได้รับสินค้าแล้ว..." หรือมีเวลาที่ทำการสั่งซื้อสำเร็จและไม่ได้ยกเลิก
     ดูที่เวลาเพราะ Shopee ใช้ข้อความสถานะอื่นกับออเดอร์ที่สำเร็จแล้วด้วย เช่น "จัดส่งสำเร็จแล้ว" ในออเดอร์ที่คืนสินค้า
   - ลดหนี้  = บรรทัดในกลุ่มเดียวกันที่สถานะการคืนเป็นหนึ่งใน RETURNED ใช้ยอดเต็มบรรทัด
   - ค่าส่งและโค้ดส่วนลดผู้ขายเป็นยอดของทั้งออเดอร์ที่ไฟล์พิมพ์ซ้ำทุกบรรทัด จึงนับออเดอร์ละครั้ง
   ไม่เก็บชื่อ ที่อยู่ หรือข้อมูลผู้ซื้อออกจากไฟล์
   ========================================================= */
(function (root) {
"use strict";
const DONE = "สำเร็จแล้ว", RECEIVED = "ผู้ซื้อได้รับสินค้าแล้ว";
const cancelled = o => o.status.startsWith("ยกเลิก"), completed = o => o.status === DONE || o.status.startsWith(RECEIVED) || (!!o.done && !cancelled(o));
const RETURNED = ["คำขอได้รับการยอมรับแล้ว", "ข้อพิพาทได้รับการตัดสินแล้ว"];
const COL = {
  no: "หมายเลขคำสั่งซื้อ", status: "สถานะการสั่งซื้อ", ret: "สถานะการคืนเงินหรือคืนสินค้า", date: "วันที่ทำการสั่งซื้อ",
  done: "เวลาที่ทำการสั่งซื้อสำเร็จ", sale: "ราคาขายสุทธิ", code: "โค้ดส่วนลดชำระโดยผู้ขาย", ship: "ค่าจัดส่งที่ชำระโดยผู้ซื้อ"
};
const p2 = n => String(n).padStart(2, "0");
const r2 = n => Math.round((n + Number.EPSILON * Math.sign(n)) * 100) / 100 || 0;
const text = v => String(v ?? "").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/[\u00A0\s]+/g, " ").trim();
const day = v => (text(v).match(/^20\d\d-\d\d-\d\d(?= |$)/) || [""])[0];
const lastDay = per => new Date(+per.slice(0, 4), +per.slice(5), 0).getDate();

/** แถวหัวตาราง หรือ -1 ถ้าไม่ใช่ไฟล์คำสั่งซื้อของ Shopee */
const headRow = grid => grid.slice(0, 10).findIndex(r => { const h = r.map(text); return h.includes(COL.no) && h.includes(COL.sale) && h.includes(COL.status); });

/** อ่านตารางเป็นรายออเดอร์ คืน Map เลขออเดอร์ -> ยอด */
function read(grid) {
  const h = headRow(grid); if (h < 0) return null;
  const names = grid[h].map(text), at = {}, lost = [];
  for (const k in COL) { at[k] = names.indexOf(COL[k]); if (at[k] < 0) lost.push(COL[k]); }
  if (lost.length) throw new Error(`ไฟล์ Shopee ไม่มีคอลัมน์ ${lost.join(", ")}`);
  const money = (r, k, i) => {
    const s = text(r[at[k]]).replace(/[,฿\s]/g, ""); if (s === "") return 0;
    if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error(`อ่าน ${COL[k]} ในแถวที่ ${i + 1} ไม่ได้`);
    return parseFloat(s);
  };
  const orders = new Map();
  for (let i = h + 1; i < grid.length; i++) {
    const r = grid[i], no = text(r[at.no]); if (!no) continue;
    const date = day(r[at.date]); if (!date) throw new Error(`อ่าน ${COL.date} ในแถวที่ ${i + 1} ไม่ได้`);
    let o = orders.get(no);
    if (!o) orders.set(no, o = { date, status: text(r[at.status]), done: day(r[at.done]), code: money(r, "code", i), ship: money(r, "ship", i), sale: 0, back: 0, returned: false, other: [], lines: 0 });
    const sale = money(r, "sale", i), ret = text(r[at.ret]);
    o.sale = r2(o.sale + sale); o.lines++;
    if (RETURNED.includes(ret)) { o.returned = true; o.back = r2(o.back + sale); }
    else if (ret && !o.other.includes(ret)) o.other.push(ret);
  }
  return orders;
}

/** รวมหลายไฟล์ของร้านเดียวกัน ออเดอร์ซ้ำนับครั้งเดียว คืนจำนวนออเดอร์ซ้ำที่ข้อมูลไม่ตรงกัน */
function merge(into, more) {
  let clash = 0;
  for (const [no, o] of more) { const x = into.get(no); if (x && JSON.stringify(x) !== JSON.stringify(o)) clash++; into.set(no, o); }
  return clash;
}

/** จำนวนออเดอร์ที่สำเร็จแยกตามเดือนที่สั่ง */
function months(orders) {
  const m = {}; for (const o of orders.values()) if (completed(o)) { const p = o.date.slice(0, 7); m[p] = (m[p] || 0) + 1; }
  return m;
}

/** ยอดรายวันของงวด (เฉพาะวันที่มีออเดอร์) และข้อมูลไว้ตรวจว่าไฟล์ครบไหม */
function build(orders, per) {
  const D = {}, info = { maxDone: "", open: 0, other: 0 };
  for (const o of orders.values()) {
    if (o.done > info.maxDone) info.maxDone = o.done;
    if (o.date.slice(0, 7) !== per) continue;
    if (!completed(o)) { if (!cancelled(o)) info.open++; continue; }
    if (o.other.length) info.other++;
    const d = D[o.date] = D[o.date] || { date: o.date, orders: 0, sale: 0, code: 0, ship: 0, rOrders: 0, rSale: 0, rCode: 0, rShip: 0 };
    d.orders++; d.sale += o.sale; d.code += o.code; d.ship += o.ship;
    if (o.returned) { d.rOrders++; d.rSale += o.back; d.rCode += o.code; d.rShip += o.ship; }
  }
  const days = Object.values(D).sort((a, b) => a.date < b.date ? -1 : 1);
  for (const d of days) for (const k of ["sale", "code", "ship", "rSale", "rCode", "rShip"]) d[k] = r2(d[k]);
  return { days, info };
}

/** ตารางครบทุกวันของงวด pre = "" คือรายได้ "r" คือลดหนี้ ไม่ปัดเศษมูลค่าและ VAT รายวัน ให้ตรงกับแบบรายงานที่ใช้อยู่ */
function table(rows, per, vat, pre) {
  const key = k => pre ? pre + k[0].toUpperCase() + k.slice(1) : k;
  const line = (date, a) => {
    const s = k => r2(a.reduce((n, x) => n + (x[key(k)] || 0), 0)), o = { date, orders: s("orders"), sale: s("sale"), code: s("code"), ship: s("ship") };
    o.net = r2(o.sale - o.code + o.ship); o.base = vat ? o.net / 1.07 : o.net; o.vat = o.net - o.base; return o;
  };
  const days = Array.from({ length: lastDay(per) }, (_, i) => { const d = `${per}-${p2(i + 1)}`; return line(d, rows.filter(x => x.date === d)); });
  return { days, total: line("", rows.filter(x => x.date.slice(0, 7) === per)) };
}

const ranges = a => { const g = []; for (const d of a) { const l = g[g.length - 1]; l && l[1] === d - 1 ? l[1] = d : g.push([d, d]); } return g.map(([x, y]) => x === y ? `${x}` : `${x}-${y}`).join(", "); };

/** เหตุที่ทำให้สงสัยว่าไฟล์ไม่ครบเดือน today = YYYY-MM-DD */
function gaps(rows, info, per, today) {
  const n = lastDay(per), end = `${per}-${p2(n)}`, out = [];
  if (today <= end) return ["งวดนี้ยังไม่จบเดือน ยอดจึงยังไม่ครบ"];
  const c = Array(n).fill(0); for (const x of rows) c[+x.date.slice(8) - 1] += x.orders;
  if (info.maxDone && info.maxDone <= end)
    out.push(`ไม่มีออเดอร์ที่สำเร็จหลังสิ้นเดือนเลย ไฟล์น่าจะถูกดึงตามวันที่สำเร็จ ออเดอร์ที่สั่งปลายเดือนแต่สำเร็จเดือนถัดไปจึงขาด ให้ดาวน์โหลดใหม่ตามวันที่สั่งซื้อ`);
  const none = ranges(c.flatMap((x, i) => x ? [] : [i + 1])); if (none) out.push(`ไม่มีออเดอร์วันที่ ${none} ตรวจว่าร้านไม่มีขายหรือไฟล์ขาด`);
  const mid = [...c].sort((a, b) => a - b)[Math.floor(n / 2)], avg = a => a.reduce((s, x) => s + x, 0) / a.length;
  if (mid >= 5) for (const [a, t] of [[c.slice(0, 3), "1-3"], [c.slice(-3), `${n - 2}-${n}`]])
    if (avg(a) < mid / 2) out.push(`วันที่ ${t} มีเฉลี่ยวันละ ${Math.round(avg(a))} ออเดอร์ จากปกติราว ${mid} ออเดอร์`);
  if (info.open) out.push(`มี ${info.open} ออเดอร์ในงวดที่ยังไม่สำเร็จ จึงยังไม่รวมในรายได้`);
  return out;
}

root.ShopeeCore = { headRow, read, merge, months, build, table, gaps, RETURNED };
})(typeof window !== "undefined" ? window : globalThis);
