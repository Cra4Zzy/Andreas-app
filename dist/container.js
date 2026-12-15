'use strict';
(() => {
const B=globalThis.ABBATE_BACKEND, shell=document.querySelector('#shell'), dialog=document.querySelector('dialog'), toast=document.querySelector('#toast');
const tables=['clients','assets','orders','templates','inspections','reports','repairs','attachments'];
const labels={home:'Übersicht',assets:'Containerbestand',clients:'Kunden & Standorte',orders:'Prüfaufträge',inspections:'Prüfungen',defects:'Mängel & Nachprüfungen',reports:'Prüfberichte',templates:'Prüfvorlagen'};
const titles={clients:'Kunde',assets:'Container',orders:'Auftrag',templates:'Prüfvorlage'};
const types={abroll:'Abrollcontainer',absetz:'Absetzcontainer',presse:'Mobile Behälterpresse'};
const kinds={recurring:'Wiederkehrende Prüfung',initial:'Erstprüfung',after_repair:'Nach Reparatur',extraordinary:'Außerordentliche Prüfung',reinspection:'Nachprüfung'};
const results={pending:'Noch offen',passed:'Bestanden',failed:'Nicht bestanden',incomplete:'Unvollständig'};
const orderStatus={planned:'Geplant',in_progress:'In Arbeit',completed:'Abgeschlossen',cancelled:'Storniert'};
const severity={minor:'Gering',major:'Erheblich',critical:'Sicherheitsrelevant'};
const sections={mechanical:'Mechanik',hydraulic:'Hydraulik',electrical:'Elektrik'};
const icons={
 home:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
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
const art=`<svg class="art" viewBox="0 0 330 170" aria-hidden="true"><g fill="none" stroke="#f4d28e" stroke-width="1.7" stroke-linejoin="round"><path opacity=".3" stroke-dasharray="4 5" d="M5 141 300 57M18 160 320 74M14 119l110 48M210 50l109 43M16 79V24m287 20V3M11 22 230 1"/><path fill="#28584b" d="m19 76 189-50 96 24-23 74-176 39z"/><path fill="#3c685a" d="m19 76 94 30 191-56-96-24z"/><path fill="#133b31" d="m36 76 171-44 78 19-172 48z"/><path d="m20 82 92 31 189-57M113 106l-8 57m-2-47-5 38-48-21-19-43zM114 154l165-37 14-54-170 51zM49 89l16 48m-1-43 12 48m4-43 6 47M54 72l153-39 1 40m0-31 60 15"/><g stroke-width="4">${Array.from({length:7},(_,i)=>`<path d="m${137+i*22} ${111-i*6.53} -${8+i} ${39+i*1.35}"/>`).join('')}</g><path d="m80 105 13 5-2 10-12-5zM64 143v6l10 5 6-3m175-22v5l-10 3-6-3"/></g></svg>`;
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
function dashboard(){
 const due=dueList().filter(i=>i.next_due_on<=new Date(Date.parse(today())+30*86400000).toISOString().slice(0,10));
 const drafts=db.inspections.filter(i=>i.status==='draft');
 const flaws=findings().filter(x=>!x.reviewed&&!x.repairs.length);
 const stats=[['assets','Container',active('assets').length,'assets'],['due','Fällig in 30 Tagen',due.length,'orders','amber'],['inspections','In Bearbeitung',drafts.length,'inspections'],['defects','Mängel ohne Reparatur',flaws.length,'defects','red']];
 const setup=!active('clients').length?'clients':!active('assets').length?'assets':!active('templates').some(t=>t.approved_at&&active('assets').some(a=>a.asset_type===t.asset_type))?'templates':null;
 const steps={clients:['Kunden anlegen','Lege zuerst den Auftraggeber an. Danach kannst du seine Container und Prüfaufträge zuordnen.'],assets:['Container erfassen','Übernimm die vorhandene Containernummer und ordne den Container einem Kunden zu.'],templates:['Prüfvorlage erstellen','Hinterlege die Prüfpunkte für die jeweilige Bauart. Vor dem Einsatz ist eine fachliche Freigabe erforderlich.']};
 const link=(key,t)=>btn('nav',t,'next','flat',key);
 return `<div class="stats">${stats.map(([key,label,n,ic,c])=>`<button class="stat" data-action="nav" data-id="${key}"><span><small>${label}</small><strong>${n}</strong></span><span class="boxIcon ${c||''}">${icon(ic)}</span></button>`).join('')}</div>
 ${setup?`<section class="hero"><div><span class="kicker">Einrichtung · Schritt ${Object.keys(steps).indexOf(setup)+1} von 3</span><h2>${steps[setup][0]}</h2><p>${steps[setup][1]}</p>${btn('edit',steps[setup][0],'plus','',setup)}</div>${art}</section>`:''}
 <div class="cols"><div class="stack">${panel('Anstehende Prüfungen',due.slice(0,5).map(dueRow).join('')||empty('orders','Keine anstehenden Termine','Hier erscheinen überfällige und in den nächsten 30 Tagen fällige Prüfungen.'),link('due','Alle Fristen'))}
 ${panel('Letzte Prüfberichte',db.reports.slice(0,4).map(reportRow).join('')||empty('reports','Noch keine Berichte','Abgeschlossene Prüfungen werden hier mit ihrer Berichtsnummer abgelegt.'),link('reports','Archiv'))}</div>
 <div class="stack">${panel('Entwürfe',drafts.slice(0,5).map(inspectRow).join('')||empty('inspections','Keine offenen Entwürfe','Begonnene Prüfungen kannst du hier fortsetzen.'),link('inspections','Alle Prüfungen'))}
 ${panel('Prüfaufträge',active('orders').filter(o=>['planned','in_progress'].includes(o.status)).slice(0,5).map(o=>masterRow('orders',o)).join('')||empty('orders','Keine offenen Aufträge','Plane den nächsten Einsatz für einen Kunden.',btn('edit','Auftrag anlegen','plus','','orders')),link('orders','Alle Aufträge'))}</div></div>`;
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
 const title=page==='home'?'Containerprüfungen':edit?inspectTitle(obj):detail?'Container '+obj.container_number:labels[page]||'Prüffristen';
 const actions=edit?btn('nav','Alle Prüfungen','back','','inspections'):detail?btn('nav','Bestand','back','','assets')+startBtn(obj.id):titles[page]?btn('edit',titles[page]+' anlegen','plus','primary',page):startBtn();
 const tab=edit?'inspections':detail||page==='due'?'assets':page;
 shell.innerHTML=`<aside><div class="brand">Abbate<b>.</b><small>Prüfservice</small></div><span class="kicker">Arbeitsbereich</span><nav aria-label="Prüfservice">${Object.entries(labels).map(([k,t])=>`<button data-action="nav" data-id="${k}" ${tab===k?'aria-current="page"':''}>${icon(k)}${t}</button>`).join('')}</nav><footer><div class="person"><span class="avatar">${esc(me.name?.slice(0,1)||'A')}</span><div>${esc(me.name)}<small>Administration</small></div></div>${btn('logout','Abmelden','exit')}</footer></aside>
 <main class="work"><header><nav class="switch" aria-label="Arbeitsbereich"><a href="./verwaltung.html">Schulungsverwaltung</a><span aria-current="page">Containerprüfungen</span></nav><div class="actions">${btn('refresh','Aktualisieren','sync','flat refresh')}${btn('logout','Abmelden','exit','flat mobile')}</div></header>
 <div class="top"><div><span class="kicker">Abbate Prüfservice</span><h1>${esc(title)}</h1>${page==='home'?'<p>Bestand, Prüfungen und Berichte an einem Ort.</p>':''}</div><div class="actions">${actions}</div></div>
 ${page==='home'?dashboard():detail?assetFile(obj):edit?inspection(obj):list()}</main>`;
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
 submitModal=fn;editDirty=false;toast.hidden=true;
 dialog.innerHTML=`<form autocomplete="off"><div class="top"><h2 id="modal-title">${esc(title)}</h2>${btn('close','Schließen','close','flat')}</div>${body}<div class="error" role="alert"></div><div class="actions">${btn('close','Abbrechen')}<button class="btn primary" type="submit">${esc(save)}</button></div></form>`;
 dialog.showModal();
}
function closeModal(){editDirty=false;submitModal=null;dialog.close();dialog.replaceChildren()}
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
 if(button&&!button.disabled)run(()=>action(button.dataset,button));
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
 if(e.target.id==='search'){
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
