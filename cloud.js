/* =========================================================
   ACC TRACKER - ซิงก์ข้อมูลหน้า "ภาษีมูลค่าเพิ่ม" และ "แพลตฟอร์ม" กับ Supabase
   - ตาราง page_docs: เอกสารละบริษัท เห็นได้เฉพาะบัญชีเจ้าของข้อมูล (RLS)
   - เบราว์เซอร์ยังเก็บสำเนาใน IndexedDB เหมือนเดิม เน็ตหลุดก็ทำงานต่อได้ แล้วส่งขึ้นทีหลัง
   - ข้อมูลเดิมในเครื่องส่งขึ้นเองครั้งแรกที่เปิดหน้า ไม่ลบของในเครื่อง
   - ทุกครั้งที่เขียนต้องตรงกับ rev ล่าสุด ถ้าอีกเครื่องแก้ไปก่อนจะถามผู้ใช้ ไม่ทับเงียบๆ
     ชุดที่ไม่ถูกเลือกเก็บใน page_docs_history ก่อนเสมอ
   ========================================================= */
(function () {
"use strict";
const TABLE = "page_docs", HISTORY = "page_docs_history", MARK = "~sync:";
const hash = v => { // cyrb53 ใช้ดูว่าข้อมูลเปลี่ยนหรือไม่เท่านั้น
  const s = typeof v === "string" ? v : JSON.stringify(v); let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return s.length + ":" + (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
};
const when = t => new Date(t).toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });

/** ถามเมื่อข้อมูลสองเครื่องไม่ตรงกัน คืน "cloud" "local" หรือ "" ถ้ายังไม่เลือก */
function ask(name, cloudText, localText) {
  return new Promise(ok => {
    const d = document.createElement("dialog"), e = s => escapeHTML(s); d.className = "pf-dlg";
    d.innerHTML = `<form method="dialog"><h2>ข้อมูลสองชุดไม่ตรงกัน</h2><p>${e(name)}</p><p>ในฐานข้อมูล: ${e(cloudText)}</p><p>ในเครื่องนี้: ${e(localText)}</p><p class="v2-muted">เลือกชุดที่จะใช้ต่อ อีกชุดจะเก็บไว้ในประวัติของฐานข้อมูล ไม่ถูกลบ</p><div class="pf-bar"><button class="pf-btn" value="cloud">ใช้ชุดในฐานข้อมูล</button><button class="pf-btn" value="local">ใช้ชุดในเครื่องนี้</button><button class="pf-link" value="">ยังไม่เลือก</button></div></form>`;
    d.addEventListener("cancel", () => { d.returnValue = ""; }); d.addEventListener("close", () => { d.remove(); ok(d.returnValue); });
    document.body.append(d); d.showModal();
  });
}

/**
 * o = { page, uid, idb,
 *   pack(key, data)            ส่วนที่ส่งขึ้นฐานข้อมูล (ค่าเริ่มต้นคือทั้งหมด)
 *   unpack(key, remote, local) ข้อมูลที่จะเก็บในเครื่องหลังรับจากฐานข้อมูล
 *   merge(key, remote, local)  คืนชุดที่รวมแล้ว หรือ null ถ้าต้องถาม
 *   blank(key, data), name(key), sum(data)
 *   active()  หน้านี้เปิดอยู่หรือไม่, changed(keys) ข้อมูลในเครื่องใหม่กว่าที่หน้าถืออยู่, status(text, bad) }
 */
function open(o) {
  const mem = new Map(), later = new Set(); // mem: rev และ hash ของข้อมูลที่หน้านี้ถืออยู่
  const cloud = o.uid !== "local" && !!window.accSupabaseClient, db = window.accSupabaseClient;
  const pack = o.pack || ((k, d) => d), unpack = o.unpack || ((k, r) => r), merge = o.merge || (() => null), blank = o.blank || (() => false);
  let timer = 0, retry = 0, closed = false, running = null, again = false;

  const raw = fn => new Promise((ok, no) => {
    if (!o.idb) return no(new Error("no idb"));
    try { const t = o.idb.transaction("kv", "readwrite"), q = fn(t.objectStore("kv")); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error || new Error("idb")); } catch (e) { no(e); }
  });
  const read = k => raw(s => s.get(k));
  const lock = fn => navigator.locks ? navigator.locks.request("acc-sync-" + o.page + "-" + o.uid, fn) : fn();
  const say = (t, bad) => { if (!closed && o.status) o.status(t, !!bad); };
  const must = r => { if (r.error) throw r.error; return r.data; };

  async function get(k) {
    const [d, m] = await Promise.all([read(k), read(MARK + k)]).catch(() => []);
    mem.set(k, { rev: m ? m.rev : 0, hash: d === undefined ? "" : hash(pack(k, d)) }); return d;
  }
  /** บันทึกในเครื่องก่อนเสมอ แล้วค่อยส่งขึ้น คืน false ถ้าบันทึกในเครื่องไม่ได้ */
  async function put(k, d) {
    const p = pack(k, d), h = hash(p), old = mem.get(k), same = old && old.hash === h; let mark;
    // เนื้อหาไม่เปลี่ยน: ไม่แตะเอกสาร เพราะแท็บอื่นอาจบันทึกของใหม่กว่าไปแล้ว
    if (same && p === d) return true;
    try {
      await raw(s => {
        const q = s.get(MARK + k);
        q.onsuccess = () => {
          mark = q.result;
          // เปลี่ยนเฉพาะค่าของเครื่องนี้ (เช่น บริษัทที่เปิดล่าสุด): คงส่วนที่ใช้ร่วมกันตามที่เก็บไว้
          if (same) { const g = s.get(k); g.onsuccess = () => s.put(g.result === undefined ? d : unpack(k, pack(k, g.result), d), k); return; }
          s.put(d, k);
          // หน้านี้ถือชุดที่เก่ากว่าในเครื่อง: ถอย rev เพื่อให้ตรวจพบว่าชนกัน แทนที่จะทับ
          if (old && mark && mark.rev !== old.rev) s.put({ rev: old.rev, hash: "" }, MARK + k);
        };
        return q;
      });
    } catch (e) { return false; }
    mem.set(k, { rev: old ? old.rev : mark ? mark.rev : 0, hash: h });
    if (cloud && !same) { say("กำลังบันทึกขึ้นฐานข้อมูล"); clearTimeout(timer); timer = setTimeout(sync, 900); }
    return true;
  }
  /** โหลดชุดใหม่ให้หน้า ใช้เมื่อ still() ยังจริงหลังอ่านเสร็จ คือผู้ใช้ไม่ได้แก้อะไรระหว่างนั้น */
  async function reload(k, still, use) {
    const [d, m] = await Promise.all([read(k), read(MARK + k)]); if (d === undefined || !still()) return;
    mem.set(k, { rev: m ? m.rev : 0, hash: hash(pack(k, d)) }); use(d);
  }
  /** หน้าปรับรูปข้อมูลหลังอ่าน ให้ถือว่าไม่ใช่การแก้ไข */
  const seen = (k, d) => { const m = mem.get(k); if (m) m.hash = hash(pack(k, d)); };

  async function fetchDoc(k) { return must(await db.from(TABLE).select("data,rev,updated_at").eq("user_id", o.uid).eq("page", o.page).eq("key", k).single()); }
  /** ส่งขึ้น คืน rev ใหม่ หรือ 0 ถ้ามีคนเขียนไปก่อน */
  async function push(k, p, rev) {
    if (!rev) {
      const r = await db.from(TABLE).insert({ user_id: o.uid, page: o.page, key: k, data: p }).select("rev");
      if (r.error && r.error.code === "23505") return 0; return must(r)[0].rev;
    }
    const r = must(await db.from(TABLE).update({ data: p }).eq("user_id", o.uid).eq("page", o.page).eq("key", k).eq("rev", rev).select("rev"));
    return r.length ? r[0].rev : 0;
  }
  const keep = async (k, p, rev) => must(await db.from(HISTORY).insert({ user_id: o.uid, page: o.page, key: k, data: p, rev, reason: "conflict" }).select("id"));

  /** บันทึกผลลงเครื่อง เฉพาะเมื่อไม่มีใครแก้ระหว่างรอเน็ต */
  async function settle(k, was, data, rev, unsent) {
    let done = false;
    await raw(s => { // อ่าน ตรวจ และเขียนใน transaction เดียว
      const q = s.get(k);
      q.onsuccess = () => {
        const now = q.result; if ((now === undefined ? "" : hash(pack(k, now))) !== was) return;
        const d = unpack(k, data, now); s.put(d, k); s.put({ rev, hash: unsent ? "" : hash(pack(k, d)) }, MARK + k); done = true;
      };
      return q;
    });
    if (!done) again = true; return done;
  }
  /** ส่ง p ขึ้นแล้วจด rev แม้ผู้ใช้แก้ต่อระหว่างส่ง เพื่อให้รอบหน้าส่งส่วนที่เหลือได้ */
  async function send(k, p, h, base) {
    const rev = await push(k, p, base); if (!rev) { again = true; return; }
    await raw(s => { s.put({ rev, hash: h }, MARK + k); });
    const m = mem.get(k); if (m && (m.rev === base || m.hash === h)) m.rev = rev;
  }

  async function pass() {
    const clash = [], rows = must(await db.from(TABLE).select("key,rev").eq("user_id", o.uid).eq("page", o.page)), remote = new Map(rows.map(r => [r.key, r.rev]));
    const keys = (await raw(s => s.getAllKeys())).map(String).filter(k => !k.startsWith(MARK));
    for (const k of new Set([...keys, ...remote.keys()])) {
      const local = await read(k), m = await read(MARK + k), R = remote.get(k), p = local === undefined ? undefined : pack(k, local), h = p === undefined ? "" : hash(p);
      const dirty = p !== undefined && (!m || m.hash !== h);
      if (!R) { if (p !== undefined && !blank(k, p)) await send(k, p, h, 0); continue; }
      if (!dirty) { if (!m || m.rev !== R) { const r = await fetchDoc(k); await settle(k, h, r.data, r.rev); } continue; }
      if (m && m.rev === R) { await send(k, p, h, R); continue; }
      const r = await fetchDoc(k);
      if (hash(r.data) === h || blank(k, p)) { await settle(k, h, r.data, r.rev); continue; }
      const both = blank(k, r.data) ? p : merge(k, r.data, p);
      if (both) { if (await settle(k, h, both, r.rev, true)) await send(k, both, hash(both), r.rev); continue; }
      clash.push({ k, r, p, h });
    }
    return clash;
  }
  async function resolve({ k, r, p, h }) {
    const pick = await ask(o.name(k), `แก้ล่าสุด ${when(r.updated_at)} ${o.sum(r.data)}`, o.sum(p));
    if (!pick) { later.add(k); return; }
    await lock(async () => {
      if (pick === "cloud") { await keep(k, p, null); await settle(k, h, r.data, r.rev); }
      else { await keep(k, r.data, r.rev); await send(k, p, h, r.rev); }
    });
    again = true;
  }
  async function run() {
    let left = 0;
    for (let i = 0; i < 6; i++) {
      again = false; const clash = await lock(pass); left = clash.length;
      if (o.active()) for (const c of clash) if (!later.has(c.k)) await resolve(c);
      if (!again) break;
    }
    // ข้อมูลในเครื่องใหม่กว่าที่หน้าถืออยู่ ให้หน้าโหลดใหม่
    const stale = [];
    for (const [k, v] of mem) { const m = await read(MARK + k); if (m && m.rev !== v.rev) { const d = await read(k); if (hash(pack(k, d)) === v.hash) v.rev = m.rev; else stale.push(k); } }
    if (stale.length) await o.changed(stale);
    if (left) say(`มี ${left} รายการที่สองเครื่องไม่ตรงกัน ยังไม่ได้เลือก`, true);
    else say(`บันทึกในฐานข้อมูลแล้ว ${new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}`);
  }
  /** คืน true ถ้าซิงก์สำเร็จ เรียกซ้อนกันได้ */
  function sync() {
    clearTimeout(timer); clearTimeout(retry);
    if (!cloud || !o.idb || closed) return Promise.resolve(false);
    if (running) { again = true; return running; }
    return running = run().then(() => true, e => {
      console.error("Cloud sync error:", e); say("ยังส่งขึ้นฐานข้อมูลไม่ได้ ข้อมูลอยู่ในเครื่องนี้ จะลองใหม่เอง", true);
      retry = setTimeout(sync, 60000); return false;
    }).finally(() => { running = null; if (again) { again = false; clearTimeout(timer); timer = setTimeout(sync, 900); } });
  }
  const wake = () => { if (!document.hidden) sync(); };
  document.addEventListener("visibilitychange", wake); addEventListener("online", wake);
  return {
    get, put, seen, reload, sync,
    /** ก่อนเปิดหน้าครั้งแรก: รอฐานข้อมูลไม่เกิน ms แล้วเปิดด้วยข้อมูลในเครื่อง */
    first: ms => Promise.race([sync(), new Promise(ok => setTimeout(ok, ms))]),
    recheck() { later.clear(); return sync(); },
    close() { closed = true; clearTimeout(timer); clearTimeout(retry); document.removeEventListener("visibilitychange", wake); removeEventListener("online", wake); }
  };
}
window.AccCloud = { open };
})();
