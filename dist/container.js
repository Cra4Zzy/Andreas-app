'use strict';
(() => {
const B=globalThis.ABBATE_BACKEND, shell=document.querySelector('#shell'), dialog=document.querySelector('dialog'), toast=document.querySelector('#toast');
const tables=['clients','assets','orders','templates','inspections','reports','repairs','attachments'];
const labels={home:'Prüfplan',due:'Prüffristen',assets:'Containerbestand',clients:'Kunden & Standorte',orders:'Prüfaufträge',inspections:'Prüfungen',defects:'Mängel & Nachprüfungen',reports:'Prüfberichte',templates:'Prüfvorlagen'};
const titles={clients:'Kunde',assets:'Container',orders:'Auftrag',templates:'Prüfvorlage'};
const types={abroll:'Abrollcontainer',absetz:'Absetzcontainer',presse:'Mobile Behälterpresse'};
const kinds={recurring:'Wiederkehrende Prüfung',initial:'Erstprüfung',after_repair:'Nach Reparatur',extraordinary:'Außerordentliche Prüfung',reinspection:'Nachprüfung'};
const results={pending:'Noch offen',passed:'Bestanden',failed:'Nicht bestanden',incomplete:'Unvollständig'};
const orderStatus={planned:'Geplant',in_progress:'In Arbeit',completed:'Abgeschlossen',cancelled:'Storniert'};
const severity={minor:'Gering',major:'Erheblich',critical:'Sicherheitsrelevant'};
const sections={mechanical:'Mechanik',hydraulic:'Hydraulik',electrical:'Elektrik'};
const icons={
 search:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
 sort:'M4 6h16M4 12h12M4 18h8',
 asc:'M4 6h8M4 12h12M4 18h16',
 expand:'M9 4H4v5m11-5h5v5M9 20H4v-5m11 5h5v-5',
 left:'M15 5l-7 7 7 7',
 right:'M9 5l7 7-7 7',
 late:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 7v6m0 4v.1',
 work:'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 8v5l3 2',
 open:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
 play:'M7 4l12 8-12 8Z',
 home:'M3 5h18v16H3z M7 3v4m10-4v4M3 10h18M7 14h2m4 0h3m-9 3h2',
 due:'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 8v5l3 2',
 orders:'M5 5h6M5 5v15h15v-7M10 15l4-1 8-8-4-4-8 8zM16 4l4 4',
 assets:'M2 5h20v14H2z M6 8v8m4-8v8m4-8v8m4-8v8 M5 19v2m14-2v2',
 clients:'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 4q6 3 0 7m1 4q5 1 5 6',
 orders:'M3 5h18v16H3z M7 3v4m10-4v4M3 10h18m-14 5h4',
 inspections:'M8 5H4v16h16V5h-4 M8 3h8v4H8z M8 14l3 3 5-6',
 defects:'M12 3 2 21h20L12 3z M12 10v4m0 3v.2',
 reports:'M5 3h9l5 5v13H5z M14 3v6h5 M9 13h6m-6 4h6',
 templates:'m12 3 10 5-10 5L2 8z M2 12l10 5 10-5M2 16l10 5 10-5',
 plus:'M12 5v14M5 12h14',next:'M5 12h14m-6-6 6 6-6 6',back:'M19 12H5m6-6-6 6 6 6',
 sync:'M20 5v6h-6 M4 19v-6h6 M20 11a8 8 0 0 0-15-3m-1 5a8 8 0 0 0 15 3',
 exit:'M10 4H4v16h6 M9 12h12m-5-5 5 5-5 5',pdf:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',close:'M5 5l14 14M19 5 5 19'
};
// Axonometric drawings share the same mounting rails and dimension grid.
function drawing(asset){
 const skip=asset.asset_type==='absetz',press=asset.asset_type==='presse';
 
 const ribs=Array.from({length:6},(_,i)=>{
 const l=41+i*46;
 return `<g transform="translate(${l} 0)"><path d="M-3 6h13v112H-3z" fill="#9d5a02" opacity=".34"/><path d="M-6 5H5v109H-6Z" fill="#b1700d"/><path d="M-6 5h8v109h-8z" fill="url(#edge)"/><path d="M-6 6v108" stroke="#fff1a9" stroke-width="1.6"/><path d="M-5 5h8l3 6h-13z" fill="#e69f18"/><circle cy="101" r="1.45" fill="#986511"/></g>`}).join('');
 return `<svg class="model" viewBox="0 0 510 290" role="img" aria-label="${esc(types[asset.asset_type])} · technische Ansicht">
 <defs>
 <linearGradient id="body" x1="0" x2="0.15" y1="0" y2="1"><stop stop-color="#f8b71d"/><stop offset=".18" stop-color="#ffce41"/><stop offset="1" stop-color="#efac18"/></linearGradient>
 <linearGradient id="rear" x2="0" y2="1"><stop stop-color="#d89212"/><stop offset=".65" stop-color="#b46b04"/><stop offset="1" stop-color="#8f5307"/></linearGradient>
 <linearGradient id="edge"><stop stop-color="#ffd859"/><stop offset=".78" stop-color="#f8bb29"/><stop offset="1" stop-color="#e69f19"/></linearGradient>
 <linearGradient id="inside" x2=".1" y2="1"><stop stop-color="#3b3630"/><stop offset="1" stop-color="#926525"/></linearGradient>
 <linearGradient id="steel" x2=".35" y2=".9"><stop stop-color="#757975"/><stop offset=".25" stop-color="#2e3332"/><stop offset=".65" stop-color="#161b1f"/><stop offset="1" stop-color="#575854"/></linearGradient>
 <pattern id="caution" width="12" height="25" patternUnits="userSpaceOnUse" patternTransform="skewX(-26)"><path d="M0 0h6v25H0z" fill="#232520"/></pattern>
 <filter id="blur" x="-35%" y="-50%" width="180%" height="200%"><feGaussianBlur stdDeviation="7"/></filter>
 </defs>
 <g transform="translate(${skip?40:0} ${skip?24:0}) scale(${skip?.84:1} ${skip?.86:1})">
 <path d="M30 192 155 258 475 168 354 112Z" fill="#141b25" opacity=".21" filter="url(#blur)"/>
 <g transform="translate(154 125) skewY(-15) scale(1 1)">
 <path d="M0 102h312v20l-8 9H0Z" fill="#3c372b"/><path d="M0 127h305v5H0Z" fill="#191e21"/>
 <g transform="translate(285 127)"><circle r="13" fill="#242522"/><circle r="9" fill="#555652"/><circle r="4" fill="#20201f"/></g>
 </g>
 <path d="M38 66 350 0 465 50 153 132Z" transform="translate(0 11)" fill="url(#inside)"/>
 <path d="M39 78 349 12v104L45 184Z" fill="url(#inside)"/>
 <path d="M349 12 465 61v112l-116-57Z" fill="#73521b"/>
 <path d="M40 77 349 9 465 59 154 141Z M58 80 350 16 450 58 154 133Z" fill="#ffda57" fill-rule="evenodd"/>
 <g transform="matrix(1 -.265 0 1 154 136)">
 <path d="M0 0H311V110L0 116Z" fill="url(#body)"/>
 <path d="M0 0h311v9H0z" fill="#a2690a"/><path d="M0 0h311v5H0z" fill="#f3b023"/>
 <path d="M0 50h310M0 63h310M0 94h310" stroke="#c98400" opacity=".38" stroke-width="1.4"/>
 <path d="M0 51h310M0 65h310M0 96h310" stroke="#ffdf68" stroke-width="1"/>
 ${ribs}
 <path d="M0 0h11v115H0zM299 0h12v112h-12z" fill="url(#edge)"/>
 <path d="M10 4v107M299 4v107" stroke="#b1740b" stroke-width="2"/>
 <path d="M0 106h311v9H0z" fill="#eb9f0b"/><path d="M0 106h311" stroke="#ffe077" stroke-width="2"/>
 <path d="M0 115h311v5H0z" fill="#875411"/>
 <path d="M-2 -3h315v8H-2z" fill="#e9a00e"/><path d="M-2 -3h315" stroke="#ffdf7b" stroke-width="2"/>
 <path d="M53 29h71v23H53z" fill="#262b2c"/><text x="88" y="45" text-anchor="middle" fill="#fff" font-family="Mono,monospace" font-size="${String(asset.container_number).length>8?8:12}">${esc(String(asset.container_number).length>13?'ABBATE':asset.container_number)}</text>
 <path d="M261 86h31v13h-31z" fill="url(#caution)"/>
 <path d="M5 10v94M304 6v96" stroke="#ffe685" stroke-width="2"/>
 ${press?'<rect x="182" y="12" width="112" height="90" fill="#484c4e"/><rect x="190" y="24" width="36" height="34" fill="#bcbebe"/><circle cx="206" cy="38" r="6" fill="#b73725"/><path d="M235 28h48m-48 5h48m-48 5h48m-48 5h48m-48 5h48" stroke="#171c22" stroke-width="2"/>':''}
 ${skip?'<circle cx="168" cy="41" r="16" fill="#ae6708"/><circle cx="168" cy="41" r="11" fill="url(#steel)"/>':''}
 </g>
 <g transform="matrix(1 .5 0 1 38 78)">
 <path d="M0 0H116V119H0Z" fill="url(#rear)"/>
 <path d="M0 0h8v115H0zM106 0h10v115h-10zM50 0h18v115H50z" fill="#d58c0a"/>
 <path d="M6 4v108M54 5v107M113 6v106" stroke="#f8b32e" stroke-width="2"/>
 <path d="M0 8h115M0 104h115" stroke="#814702" stroke-width="2"/>
 <path d="M-2 -4h118v9H-2zM0 104h116v11H0z" fill="#e8a41b"/>
 <path d="M0 -4h116" stroke="#f8c13e" stroke-width="2"/>
 <path d="M0 115h116v5H0z" fill="#563e20"/>
 <path d="M32 13h8v93h-8zM73 13h8v93h-8z" fill="#74460a"/>
 <path d="M28 11h8v94h-8zM69 11h8v94h-8z" fill="#eca918"/>
 <path d="M26 27H8v8h18M80 27h19v8H80" fill="#373934"/>
 <path d="M31 58v-13q0-12 11-12h14q12 0 12 12v13" stroke="url(#steel)" stroke-width="9" fill="none"/>
 <path d="M30 58l-9 44h20l-5-44ZM67 58l-8 44h21l-7-44Z" fill="#d3880b"/>
 <path d="M30 58l-9 44M67 58l-8 44" stroke="#f6ba29" stroke-width="2"/>
 <g fill="#292c29"><path d="M12 114h14v12H12zM85 114h14v12H85z"/></g>
 </g>
 ${press?'<path d="M38 74 349 7 467 51 154 132Z" fill="#555a5f"/><path d="M61 77 351 13M77 85 368 20M94 93 385 27M111 101 402 34M128 109 419 41M145 117 436 48" stroke="#707579" stroke-width="4"/>':''}
 </g></svg>`;
}

const esc=v=>String(v??'').replace(/[<>&"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=k=>k?`<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[k]}"/></svg>`:'';
const btn=(a,t,i='',cls='',id='',extra='')=>`<button type="button" class="btn ${cls}" data-action="${a}" data-id="${esc(id)}" data-extra="${esc(extra)}" aria-label="${esc(t)}">${icon(i)}${esc(t)}</button>`;
const tag=(t,c='')=>`<span class="tag ${c}">${esc(t)}</span>`;
const empty=(i,h,t='',b='')=>`<div class="empty"><span class="boxIcon">${icon(i)}</span><h3>${esc(h)}</h3><p>${esc(t)}</p>${b}</div>`;
const item=(h,t,a='',b='')=>`<div class="item"><div class="grow"><strong>${esc(h)}</strong><p>${esc(t)}</p></div>${b}<div class="actions">${a}</div></div>`;
const panel=(title,body,more='')=>`<section class="panel"><div class="row"><h2>${esc(title)}</h2>${more}</div>${body}</section>`;
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
const date=d=>d?d.slice(0,10).split('-').reverse().join('.'):'–';
const join=(...v)=>v.filter(Boolean).join(' · ');
const get=(table,id)=>db[table].find(x=>x.id===id);
const client=id=>get('clients',id)?.name||'Kunde unbekannt';
const number=id=>get('assets',id)?.container_number||'–';
const active=key=>db[key].filter(x=>!x.archived);
const inspectTitle=i=>join(number(i.asset_id),client(i.client_id));
const reportTitle=r=>join(r.report_number,'R'+r.revision);
let db={},me,page='home',current=null,dirty=false,locked=false,timer,submitModal,editDirty=false,epoch=0;
function notify(msg,error=false){
 clearTimeout(timer);
 if(dialog.open){dialog.querySelector('.error').textContent=msg;return}
 toast.hidden=false;toast.className=error?'error':'';toast.textContent=msg;
 timer=setTimeout(()=>toast.hidden=true,error?9500:3400);
}
function fail(err){
 const message=err?.code==='23505'?'Diese Nummer ist schon vergeben. Bitte die Zuordnung prüfen.':err?.code==='23514'?'Mindestens eine Angabe liegt außerhalb des erlaubten Bereichs.':err?.message||'Verbindung fehlgeschlagen. Bitte erneut versuchen.';
 notify(message,true);
}
function gate(message){
 Object.assign(plan,{query:'',search:false,index:0,filter:'all',selected:null});
 epoch++;dirty=editDirty=false;current=null;me=null;db={};dialog.close();dialog.replaceChildren();toast.hidden=true;
 shell.innerHTML=`<main class="gate"><h1>Abbate Prüfservice</h1><p>${esc(message)}</p><a href="./verwaltung.html">Zur Verwaltung und Anmeldung</a></main>`;
}
async function run(fn){
 if(locked)return;
 locked=true;const stamp=epoch;
 const busyTimer=setTimeout(()=>document.body.classList.add('loading'),350);
 shell.inert=true;dialog.inert=true;
 try{await fn()}catch(err){if(stamp===epoch)fail(err)}
 finally{clearTimeout(busyTimer);document.body.classList.remove('loading');locked=false;shell.inert=false;dialog.inert=false}
}
function check(data){if(data.error)throw data.error;return data.data}
async function rpc(name,params){
 const stamp=epoch;
 const result=check(await B.client.rpc('abbate_container_'+name,params));
 if(stamp!==epoch||!me)throw Error('Anmeldung abgelaufen.');
 return result;
}
async function loadTable(name){
 const rows=[],school=me.school;
 const cols=name==='reports'?'id,inspection_id,report_number,revision,created_at,pdf_created_at,voided_at,void_reason,snapshot->asset->>container_number,snapshot->client->>name':'*';
 for(let offset=0;;offset+=150){
   const data=check(await B.client.from('abbate_container_'+name).select(cols).eq('school_id',school).order('created_at',{ascending:false}).order('id').range(offset,offset+149));
   rows.push(...data);if(data.length<150)return rows;
 }
}
async function refresh(){
 const stamp=epoch;
 const identity=await B.identity();
 if(stamp!==epoch)return;
 if(identity?.role!=='admin'||!B.isStaff(identity)||me&&(me.id!==identity.id||me.school!==identity.school)){
  gate('Für die Containerprüfungen wird ein aktives Administratorkonto benötigt.');return;
 }
 if(!await B.termsAccepted()){gate('Bitte zuerst die Nutzungsbedingungen in der Verwaltung bestätigen.');return}
 if(stamp!==epoch)return;
 me=identity;
 const entries=await Promise.all(tables.map(async key=>[key,await loadTable(key)]));
 if(stamp!==epoch)return;
 db=Object.fromEntries(entries);draw();
}
function dueList(){
 const latest=new Map();
 for(const x of db.inspections.filter(i=>i.status==='finalized').sort((a,b)=>b.inspection_date.localeCompare(a.inspection_date)||b.finalized_at.localeCompare(a.finalized_at))){
   if(!latest.has(x.asset_id))latest.set(x.asset_id,x);
 }
 return [...latest.values()].filter(i=>i.next_due_on&&!get('assets',i.asset_id)?.archived).sort((a,b)=>a.next_due_on.localeCompare(b.next_due_on));
}
function findings(){
 return db.inspections.filter(i=>i.status==='finalized').flatMap(i=>i.payload.defects.map(d=>{
   const report=db.reports.find(r=>r.inspection_id===i.id&&r.revision===i.report_revision);
   const repairs=db.repairs.filter(x=>x.source_report_id===report?.id&&x.defect_id===d.id);
   const reviewed=db.inspections.find(x=>x.parent_report_id===report?.id&&x.status==='finalized'&&x.payload.answers.some(a=>a.key===d.point_key&&['ok','na'].includes(a.status)));
   return {i,d,repairs,reviewed};
 }));
}
const startBtn=(asset='',parent='')=>btn('start',parent?'Nachprüfung':'Prüfung starten','plus',asset?'':'primary',asset,parent);
function inspectRow(i){
 const draft=i.status==='draft',done=i.status==='finalized';
 return item(inspectTitle(i),join(kinds[i.kind],date(i.payload.inspection_date),i.report_number),
  draft?btn('inspect','Weiterbearbeiten','next','',i.id):btn('inspect','Details','next','',i.id),
  tag(draft?'Entwurf':done?results[i.technical_result]:'Storniert',draft?'amber':i.technical_result==='failed'||!done?'red':''));
}
function reportRow(r){
 const i=get('inspections',r.inspection_id);
 const old=r.revision!==i?.report_revision;
 return item(reportTitle(r),join(r.container_number||number(i?.asset_id),r.name||client(i?.client_id),date(r.created_at)),
 r.voided_at?'':btn('pdf','PDF','pdf','',r.id),r.voided_at?tag('Storniert','red'):old?tag('Frühere Revision','amber'):tag(r.pdf_created_at?'Archiviert':'PDF erstellen'));
}
const plan={filter:'all',query:'',search:false,descending:false,index:0,selected:null};
function planRows(){
 const rows=[],now=today();
 const drafts=db.inspections.filter(i=>i.status==='draft');
 const linked=new Set(drafts.filter(i=>{
  const scheduled=get('orders',i.order_id)?.scheduled_on;
  return !scheduled||scheduled===i.payload.inspection_date;
 }).map(i=>i.order_id));
 const seen=new Set(db.inspections.filter(i=>i.status!=='void').map(i=>i.asset_id));
 function add(id,asset,order,draft,when,kind,due=false){
  const late=!!when&&when<now&&(due||(!draft&&!!order));
  const work=!!draft||order?.status==='in_progress';
  const state=late?'late':work?'work':'open';
  const label=late?'Überfällig':work?'In Arbeit':due&&when===now?'Fällig':when?'Geplant':'Offen';
  rows.push({id,asset,order,draft,when,kind,due,late:!!late,work,now:when===now,state,label,
   num:asset?.container_number||order?.order_number||'–',
   type:asset?types[asset.asset_type]:'Prüfauftrag',
   client:client(draft?.client_id||asset?.client_id||order.client_id),
   location:order?.location||asset?.location||''});
 }
 for(const i of drafts)add('draft-'+i.id,get('assets',i.asset_id),get('orders',i.order_id),i,i.payload.inspection_date,kinds[i.kind]);
 for(const o of active('orders')){
  if(['planned','in_progress'].includes(o.status)&&!linked.has(o.id))add('order-'+o.id,null,o,null,o.scheduled_on,'Auftrag');
 }
 // A draft does not supersede a deadline until the inspection is finalized.
 for(const i of dueList())add('due-'+i.id,get('assets',i.asset_id),null,null,i.next_due_on,'Prüffrist',true);
 for(const a of active('assets'))if(!seen.has(a.id))add('asset-'+a.id,a,null,null,null,'Ohne Prüfung');
 return rows;
}
function setupStep(){
 if(!active('clients').length)return ['clients','Kunden anlegen','Lege zuerst den Auftraggeber an. Danach kannst du seine Container und Prüfaufträge zuordnen.'];
 if(!active('assets').length)return ['assets','Container erfassen','Übernimm die Containernummer und ordne den Container einem Kunden zu.'];
 if(!active('templates').some(t=>t.approved_at&&active('assets').some(a=>a.asset_type===t.asset_type)))return ['templates','Prüfvorlage erstellen','Hinterlege die Prüfpunkte für die Bauart. Vor dem Einsatz ist eine fachliche Freigabe erforderlich.'];
}
const tool=(a,t,i)=>`<button data-action="${a}" title="${t}" aria-label="${t}">${icon(i)}</button>`;
const stateTag=r=>`<span class="status ${r.state}">${icon(r.state)}${r.label}</span>`;
const kv=(k,v)=>v?`<div class="kv"><dt>${k}</dt><dd>${esc(v)}</dd></div>`:'';
function planCard(r){
 const a=r.asset,o=r.order,heading=a?'Containerakte':'Prüfauftrag';
 const action=r.draft?btn('inspect','Weiterbearbeiten','next','dark',r.draft.id):a?btn('start','Prüfung starten','play','dark',a.id):btn('orderStart','Prüfung starten','play','dark',o.id);
 const expand=a?btn('detail','Zur Containerakte','expand','wide',a.id):btn('edit','Auftrag bearbeiten','','wide','orders',o.id);
 const dueDraft=!r.draft&&db.inspections.find(i=>i.status==='draft'&&(r.due?i.asset_id===a.id:o&&i.order_id===o.id));
 const fig=a?`<button class="figure" data-action="detail" data-id="${esc(a.id)}" aria-label="Containerakte öffnen">${drawing(a)}</button>`:'';
 return `<div class="title"><h2 id="record-title">${heading}</h2><button class="expand" data-action="expandRecord" aria-label="Ansicht vergrößern">${icon('expand')}</button><button class="close" data-action="close" aria-label="Schließen">${icon('close')}</button></div>
 ${fig}<div class="details"><div class="ident"><b class="code">${esc(r.num)}</b>${stateTag(r)}</div>
 <p>${esc(join(r.type,a?.volume_m3?Number(a.volume_m3).toLocaleString('de-DE')+' m³':''))}</p>
 <dl>${kv('Kunde',r.client)}${kv('Standort',r.location)}${kv('Seriennr.',a?.serial_number)}${kv('Baujahr',a?.year_built)}${a?kv('Auftrag',o?.order_number):''}${kv(r.due?'Prüffrist':r.draft?'Prüfdatum':'Termin',r.when?date(r.when):'Ohne Termin')}${r.draft?kv('Prüfanlass',r.kind):''}</dl>
 ${dueDraft?'<p class="note">Ein Prüfentwurf ist bereits offen.</p>'+btn('inspect','Weiterbearbeiten','next','dark',dueDraft.id):action}${expand}</div>`;
}
function planLine(r){
 const detail=r.kind==='Wiederkehrende Prüfung'?'Wiederkehrend':r.kind;
 const short=r.asset?({abroll:'Abroll',absetz:'Absetz',presse:'Presse'})[r.asset.asset_type]:'Auftrag';
 return `<button class="task" data-action="row" data-id="${esc(r.id)}" aria-pressed="${r.id===plan.selected}">
 <span data-short="${esc(short)}"><b class="code">${esc(r.num)}</b><small>${esc(r.type)}</small></span>
 <span><b>${esc(r.client)}</b><small>${esc(r.location||'–')}</small></span>
 <span><b class="deadline ${r.late?'late':r.now?'today':''}">${r.when?date(r.when):'Ohne Termin'}</b><small>${esc(detail)}</small></span><span>${stateTag(r)}</span></button>`;
}
function planBody(){
 const data=planRows(),n=7;
 const filters={all:['Alle',data],late:['Überfällig',data.filter(r=>r.late)],today:['Heute',data.filter(r=>r.now)],work:['In Arbeit',data.filter(r=>r.work)]};
 const tabs=Object.entries(filters).map(([k,[label,items]])=>`<button data-action="filter" data-id="${k}" data-val="${k}" class="tab ${k===plan.filter?'active':''}" aria-pressed="${k===plan.filter}">${label}<span>${items.length}</span></button>`).join('');
 const query=plan.query.trim().toLocaleLowerCase('de');
 const items=filters[plan.filter][1].filter(r=>join(r.num,r.type,r.client,r.location,r.order?.order_number,r.asset?.serial_number,r.label,r.kind,date(r.when)).toLocaleLowerCase('de').includes(query));
 items.sort((a,b)=>a.when&&b.when?a.when.localeCompare(b.when)*(plan.descending?-1:1):Number(!a.when)-Number(!b.when));
 const max=Math.ceil(items.length/n);
 plan.index=Math.max(0,Math.min(max-1,plan.index));
 const start=plan.index*n,visible=items.slice(start,start+n);
 const selected=visible.find(r=>r.id===plan.selected)||visible[0];
 plan.selected=selected?.id;
 const step=setupStep();
 const setup=step?`<div class="setup"><div><h3>${step[1]}</h3><p>${step[2]}</p></div>${btn('edit',step[1],'plus','dark',step[0])}</div>`:'';
 const list=visible.length?`<div class="headers"><span>Container / Auftrag</span><span>Kunde / Standort</span><span>Termin</span><span>Status</span></div>${visible.map(planLine).join('')}`:data.length?empty('search','Keine passenden Einträge','Versuche einen anderen Filter oder Suchbegriff.',btn('resetPlan','Alle anzeigen')):step?'':empty('orders','Keine offenen Termine','Hier erscheinen Prüfaufträge, Entwürfe und anstehende Prüffristen.',btn('edit','Auftrag anlegen','plus','','orders'));
 const pBtn=(i,body,label)=>`<button class="pageBtn ${plan.index===i?'active':''}" data-action="page" data-id="${i}" aria-label="${label}" ${i<0||i>=max?'disabled':''}>${body}</button>`;
 const first=Math.max(0,Math.min(max-3,plan.index-1));
 const pages=max>1?pBtn(plan.index-1,icon('left'),'Vorherige Seite')+Array.from({length:Math.min(3,max)},(_,i)=>pBtn(first+i,first+i+1,'Seite '+(first+i+1))).join('')+pBtn(plan.index+1,icon('right'),'Nächste Seite'):'';
 const record=selected?planCard(selected):`<div class="title"><h2>Containerakte</h2></div><div class="figure">${drawing({asset_type:'abroll',container_number:'ABBATE'})}</div><div class="details"><p>${data.length?'Wähle einen Eintrag im Prüfplan.':'Nach der Auswahl im Prüfplan siehst du hier Standort, Prüfdatum und Stammdaten.'}</p></div>`;
 return `<div class="layout ${!data.length?'unpopulated':''}"><section class="sheet"><div class="tools"><div id="tabs">${tabs}</div><div class="buttons">${tool('searchPlan','Suchen','search')}${tool('sortPlan',plan.descending?'Früheste zuerst':'Späteste zuerst',plan.descending?'asc':'sort')}</div></div>
 <div id="searchBox" ${plan.search?'':'hidden'}><input id="planSearch" type="search" value="${esc(plan.query)}" placeholder="Nummer, Kunde oder Standort suchen" aria-label="Prüfplan durchsuchen"></div>
 ${setup}<div id="list">${list}</div><div class="pager" ${!items.length?'hidden':''}><span>${start+1}–${start+visible.length} von ${items.length}</span><div class="buttons">${pages}</div></div></section>
 <section class="sheet" id="record" aria-label="${selected&&!selected.asset?'Prüfauftrag':'Containerakte'}">${record}</section></div>`;
}
function dashboard(){
 return `<div id="plan">${planBody()}</div><footer>${btn('nav','Alle Prüffristen','orders','flat','due')}${btn('nav','Prüfberichte','reports','flat','reports')}</footer>`;
}
function updatePlan(focus){
 shell.querySelector('#plan').innerHTML=planBody();
 if(focus)shell.querySelector(focus)?.focus({preventScroll:true});
}
function showRecord(){
 const record=shell.querySelector('#record');
 dialog.innerHTML='<div class="recordView"></div><div class="error" role="alert"></div>';
 dialog.querySelector('.recordView').append(record);
 dialog.setAttribute('aria-labelledby','record-title');
 dialog.showModal();
}
function dueRow(i){return item(inspectTitle(i),join('Fällig am '+date(i.next_due_on),i.report_number),startBtn(i.asset_id),i.next_due_on<today()?tag('Überfällig','red'):'')}
function masterRow(t,x){
 const info={
 clients:[x.name,join(x.address,x.contact_name,x.email,x.phone)],
 assets:[x.container_number,join(types[x.asset_type],client(x.client_id),x.location,x.serial_number)],
 orders:[x.order_number,join(client(x.client_id),x.location,date(x.scheduled_on))],
 templates:[x.name,join(types[x.asset_type],x.points?.length+' Prüfpunkte','Version '+x.version)]
 }[t];
 const badge=x.archived?tag('Archiviert','amber'):t==='templates'?(x.approved_at?tag('Freigegeben'):tag('Entwurf','amber')):t==='orders'?tag(orderStatus[x.status]):'';
 const extra=x.archived?'':t==='assets'?btn('detail','Akte','reports','',x.id)+startBtn(x.id):t==='orders'&&['planned','in_progress'].includes(x.status)?btn('orderStart','Prüfung starten','plus','',x.id):'';
 return item(...info,extra+btn('edit','Bearbeiten','','',t,x.id),badge);
}
function flawRow({i,d,repairs,reviewed}){
 const documented=repairs.map(r=>join(date(r.performed_on),r.performed_by,r.note,r.evidence_reference,r.requires_reinspection?'Nachprüfung erforderlich':'')).join(' / ');
 return item(join(number(i.asset_id),d.description),join(i.report_number,severity[d.severity],d.measure,d.assignee,d.due_date?'Frist '+date(d.due_date):'',documented,reviewed?'Nachgeprüft in '+reviewed.report_number:''),
 btn('inspect','Details','','',i.id)+(reviewed?'':btn('repair','Reparatur erfassen','','',i.id,d.id)+startBtn(i.asset_id,i.id)),
 tag(reviewed?'Nachgeprüft':repairs.length?'Reparatur erfasst':'Mangel',reviewed?'':repairs.length?'amber':'red'));
}
function list(){
 const rows=titles[page]?db[page].map(x=>masterRow(page,x)):page==='due'?dueList().map(dueRow):page==='inspections'?db.inspections.map(inspectRow):page==='reports'?db.reports.map(reportRow):findings().map(flawRow);
 return panel(labels[page]||'Prüffristen',rows.length?`<label class="search">Suchen<input type="search" id="search" placeholder="Nummer, Name oder Stichwort"></label><div id="rows">${rows.join('')}</div><p id="none" hidden>Keine passenden Einträge gefunden.</p>`:empty(icons[page]?page:'orders','Keine Einträge vorhanden'));
}
function assetFile(x){
 const inspections=db.inspections.filter(i=>i.asset_id===x.id);
 return `<div class="stack">${panel('Stammdaten',item(client(x.client_id),join(types[x.asset_type],x.location,x.manufacturer,x.model,x.year_built,x.serial_number,x.notes),btn('edit','Bearbeiten','','','assets',x.id)))}
 ${panel('Prüfhistorie',inspections.map(inspectRow).join('')||empty('inspections','Noch keine Prüfungen'))}
 ${panel('Berichte',db.reports.filter(r=>inspections.some(i=>i.id===r.inspection_id)).map(reportRow).join('')||empty('reports','Noch keine Berichte'))}</div>`;
}
function draw(){
 if(!me)return;
 const detail=page==='detail',edit=page==='inspect',obj=detail?get('assets',current):edit?get('inspections',current):null;
 if((edit||detail)&&!obj){page='home';return draw()}
 const title=edit?inspectTitle(obj):detail?'Container '+obj.container_number:labels[page]||'Prüffristen';
 const actions=edit?btn('nav','Alle Prüfungen','back','','inspections'):detail?btn('nav','Bestand','back','','assets')+startBtn(obj.id):titles[page]?btn('edit',titles[page]+' anlegen','plus','primary',page):btn('start','Neue Prüfung','plus','primary');
 const tab=edit?'inspections':detail?'assets':page;
 const count=findings().filter(x=>!x.reviewed&&!x.repairs.length).length;
 const navButton=k=>`<button class="navItem" aria-label="${labels[k]}" data-action="nav" data-id="${k}" ${tab===k?'aria-current="page"':''}>${icon(k)}${k==='defects'?'Mängel':k==='assets'?'Container':k==='clients'?'Kunden':labels[k]}${k==='defects'&&count?`<em title="Ohne Reparatur">${count}</em>`:''}</button>`;
 const initials=String(me.name||'A').trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase();
 const displayDate=new Date().toLocaleDateString('de-DE',{timeZone:'Europe/Berlin',weekday:'long',day:'numeric',month:'long',year:'numeric'});
 shell.innerHTML=`<header>
 <div class="brand"><img src="./assets/logo-abbate.png" alt=""><b>ABBATE</b><span>Prüfservice</span></div>
 <nav class="space" aria-label="Arbeitsbereich"><a href="./verwaltung.html">Schulungsverwaltung</a><strong aria-current="page">Containerprüfungen</strong></nav>
 <div class="account">${tool('refresh','Aktualisieren','sync')}<span class="avatar" title="${esc(me.name)}">${esc(initials)}</span>${tool('logout','Abmelden','exit')}</div>
 </header><div id="frame"><aside><nav aria-label="Prüfservice"><div class="caption">Prüfservice</div>
 ${['home','orders','inspections','due','defects','reports'].map(navButton).join('')}
 <div class="caption">Verwaltung</div>${['assets','clients','templates'].map(navButton).join('')}</nav>
 <div class="help"><b>${esc(me.name)}</b><small>Administration</small></div></aside>
 <main class="work"><div class="headline ${page==='home'?'':'sub'}"><div><div class="date">${esc(displayDate)}</div><h1>${esc(title)}</h1></div><div class="actions">${actions}</div></div>
 ${page==='home'?dashboard():detail?assetFile(obj):edit?inspection(obj):list()}</main></div>`;
 const nav=shell.querySelector('aside nav'),selected=nav.querySelector('[aria-current]');
 if(selected)nav.scrollLeft=Math.max(0,selected.offsetLeft-30);
}
function leave(){return !dirty||confirm('Ungespeicherte Eingaben verwerfen?')}
function go(key,id=null){if(!leave())return;dirty=false;page=key;current=id;draw();window.scrollTo(0,0)}


const options=(items,val)=>Object.entries(items).map(([k,t])=>`<option value="${esc(k)}" ${k===val?'selected':''}>${esc(t)}</option>`).join('');
const choices=(items,show,emptyLabel='Bitte wählen')=>Object.fromEntries([['',emptyLabel],...items.map(x=>[x.id,show(x)])]);
function field(n,label,value='',type='text',attrs=''){
 const a=`name="${esc(n)}" ${attrs}`;
 const control=typeof type==='object'?`<select ${a}>${options(type,value)}</select>`:type==='area'?`<textarea ${a}>${esc(value)}</textarea>`:`<input type="${type}" value="${esc(value)}" ${a}>`;
 return `<label class="${type==='area'?'full':''}">${esc(label)}${attrs.includes('required')?' *':''}${control}</label>`;
}
const checkBox=(n,label,yes=false,attrs='')=>`<label class="check"><input type="checkbox" name="${esc(n)}" ${yes?'checked':''} ${attrs}>${esc(label)}</label>`;
const grid=s=>`<div class="grid">${s}</div>`;
const block=(title,body)=>`<div class="block full"><h3>${esc(title)}</h3>${body}</div>`;
function modal(title,body,save,fn){
 dialog.setAttribute('aria-labelledby','modal-title');
 submitModal=fn;editDirty=false;toast.hidden=true;
 dialog.innerHTML=`<form autocomplete="off"><div class="top"><h2 id="modal-title">${esc(title)}</h2>${btn('close','Schließen','close','flat')}</div>${body}<div class="error" role="alert"></div><div class="actions">${btn('close','Abbrechen')}<button class="btn primary" type="submit">${esc(save)}</button></div></form>`;
 dialog.showModal();
}
function closeModal(){
 const card=dialog.querySelector('.recordView #record');
 if(card){
  shell.querySelector('.layout')?.append(card);
  dialog.setAttribute('aria-labelledby','modal-title');
 }
 editDirty=false;submitModal=null;dialog.close();dialog.replaceChildren()}
const key=()=>crypto.randomUUID().slice(0,12);
function point(p={}){
 return `<div class="block" data-point="${esc(p.key||'P-'+key())}">${grid(field('point','Prüfpunkt',p.label,'text','required maxlength="300"')+field('section','Bereich',p.section,'text','maxlength="120"')+checkBox('mandatory','Erforderlicher Prüfpunkt',p.required!==false)+btn('drop','Entfernen','close','flat danger'))}</div>`;
}
function edit(t,id){
 const x=id?get(t,id):{}, f=(n,l,type='text',a='')=>field(n,l,x[n],type,a);
 const customer=choices(active('clients'),c=>join(c.name,c.address));
 if(['orders','assets'].includes(t)&&!active('clients').length){notify('Lege zuerst einen aktiven Kunden an.');return edit('clients')}
 let body='';
 if(t==='clients')body=f('name','Name / Firma','text','required maxlength="200"')+f('contact_name','Ansprechpartner')+f('email','E-Mail','email')+f('phone','Telefon','tel')+f('address','Anschrift / Standort','area');
 if(t==='orders'||t==='assets')body=f('client_id','Kunde',customer,'required');
 if(t==='orders')body+=f('order_number','Auftragsnummer','text','placeholder="Automatisch vergeben"')+f('scheduled_on','Termin','date')+f('status','Status',orderStatus)+f('location','Einsatzort');
 if(t==='assets'){
  body+=f('container_number','Containernummer','text','required maxlength="100"')+f('asset_type','Bauart',{'':'Bitte wählen',...types},'required')+f('location','Standort')+f('manufacturer','Hersteller')+f('serial_number','Seriennummer')+f('model','Modell')+f('year_built','Baujahr','number','min="1800" max="2200"')+f('volume_m3','Volumen (m³)','number','step="any" min="0.001" max="10000"');
  for(const [k,l] of Object.entries({owner:'Eigentümer',operator:'Betreiber',tare_kg:'Leergewicht (kg)',max_weight_kg:'Zulässiges Gesamtgewicht (kg)',notes:'Ausstattung'}))
   body+=field('eq_'+k,l,x.equipment?.[k],k.endsWith('_kg')?'number':'text',k.endsWith('_kg')?'min="0" step="any"':'');
 }
 if(t==='templates'){
  body=f('name','Bezeichnung','text','required maxlength="200"')+f('asset_type','Bauart',{'':'Bitte wählen',...types},'required')+f('basis','Prüfgrundlage','area')+f('description','Beschreibung','area')+
  `<div class="full" id="sections" ${x.asset_type==='presse'?'':'hidden'}>${block('Teilprüfungen der Presse',Object.entries(sections).map(([k,l])=>checkBox('sect_'+k,l,x.press_sections?.includes(k))).join(''))}</div>
  <div class="full"><h3>Prüfpunkte</h3><div id="points">${(x.points||[{}]).map(point).join('')}</div>${btn('addPoint','Prüfpunkt ergänzen','plus')}</div>`+
  block('Fachliche Freigabe',`<p>Ohne Bestätigung wird die Vorlage als Entwurf gespeichert. Änderungen erfordern eine erneute Freigabe.</p>`+grid(field('approver','Freigebende Person',x.approval_name)+field('qualification','Befähigung',x.approval_qualification))+checkBox('approve','Ich bestätige die fachliche Freigabe dieser Prüfvorlage.'));
 }else body+=f('notes','Notizen','area');
 if(id)body+=checkBox('archived','Archivieren',x.archived);
 modal(titles[t]+(id?' bearbeiten':' anlegen'),grid(body),'Speichern',async(form,values)=>{
  const data={...values};if(id){data.id=id;data.archived=!!values.archived}
  if(t==='assets'){
   data.equipment={...x.equipment};
   for(const k of Object.keys(data).filter(k=>k.startsWith('eq_'))){data.equipment[k.slice(3)]=data[k];delete data[k]}
  }
  if(t==='templates'){
   data.points=Array.from(form.querySelectorAll('[data-point]'),p=>({key:p.dataset.point,label:p.querySelector('[name=point]').value.trim(),section:p.querySelector('[name=section]').value.trim(),required:p.querySelector('[name=mandatory]').checked}));
   if(!data.points.length)throw Error('Mindestens einen Prüfpunkt hinzufügen.');
   data.approval={name:values.approver,qualification:values.qualification,confirmed:!!values.approve};
   data.press_sections=values.asset_type==='presse'?Object.keys(sections).filter(k=>values['sect_'+k]):[];
   for(const k of ['point','section','mandatory','approve','approver','qualification',...Object.keys(sections).map(k=>'sect_'+k)])delete data[k];
  }
  const saved=await rpc('save_'+t.slice(0,-1),{p_school_id:me.school,p_data:data,p_expected_version:x.version??null});
  if(id)Object.assign(x,saved);else db[t].unshift(saved);
  closeModal();draw();notify('Gespeichert.');
 });
}
function start(assetId,parentId,orderId){
 const order=get('orders',orderId);
 const assets=active('assets').filter(a=>!get('clients',a.client_id)?.archived&&(!order||order.client_id===a.client_id)&&(!parentId||assetId===a.id));
 if(!active('clients').length){go('clients');return notify('Lege zuerst den Auftraggeber an.')}
 if(!assets.length){notify('Zuerst einen aktiven Container für diesen Kunden anlegen.');return go('assets')}
 const plans=active('templates').filter(t=>t.approved_at);
 if(!plans.length){go('templates');return notify('Zuerst eine Prüfvorlage fachlich freigeben.')}
 const reasons={...kinds};delete reasons.reinspection;
 modal(parentId?'Nachprüfung starten':'Prüfung starten',grid(
  field('asset','Container',assetId,choices(assets,a=>join(a.container_number,client(a.client_id),types[a.asset_type])),'required')+
  field('plan','Freigegebene Prüfvorlage','',{},'required')+
  field('kind','Prüfanlass',parentId?'reinspection':'recurring',parentId?{reinspection:kinds.reinspection}:reasons,'required')+
  field('order','Auftrag','',{}))+'<p class="compact" id="help"></p>','Entwurf anlegen',async(_,v)=>{
   const i=await rpc('start_inspection',{p_school_id:me.school,p_asset_id:v.asset,p_template_id:v.plan,p_kind:v.kind,p_order_id:v.order||null,p_parent_inspection_id:parentId||null});
   db.inspections.unshift(i);closeModal();go('inspect',i.id);
 });
 const fields=dialog.querySelector('form').elements;
 function sync(){
  const asset=get('assets',fields.asset.value),filtered=plans.filter(t=>t.asset_type===asset?.asset_type);
  const matching=active('orders').filter(o=>o.client_id===asset?.client_id&&['planned','in_progress'].includes(o.status));
  fields.plan.innerHTML=options(choices(filtered,t=>join(t.name,'V'+t.version)),filtered.length===1?filtered[0].id:'');
  fields.order.innerHTML=options(choices(matching,o=>join(o.order_number,o.location),'Ohne Auftrag'),orderId);
  dialog.querySelector('#help').textContent=asset&&!filtered.length?'Keine freigegebene Vorlage für diese Bauart. Bitte zuerst eine passende Prüfvorlage freigeben.':parentId?'Bezug zum Ursprungsbericht '+get('inspections',parentId).report_number:'';
 }
 fields.asset.addEventListener('change',sync);sync();
}
function repair(i,defect){
 const d=i.payload.defects.find(x=>x.id===defect);
 modal('Reparatur dokumentieren',`<p>${esc(join(i.report_number,d.description))}</p>`+grid(
 field('performed_on','Reparaturdatum',today(),'date',`required min="${esc(i.inspection_date)}" max="${today()}"`)+field('performed_by','Ausgeführt durch','','text','required')+field('note','Maßnahmen','','area','required')+field('evidence_reference','Nachweis / Belegnummer')+checkBox('requires_reinspection','Nachprüfung erforderlich',true,d.severity==='critical'?'disabled':'')),'Reparatur speichern',async(_,values)=>{
  const saved=await rpc('record_repair',{p_inspection_id:i.id,p_defect_id:defect,p_data:{...values,requires_reinspection:d.severity==='critical'||!!values.requires_reinspection}});
  db.repairs.unshift(saved);closeModal();draw();notify('Reparatur dokumentiert.');
 });
}
function changeStatus(i,action){
 const cancel=action==='void';
 modal(cancel?'Prüfung stornieren':'Revision beginnen',`<p>${cancel?'Alle Berichtsrevisionen dieser Prüfung werden storniert.':'Der bisherige Bericht bleibt erhalten. Die Korrektur startet als neuer Entwurf.'}</p>`+field('reason','Begründung','','area','required maxlength="2000"'),cancel?'Verbindlich stornieren':'Revision anlegen',async(_,v)=>{
  const saved=await rpc(action+'_inspection',{p_inspection_id:i.id,p_expected_version:i.version,p_reason:v.reason});
  Object.assign(i,saved);dirty=false;closeModal();
  if(cancel)for(const r of db.reports.filter(r=>r.inspection_id===i.id))r.voided_at=i.voided_at;
  draw();notify(cancel?'Prüfung storniert.':'Revision angelegt.');
 });
}


const pointOptions=i=>Object.fromEntries(i.template_snapshot.points.map(p=>[p.key,join(p.section,p.label)]));
const filesFor=i=>db.attachments.filter(a=>a.inspection_id===i.id&&a.state!=='removed');
function defectBlock(i,d={}){
 return `<div class="block" data-defect="${esc(d.id||'M-'+key())}"><div class="row"><h3>Mangel</h3>${btn('drop','Entfernen','close','flat danger')}</div>${grid(
 field('point_key','Prüfpunkt',d.point_key,pointOptions(i))+field('severity','Einstufung',d.severity,{'':'Bitte wählen',...severity})+
 field('description','Feststellung',d.description,'area')+field('measure','Maßnahme',d.measure,'area')+
 field('assignee','Zuständig',d.assignee)+field('due_date','Frist',d.due_date,'date')+
 filesFor(i).filter(f=>f.state==='ready'&&f.mime_type.startsWith('image/')).map(f=>checkBox('photo_'+f.id,f.name,d.photo_ids?.includes(f.id))).join(''))}</div>`;
}
function measurement(i,m={}){
 return `<div class="block" data-measure><div class="row"><h3>Messung</h3>${btn('drop','Entfernen','close','flat danger')}</div>${grid(field('point_key','Prüfpunkt',m.point_key,pointOptions(i))+Object.entries({name:'Messgröße',value:'Istwert',unit:'Einheit',limit:'Soll- / Grenzwert',source:'Bewertungsgrundlage',device:'Messgerät'}).map(([k,l])=>field(k,l,m[k])).join(''))}</div>`;
}
function inspection(i){
 const p=i.payload,draft=i.status==='draft',done=i.status==='finalized',template=i.template_snapshot;
 const f=(k,l,t='text')=>field(k,l,p[k],t);
 const parent=get('reports',i.parent_report_id);
 const findingsHtml=template.points.map((pt,n)=>{
  const a=p.answers.find(x=>x.key===pt.key)||{};
  return `<div class="block" data-answer="${esc(pt.key)}"><div class="row"><h3>${n+1}. ${esc(join(pt.section,pt.label))}</h3>${pt.required?tag('Pflichtpunkt'):''}</div>${grid(
   field('status','Bewertung',a.status,{'':'Offen',ok:'In Ordnung',defect:'Mangel',na:'Nicht zutreffend',not_checked:'Nicht geprüft'})+
   field('reason','Begründung',a.reason)+field('notes','Befund / Notiz',a.notes,'area'))}
   ${draft?btn('defect','Mangel zu diesem Punkt','plus','flat',pt.key):''}</div>`;
 }).join('');
 const press=template.press_sections.map(k=>{
  const v=p.press[k]||{};
  return `<div data-press="${esc(k)}">${block(sections[k],grid(field('status','Teilprüfung',v.status,{pending:'Offen',complete:'Abgeschlossen',not_applicable:'Nicht zutreffend'})+field('name','Fachprüfer',v.name)+field('qualification','Befähigung',v.qualification)+field('notes','Befund / Begründung',v.notes,'area')))}</div>`;
 }).join('');
 const files=filesFor(i).map(a=>item(a.name,join(Math.ceil(a.size_bytes/1024)+' KB',pointOptions(i)[a.point_key],a.state==='pending'?'Upload ausstehend':''),
 (a.state==='ready'?btn('file','Herunterladen','pdf','',a.id):'')+(draft?btn('remove','Entfernen','close','danger',a.id):''))).join('');
 const head=`<div class="panel"><div class="row"><h2>${esc(join(kinds[i.kind],template.name,'V'+template.version))}</h2>${tag(draft?'Entwurf':done?'Abgeschlossen':'Storniert',draft?'amber':done?'':'red')}</div><p>${esc(join(types[template.asset_type],get('orders',i.order_id)?.order_number,template.basis))}</p>
 ${i.revision_reason?`<p>Revision · ${esc(i.revision_reason)}</p>`:''}${i.void_reason?`<p>Stornogrund · ${esc(i.void_reason)}</p>`:''}
 ${parent?block('Ursprungsbericht '+reportTitle(parent),btn('pdf','PDF öffnen','pdf','',parent.id)+db.repairs.filter(r=>r.source_report_id===parent.id).map(r=>item(r.defect_id,join(date(r.performed_on),r.note))).join('')):''}
 ${db.reports.filter(r=>r.inspection_id===i.id).map(reportRow).join('')}</div>`;
 return `<form id="inspection" autocomplete="off"><div class="stack">${head}
 <fieldset class="stack" ${draft?'':'disabled'}>${panel('Prüfdaten',grid(f('inspection_date','Prüfdatum','date')+f('location','Prüfort')+f('scope','Tatsächlicher Prüfumfang','area')+f('limitations','Einschränkungen','area')))}
 ${panel('Einzelbefunde',findingsHtml)}
 ${press?panel('Teilprüfungen',press):''}
 ${panel('Mängel',`<div id="defects">${p.defects.map(d=>defectBlock(i,d)).join('')}</div>`+(draft?btn('defect','Mangel hinzufügen','plus'):p.defects.length?'':'Keine Mängel erfasst.'))}
 ${panel('Messwerte',`<div id="measurements">${p.measurements.map(m=>measurement(i,m)).join('')}</div>`+(draft?btn('measure','Messung ergänzen','plus'):p.measurements.length?'':'Keine Messwerte erfasst.'))}</fieldset>
 ${panel('Fotos und Anlagen',files+(draft?`<div class="block">${grid(field('attach_point','Zuordnung','',{'':'Gesamte Prüfung',...pointOptions(i)})+field('file','JPEG, PNG oder PDF','','file','accept="image/jpeg,image/png,application/pdf"'))}<p class="compact">Maximal 10 MB je Datei und 40 MB insgesamt. Hochladen speichert den aktuellen Entwurf.</p>${btn('upload','Datei hochladen','plus')}</div>`:''))}
 <fieldset class="stack" ${draft?'':'disabled'}>
 ${panel('Beurteilung',grid(f('technical_result','Prüfergebnis',results)+f('operational_fitness','Einsatzfähigkeit',{undetermined:'Nicht abschließend beurteilt',fit:'Einsatzfähig',unfit:'Nicht einsatzfähig'})+f('next_due_on','Nächste Prüfung','date')+f('next_due_reason','Fristbegründung / Nachprüfbedarf')+f('summary','Fachliche Zusammenfassung','area')+f('customer_acknowledgment','Kenntnisnahme durch den Kunden','area')))}
 ${panel('Abschluss',grid(field('examiner','Prüfperson',p.signoff.name)+field('qualification','Befähigung',p.signoff.qualification)+field('signature_text','Ausgeschriebener Name zur Bestätigung',p.signoff.signature_text)+checkBox('confirmed','Ich bestätige die Prüfung und die dokumentierten Angaben.',p.signoff.confirmed)))}</fieldset>
 <div class="actions">${done?startBtn(i.asset_id,i.id)+btn('revise','Revision beginnen'):''}${i.status!=='void'?btn('void','Prüfung stornieren','','danger'):''}</div></div>
 ${draft?`<div class="actions foot">${btn('save','Entwurf speichern')}${btn('preview','Entwurfs-PDF','pdf')}${btn('finish','Abschließen & PDF','inspections','primary')}</div>`:''}</form>`;
}
function readPayload(i){
 const form=shell.querySelector('#inspection'),p=structuredClone(i.payload);
 const values=(block,names)=>Object.fromEntries(names.split(' ').map(k=>[k,block.querySelector('[name="'+k+'"]').value.trim()]));
 Object.assign(p,values(form,'inspection_date location scope limitations technical_result operational_fitness next_due_on next_due_reason summary customer_acknowledgment'));
 p.next_due_on=p.next_due_on||null;
 p.answers=Array.from(form.querySelectorAll('[data-answer]'),el=>({key:el.dataset.answer,...values(el,'status reason notes')}));
 p.defects=Array.from(form.querySelectorAll('[data-defect]'),el=>({id:el.dataset.defect,...values(el,'point_key severity description measure assignee due_date'),photo_ids:Array.from(el.querySelectorAll('[name^=photo_]:checked'),x=>x.name.slice(6))}));
 if(p.defects.some(d=>!d.severity))throw Error('Bitte jeden Mangel einstufen.');
 p.measurements=Array.from(form.querySelectorAll('[data-measure]'),el=>values(el,'point_key name value unit limit source device'));
 for(const el of form.querySelectorAll('[data-press]'))p.press[el.dataset.press]=values(el,'status name qualification notes');
 p.signoff={name:form.elements.examiner.value.trim(),confirmed:form.elements.confirmed.checked,...values(form,'qualification signature_text')};
 return p;
}
async function saveDraft(i){
 const p=readPayload(i);
 const saved=await rpc('save_inspection',{p_inspection_id:i.id,p_expected_version:i.version,p_payload:p});
 Object.assign(i,saved);dirty=false;
}
function download(blob,name){
 const link=document.createElement('a'),url=URL.createObjectURL(blob);
 link.href=url;link.download=name.replace(/[\\/:*?"<>|]/g,'-');document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
async function pdf(id,preview=false){
 const body=preview?{action:'preview',inspectionId:id}:{action:'generate',reportId:id};
 const stamp=epoch;notify('PDF wird vorbereitet …');
 const {data,error}=await B.client.functions.invoke('abbate-container-reports',{body});
 if(stamp!==epoch)return;
 if(error){let info;try{info=await error.context?.json()}catch{}throw Error(info?.error||'PDF-Dienst nicht erreichbar. Erneut im Bericht versuchen.')}
 if(!data?.pdfBase64)throw Error(data?.error||'Kein PDF empfangen.');
 const bytes=Uint8Array.from(atob(data.pdfBase64),c=>c.charCodeAt(0));
 if(String.fromCharCode(...bytes.slice(0,5))!=='%PDF-')throw Error('Ungültiges PDF empfangen.');
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(digest!==data.sha256||stamp!==epoch)throw Error('PDF konnte nicht verifiziert werden.');
 download(new Blob([bytes],{type:'application/pdf'}),data.filename||'Containerbericht.pdf');
 if(!preview&&data.archived){const r=get('reports',id);if(r)r.pdf_created_at=new Date().toISOString();if(page!=='inspect'||!dirty)draw()}
 notify(preview?'Entwurfs-PDF heruntergeladen.':'Prüfbericht heruntergeladen.');
}
async function upload(i){
 const form=shell.querySelector('#inspection'),file=form.elements.file.files[0];
 if(!file)throw Error('Bitte eine Datei auswählen.');
 if(file.size>10485760||!['image/png','image/jpeg','application/pdf'].includes(file.type))throw Error('Bitte JPEG, PNG oder PDF mit maximal 10 MB auswählen.');
 if(file.type==='image/png'){
  const bytes=new Uint8Array(await file.slice(0,24).arrayBuffer());
  if(bytes.length<24||![137,80,78,71,13,10,26,10].every((v,k)=>bytes[k]===v))throw Error('PNG-Datei ist beschädigt.');
  const view=new DataView(bytes.buffer);
  if(view.getUint32(16)*view.getUint32(20)>12000000)throw Error('Bitte die PNG-Datei auf maximal 12 Megapixel verkleinern.');
 }
 await saveDraft(i);
 const reserved=await rpc('prepare_attachment',{p_inspection_id:i.id,p_name:file.name,p_mime_type:file.type,p_size_bytes:file.size,p_point_key:form.elements.attach_point.value||null});
 db.attachments.push(reserved);
 try{
  check(await B.client.storage.from('abbate-container-files').upload(reserved.path,file,{contentType:file.type,upsert:false}));
  Object.assign(reserved,await rpc('commit_attachment',{p_attachment_id:reserved.id}));
  notify('Anlage gespeichert. Fotos können jetzt einem Mangel zugeordnet werden.');
 }catch(err){
  throw Error('Upload nicht bestätigt. Bitte aktualisieren und ausstehende Anlage vor erneutem Hochladen entfernen.');
 }finally{if(me)draw()}
}
async function remove(i,id){
 if(!confirm('Anlage aus dem Entwurf entfernen und den Entwurf speichern?'))return;
 const a=get('attachments',id);
 await saveDraft(i);
 const updated=await rpc('remove_attachment',{p_attachment_id:id});
 Object.assign(a,updated);draw();
 if(updated.can_delete_storage)check(await B.client.storage.from('abbate-container-files').remove([a.path]));
 notify('Anlage entfernt.');
}
function appendBlock(sel,html){
 const el=document.querySelector(sel);
 el.insertAdjacentHTML('beforeend',html);el.lastElementChild.scrollIntoView({block:'center'});
 if(dialog.open)editDirty=true;else dirty=true;
}
async function action({action:a,id,extra},button){
 const i=page==='inspect'?get('inspections',current):null;
 if(i&&['drop','measure','defect'].includes(a))shell.querySelector('#inspection').elements.confirmed.checked=false;
 if(dialog.querySelector('.recordView')&&a!=='close')closeModal();
 switch(a){
  case 'nav':return go(id);
  case 'detail':case 'inspect':return go(a,id);
  case 'refresh':if(leave()){await refresh();dirty=false}return;
  case 'logout':
   if(leave()){check(await B.client.auth.signOut({scope:'local'}));gate('Abgemeldet.');location.replace('./konto.html')}return;
  case 'close':if(!editDirty||confirm('Eingaben verwerfen?'))closeModal();return;
  case 'edit':return edit(id,extra);
  case 'addPoint':return appendBlock('#points',point());
  case 'drop':
   if(!confirm('Eintrag entfernen?'))return;
   button.closest('.block').remove();if(dialog.open)editDirty=true;else dirty=true;return;
  case 'start':return start(id,extra);
  case 'orderStart':return start('','',id);
  case 'repair':return repair(get('inspections',id),extra);
  case 'defect':
   if(id){const el=[...shell.querySelectorAll('[data-answer]')].find(x=>x.dataset.answer===id);el.querySelector('select').value='defect'}
   return appendBlock('#defects',defectBlock(i,{point_key:id}));
  case 'measure':return appendBlock('#measurements',measurement(i));
  case 'upload':return upload(i);
  case 'remove':return remove(i,id);
  case 'file':{
   const a=get('attachments',id),stamp=epoch;
   const file=check(await B.client.storage.from('abbate-container-files').download(a.path));
   if(stamp===epoch)download(file,a.name);return;
  }
  case 'save':await saveDraft(i);return notify('Entwurf gespeichert.');
  case 'pdf':return pdf(id);
  case 'preview':await saveDraft(i);return pdf(i.id,true);
  case 'finish':{
   if(!confirm('Prüfung verbindlich abschließen? Spätere Änderungen sind nur als Revision möglich.'))return;
   await saveDraft(i);
   const report=await rpc('finalize_inspection',{p_inspection_id:i.id,p_expected_version:i.version});
   db.reports.unshift(report);
   Object.assign(i,{status:'finalized',version:i.version+1,report_number:report.report_number,report_revision:report.revision,finalized_at:report.created_at,inspection_date:i.payload.inspection_date,next_due_on:i.payload.next_due_on,technical_result:i.payload.technical_result,operational_fitness:i.payload.operational_fitness});
   draw();window.scrollTo(0,0);
   try{await pdf(report.id)}catch(err){throw Error('Prüfung abgeschlossen. PDF im Archiv erneut anfordern. '+err.message)}
   return;
  }
  case 'revise':case 'void':return changeStatus(i,a);
 }
}
document.addEventListener('click',event=>{
 const button=event.target.closest('button[data-action]');
 if(!button||button.disabled||locked)return;
 const {action:a,id}=button.dataset;
 if(page==='home'&&me){
  switch(a){
   case 'row':
    plan.selected=id;updatePlan('.task[aria-pressed=true]');
    if(matchMedia('(max-width:976px)').matches)showRecord();
    return;
   case 'expandRecord':return showRecord();
   case 'searchPlan':
    plan.search=!plan.search;
    if(!plan.search){plan.query='';plan.index=0}
    return updatePlan(plan.search?'#planSearch':'[data-action=searchPlan]');
   case 'resetPlan':
    Object.assign(plan,{query:'',index:0,search:false,filter:'all'});return updatePlan('.tab.active');
   case 'filter':
    plan.filter=id;plan.index=0;return updatePlan('.tab.active');
   case 'sortPlan':
    plan.descending=!plan.descending;plan.index=0;return updatePlan('[data-action=sortPlan]');
   case 'page':
    plan.index=Number(id);updatePlan('.pageBtn.active');
    shell.querySelector('.tools').scrollIntoView({block:'nearest'});return;
  }
 }
 run(()=>action(button.dataset,button));
});
dialog.addEventListener('submit',e=>{
 e.preventDefault();const form=e.target;
 const values=Object.fromEntries(new FormData(form));dialog.querySelector('.error').textContent='';
 run(()=>submitModal(form,values));
});
dialog.addEventListener('cancel',e=>{e.preventDefault();if(!locked&&(!editDirty||confirm('Eingaben verwerfen?')))closeModal()});
dialog.addEventListener('input',()=>{editDirty=true});
dialog.addEventListener('change',e=>{
 if(e.target.name==='asset_type'&&dialog.querySelector('#sections'))dialog.querySelector('#sections').hidden=e.target.value!=='presse';
});
shell.addEventListener('submit',event=>event.preventDefault());
shell.addEventListener('input',e=>{
 if(e.target.id==='planSearch'){
  plan.query=e.target.value;plan.index=0;
  const template=document.createElement('template');
  template.innerHTML=planBody();
  for(const s of ['#list','.pager','#record'])shell.querySelector(s).replaceWith(template.content.querySelector(s));
 }else if(e.target.id==='search'){
  const q=e.target.value.toLocaleLowerCase('de').trim();let count=0;
  for(const row of shell.querySelectorAll('#rows>.item')){row.hidden=!row.textContent.toLocaleLowerCase('de').includes(q);if(!row.hidden)count++}
  shell.querySelector('#none').hidden=!!count;
 }else if(e.target.closest('#inspection')){
  dirty=true;
  if(!['confirmed','signature_text'].includes(e.target.name))e.target.form.elements.confirmed.checked=false;
 }
});
window.addEventListener('beforeunload',event=>{if(dirty||editDirty){event.preventDefault();event.returnValue=''}});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
if(!B?.client)gate('Die Anmeldung konnte nicht geladen werden. Bitte die Seite neu laden.');
else{
 B.client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||me&&session?.user?.id&&session.user.id!==me.id)gate('Bitte erneut anmelden.')});
 run(async()=>{try{await refresh()}catch(e){gate('Daten konnten nicht geladen werden. Bitte Verbindung und Anmeldung prüfen.')}});
}
})();
