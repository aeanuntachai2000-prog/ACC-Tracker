/* วันหยุดราชการที่ใช้เลื่อนกำหนดส่ง (ครบกำหนดตรงวันหยุด → วันทำการถัดไป)
   ปี 2570 รวบรวมจากปฏิทินที่เผยแพร่ ณ 30 ธ.ค. 2569 ก่อนมีมติ ครม. ครบทั้งปี — เติมปีถัดไปที่นี่ */
const PUBLIC_HOLIDAYS = new Set([
  "2027-01-01", "2027-02-22", "2027-04-06", "2027-04-13", "2027-04-14", "2027-04-15",
  "2027-05-04", "2027-05-20", "2027-06-03", "2027-07-19", "2027-07-20", "2027-07-28",
  "2027-08-12", "2027-10-13", "2027-10-25", "2027-12-06", "2027-12-10", "2027-12-31"
]);

function nextWorkday(date) {
  const d = new Date(date);
  const iso = () => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  while (d.getDay() % 6 === 0 || PUBLIC_HOLIDAYS.has(iso())) d.setDate(d.getDate() + 1);
  return d;
}

/** ตารางกำหนดยื่นที่ผู้ใช้เลือกใช้ เริ่มกับแบบที่ครบกำหนดตั้งแต่ ม.ค. 2570 */
const usesDue2570 = date => date.getFullYear() >= 2027;

/** แบบประจำปี: ยื่นออนไลน์ได้อีก 8 วัน (30 พ.ค. → 7 มิ.ย. · 31 ส.ค. → 8 ก.ย.) */
function annualOnlineDue(legalDue) {
  if (!usesDue2570(legalDue)) return legalDue;
  const d = new Date(legalDue);
  d.setDate(d.getDate() + 8);
  return nextWorkday(d);
}
