const API="https://discord.com/api/v10", CAT="https://api.discordquest.com/api/quests", REG="https://api.discordquest.com/api/regions";
const $=(s,r)=>(r||document).querySelector(s), $$=(s,r)=>Array.from((r||document).querySelectorAll(s));
const fmt=n=>Number(n||0).toLocaleString("en-US");
const icon=(n,c)=>`<svg class="${c||"ic"}"><use href="#i-${n}"/></svg>`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const S={ident:null,me:null,quests:[],mine:0,busy:false,cat:"all",ok:0,act:[],hist:[]};

function toast(msg,type="info"){
  const t=document.createElement("div");
  t.className="toast "+type;
  const ic=type==="ok"?"✓":type==="warn"?"!":"✦";
  t.innerHTML=`<span class="t-ic">${ic}</span><span>${msg}</span>`;
  $("#toasts").appendChild(t);
  setTimeout(()=>{t.style.opacity="0";t.style.transform="translateY(8px)";setTimeout(()=>t.remove(),300)},3600);
}
function burst(x,y){
  for(let i=0;i<14;i++){
    const d=document.createElement("i");
    d.className="spark-dot";
    const a=Math.random()*Math.PI*2, r=40+Math.random()*70;
    d.style.cssText=`position:fixed;left:${x}px;top:${y}px;width:6px;height:6px;border-radius:50%;background:${i%2?"#a855f7":"#22d3ee"};pointer-events:none;z-index:9999;transition:transform .7s cubic-bezier(.2,.8,.2,1),opacity .7s`;
    document.body.appendChild(d);
    requestAnimationFrame(()=>{d.style.transform=`translate(${Math.cos(a)*r}px,${Math.sin(a)*r}px) scale(.2)`;d.style.opacity="0"});
    setTimeout(()=>d.remove(),760);
  }
}
function seedStars(el,n){
  if(!el) return;
  let h="";
  for(let i=0;i<n;i++){const s=Math.random()*2+.6;h+=`<i style="position:absolute;left:${Math.random()*100}%;top:${Math.random()*100}%;width:${s}px;height:${s}px;border-radius:50%;background:#fff;opacity:${Math.random()*.7+.15}"></i>`}
  el.innerHTML=h;
}
seedStars($("#bgStars"),90); seedStars($("#introStars"),70);

function timeAgo(t){
  const s=Math.max(1,Math.round((Date.now()-t)/1000));
  if(s<60) return "vừa xong";
  const m=Math.round(s/60); if(m<60) return m+" phút trước";
  const h=Math.round(m/60); if(h<24) return h+" giờ trước";
  return Math.round(h/24)+" ngày trước";
}
function countUp(el,to,dur){
  const t0=performance.now();
  (function step(t){
    const p=Math.min(1,(t-t0)/(dur||700));
    el.textContent=fmt(Math.round(to*(1-Math.pow(1-p,3))));
    if(p<1) requestAnimationFrame(step);
  })(t0);
}

/* ── khoi JSON ── */
function guide(msg){
  const d=document.querySelector("#introForm details"); if(d) d.open=true;
  toast(msg||"LÀM THEO HƯỚNG DẪN: mở mục Cách lấy khối JSON.",'bad');
}
function parse(raw){
  const s=String(raw||"").trim();
  if(!s){ guide(); return null; }
  if(!s.startsWith("{")){ guide("Chỉ nhận khối JSON Console, không nhận token trần. LÀM THEO HƯỚNG DẪN."); return null; }
  let j=null; try{ j=JSON.parse(s); }catch(e){ guide("Khối JSON bị cắt. LÀM THEO HƯỚNG DẪN rồi sao chép lại."); return null; }
  const t=String(j.t||j.token||"").trim();
  if(!t){ guide("Khối thiếu token. LÀM THEO HƯỚNG DẪN và chạy lại lệnh."); return null; }
  const r=j.raw||{};
  const sp=j.sp||r["x-super-properties"]||null, ii=j.ii||r["x-installation-id"]||null;
  if(!sp||!ii){ guide("Khối thiếu x-super-properties hoặc x-installation-id. LÀM THEO HƯỚNG DẪN: sang kênh khác trong Discord rồi chạy lại lệnh."); return null; }
  return {token:t.replace(/^Bot\s+/i,""),al:j.al||j.als||null,l:j.l||null,tz:j.tz||null,sp,ii,dbg:j.dbg||r["x-debug-options"]||null};
}
function hdr(id,json){
  const h={authorization:id.token,accept:"*/*"};
  if(json) h["content-type"]="application/json";
  if(id.al) h["accept-language"]=id.al;
  if(id.l) h["x-discord-locale"]=id.l;
  if(id.tz) h["x-discord-timezone"]=id.tz;
  if(id.dbg) h["x-debug-options"]=id.dbg;
  h["x-super-properties"]=id.sp;
  h["x-installation-id"]=id.ii;
  return h;
}
async function dapi(path,opt){
  opt=opt||{};
  const r=await fetch(API+path,{method:opt.method||"GET",headers:hdr(S.ident,!!opt.body),body:opt.body?JSON.stringify(opt.body):undefined});
  let data=null; try{ data=await r.json(); }catch(e){}
  return {status:r.status,ok:r.ok,data};
}

/* ── dang nhap ── */
const avUrl=(id,h)=>h?("https://cdn.discordapp.com/avatars/"+id+"/"+h+"."+(String(h).startsWith("a_")?"gif":"png")+"?size=128")
  :("https://cdn.discordapp.com/embed/avatars/"+((Number(id)>>22)%6)+".png");

async function login(){
  const el=$("#introBlock")||$("#tokenInput");
  const id=parse(el&&el.value);
  if(!id) return;
  const b=$("#connectBtn")||$("#introForm button[type=submit]");
  if(b){ b.disabled=true; b.dataset.old=b.textContent; b.textContent="Đang kiểm tra…"; }
  try{
    S.ident=id;
    const me=await dapi("/users/@me");
    if(me.status!==200){ toast("Discord trả "+me.status+": "+((me.data&&me.data.message)||"")+" — dán khối mới.","bad"); return; }
    S.me=me.data;
    const pr=$("#statusPill"); if(pr){ pr.innerHTML='<i class="sdot"></i><span>'+me.data.username+'</span>'; }
    const intro=$("#intro");
    if(intro){ intro.classList.add("gone"); document.body.classList.remove("lock"); }
    act("Đã kết nối "+(me.data.global_name||me.data.username),"ok");
    toast("Đã kết nối "+(me.data.global_name||me.data.username),"ok");
    await load();
  }catch(e){ toast("Lỗi mạng: "+e.message,"bad"); }
  finally{ if(b){ b.disabled=false; b.textContent=b.dataset.old||"Connect Now →"; } }
}

/* ── nap du lieu ── */
function emojiFor(n){
  n=String(n||"").toLowerCase();
  if(/roblox/.test(n)) return "🟥"; if(/minecraft/.test(n)) return "🟩";
  if(/valorant|riot/.test(n)) return "🔺"; if(/fortnite|epic/.test(n)) return "🛠️";
  if(/netflix/.test(n)) return "🎬"; if(/spotify/.test(n)) return "🎧";
  if(/xbox/.test(n)) return "🎮"; if(/playstation|psn/.test(n)) return "🕹️";
  if(/steam/.test(n)) return "💠"; if(/discord/.test(n)) return "💬";
  if(/youtube|twitch/.test(n)) return "📺"; return "✦";
}
async function load(){
  toast("Đang tải danh sách quest ẩn…","info");
  const [q,cat,reg]=await Promise.all([
    dapi("/quests/@me"),
    fetch(CAT).then(r=>r.json()).catch(()=>[]),
    fetch(REG).then(r=>r.json()).catch(()=>null)
  ]);
  if(q.status!==200){ toast("Không đọc được quest: "+q.status,"bad"); return; }
  const my=q.data.quests||[], myIds=new Set(my.map(x=>String(x.id)));
  const regMap=new Map(((reg&&reg.quests)||[]).map(r=>[String(r.id),r]));
  const now=Date.now(); const out=[];
  for(const x of (cat||[])){
    const c=x.config||{}; const id=String(x.id);
    if(myIds.has(id)) continue;
    const exp=c.expires_at?Date.parse(c.expires_at):0;
    if(exp&&exp<now) continue;
    const t2=(c.task_config_v2||{}).tasks||(c.task_config||{}).tasks||{};
    const keys=Object.keys(t2); if(!keys.length) continue;
    const tg=Number((t2[keys[0]]||{}).target||0); if(!tg) continue;
    const rr=regMap.get(id);
    const inc=rr&&rr.regions&&(rr.regions.include||[]);
    const country=(!rr||rr.is_global||!inc.length)?null:String(inc[0]).toUpperCase();
    const rw=((c.rewards_config||{}).rewards||[]).map(r=>(r.messages||{}).name).filter(Boolean);
    out.push({id,emoji:emojiFor((c.application||{}).name),title:(c.messages||{}).quest_name||id,
      app:((c.application||{}).name)||"Discord",type:keys[0],target:tg,mobile:!!t2.WATCH_VIDEO_ON_MOBILE&&!t2.WATCH_VIDEO,
      country,reward:rw[0]||"",rewards:rw,expires:exp,cur:0,
      traffic_raw:x.traffic_metadata_raw||null,traffic_sealed:x.traffic_metadata_sealed||null});
  }
  S.quests=out; S.mine=my.length;
  renderAll();
  toast("Có "+out.length+" quest ẩn khả dụng","ok");
}

/* ── render ── */
function qRow(q,board){
  const done=q.cur>=1;
  const btn=done?`<button class="btn-q done mono" disabled>Đã nhận ✓</button>`
    :`<button class="btn-q mono" data-q="${q.id}">Nhận</button>`;
  const badge=`<span class="q-pts">${q.country?q.country:"GLOBAL"}</span>`;
  const desc=`${q.app} · ${q.type} · ${q.target}s${q.reward?" · 🎁 "+q.reward:""}`;
  if(board) return `<div class="qrow card">
      <div class="q-top">
        <div class="q-emoji">${q.emoji}</div>
        <div class="q-info"><div class="q-title">${q.title}</div><div class="q-desc">${desc}</div></div>
        <div class="q-meta">${badge}${btn}</div>
      </div>
      <div class="q-bar-row"><span class="q-count mono">${q.cur}/1</span><div class="bar"><i style="width:${q.cur*100}%"></i></div></div>
    </div>`;
  return `<div class="qrow">
    <div class="q-emoji">${q.emoji}</div>
    <div class="q-info"><div class="q-title">${q.title}</div><div class="q-desc">${q.country||"GLOBAL"} · ${q.app}</div></div>
    <div class="q-meta">${btn}</div>
  </div>`;
}
function filtered(){
  return S.quests.filter(q=>S.cat==="all"||(S.cat==="region"&&q.country)||(S.cat==="global"&&!q.country)||(S.cat==="reward"&&q.reward));
}
function renderBoard(){ const b=$("#questBoard"); if(b) b.innerHTML=filtered().slice(0,60).map(q=>qRow(q,true)).join("")||'<div class="qrow card"><div class="q-info">Chưa có quest phù hợp.</div></div>'; }
function renderHero(){ const h=$("#heroQuests"); if(h) h.innerHTML=filtered().slice(0,3).map(q=>qRow(q,false)).join("")||'<div class="qrow"><div class="q-info">Kết nối để xem quest.</div></div>'; }
function renderProfile(){
  const p=S.me||{}; const av=$(".profile-top .avatar");
  if(av){ av.innerHTML='<img src="'+avUrl(p.id,p.avatar)+'" alt="" style="width:100%;height:100%;border-radius:50%;object-fit:cover">'; }
  const n=$(".p-name"); if(n&&p.username) n.innerHTML=(p.global_name||p.username)+' <span class="spark">✦</span>';
  const hd=$(".p-handle"); if(hd&&p.username) hd.textContent="@"+p.username+(p.id?" · "+p.id:"");
  const tot=S.quests.length+S.ok;
  const lv=$("#lvlNum"); if(lv) lv.textContent=S.ok;
  const xp=$("#xpText"); if(xp) xp.textContent=fmt(S.ok)+" / "+fmt(tot)+" quest";
  const bar=$("#xpBar"); if(bar) requestAnimationFrame(()=>{bar.style.width=(tot?S.ok/tot*100:0)+"%";});
}
function renderOrbs(){
  const el=$("#orbsValNum"); if(el) countUp(el,S.quests.length,600);
  const b=$("#balanceNum"); if(b) b.textContent=fmt(S.quests.length)+" ✦";
  const d=$(".orbs-delta"); if(d) d.textContent="+"+S.quests.filter(q=>q.reward).length;
}
function renderAct(){
  const box=$("#activities"); if(!box) return;
  box.innerHTML=S.act.slice(0,5).map(a=>`<div class="act-row"><div class="act-ic" style="background:${a.kind==="bad"?"rgba(239,68,68,.18)":a.kind==="warn"?"rgba(245,158,11,.18)":"rgba(34,197,94,.16)"}">${a.emoji||"✦"}</div><div><div class="act-txt">${a.msg}</div><div class="act-time mono">${timeAgo(a.t)}</div></div></div>`).join("")
    ||'<div class="act-row"><div class="act-ic">✦</div><div><div class="act-txt">Chưa có hoạt động.</div></div></div>';
}
function act(msg,kind,emoji){ S.act.unshift({msg,kind:kind||"ok",emoji,t:Date.now()}); if(S.act.length>40)S.act.pop(); renderAct(); }
function renderHist(){
  const box=$("#histList"); if(!box) return;
  box.innerHTML=S.hist.slice(0,10).map(h=>`<div class="hist-row"><div class="hist-ic">${h.emoji||"✦"}</div><div><b>${h.label}</b><span class="mono">${timeAgo(h.t)}</span></div><span class="hist-amt plus">+1</span></div>`).join("")||'<div class="hist-row"><div><b>Chưa có lịch sử.</b></div></div>';
}
function renderRewards(){
  const g=$("#rewardsGrid"); if(!g) return;
  const names=[...new Set(S.quests.map(q=>q.reward).filter(Boolean))].slice(0,8);
  g.innerHTML=(names.length?names:["Chưa có dữ liệu quà"]).map((n,i)=>`<div class="reward-card card"><div class="rw-emoji">🎁</div><h3>${n}</h3><p class="rw-desc">Phần thưởng từ quest ẩn đang mở</p><div class="rw-foot"><span class="rw-cost">${S.quests.filter(q=>q.reward===n).length} quest</span></div></div>`).join("");
  const tiles=$("#topTiles"); if(tiles) tiles.innerHTML=names.slice(0,4).map(n=>`<div class="reward-tile" data-goto="rewards"><span class="remoji">🎁</span><b>${n.slice(0,14)}</b></div>`).join("");
}
function renderLB(){
  const box=$("#lbList"); if(!box) return;
  const m=new Map(); S.quests.forEach(q=>{const k=q.country||"GLOBAL"; m.set(k,(m.get(k)||0)+1);});
  const rows=[...m.entries()].sort((a,b)=>b[1]-a[1]).slice(0,7); const max=rows.length?rows[0][1]:1;
  box.innerHTML=rows.map((r,i)=>`<div class="lb-row"><div class="lb-rank r${i+1}">${i+1}</div><div class="avatar" style="background:conic-gradient(from 40deg,#5b21b6,#0e7490,#9d174d,#5b21b6)">${r[0].slice(0,2)}</div><div class="lb-name"><b>${r[0]}</b><span class="mono">${r[1]} quest ẩn</span></div><div class="lb-mid"><div class="bar"><i style="width:${Math.round(r[1]/max*100)}%"></i></div></div><span class="lb-orbs">${r[1]}</span></div>`).join("")||'<div class="lb-row"><div>Chưa có dữ liệu.</div></div>';
}
function streak(){
  let s={n:0,last:""}; try{ s=JSON.parse(localStorage.hq_streak||'{"n":0,"last":""}'); }catch(e){}
  const d=new Date().toISOString().slice(0,10);
  if(s.last!==d){ const y=new Date(Date.now()-864e5).toISOString().slice(0,10); s={n:(s.last===y?s.n:0)+1,last:d}; localStorage.hq_streak=JSON.stringify(s); }
  const el=$("#streakNum"); if(el) el.innerHTML=s.n+' <small>Ngày</small>';
  const dots=$("#streakDots"); if(dots) Array.from(dots.children).forEach((c,i)=>c.classList.toggle("on",i<Math.min(7,s.n)));
}
function renderFAQ(){
  const box=$("#faqList"); if(!box) return;
  const F=[["Cách lấy khối JSON?","Mở discord.com, F12, tab Console, dán lệnh ở mục Cách lấy khối JSON, chờ khung hiện ra rồi bấm Sao chép."],
    ["Vì sao cần khối JSON thay vì token trần?","Khối mang đúng super-properties và installation-id của thiết bị bạn, thiếu hai trường này Discord cắt phiên."],
    ["Quest khoá vùng nhận thế nào?","Bấm Nhận, web xin proxy đúng quốc gia của quest rồi gửi yêu cầu qua proxy đó. Quest global đi thẳng từ máy bạn."],
    ["Token có đi qua server không?","Chỉ bước nhận quest khoá vùng mới đi qua server để mượn proxy. Đăng nhập và đọc dữ liệu chạy trong trình duyệt của bạn."],
    ["Nhận xong quest biến mất?","Đúng, quest đã nhận bị xoá khỏi danh sách ngay và không hiện lại khi tải lại trang."]];
  box.innerHTML=F.map((f,i)=>`<div class="faq-item ${i===0?"open":""}"><button class="faq-q">${f[0]} ${icon("chev","ic ic-sm")}</button><div class="faq-a"><p>${f[1]}</p></div></div>`).join("");
  $$(".faq-item").forEach(it=>{const a=$(".faq-a",it); if(it.classList.contains("open")) a.style.maxHeight=a.scrollHeight+"px";});
}
function renderAll(){ renderBoard(); renderHero(); renderProfile(); renderOrbs(); renderAct(); renderHist(); renderRewards(); renderLB(); streak(); }

/* ── nhan quest ── */
async function enrollOne(q){
  if(q.country){
    const r=await fetch("/api/enroll",{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({token:S.ident.token,questId:q.id,country:q.country,mobile:!!q.mobile,
        ua:null,al:S.ident.al,l:S.ident.l,tz:S.ident.tz,dbg:S.ident.dbg,sp:S.ident.sp,fp:null,ii:S.ident.ii,
        traffic_raw:q.traffic_raw,traffic_sealed:q.traffic_sealed})});
    let d=null; try{ d=await r.json(); }catch(e){}
    return {status:r.status,ok:r.ok,data:d};
  }
  return dapi("/quests/"+encodeURIComponent(q.id)+"/enroll",{method:"POST",
    body:{location:q.mobile?12:11,is_targeted:false,metadata_sealed:null,
      traffic_metadata_raw:q.traffic_raw,traffic_metadata_sealed:q.traffic_sealed}});
}
async function enrollList(list){
  if(S.busy) return; S.busy=true;
  let ok=0;
  for(const q of list){
    try{
      const r=await enrollOne(q);
      if(r.status===200||r.status===204){
        q.cur=1; ok++; S.ok++;
        S.hist.unshift({label:q.title+" ("+(q.country||"GLOBAL")+")",emoji:q.emoji,t:Date.now()});
        act("Đã nhận "+q.title+" ("+(q.country||"GLOBAL")+")","ok",q.emoji);
        burst(innerWidth/2,140);
        S.quests=S.quests.filter(x=>x.id!==q.id);
        renderAll();
      }else{
        const msg=(r.data&&(r.data.message||r.data.error))||r.status;
        act("Lỗi "+q.title+": "+msg,"bad",q.emoji);
        toast(q.title+": "+msg,"bad");
        if(r.status===401){ toast("Token bị từ chối, dừng lại.","bad"); break; }
      }
    }catch(e){ act("Lỗi "+q.title+": "+e.message,"bad",q.emoji); }
    await sleep(900);
  }
  S.busy=false;
  toast("Xong: "+ok+"/"+list.length+" quest đã nhận",ok?"ok":"warn");
  renderAll();
}

/* ── su kien ── */
const SECTIONS=["home","quests","rewards","leaderboard","faq"];
$$("[data-goto]").forEach(a=>a.addEventListener("click",e=>{
  const id=a.dataset.goto; const el=document.getElementById(id);
  if(el){ e.preventDefault(); el.scrollIntoView({behavior:"smooth"}); }
}));
$("#themeBtn").addEventListener("click",()=>{
  document.body.classList.toggle("comet");
  toast("Đã đổi tông màu","info");
});
$("#globeBtn").addEventListener("click",()=>{
  const m=new Map(); S.quests.forEach(q=>{const k=q.country||"GLOBAL"; m.set(k,(m.get(k)||0)+1);});
  toast([...m.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5).map(r=>r[0]+": "+r[1]).join(" · ")||"Chưa có dữ liệu","info");
});
$("#questTabs").addEventListener("click",e=>{
  const t=e.target.closest(".tab"); if(!t) return;
  $$("#questTabs .tab").forEach(x=>x.classList.remove("active"));
  t.classList.add("active"); S.cat=t.dataset.cat; renderBoard(); renderHero();
});
document.addEventListener("click",e=>{
  const b=e.target.closest(".btn-q[data-q]"); if(!b||S.busy) return;
  const q=S.quests.find(x=>x.id===b.dataset.q); if(!q) return;
  b.disabled=true; b.textContent="Đang nhận…";
  enrollList([q]);
});
const claim=$("#claimStreak");
if(claim){ claim.textContent="Tải lại danh sách"; claim.addEventListener("click",()=>{ if(S.ident) load(); else toast("Kết nối trước đã.","warn"); }); }
$("#introForm").addEventListener("submit",e=>{ e.preventDefault(); login(); });
const ci=$("#connectBtn"); if(ci) ci.addEventListener("click",e=>{ e.preventDefault(); login(); });
const eye=$("#tokenEye");
if(eye) eye.addEventListener("click",()=>{
  const i=$("#tokenInput"); if(!i) return;
  i.type=i.type==="password"?"text":"password"; eye.textContent=i.type==="password"?"Show":"Hide";
});
const snip=$("#btnSnip");
if(snip) snip.addEventListener("click",async()=>{
  try{ const t=await (await fetch("/snippet.txt")).text(); await navigator.clipboard.writeText(t); snip.textContent="Đã sao chép lệnh ✓"; toast("Đã sao chép, dán vào Console Discord.","ok"); }
  catch(e){ toast("Không sao chép được, mở /snippet.txt","bad"); }
  setTimeout(()=>{ snip.textContent="Sao chép lệnh Console"; },2000);
});
$$(".modal").forEach(m=>m.addEventListener("click",e=>{ if(e.target.closest("[data-close]")){ m.classList.remove("open"); document.body.classList.remove("lock"); } }));
const hb=$("#histBtn"); if(hb) hb.addEventListener("click",()=>{ $("#histModal").classList.add("open"); document.body.classList.add("lock"); });
const rh=$("#railHistory"); if(rh) rh.addEventListener("click",()=>{ $("#histModal").classList.add("open"); document.body.classList.add("lock"); });
const rs=$("#railSettings"); if(rs) rs.addEventListener("click",()=>{ $("#settingsModal").classList.add("open"); document.body.classList.add("lock"); });
const swm=$("#swMotion"); if(swm) swm.addEventListener("click",()=>{ const on=swm.classList.toggle("on"); document.body.classList.toggle("no-anim",on); });
const rb=$("#resetBtn"); if(rb) rb.addEventListener("click",()=>{ if(S.ident) load(); else toast("Kết nối trước đã.","warn"); });

renderFAQ(); renderAll();
toast("Dán khối JSON Console để bắt đầu","info");
