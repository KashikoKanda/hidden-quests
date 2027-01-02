const API="https://discord.com/api/v10", CAT="https://api.discordquest.com/api/quests", REG="https://api.discordquest.com/api/regions";
const $=(i)=>document.getElementById(i);
const esc=(s)=>String(s==null?"":s).replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const S={id:null,me:null,items:[],mine:0,filter:"all",q:"",busy:false,done:{},ok:0,total:0,act:[]};

/* ── streak ── */
function streakGet(){ try{ return JSON.parse(localStorage.getItem("hq_streak")||'{"n":0,"d":""}'); }catch(e){ return {n:0,d:""}; } }
function streakBump(){
  const t=new Date(), key=t.getFullYear()+"-"+String(t.getMonth()+1).padStart(2,"0")+"-"+String(t.getDate()).padStart(2,"0");
  const s=streakGet(); if(s.d===key) return s;
  const y=new Date(t.getTime()-86400000), yk=y.getFullYear()+"-"+String(y.getMonth()+1).padStart(2,"0")+"-"+String(y.getDate()).padStart(2,"0");
  s.n=(s.d===yk? (s.n||0)+1 : 1); s.d=key;
  try{ localStorage.setItem("hq_streak",JSON.stringify(s)); }catch(e){}
  return s;
}
function streakShow(){ const el=$("streakDays"); if(el) el.textContent=streakGet().n||0; }

/* ── toast ── */
function toast(msg,kind){
  const el=document.createElement("div");
  el.className="toast "+(kind||""); el.textContent=msg;
  $("toasts").appendChild(el);
  setTimeout(()=>{el.style.opacity="0";el.style.transform="translateY(10px)";setTimeout(()=>el.remove(),260)},3600);
}
function act(msg,kind){
  S.act.unshift({msg,kind:kind||"ok",t:Date.now()});
  if(S.act.length>40) S.act.pop();
  renderAct();
}
function renderAct(){
  const box=$("actList"); if(!box) return;
  $("actCount").textContent=S.act.length;
  if(!S.act.length){ box.innerHTML='<div class="empty">Chưa có hoạt động.</div>'; return; }
  box.innerHTML=S.act.slice(0,12).map(a=>{
    const d=new Date(a.t), hh=String(d.getHours()).padStart(2,"0"), mm=String(d.getMinutes()).padStart(2,"0");
    return '<div class="act-item"><i class="act-dot" style="background:'+(a.kind==="bad"?"#ff6b81":a.kind==="warn"?"#ffc857":"#8b5cf6")+'"></i><div><b>'+esc(a.msg)+'</b><div style="font-size:10.5px;color:#6f6a8a;margin-top:2px">'+hh+":"+mm+'</div></div></div>';
  }).join("");
}

/* ── identity ── */
function guide(msg){
  const d=$("guideBox"); if(d){ d.open=true; d.scrollIntoView({behavior:"smooth",block:"center"}); }
  toast(msg||"LÀM THEO HƯỚNG DẪN: mở mục Cách lấy khối JSON ngay trên ô dán.","bad");
}
function parse(raw){
  const s=String(raw||"").trim();
  if(!s){ guide(); return null; }
  if(!s.startsWith("{")){ guide("Chỉ nhận khối JSON Console, không nhận token trần. LÀM THEO HƯỚNG DẪN."); return null; }
  let j=null; try{ j=JSON.parse(s); }catch(e){ guide("Khối JSON bị cắt khi sao chép. LÀM THEO HƯỚNG DẪN rồi sao chép lại."); return null; }
  const t=String(j.t||j.token||"").trim();
  if(!t){ guide("Khối thiếu token. LÀM THEO HƯỚNG DẪN và chạy lại lệnh Console."); return null; }
  const r=j.raw||{}, sp=j.sp||r["x-super-properties"]||null, ii=j.ii||r["x-installation-id"]||null;
  if(!sp||!ii){ guide("Khối thiếu x-super-properties hoặc x-installation-id. LÀM THEO HƯỚNG DẪN: bấm sang kênh khác trong Discord rồi chạy lại lệnh."); return null; }
  return {token:t.replace(/^Bot\s+/i,""),sp,ii,al:j.al||j.als||null,l:j.l||null,tz:j.tz||null,dbg:j.dbg||r["x-debug-options"]||null};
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
  const r=await fetch(API+path,{method:opt.method||"GET",headers:hdr(S.id,!!opt.body),body:opt.body?JSON.stringify(opt.body):undefined});
  let data=null; try{ data=await r.json(); }catch(e){}
  return {status:r.status,ok:r.ok,data};
}
const avUrl=(id,h)=>h?("https://cdn.discordapp.com/avatars/"+id+"/"+h+"."+(String(h).startsWith("a_")?"gif":"png")+"?size=128")
  :("https://cdn.discordapp.com/embed/avatars/"+((Number(id)>>22)%6)+".png");

/* ── login ── */
async function login(){
  const id=parse($("tok").value);
  if(!id) return;
  const b=$("btnLogin"); b.disabled=true; const old=b.textContent; b.textContent="Đang kiểm tra…";
  try{
    const me=await dapi("/users/@me");
    if(me.status!==200){ toast("Discord trả "+me.status+": "+((me.data&&me.data.message)||"không đọc được")+" — dán khối mới.","bad"); return; }
    S.id=id; S.me=me.data;
    $("avatar").src=avUrl(me.data.id,me.data.avatar);
    $("whoName").textContent=me.data.global_name||me.data.username;
    $("whoId").textContent="@"+me.data.username+" · "+me.data.id;
    $("statusPill").className="online"; $("statusPill").innerHTML='<i></i> Online';
    const sc=$("secureCard"); if(sc) sc.style.display="none";
    const qs=$("quests"); if(qs) qs.style.display="";
    act("Đã kết nối "+(me.data.global_name||me.data.username));
    toast("Đã kết nối "+(me.data.global_name||me.data.username),"ok");
    await load();
  }catch(e){ toast("Lỗi mạng: "+e.message,"bad"); }
  finally{ b.disabled=false; b.textContent=old; }
}

/* ── load ── */
function icon(name){
  const n=String(name||"").toLowerCase();
  if(/roblox/.test(n)) return "🟥"; if(/minecraft/.test(n)) return "🟩";
  if(/valorant|riot/.test(n)) return "🔺"; if(/fortnite|epic/.test(n)) return "🛠️";
  if(/netflix|prime|disney|hulu/.test(n)) return "🎬"; if(/spotify|music/.test(n)) return "🎧";
  if(/xbox/.test(n)) return "🎮"; if(/playstation|psn/.test(n)) return "🕹️";
  if(/steam/.test(n)) return "💠"; return "🎁";
}
async function load(){
  const tr=$("topRewards");
  if(tr){
    const names=[]; S.items.forEach(x=>x.rewards.forEach(r=>{ if(names.indexOf(r)<0 && names.length<4) names.push(r); }));
    tr.innerHTML=names.length?names.map(n=>'<span>🎁 '+esc(n)+'</span>').join(""):'<span>Chưa có dữ liệu quà</span>';
  }
  const al=$("activeList");
  if(al){
    const top3=S.items.slice(0,3);
    al.innerHTML=!S.id?'<div class="empty">Kết nối để xem quest.</div>'
      :(!top3.length?'<div class="empty">Không còn quest nào.</div>'
      :top3.map(x=>{
        const st=S.done[x.id];
        const btn=st==="wait"?'<button class="btn sm" disabled>…</button>'
          :'<button class="btn sm" data-enroll="'+x.id+'">Nhận</button>';
        return '<div class="q" style="grid-template-columns:34px minmax(0,1fr) auto">'
          +'<div class="qicon" style="width:34px;height:34px;font-size:15px">'+icon(x.app)+'</div>'
          +'<div><div class="qname">'+esc(x.name)+'</div><div class="qmeta">'+esc(x.app)+(x.country?' · '+esc(x.country):' · GLOBAL')+'</div></div>'
          +btn+'</div>';
      }).join(""));
  }

  const list=$("list"); list.innerHTML='<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
  $("countText").textContent="đang tải…";
  try{
    const [q,cat,reg]=await Promise.all([
      dapi("/quests/@me"),
      fetch(CAT).then(r=>r.json()).catch(()=>[]),
      fetch(REG).then(r=>r.json()).catch(()=>null)
    ]);
    if(q.status!==200){ toast("Không đọc được quest: "+q.status,"bad"); list.innerHTML='<div class="empty">Không đọc được danh sách quest.</div>'; return; }
    const mine=q.data.quests||[]; const mineIds=new Set(mine.map(x=>String(x.id)));
    const rmap=new Map(((reg&&reg.quests)||[]).map(r=>[String(r.id),r]));
    const now=Date.now(); const out=[];
    for(const x of (cat||[])){
      const c=x.config||{}; const id=String(x.id);
      if(mineIds.has(id)) continue;
      const exp=c.expires_at?Date.parse(c.expires_at):0;
      if(exp&&exp<now) continue;
      const st=c.starts_at?Date.parse(c.starts_at):0;
      if(st&&st>now) continue;
      const tasks=(c.task_config_v2||{}).tasks||(c.task_config||{}).tasks||{};
      const keys=Object.keys(tasks); if(!keys.length) continue;
      const t=tasks[keys[0]]||{}; const target=Number(t.target||0); if(!target) continue;
      const rr=rmap.get(id); const inc=(rr&&rr.regions&&rr.regions.include)||[];
      const country=(!rr||rr.is_global||!inc.length)?null:String(inc[0]).toUpperCase();
      const rewards=((c.rewards_config||{}).rewards||[]).map(r=>(r.messages||{}).name).filter(Boolean);
      out.push({id,name:(c.messages||{}).quest_name||id,app:((c.application||{}).name)||"Discord",
        type:keys[0],target,mobile:!!tasks.WATCH_VIDEO_ON_MOBILE&&!tasks.WATCH_VIDEO,
        country,rewards,expires:exp,raw:x.traffic_metadata_raw||null,sealed:x.traffic_metadata_sealed||null});
    }
    S.items=out; S.mine=mine.length; S.total=out.length;
    render(); act("Tải xong "+out.length+" quest ẩn khả dụng");
  }catch(e){
    toast("Lỗi tải: "+e.message,"bad");
    list.innerHTML='<div class="empty">Lỗi tải dữ liệu.</div>';
  }
}

/* ── render ── */
function filtered(){
  let a=S.items;
  if(S.filter==="reward") a=a.filter(x=>x.rewards.length);
  if(S.filter==="region") a=a.filter(x=>x.country);
  if(S.filter==="global") a=a.filter(x=>!x.country);
  if(S.q){ const k=S.q.toLowerCase(); a=a.filter(x=>(x.name+" "+x.app+" "+(x.country||"")).toLowerCase().includes(k)); }
  return a;
}
function render(){
  const a=filtered();
  $("orbCount").textContent=S.total;
  const d=$("orbsDelta"); if(d) d.textContent="+"+S.items.filter(x=>x.rewards.length).length;
  $("statTotal").textContent=S.total;
  $("statRegion").textContent=S.items.filter(x=>x.country).length;
  $("statGlobal").textContent=S.items.filter(x=>!x.country).length;
  $("statMine").textContent=S.mine;
  $("countText").textContent=a.length+" / "+S.total+" quest";
  $("lvlText").textContent=S.ok+"/"+(S.ok+ (S.total||0));
  $("lvlBar").style.width=(S.total?Math.min(100,Math.round(S.ok/Math.max(1,S.total)*100)):0)+"%";
  const byC={}; S.items.forEach(x=>{ const k=x.country||"GL"; byC[k]=(byC[k]||0)+1; });
  const top=Object.entries(byC).sort((x,y)=>y[1]-x[1]).slice(0,7);
  const max=Math.max(1,...top.map(t=>t[1]));
  $("graph").innerHTML=top.map(t=>'<i title="'+esc(t[0])+': '+t[1]+'" style="height:'+Math.max(10,Math.round(t[1]/max*56))+'px"></i>').join("");

  const list=$("list");
  if(!S.id){ list.innerHTML='<div class="empty">Kết nối tài khoản để xem quest ẩn khả dụng.</div>'; return; }
  if(!a.length){ list.innerHTML='<div class="empty">Không còn quest nào khớp bộ lọc.</div>'; return; }
  list.innerHTML=a.map((x,i)=>{
    const st=S.done[x.id];
    const exp=x.expires?(" · còn "+Math.max(0,Math.ceil((x.expires-Date.now())/86400000))+" ngày"):"";
    const badge=x.country?('<span class="badge reg">'+esc(x.country)+'</span>'):'<span class="badge glo">GLOBAL</span>';
    const gift=x.rewards.length?('<span class="gift" title="'+esc(x.rewards.join(", "))+'">🎁 '+esc(x.rewards[0])+'</span>'):'<span class="gift" style="opacity:.4">không quà</span>';
    const btn=st==="wait"?'<button class="btn sm" disabled>Đang nhận…</button>'
      :st==="err"?'<button class="btn sm ghost" data-retry="'+x.id+'">Thử lại</button>'
      :'<button class="btn sm" data-enroll="'+x.id+'">Nhận</button>';
    return '<div class="q" style="animation-delay:'+Math.min(i*22,260)+'ms">'
      +'<div class="qicon">'+icon(x.app)+'</div>'
      +'<div><div class="qname">'+esc(x.name)+'</div><div class="qmeta">'+esc(x.app)+' · '+esc(x.type)+' · '+x.target+'s'+exp+'</div></div>'
      +badge+gift+btn+'</div>';
  }).join("");
}

/* ── enroll ── */
async function enrollOne(it){
  if(it.country){
    const r=await fetch("/api/enroll",{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({token:S.id.token,questId:it.id,country:it.country,mobile:!!it.mobile,
        ua:null,al:S.id.al,l:S.id.l,tz:S.id.tz,dbg:S.id.dbg,sp:S.id.sp,fp:null,ii:S.id.ii,
        traffic_raw:it.raw,traffic_sealed:it.sealed})});
    let d=null; try{ d=await r.json(); }catch(e){}
    return {status:r.status,ok:r.ok,data:d,proxy:d&&d.egress_ip?d.egress_ip:null};
  }
  const body={location:it.mobile?12:11,is_targeted:false,metadata_sealed:null,
    traffic_metadata_raw:it.raw,traffic_metadata_sealed:it.sealed};
  const r=await dapi("/quests/"+encodeURIComponent(it.id)+"/enroll",{method:"POST",body});
  return r;
}
function prog(p,txt){
  $("progress").style.width=p+"%"; $("progText").textContent=p+"%";
  if(txt) $("progHint").textContent=txt;
}
async function enrollList(items){
  if(!S.id||S.busy||!items.length) return;
  S.busy=true; let ok=0,n=0;
  for(const it of items){
    S.done[it.id]="wait"; render();
    prog(Math.round(n/items.length*100),"Đang nhận: "+it.name+(it.country?" · qua proxy "+it.country:""));
    try{
      const r=await enrollOne(it);
      if(r.status===200||r.status===204){
        ok++; S.ok++; S.done[it.id]="ok";
        S.items=S.items.filter(x=>x.id!==it.id); streakBump(); streakShow(); S.total=S.items.length;
        act("Đã nhận "+it.name+(it.country?" ("+it.country+")":""));
      }else{
        S.done[it.id]="err";
        const m=(r.data&&(r.data.message||r.data.error))||("HTTP "+r.status);
        toast(it.name+": "+m,"bad"); act("Lỗi "+it.name+": "+m,"bad");
        if(r.status===401){ toast("Token bị từ chối, dừng lại.","bad"); break; }
      }
    }catch(e){ S.done[it.id]="err"; toast(it.name+": "+e.message,"bad"); }
    n++; prog(Math.round(n/items.length*100));
    await sleep(900);
  }
  S.busy=false; render();
  prog(100,"Xong: "+ok+"/"+items.length+" quest");
  toast("Xong: "+ok+"/"+items.length+" quest đã nhận",ok?"ok":"warn");
  setTimeout(()=>prog(0,"Bấm Nhận để bắt đầu."),1800);
}

/* ── wiring ── */
$("btnLogin").onclick=login;
$("tok").addEventListener("keydown",e=>{ if(e.key==="Enter") login(); });
$("btnReload").onclick=()=>{ if(S.id) load(); else toast("Kết nối tài khoản trước.","warn"); };

$("search").addEventListener("input",e=>{ S.q=e.target.value; render(); });
document.querySelectorAll(".chip").forEach(c=>c.onclick=()=>{
  document.querySelectorAll(".chip").forEach(x=>x.classList.remove("on"));
  c.classList.add("on"); S.filter=c.dataset.f; render();
});
$("list").addEventListener("click",e=>{
  const b=e.target.closest("button[data-enroll],button[data-retry]");
  if(!b) return;
  const id=b.dataset.enroll||b.dataset.retry;
  const it=S.items.find(x=>x.id===id); if(!it) return;
  delete S.done[id];
  enrollList([it]);
});
$("btnSnip").onclick=async()=>{
  const b=$("btnSnip");
  try{
    const t=await (await fetch("/snippet.txt")).text();
    await navigator.clipboard.writeText(t);
    b.textContent="Đã sao chép lệnh ✓";
    setTimeout(()=>{ b.textContent="Sao chép lệnh Console"; },1800);
  }catch(e){ toast("Không sao chép được, mở snippet.txt để copy tay.","bad"); }
};
$("activeList").addEventListener("click",e=>{
  const b=e.target.closest("button[data-enroll]"); if(!b) return;
  const it=S.items.find(x=>x.id===b.dataset.enroll); if(!it) return;
  delete S.done[it.id]; enrollList([it]);
});
$("btnEye").onclick=()=>{ const t=$("tok"); t.type=t.type==="password"?"text":"password"; };
$("btnTheme").onclick=()=>{ document.body.classList.toggle("calm"); toast(document.body.classList.contains("calm")?"Đã giảm hiệu ứng":"Đã bật hiệu ứng đầy đủ"); };
$("btnGlobe").onclick=()=>{
  const by={}; S.items.forEach(x=>{ const k=x.country||"GLOBAL"; by[k]=(by[k]||0)+1; });
  const t=Object.entries(by).sort((a,b)=>b[1]-a[1]).slice(0,6).map(([k,v])=>k+" "+v).join(" · ");
  toast(t||"Chưa có dữ liệu quốc gia.","warn");
};
streakShow();
/* avatar mặc định khi chưa kết nối */
$("avatar").src="https://cdn.discordapp.com/embed/avatars/5.png";
renderAct();
