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
function kind(g){for(let i=0;i<Math.min(g.length,20);i++){const r=g[i]||[],j=r.map(tx).join('|');
  if(at(r,/บัญชี\s*จ่ายล่วงหน้า/)>=0&&at(r,/คงเหลือสิ้นปี/)>=0)return['pp',i];
  if(at(r,DR)>=0&&at(r,CR)>=0&&/วันที่/.test(j)&&/ใบสำคัญ|เลขที่เอกสาร/.test(j))return['gl',i];
  if(at(r,NO)>=0&&/งบทดลอง/.test(j)&&/กำไรขาดทุน|งบดุล|ฐานะการเงิน/.test(j))return['wp',i];
  if(at(r,NO)>=0&&/ยอดยกมา/.test(j)&&/คงเหลือ/.test(j))return['tb',i]}return[null,0]}
function readGL(g,h){const H=g[h],cD=at(H,/^วันที่/),cB=at(H,/^สมุด/),cV=at(H,/ใบสำคัญ|เลขที่เอกสาร/),cT=at(H,/คำอธิบาย|รายการ/),dr=at(H,DR),cr=at(H,CR),bal=at(H,/คงเหลือ/);
 const A=new Map();let cur=null;
 for(const r of g.slice(h+1)){if(!r)continue;const a=tx(r[cD]),t=day(r[cD]);
  if(CODE.test(a)&&!t&&typeof r[cD]!=='number'){if(!A.has(a))A.set(a,{no:a,name:tx(r.slice(cD+1,dr).find(x=>/[ก-๙A-Za-z]/.test(tx(x)))),open:bal>=0?num(r[bal]):0,rows:[]});cur=A.get(a);continue}
  if(t&&cur)cur.rows.push({t,book:cB>=0?tx(r[cB]):'',doc:cV>=0?tx(r[cV]):'',text:cT>=0?tx(r[cT]):'',dr:num(r[dr]),cr:num(r[cr])})}
 for(const a of A.values())a.close=r2(a.rows.reduce((s,e)=>s+e.dr-e.cr,a.open));return A}
function readSum(g,h,k){const H=g[h],n=at(H,NO),nm=at(H,/^ชื่อบัญชี/);const c=k==='wp'?at(H,/งบทดลอง/):at(H,/คงเหลือ/);const A=new Map();
 for(const r of g.slice(h+1)){const a=tx(r&&r[n]);if(CODE.test(a))A.set(a,{no:a,name:tx(r[nm]),dr:num(r[c]),cr:num(r[c+1])})}return A}
// เทมเพลตค่าใช้จ่ายจ่ายล่วงหน้า: รวมยอดคงเหลือตามเลขที่บัญชี
function readPP(g,h){const H=g[h],a=at(H,/บัญชี\s*จ่ายล่วงหน้า/),b=at(H,/คงเหลือสิ้นปี/),t=at(H,/^รายการ$/),k=at(H,/^ตรวจข้อมูล/),by=new Map();let bad=0;
 for(const r of g.slice(h+1)){if(!r||tx(r[t])==='รวม')break;if(!tx(r[t])&&!tx(r[a]))continue;if(k>=0&&tx(r[k])!=='ถูกต้อง'){bad++;continue}const no=tx(r[a]);by.set(no,r2((by.get(no)||0)+num(r[b])))}
 let end=null;for(const r of g.slice(0,h)){const i=at(r||[],/^วันสิ้นงวด/);if(i>=0)end=r.slice(i+1).map(day).find(Boolean)||null}return{by,bad,end}}
/** sheets: [{name, rows}] จากทุกไฟล์ */
function load(sheets){const gl=[],sum=[];let P=null;let title='',end=null;
 for(const s of sheets){const[k,h]=kind(s.rows);if(!k)continue;if(k==='pp'){P=readPP(s.rows,h);continue}const top=s.rows.slice(0,h).map(r=>(r||[]).map(tx).join(' ')).join('\n');
  const co=top.match(/((บริษัท|ห้างหุ้นส่วน).+?(จำกัด(\s*\(มหาชน\))?|นิติบุคคล|$))/m);if(co&&!title)title=co[1].trim();
  if(k==='wp'){const d=top.match(/ณ วันที่\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/);if(d)end=day(d[1])}
  if(k==='gl'){const A=readGL(s.rows,h);if(A.size)gl.push({name:s.name,A})}else{const A=readSum(s.rows,h,k);if(A.size)sum.push({name:s.name,k,A})}}
 gl.sort((a,b)=>b.A.size-a.A.size);sum.sort((a,b)=>(a.k==='wp'?0:1)-(b.k==='wp'?0:1));
 const G=gl[0]||null;if(G){const last=[...G.A.values()].flatMap(a=>a.rows).reduce((m,e)=>e.t.k>m.k?e.t:m,{k:0});if(!end&&last.k)end={...last,d:new Date(Date.UTC(last.y,last.m,0)).getUTCDate()}}
 return{title,end,G,subs:gl.slice(1),W:sum[0]||null,P}}

/* ---------- กฎตรวจ ---------- */
const GROUPS=['สินทรัพย์','หนี้สิน','ส่วนของผู้ถือหุ้น','รายได้','ค่าใช้จ่าย'];
const RANK={bad:0,ask:1,miss:2,note:3,ok:4};
const LIM=20000; // รายการวัสดุตั้งแต่เท่านี้ให้ดูว่าเป็นสินทรัพย์ไหม
/** vat: ผล VatCore.calc 12 เดือน (sales,out,inn,ns,np) หรือ null */
/* ---------- คำถามก่อนปิดงบ 9 ข้อ ----------
   o = {stm:{บัญชี:ยอด Statement}, vat:{sales,out,inn: ยอดตาม ภ.พ.30 รายเดือน (null = ไม่มี), src, credit, pay}, filed:{บัญชี:{0-11:ยอดตามแบบ}}} */
const isWhtAcc=a=>/^2/.test(a.no)&&/หัก ณ ที่จ่าย/.test(a.name),isSso=a=>/^2/.test(a.no)&&/ประกันสังคม/.test(a.name);
const isBank=a=>/^11/.test(a.no)&&!/ลูกหนี้|เงินสด/.test(a.name)&&/เงินฝาก|ธนาคาร|bank|\d{3}-\d-\d{4,}/i.test(a.name);
const near=v=>Math.abs(v)<=1;
function quest(D,o={}){
 const{G,W,P,end}=D,gl=G?G.A:new Map(),A=[...gl.values()],stm=o.stm||{},V=o.vat||null,filed=o.filed||{};
 const mi=t=>(t.y-end.y)*12+t.m-end.m+11,mon=[...Array(12)].map((_,i)=>MS[(end.m+i)%12]),Z=()=>Array(12).fill(0);
 const bookOf=a=>{const w=W&&W.A.get(a.no);return w?r2(w.dr-w.cr):a.close},months=(a,f)=>{const v=Z();for(const e of a.rows){const i=mi(e.t);if(i>=0&&i<12)v[i]=r2(v[i]+f(e))}return v};
 const byDoc=new Map();for(const a of A)for(const e of a.rows)if(e.doc)(byDoc.get(e.doc)||byDoc.set(e.doc,[]).get(e.doc)).push({...e,a});
 const FN=V&&V.src==='report'?'รายงานภาษี':'ภ.พ.30 ที่ยื่น';
 const Q=[],mark=[],ms=L=>L.map(i=>mon[i]).join(' '),put=(id,q,s,a,x={})=>Q.push({id,q,s,a,...x});
 const worst=L=>['bad','ask','miss','ok'].find(x=>L.includes(x))||'none';
 // 1 Statement
 const banks=A.filter(a=>isBank(a)&&(bookOf(a)||a.no in stm)).map(a=>{const b=bookOf(a),v=stm[a.no],d=v==null?null:r2(b-v),s=d==null?'miss':d?'bad':'ok';mark.push([a.no,{s,by:'Statement',msg:s==='bad'?`Statement ${fmt(v)} ต่างจากกระดาษทำการ ${fmt(d)}`:'',stm:true,...(s==='miss'?{need:'Statement ธนาคาร ณ วันสิ้นปี'}:{})}]);return{no:a.no,name:a.name,book:b,st:v??null,d,s}});
 {const n=k=>banks.filter(b=>b.s===k).length;put('bank','ยอดสุดท้ายตรง Statement ไหม',banks.length?worst(banks.map(b=>b.s)):'none',!banks.length?'ไม่พบบัญชีธนาคาร':[n('ok')&&`ตรง ${n('ok')}`,n('bad')&&`ไม่ตรง ${n('bad')}`,n('miss')&&`รอใส่ยอด ${n('miss')}`].filter(Boolean).join(' ')+` จาก ${banks.length} บัญชี`,{banks})}
 // 2 ค่าใช้จ่ายจ่ายล่วงหน้า
 const pre=A.filter(a=>a.no[0]==='1'&&/จ่ายล่วงหน้า/.test(a.name)&&!/ภาษี|เงินเดือน|เงินมัดจำ/.test(a.name)&&(bookOf(a)||a.rows.length)).map(a=>{const b=bookOf(a),cut=months(a,e=>e.cr),add=months(a,e=>e.dr),t=P&&P.by.has(a.no)?P.by.get(a.no):null,d=t==null?null:r2(b-t);
  let bal=a.open;const miss=[];for(let i=0;i<12;i++){if(bal>0.005&&!cut[i])miss.push(i);bal=r2(bal+add[i]-cut[i])}
  const s=d!=null?(d?'bad':'ok'):miss.length&&b?'ask':b?'miss':'ok',msg=d?`ควรเหลือ ${fmt(t)} ต่างจากกระดาษทำการ ${fmt(d)} ${d>0?'ยังตัดจ่ายไม่ครบ':'ตัดจ่ายเกินหรือบันทึกขาด'}`:d==null&&s==='ask'?`ไม่มีการตัดจ่ายเดือน ${ms(miss)}`:'';
  mark.push([a.no,{s,by:'ตัดจ่ายล่วงหน้า',msg,...(d==null&&b?{need:'ตารางค่าใช้จ่ายจ่ายล่วงหน้า'}:{})}]);return{no:a.no,name:a.name,book:b,t,d,cut,add,miss,s,msg}});
 const yearly=A.filter(a=>a.no[0]==='5').flatMap(a=>a.rows.filter(e=>e.dr>=5000&&/ประกันภัย|รายปี|(?<!\d)1 ?ปี|12 ?เดือน/.test(e.text+' '+a.name)&&!/ประกันสังคม/.test(e.text+a.name)).map(e=>({...e,no:a.no,name:a.name})));
 put('pre','ค่าใช้จ่ายจ่ายล่วงหน้าตัดจ่ายครบไหม',pre.length?(yearly.length&&worst(pre.map(x=>x.s))==='ok'?'ask':worst(pre.map(x=>x.s))):yearly.length?'ask':'none',pre.length?pre.map(x=>x.msg||(x.s==='ok'?(x.t!=null?'ตรงตาราง':'ตัดจ่ายหมดแล้ว'):'ตัดจ่ายต่อเนื่อง แต่ยังไม่มีตารางยืนยันยอดคงเหลือ')).join(' / '):yearly.length?`ไม่มีบัญชีจ่ายล่วงหน้า แต่มีรายจ่ายที่ดูเป็นรายปี ${yearly.length} รายการ`:'ไม่มีบัญชีค่าใช้จ่ายจ่ายล่วงหน้า',{pre,sus:yearly});
 // VAT: ไม่นับใบโอนปิดสิ้นเดือน
 const inA=A.filter(a=>/^ภาษีซื้อ$/.test(a.name)),outA=A.filter(a=>/^ภาษีขาย$/.test(a.name)),tax=A.filter(a=>/สรรพากร/.test(a.name)&&/^[12]/.test(a.no));
 const closing=d=>{const L=byDoc.get(d)||[],h=S=>L.some(x=>S.includes(x.a));return(h(inA.map(x=>gl.get(x.no)))||h(outA.map(x=>gl.get(x.no))))&&(h(tax)||h(inA)&&h(outA))};
 // ยอดของเดือน = ยอดที่โอนปิด (คือยอดที่ใช้ยื่นแบบ) ถ้าบริษัทไม่ได้โอนปิดรายเดือน ใช้ยอดที่บันทึก
 const vm=(L,sg)=>{const v=Z(),c=L.some(a=>a.rows.some(e=>closing(e.doc)));for(const a of L)months(a,e=>c?(closing(e.doc)?sg*(e.cr-e.dr):0):sg*(e.dr-e.cr)).forEach((x,i)=>v[i]=r2(v[i]+x));return v};
 const cmp=(a,b)=>{const d=a.map((x,i)=>b&&b[i]!=null?r2(x-b[i]):null);return{a,b:b||Array(12).fill(null),d,bad:d.map((x,i)=>x!=null&&!near(x)?i:-1).filter(i=>i>=0),miss:d.map((x,i)=>x==null?i:-1).filter(i=>i>=0)}};
 const say=(c,nm)=>c.miss.length===12?`ยังไม่มี${nm}`:[c.bad.length?`ไม่ตรงเดือน ${ms(c.bad)} รวมต่าง ${fmt(r2(c.d.reduce((s,x)=>s+(x||0),0)))}`:'ตรงทุกเดือนที่มีแบบ',c.miss.length?`ยังขาดเดือน ${ms(c.miss)}`:''].filter(Boolean).join(' ');
 const cs=c=>c.bad.length?'bad':c.miss.length?'miss':'ok';
 const vatQ=(id,q,L,sg,k,nm)=>{const end0=r2(L.reduce((s,a)=>s+bookOf(a),0)),c=cmp(vm(L,sg),V&&V[k]);let bal=r2(L.reduce((s,a)=>s+a.open,0));const all=Z();for(const a of L)months(a,e=>e.dr-e.cr).forEach((x,i)=>all[i]=r2(all[i]+x));const open=[];all.forEach((x,i)=>{bal=r2(bal+x);if(!near(bal))open.push(i)});
  if(!L.length&&!(V&&V[k]&&V[k].some(x=>x)))return put(id,q,'none',`ไม่มีบัญชี${nm}`);
  const zero=near(end0),s=!zero?'bad':cs(c),a=`${zero?'ยอดสิ้นปีเป็น 0 แล้ว':`ยังเหลือ ${fmt(Math.abs(end0))} ไม่เป็น 0`} ${say(c,'แบบ ภ.พ.30')}`;for(const x of L)mark.push([x.no,{s,by:'เป็น 0 และตรง ภ.พ.30',msg:s==='ok'||s==='miss'?'':a,...(c.miss.length?{need:'ภ.พ.30 เดือน '+ms(c.miss)}:{})}]);put(id,q,s,a,{cmp:c,la:nm+'ตามบัญชี',lb:'ตาม'+FN,open})};
 vatQ('vin','ภาษีซื้อเป็น 0 และตรง ภ.พ.30 ไหม',inA,1,'inn','ภาษีซื้อ');vatQ('vout','ภาษีขายเป็น 0 ตรงแบบ และครบไหม',outA,-1,'out','ภาษีขาย');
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
 const target=e=>{let m,x=/(?<![\d\/])(\d{1,2})\s*\/\s*(\d{4}|\d{2})(?![\d\/])/g;while(m=x.exec(e.text)){const mo=+m[1],y=+m[2];if(mo>=1&&mo<=12&&(y>2000||ys.includes(y))){const Y=y>2400?y-543:y>2000?y:y>=by%100-1&&y<=by%100+1?y+2500-543:y+2000;return mi({y:Y,m:mo})}}
  m=e.text.match(/เดือน\s*(\d{1,2})(?!\d)/);if(m&&+m[1]>=1&&+m[1]<=12){const y=+m[1]>e.t.m?e.t.y-1:e.t.y;return mi({y,m:+m[1]})}return mi(e.t)-1};
 const wa=A.filter(a=>(isWhtAcc(a)||isSso(a))&&(a.rows.length||a.open)).map(a=>{const w=months(a,e=>e.cr),p=Z();let before=0;for(const e of a.rows)if(e.dr){const i=target(e);if(i<0)before=r2(before+e.dr);else if(i<12)p[i]=r2(p[i]+e.dr)}
  const f=[...Array(12)].map((_,i)=>filed[a.no]&&filed[a.no][i]!=null?filed[a.no][i]:null),d=w.map((x,i)=>r2(x-p[i])),due=d[11],old=r2(-bookOf(a)-due),bad=d.map((x,i)=>i<11&&!near(x)?i:-1).filter(i=>i>=0),fc=cmp(w,f),fm=fc.miss.filter(i=>w[i]);fc.miss=fm;
  const s=fc.bad.length||!near(old)?'bad':fm.length?'miss':'ok',msg=[near(old)?`ชำระครบถึงเดือน ${mon[10]}${due?` เหลือเดือน ${mon[11]} ${fmt(due)}`:''}`:`${old>0?'ค้างชำระ':'ชำระเกิน'} ${fmt(Math.abs(old))}${bad.length?' ดูเดือน '+ms(bad):''}`,fc.bad.length?`ไม่ตรงแบบเดือน ${ms(fc.bad)}`:fm.length?'':'ตรงแบบทุกเดือน'].filter(Boolean).join(' ');
  const t=isSso(a)?'สปส.1-10':((a.name.match(/ภ\.?ง\.?ด\.?\s*(\d+)/)||[])[1]?'ภ.ง.ด.'+a.name.match(/ภ\.?ง\.?ด\.?\s*(\d+)/)[1]:a.name);mark.push([a.no,{s,by:'การชำระและแบบ',msg:s==='bad'?msg:'',...(fm.length?{need:t+' เดือน '+ms(fm)}:{})}]);return{no:a.no,name:a.name,t,w,p,f,d,bad,s,msg,old,due,before,open:-a.open}});
 {const un=wa.filter(x=>!near(x.old)),nf=wa.filter(x=>x.s==='miss'||x.f.every(v=>v==null));put('wht','ภ.ง.ด. ตรงแบบ และชำระครบไหม',wa.length?worst(wa.map(x=>x.s)):'none',!wa.length?'ไม่พบบัญชีภาษีหัก ณ ที่จ่าย':[un.length?un.map(x=>`${x.t} ${x.old>0?'ค้าง':'เกิน'} ${fmt(Math.abs(x.old))}`).join(' / '):'ชำระครบทุกแบบ',wa.some(x=>x.f.some((v,i)=>v!=null&&!near(r2(x.w[i]-v))))?'มีเดือนที่ไม่ตรงแบบ':'',nf.length?'ยังไม่ได้ใส่ยอดตามแบบ':''].filter(Boolean).join(' '),{wa})}
 // รายจ่ายที่ควรหัก ณ ที่จ่าย: จ่ายเงินแล้วแต่ในใบสำคัญไม่มีบัญชีภาษีหัก
 const RT=[[/ค่าเช่า/,5],[/ขนส่ง/,1],[/โฆษณา/,2],[/ค่าบริการ|ค่าจ้าง|จ้างทำ|ซ่อม|ตรวจสอบบัญชี|ทำบัญชี|ที่ปรึกษา|ติดตั้ง|ออกแบบ|ค่าแรง|ค่าเเรง|นายหน้า/,3]],skip=/เงินเดือน|โบนัส|ประกันสังคม|ทดแทน|ภาษี|อากร|ธรรมเนียม|ไปรษณีย์|ไฟฟ้า|ประปา|โทรศัพท์|ค่าเสื่อม|ดอกเบี้ย|อัตราแลกเปลี่ยน|ต้องห้าม|เบี้ยปรับ|รับรอง|วัสดุ|วัตถุดิบ|บรรจุภัณฑ์|^ซื้อ|สวัสดิการ|นำเข้า|ส่งออก/;
 const sus=[];for(const a of A)if(a.no[0]==='5'&&!skip.test(a.name))for(const e of a.rows){if(e.dr<1000||!e.doc)continue;const r=RT.find(([x])=>x.test(a.name))||RT.find(([x])=>x.test(e.text));if(!r)continue;const L=byDoc.get(e.doc);if(!L.some(x=>/^11/.test(x.a.no)&&!/ลูกหนี้/.test(x.a.name)&&x.cr)||L.some(x=>isWhtAcc(x.a)))continue;
  if(/ศุลกากร/.test(e.text))continue;const f=/พาร์ทไทม์|part ?time|รายวัน/i.test(e.text)?'1 หรือ 3':/บริษัท|บจก|บจ\.|หจก|ห้าง|จำกัด/.test(e.text)?'53':/คุณ|นาย|นาง|น\.ส\./.test(e.text)?'3':'3 หรือ 53';sus.push({...e,no:a.no,name:a.name,rate:r[1],tax:r2(e.dr*r[1]/100),f})}
 sus.sort((x,y)=>y.dr-x.dr);for(const no of new Set(sus.map(x=>x.no))){const L=sus.filter(x=>x.no===no);mark.push([no,{s:'ask',by:'หัก ณ ที่จ่าย',msg:`อาจต้องยื่น ภ.ง.ด. ${L.length} รายการ รวม ${fmt(r2(L.reduce((s,e)=>s+e.dr,0)))}`,rows:L}])}
 put('sus','มีค่าใช้จ่ายที่ควรยื่น ภ.ง.ด. แต่ไม่ได้หักไหม',!A.length?'miss':sus.length?'ask':'ok',sus.length?`พบ ${sus.length} รายการ รวม ${fmt(r2(sus.reduce((s,e)=>s+e.dr,0)))} ให้ดูว่าต้องหักหรือไม่`:'ไม่พบรายการที่น่าจะลืมหัก',{sus});
 // ค่าใช้จ่ายที่ต้องมีเป็นงวด: ตามชื่อบัญชี ที่มีรายการตั้งแต่ 2 เดือนขึ้นไป
 const reg=/ค่าเช่า|^เงินเดือน|ประกันสังคม|ค่าไฟ|ประปา|โทรศัพท์|อินเทอร์เน็ต|อินเตอร์เน็ต|ส่วนกลาง|(บริการ|ทำ)(ทาง)?บัญชี|ค่าเสื่อมราคา|รักษาความปลอดภัย|ดอกเบี้ยจ่าย|ลีสซิ่ง/;
 const per=A.filter(a=>a.no[0]==='5'&&a.rows.length).map(a=>({a,v:months(a,e=>e.dr-e.cr),n:months(a,e=>1)})).filter(({a,n})=>reg.test(a.name)&&n.filter(Boolean).length>=2).map(({a,v,n})=>{const miss=n.map((x,i)=>x?-1:i).filter(i=>i>=0),s=miss.length?(miss.includes(11)?'bad':'ask'):'ok';mark.push([a.no,{s,by:'ครบ 12 เดือน',msg:miss.length?`ไม่มีรายการเดือน ${ms(miss)}`:'',m:v}]);return{no:a.no,name:a.name,v,miss,s}});
 {const g=per.filter(x=>x.miss.length);put('per','ค่าใช้จ่ายเป็นงวดต่อเนื่องไหม ขาดเดือนไหน',per.length?worst(per.map(x=>x.s)):'none',!per.length?'ไม่พบค่าใช้จ่ายประจำ':g.length?`ขาด ${g.length} จาก ${per.length} บัญชี: ${g.map(x=>`${x.name} (${ms(x.miss)})`).join(', ')}`:`ครบ 12 เดือนทั้ง ${per.length} บัญชี`,{per})}
 const order=['bank','pre','vin','vout','rev','tax','wht','sus','per'];Q.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
 return{Q,mark,mon}}
/** q: ผลจาก quest() ถ้าส่งมา ผลตรวจรายบัญชีจะมาจาก 9 คำถามเท่านั้น */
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
 const warn=[];if(P){if(P.end&&P.end.k!==end.k)warn.push(`ตารางจ่ายล่วงหน้าเป็นงวด ${thD(P.end)} ไม่ตรงกับกระดาษทำการ`);if(P.bad)warn.push(`ตารางจ่ายล่วงหน้ามี ${P.bad} รายการที่ข้อมูลไม่ครบ`);const un=[...P.by].filter(([k,v])=>v&&!wp.has(k)&&!gl.has(k));if(un.length)warn.push('ตารางจ่ายล่วงหน้ามีเลขที่บัญชีที่ไม่พบในกระดาษทำการ: '+un.map(x=>x[0]).join(', '))}
 return{rows:out,warn,mon,profit,equity,sum:{dr:r2(out.reduce((s,x)=>s+x.dr,0)),cr:r2(out.reduce((s,x)=>s+x.cr,0))}}}
root.Audit={quest,load,check,kind,fmt,thD,day,r2,GROUPS,RANK,MS};
})(typeof window!=='undefined'?window:globalThis);
