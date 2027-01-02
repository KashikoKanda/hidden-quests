const API="https://discord.com/api/v10", CATALOG="https://api.discordquest.com/api/quests", REGIONS="https://api.discordquest.com/api/regions";
const $=(id)=>document.getElementById(id);
const esc=(s)=>String(s==null?"":s).replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const state={ident:null,profile:null,items:[],mine:0,filter:"all",q:"",busy:false,done:{}};

function guideOpen(msg){
  const d=document.querySelector("details.guide"); if(d) d.open=true;
  if(d) d.scrollIntoView({behavior:"smooth",block:"center"});
  toast(msg||"LÀM THEO HƯỚNG DẪN: bấm mục Cách lấy khối JSON ngay trên ô dán.","bad");
}
function parseIdentity(raw){
  const s=String(raw||"").trim();
  if(!s){ guideOpen(); return null; }
  if(!s.startsWith("{")){
    guideOpen("Chỉ nhận khối JSON Console, không nhận token trần. LÀM THEO HƯỚNG DẪN.");
    return null;
  }
  let j=null;
  try{ j=JSON.parse(s); }
  catch(e){ guideOpen("Khối JSON bị cắt khi sao chép. LÀM THEO HƯỚNG DẪN rồi bấm Sao chép lại."); return null; }
  const t=String(j.t||j.token||"").trim();
  if(!t){ guideOpen("Khối thiếu token. LÀM THEO HƯỚNG DẪN và chạy lại lệnh Console."); return null; }
  const r=j.raw||{};
  const sp=j.sp||r["x-super-properties"]||null;
  const ii=j.ii||r["x-installation-id"]||null;
  if(!sp||!ii){ guideOpen("Khối thiếu x-super-properties hoặc x-installation-id. LÀM THEO HƯỚNG DẪN: bấm sang một kênh khác trong Discord rồi chạy lại lệnh."); return null; }
  return {token:t.replace(/^Bot\s+/i,""), oneToOne:true,
    al:j.al||j.als||null, l:j.l||null, tz:j.tz||null,
    sp:sp, ii:ii, dbg:j.dbg||r["x-debug-options"]||null};
}
function headers(ident,json){
  const h={authorization:ident.token,accept:"*/*"};
  if(json) h["content-type"]="application/json";
  if(ident.oneToOne){
    if(ident.al) h["accept-language"]=ident.al;
    if(ident.l) h["x-discord-locale"]=ident.l;
    if(ident.tz) h["x-discord-timezone"]=ident.tz;
    if(ident.dbg) h["x-debug-options"]=ident.dbg;
    if(ident.sp) h["x-super-properties"]=ident.sp;
    if(ident.ii) h["x-installation-id"]=ident.ii;
  }
  return h;
}
async function dapi(ident,path,opt){
  opt=opt||{};
  const method=opt.method||"GET", body=opt.body;
  const r=await fetch(API+path,{method:method,headers:headers(ident,!!body),body:body?JSON.stringify(body):undefined});
  let data=null; try{ data=await r.json(); }catch(e){}
  return {status:r.status,ok:r.ok,data:data};
}
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
function toast(msg,kind){
  const el=document.createElement("div"); el.className="toast "+(kind||""); el.textContent=msg;
  $("toasts").appendChild(el);
  setTimeout(function(){ el.style.opacity="0"; setTimeout(function(){ el.remove(); },300); },3200);
}
const avatarUrl=(id,h)=>h?("https://cdn.discordapp.com/avatars/"+id+"/"+h+"."+(String(h).indexOf("a_")===0?"gif":"png")+"?size=128"):("https://cdn.discordapp.com/embed/avatars/"+((Number(id)>>22)%6)+".png");
const bannerUrl=(id,h)=>h?("https://cdn.discordapp.com/banners/"+id+"/"+h+"."+(String(h).indexOf("a_")===0?"gif":"png")+"?size=600"):"";

async function login(){
  const raw=$("tok").value.trim();
  const ident=parseIdentity(raw);
  if(!ident) return;
  const b=$("btnLogin"); b.disabled=true; b.textContent="Đang kiểm tra…";
  try{
    const me=await dapi(ident,"/users/@me");
    if(me.status!==200){ toast("Discord: "+((me.data&&me.data.message)||me.status),"bad"); return; }
    state.ident=ident; state.profile=me.data;
    $("loginView").style.display="none"; $("dashView").style.display="block";
    const p=state.profile;
    $("avatar").src=avatarUrl(p.id,p.avatar);
    $("whoName").textContent=p.global_name||p.username;
    $("whoId").textContent="@"+p.username+" · "+p.id;
    $("whoIdentity").textContent=(ident.oneToOne?"1:1 thiết bị (khối Console)":"token trần")+" · request đi thẳng từ máy bạn";
    const bn=bannerUrl(p.id,p.banner);
    $("heroBg").style.backgroundImage=bn?("url("+bn+")"):"linear-gradient(120deg,#232a52,#3a2350 60%,#1a2b3d)";
    toast("Đã kết nối "+(p.global_name||p.username),"ok");
    await load();
  }catch(e){ toast("Lỗi mạng: "+e.message,"bad"); }
  finally{ b.disabled=false; b.textContent="Đăng nhập"; }
}

async function load(){
  $("list").innerHTML=skeleton();
  try{
    const res=await Promise.all([
      dapi(state.ident,"/quests/@me"),
      fetch(CATALOG,{cache:"no-store"}).then((r)=>r.json()).catch(()=>[]),
      fetch(REGIONS,{cache:"no-store"}).then((r)=>r.json()).catch(()=>null)
    ]);
    const q=res[0], cat=res[1], reg=res[2];
    if(q.status!==200){ toast("Không đọc được quest của bạn ("+q.status+")","bad"); $("list").innerHTML=""; return; }
    const my=(q.data&&q.data.quests)||[];
    const myIds={}; my.forEach((x)=>{ myIds[String(x.id)]=1; });
    const regMap={}; (((reg&&reg.quests)||[])).forEach((r)=>{ regMap[String(r.id)]=r; });
    const now=Date.now();
    state.items=(Array.isArray(cat)?cat:[]).map(function(x){
      const c=x.config||{}; const id=String(x.id);
      if(myIds[id]) return null;
      const exp=c.expires_at?Date.parse(c.expires_at):0;
      if(exp&&exp<now) return null;
      const tasks=(c.task_config_v2&&c.task_config_v2.tasks)||(c.task_config&&c.task_config.tasks)||{};
      const keys=Object.keys(tasks); if(!keys.length) return null;
      const t=tasks[keys[0]]; const target=Number(t.target||0); if(!target) return null;
      const rr=regMap[id];
      const inc=(rr&&rr.regions&&(rr.regions.include||[]))||[];
      const country=(!rr||rr.is_global||!inc.length)?null:String(inc[0]).toUpperCase();
      const rewards=(((c.rewards_config||{}).rewards)||[]).map((r)=>(r.messages||{}).name).filter(Boolean);
      return {id:id,name:(c.messages||{}).quest_name||id,app:((c.application||{}).name)||"",type:keys[0],target:target,
        mobile:!!tasks.WATCH_VIDEO_ON_MOBILE&&!tasks.WATCH_VIDEO,country:country,rewards:rewards,expires:exp,
        traffic_raw:x.traffic_metadata_raw||null,traffic_sealed:x.traffic_metadata_sealed||null};
    }).filter(Boolean);
    state.mine=my.length;
    render();
  }catch(e){ toast("Lỗi tải danh sách: "+e.message,"bad"); $("list").innerHTML=""; }
}

function skeleton(){
  let s=""; for(let i=0;i<6;i++) s+='<div class="skel"></div>';
  return '<div class="grid">'+s+"</div>";
}
function filtered(){
  const q=state.q.toLowerCase();
  return state.items.filter(function(it){
    if(q&&it.name.toLowerCase().indexOf(q)<0&&it.app.toLowerCase().indexOf(q)<0) return false;
    if(state.filter==="gift") return it.rewards.length>0;
    if(state.filter==="region") return !!it.country;
    if(state.filter==="global") return !it.country;
    return true;
  });
}
function render(){
  const list=filtered();
  $("stHidden").textContent=state.items.length;
  $("stMine").textContent=state.mine;
  $("stShown").textContent=list.length;
  $("btnAll").disabled=state.busy||!list.length;
  if(!list.length){ $("list").innerHTML='<div class="empty">Không có quest nào khớp bộ lọc.</div>'; return; }
  let out='<div class="grid">';
  for(let i=0;i<list.length;i++) out+=card(list[i],i);
  out+="</div>";
  $("list").innerHTML=out;
}
function card(it,i){
  const st=state.done[it.id];
  const dleft=it.expires?Math.max(0,it.expires-Date.now()):0;
  const dd=Math.floor(dleft/86400000), hh=Math.floor((dleft%86400000)/3600000);
  const exp=it.expires?("còn "+dd+"d "+hh+"h"):"không hạn";
  const gifts=it.rewards.length?it.rewards.slice(0,3).map(function(r){ return '<span class="gift">🎁 '+esc(r)+"</span>"; }).join(""):'<span class="gift none">không có quà</span>';
  let btn='<button class="btn sm" data-go="'+it.id+'">Nhận</button>';
  if(st==="wait") btn='<button class="btn sm" disabled>Đang nhận…</button>';
  if(st==="ok") btn='<button class="btn sm ghost" disabled>✓ Đã nhận</button>';
  if(st==="err") btn='<button class="btn sm" data-go="'+it.id+'">Thử lại</button>';
  return '<div class="q" style="animation-delay:'+Math.min(i*18,220)+'ms">'+
    '<div class="q-top"><div style="min-width:0">'+
      '<div class="q-name">'+esc(it.name)+"</div>"+
      '<div class="q-app">'+esc(it.app)+"</div>"+
    "</div>"+btn+"</div>"+
    '<div class="tags">'+
      '<span class="tag">'+esc(it.type)+"</span>"+
      '<span class="tag">'+it.target+"s</span>"+
      '<span class="tag '+(it.country?"cty":"glob")+'">'+(it.country||"GLOBAL")+"</span>"+
      '<span class="tag">'+exp+"</span>"+
    "</div>"+
    '<div class="gifts">'+gifts+"</div>"+
  "</div>";
}
// Quest khoá vùng: trình duyệt không tự đổi proxy được, nên đẩy qua server
// để enroll bằng proxy đúng quốc gia. Quest global thì gọi thẳng từ máy bạn.
async function enrollOne(it){
  if(it.country){
    const id=state.ident;
    const r=await fetch("/api/enroll",{
      method:"POST",
      headers:{"content-type":"application/json"},
      body:JSON.stringify({
        token:id.token, questId:it.id, country:it.country, mobile:!!it.mobile,
        ua:id.ua||null, al:id.al||null, l:id.l||null, tz:id.tz||null, dbg:id.dbg||null,
        sp:id.sp||null, fp:id.fp||null, ii:id.ii||null,
        traffic_raw:it.traffic_raw, traffic_sealed:it.traffic_sealed
      })
    });
    let data=null; try{ data=await r.json(); }catch(e){}
    return {status:r.status, ok:r.ok, data:data};
  }
  const body={location:it.mobile?12:11,is_targeted:false,metadata_sealed:null,
    traffic_metadata_raw:it.traffic_raw,traffic_metadata_sealed:it.traffic_sealed};
  return dapi(state.ident,"/quests/"+encodeURIComponent(it.id)+"/enroll",{method:"POST",body:body});
}
async function enrollList(items){
  state.busy=true; $("progress").style.width="0%";
  let ok=0,n=0;
  for(let i=0;i<items.length;i++){
    const it=items[i];
    state.done[it.id]="wait"; render();
    try{
      const r=await enrollOne(it);
      if(r.status===200||r.status===204){
        state.done[it.id]="ok"; ok++;
        state.items=state.items.filter(function(x){ return x.id!==it.id; });
        delete state.done[it.id];
      }
      else{
        state.done[it.id]="err";
        toast(it.name+": "+((r.data&&(r.data.message||r.data.error))||r.status),"bad");
        if(r.status===401){ toast("Token bị từ chối, dừng lại.","bad"); break; }
      }
    }catch(e){ state.done[it.id]="err"; toast(it.name+": "+e.message,"bad"); }
    n++; $("progress").style.width=Math.round((n/items.length)*100)+"%";
    await sleep(900);
  }
  state.busy=false;
  toast("Xong: "+ok+"/"+items.length+" quest đã nhận","ok");
  setTimeout(function(){ $("progress").style.width="0%"; },1200);
  render();
}

$("btnLogin").onclick=login;
$("tok").addEventListener("keydown",function(e){ if(e.key==="Enter") login(); });
$("btnReload").onclick=function(){ load(); };
$("btnAll").onclick=function(){ if(!state.busy) enrollList(filtered()); };
$("search").addEventListener("input",function(e){ state.q=e.target.value; render(); });
$("chips").addEventListener("click",function(e){
  const c=e.target.closest("[data-f]"); if(!c) return;
  state.filter=c.dataset.f;
  Array.prototype.forEach.call($("chips").children,function(x){ x.classList.toggle("on",x===c); });
  render();
});
$("list").addEventListener("click",async function(e){
  const b=e.target.closest("[data-go]"); if(!b||state.busy) return;
  const it=state.items.filter(function(x){ return x.id===b.dataset.go; })[0];
  if(it) await enrollList([it]);
});

$("btnSnip").onclick=async function(){
  try{
    const r=await fetch("/snippet.txt",{cache:"no-store"});
    const txt=await r.text();
    await navigator.clipboard.writeText(txt);
    toast("Đã sao chép lệnh Console. Dán vào tab Console của Discord.","ok");
  }catch(e){ toast("Trình duyệt chặn clipboard, mở /snippet.txt để copy tay.","bad"); }
};
