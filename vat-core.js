// ACC Tracker หน้า "ภาษีมูลค่าเพิ่ม": ส่วนอ่านตารางรายงาน คำนวณ ภ.พ.30 และเทียบ GL ไม่ยุ่งกับหน้าจอ ไม่เรียกฐานข้อมูล
// Pure logic: reading report grids, finding columns, VAT calculation, checks. No DOM here.
(function(root){
'use strict';
const TM=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const FULL=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const EN=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const r2=n=>Math.round((n+Number.EPSILON*Math.sign(n))*100)/100;
const p2=n=>String(n).padStart(2,'0');
// Private-use Thai glyphs that some PDF fonts emit
const PUA='ฐ\u0E34\u0E35\u0E36\u0E37\u0E48\u0E49\u0E4A\u0E4B\u0E4C\u0E48\u0E49\u0E4A\u0E4B\u0E4Cญ\u0E31\u0E4D\u0E47\u0E48\u0E49\u0E4A\u0E4B\u0E4C\u0E38\u0E39\u0E3A';
const clean=s=>String(s??'').replace(/[\uF700-\uF71A]/g,c=>PUA[c.charCodeAt(0)-0xF700]).replace(/[๐-๙]/g,c=>c.charCodeAt(0)-0x0E50).replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g,'').replace(/[\u00A0\s]+/g,' ').trim();
// Matching key: PDF text often loses tone marks or splits sara am, so compare without them
const key=s=>clean(s).toLowerCase().replace(/ำ/g,'า').replace(/[\u0E47-\u0E4E\s]/g,'');
function num(v){
  if(typeof v==='number')return isFinite(v)?v:null;
  let s=clean(v).replace(/[฿,\s]|บาท/g,'').replace(/[−–]/g,'-'); if(!s)return null; if(/^-+$/.test(s))return 0;
  let neg=false; if(/^\(.*\)$/.test(s)){neg=true;s=s.slice(1,-1)} if(/^\d.*-$/.test(s)){neg=true;s=s.slice(0,-1)}
  if(!/^-?(\d+\.?\d*|\.\d+)$/.test(s))return null; const n=parseFloat(s); return neg?-n:n;
}
const fixY=y=>y<100?(y>=50?y+2500-543:y+2000):y>2400?y-543:y;
function iso(y,m,d){y=fixY(y);if(y<2000||y>2100||m<1||m>12||d<1||d>new Date(y,m,0).getDate())return null;return `${y}-${p2(m)}-${p2(d)}`}
function monthName(s){const k=s.replace(/[.\s]/g,'').toLowerCase();for(let i=0;i<12;i++)if(k===FULL[i]||k===TM[i].replace(/\./g,'')||k.startsWith(EN[i])&&/^[a-z]+$/.test(k))return i+1;return 0}
function dat(v){
  if(typeof v!=='string')return null; const s=clean(v).replace(/[ T]\d{1,2}:\d\d(:\d\d)?.*$/,''); let m;
  if(m=s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/))return iso(+m[1],+m[2],+m[3]);
  if(m=s.match(/^(\d{1,2})[-\/. ](\d{1,2})[-\/. ](\d{2}|\d{4})$/))return iso(+m[3],+m[2],+m[1]);
  if(m=s.match(/^(\d{1,2})[-\/ ]*([ก-๙.]+|[A-Za-z]+\.?)[-\/ ]*(\d{2}|\d{4})$/)){const k=monthName(m[2]);return k?iso(+m[3],k,+m[1]):null}
  return null;
}
const MRX='('+FULL.concat(TM.map(x=>x.replace(/\./g,'\\.?'))).join('|')+')';
function periods(text){ // every month+year mentioned
  const s=clean(text),out=new Set();let m;
  const a=new RegExp(MRX+'\\s*(?:พ\\.?ศ\\.?|ปี)?\\s*[-_/]?\\s*(\\d{4}|\\d{2})(?!\\d)','g');
  while(m=a.exec(s)){const k=monthName(m[1]),y=fixY(+m[2]);if(k&&y>2000&&y<2100)out.add(`${y}-${p2(k)}`)}
  const b=/(?:^|[^\d\/])(?:(0?[1-9]|1[0-2])[-\/_](25\d\d|20\d\d)|(25\d\d|20\d\d)[-\/_]?(0[1-9]|1[0-2]))(?![\d\/])/g;
  while(m=b.exec(s)){const y=fixY(+(m[2]||m[3]));out.add(`${y}-${p2(+(m[1]||m[4]))}`)}
  // a year written only once: "เดือน ธันวาคม ปี 2569"
  if(!out.size){const c=s.match(new RegExp('เดือน(?:ภาษี)?\\s*:?\\s*'+MRX)),y=s.match(/(25\d\d|20\d\d)/);if(c&&y)out.add(`${fixY(+y[1])}-${p2(monthName(c[1]))}`)}
  // day ranges "01/12/2569 - 31/12/2569"
  if(!out.size){const d=/(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/g;while(m=d.exec(s)){const x=iso(+m[3],+m[2],+m[1]);if(x)out.add(x.slice(0,7))}}
  return [...out];
}
const FIELDS=[
 ['date','วันที่ใบกำกับ',['วันเดือนปี','วันที่','ว/ด/ป','วดป','date']],
 ['doc','เลขที่ใบกำกับ',['เลขที่ใบกำกับ','เลขที่เอกสาร','เล่มที่/เลขที่','เล่มที่','เลขที่','invoiceno','docno','invoice','documentno','taxinvoice']],
 ['party','ชื่อผู้ซื้อ / ผู้ขาย',['ชื่อผู้ซื้อ','ชื่อผู้ขาย','ชื่อลูกค้า','ผู้จำหน่าย','ผู้ขาย','ผู้ซื้อ','ลูกค้า','ชื่อ','คู่ค้า','name','customer','vendor','supplier']],
 ['tax','เลขผู้เสียภาษี',['เลขประจำตัวผู้เสียภาษี','เลขผู้เสียภาษี','ประจำตัวผู้เสีย','taxid','taxno']],
 ['base','มูลค่าก่อน VAT',['มูลค่าสินค้า','มูลค่าก่อน','มูลค่า','ก่อนvat','ก่อนภาษี','ฐานภาษี','ยอดก่อน','จำนวนเงินก่อน','taxbase','base','amountbefore','netamount','subtotal']],
 ['vat','จำนวนภาษี (VAT)',['ภาษีมูลค่าเพิ่ม','จำนวนภาษี','จำนวนเงินภาษี','ภาษีซื้อ','ภาษีขาย','vat','ภาษี','taxamount']],
 ['total','ยอดรวม VAT',['จำนวนเงินรวม','ยอดรวม','รวมทั้งสิ้น','รวมเงิน','รวม','total','grandtotal','amountincl']],
 ['zero','มูลค่าอัตรา 0%',['อัตราศูนย์','อัตรา0','ร้อยละ0','vat0','0%','ส่งออก']],
 ['exempt','มูลค่ายกเว้น / ไม่มี VAT',['ยกเว้น','ไม่มีภาษี','ไม่คิดภาษี','nonvat','exempt']]];
const FK=FIELDS.map(f=>[f[0],f[2].map(key)]);
const TOTRX=/^(รวม|ยอดรวม|รวมทั้งสิ้น|ผลรวม|ยอดยกมา|ยอดยกไป|ยกมา|ยกไป|total|grandtotal|subtotal|sum)/;
const DR=/^(เดบิต|เดบิท|debit|dr\.?)/,CR=/^(เครดิต|credit|cr\.?)$|^(เครดิต|credit)/;
const blank=v=>v===null||v===undefined||v==='';
function sideOf(text){const k=key(text);const b=['ภาษีซื้อ','purchase','inputtax','inputvat'].some(x=>k.includes(key(x))),s=['ภาษีขาย','sale','outputtax','outputvat'].some(x=>k.includes(key(x)));return b===s?null:b?'p':'s'}
// Excel dates left as plain numbers, or a day-of-month column under a report that names its month
function fixDates(grid,period){
  const W=Math.max(0,...grid.map(r=>r.length)),ks=FK[0][1];
  for(let c=0;c<W;c++){const h=grid.findIndex((r,i)=>i<40&&typeof r[c]==='string'&&ks.some(k=>key(r[c]).includes(k)));if(h<0)continue;
    const v=grid.slice(h+1).map(r=>r[c]).filter(x=>!blank(x)&&num(x)!==null).map(num);if(!v.length||grid.slice(h+1).some(r=>dat(r[c])))continue;
    const all=f=>v.filter(f).length>=v.length*.8,ser=all(x=>x>36500&&x<73500),day=!ser&&period&&all(x=>Number.isInteger(x)&&x>=1&&x<=31);if(!ser&&!day)continue;
    for(let i=h+1;i<grid.length;i++){const x=blank(grid[i][c])?null:num(grid[i][c]);if(x===null)continue;if(ser){const d=new Date(Date.UTC(1899,11,30)+Math.floor(x)*864e5);grid[i][c]=iso(d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate())||grid[i][c]}else grid[i][c]=iso(+period.slice(0,4),+period.slice(5),x)||grid[i][c]}}
}
function analyze(grid,name){
  {const a=periods(grid.slice(0,8).map(r=>r.map(clean).join(' ')).join('\n')),b=a.length?a:periods(name.replace(/\.[^.]+$/,''));fixDates(grid,b.length===1?b[0]:'')}
  const W=Math.max(0,...grid.map(r=>r.length)),H=grid.length;
  // The real date column is the one with most dates; a print date in the page header must not count as data
  const tot=r=>r.some(v=>typeof v==='string'&&TOTRX.test(key(v))),dc=Array(W).fill(0);
  for(const r of grid)if(!tot(r))r.forEach((v,c)=>{if(dat(v))dc[c]++});
  const mode=dc.indexOf(Math.max(...dc,0)),hasD=dc[mode]>0,near7=r=>{const n=r.map(v=>blank(v)?null:num(v)).filter(x=>x);return n.some(a=>n.some(b=>a!==b&&Math.abs(b-a*.07)<=Math.max(.02,Math.abs(a)*.0005)))};
  let score=grid.map(r=>{const n=r.some((v,c)=>c!==mode&&!blank(v)&&num(v)!==null);return hasD&&dat(r[mode])&&n?1:0});
  if(!hasD||score.indexOf(1)<0)score=grid.map(r=>near7(r)&&!tot(r)?1:0);
  // Isolated header lines above the table can still hold a date in that column: start where the headings end
  {const h=grid.findIndex((r,i)=>i<40&&FK.filter(([,ks])=>r.some(v=>typeof v==='string'&&!dat(v)&&ks.some(k=>key(v).includes(k)))).length>=3&&r.filter(v=>!blank(v)).length>=3);if(h>=0&&score.slice(h).includes(1))for(let i=0;i<h;i++)score[i]=0}
  let first=score.indexOf(1); const dataRows=[];for(let i=0;i<H;i++)if(score[i])dataRows.push(i);
  if(first<0){first=Math.min(H,1)}
  const heads=[];
  for(let c=0;c<W;c++){const t=[];for(let r=first-1;r>=Math.max(0,first-4);r--){const v=clean(grid[r][c]);if(!v||num(v)!==null&&!/0%/.test(v)||/^รายงาน|^บริษัท|^หน้า|เดือนภาษี|^[-=_<>.\s]+$|^ชื่อผู้ประกอบการ|^ชื่อสถานประกอบการ/.test(v))continue;const filled=grid[r].filter(x=>!blank(x)).length;if(filled<2)continue;t.unshift(v)}heads.push(t.join(' '))}
  const S=dataRows.slice(0,300),col=c=>S.map(r=>grid[r][c]);
  const frac=(c,f)=>{const v=col(c).filter(x=>!blank(x));return v.length?v.filter(f).length/v.length:0};
  const isD=[],isN=[],filled=[];for(let c=0;c<W;c++){isD[c]=frac(c,v=>!!dat(v));isN[c]=frac(c,v=>num(v)!==null);filled[c]=col(c).filter(x=>!blank(x)).length/(S.length||1)}
  const map={},used=new Set(),cand=[];
  FK.forEach(([f,ks])=>{for(let c=0;c<W;c++){const h=key(heads[c]);if(!h)continue;let s=0;ks.forEach((k,i)=>{if(h.includes(k))s=Math.max(s,40-i*2+k.length)});if(!s)continue;
    if(f==='date'){if(isD[c]<.6)continue;s+=20}
    else if(['base','vat','total','zero','exempt'].includes(f)){if(filled[c]&&isN[c]<.7)continue;if(!filled[c]&&!['zero','exempt'].includes(f))continue}
    else if(f==='doc'||f==='party'){if(isD[c]>.6||f==='party'&&isN[c]>.8)continue;if(/ผู้เสียภาษี|taxid/.test(h)&&!/ใบกำกับ/.test(h))continue;if(f==='doc'&&/^(ลำดับ|ที่|no\.?)$/.test(h))continue}
    if(f==='base'&&/ยกเว้น|อัตราศูนย์|อัตรา0|0%|nonvat|รวมภาษี|ภาษีมูลค่าเพิ่ม/.test(h)&&!/ก่อน/.test(h))s-=45;
    if(f==='vat'&&/ก่อน|ไม่รวม|รวมภาษี|ยกเว้น|ผู้เสีย|ใบกากับ/.test(h))s-=60;
    if(f==='total'&&/ก่อน/.test(h))s-=50;
    if(s>0)cand.push([s,f,c])}});
  cand.sort((a,b)=>b[0]-a[0]);for(const [,f,c] of cand)if(!(f in map)&&!used.has(c)){map[f]=c;used.add(c)}
  if(!('date' in map)){let b=-1;for(let c=0;c<W;c++)if(isD[c]>.7&&(b<0||filled[c]>filled[b]))b=c;if(b>=0){map.date=b;used.add(b)}}
  // The 7% relation between two columns is stronger evidence than any heading
  const rel=(a,b)=>{let ok=0,n=0;for(const r of S){const x=num(grid[r][a]),y=num(grid[r][b]);if(!x||!y)continue;n++;if(Math.abs(y-x*.07)<=Math.max(.05,Math.abs(x)*.0005))ok++}return n>=Math.max(1,S.length*.3)?ok/n:0};
  let best=[0];for(let a=0;a<W;a++)if(isN[a]>.7)for(let b=0;b<W;b++)if(a!==b&&isN[b]>.7){const q=rel(a,b);if(q>best[0])best=[q,a,b]}
  let sure=false;
  if(best[0]>=.6){const cur='base' in map&&'vat' in map?rel(map.base,map.vat):0;if(cur<.6){for(const f of Object.keys(map))if(map[f]===best[1]||map[f]===best[2])delete map[f];map.base=best[1];map.vat=best[2]}sure=true}
  if(!('tax' in map))for(let c=0;c<W;c++)if(!Object.values(map).includes(c)&&frac(c,v=>/^\d{13}$/.test(clean(v).replace(/[-\s]/g,'')))>.6){map.tax=c;break}
  if(!('doc' in map)){let b=[.8];for(let c=0;c<W;c++)if(!Object.values(map).includes(c)&&isD[c]<.5&&filled[c]>.8){const v=col(c).map(clean),q=v.filter(x=>/\d{2,}/.test(x)&&!/^[\d,.()-]+\.\d\d$/.test(x)&&x.length>=4).length/v.length*new Set(v).size/v.length;if(q>b[0])b=[q,c]}if(b.length>1)map.doc=b[1]}
  const top=grid.slice(0,first).map(r=>r.map(clean).filter(Boolean).join(' ')).join('\n');
  const hk=key(heads.join(' ')),bn=key(name);const side=sideOf(top)||sideOf(name)||sideOf(heads.join(' '))||(x=>x[0]===x[1]?null:x[0]?'s':'p')([/ผูซือ|ลูกคา|customer/.test(hk),/ผูขาย|ผูจาหนาย|vendor|supplier/.test(hk)])||(x=>x[0]===x[1]?null:x[0]?'s':'p')([bn.includes('ขาย'),bn.includes('ซือ')]);
  let ps=periods(top);if(ps.length!==1){const q=periods(name.replace(/\.[^.]+$/,''));if(!ps.length&&q.length)ps=q}
  return {grid,first,W,heads,map,side,period:ps.length===1?ps[0]:'',periods:ps,sure,n:dataRows.length,sig:heads.map(key).join('|')};
}
// Turn rows into entries; also reports skipped rows and the total printed in the report
function extract(a,map,side,period){
  const out=[],skipped=[],cancelled=[],totals=[],noD=!('date' in map)&&!!period,g=(r,f)=>f in map&&map[f]!==''&&map[f]>=0?r[map[f]]:null;
  for(let i=a.first;i<a.grid.length;i++){
    const r=a.grid[i];if(!r||r.every(blank))continue;
    const d=dat(g(r,'date')),b=num(g(r,'base')),v=num(g(r,'vat')),t=num(g(r,'total')),z=num(g(r,'zero')),e=num(g(r,'exempt')),doc=clean(g(r,'doc'));
    const isTot=r.some(x=>typeof x==='string'&&TOTRX.test(key(x)))&&(!doc||TOTRX.test(key(doc))||!d&&!noD);
    const hasN=[b,v,t,z,e].some(x=>x!==null);
    if(isTot){if(hasN)totals.push({row:i+1,b,v,t,z,e});continue}
    if(!hasN)continue;
    if(/^\*/.test(doc)){cancelled.push(i+1);continue} // Express marks cancelled invoices with *
    if(!d&&!doc&&!noD){if([b,v,t].some(x=>x))(totals.push({row:i+1,b,v,t,z,e,guess:1}));continue}
    if(!d&&!noD&&num(doc)!==null&&b===null&&v===null)continue;
    let base=b,vat=v,calc=0;
    if(base===null&&t!==null&&!z&&!e){if(vat!==null)base=r2(t-vat);else{vat=r2(t*7/107);base=r2(t-vat);calc=1}}
    if(base===null)base=0; if(vat===null){vat=z||e?0:r2(base*.07);if(base)calc=1}
    const mk=(base,vat,kind)=>({type:side,date:d||'',doc,party:clean(g(r,'party')),tax:clean(g(r,'tax')).replace(/[-\s]/g,''),base:r2(base),vat:r2(vat),kind,per:period||(d?d.slice(0,7):''),row:i+1,...(calc?{calc:1}:{})});
    const n=out.length;
    if(base||vat)out.push(mk(base,vat,vat?'7':side==='s'?'?':'n'));
    if(z)out.push(mk(z,0,side==='s'?'0':'n')); if(e)out.push(mk(e,0,side==='s'?'e':'n'));
    if(out.length===n)skipped.push(i+1);
  }
  const sb=r2(out.filter(x=>x.vat||!('zero' in map||'exempt' in map)).reduce((s,x)=>s+x.base,0)),sv=r2(out.reduce((s,x)=>s+x.vat,0));
  const real=totals.filter(t=>t.v!==null||t.b!==null),near=(x,y)=>x===null||Math.abs(x-y)<.02;
  const hit=real.find(t=>near(t.v,sv)&&near(t.b,sb)&&(t.v!==null||t.b!==null)),last=real.filter(t=>!t.guess).pop()||real[real.length-1];
  return {rows:out,skipped,cancelled,sb,sv,total:!real.length?null:hit?{ok:true}:{ok:false,b:last.b,v:last.v,row:last.row}};
}
const addM=(p,n)=>{const [y,m]=p.split('-').map(Number),d=new Date(y,m-1+n,1);return `${d.getFullYear()}-${p2(d.getMonth()+1)}`};
const diffM=(a,b)=>{const [y,m]=a.split('-').map(Number),[Y,M]=b.split('-').map(Number);return (Y-y)*12+M-m};
const label=p=>{if(!p)return '–';const [y,m]=p.split('-').map(Number);return `${TM[m-1]} ${y+543}`};
const thD=d=>{if(!d)return '–';const [y,m,x]=d.split('-').map(Number);return `${x} ${TM[m-1]} ${y+543}`};
function due(p,cfg){ // e-filing extension covers forms whose statutory date falls on or before cfg.ext
  const [y,m]=addM(p,1).split('-').map(Number);const on=cfg.online&&`${y}-${p2(m)}-15`<=cfg.ext;const d=new Date(y,m-1,on?23:15);
  while(d.getDay()%6===0)d.setDate(d.getDate()+1);return `${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}`}
const late=e=>e.type==='p'&&e.date&&e.per?(k=>k>6?'late':k<0?'early':'')(diffM(e.date.slice(0,7),e.per)):'';
const counts=e=>e.type==='s'||e.claim!==false&&e.kind!=='n'&&!late(e);
function calc(c){
  const ms=Array.from({length:12},(_,i)=>addM(c.start,i));let cf=r2(+c.open||0);const by={};
  const o=ms.map(p=>by[p]={p,sales:0,zero:0,exempt:0,out:0,buy:0,inn:0,ns:0,np:0});
  for(const e of c.rows){const m=by[e.per];if(!m)continue;if(e.type==='s'){m.ns++;m.sales+=e.base;m.out+=e.vat;if(e.kind==='0')m.zero+=e.base;if(e.kind==='e'||e.kind==='?')m.exempt+=e.base}else{m.np++;if(counts(e)){m.buy+=e.base;m.inn+=e.vat}}}
  for(const m of o){for(const k of['sales','zero','exempt','out','buy','inn'])m[k]=r2(m[k]);m.taxable=r2(m.sales-m.zero-m.exempt);
    m.d=r2(m.out-m.inn);m.bf=cf;const net=r2(m.d-cf);m.pay=Math.max(0,net);m.credit=Math.max(0,-net);m.refund=!!(c.refund||{})[m.p];cf=m.refund?0:m.credit;m.due=due(m.p,c);m.has=m.ns+m.np>0}
  return o;
}
const RECON=[['glS','ยอดขายตาม GL','sales'],['glO','ภาษีขายตาม GL','out'],['glI','ภาษีซื้อตาม GL','inn'],['fS','ยอดขายใน ภ.พ.30 ที่ยื่น','sales'],['fO','ภาษีขายใน ภ.พ.30 ที่ยื่น','out'],['fI','ภาษีซื้อใน ภ.พ.30 ที่ยื่น','inn'],['fN','ภาษีสุทธิที่ยื่น (ชำระเกินใส่ลบ)',m=>r2(m.pay-m.credit)]];
const target=(k,m)=>typeof k==='function'?k(m):m[k];
function checks(c,ms,today){
  const L=[],add=(id,sev,title,detail,ids,per)=>L.push({id,sev,title,detail,ids:ids||[],per:per||''}),f=n=>n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const seen={};for(const e of c.rows){const d=e.doc.toLowerCase().replace(/\s/g,'');if(!d)continue;const k=e.type+'|'+d+'|'+(e.type==='p'?(e.tax||key(e.party)):'');(seen[k]=seen[k]||[]).push(e)}
  for(const k in seen){const g=seen[k];const rows=new Set(g.map(e=>e.src+'#'+e.row));if(rows.size<2)continue;const same=g.every(e=>e.date===g[0].date&&e.vat===g[0].vat);
    add('dup:'+k,same?2:1,`ใบกำกับซ้ำ ${g[0].doc}`,`${g[0].type==='s'?'ภาษีขาย':'ภาษีซื้อ'} พบ ${rows.size} ครั้ง งวด ${[...new Set(g.map(e=>label(e.per)))].join(', ')} ภาษีใบละ ${[...new Set(g.map(e=>f(e.vat)))].join(' / ')}`,g.map(e=>e.id),g[g.length-1].per)}
  const lo=ms[0].p,hi=ms[11].p;
  for(const e of c.rows){const w=`${e.type==='s'?'ภาษีขาย':'ภาษีซื้อ'} ${e.party||''} ${thD(e.date)}`,n=e.doc||'(ไม่มีเลขที่)';
    if(!e.per||e.per<lo||e.per>hi)add('out:'+e.id,2,`${n} อยู่นอก 12 งวด`,`${w} จึงไม่ถูกนับในผลกระทบ`,[e.id]);
    if(!e.date)add('nod:'+e.id,1,`${n} ไม่มีวันที่`,w,[e.id],e.per);
    if(!e.doc)add('non:'+e.id,1,'ไม่มีเลขที่ใบกำกับ',`${w} ภาษี ${f(e.vat)}`,[e.id],e.per);
    const l=late(e);if(l==='late')add('late:'+e.id,2,`${n} ใช้สิทธิเกิน 6 เดือน`,`${w} นำมาใช้งวด ${label(e.per)} ภาษี ${f(e.vat)} บาท ไม่นับให้`,[e.id],e.per);
    if(l==='early')add('early:'+e.id,2,`${n} ใช้สิทธิก่อนเดือนใบกำกับ`,`${w} อยู่ในงวด ${label(e.per)} ไม่นับให้`,[e.id],e.per);
    if(e.type==='s'&&e.date&&e.per&&e.date.slice(0,7)!==e.per)add('sper:'+e.id,1,`${n} วันที่ไม่ตรงงวด`,`${w} แต่อยู่ในงวด ${label(e.per)}`,[e.id],e.per);
    if(e.kind==='7'&&Math.abs(e.vat-e.base*.07)>1)add('rate:'+e.id,1,`${n} ภาษีไม่เท่ากับ 7%`,`${w} มูลค่า ${f(e.base)} ภาษี ${f(e.vat)} ควรเป็น ${f(r2(e.base*.07))}`,[e.id],e.per);
    if(e.kind==='?')add('kind:'+e.id,1,`${n} ขายโดยไม่มีภาษี`,`${w} มูลค่า ${f(e.base)} นับเป็นยกเว้นไว้ก่อน เลือก 0% หรือ ยกเว้น`,[e.id],e.per);
    if(/^(cn|cr|ลน|ลด)|ใบลดหนี้/i.test(e.doc+' '+e.party)&&e.vat>0)add('cn:'+e.id,1,`${n} อาจเป็นใบลดหนี้`,`${w} แต่ยอดเป็นบวก ${f(e.vat)}`,[e.id],e.per);
    if(e.type==='p'&&e.tax&&!/^\d{13}$/.test(e.tax))add('tax:'+e.id,1,`${n} เลขผู้เสียภาษีไม่ครบ 13 หลัก`,`${w} เลขที่อ่านได้ ${e.tax}`,[e.id],e.per);
  }
  const cur=today.slice(0,7),lastHas=ms.filter(m=>m.has).pop();
  if(lastHas)for(const m of ms){if(m.p>=cur&&m.p>=lastHas.p||m.p>lastHas.p&&m.p>=cur)continue;const x=[!m.ns&&'ภาษีขาย',!m.np&&'ภาษีซื้อ'].filter(Boolean);if(x.length)add('miss:'+m.p+x.length+(m.ns?'p':'s'),x.length===2?2:1,`งวด ${label(m.p)} ยังไม่มีรายงาน${x.join('และ')}`,'ถ้าเดือนนั้นไม่มีรายการจริง กดตรวจแล้วได้เลย',[],m.p)}
  const V=c.recon||{};
  for(const m of ms)for(const [k,t,s] of RECON){const v=(V[k]||{})[m.p];if(typeof v!=='number'||/^gl/.test(k)&&!(k==='glI'?m.np:m.ns))continue;const d=r2(v-target(s,m));if(Math.abs(d)>(c.tol??1))add(`rec:${k}:${m.p}:${d}`,2,`${t} งวด ${label(m.p)} ไม่ตรง`,`ต่างจากรายงาน ${d>0?'+':''}${f(d)} บาท`,[],m.p)}
  return L.sort((a,b)=>b.sev-a.sev||(a.per<b.per?-1:1));
}
// PDF: text items -> lines -> columns found from the empty vertical gaps shared by the data lines
function pdfGrid(pages){
  const lines=[];
  for(const items of pages){const it=items.map(i=>({s:clean(i.str),x:i.x,y:i.y,w:i.w,h:i.h||8})).filter(i=>i.s).sort((a,b)=>b.y-a.y||a.x-b.x);let L=null;
    for(const i of it){if(!L||Math.abs(L.y-i.y)>Math.max(2.2,i.h*.35)){L={y:i.y,i:[]};lines.push(L)}L.i.push(i)}}
  for(const L of lines)L.i.sort((a,b)=>a.x-b.x);
  const isData=L=>!TOTRX.test(key(L.i.map(i=>i.s).join('')))&&L.i.some(i=>dat(i.s)||/^\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}\b/.test(i.s))&&L.i.some(i=>/^\(?-?[\d,]+\.\d\d\)?-?$/.test(i.s));
  const D=lines.filter(isData);if(!D.length)return lines.map(L=>[L.i.map(i=>i.s).join(' ')]);
  const X=Math.ceil(Math.max(...lines.flatMap(L=>L.i.map(i=>i.x+i.w))))+2,cov=new Float64Array(X);
  for(const L of D){const s=new Set();for(const i of L.i)for(let x=Math.max(0,Math.floor(i.x));x<=i.x+i.w&&x<X;x++)s.add(x);for(const x of s)cov[x]++}
  const th=D.length*.04,cols=[];let a=-1;for(let x=0;x<=X;x++){const on=x<X&&cov[x]>th;if(on&&a<0)a=x;if(!on&&a>=0){cols.push([a,x]);a=-1}}
  // Ledgers: an account may use only one side, so give the empty debit or credit heading its own column
  const H=lines.find(L=>L.i.some(i=>DR.test(key(i.s)))&&L.i.some(i=>CR.test(key(i.s))));
  if(H){for(const i of H.i)if(DR.test(key(i.s))||CR.test(key(i.s))||/คงเหลือ|balance/.test(key(i.s))){const m=i.x+i.w/2;if(!cols.some(([p,q])=>i.x<q+2&&i.x+i.w>p-2))cols.push([i.x,i.x+i.w])}cols.sort((a,b)=>a[0]-b[0])}
  // Few rows can share a word gap inside a name: rejoin narrow gaps when both sides are plain words
  const words=k=>{let n=0,g=0;for(const L of D)for(const i of L.i){const m=i.x+i.w/2;if(m>=cols[k][0]&&m<=cols[k][1]){n++;if(/\d/.test(i.s)||i.s.length<2)g++}}return n&&g/n<.2};
  for(let k=cols.length-2;k>=0;k--)if(cols[k+1][0]-cols[k][1]<6&&words(k)&&words(k+1)){cols[k][1]=cols[k+1][1];cols.splice(k+1,1)}
  return lines.map(L=>{const r=cols.map(()=>'');for(const i of L.i){const m=i.x+i.w/2;let b=0,bd=1e9;cols.forEach(([p,q],k)=>{const ov=Math.min(q,i.x+i.w)-Math.max(p,i.x),d=ov>0?-ov:m<p?p-m:m-q;if(d<bd){bd=d;b=k}});r[b]=r[b]?r[b]+' '+i.s:i.s}return r});
}
// Fixed-width text reports: treat character positions as x (Thai marks above/below take no width)
function textGrid(t){const L=t.replace(/\f/g,'\n').split(/\r?\n/);return pdfGrid([L.map((s,y)=>{const o=[];let x=0,cur=null,gap=0;for(const ch of s){const w=/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(ch)?0:1;if(ch===' '||ch==='\t'){gap++;x++;continue}if(!cur||gap>0){cur={str:'',x:x*7,y:-y*12,w:0,h:8};o.push(cur)}cur.str+=ch;x+=w;cur.w=x*7-cur.x-1;gap=0}return o}).flat()])}
// Shape of a file with every letter and digit masked, safe to share when a report cannot be read
function shape(grid){const hs=FIELDS.flatMap(f=>f[2]).concat(['รายงาน','เดือน','เดบิต','เครดิต','คงเหลือ','ยกมา','ภาษีขาย','ภาษีซื้อ','บัญชี','คำอธิบาย','สมุดรายวัน','ลำดับ','สาขา','หมายเหตุ','รวม']).map(key);return grid.slice(0,14).concat(grid.length>14?[['…']]:[],grid.slice(Math.max(14,grid.length-4))).map(r=>r.map(v=>{const s=clean(v);return s.length<40&&!/\d{4}/.test(s)&&!/บริษัท|หจก|ร้าน/.test(s)&&hs.some(k=>key(s).includes(k))?s:s.replace(/\d/g,'9').replace(/[ก-ฮ]/g,'ก').replace(/[ะ-ฺเ-๎]/g,'').replace(/[A-Za-z]/g,'A')}).join(' | ')).join('\n')}
// ---- General ledger (แยกประเภท): account headings followed by dated entries, or one account code per row
const gnum=v=>num(typeof v==='string'?v.replace(/\s*(cr|dr)\.?$/i,''):v);
const isGL=g=>g.slice(0,60).some(r=>r.some(v=>typeof v==='string'&&DR.test(key(v)))&&r.some(v=>typeof v==='string'&&CR.test(key(v))));
const ROLES={glO:'ภาษีขาย',glI:'ภาษีซื้อ',glS:'รายได้จากการขาย'};
function roleOf(code,name){const k=key(name);if(/ภาษีขาย|outputvat|outputtax/.test(k))return /ยังไม|รอ|พัก|ไมถึง/.test(k)?'':'glO';if(/ภาษีซือ|inputvat|inputtax/.test(k))return /ยังไม|รอ|พัก|ไมถึง|ขอคืนไมได|ต้องห้าม|ตองหาม/.test(k)?'':'glI';if(/^4/.test(code)&&/^(รายได|ขาย|คาบริการ|sale|service|revenue)/.test(k)&&!/ดอกเบีย|อืน|other|interest/.test(k))return 'glS';return ''}
const CODE=/^(?:เลขที่บัญชี|รหัสบัญชี|ชื่อบัญชี|บัญชีเลขที่|บัญชี|account(?: no\.?| code)?)?\s*:?\s*(\d{1,6}(?:[-.]\d{1,6})*)\s*[:\-]?\s+(.+)$/i;
function glParse(grid){
  const h=grid.findIndex(r=>r.some(v=>typeof v==='string'&&DR.test(key(v)))&&r.some(v=>typeof v==='string'&&CR.test(key(v))));if(h<0)return null;
  const W=Math.max(...grid.map(r=>r.length)),H=Array.from({length:W},(_,c)=>key([h-1,h,h+1].map(i=>grid[i]&&typeof grid[i][c]==='string'&&!dat(grid[i][c])?grid[i][c]:'').join(' '))),hr=grid[h].map(v=>typeof v==='string'?key(v):'');
  const cD=hr.findIndex(x=>DR.test(x)),cC=hr.findIndex(x=>CR.test(x)),cB=hr.findIndex(x=>/คงเหลือ|balance/.test(x));
  const dc=Array(W).fill(0);grid.forEach((r,i)=>i>h&&r.forEach((v,c)=>{if(dat(v))dc[c]++}));const cT=dc.indexOf(Math.max(...dc));if(!dc[cT])return {empty:true};
  const cA=H.findIndex((x,c)=>/เลขที่บัญชี|เลขทีบัญชี|รหัสบัญชี|accountcode|accountno|acccode|accno/.test(x)&&grid.slice(h+1).filter(r=>dat(r[cT])&&/^\d{3,}([-.]\d+)*$/.test(clean(r[c]))).length>dc[cT]*.6),cN=cA<0?-1:H.findIndex((x,c)=>c!==cA&&/ชือบัญชี|accountname/.test(x));
  let cV=H.findIndex((x,c)=>c!==cA&&c!==cT&&/ใบสาคัญ|เลขทีเอกสาร|เลขที|voucher|docno/.test(x)&&!/บัญชี/.test(x));
  const cS=hr.findIndex(x=>/^(สถานะ|status)$/.test(x));let gone=0;
  const acc=[],by={};let cur=null,last=null,d='';const get=(code,name)=>{let a=by[code];if(!a){a=by[code]={code,name,role:roleOf(code,name),rows:[],tot:[],bal:[0,0]};acc.push(a)}return a};
  for(let i=0;i<grid.length;i++){const r=grid[i];if(r.every(blank)||i===h)continue;const t=dat(r[cT]),line=clean(r.filter(x=>!blank(x)).join(' ')),dr=gnum(r[cD]),cr=gnum(r[cC]),cells=r.map(v=>typeof v==='string'?key(v):'');
    if(!t&&cA<0&&i>h){const m=line.match(CODE);if(m&&m[1].replace(/\D/g,'').length>=3&&/[ก-๙A-Za-z]{2}/.test(m[2])){const n=m[2].replace(/\(ต่อ\)|ยอดยกมา.*|\s-?[\d,]+\.\d\d.*$/g,'').trim();if(/[ก-๙A-Za-z]{2}/.test(n)&&!/^(ถึง|ถนน|หมู่|ถ\.|ซอย|แขวง|ม\.)/.test(n)){cur=get(m[1],n);last=null;if(cB>=0&&gnum(r[cB])!==null)cur.pb=gnum(r[cB]);continue}}}
    if(i<h)continue;
    if(cells.some(x=>/^(ยอดยกมา|ยกมา|ยอดยกไป|ยกไป|ยอดคงเหลือยกมา|broughtforward|openingbalance)/.test(x))){last=null;if(cur&&cB>=0&&gnum(r[cB])!==null)cur.pb=gnum(r[cB]);continue}
    if(cA>=0&&t){const code=clean(r[cA]);if(code)cur=get(code,clean(r[cN]))}
    if(!cur)continue;
    const doc0=cV>=0?clean(r[cV]):'',rest=r.map((v,c)=>c===cT||c===cD||c===cC||c===cB||c===cA||c===cN||c===cS||blank(v)?'':clean(v)).filter(Boolean).join(' '),doc=/\d/.test(doc0)&&!dat(doc0)?doc0:(rest.match(/[A-Za-zก-ฮ]{0,5}[-\/]?\d{2,}[-\/\d]*/)||[''])[0];
    if(!dr&&!cr){if(last&&!t&&rest&&!/^[-=_.\s]+$/.test(rest)&&!TOTRX.test(key(rest))&&!/^หน้า|^รายงาน/.test(rest)&&last.text.length<200)last.text+=' '+rest;continue}
    if(cells.some(x=>TOTRX.test(x))&&!t||!t&&!doc){cur.tot.push([dr||0,cr||0]);last=null;continue}
    if(t)d=t;if(!d)continue;if(cS>=0&&/^c$/i.test(clean(r[cS]))){gone++;last=null;continue}last={date:d,doc,text:rest,dr:r2(dr||0),cr:r2(cr||0)};cur.rows.push(last);
    if(cB>=0){const b=gnum(r[cB]);if(b!==null){if(cur.pb!==undefined){cur.bal[1]++;const g=Math.abs(last.dr-last.cr);if(Math.abs(Math.abs(b-cur.pb)-g)<.02||Math.abs(Math.abs(b)+Math.abs(cur.pb)-g)<.02)cur.bal[0]++}cur.pb=b}}
  }
  for(const a of acc){a.dr=r2(a.rows.reduce((s,e)=>s+e.dr,0));a.cr=r2(a.rows.reduce((s,e)=>s+e.cr,0));const hit=a.tot.some(t=>Math.abs(t[0]-a.dr)<.02&&Math.abs(t[1]-a.cr)<.02);a.ok=hit||a.bal[1]>0&&a.bal[0]===a.bal[1]?true:a.tot.length||a.bal[1]?false:null}
  const ds=acc.flatMap(a=>a.rows.map(e=>e.date)).sort(),ps=periods(grid.slice(0,h).map(r=>r.map(clean).join(' ')).join(' ')),span=[];const rx=/(\d{1,2}\/\d{1,2}\/\d{2,4})\s*(?:ถึง|-|to)\s*(?:วันที่\s*)?(\d{1,2}\/\d{1,2}\/\d{2,4})/i,m=clean(grid.slice(0,h+1).map(r=>r.map(clean).join(' ')).join(' ')).match(rx);if(m&&dat(m[1])&&dat(m[2]))span.push(dat(m[1]).slice(0,7),dat(m[2]).slice(0,7));
  const all=[...(span.length?span:ps),...ds.map(x=>x.slice(0,7))].sort();
  return {acc:acc.filter(a=>a.rows.length),from:all[0],to:all[all.length-1],gone};
}
const nd=s=>String(s||'').toLowerCase().replace(/[^0-9a-zก-๙]/g,'');
const amt=(e,role)=>role==='glI'?r2(e.dr-e.cr):r2(e.cr-e.dr);
// Month-end entries that clear VAT accounts, and year-end closing of income, are not sales or purchases
function closing(c){
  const G=c.gl;if(!G)return;const docs=new Set(c.rows.map(e=>nd(e.doc)).filter(Boolean)),by={};
  for(const e of G.rows){const role=(G.acc[e.a]||{}).role;e.auto=false;if(role)(by[e.a+'|'+e.date.slice(0,7)]=by[e.a+'|'+e.date.slice(0,7)]||[]).push(e)}
  const yr={};for(const k in by){const L=by[k],a=k.split('|')[0],role=G.acc[a].role,pos=r2(L.reduce((s,e)=>s+Math.max(0,amt(e,role)),0)),net=(yr[a]=yr[a]||{pos:0,L:[]});net.pos=r2(net.pos+pos);net.L.push(...L);
    const neg=L.filter(e=>amt(e,role)<0&&!docs.has(nd(e.doc)));for(const e of neg)if(/ปิดบัญชี|ปิดภาษี|ล้างภาษี|โอนภาษี|ปิดยอด|ภ\.?พ\.? ?30|สรรพากร|ภาษีค้างจ่าย|นำส่งภาษี|closing/i.test(e.text))e.auto=true;
    // Unlabelled clearing entry: only the largest reversal, and only when it empties the month (credit notes stay counted)
    if(neg.length&&!neg.some(e=>e.auto)){const e=neg.reduce((x,y)=>amt(y,role)<amt(x,role)?y:x),v=-amt(e,role),rest=r2(L.filter(x=>x!==e).reduce((s,x)=>s+amt(x,role),0));if(v>1&&Math.abs(v-rest)<=1)e.auto=true}}
  for(const a in yr){const role=G.acc[a].role;if(role==='glS')for(const e of yr[a].L)if(!e.auto&&amt(e,role)<0&&Math.abs(-amt(e,role)-r2(yr[a].L.filter(x=>x!==e&&!x.auto).reduce((s,x)=>s+amt(x,role),0)))<=1)e.auto=true}
}
const glUse=e=>e.use===undefined?!e.auto:e.use;
function glRecon(c,ms){ // typed values stay for roles or months the ledger does not cover
  const out={...c.recon},G=c.gl;if(!G||!G.rows.length)return out;closing(c);
  for(const role in ROLES){const as=Object.keys(G.acc).filter(a=>G.acc[a].role===role);if(!as.length)continue;const o={...(out[role]||{})};
    for(const m of ms)if(as.some(a=>(G.acc[a].cov||[]).some(([f,t])=>m.p>=f&&m.p<=t)))o[m.p]=r2(G.rows.filter(e=>as.includes(e.a)&&e.date.slice(0,7)===m.p&&glUse(e)).reduce((s,e)=>s+amt(e,role),0));out[role]=o}
  return out;
}
// Invoice-level comparison of VAT accounts with the VAT reports
function glMatch(c,ms){
  const G=c.gl,res=[];if(!G||!G.rows.length)return res;const f=e=>e.date.slice(0,7);
  for(const [role,type] of [['glO','s'],['glI','p']]){
    const as=Object.keys(G.acc).filter(a=>G.acc[a].role===role);if(!as.length)continue;const cov=p=>as.some(a=>(G.acc[a].cov||[]).some(([x,y])=>p>=x&&p<=y))&&ms.some(m=>m.p===p);
    const grp=(L,k,mk)=>{const o={};L.forEach((e,i)=>{const q=k(e)||'#'+i;if(o[q])o[q].add(e);else o[q]=mk(e)});return Object.values(o)};
    const tk=x=>' '+String(x).split(/[\s,;()#:]+/).map(nd).join(' ')+' ';
    let rp=grp(c.rows.filter(e=>e.type===type&&e.vat&&counts(e)&&ms.some(m=>m.p===e.per)),e=>nd(e.doc)&&nd(e.doc)+e.per+(type==='p'?e.tax||key(e.party):''),e=>({doc:e.doc,n:nd(e.doc),party:e.party,date:e.date,per:e.per,v:e.vat,ids:[e.id],add(x){this.v=r2(this.v+x.vat);this.ids.push(x.id)}}));
    // Ledger lines stay separate at first: one voucher often moves many invoices (deferred input VAT)
    let gl=G.rows.filter(e=>as.includes(e.a)&&glUse(e)&&ms.some(m=>m.p===f(e))).map(e=>({doc:e.doc,n:nd(e.doc),text:e.text,tn:tk(e.text),date:e.date,per:f(e),v:amt(e,role),add(x){this.v=r2(this.v+x.v);this.tn+=x.tn}}));
    const pair=(ok,kind)=>{const idx=new Set(gl);const rest=[];for(const r of rp){let g=null;for(const x of idx)if(ok(r,x)){g=x;break}if(g){idx.delete(g);const d=r2(g.v-r.v);const s=kind(r,g,d);if(s)res.push({s,role,per:r.per,doc:r.doc,party:r.party,date:r.date,r:r.v,g:g.v,gdoc:g.doc,gdate:g.date,gper:g.per,ids:r.ids});}else rest.push(r)}rp=rest;gl=[...idx]};
    const same=(r,x)=>r.n&&(r.n===x.n||r.n.length>2&&x.tn.includes(' '+r.n+' ')),eq=(r,x)=>Math.abs(r.v-x.v)<.02,m1=(r,x)=>r.per===x.per,k=(r,g,d)=>r.per!==g.per?'month':Math.abs(d)>=.02?'amt':'';
    // Company names are shortened differently in the two reports, so compare their first letters only
    const core=s=>key(s).replace(/บริษัท|บจก\.?|บมจ\.?|หจก\.?|หางหุนสวนจากัด|จากัด|\(มหาชน\)|[.\s]/g,''),who=(r,x)=>{const q=core(r.party).slice(0,8);return q.length>3&&core(x.text).includes(q)};
    const none=()=>'';pair((r,x)=>same(r,x)&&eq(r,x)&&m1(r,x),none);pair((r,x)=>eq(r,x)&&m1(r,x)&&who(r,x),none);
    if(type==='s')pair((r,x)=>same(r,x)&&eq(r,x),k);
    pair((r,x)=>eq(r,x)&&m1(r,x)&&r.date===x.date,none);pair((r,x)=>eq(r,x)&&m1(r,x),none);
    gl=grp(gl,e=>type==='s'&&e.n&&e.n+e.per,e=>e);
    pair((r,x)=>same(r,x)&&m1(r,x),k);pair((r,x)=>same(r,x)&&eq(r,x),k);pair((r,x)=>type==='p'&&r.v>=1&&eq(r,x)&&Math.abs(diffM(r.per,x.per))<=6,k);
    pair((r,x)=>m1(r,x)&&who(r,x)&&r.date===x.date&&Math.abs(r.v-x.v)<=Math.max(2,Math.abs(r.v)*.5),k);
    // One ledger entry may cover a whole month's reports
    for(const m of ms){const a=rp.filter(r=>r.per===m.p),b=gl.filter(g=>g.per===m.p);if(a.length&&b.length&&a.length!==b.length&&Math.abs(a.reduce((s,x)=>s+x.v,0)-b.reduce((s,x)=>s+x.v,0))<.02){rp=rp.filter(x=>!a.includes(x));gl=gl.filter(x=>!b.includes(x))}}
    for(const r of rp)if(cov(r.per))res.push({s:'noGL',role,per:r.per,doc:r.doc,party:r.party,date:r.date,r:r.v,g:null,ids:r.ids});
    for(const g of gl)if(c.rows.some(e=>e.type===type&&e.per===g.per))res.push({s:'noRep',role,per:g.per,doc:g.doc,party:g.text,date:g.date,r:null,g:g.v,ids:[]});
  }
  return res.sort((a,b)=>a.per<b.per?-1:a.per>b.per?1:a.role<b.role?1:-1);
}
root.VatCore={ROLES,isGL,glParse,glRecon,glMatch,glUse,amt,TM,textGrid,shape,FULL,FIELDS,RECON,r2,num,dat,clean,key,periods,analyze,extract,addM,diffM,label,thD,due,late,counts,calc,checks,pdfGrid,target};
})(typeof window!=='undefined'?window:globalThis);
