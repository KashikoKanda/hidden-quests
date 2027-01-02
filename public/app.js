const API="https://discord.com/api/v10", CAT="https://api.discordquest.com/api/quests", REG="https://api.discordquest.com/api/regions";
const $=id=>document.getElementById(id);
const S={id:null,items:[],busy:false};

function log(t,cls){
  const d=document.createElement("div");
  if(cls) d.className=cls;
  const n=new Date(), hh=String(n.getHours()).padStart(2,"0"), mm=String(n.getMinutes()).padStart(2,"0");
  d.textContent=hh+":"+mm+"  "+t;
  $("log").prepend(d);
}

function parse(raw){
  const s=String(raw||"").trim();
  if(!s){ log("Chưa dán gì. Làm theo hướng dẫn.","bad"); return null; }
  if(!s.startsWith("{")){ log("Chỉ nhận khối JSON Console, không nhận token trần. Làm theo hướng dẫn.","bad"); return null; }
  let j; try{ j=JSON.parse(s); }catch(e){ log("Khối JSON bị cắt. Làm theo hướng dẫn rồi sao chép lại.","bad"); return null; }
  const t=String(j.t||j.token||"").trim();
  const r=j.raw||{};
  const sp=j.sp||r["x-super-properties"]||null;
  const ii=j.ii||r["x-installation-id"]||null;
  if(!t){ log("Khối thiếu token. Làm theo hướng dẫn.","bad"); return null; }
  if(!sp||!ii){ log("Khối thiếu x-super-properties hoặc x-installation-id. Làm theo hướng dẫn.","bad"); return null; }
  return {token:t.replace(/^Bot\s+/i,""),sp:sp,ii:ii,
    al:j.al||j.als||null,l:j.l||null,tz:j.tz||null,dbg:j.dbg||r["x-debug-options"]||null};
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

async function dapi(id,path,opt){
  opt=opt||{};
  const r=await fetch(API+path,{method:opt.method||"GET",headers:hdr(id,!!opt.body),body:opt.body?JSON.stringify(opt.body):undefined});
  let data=null; try{ data=await r.json(); }catch(e){}
  return {status:r.status,data:data};
}

const avUrl=(id,h)=>h?("https://cdn.discordapp.com/avatars/"+id+"/"+h+"."+(String(h).startsWith("a_")?"gif":"png")+"?size=64")
  :("https://cdn.discordapp.com/embed/avatars/"+((Number(id)>>22)%6)+".png");

function icon(name){
  const n=String(name||"").toLowerCase();
  if(/roblox/.test(n)) return "🟥"; if(/minecraft/.test(n)) return "🟩";
  if(/valorant|riot/.test(n)) return "🔺"; if(/fortnite|epic/.test(n)) return "🛠️";
  if(/netflix/.test(n)) return "🎬"; if(/spotify/.test(n)) return "🎵";
  if(/xbox/.test(n)) return "🎮"; if(/playstation|psn/.test(n)) return "🎯";
  if(/steam/.test(n)) return "♨️"; return "✦";
}

async function login(){
  const id=parse($("tok").value);
  if(!id) return;
  const b=$("btnLogin"); b.disabled=true; const old=b.textContent; b.textContent="Đang kiểm tra...";
  try{
    const me=await dapi(id,"/users/@me");
    if(me.status!==200){ log("Discord trả "+me.status+": "+((me.data&&me.data.message)||"không đọc được")+". Dán khối mới.","bad"); return; }
    S.id=id;
    $("whoName").textContent=(me.data.global_name||me.data.username)+" ";
    $("whoId").textContent="@"+me.data.username+" · "+me.data.id;
    $("status").textContent="Đã kết nối";
    $("login").style.display="none"; $("panel").style.display="block";
    log("Đã kết nối "+(me.data.global_name||me.data.username)+".",'ok');
    await load();
  }catch(e){ log("Lỗi mạng: "+e.message,"bad"); }
  finally{ b.disabled=false; b.textContent=old; }
}

async function load(){
  $("list").innerHTML='<div class="muted">Đang tải...</div>';
  const id=S.id;
  const me=await dapi(id,"/quests/@me");
  if(me.status!==200){ $("list").innerHTML='<div class="bad">Không đọc được quest: '+me.status+'</div>'; log("Đọc /quests/@me lỗi "+me.status,"bad"); return; }
  const mine=new Set(((me.data&&me.data.quests)||[]).map(q=>String(q.id)));
  const cat=await fetch(CAT).then(r=>r.json()).catch(()=>[]);
  const reg=await fetch(REG).then(r=>r.json()).catch(()=>null);
  const regMap=new Map((((reg&&reg.quests)||[])).map(r=>[String(r.id),r]));
  const now=Date.now();
  S.items=(cat||[]).map(x=>{
    const c=x.config||{};
    if(mine.has(String(x.id))) return null;
    const exp=c.expires_at?Date.parse(c.expires_at):0;
    if(exp&&exp<now) return null;
    const tasks=(c.task_config_v2||{}).tasks||(c.task_config||{}).tasks||{};
    const keys=Object.keys(tasks); if(!keys.length) return null;
    const t=tasks[keys[0]]; const target=Number(t.target||0); if(!target) return null;
    const rr=regMap.get(String(x.id));
    const inc=rr&&rr.regions&&(rr.regions.include||[]);
    const country=(!rr||rr.is_global||!inc.length)?null:String(inc[0]).toUpperCase();
    const rewards=((c.rewards_config||{}).rewards||[]).map(r=>(r.messages||{}).name).filter(Boolean);
    return {id:String(x.id),name:(c.messages||{}).quest_name||String(x.id),app:((c.application||{}).name)||"",
      type:keys[0],target:target,mobile:!!tasks.WATCH_VIDEO_ON_MOBILE&&!tasks.WATCH_VIDEO,country:country,rewards:rewards,
      expires:exp||0,traffic_raw:x.traffic_metadata_raw||null,traffic_sealed:x.traffic_metadata_sealed||null};
  }).filter(Boolean);
  render();
  log("Tải xong: "+S.items.length+" quest ẩn khả dụng.");
}

function render(){
  const q=$("q").value.trim().toLowerCase();
  const list=S.items.filter(x=>!q||(x.name+" "+x.app).toLowerCase().includes(q));
  $("count").textContent=S.items.length;
  if(!list.length){ $("list").innerHTML='<div class="muted">Không có quest phù hợp.</div>'; return; }
  $("list").innerHTML=list.map(x=>{
    const h=x.expires?Math.max(0,Math.round((x.expires-Date.now())/3600000))+"h":"";
    return '<div class="q">'+
      '<span>'+icon(x.app||x.name)+'</span>'+
      '<span class="grow"><b>'+esc(x.name)+'</b><br><span class="muted">'+esc(x.app||"")+' · '+esc(x.type)+' · '+x.target+'s'+'</span></span>'+
      '<span class="tag">'+(x.country?esc(x.country):"GLOBAL")+'</span>'+
      (x.rewards&&x.rewards[0]?'<span class="tag">'+esc(x.rewards[0])+'</span>':'')+
      (h?'<span class="muted">còn '+h+'</span>':'')+
      '<button data-enroll="'+x.id+'">Nhận</button>'+
    '</div>';
  }).join("");
}

function esc(s){ return String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])); }

async function enrollOne(x){
  if(x.country){
    const r=await fetch("/api/enroll",{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({token:S.id.token,questId:x.id,country:x.country,mobile:!!x.mobile,
        ua:null,al:S.id.al,l:S.id.l,tz:S.id.tz,dbg:S.id.dbg,sp:S.id.sp,fp:null,ii:S.id.ii,
        traffic_raw:x.traffic_raw,traffic_sealed:x.traffic_sealed})});
    let data=null; try{ data=await r.json(); }catch(e){}
    return {status:r.status,data:data};
  }
  const body={location:x.mobile?12:11,is_targeted:false,metadata_sealed:null,
    traffic_metadata_raw:x.traffic_raw,traffic_metadata_sealed:x.traffic_sealed};
  return dapi(S.id,"/quests/"+encodeURIComponent(x.id)+"/enroll",{method:"POST",body:body});
}

async function enrollList(items){
  if(S.busy||!items.length) return;
  S.busy=true; $("btnAll").disabled=true;
  let ok=0,n=0;
  for(const x of items){
    let r;
    try{ r=await enrollOne(x); }catch(e){ r={status:0,data:{message:e.message}}; }
    n++;
    $("prog").textContent="Đang nhận "+n+"/"+items.length+" · thành công "+ok;
    if(r.status===200||r.status===204){
      ok++; S.items=S.items.filter(y=>y.id!==x.id); render();
      log("Đã nhận: "+x.name+(x.country?" (proxy "+x.country+")":" (trực tiếp)"),"ok");
    }else{
      const msg=(r.data&&(r.data.message||r.data.error))||("lỗi "+r.status);
      log("Lỗi nhận "+x.name+": "+msg,"bad");
      if(r.status===401){ log("Token bị từ chối, dừng lại.","bad"); break; }
    }
    await new Promise(z=>setTimeout(z,900));
  }
  S.busy=false; $("btnAll").disabled=false;
  $("prog").textContent="Xong: "+ok+"/"+items.length+" quest đã nhận.";
  log("Xong: "+ok+"/"+items.length+" quest.","ok");
}

$("btnLogin").onclick=login;
$("tok").addEventListener("keydown",e=>{ if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)) login(); });
$("btnReload").onclick=()=>{ if(!S.busy) load(); };
$("btnOut").onclick=()=>{ S.id=null; S.items=[]; $("panel").style.display="none"; $("login").style.display="block"; $("status").textContent="Chưa kết nối"; };
$("q").addEventListener("input",render);
$("btnAll").onclick=()=>{
  const q=$("q").value.trim().toLowerCase();
  const list=S.items.filter(x=>!q||(x.name+" "+x.app).toLowerCase().includes(q));
  enrollList(list);
};
$("list").addEventListener("click",e=>{
  const b=e.target.closest("button[data-enroll]"); if(!b) return;
  const x=S.items.find(y=>y.id===b.dataset.enroll); if(!x) return;
  enrollList([x]);
});
$("btnSnip").onclick=async()=>{
  const b=$("btnSnip");
  try{
    const t=await (await fetch("/snippet.txt")).text();
    await navigator.clipboard.writeText(t);
    $("snipMsg").textContent="Đã sao chép lệnh Console.";
  }catch(e){ $("snipMsg").textContent="Không sao chép được, mở /snippet.txt để lấy lệnh."; }
  setTimeout(()=>{ b.disabled=false; },600);
};
