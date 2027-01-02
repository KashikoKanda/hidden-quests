const API="https://discord.com/api/v10",CAT="https://api.discordquest.com/api/quests",REG="https://api.discordquest.com/api/regions";
const $=(id)=>document.getElementById(id);
const esc=(s)=>String(s==null?"":s).replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const S={ident:null,me:null,items:[],mine:0,f:"all",q:"",busy:false,done:{},logs:[]};

function toast(msg,kind){const t=$("toast");t.textContent=msg;t.className="toast show "+(kind||"");clearTimeout(t._t);t._t=setTimeout(()=>{t.className="toast "+(kind||"");},3200);}
function log(msg){const d=new Date().toLocaleTimeString("vi-VN");S.logs.unshift(d+"  "+msg);S.logs=S.logs.slice(0,120);$("logLines").textContent=S.logs.join("\n")||"Chưa có hoạt động.";}

function guide(msg){const g=$("guideBox");if(g){g.open=true;g.scrollIntoView({behavior:"smooth",block:"center"});}toast(msg||"LÀM THEO HƯỚNG DẪN: mở mục Cách lấy khối JSON.","bad");}

function parseIdentity(raw){
  const s=String(raw||"").trim();
  if(!s){guide();return null;}
  if(!s.startsWith("{")){guide("Chỉ nhận khối JSON Console, không nhận token trần. LÀM THEO HƯỚNG DẪN.");return null;}
  let j=null;
  try{j=JSON.parse(s);}catch(e){guide("Khối JSON bị cắt khi sao chép. LÀM THEO HƯỚNG DẪN rồi sao chép lại.");return null;}
  const t=String(j.t||j.token||"").trim();
  if(!t){guide("Khối thiếu token. LÀM THEO HƯỚNG DẪN và chạy lại lệnh Console.");return null;}
  const r=j.raw||{},sp=j.sp||r["x-super-properties"]||null,ii=j.ii||r["x-installation-id"]||null;
  if(!sp||!ii){guide("Khối thiếu x-super-properties hoặc x-installation-id. LÀM THEO HƯỚNG DẪN: bấm sang kênh khác trong Discord rồi chạy lại lệnh.");return null;}
  return {token:t.replace(/^Bot\s+/i,""),oneToOne:true,al:j.al||j.als||null,l:j.l||null,tz:j.tz||null,sp:sp,ii:ii,dbg:j.dbg||r["x-debug-options"]||null};
}
function headers(id,json){
  const h={authorization:id.token,accept:"*/*"};
  if(json)h["content-type"]="application/json";
  if(id.oneToOne){
    if(id.al)h["accept-language"]=id.al;
    if(id.l)h["x-discord-locale"]=id.l;
    if(id.tz)h["x-discord-timezone"]=id.tz;
    if(id.dbg)h["x-debug-options"]=id.dbg;
    if(id.sp)h["x-super-properties"]=id.sp;
    if(id.ii)h["x-installation-id"]=id.ii;
  }
  return h;
}
async function dapi(id,path,opt){
  opt=opt||{};
  const r=await fetch(API+path,{method:opt.method||"GET",headers:headers(id,!!opt.body),body:opt.body?JSON.stringify(opt.body):undefined});
  let data=null;try{data=await r.json();}catch(e){}
  return {status:r.status,ok:r.ok,data:data};
}

async function login(){
  const id=parseIdentity($("tok").value);
  if(!id)return;
  const b=$("btnLogin");b.disabled=true;b.textContent="Đang kiểm tra…";
  try{
    const me=await dapi(id,"/users/@me");
    if(me.status!==200){toast("Discord từ chối: "+(me.data&&me.data.message||me.status),"bad");log("login thất bại "+me.status);return;}
    S.ident=id;S.me=me.data;
    $("loginPanel").style.display="none";$("dashPanel").style.display="grid";
    $("statusPill").className="status";$("statusPill").textContent="● ĐÃ KẾT NỐI";
    const p=me.data;
    $("avatar").src=p.avatar?`https://cdn.discordapp.com/avatars/${p.id}/${p.avatar}.${String(p.avatar).startsWith("a_")?"gif":"png"}?size=128`:`https://cdn.discordapp.com/embed/avatars/${(Number(p.id)>>22)%6}.png`;
    $("whoName").textContent=p.global_name||p.username;
    $("whoId").textContent="@"+p.username+" · "+p.id;
    $("whoMode").textContent="1:1 thiết bị · đọc dữ liệu từ máy bạn";
    log("đăng nhập OK · @"+p.username);
    toast("Đã kết nối @"+p.username,"ok");
    await load();
  }catch(e){toast("Lỗi mạng: "+e.message,"bad");}
  finally{b.disabled=false;b.textContent="Kết nối ngay →";}
}

async function load(){
  $("list").innerHTML='<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
  try{
    const [q,cat,reg]=await Promise.all([
      dapi(S.ident,"/quests/@me"),
      fetch(CAT).then(r=>r.json()).catch(()=>[]),
      fetch(REG).then(r=>r.json()).catch(()=>null)
    ]);
    if(q.status!==200){toast("Không đọc được quest: "+q.status,"bad");log("quests/@me "+q.status);$("list").innerHTML="";return;}
    const mine=q.data.quests||[],mineIds=new Set(mine.map(x=>String(x.id)));
    const regMap=new Map(((reg&&reg.quests)||[]).map(r=>[String(r.id),r]));
    const now=Date.now();
    S.items=(cat||[]).map(x=>{
      const c=x.config||{},id=String(x.id);
      if(mineIds.has(id))return null;
      const exp=c.expires_at?Date.parse(c.expires_at):0;
      if(exp&&exp<now)return null;
      const st=c.starts_at?Date.parse(c.starts_at):0;
      if(st&&st>now)return null;
      const tasks=(c.task_config_v2||{}).tasks||(c.task_config||{}).tasks||{};
      const keys=Object.keys(tasks);if(!keys.length)return null;
      const t=tasks[keys[0]],target=Number(t.target||0);if(!target)return null;
      const rr=regMap.get(id);
      const inc=rr&&rr.regions&&(rr.regions.include||[]);
      const country=(!rr||rr.is_global||!inc.length)?null:String(inc[0]).toUpperCase();
      const rewards=(((c.rewards_config||{}).rewards)||[]).map(r=>(r.messages||{}).name).filter(Boolean);
      return {id:id,name:(c.messages||{}).quest_name||id,app:((c.application||{}).name)||"",type:keys[0],target:target,
        mobile:!!tasks.WATCH_VIDEO_ON_MOBILE&&!tasks.WATCH_VIDEO,country:country,rewards:rewards,expires:exp};
    }).filter(Boolean);
    S.mine=mine.length;
    log("tải xong: "+S.items.length+" quest ẩn khả dụng");
    render();
  }catch(e){toast("Lỗi tải dữ liệu: "+e.message,"bad");$("list").innerHTML="";}
}

function filtered(){
  const q=S.q.toLowerCase();
  return S.items.filter(it=>{
    if(S.f==="reward"&&!it.rewards.length)return false;
    if(S.f==="region"&&!it.country)return false;
    if(S.f==="global"&&it.country)return false;
    if(q&&!(it.name+" "+it.app).toLowerCase().includes(q))return false;
    return true;
  });
}
function left(ms){if(!ms)return"";const d=ms-Date.now();if(d<=0)return"hết hạn";const h=Math.floor(d/36e5);return h<24?"còn "+h+"h":"còn "+Math.floor(h/24)+"d";}
function icon(t){return t.includes("VIDEO")?"▶":t.includes("STREAM")?"◉":t.includes("ACTIVITY")||t.includes("ACHIEVEMENT")?"✦":"🎮";}

function render(){
  const list=filtered();
  $("orbCount").textContent=S.items.length;
  $("chipTotal").textContent="Tổng: "+S.items.length;
  $("chipReward").textContent="Có quà: "+S.items.filter(i=>i.rewards.length).length;
  $("chipRegion").textContent="Khoá vùng: "+S.items.filter(i=>i.country).length;
  $("chipMine").textContent="Đã có: "+S.mine;
  $("statHidden").textContent=S.items.length;
  $("statShown").textContent=list.length;
  $("statDone").textContent=Object.keys(S.done).length;
  if(!S.items.length){$("list").innerHTML='<div class="notice">Không còn quest ẩn khả dụng. Bấm ↻ để tải lại.</div>';return;}
  if(!list.length){$("list").innerHTML='<div class="notice">Không có quest khớp bộ lọc.</div>';return;}
  $("list").innerHTML=list.map(it=>{
    const st=S.done[it.id]||"";
    const label=st==="wait"?"Đang nhận…":st==="err"?"Thử lại":st==="ok"?"Xong":"Nhận";
    const cls=st==="wait"?"start wait":st==="err"?"start err":"start";
    const dis=st==="wait"||S.busy?" disabled":"";
    return `<div class="quest" data-id="${esc(it.id)}">
      <div class="qicon">${icon(it.type)}</div>
      <div class="qbody"><b>${esc(it.name)}</b><p>${esc(it.app)} · ${esc(it.type)} · ${it.target}s${it.expires?" · "+left(it.expires):""}</p></div>
      ${it.rewards.length?`<span class="reward">🎁 ${esc(it.rewards[0])}</span>`:""}
      <span class="cc ${it.country?"":"g"}">${esc(it.country||"GLOBAL")}</span>
      <button class="${cls}" data-go="${esc(it.id)}"${dis}>${label}</button>
    </div>`;
  }).join("");
}

async function enrollOne(it){
  if(it.country){
    const id=S.ident;
    const r=await fetch("/api/enroll",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
      token:id.token,questId:it.id,country:it.country,mobile:!!it.mobile,
      ua:null,al:id.al||null,l:id.l||null,tz:id.tz||null,dbg:id.dbg||null,
      sp:id.sp||null,ii:id.ii||null})});
    let data=null;try{data=await r.json();}catch(e){}
    return {status:r.status,ok:r.ok,data:data};
  }
  return dapi(S.ident,"/quests/"+encodeURIComponent(it.id)+"/enroll",{method:"POST",body:{location:it.mobile?12:11,is_targeted:false,metadata_sealed:null,traffic_metadata_raw:null,traffic_metadata_sealed:null}});
}

async function enrollList(items){
  if(!items.length||S.busy)return;
  S.busy=true;let ok=0,n=0;
  for(const it of items){
    S.done[it.id]="wait";render();
    try{
      const r=await enrollOne(it);
      if(r.status===200||r.status===204){
        ok++;S.done[it.id]="ok";S.items=S.items.filter(x=>x.id!==it.id);
        log("✓ "+it.name+(it.country?" ["+it.country+" · proxy]":" [global]"));
      }else{
        S.done[it.id]="err";
        const m=(r.data&&(r.data.message||r.data.error))||r.status;
        log("✗ "+it.name+" — "+m);
        toast(it.name+": "+m,"bad");
        if(r.status===401){toast("Token bị từ chối, dừng lại.","bad");break;}
      }
    }catch(e){S.done[it.id]="err";log("✗ "+it.name+" — "+e.message);}
    n++;$("progress").style.width=Math.round(n/items.length*100)+"%";
    render();
    await sleep(900);
  }
  S.busy=false;
  setTimeout(()=>{$("progress").style.width="0%";},1200);
  toast("Xong: "+ok+"/"+items.length+" quest đã nhận",ok?"ok":"bad");
  log("lượt nhận: "+ok+"/"+items.length);
  render();
}

$("btnLogin").onclick=login;
$("tok").addEventListener("keydown",e=>{if(e.key==="Enter")login();});
$("btnReload").onclick=()=>{if(S.ident)load();else toast("Kết nối trước đã.","bad");};
$("search").addEventListener("input",e=>{S.q=e.target.value;render();});
document.querySelectorAll(".fbtn[data-f]").forEach(b=>b.onclick=()=>{
  S.f=b.dataset.f;
  document.querySelectorAll(".fbtn[data-f]").forEach(x=>x.classList.toggle("on",x===b));
  render();
});
$("btnAll").onclick=()=>{if(!S.busy)enrollList(filtered());};
$("list").addEventListener("click",e=>{
  const b=e.target.closest("[data-go]");if(!b||S.busy)return;
  const it=S.items.find(x=>x.id===b.dataset.go);if(it)enrollList([it]);
});
$("btnClear").onclick=()=>{S.logs=[];$("logLines").textContent="Chưa có hoạt động.";};
$("btnSnip").onclick=async()=>{
  try{const t=await (await fetch("/snippet.txt")).text();await navigator.clipboard.writeText(t);
    $("btnSnip").textContent="Đã sao chép ✓";setTimeout(()=>{$("btnSnip").textContent="Sao chép lệnh Console";},1800);
    toast("Đã sao chép lệnh. Dán vào Console Discord.","ok");
  }catch(e){toast("Không sao chép được, mở /snippet.txt để lấy lệnh.","bad");}
};
document.querySelectorAll(".nav button").forEach(b=>b.onclick=()=>{
  document.querySelectorAll(".nav button").forEach(x=>x.classList.toggle("active",x===b));
  const t=b.dataset.tab;
  const target=t==="quests"?$("listPanel"):t==="log"?$("logPanel"):document.querySelector(".hero");
  target.scrollIntoView({behavior:"smooth",block:"start"});
});
render();
