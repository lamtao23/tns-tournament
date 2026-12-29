'use strict';
const MAX_TEAMS=256, MAX_MATCHES=4000;
const isText=(v,max=160)=>typeof v==='string' && v.length<=max;
const validScore=v=>Number.isInteger(v)&&v>=0&&v<=99;
const text=(v,max=160)=>typeof v==='string'?v.slice(0,max):'';
function parseSnapshot(raw){
  if(!raw||typeof raw!=='object')throw Error('Dữ liệu chưa hợp lệ');
  if(raw.schema_version!==1)throw Error('Phiên bản dữ liệu không hỗ trợ');
  const stamp=raw.published_at;
  if(stamp!==null&&(!isText(stamp,48)||!Number.isFinite(Date.parse(stamp))))throw Error('Ngày công bố chưa hợp lệ');
  if(raw.tournament===null)return {published_at:stamp,tournament:null};
  const r=raw.tournament;
  if(!r||typeof r!=='object'||!isText(r.name)||!r.name.trim()||!Array.isArray(r.teams)||!Array.isArray(r.matches)||r.teams.length>MAX_TEAMS||r.matches.length>MAX_MATCHES)throw Error('Dữ liệu giải không hợp lệ');
  const t={id:text(r.id),name:text(r.name),venue:text(r.venue),start:text(r.start,20),end:text(r.end,20),format:text(r.format,50),scoring:text(r.scoring,50),teams:[],matches:[]};
  const ids=new Set();
  for(const a of r.teams){if(!a||!isText(a.id)||!a.id||ids.has(a.id)||!isText(a.name)||!a.name)continue;ids.add(a.id);t.teams.push({id:a.id,name:a.name,group:text(a.group,40)})}
  for(const m of r.matches){
    if(!m||!ids.has(m.home)||!ids.has(m.away)||m.home===m.away)continue;
    const confirmed=m.confirmed===true&&validScore(m.hs)&&validScore(m.as);
    t.matches.push({home:m.home,away:m.away,date:text(m.date,20),time:text(m.time,20),pitch:text(m.pitch),stage:text(m.stage,80),group:text(m.group,40),confirmed,hs:confirmed?m.hs:null,as:confirmed?m.as:null,hp:confirmed&&validScore(m.hp)&&validScore(m.ap)?m.hp:null,ap:confirmed&&validScore(m.hp)&&validScore(m.ap)?m.ap:null});
  }
  return {published_at:stamp,tournament:t};
}
// Same rule, ordering and official-result gate as TNSTM27 app.js standings().
function standings(t){
  const groups=Object.create(null),rows=new Map();
  for(const x of t.teams){const r={id:x.id,name:x.name,p:0,w:0,d:0,l:0,gf:0,ga:0,pts:0};(groups[t.format==='Vòng tròn'?'A':x.group]??=[]).push(r);rows.set(x.id,r)}
  for(const m of t.matches.filter(x=>x.confirmed&&x.stage==='Vòng bảng')){
    const a=rows.get(m.home),b=rows.get(m.away);if(!a||!b)continue;
    a.p++;b.p++;a.gf+=m.hs;a.ga+=m.as;b.gf+=m.as;b.ga+=m.hs;
    if(m.hs>m.as){a.w++;b.l++;a.pts+=3}else if(m.hs<m.as){b.w++;a.l++;b.pts+=3}else{a.d++;b.d++;if(t.scoring==='penalty'&&m.hp!==null&&m.ap!==null){a.pts+=m.hp>m.ap?2:1;b.pts+=m.ap>m.hp?2:1}else{a.pts++;b.pts++}}
  }
  for(const a of Object.values(groups))a.sort((x,y)=>y.pts-x.pts||(y.gf-y.ga)-(x.gf-x.ga)||y.gf-x.gf||x.name.localeCompare(y.name,'vi'));
  return groups;
}
function ordered(list){return [...list].sort((a,b)=>(a.date+' '+a.time).localeCompare(b.date+' '+b.time))}
function displayDate(s){return String(s||'').replace(/^(\d{4})-(\d{2})-(\d{2})$/,'$3/$2/$1')||'Chưa xác định'}
function dateRange(t){return [t.start?displayDate(t.start):'',t.end&&t.end!==t.start?displayDate(t.end):''].filter(Boolean).join(' – ')}
function localTime(s){if(!s)return 'Chưa công bố';return new Intl.DateTimeFormat('vi-VN',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(s))}
if(typeof module!=='undefined')module.exports={parseSnapshot,standings,ordered,displayDate,dateRange};
if(typeof document!=='undefined'){
  const $=id=>document.getElementById(id), make=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=String(txt);return n};
  let snapshot=null,view='fixtures',loading=false,activeDate='';
  const titleMap={fixtures:'Lịch thi đấu',results:'Kết quả đã xác nhận',rank:'Bảng xếp hạng'};
  function empty(msg){$('content').replaceChildren(make('div','empty',msg))}
  function updateDateFilter(matches){
    const filter=$('dateFilter'),dates=[...new Set(matches.map(m=>m.date).filter(Boolean))].sort();filter.replaceChildren(new Option('Tất cả',''));
    for(const d of dates)filter.append(new Option(displayDate(d),d));
    if(dates.includes(activeDate))filter.value=activeDate;else activeDate='';
  }
  function matchCard(m,names){
    const card=make('article','match'),top=make('div','match-top'),meta=[m.time||'Chưa xác định giờ',m.pitch,m.stage,m.group?'Bảng '+m.group:''].filter(Boolean).join(' · ');
    top.append(make('span','',meta),make('span',m.confirmed?'confirmed':'',m.confirmed?'Đã xác nhận':'Chưa xác nhận'));
    const main=make('div','match-main'),score=make('div','score',m.confirmed?m.hs+' – '+m.as:'VS');
    if(m.confirmed&&m.hp!==null&&m.ap!==null)score.append(make('small','',m.hp+' – '+m.ap+' PEN'));
    main.append(make('div','team',names.get(m.home)),score,make('div','team away',names.get(m.away)));
    card.append(top,main);return card;
  }
  function renderMatches(t){
    const names=new Map(t.teams.map(a=>[a.id,a.name]));
    const list=ordered(t.matches.filter(m=>view==='results'?m.confirmed:true));
    updateDateFilter(list);const shown=list.filter(m=>!activeDate||m.date===activeDate);
    if(!shown.length)return empty(view==='results'?'Chưa có kết quả được xác nhận.':'Chưa có lịch thi đấu được công bố.');
    const frag=document.createDocumentFragment();let last=null;
    for(const m of shown){if(m.date!==last){last=m.date;frag.append(make('div','day',displayDate(m.date)))}frag.append(matchCard(m,names))}
    $('content').replaceChildren(frag);
  }
  function renderRank(t){
    const groups=Object.entries(standings(t)).sort(([a],[b])=>a.localeCompare(b,'vi'));
    if(!groups.length)return empty('Chưa có đội bóng hoặc bảng đấu được công bố.');
    const frag=document.createDocumentFragment();
    for(const [group,rows] of groups){
      let section=make('section','rank-group'),wrap=make('div','table-scroll'),table=make('table','rank-table'),head=make('thead'),tr=make('tr'),body=make('tbody');
      section.append(make('h3','',group?'Bảng '+group:'Bảng xếp hạng'));
      wrap.setAttribute('tabindex','0');wrap.setAttribute('aria-label','Bảng '+group+', cuộn ngang khi cần');
      for(const label of ['#','CLB','Tr','T','H','B','BT','BB','HS','Điểm']){const th=make('th','',label);th.scope='col';tr.append(th)}
      head.append(tr);
      rows.forEach((r,i)=>{const line=make('tr');for(const v of [i+1,r.name,r.p,r.w,r.d,r.l,r.gf,r.ga,r.gf-r.ga,r.pts])line.append(make('td','',v));body.append(line)});
      table.append(head,body);wrap.append(table);section.append(wrap);frag.append(section);
    }
    frag.append(make('div','note','Thứ tự: điểm → hiệu số → bàn thắng. Nếu vẫn bằng nhau, áp dụng điều lệ do BTC xác nhận.'));
    $('content').replaceChildren(frag);
  }
  function render(){
    const t=snapshot?.tournament;
    $('title').textContent=t?t.name:'Trung tâm giải đấu';
    $('meta').textContent=t?[dateRange(t),t.venue].filter(Boolean).join(' · ')||'Thông tin sẽ được BTC bổ sung.':'Chờ ban tổ chức công bố dữ liệu.';
    document.title=(t?.name||'Giải đấu')+' • Tây Ninh Sport';
    $('teamCount').textContent=t?t.teams.length:'–';$('matchCount').textContent=t?t.matches.length:'–';$('resultCount').textContent=t?t.matches.filter(x=>x.confirmed).length:'–';
    $('sectionTitle').textContent=titleMap[view];$('panel').setAttribute('aria-labelledby','tab-'+view);$('filterWrap').hidden=view==='rank'||!t;
    if(!t)return empty('Chờ dữ liệu chính thức từ ban tổ chức.');
    if(view==='rank')renderRank(t);else renderMatches(t);
  }
  function selectView(next){view=next;activeDate='';for(const b of document.querySelectorAll('[data-view]')){const selected=b.dataset.view===view;b.setAttribute('aria-selected',String(selected));b.tabIndex=selected?0:-1}render()}
  for(const b of document.querySelectorAll('[data-view]')){
    b.addEventListener('click',()=>selectView(b.dataset.view));
    b.addEventListener('keydown',e=>{const views=['fixtures','results','rank'];let i=views.indexOf(view);
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();i=e.key==='Home'?0:e.key==='End'?2:(i+(e.key==='ArrowRight'?1:2))%3;selectView(views[i]);$('tab-'+views[i]).focus()});
  }
  $('dateFilter').addEventListener('change',e=>{activeDate=e.target.value;render()});
  async function refresh(){
    if(loading)return;loading=true;$('refresh').disabled=true;
    try{
      const u=new URL('data.json',document.baseURI);u.searchParams.set('t',Date.now().toString());
      const res=await fetch(u,{cache:'no-store',credentials:'omit'});if(!res.ok)throw Error('Không tải được dữ liệu');
      const next=parseSnapshot(await res.json());
      const changed=JSON.stringify(next)!==JSON.stringify(snapshot);
      snapshot=next;
      if(changed)render();
      $('status').textContent=next.tournament?'Công bố lần cuối: '+localTime(next.published_at)+' (giờ VN)':'Chưa có giải được công bố';
    }catch(e){$('status').textContent=snapshot?.tournament?'Mất kết nối · Dữ liệu đã tải: '+localTime(snapshot.published_at):'Chưa tải được dữ liệu · Vui lòng thử lại';if(!snapshot)render()}
    finally{loading=false;$('refresh').disabled=false}
  }
  $('refresh').addEventListener('click',refresh);
  selectView('fixtures');refresh();setInterval(refresh,30000);
}
