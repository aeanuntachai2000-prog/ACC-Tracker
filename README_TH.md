# ACC TRACKER

เว็บแอป (PWA) ติดตามงานบัญชีและภาษีรายเดือนของหลายบริษัท ใช้ Supabase เป็นฐานข้อมูลและระบบ login

## ความสามารถ
- **Login** ด้วยอีเมล/รหัสผ่าน (Supabase Auth)
- **Dashboard** สรุปงานของ "เดือนภาษี" (เดือนก่อนเดือนที่เลือก) แยกตามสถานะ, % ความคืบหน้า (ไม่นับงาน "ไม่เกี่ยวข้อง"), งานค้าง, ดูรายบริษัท, เลื่อนเดือนได้
- **กำหนดส่ง** แบบรายเดือนแสดงเป็นเดือนถัดจากเดือนภาษี (ภ.พ.30 วันที่ 23, ภ.ง.ด. วันที่ 15)
- **Companies / Tasks** ดูรายการและเปลี่ยนสถานะงาน — ทุกการเปลี่ยนจะบันทึกลง `task_history`
- **Excel Import** อ่านชีต `รายการงาน` จากไฟล์ `AE_ACCOUNTING_WORK_TRACKER.xlsm` แยกเป็น ใหม่ / เปลี่ยนแปลง / ไม่เปลี่ยน / ไม่ถูกต้อง ต้องติ๊กอนุมัติก่อนบันทึก (ไม่แก้ไฟล์ Excel ต้นฉบับ) หลังบันทึกแอปโหลดข้อมูลใหม่และเทียบไฟล์เดิมให้อัตโนมัติ
- **PWA** ติดตั้งบนมือถือได้ เปิดหน้าแอปได้ตอนเน็ตหลุด (ข้อมูลงานต้องมีเน็ต)
- Calendar, Reports, Documents, Notifications, Settings — ยังเป็นโครงหน้า

## ตาราง Supabase ที่ใช้
`companies`, `work_tasks`, `task_types`, `task_statuses`, `task_history`
และ RPC `acc_apply_excel_changes`, `acc_insert_excel_new`

> ควรเปิด Row Level Security (RLS) ทุกตาราง เพราะ publishable key อยู่ในโค้ดฝั่งหน้าเว็บ

## โครงสร้างไฟล์
| ไฟล์ | หน้าที่ |
|---|---|
| `index.html` | โครงหน้าแอป |
| `app.js` | logic ทั้งหมด (auth, โหลดข้อมูล, dashboard, tasks, import) |
| `styles.css` | หน้าตา |
| `audit.js`, `audit-core.js`, `audit.css` | หน้า "ตรวจงบ" (หน้าจอ / กฎตรวจ / สีตามธีม) ข้อมูลเก็บในเครื่องเท่านั้น |
| `manifest.webmanifest`, `sw.js`, `icons/` | PWA |
| `diagnose_*.js`, `verify_*.js`, `inspect_*.js` | สคริปต์ตรวจข้อมูล (อ่านอย่างเดียว) วางรันใน Chrome DevTools > Snippets หลัง login — ไม่ใช่ส่วนของแอป |

## วิธีรันบนคอมพิวเตอร์
1. เปิดโฟลเดอร์ด้วย VS Code
2. ใช้ส่วนขยาย Live Server (หรือ local web server อื่น)
3. เปิด URL ที่ได้

> PWA / service worker ต้องเปิดผ่าน HTTPS หรือ localhost — เปิดไฟล์แบบ `file://` จะติดตั้งไม่ได้

## ติดตั้งบนโทรศัพท์
1. เปิด GitHub Pages ของ repo นี้ (หรือโฮสต์ HTTPS อื่น)
2. Android (Chrome): เมนู > Install app / Add to Home screen
3. iPhone (Safari): Share > Add to Home Screen

## อัปเดตเวอร์ชัน
เมื่อแก้ไฟล์ใดๆ ให้เปลี่ยน `CACHE_VERSION` ใน `sw.js` (เช่น `acc-tracker-v2`) เพื่อให้เครื่องที่ติดตั้งแอปไว้ดึงไฟล์ใหม่
