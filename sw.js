/* =========================================================
   ACC TRACKER - Service Worker
   - เก็บเฉพาะไฟล์หน้าแอป (HTML/CSS/JS/ไอคอน) ไว้ใช้ตอนเน็ตหลุด
   - ไม่ cache ข้อมูลจาก Supabase เด็ดขาด (ข้อมูลงานต้องสดเสมอ)
   - Network-first: มีเน็ตใช้ไฟล์ล่าสุด, ไม่มีเน็ตใช้ไฟล์ที่เก็บไว้
   เปลี่ยน CACHE_VERSION ทุกครั้งที่อัปเดตไฟล์ เพื่อล้าง cache เก่า
   ========================================================= */

const CACHE_VERSION = "acc-tracker-v70";

const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./due-days.js",
  "./app.js",
  "./space.js",
  "./navglass.js",
  "./shopee-core.js",
  "./shopee-bills.js",
  "./grab-bills.js",
  "./cloud.js",
  "./platform.js",
  "./platform.css",
  "./vat-core.js",
  "./vat.js",
  "./vat.css",
  "./audit-core.js",
  "./audit-report.js",
  "./audit.js",
  "./audit.css",
  "./company.js",
  "./company.css",
  "./mobile.js",
  "./mobile.css",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/favicon.svg",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key !== CACHE_VERSION)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // เฉพาะไฟล์ของแอปเอง: Supabase, CDN และโดเมนอื่นปล่อยผ่านตามปกติ
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    // no-cache: ถามเซิร์ฟเวอร์ทุกครั้งว่าไฟล์เปลี่ยนไหม (ไม่ใช้ cache ของเบราว์เซอร์ที่ค้างได้ ~10 นาทีหลัง merge)
    fetch(request, { cache: "no-cache" })
      .then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then(cache => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then(cached =>
          cached ||
          (request.mode === "navigate"
            ? caches.match("./index.html")
            : Response.error())
        ).then(result => result || Response.error())
      )
  );
});
