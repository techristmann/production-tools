/* PCO Stage Plot - main code. Loaded by the small "Stage Plot" bookmark (see stageplot/index.html).
   Works on "Stage Plot AM" and "Stage Plot PM" (Bentonville Stage Plot template) for a Bentonville plan:
   Create   - build both plots from scratch with everyone placed roughly in position
   Update   - add newly scheduled people and remove dropped ones; nobody already on the plot moves,
              and a replacement takes the spot of the person they replaced (same team + position)
   Reorient - evenly re-space the front line and the bottom row, keeping everyone's left-to-right order */
(async()=>{
const ST=1014028,TPL=16286,TZ='America/Chicago',B=location.origin,API=B+'/~api/services/v2/';
const COLORS={BAND:'blue',LEADER:'green',PRODUCTION:'orange','WC TECH':'red'};
const PLOTS=[['Stage Plot AM',h=>h<12],['Stage Plot PM',h=>h>=12]];

/* ---------- panel ---------- */
const old=document.getElementById('__spPanel');if(old)old.remove();
const panel=document.createElement('div');panel.id='__spPanel';
panel.style.cssText='position:fixed;top:16px;right:16px;z-index:2147483647;width:360px;max-height:85vh;overflow:auto;background:#fff;color:#222;border-radius:10px;box-shadow:0 6px 28px rgba(0,0,0,.28);font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;padding:16px 18px';
panel.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b style="font-size:16px">Stage Plot</b><button id="__spX" style="border:0;background:none;font-size:20px;cursor:pointer;color:#666" title="Close">&times;</button></div><div id="__spHead"></div><div id="__spBtns" style="display:flex;flex-direction:column;gap:8px;margin:10px 0"></div><div id="__spLog"></div>';
document.body.appendChild(panel);
panel.querySelector('#__spX').onclick=()=>panel.remove();
const head=panel.querySelector('#__spHead'),btns=panel.querySelector('#__spBtns'),logEl=panel.querySelector('#__spLog');
const say=(t,style)=>{const p=document.createElement('div');p.style.cssText='margin:3px 0;'+(style||'');p.innerHTML=t;logEl.appendChild(p);return p;};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const first=n=>String(n||'').split(' ')[0];

/* ---------- API helpers (run inside your own Planning Center session) ---------- */
const csrf=()=>{const m=document.querySelector('meta[name="csrf-token"]');return m?m.content:'';};
const fix=u=>u.replace(/^https:\/\/api\.planningcenteronline\.com\/services\/v2\//,API);
const req=async(method,path,body)=>{
const r=await fetch(path.startsWith('http')?fix(path):API+path,{method,credentials:'same-origin',headers:{Accept:'application/json','Content-Type':'application/json','X-CSRF-Token':csrf()},body:body?JSON.stringify(body):undefined});
if(!r.ok){let t='';try{t=(await r.text()).slice(0,200);}catch(e){}throw new Error('Planning Center answered '+r.status+' ('+method+' '+path.split('?')[0].replace(API,'')+') '+t);}
if(r.status===204)return null;try{return await r.json();}catch(e){return null;}};
const all=async path=>{let url=API+path;const data=[],inc=[];while(url){const r=await req('GET',url);data.push(...r.data);inc.push(...(r.included||[]));url=r.links&&r.links.next?fix(r.links.next):null;}return{data,included:inc};};
const batch=async(items,fn)=>{for(let i=0;i<items.length;i+=4)await Promise.all(items.slice(i,i+4).map(fn));};

/* ---------- positions (Bentonville Stage Plot is 1000 x 515; x,y = tag's top-left) ---------- */
const isVox=p=>/vocal|voice|singer|bgv|choir/i.test(p.pos);
const isDrums=p=>/^drum/i.test(p.pos);
const isKeys=p=>/key|piano|synth|organ|aux/i.test(p.pos);
const isGuitar=p=>/acoustic|electric|guitar/i.test(p.pos);
const DRUMS=[476,118],BASS=[325,138];
const SLOTS={R1:[630,145],R2:[770,200],L1:[180,200],L2:[70,225],R3:[620,265],L3:[330,260],C2:[476,240],L4:[60,300],R4:[860,280]};
const ORDER=['R1','R2','L1','L2','R3','L3','C2','L4','R4'];
const PREF=p=>{const s=p.pos;
if(isKeys(p))return['R1','R2','R3','C2'];
/* 1 on audience left / stage right (plot left), 2 on stage left, to match the console layout */
if(/electric 1|electric$/i.test(s))return['L1','L2','R2'];
if(/electric/i.test(s))return['R2','R1','L1'];
if(/acoustic|guitar/i.test(s))return['L1','L2','L3'];
if(/violin|viola|cello|fiddle|string/i.test(s))return['L1','L2','L3'];
if(/cajon|perc|drum|bass/i.test(s))return['R3','L3','C2'];
return[];};
const rank=(list,pos)=>{for(let i=0;i<list.length;i++)if(list[i].test(pos))return i;return list.length;};
const BACKR=[/^drum/i,/bass/i,/key|piano|synth|organ/i,/electric 1/i,/electric/i,/acoustic/i];
const LEADR=[/teach/i,/host/i,/point/i];
const TECHR=[/engineer/i,/audio 1/i,/audio 2/i,/audio/i,/graphic|gfx|propres/i,/light/i,/livestream$/i,/livestream/i];
const Y=477,STEP=72,LSTEP=74,VOXY=338,INSTY=358,SOLOY=340;
const frontXs=n=>{const L=n<=2?330:n<=4?270:n<=6?220:160,R=n<=2?610:n<=4?670:n<=6?730:790;return Array.from({length:n},(_,i)=>n===1?470:L+(R-L)*i/(n-1));};
const isCoord=p=>p.team==='PRODUCTION'&&/coord/i.test(p.pos);
const bottomXs=(leaders,coords,tech)=>{
const lx=leaders.map((_,i)=>i*LSTEP);
const cx=coords.map((_,i)=>470-(coords.length-1)*STEP/2+i*STEP);
const coordEnd=coords.length?470+(coords.length-1)*STEP/2+80:leaders.length*LSTEP;
const ts=tech.length>1?Math.min(STEP,(922-coordEnd)/(tech.length-1)):STEP;
const tx=tech.map((_,i)=>922-(tech.length-1-i)*ts);
return{lx,cx,tx};};

/* front line seating rules. The plot is drawn from the audience: stage right = plot LEFT,
   stage left = plot RIGHT.
   - singers belong on the front line. A singer who plays an instrument brings it to the front.
     The only time a singer goes to the back is when they also play, don't lead anything, and the
     front line is already full (6). Then they sing from their instrument in the backline.
   - front-line instrumentalists stand on the ends, never center: keys on the stage left end
     (its loom comes from the stage left wing), acoustic on the stage right end, anything else
     on whichever end is left
   - the singer who leads the most songs stands center (the worship arts point person wins a tie);
     everyone else alternates men and women wherever possible, and the more songs someone leads,
     the closer to center they stand */
const FRONT_MAX=6;
const endOrder=(n,rightFirst)=>{const o=[];for(let i=0;i<Math.ceil(n/2);i++){const l=i,r=n-1-i;(rightFirst?[r,l]:[l,r]).forEach(x=>{if(!o.includes(x))o.push(x);});}return o;};
function seatFrontLine(entries,info){
const n=entries.length;if(!n)return[];
const songs=e=>info.songs[e.vox[0].personId]||0;
const sex=e=>info.gender[e.vox[0].personId]||'';
const seat=new Array(n);
/* instrumentalists to the ends */
const claim=(e,order)=>{const i=order.find(i=>!seat[i]);seat[i]=e;};
const insts=entries.filter(e=>e.inst);
/* index 0 = plot left = stage right; index n-1 = plot right = stage left */
insts.filter(e=>isKeys(e.inst)).forEach(e=>claim(e,endOrder(n,true)));
insts.filter(e=>/acoustic/i.test(e.inst.pos)).forEach(e=>claim(e,endOrder(n,false)));
insts.filter(e=>!isKeys(e.inst)&&!/acoustic/i.test(e.inst.pos)).forEach(e=>claim(e,endOrder(n,true)));
/* singers fill what's left, center out */
/* ties on songs led go to the worship arts point person */
const pt=e=>info.point&&info.point.has(e.vox[0].personId)?1:0;
const ranked=entries.filter(e=>!e.inst).map((e,i)=>({e,i})).sort((a,b)=>songs(b.e)-songs(a.e)||pt(b.e)-pt(a.e)||a.i-b.i).map(x=>x.e);
if(!ranked.length)return seat;
const mid=(n-1)/2;
const free=Array.from({length:n},(_,i)=>i).filter(i=>!seat[i]).sort((a,b)=>Math.abs(a-mid)-Math.abs(b-mid)||a-b);
/* the top song leader (point person on a tie) always takes the center spot */
const fill=lead=>{const other=lead==='M'?'F':'M';const need=i=>(i-free[0])%2===0?lead:other;
const out=seat.slice(),left=ranked.slice(1);out[free[0]]=ranked[0];
free.slice(1).forEach(i=>{let k=left.findIndex(e=>sex(e)===need(i)||!sex(e));if(k<0)k=0;out[i]=left.splice(k,1)[0];});return out;};
const score=line=>line.reduce((c,e,i)=>c+(i&&sex(e)&&sex(line[i-1])?(sex(e)!==sex(line[i-1])?2:-1):0),0);
const a=fill('M'),b=fill('F');
const sa=score(a),sb=score(b);
if(sa!==sb)return sa>sb?a:b;
return sex(ranked[0])==='F'?b:a;}

/* full layout for Create */
function layout(people,info){
const out=[];const put=(p,x,y)=>out.push({p,x:Math.round(x),y:Math.round(y)});
const band=people.filter(p=>p.team==='BAND');
const singerIds=new Set(band.filter(isVox).map(p=>p.personId));
const used=new Set();let drumsDone=false,bassDone=false;
const back=[],front=[],bySinger={};
band.filter(isVox).forEach(p=>{(bySinger[p.personId]=bySinger[p.personId]||{vox:[],inst:null}).vox.push(p);});
band.filter(p=>!isVox(p)).forEach(p=>{
const leads=info&&info.songs&&info.songs[p.personId]>0;
if(singerIds.has(p.personId)&&!isDrums(p)&&!bySinger[p.personId].inst){bySinger[p.personId].inst=p;bySinger[p.personId].optional=!leads;return;}
back.push(p);});
/* front line full (more than 6), or a 6-person front over a backline of 2 or fewer: singers who
   play and don't lead sing from the backline instead, last ones first */
const drumSingers=new Set(back.filter(isDrums).map(p=>p.personId));
let F=Object.keys(bySinger).filter(id=>!drumSingers.has(id)).length;
Object.values(bySinger).filter(e=>e.optional&&!drumSingers.has(e.vox[0].personId)).reverse().forEach(e=>{
if(F>FRONT_MAX||(F>=FRONT_MAX&&back.length<=2)){back.push(e.inst);e.inst=null;F--;}});
Object.values(bySinger).forEach(e=>front.push(e));
back.sort((a,b)=>rank(BACKR,a.pos)-rank(BACKR,b.pos));
back.forEach(p=>{
let xy;
if(isDrums(p)&&!drumsDone){drumsDone=true;xy=DRUMS;}
else if(/^bass/i.test(p.pos)&&!bassDone){bassDone=true;xy=BASS;}
else{const k=PREF(p).concat(ORDER).find(k=>!used.has(k));if(k){used.add(k);xy=SLOTS[k];}else xy=[396+(out.length%5)*40,280];}
put(p,xy[0],xy[1]);
/* a singer playing in the backline sings from their instrument */
const e=bySinger[p.personId];if(e&&!e.inst&&front.includes(e)){e.vox.forEach((v,i)=>put(v,xy[0],xy[1]-20*(i+1)));front.splice(front.indexOf(e),1);}});
const line=seatFrontLine(front,info||{songs:{},gender:{}});
const xs=frontXs(line.length);
line.forEach((e,i)=>{if(e.inst){e.vox.forEach((v,j)=>put(v,xs[i],VOXY-20*j));put(e.inst,xs[i],INSTY);}else e.vox.forEach((v,j)=>put(v,xs[i],SOLOY-20*j));});
/* numbered guitars: 1 sits audience left / stage right of 2 (the console is laid out from the
   audience). Swap people within the backline or within the front line so the numbers run left to right. */
const num=p=>{const m=String(p.pos).match(/(\d+)/);return m?+m[1]:1;};
const zone=y=>y<VOXY-60?'back':'front';
['electric','acoustic'].forEach(fam=>{
const tags=out.filter(o=>o.p.team==='BAND'&&!isVox(o.p)&&new RegExp(fam,'i').test(o.p.pos));
['back','front'].forEach(z=>{
const g=tags.filter(o=>zone(o.y)===z);if(g.length<2)return;
const spots=g.map(o=>({x:o.x,y:o.y})).sort((a,b)=>a.x-b.x);
const moves=g.slice().sort((a,b)=>num(a.p)-num(b.p)).map((o,i)=>({o,dx:spots[i].x-o.x,dy:spots[i].y-o.y}));
moves.forEach(({o,dx,dy})=>{if(!dx&&!dy)return;
/* the instrument and that person's vocal tags stacked on it move together */
out.filter(q=>q.p.team==='BAND'&&q.p.personId===o.p.personId&&(q===o||(isVox(q.p)&&q.x===o.x))).forEach(q=>{q.x+=dx;q.y+=dy;});});});});
const leaders=people.filter(p=>p.team==='LEADER').sort((a,b)=>rank(LEADR,a.pos)-rank(LEADR,b.pos));
const coords=people.filter(isCoord);
const tech=people.filter(p=>p.team==='WC TECH').sort((a,b)=>rank(TECHR,a.pos)-rank(TECHR,b.pos));
const{lx,cx,tx}=bottomXs(leaders,coords,tech);
leaders.forEach((p,i)=>put(p,lx[i],Y));coords.forEach((p,i)=>put(p,cx[i],Y));tech.forEach((p,i)=>put(p,tx[i],Y));
return out;}

try{
/* ---------- plan + schedule ---------- */
let pid;
const m=location.pathname.match(/\/plans\/(\d+)/);
if(m)pid=m[1];
else{const p=(await req('GET','service_types/'+ST+'/plans?filter=future&per_page=1&fields[Plan]=dates')).data[0];if(!p)throw new Error('No upcoming Bentonville plan found.');pid=p.id;}
let plan;
try{plan=(await req('GET','service_types/'+ST+'/plans/'+pid+'?fields[Plan]=dates,title')).data.attributes;}
catch(e){throw new Error('This plan isn\'t in Bentonville Worship Gatherings. Open a Bentonville plan and click the bookmark again.');}
head.innerHTML='<b>'+esc(plan.dates)+'</b>'+(plan.title?'<br><span style="color:#666">'+esc(plan.title)+'</span>':'');
const status=say('Reading the schedule...','color:#666');

let hourOf,sched,jobsAll;
const readSchedule=async()=>{
const [times,members,stages,items]=await Promise.all([
all('service_types/'+ST+'/plans/'+pid+'/plan_times?per_page=100'),
all('service_types/'+ST+'/plans/'+pid+'/team_members?per_page=100&include=team'),
all('service_types/'+ST+'/plans/'+pid+'/stages?per_page=100&fields[Stage]=name'),
all('service_types/'+ST+'/plans/'+pid+'/items?per_page=100&include=item_assignments,item_times')]);
hourOf={};
times.data.forEach(t=>{if(t.attributes.time_type==='service'&&t.attributes.starts_at)hourOf[t.id]=+new Date(t.attributes.starts_at).toLocaleString('en-US',{timeZone:TZ,hour:'numeric',hour12:false}).replace(/\D/g,'')%24;});
const teamName={};members.included.filter(x=>x.type==='Team').forEach(t=>{teamName[t.id]=t.attributes.name.trim().toUpperCase();});
sched={};
members.data.filter(d=>d.attributes.status!=='D').forEach(d=>{sched[d.id]={
ppid:d.id,team:teamName[d.relationships.team.data&&d.relationships.team.data.id]||'',pos:d.attributes.team_position_name||'',name:d.attributes.name||'',
personId:d.relationships.person.data?d.relationships.person.data.id:d.id,
hours:((d.relationships.service_times&&d.relationships.service_times.data)||[]).map(x=>hourOf[x.id]).filter(h=>h!==undefined)};});
/* songs each person leads (item assignments), only counting songs in that plot's services */
const inc={};items.included.forEach(x=>{inc[x.type+x.id]=x;});
const songs=items.data.filter(it=>it.attributes.item_type==='song').map(it=>{
const ex={};((it.relationships.item_times||{}).data||[]).forEach(r=>{const t=inc['ItemTime'+r.id];const pt=t&&t.relationships.plan_time&&t.relationships.plan_time.data;if(pt)ex[pt.id]=!!t.attributes.exclude;});
const who=((it.relationships.item_assignments||{}).data||[]).map(r=>{const a=inc['ItemAssignment'+r.id];return a&&a.relationships.assignable&&a.relationships.assignable.data&&a.relationships.assignable.data.id;}).filter(Boolean);
return{ex,who};});
const songCount=test=>{const ts=Object.keys(hourOf).filter(id=>test(hourOf[id]));const c={};
songs.forEach(sg=>{if(ts.length&&ts.every(id=>sg.ex[id]===true))return;sg.who.forEach(w=>{c[w]=(c[w]||0)+1;});});return c;};
const relevant=Object.values(sched).filter(p=>COLORS[p.team]&&(p.team!=='PRODUCTION'||isCoord(p)));
jobsAll=PLOTS.filter(([,test])=>Object.values(hourOf).some(test)).map(([name,test])=>{
const inService=p=>!p.hours.length||p.hours.some(test);
return{name,test,inService,songs:songCount(test),people:relevant.filter(inService),existing:stages.data.filter(s=>s.attributes.name.trim().toLowerCase()===name.toLowerCase())};});};

/* ---------- singers' gender, for alternating the front line ---------- */
/* order: your earlier answer in this panel, then Planning Center, then the first name, then ask you */
const genderOf={};
const MEN=new Set('aaron adam adrian aidan alan albert alexander andre andrew andy anthony austin ben benjamin bill billy bob bobby brad bradley brandon brendan brent brett brian bruce bryan bryce caleb carl carlos carson chad charles chase christian christopher clayton cody colby cole colin colton connor craig curtis dakota dale dalton damon dan daniel danny darren dave david dean derek dillon dominic don donald doug douglas dustin dylan ed eddie edward eli elijah eric ethan evan frank gabe gabriel garrett gary gavin george grant greg gregory hank harrison henry hunter ian isaac isaiah jack jackson jacob jaden jake james jared jarrell jason javier jay jeff jeffrey jeremiah jeremy jerry jim jimmy joe joel john johnny jon jonah jonathan jose josh joshua juan julian justin kaleb keith ken kenneth kevin kyle lance landon larry leo levi liam logan lucas luis luke marcus mark martin mason matt matthew max micah michael miguel mike mitch mitchell nate nathan nathaniel neil nicholas nick noah nolan oliver owen patrick paul peter phil philip preston randy ray raymond ricardo richard rick ricky rob robert roger ron ronald ross russell ryan samuel scott sean seth shane shawn silas spencer stephen steve steven stuart tanner ted thomas tim timothy toby todd tom tommy tony travis trent trevor tristan troy ty tyler victor vincent wade walker walter wayne wes wesley will william wyatt zach zachary zack tevo'.split(' '));
const WOMEN=new Set('abby abigail addison adriana alexa alexis alice alicia allie allison alyssa amanda amber amy ana andrea angela angie anna anne annie april ashley audrey autumn ava bailey becca becky bella beth bethany brenda brianna bridget brittany brooke brooklyn caitlin callie camila candace cara carly carmen carol caroline carrie cassie catherine chelsea cheryl chloe christina christine cindy claire clara courtney crystal cynthia daisy danielle deanna debbie deborah denise diana diane donna eden elena elise eliza elizabeth ella ellie emily emma erica erin esther eva eve faith gabby gabriella gina grace gracie hailey haley hallie hannah hayley heather heidi holly hope isabel isabella jackie jacqueline jade jane janet jasmine jenna jennifer jenny jessica jill joanna jocelyn josie joy joyce judy julia julie kaitlyn kara karen kate katelyn katherine kathryn kathy katie kayla kaylee kelsey kendra kim kimberly kristen kristin kylie lacey laura lauren leah lily linda lindsay lindsey lisa liz lori lucy lydia lyndsey mackenzie maddie madeline madison maggie mallory mandy maria mariah marie marissa mary maya meagan megan meghan melanie melissa mia michelle mikayla miranda molly monica nancy naomi natalie nicole nina olivia paige pam pamela patricia paula rachel rebecca reagan renee rhonda ruth sabrina sadie samantha sara sarah savannah sharon shelby sierra sophia sophie stacy stephanie summer susan tara teresa tiffany tina valerie vanessa victoria whitney zoe'.split(' '));
const GKEY='__spGender';
const saved=()=>{try{return JSON.parse(localStorage.getItem(GKEY)||'{}');}catch(e){return{};}};
const remember=(id,g)=>{try{const o=saved();o[id]=g;localStorage.setItem(GKEY,JSON.stringify(o));}catch(e){}};
const normG=g=>{g=String(g||'').trim().toUpperCase();return g[0]==='M'?'M':g[0]==='F'||g[0]==='W'?'F':'';};
const byName=n=>{const f=String(n||'').trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z]/g,'');return MEN.has(f)?'M':WOMEN.has(f)?'F':'';};
const askGenders=people=>new Promise(res=>{
const box=say('<b>Who\'s a man and who\'s a woman?</b><br><span style="color:#666;font-size:12.5px">Used to alternate the front line. I couldn\'t tell from these names, and I\'ll remember your answer.</span>','margin:10px 0;padding:10px;border:1px solid #e0a24a;border-radius:7px;background:#fff8ec');
const left=new Set(people.map(p=>p.personId));
const bs='margin-left:6px;padding:3px 10px;border-radius:5px;border:1px solid #c9d2d8;background:#fff;cursor:pointer;font:inherit;font-size:13px';
people.forEach(p=>{const row=document.createElement('div');row.style.cssText='margin-top:6px;display:flex;align-items:center';
row.innerHTML='<span style="flex:1">'+esc(p.name)+'</span>';
[['M','Man'],['F','Woman'],['','Skip']].forEach(([g,l])=>{const b=document.createElement('button');b.textContent=l;b.style.cssText=bs;
b.onclick=()=>{genderOf[p.personId]=g;if(g)remember(p.personId,g);row.innerHTML='<span style="color:#666">'+esc(p.name)+': '+(g?l.toLowerCase():'skipped')+'</span>';left.delete(p.personId);if(!left.size)res();};row.appendChild(b);});
box.appendChild(row);});});
const loadGenders=async people=>{
const mine=saved(),ask=[],seen=new Set();
await batch(people.filter(p=>!(p.personId in genderOf)&&!seen.has(p.personId)&&seen.add(p.personId)),async p=>{
const id=p.personId;let g=mine[id]||'';
if(!g){try{const r=await req('GET','people/'+id);g=normG(r.data.attributes.gender);}catch(e){}}
if(!g)g=byName(p.name);
if(g)genderOf[id]=g;else ask.push(p);});
if(ask.length){const st=status.textContent;status.textContent='Waiting on you below...';await askGenders(ask);status.textContent=st;}};

/* ---------- read a plot's current tags ---------- */
const loadTags=async sid=>{
const t=await (await fetch(B+'/plans/'+pid+'/stages/'+sid+'/edit',{credentials:'same-origin'})).text();
/* Planning Center has used two markups for the editor's data; accept either */
const doc=new DOMParser().parseFromString(t,'text/html');
const el=doc.querySelector('[data-tapestry-react-component-name="Components.Plans.StageContainer"]')||doc.querySelector('[data-react-class="Components.Plans.StageContainer"]');
const raw=el&&(el.getAttribute('data-tapestry-react-component-props')||el.getAttribute('data-react-props'));
if(!raw)throw new Error('Could not read the stage plot from Planning Center.');
const p=JSON.parse(raw);
const tn={};(p.teams||[]).forEach(t=>{tn[t.id]=String(t.name).trim().toUpperCase();});
return p.stage.stage_members.map(mm=>{const pp=mm.plan_person;const ppid=mm.plan_person_id?String(mm.plan_person_id):null;const s=ppid&&sched[ppid];
return{id:mm.id,x:mm.x,y:mm.y,ppid,team:s?s.team:(pp?tn[pp.team_id]||'':''),pos:s?s.pos:(pp&&pp.position)||'',personId:s?s.personId:null,
name:s?s.name:(pp&&pp.person?pp.person.first_name+' '+(pp.person.last_name||''):'(removed person)')};});};
const addTag=(sid,p,x,y)=>req('POST','service_types/'+ST+'/plans/'+pid+'/stages/'+sid+'/stage_members',{fields:{StageMember:[]},data:{attributes:{x:Math.round(x),y:Math.round(y),color:COLORS[p.team]||'blue',size:'1.0',variant:'name_small'},relationships:{plan_person:{data:{id:String(p.ppid)}}}}});
const moveTag=(sid,id,x,y)=>req('PATCH','service_types/'+ST+'/plans/'+pid+'/stages/'+sid+'/stage_members/'+id,{fields:{StageMember:[]},data:{attributes:{x:Math.round(x),y:Math.round(y)}}});
const delTag=(sid,id)=>req('DELETE','service_types/'+ST+'/plans/'+pid+'/stages/'+sid+'/stage_members/'+id);
const link=(job,sid)=>'<a href="'+B+'/plans/'+pid+'/stages/'+sid+'/edit" target="_blank" style="color:#2a7a3b;font-weight:600">'+esc(job.name)+'</a>';
const list=a=>a.map(esc).join(', ');

/* ---------- CREATE ---------- */
const createPlot=async job=>{
const created=await req('POST','service_types/'+ST+'/plans/'+pid+'/stages',{data:{type:'Stage',attributes:{name:job.name},relationships:{stage_template:{data:{type:'StageTemplate',id:String(TPL)}}}}});
const sid=created.data.id;
if((created.data.attributes||{}).name!==job.name)await req('PATCH','service_types/'+ST+'/plans/'+pid+'/stages/'+sid,{data:{type:'Stage',attributes:{name:job.name}}});
const vox=job.people.filter(p=>p.team==='BAND'&&isVox(p));
await loadGenders(vox);
/* worship arts point person: anyone scheduled in a position with "point" in its name for this plot's services */
const point=new Set(job.people.filter(p=>/point/i.test(p.pos)).map(p=>p.personId));
const spots=layout(job.people,{songs:job.songs,gender:genderOf,point});
let done=0;const fails=[];
await batch(spots,async s=>{try{await addTag(sid,s.p,s.x,s.y);done++;}catch(e){fails.push(s.p.name);}});
return{sid,done,fails};};
const doCreate=async()=>{
const jobs=jobsAll.filter(j=>j.people.length);
if(!jobs.length)throw new Error('Nobody from Band, Leader, Production Coordinator or WC Tech is scheduled on this plan yet.');
const dup=jobs.filter(j=>j.existing.length);
if(dup.length&&!confirm('This plan already has '+dup.map(j=>'"'+j.name+'"').join(' and ')+'.\n\nCreate starts over: '+(dup.length>1?'they':'it')+' will be replaced and every hand adjustment lost.\n\nTo keep your adjustments, cancel and use Update instead.'))return say('Create cancelled. Nothing was changed.','color:#666');
for(const job of jobs){
status.textContent='Creating '+job.name+'...';
for(const s of job.existing)await req('DELETE','service_types/'+ST+'/plans/'+pid+'/stages/'+s.id);
const r=await createPlot(job);
say('&#10003; '+link(job,r.sid)+' created: '+r.done+' tags'+(r.fails.length?'<br><span style="color:#a00">Couldn\'t place: '+list(r.fails)+'</span>':''));}};

/* ---------- UPDATE ---------- */
const doUpdate=async()=>{
let any=false;
for(const job of jobsAll){
status.textContent='Updating '+job.name+'...';
if(!job.existing.length){
if(!job.people.length)continue;
const r=await createPlot(job);any=true;
say('&#10003; '+link(job,r.sid)+' didn\'t exist yet, so it was created: '+r.done+' tags');continue;}
const sid=job.existing[0].id;
const tags=await loadTags(sid);
const removed=tags.filter(t=>!t.ppid||!sched[t.ppid]||!job.inService(sched[t.ppid]));
const kept=tags.filter(t=>!removed.includes(t));
const keptIds=new Set(kept.map(t=>t.ppid));
const adds=job.people.filter(p=>!keptIds.has(p.ppid));
const placed=kept.map(t=>({x:t.x,y:t.y,t}));
const free=(x,y)=>!placed.some(q=>Math.abs(q.x-x)<60&&Math.abs(q.y-y)<16);
const todo=[];const notes=[];
const place=(p,x,y,note)=>{todo.push({p,x,y});placed.push({x,y,t:p});if(note)notes.push(note);};
/* 1. replacements take the old spot (same team + position) */
const freed=[...removed];
const rest=[];
adds.forEach(a=>{const i=freed.findIndex(r=>r.team===a.team&&r.pos.toLowerCase()===a.pos.toLowerCase());
if(i>=0){const r=freed.splice(i,1)[0];place(a,r.x,r.y,first(a.name)+' took '+first(r.name)+'\'s '+a.pos+' spot');}else rest.push(a);});
/* 2. everyone else, grouped by person */
const byPerson={};rest.forEach(a=>{(byPerson[a.personId]=byPerson[a.personId]||[]).push(a);});
const tagOf=(pid2,pred)=>placed.find(q=>q.t.personId===pid2&&q.t.team==='BAND'&&pred(q.t));
const frontFree=()=>{for(const x of [470,400,540,330,610,270,670,220,730,160,790])if(free(x,SOLOY)&&free(x,INSTY))return x;return 470;};
const backFree=p=>{
if(isDrums(p)&&free(...DRUMS))return DRUMS;
if(/^bass/i.test(p.pos)&&free(...BASS))return BASS;
for(const k of PREF(p).concat(ORDER))if(free(...SLOTS[k]))return SLOTS[k];
return[396,290];};
Object.values(byPerson).forEach(group=>{
const band=group.filter(p=>p.team==='BAND');
const vox=band.filter(isVox),inst=band.filter(p=>!isVox(p));
/* band: stack with the same person's existing tag if they already have one */
vox.slice().forEach(v=>{const t=tagOf(v.personId,x=>!isVox(x));if(t){place(v,t.x,t.y-20);vox.splice(vox.indexOf(v),1);}});
inst.slice().forEach(n=>{const t=tagOf(n.personId,isVox);if(t&&!isDrums(n)){place(n,t.x,t.y+20);inst.splice(inst.indexOf(n),1);}});
const leads=vox.length&&job.songs[vox[0].personId]>0;
/* how many people already stand on the front line */
const frontNow=new Set(placed.filter(q=>q.t.team==='BAND'&&q.y>=VOXY-60&&q.y<=INSTY+5).map(q=>q.t.personId||q.t.ppid)).size;
const backNow=placed.filter(q=>q.t.team==='BAND'&&q.y<VOXY-60&&!isVox(q.t)).length;
if(vox.length&&!leads&&inst.some(n=>!isDrums(n))&&(frontNow>=FRONT_MAX||(frontNow+1>=FRONT_MAX&&backNow<=2))){
/* front line full and not leading: sing from the instrument in the backline */
const n=inst.sort((a,b)=>rank(BACKR,a.pos)-rank(BACKR,b.pos)).shift();const xy=backFree(n);place(n,xy[0],xy[1]);
vox.forEach((v,j)=>place(v,xy[0],xy[1]-20*(j+1)));notes.push(first(vox[0].name)+' sings from '+n.pos);vox.length=0;}
if(vox.length){
const pair=inst.find(n=>!isDrums(n));
/* plot right = stage left (keys), plot left = stage right (acoustic) */
const ends=pair?(isKeys(pair)?[790,730,160,220]:/acoustic/i.test(pair.pos)?[160,220,790,730]:[790,160,730,220]):null;
const x=ends?(ends.find(x=>free(x,VOXY)&&free(x,INSTY))||frontFree()):frontFree();
if(pair){vox.forEach((v,j)=>place(v,x,VOXY-20*j));place(pair,x,INSTY);inst.splice(inst.indexOf(pair),1);}
else vox.forEach((v,j)=>place(v,x,SOLOY-20*j));
notes.push(first(vox[0].name)+' added to the front line');}
inst.sort((a,b)=>rank(BACKR,a.pos)-rank(BACKR,b.pos)).forEach(n=>{const xy=backFree(n);place(n,xy[0],xy[1]);});
/* bottom row */
group.filter(p=>p.team!=='BAND').forEach(p=>{
let cands;
if(p.team==='LEADER')cands=Array.from({length:8},(_,i)=>[i*LSTEP,Y]);
else if(isCoord(p))cands=[470,398,542,326,614].map(x=>[x,Y]);
else cands=Array.from({length:8},(_,i)=>[922-i*STEP,Y]);
const c=cands.find(c=>free(c[0],c[1]))||cands[0];place(p,c[0],c[1]);});});
/* apply */
const fails=[];
await batch(removed,async r=>{try{await delTag(sid,r.id);}catch(e){fails.push('remove '+r.name);}});
await batch(todo,async s=>{try{await addTag(sid,s.p,s.x,s.y);}catch(e){fails.push('add '+s.p.name);}});
if(removed.length||todo.length)any=true;
const addedNames=todo.map(s=>first(s.p.name)+' ('+s.p.pos+')');
const removedNames=removed.map(r=>first(r.name)+(r.pos?' ('+r.pos+')':''));
say('&#10003; '+link(job,sid)+': '+(removed.length||todo.length?'':'already up to date')+
(todo.length?'<br>Added: '+list(addedNames):'')+(removed.length?'<br>Removed: '+list(removedNames):'')+
(notes.length?'<br><span style="color:#666">'+list(notes)+'</span>':'')+
(fails.length?'<br><span style="color:#a00">Problems: '+list(fails)+'</span>':''));}
if(any)say('Nobody who was already on a plot was moved. Use Reorient if the spacing needs evening out.','color:#666');};

/* ---------- REORIENT ---------- */
const doReorient=async()=>{
for(const job of jobsAll){
if(!job.existing.length)continue;
status.textContent='Reorienting '+job.name+'...';
const sid=job.existing[0].id;
const tags=await loadTags(sid);
const moves=[];
const mv=(t,x,y)=>{x=Math.round(x);y=Math.round(y);if(t.x!==x||t.y!==y)moves.push({t,x,y});};
/* front line: each singer (not the drummer) with any instrument they play, in current left-to-right order */
const band=tags.filter(t=>t.team==='BAND');
const drummers=new Set(band.filter(isDrums).map(t=>t.personId));
const groups={};
band.filter(t=>isVox(t)&&t.personId&&!drummers.has(t.personId)).forEach(t=>{(groups[t.personId]=groups[t.personId]||{vox:[],inst:null}).vox.push(t);});
band.filter(t=>!isVox(t)&&!isDrums(t)&&groups[t.personId]).forEach(t=>{if(!groups[t.personId].inst)groups[t.personId].inst=t;});
const line=Object.values(groups).sort((a,b)=>Math.min(...a.vox.map(v=>v.x))-Math.min(...b.vox.map(v=>v.x)));
const xs=frontXs(line.length);
line.forEach((g,i)=>{g.vox.sort((a,b)=>b.y-a.y);
if(g.inst){g.vox.forEach((v,j)=>mv(v,xs[i],VOXY-20*j));mv(g.inst,xs[i],INSTY);}
else g.vox.forEach((v,j)=>mv(v,xs[i],SOLOY-20*j));});
/* bottom row: leaders left, coordinator center, tech right, in current order */
const byX=(a,b)=>a.x-b.x;
const leaders=tags.filter(t=>t.team==='LEADER').sort(byX);
const coords=tags.filter(isCoord).sort(byX);
const tech=tags.filter(t=>t.team==='WC TECH').sort(byX);
const{lx,cx,tx}=bottomXs(leaders,coords,tech);
leaders.forEach((t,i)=>mv(t,lx[i],Y));coords.forEach((t,i)=>mv(t,cx[i],Y));tech.forEach((t,i)=>mv(t,tx[i],Y));
const fails=[];
await batch(moves,async s=>{try{await moveTag(sid,s.t.id,s.x,s.y);}catch(e){fails.push(s.t.name);}});
say('&#10003; '+link(job,sid)+': '+(moves.length?'evened out '+line.length+' on the front line and '+(leaders.length+coords.length+tech.length)+' on the bottom row':'already evenly spaced')+
(fails.length?'<br><span style="color:#a00">Couldn\'t move: '+list(fails)+'</span>':''));}};

/* ---------- buttons ---------- */
await readSchedule();
const has=jobsAll.some(j=>j.existing.length);
status.textContent=jobsAll.map(j=>j.name+': '+(j.existing.length?'on the plan':'not created yet')).join(' · ');
const actions=[
['create','Create','Build both plots from scratch.'+(has?' Replaces the existing plots and any hand adjustments.':''),!has],
['update','Update','Add newly scheduled people and remove dropped ones. Nobody already placed moves.',has],
['reorient','Reorient','Evenly re-space the front line and bottom row, keeping everyone\'s order.',false]];
let busy=false;
const run=async(key,fn)=>{
if(busy)return;busy=true;btns.querySelectorAll('button').forEach(b=>b.disabled=true);
try{await readSchedule();await fn();status.textContent='Done. Click a plot name to fine-tune it, or reload the page to see it in Files.';}
catch(e){say('Something went wrong: '+esc(e.message),'color:#a00');}
busy=false;btns.querySelectorAll('button').forEach(b=>b.disabled=false);
const nowHas=jobsAll.some(j=>j.existing.length);btns.querySelector('[data-k="reorient"]').disabled=!nowHas;
if(!document.getElementById('__spReload')){const r=document.createElement('button');r.id='__spReload';r.textContent='Reload this page';r.style.cssText='margin-top:10px;padding:6px 14px;font-size:14px;cursor:pointer';r.onclick=()=>location.reload();panel.appendChild(r);}};
const fns={create:doCreate,update:doUpdate,reorient:doReorient};
actions.forEach(([k,label,desc,primary])=>{
const b=document.createElement('button');b.dataset.k=k;
b.style.cssText='text-align:left;padding:8px 12px;border-radius:7px;cursor:pointer;font:inherit;border:1px solid '+(primary?'#1f6f8b':'#c9d2d8')+';background:'+(primary?'#1f6f8b':'#f6f7f8')+';color:'+(primary?'#fff':'#1b2329');
b.innerHTML='<b>'+label+'</b><br><span style="font-size:12.5px;opacity:.85">'+esc(desc)+'</span>';
if(k==='reorient'&&!has)b.disabled=true;
b.onclick=()=>run(k,fns[k]);btns.appendChild(b);});
/* test hook: window.__spAuto='create'|'update'|'reorient' runs that action right away */
if(window.__spAuto&&fns[window.__spAuto]){const k=window.__spAuto;window.__spAuto=null;await run(k,fns[k]);}
}catch(e){say('Something went wrong: '+esc(e.message),'color:#a00');}
})();
