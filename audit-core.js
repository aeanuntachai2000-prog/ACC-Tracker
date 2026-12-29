// ตรวจงบ: อ่านกระดาษทำการ + แยกประเภท (Express) แล้วตรวจทีละบัญชี ไม่ยุ่งกับหน้าจอ
(function(root){
"use strict";
const MS=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const r2=v=>Math.round((v+Number.EPSILON)*100)/100;
const tx=v=>v==null?'':String(v).replace(/\s+/g,' ').trim();
const num=v=>typeof v==='number'?v:(s=>{if(!/\d/.test(s))return 0;const n=parseFloat(s.replace(/[(),\s]/g,''));return isNaN(n)?0:/^\(/.test(s)?-n:n})(tx(v));
const fmt=v=>(v<0?'(':'')+Math.abs(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})+(v<0?')':'');
const CODE=/^\d{3,6}([-.]\d{1,4})*$/;
// วันที่: เลขซีเรียลของ Excel (ปี พ.ศ. หรือ ค.ศ.) หรือข้อความ ว/ด/ป คืน {y ค.ศ., m 1-12, d, k เรียงลำดับ}
function day(v){let y,m,d;
 if(typeof v==='number'&&v>20000&&v<300000){const t=new Date(Date.UTC(1899,11,30)+Math.floor(v)*864e5);y=t.getUTCFullYear();m=t.getUTCMonth()+1;d=t.getUTCDate()}
 else{const q=tx(v).match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);if(!q)return null;d=+q[1];m=+q[2];y=+q[3];if(y<100)y+=y>=40?2500:2000}
 if(y>2400)y-=543;return m>=1&&m<=12&&d>=1&&d<=31?{y,m,d,k:y*10000+m*100+d}:null}
const thD=t=>`${t.d} ${MS[t.m-1]} ${t.y+543}`;

/* ---------- อ่านตาราง: แต่ละแผ่นเป็นอาร์เรย์ของแถว ---------- */
const at=(r,re)=>r.findIndex(c=>re.test(tx(c)));
const DR=/^เดบิ[ตท]/,CR=/^เครดิต/,NO=/^(เลขที่|รหัส)บัญชี$/;
function kind(g){for(let i=0;i<Math.min(g.length,20);i++){const r=g[i]||[],j=r.map(tx).join('|'),j2=(g[i-1]||[]).map(tx).join('|')+'|'+j;
  if(at(r,/บัญชี\s*จ่ายล่วงหน้า/)>=0&&at(r,/คงเหลือสิ้นปี/)>=0)return['pp',i];
  if(at(r,/^ทรัพย์สิน$/)>=0&&at(r,/ราคาซื้อ|ราคาทุน/)>=0&&at(r,/ค่าเสื่อมราคาสะสม/)>=0)return['fa',i];
  if(at(r,DR)>=0&&at(r,CR)>=0&&/วันที่/.test(j)&&/ใบสำคัญ|เลขที่เอกสาร/.test(j)){const c=at(r,/^วันที่/),N=new Set(g.slice(i+1).map(x=>x&&typeof x[c]!=='number'?tx(x[c]):'').filter(x=>CODE.test(x)));return[N.size===1?'sl:'+[...N][0]:'gl',i]}
  if(at(r,NO)>=0&&/งบทดลอง/.test(j2)&&/กำไรขาดทุน|งบดุล|ฐานะการเงิน/.test(j2))return['wp',i];
  if(at(r,NO)>=0&&/ยอดยกมา/.test(j2)&&/คงเหลือ/.test(j2))return['tb',i]}return[null,0]}
function readGL(g,h){const H=g[h],cD=at(H,/^วันที่/),cB=at(H,/^สมุด/),cV=at(H,/ใบสำคัญ|เลขที่เอกสาร/),cT=at(H,/คำอธิบาย|รายการ/),dr=at(H,DR),cr=at(H,CR),bal=at(H,/คงเหลือ/);
 const A=new Map();let cur=null;
 for(const r of g.slice(h+1)){if(!r)continue;const a=tx(r[cD]),t=day(r[cD]);
  if(CODE.test(a)&&!t&&typeof r[cD]!=='number'){if(!A.has(a))A.set(a,{no:a,name:tx(r.slice(cD+1,dr).find(x=>/[ก-๙A-Za-z]/.test(tx(x)))),open:bal>=0?num(r[bal]):0,rows:[]});cur=A.get(a);continue}
  if(t&&cur)cur.rows.push({t,book:cB>=0?tx(r[cB]):'',doc:cV>=0?tx(r[cV]):'',text:cT>=0?tx(r[cT]):'',dr:num(r[dr]),cr:num(r[cr])})}
 for(const a of A.values())a.close=r2(a.rows.reduce((s,e)=>s+e.dr-e.cr,a.open));return A}
function readSum(g,h,k){const H=g[h],n=at(H,NO),nm=at(H,/^ชื่อบัญชี/);const re=k==='wp'?/งบทดลอง/:/คงเหลือ/,c=at(H,re)>=0?at(H,re):at(g[h-1]||[],re);const A=new Map();
 for(const r of g.slice(h+1)){const a=tx(r&&r[n]);if(CODE.test(a))A.set(a,{no:a,name:tx(r[nm]),dr:num(r[c]),cr:num(r[c+1])})}return A}
// เทมเพลตค่าใช้จ่ายจ่ายล่วงหน้า: รวมยอดคงเหลือตามเลขที่บัญชี
function readPP(g,h){const H=g[h],a=at(H,/บัญชี\s*จ่ายล่วงหน้า/),b=at(H,/คงเหลือสิ้นปี/),t=at(H,/^รายการ$/),k=at(H,/^ตรวจข้อมูล/),by=new Map();let bad=0;
 for(const r of g.slice(h+1)){if(!r||tx(r[t])==='รวม')break;if(!tx(r[t])&&!tx(r[a]))continue;if(k>=0&&tx(r[k])!=='ถูกต้อง'){bad++;continue}const no=tx(r[a]);by.set(no,r2((by.get(no)||0)+num(r[b])))}
 let end=null;for(const r of g.slice(0,h)){const i=at(r||[],/^วันสิ้นงวด/);if(i>=0)end=r.slice(i+1).map(day).find(Boolean)||null}return{by,bad,end}}
/** ทะเบียนทรัพย์สินจาก Express: หัวตาราง 2 แถว แยกเป็นช่วงตามเลขที่บัญชีทรัพย์สิน */
function readFA(g,h){const H=g[h],c0=at(H,/^ทรัพย์สิน$/),cD=at(H,/^วันที่$/),cP=at(H,/ราคาซื้อ|ราคาทุน/),cR=at(H,/^อัตรา/),cB=at(H,/ค่าเสื่อมราคาสะสม/),cS=at(H,/วันที่เริ่ม/),cM=at(H,/^วิธี/),cX=at(H,/ราคาซาก/),A=[];let cur=null;
 for(const r of g.slice(h+1)){if(!r)continue;const a=tx(r[c0]);if(CODE.test(a)&&r[cP]==null&&/[ก-๙A-Za-z]/.test(tx(r[c0+1]))){const o=r.slice(cB).map(tx).filter(x=>CODE.test(x));A.push(cur={no:a,name:tx(r[c0+1]),cno:o[0]||'',items:[]});continue}
  const t=day(r[cS>=0?cS:cD])||day(r[cD]);if(!cur||!t||!num(r[cP])||!/\d/.test(a))continue;cur.items.push({id:a,name:tx(r[c0+1]),t,cost:num(r[cP]),rate:num(r[cR]),open:num(r[cB]),dep:num(r[cB+1]),salv:cX>=0?num(r[cX]):0,line:cM<0||r[cM]==null||tx(r[cM])==='1'})}
 let end=null;for(const r of g.slice(0,h))for(const c of r||[]){const m=tx(c).match(/สิ้นสุดวันที่\s*(\d{1,2})\s*([ก-๙.]+)\s*(\d{4})/),k=m?MS.indexOf(m[2]):-1;if(k>=0){const y=+m[3]>2400?+m[3]-543:+m[3];end={y,m:k+1,d:+m[1],k:y*10000+(k+1)*100+ +m[1]}}}
 const co=g.slice(0,h).map(r=>(r||[]).map(tx).join(' ')).find(x=>/บริษัท|ห้างหุ้นส่วน/.test(x))||'';return{A:A.filter(x=>x.items.length),end,title:((co.match(/(บริษัท|ห้างหุ้นส่วน).+?(จำกัด(\s*\(มหาชน\))?|นิติบุคคล|$)/)||[''])[0]).trim()}}
/** แยกประเภทบัญชีเดียวที่ผู้ใช้เติมสกุลเงินต่างประเทศไว้ทางขวา: ช่องสกุลเงิน อัตราสิ้นงวด และยอดบาทที่ตีใหม่ */
const CUR=/^(USD|CNY|RMB|EUR|JPY|HKD|GBP|SGD|TWD|AUD)$/i;
function readSL(g,h){const H=(g[h]||[]).map(tx),bal=at(H,/คงเหลือ/),A=readGL(g,h),a=[...A.values()][0],fx=[],rate={},R=H.map((x,i)=>i).filter(i=>i>bal);
 const cc=R.filter(i=>CUR.test(H[i])),th=R.find(i=>/^THB$/i.test(H[i])),res=R.find(i=>/^THB\s*\d/i.test(H[i])),rc={};for(const i of R){const m=H[i].match(/^(USD|CNY|RMB|EUR|JPY|HKD|GBP|SGD|TWD|AUD)\s*\d/i);if(m)rc[m[1].toUpperCase()]=i;else if(/^(rate|อัตรา)/i.test(H[i])&&cc.length===1)rc[H[cc[0]].toUpperCase()]=i}
 if(cc.length&&Object.keys(rc).length){const cnt=i=>g.slice(h+1).filter(r=>r&&typeof r[i]==='number').length,b=R.filter(i=>i<cc[0]&&(/คงเหลือ/.test(H[i])||!H[i])).sort((x,y)=>cnt(y)-cnt(x))[0];let on=false;
  for(const r of g.slice(h+1)){if(!r)continue;const hd=typeof r[0]!=='number'&&CODE.test(tx(r[0])),t=day(r[0]);if(hd)on=true;if(!on||!hd&&!t)continue;const i=cc.find(i=>num(r[i])),own=th!=null?num(r[th]):0;if(i==null&&!own)continue;const cur=i==null?'THB':H[i].toUpperCase(),amt=i==null?own:num(r[i]),q=cur==='THB'?1:num(r[rc[cur]]);for(const k in rc)if(num(r[rc[k]]))rate[k]=num(r[rc[k]]);
   fx.push({t:hd?null:t,doc:hd?'':tx(r[2]),text:hd?'ยอดยกมา':tx(r[3]),base:b!=null&&num(r[b])?num(r[b]):hd?Math.abs(num(r[bal])):Math.abs(num(r[at(H,DR)])-num(r[at(H,CR)])),cur,amt,rate:q,re:res!=null&&num(r[res])?num(r[res]):r2(amt*q)})}}
 const co=g.slice(0,h).map(r=>(r||[]).map(tx).join(' ')).find(x=>/บริษัท|ห้างหุ้นส่วน/.test(x))||'';
 return a&&{no:a.no,name:a.name,close:a.close,a,fx,rate,title:((co.match(/(บริษัท|ห้างหุ้นส่วน).+?(จำกัด(\s*\(มหาชน\))?|นิติบุคคล|$)/)||[''])[0]).trim()}}
/** sheets: [{name, rows}] จากทุกไฟล์ */
function load(sheets){const gl=[],sum=[];let P=null,F=null;const S=new Map();let title='',end=null;
 for(const s of sheets){const[k,h]=kind(s.rows);if(!k)continue;if(k.startsWith('sl:')){const x=readSL(s.rows,h);if(x)S.set(x.no,x);continue}if(k==='pp'){P=readPP(s.rows,h);continue}if(k==='fa'){F=readFA(s.rows,h);continue}const top=s.rows.slice(0,h).map(r=>(r||[]).map(tx).join(' ')).join('\n');
  const co=top.match(/((บริษัท|ห้างหุ้นส่วน).+?(จำกัด(\s*\(มหาชน\))?|นิติบุคคล|$))/m);if(co&&!title)title=co[1].trim();
  if(k==='wp'){const d=top.match(/ณ วันที่\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/);if(d)end=day(d[1])}
  if(k==='gl'){const A=readGL(s.rows,h);if(A.size)gl.push({name:s.name,A})}else{const A=readSum(s.rows,h,k);if(A.size)sum.push({name:s.name,k,A})}}
 gl.sort((a,b)=>b.A.size-a.A.size);sum.sort((a,b)=>(a.k==='wp'?0:1)-(b.k==='wp'?0:1));
 const G=gl[0]||null;if(G){const last=[...G.A.values()].flatMap(a=>a.rows).reduce((m,e)=>e.t.k>m.k?e.t:m,{k:0});if(!end&&last.k)end={...last,d:new Date(Date.UTC(last.y,last.m,0)).getUTCDate()}}
 return{title,end,G,subs:gl.slice(1),W:sum[0]||null,P,F,S}}

/* ---------- แบบภาษี PDF จากเว็บสรรพากร ----------
   pages = [[{s,x,y,w}]] พิกัดแบบตั้งตรง มุมซ้ายบนเป็น 0  คืนค่า {type:'30'|'3'|'53',y,m,tax,co,add,draft,...} หรือ {err} */
const MF=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
function form(raw){const all=raw.flat(),WM=/ใช้สำหรับตรวจสอบความถูกต้อง/,pages=raw.map(q=>q.filter(x=>!WM.test(x.s))),p=pages[0]||[];if(all.length<10)return{err:'เป็นภาพสแกน ดึงตัวหนังสือไม่ได้'};
 const T=x=>String(x.s).trim(),TICK=/^[ü✓✔\uF0FC]$/,AMT=/^-?\d{1,3}(,\d{3})*\.\d\d$/,sq=t=>t.replace(/\s+/g,'');
 const lines=q=>{const L=[];for(const i of[...q].sort((a,b)=>a.y-b.y)){const l=L.find(l=>Math.abs(l.y-i.y)<=3.5);l?l.i.push(i):L.push({y:i.y,i:[i]})}for(const l of L){l.i.sort((a,b)=>a.x-b.x);l.t=sq(l.i.map(T).join(''))}return L},L=lines(p);
 const type=p.some(x=>sq(T(x))==='ภ.พ.30')&&all.some(x=>/แบบแสดงรายการภาษีมูลค่าเพิ่ม/.test(x.s))?'30':(p.map(x=>sq(T(x)).match(/^ภ\.ง\.ด\.(3|53)$/)).find(Boolean)||[])[1];
 if(!type)return{err:/ภ\.ง\.ด\.|สปส/.test(all.map(T).join(' '))?'ยังไม่รองรับแบบนี้ อ่านได้เฉพาะ ภ.ง.ด.3 ภ.ง.ด.53 และ ภ.พ.30':'ไม่ใช่แบบภาษีที่รู้จัก'};
 const tick=p.filter(x=>TICK.test(T(x))),mo=[];for(const x of p){const k=MF.findIndex(n=>T(x).endsWith(n));if(k>=0&&tick.some(c=>Math.abs(c.y-x.y)<7&&c.x<x.x+2&&c.x>x.x-32))mo.push(k+1)}
 const yr=p.map(x=>T(x).match(/^(25\d\d)$/)).filter(Boolean).map(m=>+m[1]);
 if(mo.length!==1||new Set(yr).size!==1)return{err:'อ่านเดือนหรือปีในแบบไม่ได้',type};
 const o={type,m:mo[0],y:yr[0]-543,draft:all.some(x=>WM.test(x.s)),add:0};
 for(const l of L){const d=l.i.filter(x=>/^\d$/.test(T(x)));if(d.length>=13&&!o.tax)o.tax=d.slice(0,13).map(T).join('')}
 o.co=(p.map(T).find(t=>/^(บริษัท|ห้างหุ้นส่วน|หจก)/.test(t)&&t.length>8)||'');
 {const l=L.find(l=>/ยื่นปกติ/.test(l.t)),f=l&&l.i.find(x=>/^ยื่น/.test(T(x)));if(f){const c=tick.filter(c=>Math.abs(c.y-f.y)<7&&Math.abs(c.x-f.x)<150);if(c.length&&c.every(c=>c.x>f.x)){const n=l.i.map(T).filter(t=>/^\d{1,2}$/.test(t)).pop();o.add=+n||1}}}
 if(type==='30'){const v={};for(const g of p){const k=T(g);if(!/^([1-9]|1[0-6])$/.test(k)||g.x<400||g.w>14)continue;const a=p.filter(x=>AMT.test(T(x))&&Math.abs(x.y-g.y)<5&&x.x<g.x).sort((a,b)=>b.x-a.x)[0];if(a)v[k]=num(T(a))}
  const g=k=>v[k]||0;o.v=v;if(!Object.keys(v).length)o.zero=true;const e=[];if(!near(r2(g(1)-g(2)-g(3)-g(4))))e.push('ยอดขาย');if(!near(r2(g(5)-g(7)-g(8)+g(9))))e.push('ภาษีสุทธิ');if(!near(r2(g(8)-g(9)-g(10)-g(11)+g(12))))e.push('ยอดต้องชำระ');if(e.length)o.warn='ตัวเลขในแบบบวกลบไม่ลงตัว: '+e.join(' ');return o}
 const am=re=>{const l=L.find(l=>re.test(l.t)),a=l&&l.i.filter(x=>AMT.test(T(x))).pop();return a?num(T(a)):0};
 o.base=am(/^1\.รวมยอดเงินได้/);o.taxAmt=am(/^2\.รวมยอดภาษี/);o.sur=am(/^3\.เงินเพิ่ม/);o.total=am(/^4\.รวม/);o.pay=[];
 for(const q of pages.slice(1)){const R=lines(q),D=R.filter(l=>l.i.some(x=>/^\d{1,2}\/\d{1,2}\/25\d\d$/.test(T(x))));
  D.forEach((l,k)=>{const d=l.i.find(x=>/^\d{1,2}\/\d{1,2}\/25\d\d$/.test(T(x))),nu=l.i.filter(x=>x.x>d.x+d.w),m2=[];for(let i=0;i<nu.length;i++){const t=T(nu[i]);if(/^\d{1,3}(,\d{3})*$/.test(t)&&nu[i+1]&&/^\d\d$/.test(T(nu[i+1]))&&nu[i+1].x-nu[i].x<45){m2.push(num(t)+num(T(nu[i+1]))/100);i++}}
   const nx=D[k+1]?D[k+1].y:l.y+50,nl=R.filter(z=>z.y>l.y+6&&z.y<Math.min(nx,l.y+22)).find(z=>z.t.startsWith('ชื่อ')||z.i.some(x=>x.x>50&&x.x<70&&/[ก-๙A-Za-z]{3}/.test(T(x)))),name=nl?nl.i.filter(x=>x.x<d.x&&!/^(ชื่อ|ชื่อสกุล|ที่อยู่|[.\s]+)$/.test(T(x))).map(T).join(' '):'';
   const rate=nu.map(T).find(t=>/^\d{1,2}\.\d\d$/.test(t)),kind=nu.filter(x=>/[ก-๙]{3}/.test(x.s)).map(T).join(' ');if(m2.length>=2)o.pay.push({t:day(T(d)),name:name.trim(),kind,rate:num(rate),base:r2(m2[0]),tax:r2(m2[1])})})}
 const sb=r2(o.pay.reduce((s,x)=>s+x.base,0)),st=r2(o.pay.reduce((s,x)=>s+x.tax,0));o.full=o.pay.length>0&&near(sb-o.base)&&near(st-o.taxAmt);
 if(!near(r2(o.taxAmt+o.sur-o.total)))o.warn='ยอดรวมในแบบบวกไม่ลงตัว';else if(o.pay.length&&!o.full)o.warn=`ใบแนบรวม ${fmt(st)} ไม่เท่าหน้าแบบ ${fmt(o.taxAmt)}`;return o}

/* ---------- กฎตรวจ ---------- */
const GROUPS=['สินทรัพย์','หนี้สิน','ส่วนของผู้ถือหุ้น','รายได้','ค่าใช้จ่าย'];
const RANK={bad:0,ask:1,miss:2,note:3,ok:4};
const LIM=20000; // รายการวัสดุตั้งแต่เท่านี้ให้ดูว่าเป็นสินทรัพย์ไหม
/** vat: ผล VatCore.calc 12 เดือน (sales,out,inn,ns,np) หรือ null */
/* ---------- คำถามก่อนปิดงบ ----------
   o = {stm:{บัญชี:ยอด Statement}, vat:{sales,out,inn: ยอดตาม ภ.พ.30 รายเดือน (null = ไม่มี), src, credit, pay}, filed:{บัญชี:{0-11:ยอดตามแบบ}}} */
const isWhtAcc=a=>/^2/.test(a.no)&&/หัก ณ ที่จ่าย/.test(a.name),isSso=a=>/^2/.test(a.no)&&/ประกันสังคม/.test(a.name);
const isBank=a=>/^11/.test(a.no)&&!/ลูกหนี้|เงินสด/.test(a.name)&&/เงินฝาก|ธนาคาร|bank|\d{3}-\d-\d{4,}/i.test(a.name);
const near=v=>Math.abs(v)<=1,N0=t=>Date.UTC(t.y,t.m-1,t.d)/864e5;
function quest(D,o={}){
 const{G,W,P,F,S,end}=D,gl=G?G.A:new Map(),A=[...gl.values()],stm=o.stm||{},V=o.vat||null,filed=o.filed||{};
 const mi=t=>(t.y-end.y)*12+t.m-end.m+11,mon=[...Array(12)].map((_,i)=>MS[(end.m+i)%12]),Z=()=>Array(12).fill(0);
 const bookOf=a=>{const w=W&&W.A.get(a.no);return w?r2(w.dr-w.cr):a.close},months=(a,f)=>{const v=Z();for(const e of a.rows){const i=mi(e.t);if(i>=0&&i<12)v[i]=r2(v[i]+f(e))}return v};
 const byDoc=new Map();for(const a of A)for(const e of a.rows)if(e.doc)(byDoc.get(e.doc)||byDoc.set(e.doc,[]).get(e.doc)).push({...e,a});
 const FN=V&&V.src==='report'?'รายงานภาษี':'แบบ ภ.พ.30';
 const Q=[],mark=[],ms=L=>L.map(i=>mon[i]).join(' '),put=(id,q,s,a,x={})=>Q.push({id,q,s,a,...x});
 const worst=L=>['bad','ask','miss','ok'].find(x=>L.includes(x))||'none';
 // 1 Statement
 const banks=A.filter(a=>isBank(a)&&(bookOf(a)||a.no in stm)).map(a=>{const b=bookOf(a),v=stm[a.no],d=v==null?null:r2(b-v),s=d==null?'miss':d?'bad':'ok';mark.push([a.no,{s,by:'Statement',msg:s==='bad'?`Statement ${fmt(v)} ต่างจากกระดาษทำการ ${fmt(d)}`:'',stm:true,...(s==='miss'?{need:'Statement ธนาคาร ณ วันสิ้นปี'}:{})}]);return{no:a.no,name:a.name,book:b,st:v??null,d,s}});
 {const n=k=>banks.filter(b=>b.s===k).length;put('bank','ยอดสุดท้ายตรง Statement ไหม',banks.length?worst(banks.map(b=>b.s)):'none',!banks.length?'ไม่พบบัญชีธนาคาร':[n('ok')&&`ตรง ${n('ok')}`,n('bad')&&`ไม่ตรง ${n('bad')}`,n('miss')&&`รอใส่ยอด ${n('miss')}`].filter(Boolean).join(' ')+` จาก ${banks.length} บัญชี`,{banks})}
 // 2 ค่าใช้จ่ายจ่ายล่วงหน้า
 const pre=A.filter(a=>a.no[0]==='1'&&/จ่ายล่วงหน้า/.test(a.name)&&!/ภาษี|เงินเดือน|เงินมัดจำ/.test(a.name)&&(bookOf(a)||a.rows.length)).map(a=>{const b=bookOf(a),cut=months(a,e=>e.cr),add=months(a,e=>e.dr),t=P&&P.by.has(a.no)?P.by.get(a.no):null,d=t==null?null:r2(b-t);
  let bal=a.open;const miss=[];for(let i=0;i<12;i++){if(bal>0.005&&!cut[i])miss.push(i);bal=r2(bal+add[i]-cut[i])}
  // แบ่งส่วนของปีนี้เป็นค่าใช้จ่ายไว้ตั้งแต่วันซื้อแล้ว: ยอดที่เหลือต้องเท่ากับจำนวนวันที่เลยสิ้นงวด (อายุ 1 ปี)
  const split=a.rows.filter(e=>e.dr),cutAt=split.length&&!a.open&&!a.rows.some(e=>e.cr)&&split.every(e=>{const x=(byDoc.get(e.doc)||[]).filter(y=>y.a.no[0]==='5'&&y.dr&&/ประกัน/.test(y.a.name)===/ประกัน/.test(a.name)&&!/ธรรมเนียม/.test(y.a.name)).reduce((s,y)=>s+y.dr,0),left=365-(N0(end)-N0(e.t)+1);return x&&left>0&&Math.abs(e.dr-(x+e.dr)*left/365)<=Math.max(1,(x+e.dr)*7/365)});
  if(cutAt)miss.length=0;
  const s=d!=null?(d?'bad':'ok'):cutAt?'ok':miss.length&&b?'ask':b?'miss':'ok',msg=d?`ควรเหลือ ${fmt(t)} ต่างจากกระดาษทำการ ${fmt(d)} ${d>0?'ยังตัดจ่ายไม่ครบ':'ตัดจ่ายเกินหรือบันทึกขาด'}`:d==null&&s==='ask'?`ไม่มีการตัดจ่ายเดือน ${ms(miss)}`:'';
  mark.push([a.no,{s,by:'ตัดจ่ายล่วงหน้า',msg,...(d==null&&b&&!cutAt?{need:'ตารางค่าใช้จ่ายจ่ายล่วงหน้า'}:{})}]);return{no:a.no,name:a.name,book:b,t,d,cut,add,miss,s,msg,cutAt}});
 const yearly=A.filter(a=>a.no[0]==='5').flatMap(a=>a.rows.filter(e=>e.dr>=5000&&/ประกันภัย|รายปี|(?<!\d)1 ?ปี|12 ?เดือน/.test(e.text+' '+a.name)&&!/ประกันสังคม/.test(e.text+a.name)&&!(byDoc.get(e.doc)||[]).some(x=>x.dr&&/^1/.test(x.a.no)&&/จ่ายล่วงหน้า/.test(x.a.name))).map(e=>({...e,no:a.no,name:a.name})));
 put('pre','ค่าใช้จ่ายจ่ายล่วงหน้าตัดจ่ายครบไหม',pre.length?(yearly.length&&worst(pre.map(x=>x.s))==='ok'?'ask':worst(pre.map(x=>x.s))):yearly.length?'ask':'none',pre.length?pre.map(x=>x.msg||(x.s==='ok'?(x.t!=null?'ตรงตาราง':x.cutAt?'แบ่งส่วนของปีนี้ไว้ตั้งแต่วันซื้อ ยอดคงเหลือเหมาะกับจำนวนวันที่เหลือ':'ตัดจ่ายหมดแล้ว'):'ตัดจ่ายต่อเนื่อง แต่ยังไม่มีตารางยืนยันยอดคงเหลือ')).join(' / '):yearly.length?`ไม่มีบัญชีจ่ายล่วงหน้า แต่มีรายจ่ายที่ดูเป็นรายปี ${yearly.length} รายการ`:'ไม่มีบัญชีค่าใช้จ่ายจ่ายล่วงหน้า',{pre,sus:yearly});
 // VAT: ไม่นับใบโอนปิดสิ้นเดือน
 const inA=A.filter(a=>/^ภาษีซื้อ$/.test(a.name)),outA=A.filter(a=>/^ภาษีขาย$/.test(a.name)),tax=A.filter(a=>/สรรพากร/.test(a.name)&&/^[12]/.test(a.no));
 const closing=d=>{const L=byDoc.get(d)||[],h=S=>L.some(x=>S.includes(x.a));return(h(inA.map(x=>gl.get(x.no)))||h(outA.map(x=>gl.get(x.no))))&&(h(tax)||h(inA)&&h(outA))};
 // ยอดของเดือน = ยอดที่โอนปิด (คือยอดที่ใช้ยื่นแบบ) ถ้าบริษัทไม่ได้โอนปิดรายเดือน ใช้ยอดที่บันทึก
 const vm=(L,sg)=>{const v=Z(),c=L.some(a=>a.rows.some(e=>closing(e.doc)));for(const a of L)months(a,e=>c?(closing(e.doc)?sg*(e.cr-e.dr):0):sg*(e.dr-e.cr)).forEach((x,i)=>v[i]=r2(v[i]+x));return v};
 const cmp=(a,b)=>{const d=a.map((x,i)=>b&&b[i]!=null?r2(x-b[i]):null);return{a,b:b||Array(12).fill(null),d,bad:d.map((x,i)=>x!=null&&!near(x)?i:-1).filter(i=>i>=0),miss:d.map((x,i)=>x==null?i:-1).filter(i=>i>=0)}};
 const say=(c,nm)=>c.miss.length===12?`ยังไม่มี${nm}`:[c.bad.length?`ไม่ตรงเดือน ${ms(c.bad)} รวมต่าง ${fmt(r2(c.d.reduce((s,x)=>s+(x||0),0)))}`:'ตรงทุกเดือนที่มีแบบ',c.miss.length?`ยังขาดเดือน ${ms(c.miss)}`:''].filter(Boolean).join(' ');
 const cs=c=>c.bad.length?'bad':c.miss.length?'miss':'ok';
 // ภาษีซื้อ/ภาษีขาย: ดูแค่ว่าสิ้นงวดปิดเป็น 0 แล้วหรือยัง ไม่ใช้ ภ.พ.30
 const vatQ=(id,nm,L)=>{const T=L.map(a=>{const b=bookOf(a),s=Math.abs(b)<.005?'ok':'bad';mark.push([a.no,{s,by:'ปิดเป็น 0',msg:s==='bad'?`สิ้นงวดยังเหลือ ${fmt(b)} ยังปิดไม่เป็น 0`:''}]);return{no:a.no,name:a.name,open:a.open,dr:r2(a.rows.reduce((x,e)=>x+e.dr,0)),cr:r2(a.rows.reduce((x,e)=>x+e.cr,0)),book:b,s}}),L0=T.filter(x=>x.s==='bad');
  put(id,`${nm}ปิดเป็น 0 แล้วหรือยัง`,!T.length?'none':L0.length?'bad':'ok',!T.length?`ไม่มีบัญชี${nm}`:L0.length?`ยังปิดไม่ครบ เหลือ ${L0.map(x=>fmt(x.book)).join(' / ')}`:'ปิดครบแล้ว ยอดสิ้นงวดเป็น 0',{zero:T})};
 vatQ('vin','ภาษีซื้อ',inA);vatQ('vout','ภาษีขาย',outA);
 // รายได้
 const rev=A.filter(a=>a.no[0]==='4'&&/ขาย|บริการ|รายได้จาก/.test(a.name)&&!/ส่วนลดจ่าย/.test(a.name)),rc=cmp((()=>{const v=Z();for(const a of rev)months(a,e=>e.cr-e.dr).forEach((x,i)=>v[i]=r2(v[i]+x));return v})(),V&&V.sales);
 {const s=!rev.length?'none':cs(rc)==='bad'?'ask':cs(rc),a=rev.length?say(rc,'แบบ ภ.พ.30'):'ไม่พบบัญชีรายได้';for(const x of rev)mark.push([x.no,{s,by:'ภ.พ.30',msg:s==='ask'?a:'',...(rc.miss.length?{need:'ภ.พ.30 เดือน '+ms(rc.miss)}:{})}]);put('rev','รายได้สอดคล้องกับ ภ.พ.30 ไหม',s,a,{cmp:rc,la:'รายได้ตามบัญชี',lb:'ยอดขายตาม'+FN})}
 // ลูกหนี้ เจ้าหนี้ กรมสรรพากร: เทียบเครดิตหรือยอดต้องชำระตามแบบเดือนสุดท้าย และดูว่าโอนปิดครบทุกเดือน
 {const mv=Z(),act=Z();for(const a of tax)months(a,e=>closing(e.doc)?e.dr-e.cr:0).forEach((x,i)=>mv[i]=r2(mv[i]+x));for(const a of[...inA,...outA])for(const e of a.rows){const k=mi(e.t);if(k>=0&&k<12&&!closing(e.doc))act[k]++}
  const net=V?V.inn.map((x,i)=>x==null&&V.out[i]==null?null:r2((x||0)-(V.out[i]||0))):null,c=cmp(mv,net),b=r2(tax.reduce((s,a)=>s+bookOf(a),0)),need=V&&V.full?r2(V.credit-V.pay):null,d=need==null?null:r2(b-need),skip=act.map((n,i)=>n&&!mv[i]?i:-1).filter(i=>i>=0),s=!tax.length?'none':d!=null&&!near(d)||c.bad.length?'bad':skip.length?'ask':d==null?'miss':'ok';
  const a=!tax.length?'ไม่มีบัญชีลูกหนี้หรือเจ้าหนี้กรมสรรพากร':[`คงเหลือ${b>=0?'ลูกหนี้':'เจ้าหนี้'} ${fmt(Math.abs(b))}`,d==null?'ยังไม่มีแบบ ภ.พ.30 ครบ 12 เดือนให้เทียบ':near(d)?'ตรงกับแบบ':`ตามแบบควรเป็น ${fmt(Math.abs(need))} ต่าง ${fmt(d)}`,c.bad.length?`ไม่ตรงแบบเดือน ${ms(c.bad)}`:'',skip.length?`ยังไม่โอนปิดเดือน ${ms(skip)}`:'โอนปิดครบทุกเดือน'].filter(Boolean).join(' ');
  for(const x of tax)if(bookOf(x))mark.push([x.no,{s,by:'ภ.พ.30',msg:s==='bad'||s==='ask'?a:'',...(d==null?{need:'ภ.พ.30 ครบ 12 เดือน'}:{})}]);put('tax','ลูกหนี้/เจ้าหนี้กรมสรรพากรตรงแบบไหม',s,a,{tax:tax.map(x=>({no:x.no,name:x.name,open:x.open,book:bookOf(x)})),cmp:c,la:'โอนเข้าสรรพากรตามบัญชี',lb:'ภาษีสุทธิตาม'+FN})}
 // ภ.ง.ด. และประกันสังคม: เดือนที่จ่ายอ่านจากคำอธิบาย ถ้าไม่มีถือว่าเป็นของเดือนก่อน
 const by=end.y+543,ys=[by%100,by-1&&(by-1)%100,(by+1)%100,end.y%100,(end.y-1)%100,(end.y+1)%100];
 const said=e=>{let m,x=/(?<![\d\/])(\d{1,2})\s*\/\s*(\d{4}|\d{2})(?![\d\/])/g;while(m=x.exec(e.text)){const mo=+m[1],y=+m[2];if(mo>=1&&mo<=12&&(y>2000||ys.includes(y))){const Y=y>2400?y-543:y>2000?y:y>=by%100-1&&y<=by%100+1?y+2500-543:y+2000;return mi({y:Y,m:mo})}}
  m=e.text.match(/เดือน\s*(\d{1,2})(?!\d)/);if(m&&+m[1]>=1&&+m[1]<=12){const y=+m[1]>e.t.m?e.t.y-1:e.t.y;return mi({y,m:+m[1]})}return null},target=e=>said(e)??mi(e.t)-1;
 // หาว่ายอดที่ชำระไม่ครบมาจากรายการหักใบไหน: รวมเดือนที่ขาดกับเดือนที่จ่ายตามหลังไว้ด้วยกัน แล้วหา 1-3 รายการที่รวมกันได้พอดี
 const source=(a,d)=>{const out=[];for(let i=0;i<11;i++){if(near(d[i]))continue;let j=i,S=d[i];while(j<10&&(S<-1||d[j+1]<-1))S=r2(S+d[++j]);if(S>1){const L=a.rows.filter(e=>e.cr&&mi(e.t)>=i&&mi(e.t)<=j).slice(0,80),T=Math.round(S*100),c=L.map(e=>Math.round(e.cr*100));let hit=[];
   const go=(k,t,p,n)=>{if(!t&&p.length===n){hit.push(p.map(x=>L[x]));return}if(p.length>=n||hit.length>=4)return;for(let x=k;x<L.length;x++)if(c[x]<=t)go(x+1,t-c[x],[...p,x],n)};
   for(let n=1;n<=3&&!hit.length;n++)go(0,T,[],n);out.push({i,j,amt:S,hit:hit.length<=3?hit:[]})}i=j}return out};
 const who=e=>{const t=(byDoc.get(e.doc)||[e]).map(x=>x.text).find(x=>/บริษัท|บจก|หจก|บจ\./.test(x));return t?t.replace(/^คชจ\.อื่น ๆ\s*/,''):e.text};
 const wa=A.filter(a=>(isWhtAcc(a)||isSso(a))&&(a.rows.length||a.open)).map(a=>{const w=months(a,e=>e.cr),p=Z();let before=0;for(const e of a.rows)if(e.dr){const i=target(e);if(i<0)before=r2(before+e.dr);else if(i<12)p[i]=r2(p[i]+e.dr)}
  const f=[...Array(12)].map((_,i)=>filed[a.no]&&filed[a.no][i]!=null?filed[a.no][i]:null),d=w.map((x,i)=>r2(x-p[i])),due=d[11];let ol=r2(-a.open-before);for(let i=0;i<11&&ol>1;i++)if(d[i]<-1){const x=Math.min(ol,-d[i]);p[i]=r2(p[i]-x);d[i]=r2(d[i]+x);ol=r2(ol-x);before=r2(before+x)}const old=r2(-bookOf(a)-due),bad=d.map((x,i)=>i<11&&!near(x)?i:-1).filter(i=>i>=0),fc=cmp(w,f),fm=fc.miss.filter(i=>w[i]);fc.miss=fm;
  let s=fc.bad.length||!near(old)?'bad':fm.length?'miss':'ok',msg=[near(old)?`ชำระครบถึงเดือน ${mon[10]}${due?` เหลือเดือน ${mon[11]} ${fmt(due)}`:''}`:`${old>0?'ค้างชำระ':'ชำระเกิน'} ${fmt(Math.abs(old))}${bad.length?' ดูเดือน '+ms(bad):''}`,fc.bad.length?`ไม่ตรงแบบเดือน ${ms(fc.bad)}`:fm.length?'':'ตรงแบบทุกเดือน'].filter(Boolean).join(' ');
  const cmpP=[];for(const m in(o.pays||{})[a.no]||{}){const i=+m,P=o.pays[a.no][m].map(x=>({...x})),Lg=a.rows.filter(e=>e.cr&&mi(e.t)===i).map(e=>({...e,who:who(e)})),cut=t=>t.replace(/บริษัท|จำกัด|บจก|หจก|นางสาว|น\.ส\.|นาย|นาง|[\s.,()\-\/]/g,''),same=(e,p)=>{const k=cut(p.name).slice(0,5);return k.length>=4&&(byDoc.get(e.doc)||[e]).some(x=>cut(x.text).includes(k))};
   const drop=(p,E)=>{P.splice(P.indexOf(p),1);for(const e of E)Lg.splice(Lg.indexOf(e),1)};
   for(const nm of[true,false])for(const p of[...P]){const e=Lg.find(e=>Math.abs(e.cr-p.tax)<.02&&(!nm||same(e,p)));if(e)drop(p,[e])}
   for(const p of[...P]){const E=Lg.filter(e=>same(e,p));if(E.length>1&&Math.abs(E.reduce((s,e)=>s+e.cr,0)-p.tax)<.02)drop(p,E)}
   for(const e of[...Lg]){const K=P.filter(p=>same(e,p));if(K.length>1&&Math.abs(K.reduce((s,p)=>s+p.tax,0)-e.cr)<.02){K.forEach(p=>P.splice(P.indexOf(p),1));Lg.splice(Lg.indexOf(e),1)}}
   if(P.length||Lg.length)cmpP.push({i,P,L:Lg})}
  {const q=cmpP.map(c=>c.i).filter(i=>!fc.bad.includes(i));if(q.length){msg+=` ยอดรวมตรงแต่รายคนไม่ตรงเดือน ${ms(q)}`;if(s!=='bad')s='ask'}}
  const t=isSso(a)?'สปส.1-10':((a.name.match(/ภ\.?ง\.?ด\.?\s*(\d+)/)||[])[1]?'ภ.ง.ด.'+a.name.match(/ภ\.?ง\.?ด\.?\s*(\d+)/)[1]:a.name);mark.push([a.no,{s,by:'การชำระและแบบ',msg:s==='bad'||s==='ask'?msg:'',...(fm.length?{need:t+' เดือน '+ms(fm)}:{})}]);return{no:a.no,name:a.name,t,w,p,f,d,bad,s,msg,cmpP,old,due,before,open:-a.open,src:near(old)?[]:source(a,d).map(x=>({...x,hit:x.hit.map(h=>h.map(e=>({...e,who:who(e)})))}))}});
 {const un=wa.filter(x=>!near(x.old)),nf=wa.filter(x=>x.s==='miss'||x.f.every(v=>v==null));put('wht','ภ.ง.ด. ตรงแบบ และชำระครบไหม',wa.length?worst(wa.map(x=>x.s)):'none',!wa.length?'ไม่พบบัญชีภาษีหัก ณ ที่จ่าย':[un.length?un.map(x=>`${x.t} ${x.old>0?'ค้าง':'เกิน'} ${fmt(Math.abs(x.old))}`).join(' / '):'ชำระครบทุกแบบ',wa.some(x=>x.f.some((v,i)=>v!=null&&!near(r2(x.w[i]-v))))?'มีเดือนที่ไม่ตรงแบบ':'',nf.length?'ยังไม่ได้ใส่ยอดตามแบบ':''].filter(Boolean).join(' '),{wa})}
 // รายจ่ายที่ควรหัก ณ ที่จ่าย: จ่ายเงินแล้วแต่ในใบสำคัญไม่มีบัญชีภาษีหัก
 const RT=[[/ค่าเช่า/,5],[/ขนส่ง/,1],[/โฆษณา/,2],[/ค่าบริการ|ค่าจ้าง|จ้างทำ|ซ่อม|ตรวจสอบบัญชี|ทำบัญชี|ที่ปรึกษา|ติดตั้ง|ออกแบบ|ค่าแรง|ค่าเเรง|นายหน้า|สกรีน|พ่นสี|ลับคม/,3]],skip=/เงินเดือน|โบนัส|ประกันสังคม|ทดแทน|ภาษี|อากร|ธรรมเนียม|ไปรษณีย์|ไฟฟ้า|ประปา|โทรศัพท์|ค่าเสื่อม|ดอกเบี้ย|อัตราแลกเปลี่ยน|ต้องห้าม|เบี้ยปรับ|รับรอง|วัสดุ|วัตถุดิบ|บรรจุภัณฑ์|^ซื้อ|สวัสดิการ|นำเข้า|ส่งออก/;
 const sus=[];for(const a of A)if(a.no[0]==='5'&&!skip.test(a.name))for(const e of a.rows){if(e.dr<1000||!e.doc)continue;const r=RT.find(([x])=>x.test(a.name))||RT.find(([x])=>x.test(e.text));if(!r)continue;const L=byDoc.get(e.doc);if(!L.some(x=>/^11/.test(x.a.no)&&!/ลูกหนี้/.test(x.a.name)&&x.cr)||L.some(x=>isWhtAcc(x.a)))continue;
  if(/ศุลกากร|\d+ ?คืน|ค่าอะไหล่/.test(e.text))continue;const f=/พาร์ทไทม์|part ?time|รายวัน/i.test(e.text)?'1 หรือ 3':/บริษัท|บจก|บจ\.|หจก|ห้าง|จำกัด/.test(e.text)?'53':/คุณ|นาย|นาง|น\.ส\./.test(e.text)?'3':/[-\/] ?[A-Za-z]{3,}[A-Za-z ]*$|USD|CNY/.test(e.text)&&!/เงินสดย่อย/.test(e.text)?'54 ถ้าผู้รับอยู่ต่างประเทศ':'3 หรือ 53';sus.push({...e,no:a.no,name:a.name,rate:r[1],tax:r2(e.dr*r[1]/100),f})}
 sus.sort((x,y)=>y.dr-x.dr);for(const no of new Set(sus.map(x=>x.no))){const L=sus.filter(x=>x.no===no);mark.push([no,{s:'ask',by:'หัก ณ ที่จ่าย',msg:`อาจต้องยื่น ภ.ง.ด. ${L.length} รายการ รวม ${fmt(r2(L.reduce((s,e)=>s+e.dr,0)))}`,rows:L}])}
 put('sus','มีค่าใช้จ่ายที่ควรยื่น ภ.ง.ด. แต่ไม่ได้หักไหม',!A.length?'miss':sus.length?'ask':'ok',sus.length?`พบ ${sus.length} รายการ รวม ${fmt(r2(sus.reduce((s,e)=>s+e.dr,0)))} ให้ดูว่าต้องหักหรือไม่`:'ไม่พบรายการที่น่าจะลืมหัก',{sus});
 // ค่าใช้จ่ายที่ต้องมีเป็นงวด: ตามชื่อบัญชี ที่มีรายการตั้งแต่ 2 เดือนขึ้นไป
 const reg=/ค่าเช่า|^เงินเดือน|ประกันสังคม|ค่าไฟ|ประปา|โทรศัพท์|อินเทอร์เน็ต|อินเตอร์เน็ต|ส่วนกลาง|(บริการ|ทำ)(ทาง)?บัญชี|ค่าเสื่อมราคา|รักษาความปลอดภัย|ดอกเบี้ยจ่าย|ลีสซิ่ง/;
 const vendor=e=>{const m=(byDoc.get(e.doc)||[e]).map(x=>x.text).join(' ').match(/(?:บริษัท|บจก\.?|บจ\.|หจก\.?|ห้างหุ้นส่วนจำกัด)\s*([^\d/]+)/);return m?m[1].replace(/[\s\/]/g,'').slice(0,6):''};
 const per=A.filter(a=>a.no[0]==='5'&&a.rows.length).map(a=>({a,v:months(a,e=>e.dr-e.cr),n:months(a,e=>1)})).filter(({a,n})=>reg.test(a.name)&&n.filter(Boolean).length>=2).map(({a,v,n})=>{const moved=[],amt=new Set(a.rows.filter(e=>e.dr>=500).map(e=>e.dr)),vs=new Set(a.rows.map(vendor).filter(Boolean));
  const n0=n.findIndex(Boolean),miss=n.map((x,i)=>x?-1:i).filter(i=>i>=0&&!(/ค่าเสื่อม/.test(a.name)&&i<n0&&!a.open)).filter(i=>{const own=a.rows.find(e=>e.dr&&said(e)===i);if(own){moved.push({i,e:own,name:a.name,late:true});return false}
   const eq=x=>x.dr&&mi(x.t)===i;for(const b of A)if(b!==a&&b.no[0]==='5'&&!reg.test(b.name)){const e=b.rows.find(x=>eq(x)&&(amt.has(x.dr)&&vendor(x)&&vs.has(vendor(x))||vs.has(vendor(x))&&x.dr>=1000&&/บัญชี/.test(a.name)&&/บัญชี/.test(b.name+x.text)));if(e){moved.push({i,e,name:b.name});return false}}return true}),s=miss.length?(miss.includes(11)?'bad':'ask'):'ok';mark.push([a.no,{s,by:'ครบ 12 เดือน',msg:miss.length?`ไม่มีรายการเดือน ${ms(miss)}`:'',m:v}]);return{no:a.no,name:a.name,v,miss,moved,s}});
 {const g=per.filter(x=>x.miss.length);put('per','ค่าใช้จ่ายเป็นงวดต่อเนื่องไหม ขาดเดือนไหน',per.length?worst(per.map(x=>x.s)):'none',!per.length?'ไม่พบค่าใช้จ่ายประจำ':g.length?`ขาด ${g.length} จาก ${per.length} บัญชี: ${g.map(x=>`${x.name} (${ms(x.miss)})`).join(', ')}`:`ครบทุกงวดทั้ง ${per.length} บัญชี`,{per})}
 // รายการที่น่าจะลงซ้ำ: คนละใบ ผู้ขายเดียวกัน แล้วยอดรวมหรือยอดภาษีเท่ากัน หรือยอดกับคำอธิบายเหมือนกันทั้งคู่ ถ้าซ้ำตั้งแต่ 3 ใบถือว่าเป็นรายจ่ายประจำ
 {const isV=a=>/^ภาษีซื้อ/.test(a.name)&&a.no[0]==='1',cost=a=>a.no[0]==='5'&&!/ธรรมเนียมธนาคาร|เงินเดือน|ค่าเสื่อม|อัตราแลกเปลี่ยน|ตรวจสอบบัญชี|ทำบัญชี|ที่ปรึกษา/.test(a.name)||/^1[4-9]/.test(a.no)&&!/สะสม/.test(a.name),pay=[];
  const nm=t=>t.replace(/คชจ\.?(อื่น ?ๆ)?|บริษัท|บจก\.?|บจ\.|หจก\.?|จำกัด|ประเทศไทย|\(ไทย.*?\)|ค่าใช้จ่าย|ค่าบริการ|ค่าวัสดุอุปกรณ์|อุปกรณ์|สำนักงาน|[\s\/().,\-:*]/g,'').replace(/[\d]+/g,'');
  for(const[doc,L]of byDoc){const C=L.filter(e=>e.dr&&cost(e.a));if(!C.length||L.some(e=>isV(e.a)&&e.cr)||!L.some(e=>e.cr&&/^(11|2)/.test(e.a.no)))continue;const main=C.reduce((m,e)=>e.dr>m.dr?e:m);
   pay.push({doc,L,t:main.t,main,text:main.text,all:[...new Set(L.map(e=>nm(e.text)))].filter(x=>x.length>=5),gross:r2(L.filter(e=>e.dr&&(cost(e.a)||isV(e.a))).reduce((s,e)=>s+e.dr-e.cr,0)),vat:(v=>v.filter(x=>x>=100&&x>=v.reduce((s,y)=>s+y,0)/2))(L.filter(e=>e.dr&&isV(e.a)).map(e=>e.dr)),mo:L.map(said).find(x=>x!=null),ap:L.some(e=>e.cr&&/^2/.test(e.a.no)&&/เจ้าหนี้/.test(e.a.name)),cash:L.some(e=>e.cr&&/^11/.test(e.a.no)&&(isBank(e.a)||/เงินสด/.test(e.a.name))),reg:reg.test(main.a.name)})}
  const com=(X,Y,n)=>X.some(p=>{for(let i=0;i+n<=p.length;i++){const k=p.slice(i,i+n);if(Y.some(q=>q.includes(k)))return true}return false}),share=(x,y)=>com(x.all,y.all,7);
  const item=p=>[nm(p.L.filter(e=>e.dr&&cost(e.a)).map(e=>e.text.replace(e.a.name,'')).join(' ')).toLowerCase()],same=c=>c.some((p,i)=>c.slice(i+1).some(q=>com(item(p),item(q),6)));
  const dup=[],seen=[],group=(key,min)=>{const M=new Map();for(const p of pay)if(!p.reg)for(const k of new Set(key(p)))if(k>=min)(M.get(k)||M.set(k,[]).get(k)).push(p);return M};
  const add=(L,why,amt)=>{const k=L.map(p=>p.doc);if(seen.some(o=>k.every(d=>o.includes(d))))return;seen.push(k);L=[...L].sort((a,b)=>a.t.k-b.t.k);const ap=L.some((p,i)=>p.ap&&L.slice(i+1).some(q=>q.cash));if(!ap&&(amt<5000||!same(L))||L.every(p=>p.mo!=null)&&new Set(L.map(p=>p.mo)).size===L.length)return;dup.push({strong:ap,why:ap?'ตั้งเจ้าหนี้ไว้แล้ว ตอนจ่ายลงค่าใช้จ่ายอีกครั้ง':why,amt,L:L.map(p=>({t:p.t,doc:p.doc,no:p.main.a.no,name:p.main.a.name,text:p.text,dr:p.gross}))})};
  // จัดกลุ่มเฉพาะใบที่ผู้ขายหรือรายการตรงกัน เกิน 3 ใบถือว่าเป็นรายจ่ายประจำ
  const clus=L=>{const C=[];for(const p of L.slice(0,40)){const c=C.find(c=>c.some(q=>share(p,q)));c?c.push(p):C.push([p])}return C.filter(c=>c.length===2||c.length===3)};
  for(const[k,L]of group(p=>p.vat,100))for(const c of clus(L))add(c,'ผู้ขายเดียวกัน ภาษีซื้อยอดเท่ากัน',r2(k/.07));
  for(const[k,L]of group(p=>[p.gross],1000)){for(const c of clus(L))add(c,'ผู้ขายหรือรายการเดียวกัน ยอดรวมเท่ากัน',k)}
  dup.sort((a,b)=>b.strong-a.strong||b.amt-a.amt);for(const no of new Set(dup.flatMap(x=>x.L.map(e=>e.no)))){const L=dup.filter(x=>x.L.some(e=>e.no===no));mark.push([no,{s:'ask',by:'รายการซ้ำ',msg:`อาจลงซ้ำ: ${L.map(x=>`${fmt(x.amt)} (${x.L.map(e=>thD(e.t)).join(' กับ ')})`).join(', ')}`}])}
  put('dup','มีรายการลงซ้ำไหม',!A.length?'miss':dup.length?'ask':'ok',dup.length?`ให้เทียบบิล ${dup.length} ชุด${dup.some(x=>x.strong)?` ในนี้ ${dup.filter(x=>x.strong).length} ชุดตั้งเจ้าหนี้แล้วลงค่าใช้จ่ายซ้ำตอนจ่าย`:''}`:'ไม่พบรายการที่น่าสงสัย',{dup})}
 // ยอดต่างประเทศ: เรตที่ซ่อนอยู่ในแต่ละบิลต้องใกล้เรตของสกุลเงินที่เลือก และผลปรับต้องไม่ใหญ่ผิดปกติ
 {const N1=A.filter(a=>/^(11|12|21|22)/.test(a.no)&&/ต่างประเทศ|USD|CNY|RMB|EUR|JPY/i.test(a.name)&&(Math.abs(a.close)>1||S&&S.get(a.no)));
  const fx=N1.map(a=>{const J=a.rows.filter(e=>e.t.k===end.k&&(byDoc.get(e.doc)||[]).some(x=>/อัตราแลกเปลี่ยน/.test(x.a.name))&&/ปป|ปรับ|rate|USD|CNY/i.test(e.text)),adj=r2(J.reduce((s,e)=>s+e.dr-e.cr,0)),pre=r2(a.close-adj),pct=pre?Math.abs(adj/pre)*100:0,s=S&&S.get(a.no),x={no:a.no,name:a.name,close:bookOf(a),adj,pre,pct,wrong:[],msg:'',s:'ok',n:0},m=[];
   if(s&&s.fx.length){x.n=s.fx.length;const RT=s.rate,re=r2(s.fx.reduce((t,i)=>t+i.re,0)),bs=r2(s.fx.reduce((t,i)=>t+i.base,0));x.re=re;x.base=bs;
    for(const i of s.fx){if(i.cur==='THB'||!i.amt||!i.rate)continue;if(!i.base)continue;const im=i.base/i.amt;if(Math.abs(im/i.rate-1)<=.25)continue;const alt=Object.keys(RT).find(k=>k!==i.cur&&Math.abs(im/RT[k]-1)<=.2);x.wrong.push({...i,im,alt,fix:alt?r2(i.amt*RT[alt]):null})}
    const g=x.wrong.filter(i=>i.alt),o=x.wrong.filter(i=>!i.alt);x.gap=r2(g.reduce((t,i)=>t+i.fix-i.re,0));
    if(g.length)m.push(`น่าจะลงผิดสกุลเงิน ${g.length} บิล ถ้าเป็น ${[...new Set(g.map(i=>i.alt))].join(' ')} จริง ยอดคงค้างต่ำไป ${fmt(x.gap)}`);if(o.length)m.push(`เรตในบิลไม่ใกล้สกุลใด ${o.length} บิล`);
    if(!near(r2(Math.abs(a.close)-re)))m.push(`ยอดตีราคาในไฟล์ ${fmt(re)} ไม่ตรงบัญชี ${fmt(Math.abs(a.close))}`);if(!near(r2(Math.abs(pre)-bs)))m.push(`ยอดก่อนปรับในไฟล์ ${fmt(bs)} ไม่ตรงบัญชี ${fmt(Math.abs(pre))}`);if(m.length)x.s='bad'}
   if(!J.length&&Math.abs(a.close)>1){m.push('ไม่พบรายการปรับอัตราแลกเปลี่ยนสิ้นงวด');if(x.s==='ok')x.s='ask'}
   else if(pct>10){m.push(`ปรับอัตราแลกเปลี่ยน ${fmt(Math.abs(adj))} คิดเป็น ${pct.toFixed(1)}% ของยอดก่อนปรับ สูงเกินกว่าที่ค่าเงินขยับได้ตามปกติ`);if(x.s==='ok')x.s='ask'}
   x.msg=m.join(' / ');mark.push([a.no,{s:x.s,by:'อัตราแลกเปลี่ยน',msg:x.msg}]);return x});
  // คำอธิบายแบบ USD100,000*34.5 ต้องคูณได้เท่ากับยอดที่ลง
  const calc=[],sd=new Set();for(const a of A)for(const e of a.rows){const k=e.text.match(/(?:USD|CNY|RMB|EUR)\s*([\d,]+(?:\.\d+)?)\s*\*\s*(\d+(?:\.\d+)?)/i);if(!k||sd.has(e.doc)||e.t.k===end.k)continue;const v=r2(num(k[1].replace(/,/g,''))*+k[2]);if(v<1000)continue;sd.add(e.doc);const L=byDoc.get(e.doc)||[],hit=L.some(x=>[x.dr,x.cr].some(z=>z&&Math.abs(z/v-1)<.02))||[r2(L.reduce((s,x)=>s+x.dr,0)),r2(L.filter(x=>x.text===e.text).reduce((s,x)=>s+x.dr,0))].some(z=>Math.abs(z/v-1)<.02);if(!hit)calc.push({t:e.t,doc:e.doc,name:a.name,text:e.text,dr:Math.max(e.dr,e.cr),v})}
  const g=fx.filter(x=>x.msg);put('fx','ยอดต่างประเทศตีราคาสิ้นงวดถูกไหม',!fx.length?'none':calc.length&&!g.length?'ask':worst(fx.map(x=>x.s)),!fx.length?'ไม่มียอดค้างเป็นเงินต่างประเทศ':[g.length?`ให้ดู ${g.length} จาก ${fx.length} บัญชี: ${g.map(x=>x.name).join(', ')}`:`ปกติทั้ง ${fx.length} บัญชี`,calc.length?`เรตในคำอธิบายไม่ตรงยอด ${calc.length} รายการ`:''].filter(Boolean).join(' / '),{fx,calc})}
 // ค่าเสื่อม: เทียบกับวันที่ซื้อ และเทียบอัตราระหว่างหมวด
 {const key=x=>x.replace(/ค่าเสื่อมราคาสะสม|ค่าเสื่อมสะสม/,'').replace(/[\s\-–:/]/g,''),N=t=>Date.UTC(t.y,t.m-1,t.d)/864e5,e0=N(end),dep=[];
  for(const c of A.filter(a=>/^1/.test(a.no)&&/เสื่อม.*สะสม/.test(a.name))){const a=A.find(x=>/^1/.test(x.no)&&!/สะสม/.test(x.name)&&key(x.name)===key(c.name));if(!a)continue;
   const cut=months(c,e=>e.cr-e.dr),got=r2(cut.reduce((s,x)=>s+x,0)),buy=months(a,e=>e.dr-e.cr);let bal=a.open,base=a.open;const early=[];buy.forEach((x,i)=>{bal=r2(bal+x);if(cut[i]>0&&bal<=0)early.push(i)});for(const e of a.rows)base+=(e.dr-e.cr)*Math.min(365,e0-N(e.t)+1)/365;
   const first=a.rows.filter(e=>e.dr).sort((x,y)=>x.t.k-y.t.k)[0];if(a.close<=0&&!got)continue;const full=r2(a.close+c.close)<=1;dep.push({no:a.no,cno:c.no,name:a.name,open:a.open,cost:a.close,got,base:r2(base),rate:base>0?got/base*100:null,early,first:a.open?null:first&&first.t,full,adds:a.rows.map(e=>({t:e.t,text:e.text,dr:e.dr-e.cr,doc:e.doc,name:a.name}))})}
  const rs=dep.filter(x=>!x.early.length&&x.rate).map(x=>Math.round(x.rate)),mode=[...rs].sort((a,b)=>rs.filter(x=>x===b).length-rs.filter(x=>x===a).length)[0],ok2=rs.filter(x=>x===mode).length>=2;
  for(const x of dep){x.exp=r2(x.base*(ok2?mode:20)/100);x.er=ok2?mode:20;x.msg=x.early.length?`ตัดค่าเสื่อมเดือน ${ms(x.early)} ก่อนมีทรัพย์สิน${x.first?` (ซื้อชิ้นแรก ${thD(x.first)})`:''} ที่อัตรา ${x.er}% ควรเป็นราว ${fmt(x.exp)} บันทึกไว้ ${fmt(x.got)}`:!x.got&&x.cost>0&&!x.full?'ไม่มีการตัดค่าเสื่อมในรอบนี้':x.rate>34?`คิดได้ ${x.rate.toFixed(1)}% ต่อปี สูงผิดปกติ`:ok2&&!x.full&&Math.abs(x.rate-mode)>2?`คิดได้ ${x.rate.toFixed(1)}% ต่อปี หมวดอื่นส่วนใหญ่ ${mode}% ดูทะเบียนทรัพย์สิน`:'';x.s=x.msg?'ask':'ok';mark.push([x.cno,{s:x.s,by:'คำนวณค่าเสื่อม',msg:x.msg}])}
  // มีทะเบียน: เทียบราคาทุน ค่าเสื่อมสะสม ค่าเสื่อมงวดนี้ แล้วคิดค่าเสื่อมใหม่ทีละชิ้น (เส้นตรง นับวันแรก ปีละ 365 วัน)
  const useF=F&&F.A.length&&(!F.end||F.end.k===end.k),s0=e0-364;
  if(useF){for(const f of F.A){let x=dep.find(d=>d.no===f.no);if(!x){dep.push(x={no:f.no,cno:f.cno,name:f.name,open:0,cost:0,got:0,base:0,rate:null,early:[],adds:[]})}
    const T=k=>r2(f.items.reduce((s,i)=>s+i[k],0)),c=gl.get(x.cno),cum=c?-bookOf(c):0,items=f.items.map(i=>{let t=i.t,yr=false;if(!i.open&&i.dep>0&&N(i.t)<s0){const u={...i.t,y:i.t.y+43};if(N(u)>=s0&&N(u)<=e0){t=u;yr=true}}
     const base=i.cost-i.salv,days=e0-Math.max(N(t),s0)+1,exp=!i.line?null:days<=0?0:r2(Math.min(base*i.rate/100*Math.min(days,365)/365,Math.max(0,base-i.open))),d=exp==null?0:r2(i.dep-exp);
     return{...i,real:t,yr,exp,d,late:!yr&&!i.open&&i.dep>0&&N(i.t)<s0}}),bad=items.filter(i=>i.yr||i.late||Math.abs(i.d)>1);
    const df={cost:r2(bookOf(gl.get(x.no)||{no:x.no,close:0})-T('cost')),dep:r2(x.got-T('dep')),cum:r2(cum-T('open')-T('dep'))},yr=items.filter(i=>i.yr),oth=bad.filter(i=>!i.yr),m=[];
    if(yr.length)m.push(`ปีที่เริ่มใช้ผิด ${yr.length} ชิ้น (${yr[0].t.y+543} น่าจะเป็น ${yr[0].real.y+543}) ค่าเสื่อมเกินไป ${fmt(r2(yr.reduce((s,i)=>s+i.d,0)))}`);
    if(oth.length)m.push(`ค่าเสื่อมที่คำนวณใหม่ไม่ตรง ${oth.length} ชิ้น ต่าง ${fmt(r2(oth.reduce((s,i)=>s+i.d,0)))}`);
    const cr=(gl.get(x.no)||{rows:[]}).rows.find(e=>e.cr&&near(r2(e.cr+df.cost)));
    if(!near(df.cost))m.push(`ราคาทุนในบัญชี${df.cost<0?'น้อย':'มาก'}กว่าทะเบียน ${fmt(Math.abs(df.cost))}${cr?` ตรงกับรายการลด ${thD(cr.t)} ที่ทะเบียนยังไม่ได้ปรับ`:''}`);
    if(!near(df.dep))m.push(`ค่าเสื่อมในบัญชี${df.dep<0?'น้อย':'มาก'}กว่าทะเบียน ${fmt(Math.abs(df.dep))}`);if(near(df.dep)&&!near(df.cum))m.push(`ค่าเสื่อมสะสมต่างจากทะเบียน ${fmt(df.cum)}`);
    Object.assign(x,{reg:{cost:T('cost'),dep:T('dep'),cum:r2(T('open')+T('dep')),n:items.length,rates:[...new Set(f.items.map(i=>i.rate))].sort((a,b)=>a-b)},df,bad,msg:m.join(' / '),s:!near(df.cost)||!near(df.dep)||!near(df.cum)?'bad':bad.length?'ask':'ok'})}
   for(const x of dep)if(!x.reg){x.msg='ไม่มีหมวดนี้ในทะเบียน';x.s='ask'}
   for(const x of dep){const k=mark.findIndex(m=>m[0]===x.cno&&m[1].by==='คำนวณค่าเสื่อม');if(k>=0)mark.splice(k,1);if(x.cno)mark.push([x.cno,{s:x.s,by:'ทะเบียนทรัพย์สิน',msg:x.msg}]);mark.push([x.no,{s:x.reg&&!near(x.df.cost)?'bad':x.reg?'ok':'ask',by:'ทะเบียนทรัพย์สิน',msg:x.reg&&near(x.df.cost)?'':x.msg}])}}
  const wf=F&&!useF?' ทะเบียนที่วางเป็นคนละงวด จึงไม่ได้ใช้':'';
  const g=dep.filter(x=>x.msg);if(useF)put('dep','ทรัพย์สินและค่าเสื่อมตรงทะเบียนไหม',worst(dep.map(x=>x.s)),g.length?`ให้ดู ${g.length} จาก ${dep.length} หมวด: ${g.map(x=>x.name).join(', ')}`:`ตรงทั้ง ${dep.length} หมวด`,{dep,fa:true});else put('dep','ค่าเสื่อมสอดคล้องกับวันที่ซื้อไหม',!dep.length?'none':g.length?'ask':'ok',!dep.length?'ไม่มีทรัพย์สินที่คิดค่าเสื่อม':g.length?`ให้ดู ${g.length} จาก ${dep.length} หมวด: ${g.map(x=>x.name).join(', ')}`:`สอดคล้องทั้ง ${dep.length} หมวด ยังไม่ได้เทียบทะเบียน`+wf,{dep})}
 // ยอดที่ต้องมีหลักฐาน: ยอดยกมาไม่ขยับ ลูกหนี้ไม่มีรับชำระ รายการปรับก้อนใหญ่วันสิ้นงวด
 {const odd=[],cash=a=>/^11/.test(a.no)&&(isBank(a)||/เงินสด/.test(a.name)),sales=-A.filter(a=>a.no[0]==='4').reduce((s,a)=>s+a.close,0);
  for(const a of A){const li=a.no[0]==='2';if(!(li&&/ค้างจ่าย|เจ้าหนี้|รับล่วงหน้า|ทดรอง/.test(a.name)||/^1/.test(a.no)&&/ลูกหนี้|ทดรอง|ค้างรับ/.test(a.name))||isWhtAcc(a)||/สรรพากร|กู้/.test(a.name))continue;const o=li?-a.open:a.open,cut=a.rows.reduce((s,e)=>s+(li?e.dr:e.cr),0),left=r2(o-cut);if(left>=100)odd.push({k:'old',no:a.no,name:a.name,amt:left,msg:`ยอดยกมา ${fmt(o)} ยังไม่เคลียร์ ${fmt(left)} ทั้งรอบบัญชี`})}
  for(const a of A.filter(a=>/^1/.test(a.no)&&/ลูกหนี้การค้า/.test(a.name))){const add=r2(a.rows.reduce((s,e)=>s+e.dr,0)),got=a.rows.filter(e=>e.cr&&(byDoc.get(e.doc)||[]).some(x=>cash(x.a)&&x.dr));if(!(add>=1e5)||got.length)continue;const m0=Math.min(...a.rows.filter(e=>e.dr).map(e=>mi(e.t))),loan=A.filter(x=>/^2/.test(x.no)&&/กู้ยืม/.test(x.name)).flatMap(x=>x.rows.filter(e=>e.cr>=1e5&&mi(e.t)>=m0&&!/ปป|ปรับ/.test(e.text)&&(byDoc.get(e.doc)||[]).some(y=>cash(y.a)&&y.dr)).map(e=>({...e,name:x.name}))),ls=r2(loan.reduce((s,e)=>s+e.cr,0));
   odd.push({k:'ar',no:a.no,name:a.name,amt:bookOf(a),msg:`ขายเชื่อ ${fmt(add)} ไม่มีรับชำระเลย${ls?` ช่วงเดียวกันมีเงินเข้าลงเป็นเงินกู้ยืม ${fmt(ls)} ให้ยืนยันว่าเป็นเงินกู้จริง`:''}`,L:loan.map(e=>({t:e.t,doc:e.doc,name:e.name,text:e.text,dr:e.cr}))})}
  for(const a of A.filter(a=>a.no[0]==='2'&&/เจ้าหนี้การค้า/.test(a.name))){const V=new Map(),nm=t=>t.replace(/ซื้อเชื่อจาก|ชำระหนี้ให้|บริษัท|จำกัด|[\s.,()]/g,'').slice(0,14);for(const e of a.rows)if(e.cr&&/ซื้อเชื่อจาก/.test(e.text)&&N0(end)-N0(e.t)>180){const k=nm(e.text);(V.get(k)||V.set(k,[]).get(k)).push(e)}
   for(const[k,L]of V){if(k.length<5||a.rows.some(e=>e.dr&&nm(e.text).startsWith(k.slice(0,9))))continue;const s=r2(L.reduce((s,e)=>s+e.cr,0));if(s>=1e5)odd.push({k:'ap',no:a.no,name:a.name,amt:s,msg:`${L[0].text.replace(/ซื้อเชื่อจาก\s*/,'')} ค้าง ${fmt(s)} เกิน 6 เดือน ไม่มีการจ่ายเลยทั้งปี`})}}
  const lim=Math.max(1e5,Math.abs(sales)*.01);for(const[doc,L]of byDoc){if(!L.every(e=>e.t.k===end.k)||!L.some(e=>/ปป\.?|ปรับปรุง|ปรับยอด/.test(e.text))||L.some(e=>/ค่าเสื่อม|กำไรสะสม|อัตราแลกเปลี่ยน/.test(e.a.name)))continue;const tot=r2(L.reduce((s,e)=>s+e.dr,0));if(tot<lim)continue;const d=L.filter(e=>e.dr).sort((x,y)=>y.dr-x.dr)[0],c=L.filter(e=>e.cr).sort((x,y)=>y.cr-x.cr)[0];odd.push({k:'adj',no:d.a.no,name:d.a.name,amt:tot,msg:`ปรับปรุงวันสิ้นงวด ${fmt(tot)} เดบิต ${d.a.name} เครดิต ${c?c.a.name:'-'} ต้องมีรายละเอียดประกอบ`})}
  odd.sort((x,y)=>y.amt-x.amt);for(const x of odd)mark.push([x.no,{s:'ask',by:x.k==='old'?'ยอดยกมา':x.k==='ar'||x.k==='ap'?'การชำระ':'รายการปรับสิ้นงวด',msg:x.msg}]);
  put('odd','มียอดไหนต้องหาหลักฐานเพิ่ม',!A.length?'miss':odd.length?'ask':'ok',odd.length?[['ar','ลูกหนี้ไม่มีรับชำระ'],['adj','ปรับก้อนใหญ่วันสิ้นงวด'],['ap','เจ้าหนี้ไม่เคยจ่าย'],['old','ยอดเก่าไม่เคลียร์']].map(([k,t])=>{const n=odd.filter(x=>x.k===k).length;return n?`${t} ${n}`:''}).filter(Boolean).join(' / '):'ไม่พบยอดที่ผิดสังเกต',{odd})}
 const order=['bank','fx','pre','dep','vin','vout','rev','tax','wht','sus','per','dup','odd'];Q.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
 return{Q,mark,mon}}
/** q: ผลจาก quest() ถ้าส่งมา ผลตรวจรายบัญชีจะมาจากคำถามเหล่านี้เท่านั้น */
function check(D,stm={},vat=null,small=0,q=null){ // small: เรื่องรอพิจารณาที่ยอดไม่เกินนี้ลดเป็นข้อสังเกต // stm: {เลขที่บัญชี: ยอดตาม Statement วันสิ้นปี}
 const{G,W,subs,end,P}=D,gl=G?G.A:new Map(),wp=W?W.A:new Map();
 const mi=t=>(t.y-end.y)*12+t.m-end.m+11,mon=[...Array(12)].map((_,i)=>MS[(end.m+i)%12]);
 const byDoc=new Map();for(const a of gl.values())for(const e of a.rows)if(e.doc)(byDoc.get(e.doc)||byDoc.set(e.doc,[]).get(e.doc)).push({...e,a});
 const isWht=a=>/หัก ณ ที่จ่าย/.test(a.name)&&/^2/.test(a.no),isCash=a=>/^11/.test(a.no)&&/เงินสด|เงินฝาก|ธนาคาร|\d{3}-\d-\d{4,}/.test(a.name)&&!/ลูกหนี้/.test(a.name);
 const total=(re,g)=>[...gl.values()].filter(a=>re.test(a.name)&&a.no[0]===g).reduce((s,a)=>s+a.close,0);
 const rev=-[...gl.values()].filter(a=>a.no[0]==='4').reduce((s,a)=>s+a.close,0),cap=-[...gl.values()].filter(a=>a.no[0]==='3'&&/ทุน/.test(a.name)).reduce((s,a)=>s+a.close,0);
 const entTop=[...gl.values()].filter(a=>a.no[0]==='5'&&/รับรอง/.test(a.name)).reduce((m,a)=>!m||a.close>m.close?a:m,null);
 const ent=total(/รับรอง/,'5'),entMax=Math.min(Math.max(rev,cap)*0.003,1e7);
 const revA=[...gl.values()].filter(a=>a.no[0]==='4'&&/ขาย|บริการ/.test(a.name)),mainRev=revA.reduce((m,a)=>!m||a.close<m.close?a:m,null);
 // เทียบรายเดือน: เฉพาะเดือนที่มีรายงาน
 const cmpV=(add,label,A,k,nk,what,src,sg,skip)=>{const has=vat.map(m=>m[nk]>0),B=vat.map(m=>m[k]);if(!has.some(Boolean)){add('miss',label,'',{need:label+' ทั้งปี'});return}
  const D=A.map((x,i)=>has[i]?r2(x-B[i]):null),bad=D.map((d,i)=>d&&Math.abs(d)>1?i:-1).filter(i=>i>=0),no=mon.filter((_,i)=>!has[i]&&Math.abs(A[i])>0),t=r2(D.reduce((x,d)=>x+(d||0),0)),x={amt:t||null,cmp:{a:A,b:B.map((v,i)=>has[i]?v:null),la:what,lb:label}};
  const nd=no.length?{need:label+' เดือน '+no.join(' ')}:{};
  if(bad.length){ // จับคู่ด้วยยอดเงินในเดือนที่ต่าง เหลือเฉพาะใบที่ไม่มีคู่
   const side=nk==='ns'?'s':'p',f=k==='sales'?'base':'vat',ym=t=>t.y+'-'+String(t.m).padStart(2,'0'),un=[];
   for(const i of bad){const P=vat[i].p,gl1=src.flatMap(a=>a.rows).filter(e=>ym(e.t)===P&&!(skip&&closing(e.doc))),rp=(vat.rows||[]).filter(e=>e.type===side&&e.per===P&&e[f]);const left=[...rp];
    for(const e of gl1){const v=r2(sg*(e.dr-e.cr)),j=left.findIndex(q=>Math.abs(q[f]-v)<.02);if(j>=0)left.splice(j,1);else un.push({...e,text:'มีในบัญชี ไม่มีในรายงาน: '+e.text})}
    for(const q of left){const[y,m,d]=(q.date||P+'-01').split('-').map(Number),neg=(sg<0)!==(q[f]<0);un.push({t:{y,m,d,k:y*10000+m*100+d},doc:q.doc,text:'มีในรายงาน ไม่มีในบัญชี: '+q.party,dr:neg?0:Math.abs(q[f]),cr:neg?Math.abs(q[f]):0})}}
   x.rows=un;Object.assign(x,nd)}
  if(bad.length)add('ask',label,`ไม่ตรงเดือน ${bad.map(i=>mon[i]).join(' ')} ${what}ต่างจากรายงานรวม ${fmt(t)}${no.length?' และยังขาดรายงานเดือน '+no.join(' '):''}`,x);else add(no.length?'miss':'ok',label,no.length?`ตรงทุกเดือนที่มีรายงาน ยังขาดรายงานเดือน ${no.join(' ')}`:'',{...x,...nd})};
 // ใบสำคัญที่โอนปิดภาษีสิ้นเดือน ไม่นับเป็นภาษีของเดือน
 const closing=d=>{const L=byDoc.get(d)||[];return L.some(x=>/สรรพากร|ภาษีมูลค่าเพิ่ม/.test(x.a.name))||L.some(x=>/^ภาษีซื้อ$/.test(x.a.name))&&L.some(x=>/^ภาษีขาย$/.test(x.a.name))};
 const perM=(L,sg,skip)=>{const v=Array(12).fill(0);for(const a of L)for(const e of a.rows){const i=mi(e.t);if(i>=0&&i<12&&!(skip&&closing(e.doc)))v[i]=r2(v[i]+sg*(e.dr-e.cr))}return v};
 const out=[];
 for(const no of [...new Set([...wp.keys(),...gl.keys()])].sort()){
  const w=wp.get(no),a=gl.get(no),name=(w||a).name,book=w?r2(w.dr-w.cr):a.close,g=+no[0],F=[];
  const add=(s,by,msg,x={})=>F.push({s:s==='ask'&&x.amt!=null&&Math.abs(x.amt)<=small?'note':s,by,msg,...x});
  // 1) กระดาษทำการต้องเท่ากับแยกประเภท
  if(W&&G){if(!a)add('bad','แยกประเภท','ไม่มีบัญชีนี้ในแยกประเภท');else if(!w){if(a.close)add('bad','แยกประเภท','มียอดในแยกประเภทแต่ไม่อยู่ในกระดาษทำการ',{ev:a.close})}else{const d=r2(book-a.close);add(d?'bad':'ok','แยกประเภท',d?`ต่างจากแยกประเภท ${fmt(d)}`:'',{ev:a.close})}}
  for(const s of subs){const b=s.A.get(no);if(b&&a&&b.close!==a.close){const fx=r2(a.rows.filter(e=>(byDoc.get(e.doc)||[]).some(x=>/อัตราแลกเปลี่ยน/.test(x.a.name))&&mi(e.t)===11).reduce((q,e)=>q+e.dr-e.cr,0));if(fx&&fx===r2(a.close-b.close))add('ok','แผ่นรายละเอียด','');else add('ask','แผ่นรายละเอียด',`แผ่น "${s.name}" ยอด ${fmt(Math.abs(b.close))} ต่างจากแยกประเภท ${fmt(Math.abs(r2(b.close-a.close)))} อาจพิมพ์ก่อนปรับปรุง`,{amt:b.close-a.close})}}
  if(a){const R=a.rows,m=Array(12).fill(0),cnt=Array(12).fill(0);for(const e of R){const i=mi(e.t);if(i>=0&&i<12){m[i]=r2(m[i]+e.dr-e.cr);cnt[i]++}}
   const days=[];{let b=a.open;R.map((e,i)=>[e,i]).sort((x,y)=>x[0].t.k-y[0].t.k||x[1]-y[1]).forEach(([e])=>{b=r2(b+e.dr-e.cr);const z=days[days.length-1];if(z&&z.t.k===e.t.k)z.b=b;else days.push({t:e.t,b})})}
   const decCr=r2(R.filter(e=>mi(e.t)===11).reduce((s,e)=>s+e.cr,0));
   // 2) ธนาคาร: ยอดสิ้นปีต้องตรง Statement (ไม่ดูยอดระหว่างปี)
   if(isCash(a)&&!/เงินสด/.test(name)&&(book||no in stm)){if(no in stm){const d=r2(book-stm[no]);add(d?'bad':'ok','Statement',d?`Statement ${fmt(stm[no])} ต่างจากกระดาษทำการ ${fmt(d)}`:'',{stm:true})}else add('miss','Statement','',{need:'Statement ธนาคาร ณ วันสิ้นปี',stm:true})}
   // 3) บัญชีที่ต้องล้าง
   if(/บัญชีพัก|รอตรวจสอบ|ทดรองจ่าย/.test(name)&&g<=2)add(book?'ask':'ok','ควรเป็นศูนย์',book?`คงค้าง ${fmt(Math.abs(book))} ควรเคลียร์หรือระบุเจ้าของรายการ`:'',{amt:book});
   if(/^ภาษี(ซื้อ|ขาย)$/.test(name))add(book?'bad':'ok','ควรเป็นศูนย์',book?`ยังไม่โอนปิด ${fmt(Math.abs(book))}`:'');
   if(/ยังไม่ถึงกำหนด/.test(name)&&book){const old=R.filter(e=>e.dr&&mi(e.t)<=5),s=r2(old.reduce((x,e)=>x+e.dr,0)+Math.max(a.open,0)-R.reduce((x,e)=>x+e.cr,0));if(s>0)add('ask','อายุรายการ',`มียอดตั้งไว้เกิน 6 เดือนประมาณ ${fmt(s)} ตรวจว่ายังได้ใบกำกับหรือไม่`,{rows:old,amt:s});else add('ok','อายุรายการ','')}
   if(g===1&&/จ่ายล่วงหน้า/.test(name)&&!/ภาษี|เงินเดือน/.test(name)&&(book||P&&P.by.has(no))){if(!P||!P.by.has(no))add('miss','ตารางจ่ายล่วงหน้า',P?'ไม่มีเลขที่บัญชีนี้ในตารางจ่ายล่วงหน้า':'',{need:'ตารางค่าใช้จ่ายจ่ายล่วงหน้า'});else{const v=P.by.get(no),d=r2(book-v);add(d?'bad':'ok','ตารางจ่ายล่วงหน้า',d?`ควรเหลือ ${fmt(v)} ต่างจากกระดาษทำการ ${fmt(d)} ${d>0?'ยังตัดจ่ายไม่ครบ':'ตัดจ่ายเกินหรือบันทึกขาด'}`:'')}}
   // 4) สินค้า สินทรัพย์ถาวร ค่าเสื่อม
   if(g===1&&/สินค้า|งานระหว่างทำ|วัตถุดิบ/.test(name)&&book)add('miss','รายงานตรวจนับ','',{need:'รายงานสินค้าคงเหลือ/งานระหว่างทำ'});
   if(/ค่าเสื่อมราคาสะสม/.test(name)){const suf=no.split('-')[1],key=s=>s.replace(/ค่าเสื่อมราคา(สะสม)?|[-\s]/g,'');const e=[...gl.values()].find(b=>b.no[0]==='5'&&/ค่าเสื่อม/.test(b.name)&&key(b.name)===key(name))||[...gl.values()].find(b=>b.no[0]==='5'&&/ค่าเสื่อม/.test(b.name)&&b.no.split('-')[1]===suf);
    if(e){const ev=r2(a.open-e.close),d=r2(a.close-ev);add(d?'ask':'ok','ค่าเสื่อมปีนี้ '+e.no,d?`ยอดเพิ่มไม่เท่าค่าเสื่อมในค่าใช้จ่าย ต่าง ${fmt(d)}`:'',{amt:d})}else add('ask','ค่าเสื่อมปีนี้','ไม่พบบัญชีค่าเสื่อมราคาที่คู่กัน')}
   else if(g===1&&[...gl.values()].some(b=>/ค่าเสื่อมราคาสะสม/.test(b.name)&&b.name.replace(/ค่าเสื่อมราคาสะสม|[-\s]/g,'')===name.replace(/[-\s]/g,''))&&book){add('miss','ทะเบียนสินทรัพย์','',{need:'ทะเบียนสินทรัพย์'});const o=R.filter(e=>e.cr);if(o.length)add('ask','รายการลดระหว่างปี',`มีรายการลด ${fmt(o.reduce((s,e)=>s+e.cr,0))} ตรวจว่าขาย ตัดจำหน่าย หรือแก้รายการ`,{rows:o,amt:o.reduce((s,e)=>s+e.cr,0)})}
   // 5) หนี้สินค้าง
   if(g===2&&(isWht(a)||/ประกันสังคม/.test(name))){const ev=-decCr,d=r2(a.close-ev);if(book||decCr)add(d?'ask':'ok','ยอดตั้งเดือน '+mon[11],d?`คงค้าง ${fmt(Math.abs(a.close))} แต่ตั้งเดือน ${mon[11]} ${fmt(decCr)} อาจมีเดือนก่อนค้างนำส่งหรือนำส่งเกิน`:'',{amt:d});if(book)add('miss','แบบที่ยื่น','',{need:/สังคม/.test(name)?'สปส.1-10':(name.match(/ภ\.?ง\.?ด\.?\s*\d+/)||['แบบภาษีหัก ณ ที่จ่าย'])[0]+' ทั้งปี'})}
   else if(g===2&&/ค้างจ่าย/.test(name)&&book){const paid=R.reduce((s,e)=>s+e.dr,0),left=r2(-a.open-paid);if(left>0)add('ask','ยอดยกมาต้นปี',`ยอดยกมายังไม่ได้จ่าย ${fmt(left)}`,{amt:left});
    const big=/เงินเดือน/.test(name)?[]:R.filter(e=>e.cr>=100000);if(big.length)add('ask','เอกสารประกอบ',`ตั้งรายการละ 100,000 ขึ้นไป ${big.length} รายการ รวม ${fmt(big.reduce((s,e)=>s+e.cr,0))} ดูใบแจ้งหนี้`,{rows:big,amt:big.reduce((s,e)=>s+e.cr,0)});else if(left<=0)add('ok','ยอดยกมาต้นปี','')}
   // 6) กรรมการ
   if(/กรรมการ/.test(name)&&g<=2){if(book)add('miss','สัญญาเงินกู้','',{need:'สัญญาเงินกู้ยืมกรรมการ'});const hi=days.reduce((x,y)=>y.b>x.b?y:x,{b:a.open,t:null});if(g===1&&hi.b>0)add('ask','ดอกเบี้ยรับ',`ระหว่างปีมียอดให้กู้สูงสุด ${fmt(hi.b)}${hi.t?' เมื่อ '+thD(hi.t):''} พิจารณาดอกเบี้ยรับ`,{amt:hi.b})}
   // 7) เงินตราต่างประเทศ
   if(g<=2&&/ต่างประเทศ|USD|EUR|JPY|CNY/i.test(name)&&book){const fx=R.some(e=>mi(e.t)===11&&(byDoc.get(e.doc)||[]).some(x=>/อัตราแลกเปลี่ยน/.test(x.a.name)));add(fx?'ok':'ask','ปรับอัตราแลกเปลี่ยน',fx?'':'ไม่พบรายการปรับอัตราแลกเปลี่ยนในเดือนสิ้นปี',{amt:book})}
   // 8) ทุน กำไรสะสม
   if(g===3)add(R.length?'ask':'ok','ยอดยกมาต้นปี',R.length?`มีการเคลื่อนไหวระหว่างปี ${R.length} รายการ`:'',{rows:R.length?R:null});
   if(g===3&&book)add('miss','งบปีก่อน','',{need:'งบการเงินปีก่อนและหนังสือรับรอง'});
   // 9) รายได้ และยอดผิดฝั่ง
   if(g===4&&/ขาย|บริการ/.test(name)&&!/ส่วนลด|รับคืน/.test(name)){if(!vat)add('miss','รายงานภาษีขาย','',{need:'รายงานภาษีขาย ทั้งปี'});else if(a===mainRev)cmpV(add,'รายงานภาษีขาย',perM(revA,-1),'sales','ns','รายได้ในบัญชี',revA,-1,false)}
   if(vat&&/^ภาษีขาย$/.test(name))cmpV(add,'รายงานภาษีขาย',perM([a],-1,true),'out','ns','ภาษีขายในบัญชี',[a],-1,true);
   if(vat&&/^ภาษีซื้อ$/.test(name))cmpV(add,'รายงานภาษีซื้อ',perM([a],1,true),'inn','np','ภาษีซื้อในบัญชี',[a],1,true);
   const contra=/สะสม|ส่วนลด|รับคืน|ส่งคืน|อัตราแลกเปลี่ยน|ส่วนขาด/.test(name);
   if(book&&!contra&&((g===1||g===5)&&book<0||(g===2||g===4)&&book>0))add('bad','ฝั่งของยอด',`ยอดอยู่ฝั่ง${book>0?'เดบิต':'เครดิต'} ผิดจากปกติ`);
   if(g===4&&/ส่วนลดจ่าย|รับคืน/.test(name)&&book<0)add('ask','ฝั่งของยอด','ส่วนลดจ่ายควรอยู่ฝั่งเดบิต ตรวจว่าใช้บัญชีถูกหรือไม่',{rows:R,amt:book});
   // 10) ค่าใช้จ่ายประจำ
   if(g===5&&/ค่าเช่า|^เงินเดือน|ประกันสังคม|ค่าไฟ|ค่าน้ำประปา|ค่าโทรศัพท์|อินเทอร์เน็ต|บริการส่วนกลาง|บริการ(ทาง)?บัญชี|ทำบัญชี|ค่าเสื่อมราคา/.test(name)){
    const miss=mon.filter((_,i)=>!cnt[i]),v=m.filter(x=>x>0).sort((x,y)=>x-y),md=v[v.length>>1]||0,odd=m.map((x,i)=>v.length>=6&&x>md*2.5?i:-1).filter(i=>i>=0);
    if(miss.length)add(cnt[11]?'ask':'bad','ครบ 12 เดือน',`ไม่มีรายการเดือน ${miss.join(' ')}`,{m,est:md*miss.length});else add('ok','ครบ 12 เดือน','',{m});
    if(odd.length)add('ask','ยอดรายเดือน',`เดือน ${odd.map(i=>mon[i]).join(' ')} สูงกว่าเดือนทั่วไปเกิน 2.5 เท่า`,{m,amt:odd.reduce((x,i)=>x+m[i]-md,0)})}
   // 11) ภาษีเงินได้
   if(g===5&&/รับรอง/.test(name)&&book&&a===entTop){const o=r2(ent-entMax);add(o>0?'ask':'ok','เพดานทางภาษี',o>0?`ค่ารับรองทุกบัญชีรวม ${fmt(ent)} เพดาน 0.3% ${fmt(entMax)} อาจต้องบวกกลับ ${fmt(o)}`:'',{amt:o})}
   if(g===5&&/ต้องห้าม|เบี้ยปรับ|เงินเพิ่ม$|ค่าปรับ|ไม่ขอคืน|ขอคืนไม่ได้|ภาษีออกให้/.test(name)&&book)add('ask','รายจ่ายต้องห้าม',`ตรวจว่าต้องบวกกลับในการคำนวณภาษีหรือไม่`,{rows:R,amt:book});
   // 12) หัก ณ ที่จ่าย: ใบสำคัญที่จ่ายเงินแล้ว แต่ไม่มีบัญชีภาษีหักในใบเดียวกัน
   if(g===5&&/ค่าบริการ|ค่าจ้าง|ซ่อม|โฆษณา|ค่าเช่า|ค่าขนส่ง|ตรวจสอบบัญชี|ที่ปรึกษา/.test(name)&&!/นำเข้า/.test(name)){const q=R.filter(e=>{if(e.dr<1000||!e.doc)return false;const L=byDoc.get(e.doc);return L.some(x=>isCash(x.a)&&x.cr)&&!L.some(x=>isWht(x.a))});
    if(q.length)add('ask','หัก ณ ที่จ่าย',`จ่ายแล้วแต่ใบสำคัญไม่มีภาษีหัก ${q.length} รายการ รวม ${fmt(q.reduce((s,e)=>s+e.dr,0))}`,{rows:q,amt:q.reduce((s,e)=>s+e.dr,0)});else add('ok','หัก ณ ที่จ่าย','')}
   // 13) อาจเป็นสินทรัพย์
   if(g===5&&/วัสดุ|เครื่องมือ|อุปกรณ์|เบ็ดเตล็ด/.test(name)&&!/^51|ค่าเสื่อม|วัตถุดิบ/.test(no+name)){const q=R.filter(e=>e.dr>=LIM).sort((x,y)=>y.dr-x.dr);if(q.length)add('ask','รายการใหญ่',`ดูว่าเป็นสินทรัพย์หรือต้นทุน รายการละ ${LIM.toLocaleString()} ขึ้นไป ${q.length} รายการ รวม ${fmt(q.reduce((s,e)=>s+e.dr,0))}`,{rows:q,amt:q.reduce((s,e)=>s+e.dr,0)})}
   // 14) บันทึกซ้ำ: ยอดและคำอธิบายเดียวกัน คนละใบสำคัญ ห่างกันไม่เกิน 20 วัน (เกิน 3 ครั้งถือเป็นรายการประจำ)
   if(!/ค่าเสื่อม/.test(name)&&(g===5||g===1&&/ภาษีซื้อ|เครื่อง|อุปกรณ์/.test(name))){const K=new Map();for(const e of R)if(e.dr>=500&&e.text.length>5){const k=e.dr+'|'+e.text.replace(/\s/g,'');(K.get(k)||K.set(k,[]).get(k)).push(e)}
    const q=[];for(const L of K.values()){if(L.length>3)continue;const s=L.filter((e,i)=>L.some((f,j)=>i!==j&&f.doc!==e.doc&&Math.abs(Date.UTC(f.t.y,f.t.m-1,f.t.d)-Date.UTC(e.t.y,e.t.m-1,e.t.d))<=20*864e5));q.push(...s)}
    if(q.length)add('ask','รายการซ้ำ',`ยอดและคำอธิบายเหมือนกัน ${q.length} รายการ คนละใบสำคัญ`,{rows:q,amt:q.reduce((s,e)=>s+e.dr,0)/2})}
   if(q){const k=F.filter(f=>f.by==='แยกประเภท');F.splice(0,F.length,...k,...q.mark.filter(x=>x[0]===no&&x[1].s!=='none').map(x=>x[1]))}
   if(!w&&!F.some(f=>!['ok','note'].includes(f.s)||f.cmp||q&&f.by!=='แยกประเภท'))continue;
  }else if(!w)continue;
  F.sort((x,y)=>RANK[x.s]-RANK[y.s]);
  const only=F.length&&F.every(f=>f.by==='แยกประเภท');
  out.push({no,name,g,dr:book>0?book:0,cr:book<0?-book:0,ev:a?a.close:null,book,F,s:F.length?F[0].s:'',amt:Math.max(0,...F.filter(f=>f.s==='bad'||f.s==='ask').map(f=>Math.abs(f.amt??f.est??(f.s==='bad'?book:0)))),light:only&&F[0].s==='ok',inW:!!w})}
 const sg=n=>r2(out.filter(x=>n.includes(x.g)).reduce((s,x)=>s+x.book,0)),profit=r2(-sg([4,5])),equity=r2(-sg([3])+profit);
 const warn=[];if(D.S)for(const x of D.S.values()){const b=t=>t.replace(/บริษัท|จำกัด|[\s().,\-]/g,'');if(x.title&&D.title&&b(x.title)!==b(D.title))warn.push(`แยกประเภท ${x.name} เป็นของ ${x.title} ไม่ตรงกับกระดาษทำการ`);if(!gl.has(x.no))warn.push(`ไม่พบบัญชี ${x.no} ${x.name} ในแยกประเภทรวม`)}if(D.F){const F=D.F,b=t=>t.replace(/บริษัท|ห้างหุ้นส่วน(จำกัด)?|จำกัด|\(มหาชน\)|[\s().,\-]/g,'');if(!F.A.length)warn.push('อ่านรายการในทะเบียนทรัพย์สินไม่ได้');if(F.end&&F.end.k!==end.k)warn.push(`ทะเบียนทรัพย์สินเป็นงวด ${thD(F.end)} ไม่ตรงกับกระดาษทำการ`);if(F.title&&D.title&&b(F.title)!==b(D.title))warn.push(`ทะเบียนทรัพย์สินเป็นของ ${F.title} ไม่ตรงกับกระดาษทำการ`)}if(P){if(P.end&&P.end.k!==end.k)warn.push(`ตารางจ่ายล่วงหน้าเป็นงวด ${thD(P.end)} ไม่ตรงกับกระดาษทำการ`);if(P.bad)warn.push(`ตารางจ่ายล่วงหน้ามี ${P.bad} รายการที่ข้อมูลไม่ครบ`);const un=[...P.by].filter(([k,v])=>v&&!wp.has(k)&&!gl.has(k));if(un.length)warn.push('ตารางจ่ายล่วงหน้ามีเลขที่บัญชีที่ไม่พบในกระดาษทำการ: '+un.map(x=>x[0]).join(', '))}
 return{rows:out,warn,mon,profit,equity,sum:{dr:r2(out.reduce((s,x)=>s+x.dr,0)),cr:r2(out.reduce((s,x)=>s+x.cr,0))}}}
root.Audit={quest,load,form,check,kind,fmt,thD,day,r2,GROUPS,RANK,MS};
})(typeof window!=='undefined'?window:globalThis);
