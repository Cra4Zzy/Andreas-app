'use strict';
(() => {
  const B=globalThis.ABBATE_BACKEND,M=globalThis.ABBATE_ACCOUNTS,view=document.body.dataset.view,root=document.querySelector('#portal-content');
  const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function validBirthDate(value){
    const v=String(value||'');
    if(!M.dateOK(v)||v<'1900-01-01'||v>M.today())throw Error('Bitte ein gültiges Geburtsdatum angeben.');
    return v;
  }
  function birthDateField(value=''){
    return '<label>Geburtsdatum<input type="date" name="birthDate" min="1900-01-01" max="'+M.today()+'" value="'+safe(value)+'" required autocomplete="bday" aria-describedby="birth-date-hint"><small id="birth-date-hint" class="portal-hint">Wichtig für deine Prüfungs- und Schulungszertifikate. Bitte gib dein tatsächliches Geburtsdatum an.</small></label>';
  }
  function participantOriginFields(p={}){
    const type=p.participantOrigin||'',org=type==='company'||type==='agency';
    const choices=[['private','Privatperson'],['company','Firma / Arbeitgeber'],['agency','Amt / Arbeitsagentur / Jobcenter']];
    return '<fieldset class="participant-origin-fieldset"><legend>Wie nimmst du teil?</legend><div class="participant-origin-options">'+choices.map(([key,label])=>'<label class="participant-origin-option"><input type="radio" name="participantOrigin" value="'+key+'" required '+(type===key?'checked':'')+'><span>'+label+'</span></label>').join('')+'</div><label data-origin-organization '+(org?'':'hidden')+'><span data-origin-company-label '+(type==='company'?'':'hidden')+'>Name der Firma</span><span data-origin-agency-label '+(type==='agency'?'':'hidden')+'>Name der Behörde / Stelle</span><input name="company" type="text" maxlength="120" autocomplete="organization" value="'+safe(p.company||'')+'" '+(org?'required':'disabled')+'></label></fieldset>';
  }
  function syncParticipantOrigin(form){
    if(!form)return;
    const type=form.querySelector('input[name="participantOrigin"]:checked')?.value;
    const org=type==='company'||type==='agency',label=form.querySelector('[data-origin-organization]');
    if(!label)return;
    label.hidden=!org;
    label.querySelector('[data-origin-company-label]').hidden=type!=='company';
    label.querySelector('[data-origin-agency-label]').hidden=type!=='agency';
    const input=label.querySelector('input');input.disabled=!org;input.required=org;
  }
  function participantOriginData(values){
    const participantOrigin=values.participantOrigin,company=participantOrigin==='private'?'':String(values.company||'').trim();
    const invalid=message=>{const e=Error(message);e.code='invalid_participant_origin';throw e;};
    if(!['private','company','agency'].includes(participantOrigin))invalid('Bitte wähle aus, wie du teilnimmst.');
    if(participantOrigin!=='private'&&(!company||company.length>120))invalid('Bitte den Namen der Firma oder Stelle eingeben (max. 120 Zeichen).');
    return {participantOrigin,company};
  }
  function originFilterMarkup(id,selected='all'){
    return '<label>Teilnahmeart<select id="'+id+'"><option value="all">Alle Teilnahmearten</option>'+['private','company','agency','unassigned'].map(key=>'<option value="'+key+'" '+(selected===key?'selected':'')+'>'+originLabel({participantOrigin:key})+'</option>').join('')+'</select></label>';
  }
  const day=value=>new Intl.DateTimeFormat(localStorage.getItem('abbate-language-v1')||'de',{dateStyle:'long'}).format(new Date(value+'T12:00:00'));
  let state,selected=null,search='',filter='all',originFilter='all',registrationSuccessEmail=null;
  let paymentQuery='';
  const paymentExpanded={reported:true,confirmed:false,open:false};
  let certStatus={signatureReady:false,mailReady:false}, certRecords=new Map(),examRows=[],examError=false,examPage=0;
  async function certCall(body){
    const {data,error}=await B.client.functions.invoke('abbate-certificates',{body});
    if(error){let detail;try{detail=await error.context?.json();}catch{}throw Error(detail?.error||'Zertifikatsdienst momentan nicht erreichbar.');}
    if(data?.error)throw Error(data.error);
    return data;
  }
  const annualRecord=r=>r.kind==='instruction'&&r.outcome==='attended'&&(r.title==='Jährliche Unterweisung · Unterweisungsnachweis'||!!globalThis.ABBATE_CERTIFICATES?.annualField(r.title));
  const certificateEligible=r=>r.kind==='exam'&&r.outcome==='passed'||annualRecord(r)||!!globalThis.ABBATE_CERTIFICATES?.specialRecord(r);
  async function load(){
    state=await B.state();certRecords=new Map();certStatus={signatureReady:false,mailReady:false};
    examRows=[];examError=false;
    if(!state.me||view==='login')return;
    if(view==='admin'&&B.isStaff(state.me)){try{examRows=await B.listExams();}catch{examError=true;}}
    if(view==='admin'&&state.me.role==='admin'){
      try{certStatus=await certCall({action:'status',school:state.me.school});}catch{certStatus.unavailable=true;}
    }
    try{
      const ids=state.completions.filter(r=>certificateEligible(r)&&!r.revokedAt).map(r=>r.id);
      for(let i=0;i<ids.length;i+=100){const result=await certCall({action:'list',ids:ids.slice(i,i+100)});for(const row of result.certificates||[])certRecords.set(row.completion_id,row);}
    }catch{certStatus.listUnavailable=true;certRecords.clear();}
  }
  function certificateFilename(person,record,reference){
    // Portable file names: preserve Unicode letters and numbers, remove path
    // separators and controls, and limit the total UTF-8 byte length.
    const component=(value,fallback,maxBytes)=>{
      const clean=String(value??'').normalize('NFC').replace(/[^\p{L}\p{M}\p{N}-]+/gu,'-').replace(/-+/g,'-').replace(/^-|-$/g,'')||fallback;
      let result='',length=0;
      for(const ch of clean){const cp=ch.codePointAt(0),size=cp<=127?1:cp<=2047?2:cp<=65535?3:4;if(length+size>maxBytes)break;result+=ch;length+=size;}
      return result.replace(/-+$/,'')||fallback;
    };
    const name=component(person?.name,'Teilnehmer',85);
    const title=component(record?.title,'Zertifikat',100);
    const ref=component(reference,'Referenz',40);
    return name+'_'+title+'_'+ref+'.pdf';
  }
  function downloadCertificate(data,person,record){
    if(!data.pdf||!data.reference)throw Error('Keine PDF erhalten.');
    const bytes=Uint8Array.from(atob(data.pdf),x=>x.charCodeAt(0));
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    const a=document.createElement('a');a.href=url;a.download=certificateFilename(person,record,data.reference);a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  function mailLabel(status){return ({accepted:'Vom Mailserver angenommen',sending:'Versand läuft – nicht erneut senden',uncertain:'Versand unklar – Postfach prüfen',not_sent:'Keine E-Mail versendet.'})[status]||'Keine E-Mail versendet.';}
  function mailFeedback(data){return mailLabel(data.mailStatus)+(data.mailError?' – '+data.mailError:'');}
  function canSendStored(stored){return !!stored&&!stored.invalidated_at&&(stored.mail_status!=='sending'||(!!stored.mail_attempted_at&&Date.now()-Date.parse(stored.mail_attempted_at)>600000));}
  function pairedRecord(r){
    const suffix=r.title.endsWith(' · Theorieprüfung')?' · Theorieprüfung':r.title.endsWith(' · Praxisprüfung')?' · Praxisprüfung':'';
    if(!suffix||r.kind!=='exam'||r.outcome!=='passed')return null;
    const target=r.title.slice(0,-suffix.length)+(suffix===' · Theorieprüfung'?' · Praxisprüfung':' · Theorieprüfung');
    const matches=state.completions.filter(x=>x.student===r.student&&x.title===target&&x.kind==='exam'&&x.outcome==='passed'&&!x.revokedAt&&x.completedAt===r.completedAt&&canSendStored(certRecords.get(x.id)));
    return matches.length===1?matches[0]:null;
  }
  function certActions(r,editable){
    if(!certificateEligible(r))return '';
    const stored=certRecords.get(r.id), admin=editable&&state.me?.role==='admin';
    if((!stored||stored.invalidated_at)&&globalThis.ABBATE_CERTIFICATES?.specialRecord(r))return admin?'<p class="portal-hint">'+(stored?'Gesperrt. Bitte dieselbe Vorlage mit korrigierten Angaben und demselben Schulungsdatum neu ausstellen.':'Noch nicht ausgestellt. Bitte dieselbe Vorlage mit demselben Schulungsdatum erneut öffnen.')+'</p>':'';
    if(!stored||stored.invalidated_at)return admin&&(r.title.endsWith(' · Theorieprüfung')||r.title.endsWith(' · Praxisprüfung')||annualRecord(r))?'<p class="portal-hint">'+(stored?'Altes PDF gesperrt – bitte mit dem aktuellen Namen neu ausstellen.':'')+'</p><button class="secondary" type="button" data-cert-issue="'+safe(r.id)+'" '+(!certStatus.signatureReady?'disabled':'')+'>'+(stored?'Zertifikat neu ausstellen':'Zertifikat ausstellen')+'</button>':'';
    const send=admin&&certStatus.mailReady&&canSendStored(stored)&&(stored.mail_status==='not_sent'||certStatus.resendV1);
    const pair=send&&certStatus.resendV1?pairedRecord(r):null;
    return '<div class="portal-actions"><button type="button" class="secondary" data-cert-download="'+safe(r.id)+'">Zertifikat als PDF</button>'+ (send?'<button type="button" class="secondary" data-cert-mail="'+safe(r.id)+'">'+(stored.mail_status==='not_sent'?'Per E-Mail versenden':'Erneut per E-Mail versenden')+'</button>':'')+(pair?'<button type="button" class="secondary" data-cert-mail-pair="'+safe(r.id)+'" data-pair-id="'+safe(pair.id)+'">Theorie &amp; Praxis gemeinsam versenden</button>':'')+'</div>'+(admin?'<p class="portal-hint">'+safe(mailLabel(stored.mail_status))+'</p><p class="portal-error" data-certificate-error role="alert"></p>':'');
  }
  function signaturePanel(){
    if(state.me?.role!=='admin')return '';
    return '<details class="portal-panel"><summary>Zertifikatseinstellungen</summary><p>Unterschrift: '+(certStatus.signatureReady?'Geschützt hinterlegt':certStatus.unavailable?'Status nicht verfügbar':'Noch nicht hinterlegt')+' · E-Mail: '+(certStatus.mailReady?'Konfiguriert':'Nicht konfiguriert')+'</p>'+(certStatus.testMailV1?'<div class="portal-actions"><button type="button" class="secondary" data-cert-test-mail '+(!certStatus.mailReady||!certStatus.signatureReady?'disabled':'')+'>Testzertifikat an mich senden</button></div><p class="portal-hint">Gabelstapler-Muster (nicht gültig) an '+safe(state.me.email)+'. Kein Schulungs- oder Prüfungseintrag.</p><p id="cert-test-mail-result" role="status" class="portal-hint"></p>':'')+'<form id="signature-form"><label>Freigegebene Originalunterschrift (PNG, max. 1 MB)<input type="file" name="signature" accept="image/png" required></label><label class="portal-consent"><input type="checkbox" name="authorized" value="yes" required> Ich bin zur Verwendung dieser Unterschrift für Zertifikate berechtigt.</label><button type="submit" class="secondary">Unterschrift geschützt speichern</button><p role="alert" class="portal-error"></p></form></details>';
  }
  function session(){return state?.me?.id;}
  function canManageRoles(){return state?.me?.role==='admin'&&state.me.id==='353aceca-8524-4a28-bbd2-3b1026ab323e';}
  function syncShell(){const link=document.querySelector('[data-nav="admin"]');if(link)link.hidden=!state?.me||!B.isStaff(state.me);document.body.dataset.authEntry=view==='login'&&!state?.me?'true':'false';}
  function notice(text){document.querySelector('#portal-status').textContent=text;}
  const uuid=()=>globalThis.crypto?.randomUUID?.()||'local-'+Date.now().toString(36)+'-'+Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
  
  function personStatus(person){
    if(person?.startExpiresAt&&M.access(person))return Date.parse(person.startExpiresAt)>Date.now()?'Erstanmeldung offen':'Startpasswort abgelaufen';
    return participantHasAccount(person)?(M.access(person)?'Aktiv':'Gesperrt'):'Ohne Lernkonto';}
  function badge(person){return `<span class="portal-badge ${participantHasAccount(person)?(M.access(person)?'active':person.access):'without-account'}">${safe(personStatus(person))}</span>`;}
  function recordCard(r,editable=false){return `<article class="portal-record" data-record-id="${safe(r.id)}"><div class="portal-record-top"><span>${safe(M.kinds[r.kind])}</span><span class="portal-result ${r.outcome}">${r.outcome==='failed'?'×':'✓'} ${safe(M.outcomes[r.outcome])}</span></div><h3>${safe(r.title)}</h3><dl><div><dt>Durchgeführt am</dt><dd>${day(r.completedAt)}</dd></div><div><dt>Erfasst durch</dt><dd>Fahrschule Abbate</dd></div><div><dt>Referenz</dt><dd>${safe(r.reference)}</dd></div></dl>${certActions(r,editable)}${editable?`<label class="portal-result-edit">Ergebnis ändern<select data-result="${safe(r.id)}">${Object.entries(M.outcomes).filter(([value])=>r.kind!=='exam'||value!=='attended').map(([value,label])=>`<option value="${value}" ${r.outcome===value?'selected':''}>${safe(label)}</option>`).join('')}</select></label><button class="portal-text" data-revoke="${safe(r.id)}">Fehleintrag zurückziehen</button>`:''}</article>`;}
  let resendUntil=0,resendBusy=false;
  function resendControl(){return '<button type="button" class="secondary" data-resend-confirmation '+(resendBusy||Date.now()<resendUntil?'disabled':'')+'>Bestätigungs-E-Mail erneut senden</button><p class="portal-hint" data-resend-status role="status" aria-live="polite"></p>';}
  function syncResendControls(){root.querySelectorAll('[data-resend-confirmation]').forEach(b=>{b.disabled=resendBusy||Date.now()<resendUntil;});syncAuthNavigation();}
  async function resendConfirmation(){
    if(view!=='login'||state?.me||resendBusy||Date.now()<resendUntil)return;
    const input=root.querySelector('#login-form [name="email"]');
    if(input&&!input.reportValidity()){input.focus();return;}
    const email=(input?.value||registrationSuccessEmail||'').trim();if(!email)return;
    const show=text=>{const status=root.querySelector('[data-resend-status]');if(status)status.textContent=text;notice(text);};
    if(!email.includes('@')){show('Bei einem Benutzernamen erhältst du dein Startpasswort direkt bei der Fahrschule.');return;}
    resendBusy=true;resendUntil=Date.now()+60000;syncResendControls();
    show('Bestätigungs-E-Mail wird angefordert …');
    try{
      const {error}=await B.client.auth.resend({type:'signup',email,options:{emailRedirectTo:globalThis.ABBATE_CONFIG.portalUrl}});
      if(error)throw error;
      show('Falls deine E-Mail-Adresse noch nicht bestätigt ist, erhältst du einen neuen Bestätigungslink. Bitte prüfe auch deinen Spamordner.');
    }catch(error){
      const text=String(error?.message||'');
      if(error?.status===429||/rate_limit/.test(error?.code||'')||/you can only request this after/i.test(text)){
        const seconds=Number(text.match(/after\s+(\d+)\s+seconds?/i)?.[1]||0);
        resendUntil=Math.max(resendUntil,Date.now()+Math.min(3600,seconds)*1000);
        show('Bitte warte, bevor du eine weitere E-Mail anforderst. Prüfe in der Zwischenzeit deinen Spamordner.');
      }else show('Die E-Mail konnte momentan nicht angefordert werden. Bitte versuche es später erneut oder wende dich an die Fahrschule.');
    }finally{resendBusy=false;syncResendControls();setTimeout(syncResendControls,Math.max(0,resendUntil-Date.now())+100);}
  }
  function registrationEmailProblem(value){
    const email=String(value??'').trim();
    if(email.length>254||!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email))return 'E-Mail-Adresse prüfen! Bitte überprüfe die Schreibweise deiner E-Mail-Adresse.';
    const domain=email.slice(email.lastIndexOf('@')+1).toLowerCase();
    const typos=new Set(['gmai.com','gmil.com','gmal.com','gmaill.com','gmali.com','gamil.com','gmaikl.com','gmail.con','gmail.co','gmail.comm','gmail.om','gmailcom','outlok.com','outllook.com','outlook.con','hotmai.com','hotmil.com','hotmail.con','yaho.com','yahoo.con','gmx.d','web.d']);
    return typos.has(domain)?'E-Mail-Adresse prüfen! Bitte überprüfe die Schreibweise deiner E-Mail-Adresse.':'';
  }
  function registrationEmailServerProblem(error){
    const code=String(error?.code||'');
    const message=String(error?.message||'');
    if(code==='email_address_invalid'||/invalid email address|email address.*(?:is invalid|is not valid)|unable to validate email address|user unknown|recipient address rejected|blocked address pattern/i.test(message))return 'E-Mail-Adresse prüfen! Bitte überprüfe die Schreibweise deiner E-Mail-Adresse.';
    if(code==='email_address_not_authorized'||/email.*not authorized/i.test(message))return '';
    if(/error sending confirmation email|failed to send confirmation email|error sending email|smtp error/i.test(message))return 'Bestätigungs-E-Mail konnte nicht versendet werden. Bitte überprüfe deine E-Mail-Adresse und versuche es später erneut.';
    return '';
  }
  function showRegistrationEmailProblem(input,message){
    const alert=input.closest('#register-form')?.querySelector('#register-error');
    if(!alert)return;
    if(message){
      input.setAttribute('aria-invalid','true');
      alert.dataset.emailError='true';
      alert.textContent=message;
    }else if(alert.dataset.emailError==='true'){
      input.removeAttribute('aria-invalid');
      delete alert.dataset.emailError;
      alert.textContent='';
    }
  }
  function registrationNames(values){
    const first_name=String(values.firstName??'').trim();
    const last_name=String(values.lastName??'').trim();
    const display_name=first_name+' '+last_name;
    if(!first_name||!last_name||display_name.length>120){
      const error=new Error('Bitte gib Vor- und Nachname ein (zusammen maximal 120 Zeichen).');
      error.code='invalid_registration_name';throw error;
    }
    return {first_name,last_name,display_name};
  }
  function syncAuthNavigation(){
    const busy=resendBusy||!!root.querySelector('[data-auth-entry] form[data-busy="true"]');
    root.querySelectorAll('button[data-auth-view]').forEach(button=>{button.disabled=busy;});
  }
  function selectAuthView(mode,focus=true){
    const entry=root.querySelector('[data-auth-entry]');
    if(view!=='login'||state?.me||!entry||!['choice','login','register'].includes(mode))return;
    if(resendBusy||entry.querySelector('form[data-busy="true"]'))return;
    entry.dataset.authScreen=mode;
    entry.querySelectorAll('[data-auth-panel]').forEach(panel=>{panel.hidden=panel.dataset.authPanel!==mode;});
    if(focus){
      const title=entry.querySelector('[data-auth-panel="'+mode+'"] [data-auth-title]');
      title?.focus({preventScroll:true});
      entry.querySelector('[data-auth-panel="'+mode+'"]')?.scrollIntoView?.({block:'start',behavior:'auto'});
    }
  }
  function login(){
    // Keep typed credentials and the selected view in the DOM when the user
    // returns from a password manager or another tab. Never persist them.
    if(root.querySelector('[data-auth-entry]'))return;
    root.innerHTML=`<div class="portal-auth-entry" data-auth-entry data-auth-screen="choice">
      <section data-auth-panel="choice" aria-labelledby="auth-choice-title">
        <header class="portal-auth-heading">
          <span class="portal-eyebrow">Willkommen im Lernraum</span>
          <h1 id="auth-choice-title" data-auth-title tabindex="-1">Wie möchtest du starten?</h1>
          <p>Wähle den passenden Zugang für dich.</p>
        </header>
        <div class="portal-auth-choices">
          <section class="portal-auth-card portal-auth-card-new" aria-labelledby="auth-new-title">
            <svg class="portal-auth-icon" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="5"/><path d="M2 28v-3a10 10 0 0 1 20 0v3M26 10v10M21 15h10"/></svg>
            <h2 id="auth-new-title">Ich bin neu hier</h2>
            <p>Erstelle zuerst dein persönliches Konto.</p>
            <button type="button" class="primary portal-auth-register-button portal-auth-choice-button" data-auth-view="register"><span>Neues Konto erstellen</span><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
            <small class="portal-auth-card-note">Danach E-Mail-Adresse bestätigen.</small>
          </section>
          <section class="portal-auth-card" aria-labelledby="auth-existing-title">
            <svg class="portal-auth-icon" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="5"/><path d="M2 28v-3a10 10 0 0 1 20 0v3M22 14l3 3 6-7"/></svg>
            <h2 id="auth-existing-title">Ich habe bereits ein Konto</h2>
            <p>Melde dich mit deiner E-Mail-Adresse oder deinem Benutzernamen an.</p>
            <button type="button" class="primary portal-auth-choice-button" data-auth-view="login"><span>Einloggen</span><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
            <button type="button" class="portal-text portal-auth-card-note" data-recovery>Passwort vergessen?</button>
          </section>
        </div>
        <p class="portal-auth-device-note">Ein Konto für alle Geräte.</p>
      </section>
      <section class="portal-panel portal-auth-form" data-auth-panel="login" aria-labelledby="auth-login-title" hidden><button type="button" class="portal-text portal-auth-back" data-auth-view="choice"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19 12H5M11 6l-6 6 6 6"/></svg><span>Zurück zur Auswahl</span></button><span class="portal-eyebrow">Bestehendes Konto</span><h1 id="auth-login-title" data-auth-title tabindex="-1">Einloggen</h1><p class="portal-auth-intro">Melde dich mit deiner E-Mail-Adresse oder deinem Benutzernamen an.</p><form id="login-form"><label>E-Mail oder Benutzername<input type="text" autocapitalize="none" spellcheck="false" name="email" required autocomplete="username" maxlength="254"></label><label>Passwort<input type="password" name="password" required autocomplete="current-password"></label>
          <fieldset hidden disabled data-first-password style="border:0;margin:0;padding:0;min-width:0">
            <legend>Eigenes Passwort festlegen</legend>
            <p class="portal-hint">Dein Startpasswort ist nur einmal gültig. Wähle mindestens 12 Zeichen für dein persönliches Passwort.</p>
            <label style="display:grid;margin:12px 0">Neues Passwort<input name="newPassword" type="password" minlength="12" maxlength="72" autocomplete="new-password" required></label>
            <label>Passwort wiederholen<input name="repeatPassword" type="password" minlength="12" maxlength="72" autocomplete="new-password" required></label>
          </fieldset><button class="primary" type="submit">Einloggen</button><p role="alert" class="portal-error"></p></form><div class="portal-actions"><button class="portal-text" data-recovery>Passwort vergessen?</button>${resendControl()}</div><p class="portal-auth-switch"><span>Noch kein Konto?</span> <button type="button" class="portal-text" data-auth-view="register">Neues Konto erstellen</button></p></section>
      <section class="portal-panel portal-auth-form portal-auth-registration" data-auth-panel="register" aria-labelledby="auth-register-title" hidden><button type="button" class="portal-text portal-auth-back" data-auth-view="choice"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19 12H5M11 6l-6 6 6 6"/></svg><span>Zurück zur Auswahl</span></button><span class="portal-eyebrow">Ich bin neu hier</span><h1 id="auth-register-title" data-auth-title tabindex="-1">Neues Konto erstellen</h1><p class="portal-hint">Die Registrierung ist kostenfrei. <strong>Wichtig:</strong> Nach dem Absenden musst du deine E-Mail-Adresse über einen Link in deinem Postfach bestätigen. Erst danach kannst du dich anmelden. Nach der Bestätigung steht dir der Lernzugang direkt zur Verfügung. Es entsteht kein Abonnement.</p><aside class="portal-spam-warning"><strong>Wichtig: Spamordner prüfen!</strong><p>Die Bestätigungs-E-Mail kann im Spamordner landen. Verschiebe sie gegebenenfalls in den Posteingang und öffne dort den Bestätigungslink.</p></aside><form id="register-form"><p class="portal-hint"><strong>Wichtig für deine Prüfung: Gib deinen echten und vollständigen Vor- und Nachnamen an, wie er auf deinem Ausweis steht. Keine Spitznamen.</strong></p><label>Vorname<input name="firstName" type="text" maxlength="120" required autocomplete="given-name"></label><label>Nachname<input name="lastName" type="text" maxlength="120" required autocomplete="family-name"></label>${birthDateField()}${participantOriginFields()}<label>E-Mail-Adresse<input name="email" type="email" maxlength="254" required autocomplete="email" autocapitalize="none" spellcheck="false" aria-describedby="register-error"></label><label>Passwort<input name="password" type="password" minlength="12" required autocomplete="new-password" aria-describedby="password-hint"></label><p id="password-hint" class="portal-hint">Mindestens 12 Zeichen. Verwende ein eigenes, sicheres Passwort.</p><label class="portal-consent"><input type="checkbox" name="termsAccepted" value="yes" required> <span>Ich akzeptiere die <a href="./agb.html" target="_blank" rel="noopener">AGB und Nutzungsbedingungen</a> (Fassung 28.11.2026).</span></label><p class="portal-hint">Unsere <a href="./datenschutz.html" target="_blank" rel="noopener">Datenschutzerklärung</a> und Informationen zu <a href="./widerruf.html" target="_blank" rel="noopener">Widerruf und Verbraucherrechten</a> kannst du jederzeit einsehen. Die Registrierung ist kostenlos und keine Bestellung.</p><button class="primary portal-auth-register-button" type="submit">Konto registrieren</button><p id="register-error" role="alert" class="portal-error"></p></form><p class="portal-auth-switch"><span>Bereits registriert?</span> <button type="button" class="portal-text" data-auth-view="login">Einloggen</button></p></section>
    </div>`;
    if(location.hash==='#registrieren')selectAuthView('register',false);
    else if(location.hash==='#anmelden'||location.search==='?next=verwaltung')selectAuthView('login',false);
  }
  function registrationComplete(email){
    // Do not hide the next steps in a short-lived toast: successful signup still requires e-mail confirmation.
    notice('');
    root.innerHTML=`<section class="portal-registration-complete" aria-labelledby="registration-complete-title">
      <div class="portal-registration-complete__icon" aria-hidden="true">✓</div>
      <span class="portal-eyebrow">Registrierungsanfrage eingegangen</span>
      <h1 id="registration-complete-title" tabindex="-1">Fast geschafft!<br>E-Mail bestätigen.</h1>
      <p class="portal-registration-complete__lead"><strong>Deine Anmeldung ist noch nicht abgeschlossen.</strong> Öffne den Bestätigungslink, den du per E-Mail erhältst. Ohne diese Bestätigung kannst du dich noch nicht anmelden.</p>
      <p class="portal-registration-complete__address">Bitte prüfe das Postfach von <strong>${safe(email)}</strong>.</p>
      <aside class="portal-spam-warning"><strong>Wichtig: Spamordner prüfen!</strong><p>Die Bestätigungs-E-Mail kann im Spamordner landen. Verschiebe sie gegebenenfalls in den Posteingang und öffne dort den Bestätigungslink.</p></aside>
      <ol class="portal-registration-complete__steps">
        <li class="done"><span class="portal-registration-complete__step-num">✓</span><div><strong>1. Registrierungsanfrage abgeschickt</strong><span>Deine Anfrage wurde angenommen.</span></div></li>
        <li class="current"><span class="portal-registration-complete__step-num">2</span><div><strong>2. E-Mail-Adresse bestätigen</strong><span>Öffne die E-Mail und klicke auf den Bestätigungslink.</span></div></li>
        <li><span class="portal-registration-complete__step-num">3</span><div><strong>3. Direkt mit dem Lernen beginnen</strong><span>Nach der Bestätigung kannst du dich anmelden, lernen und Theorieprüfungen ablegen.</span></div></li>
      </ol>
      <div class="portal-registration-complete__help"><strong>Keine E-Mail gefunden?</strong><p>Bitte prüfe auch deinen Spamordner und gib der Zustellung etwas Zeit. <strong>Registriere dich nicht erneut.</strong> </p>${resendControl()}</div>
      <a class="primary" href="./konto.html">Nach der Bestätigung zur Anmeldung ↗</a>
    </section>`;
    root.querySelector('#registration-complete-title')?.focus();
  }
  function recovery(){root.innerHTML=`<section class="portal-empty"><span class="portal-eyebrow">Dein Zugang</span><h1>Passwort zurücksetzen.</h1><p>Mit einem Benutzernamen erhältst du ein neues Startpasswort direkt bei der Fahrschule. Bei einem E-Mail-Konto senden wir dir einen Link.</p><form id="recovery-form"><label>E-Mail-Adresse<input name="email" type="email" required autocomplete="email"></label><button class="primary">Link anfordern</button><p role="alert" class="portal-error"></p></form><a class="portal-text" href="./konto.html">Zur Anmeldung</a></section>`;}
  function newPassword(){root.innerHTML=`<section class="portal-empty"><h1>Dein neues Passwort.</h1><form id="password-form"><label>Neues Passwort<input name="password" type="password" minlength="12" required autocomplete="new-password"></label><button class="primary">Passwort speichern</button><p role="alert" class="portal-error"></p></form></section>`;}
  function termsGate(){root.innerHTML=`<section class="portal-empty"><span class="portal-eyebrow">Dein Zugang</span><h1>Aktuelle Nutzungsbedingungen.</h1><p>Bevor du deinen Lernraum weiter nutzt, bestätige bitte die <a href="./agb.html" target="_blank" rel="noopener">AGB und Nutzungsbedingungen</a> (Stand 28.11.2026). Die <a href="./datenschutz.html" target="_blank" rel="noopener">Datenschutzerklärung</a> und <a href="./widerruf.html" target="_blank" rel="noopener">Widerrufsinformationen</a> findest du jederzeit hier.</p><form id="terms-form"><label class="portal-consent"><input type="checkbox" name="termsAccepted" value="yes" required> <span>Ich akzeptiere die AGB vom 28.11.2026.</span></label><button class="primary" type="submit">Weiter zum Lernraum</button><p role="alert" class="portal-error"></p></form><button class="portal-text" data-logout>Abmelden</button></section>`;}
  function settings(){const p=state.me;root.innerHTML=`<section class="portal-login-heading"><span class="portal-eyebrow">Dein Konto</span><h1>${safe(p.name)}</h1><p>${p.role==='learner'?'<strong class="abbate-company-name">'+safe(originDisplay(p))+'</strong> · ':''}${safe(p.loginName||p.email)}</p></section>${p.role==='learner'?('<section class="portal-panel abbate-company-editor"><h2>Mein Geburtsdatum</h2>'+ (p.birthDate?'<p>'+safe(p.birthDate.split('-').reverse().join('.'))+'</p><p class="portal-hint">Bei einer Korrektur bitte an die Fahrschule wenden.</p>':'<form id="self-birth-date-form">'+birthDateField()+'<button type="submit" class="secondary">Geburtsdatum speichern</button><p class="portal-error" role="alert"></p></form>')+'</section>'):''}${p.role==='learner'?'<section class="portal-panel abbate-company-editor"><h2>Meine Teilnahmeart</h2><p class="portal-hint">Deine Angaben sind für die Fahrschule in der Teilnehmerverwaltung sichtbar.</p><form id="self-company-form">'+participantOriginFields(p)+'<button type="submit" class="secondary">Angaben speichern</button><p class="portal-error" role="alert"></p></form></section>':''}<div class="portal-actions"><a class="primary" href="./nachweise.html">Meine Schulungen</a><a class="secondary" href="./index.html">Zum Lernen</a>${B.isStaff(p)?'<a class="secondary" href="./verwaltung.html">Verwaltung öffnen</a>':''}<button class="secondary" data-logout>Abmelden</button></div><section class="portal-panel portal-history"><h2>Passwort ändern</h2><form id="change-password-form"><label>Aktuelles Passwort<input name="current" type="password" required autocomplete="current-password"></label><label>Neues Passwort<input name="password" type="password" minlength="12" required autocomplete="new-password"></label><button class="secondary">Neues Passwort speichern</button><p class="portal-error" role="alert"></p></form></section>${p.role==='learner'?`<details class="portal-delete"><summary>Konto und persönliche Daten löschen</summary><p>Dein Zugang, deine Schulungs- und Prüfungseinträge sowie dein Lernfortschritt werden endgültig entfernt. Du kannst dich anschließend nicht mehr mit diesem Konto anmelden.</p><form id="self-delete-form"><label>Dein Passwort zur Bestätigung<input name="password" type="password" required autocomplete="current-password"></label><label class="portal-consent"><input type="checkbox" required> <span>Ich möchte mein Konto und alle zugehörigen Einträge endgültig löschen.</span></label><button class="portal-danger">Mein Konto endgültig löschen</button><p class="portal-error" role="alert"></p></form></details>`:'<p class="portal-hint">Mitarbeiterkonten werden durch den verantwortlichen Betreiber verwaltet.</p>'}`;}
  function paymentLabel(p){
    return ({open:'Zahlung offen',reported:'Zahlung gemeldet',confirmed:'Zahlung bestätigt'})[p?.payment]||'Zahlung offen';
  }
  function paymentBadge(p){
    return '<span class="abbate-payment-badge abbate-payment-'+safe(p?.payment||'open')+'">'+safe(paymentLabel(p))+'</span>';
  }
  function paymentPanel(p,manage=false){
    if(p.role!=='learner')return '';
    const status=p.payment||'open';
    const time=status==='confirmed'?p.paymentConfirmedAt:p.paymentReportedAt;
    const formatted=time?new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short'}).format(new Date(time)):'';
    const description=status==='confirmed'
      ?'Die Fahrschule hat den Zahlungseingang bestätigt.'
      :status==='reported'?'Die Zahlung wurde gemeldet. Die Fahrschule überprüft noch den tatsächlichen Eingang.'
      :'Es liegt noch keine bestätigte Zahlung vor.';
    const actions=manage&&state.me?.role==='admin'
      ?'<div class="portal-actions">'+(status==='confirmed'?'':'<button class="primary" type="button" data-payment-action="confirm" data-payment-person="'+safe(p.id)+'">Zahlung bestätigen</button>')+(status==='open'?'':'<button class="secondary" type="button" data-payment-action="reopen" data-payment-person="'+safe(p.id)+'">Auf offen zurücksetzen</button>')+'</div>'
      :!manage&&status==='open'&&state.me?.id===p.id
        ?'<button class="primary" type="button" data-payment-action="report" data-payment-person="'+safe(p.id)+'">Zahlung getätigt</button>'
        :'';
    return '<section class="abbate-payment-panel" aria-label="Zahlungsstatus"><div class="abbate-payment-heading"><div><span class="portal-eyebrow">Zahlungsübersicht</span><h2>Zahlungsstatus</h2></div>'+paymentBadge(p)+'</div><p>'+safe(description)+'</p>'+(formatted?'<small class="abbate-payment-date">'+safe(status==='confirmed'?'Bestätigt: ':'Gemeldet: ')+safe(formatted)+'</small>':'')+actions+'<p class="portal-hint">'+(manage?'Die Bestätigung dokumentiert den Zahlungseingang. Der Zahlungsstatus verändert den Lernzugang nicht automatisch.':'Die Meldung ist kein Zahlungsnachweis. Erst die Fahrschule bestätigt den Geldeingang. Der Lernzugang wird getrennt verwaltet.')+'</p></section>';
  }
  function reader(){
    const person=state.students.find(p=>p.id===session());
    if(!person){root.innerHTML=`<section class="portal-empty"><span class="portal-eyebrow">Persönlicher Schulungspass</span><h1>Bitte zuerst anmelden.</h1><p>Über deinen Zugang wird dein eigener Schulungsverlauf geladen.</p><a class="primary" href="./konto.html">Zur Anmeldung ↗</a></section>`;return;}
    const proof=M.ownPass(state,person.id);
    if(!proof){root.innerHTML=paymentPanel(person)+`<section class="portal-empty"><span class="portal-eyebrow">${safe(person.name)}</span><h1>Dein Zugang ist gesperrt.</h1><p>Bitte wende dich an deine Fahrschule. Deine bisherigen Einträge bleiben gespeichert.</p><a class="secondary" href="./konto.html#einstellungen">Konto verwalten oder löschen</a><button class="portal-text" data-logout>Abmelden</button></section>`;return;}
    const records=proof.records;
    root.innerHTML=paymentPanel(person)+`<section class="portal-identity"><div class="portal-avatar" aria-hidden="true">${safe(person.name.split(' ').map(x=>x[0]).slice(0,2).join(''))}</div><div><span class="portal-eyebrow">Dein persönlicher Schulungspass</span><h1>${safe(person.name)}</h1><p>Durchgeführte Schulungen, Unterweisungen und Prüfungen.</p></div></section><section class="portal-overview"><div><small>Dokumentierter Verlauf</small><strong>${records.length} <span>${records.length===1?'Eintrag':'Einträge'}</span></strong></div><div><small>Zuletzt durchgeführt</small><strong class="portal-date">${records[0]?day(records[0].completedAt):'Noch kein Eintrag'}</strong></div></section><section class="portal-history"><div class="portal-section-title"><div><span class="portal-eyebrow">Von deiner Fahrschule erfasst</span><h2>Dokumentierte Schulungen und Prüfungen</h2></div><span>Neueste zuerst</span></div><div class="portal-records">${records.map(r=>recordCard(r)).join('')||'<section class="portal-panel"><h3>Noch keine Einträge.</h3><p>Hier erscheinen durchgeführte Schulungen und Prüfungen, sobald die Fahrschule sie erfasst hat.</p></section>'}</div></section><footer class="portal-reader-footer"><p>Die Angaben werden von der Fahrschule gepflegt. Übungsrunden aus der Lern-App erzeugen keine bestätigten Schulungs- oder Prüfungseinträge.</p><a class="portal-text" href="./konto.html#einstellungen">Konto & Datenschutz</a><button class="portal-text" data-logout>Abmelden</button></footer>`;
  }

  // Account-level overview: no extra database requests, uses the already paginated staff state.
  // Status and access remain separate and are never inferred from one another.
  function paymentParticipants(status){
    const q=paymentQuery.trim().toLocaleLowerCase('de-DE');
    const list=state.students.filter(p=>p.role==='learner'&&(p.payment||'open')===status
      &&(!q||(p.name+' '+p.email+' '+originSearchText(p)).toLocaleLowerCase('de-DE').includes(q)));
    const when=p=>status==='confirmed'?p.paymentConfirmedAt:status==='reported'?p.paymentReportedAt:null;
    list.sort((a,b)=>status==='open'
      ?a.name.localeCompare(b.name,'de',{sensitivity:'base'})
      :((Date.parse(when(b)||'')||0)-(Date.parse(when(a)||'')||0)
        ||a.name.localeCompare(b.name,'de',{sensitivity:'base'})));
    return list;
  }
  function paymentPeopleMarkup(status){
    const list=paymentParticipants(status);
    if(!list.length)return '<p class="abbate-payment-empty">'
      +(paymentQuery?'Keine Treffer für diese Suche.':status==='reported'?'Aktuell hat niemand eine Zahlung gemeldet.':status==='confirmed'?'Noch keine Zahlungen bestätigt.':'Keine offenen Zahlungen.')
      +'</p>';
    const format=value=>value&&Number.isFinite(Date.parse(value))
      ?new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'}).format(new Date(value)):'';
    return list.map(p=>{
      const stamp=status==='confirmed'?p.paymentConfirmedAt:p.paymentReportedAt;
      const date=stamp?format(stamp):'';
      const caption=status==='reported'?'Gemeldet':status==='confirmed'?'Bestätigt':'';
      return '<article class="abbate-payment-person"><div class="abbate-payment-person-info"><strong>'+safe(p.name)+'</strong><small>'+safe(originDisplay(p))+'</small><small>'+safe(p.email)+'</small>'
        +(date?'<span class="abbate-payment-time">'+caption+': '+safe(date)+' Uhr</span>':'')
        +'</div><div class="abbate-payment-person-actions"><button type="button" class="secondary" data-payment-open="'+safe(p.id)+'">Teilnehmer öffnen</button>'
        +(status==='reported'?'<button type="button" class="primary" data-payment-action="confirm" data-payment-person="'+safe(p.id)+'">Zahlung bestätigen</button>':'')
        +'</div></article>';
    }).join('');
  }
  function paymentDialog(){
    if(state.me?.role!=='admin')return '';
    return '<dialog id="payment-overview-dialog" class="admin-cert-overview" aria-labelledby="payment-dialog-title">'
      +'<header class="admin-cert-overview-header"><div><span class="portal-eyebrow">Zahlungsarchiv</span><h2 id="payment-dialog-title">Zahlungsübersicht</h2><p>Gemeldete, bestätigte und offene Zahlungen deiner Teilnehmer.</p></div>'
      +'<form method="dialog" id="payment-overview-dismiss" class="admin-overview-dismiss"><button type="submit" class="admin-viewer-close" aria-label="Zahlungsübersicht schließen">×</button></form></header>'
      +'<div class="admin-cert-overview-body abbate-payment-dialog-body">'+paymentOverview()+'</div></dialog>';
  }
  function paymentOverview(){
    const groups=[
      {key:'reported',title:'Gemeldete Zahlungen',hint:'Auf Zahlungseingang prüfen',count:state.students.filter(p=>p.role==='learner'&&p.payment==='reported').length},
      {key:'confirmed',title:'Bestätigte Zahlungen',hint:'Von Andreas geprüfte Eingänge',count:state.students.filter(p=>p.role==='learner'&&p.payment==='confirmed').length},
      {key:'open',title:'Offene Zahlungen',hint:'Noch keine Zahlung gemeldet',count:state.students.filter(p=>p.role==='learner'&&(p.payment||'open')==='open').length}
    ];
    return '<section id="payment-overview" class="abbate-payment-overview" aria-labelledby="payment-overview-title">'
      +'<div class="abbate-payment-overview-heading"><div><span class="portal-eyebrow">Teilnehmerzahlungen</span><h2 id="payment-overview-title">Zahlungen im Überblick</h2><p>Namen und Zahlungsstatus direkt prüfen. Der Lernzugang wird unabhängig verwaltet.</p></div><span class="abbate-payment-overview-total">'+groups.reduce((sum,g)=>sum+g.count,0)+' Teilnehmer</span></div>'
      +'<label class="abbate-payment-overview-search" for="payment-overview-search">Teilnehmer suchen<input id="payment-overview-search" type="search" placeholder="Name, Firma oder E-Mail eingeben" autocomplete="off" value="'+safe(paymentQuery)+'"></label>'
      +'<div class="abbate-payment-accordions">'
      +groups.map(g=>'<details class="abbate-payment-group abbate-payment-group--'+g.key+'" data-payment-group="'+g.key+'"'+(paymentExpanded[g.key]?' open':'')+'>'
        +'<summary><span class="abbate-payment-group-marker" aria-hidden="true"></span><span class="abbate-payment-group-title"><strong>'+g.title+'</strong><small>'+g.hint+'</small></span><span class="abbate-payment-group-count">'+g.count+'</span><span class="abbate-payment-group-chevron" aria-hidden="true"></span></summary>'
        +'<div class="abbate-payment-group-content"><p class="abbate-payment-result-count" data-payment-count="'+g.key+'" role="status">'+paymentParticipants(g.key).length+' von '+g.count+' Teilnehmern</p><div data-payment-list="'+g.key+'" class="abbate-payment-person-list">'+paymentPeopleMarkup(g.key)+'</div></div></details>').join('')
      +'</div></section>';
  }
  function refreshPaymentOverview(){
    for(const key of ['reported','confirmed','open']){
      const list=root.querySelector('[data-payment-list="'+key+'"]');
      const count=root.querySelector('[data-payment-count="'+key+'"]');
      if(list)list.innerHTML=paymentPeopleMarkup(key);
      if(count)count.textContent=paymentParticipants(key).length+' von '+state.students.filter(p=>p.role==='learner'&&(p.payment||'open')===key).length+' Teilnehmern';
    }
  }
  function rememberPaymentOverview(){
    const previous=root.querySelector('#payment-overview');
    if(!previous)return;
    paymentQuery=previous.querySelector('#payment-overview-search')?.value||'';
    for(const key of ['reported','confirmed','open']){
      const group=previous.querySelector('[data-payment-group="'+key+'"]');
      if(group)paymentExpanded[key]=group.open;
    }
  }
  function matchesAccountStatus(p,key){
    if(p.id===state.me?.id)return false;
    if(key==='all')return true;
    if(key==='manual')return p.registrationSource==='manual';
    if(p.role!=='learner')return false;
    if(key.startsWith('payment:'))return (p.payment||'open')===key.slice(8);
    if(!participantHasAccount(p))return false;
    if(key==='active')return M.access(p);
    if(key==='inactive')return !M.access(p);
    if(key==='expired')return p.access==='active'&&!M.access(p);
    return p.access===key;
  }
  function participantHasAccount(p){return !!p&&p.hasAccount!==false&&(p.registrationSource!=='manual'||!!p.loginName);}
  function participantSourceBadge(p){return p?.registrationSource==='manual'?'<span class="participant-source-badge">Selbst eingetragen</span>':'';}
  function people(){return state.students.filter(p=>matchesAccountStatus(p,filter)&&(originFilter==='all'||(p.role==='learner'&&(p.participantOrigin||'unassigned')===originFilter))&&(p.name+' '+p.email+' '+(p.role==='learner'?originSearchText(p):'')+(p.registrationSource==='manual'?' Selbst eingetragen manuell '+(p.loginName||''):'')).toLocaleLowerCase('de-DE').includes(search.trim().toLocaleLowerCase('de-DE')));}
  function accountStats(){
    return [['all','Teilnehmer'],['active','Aktiv'],['inactive','Gesperrt'],['manual','Selbst eingetragen']].map(([key,label])=>`<button type="button" data-account-stat="${key}" aria-pressed="${filter===key}" aria-controls="account-list"><span>${label}</span><strong>${state.students.filter(p=>matchesAccountStatus(p,key)).length}</strong></button>`).join('');
  }
  function syncAccountStats(){
    root.querySelectorAll('[data-account-stat]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.accountStat===filter)));
  }
  function selectAccountStat(key){
    filter=key;search='';originFilter='all';
    const originSelect=root.querySelector('#account-origin-filter');if(originSelect)originSelect.value='all';
    const input=root.querySelector('#account-search'),status=root.querySelector('#account-filter');
    if(input)input.value='';if(status)status.value=filter;
    const matching=people();
    if(!matching.some(p=>p.id===selected))selected=matching[0]?.id||null;
    root.querySelector('#account-list').innerHTML=peopleList();
    root.querySelector('#account-picker-toggle').innerHTML=pickerLabel();
    syncAccountStats();
    renderDetail();
    setPickerOpen(true);
    root.querySelector('#account-picker')?.scrollIntoView?.({block:'nearest',behavior:'smooth'});
  }
  function peopleList(){return people().map(p=>`<button class="portal-person ${selected===p.id?'selected':''}" data-person="${safe(p.id)}" aria-pressed="${selected===p.id}"><span class="portal-person-name">${safe(p.name)}${p.role==='learner'?'<small class="abbate-person-company">'+safe(originDisplay(p))+'</small>':''}<small>${safe(p.loginName||p.email||(!participantHasAccount(p)?'Ohne E-Mail-Adresse':''))}</small></span><span><small>${p.role==='admin'?'Administrator':p.role==='trainer'?'Ausbilder':'Teilnehmer'}</small>${participantSourceBadge(p)}${badge(p)}${p.role==='learner'?paymentBadge(p):''}</span></button>`).join('')||'<p class="portal-hint">Keine passenden Teilnehmer.</p>';}
  function pickerLabel(){
    const person=state.students.find(p=>p.id===selected);
    return `<span><small>Teilnehmer auswählen</small><strong>${safe(person?.name||'Teilnehmer suchen')}</strong>${person?.role==='learner'?'<span class="abbate-picker-company">'+safe(originDisplay(person))+'</span>':''}${participantSourceBadge(person)}<span class="portal-picker-email">${safe(person?.loginName||person?.email||(person&&!participantHasAccount(person)?'Ohne E-Mail-Adresse':'Name oder E-Mail'))}</span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
  }
  function setPickerOpen(open,focus=false){
    const picker=document.querySelector('#account-picker');
    const toggle=document.querySelector('#account-picker-toggle');
    if(!picker||!toggle)return;
    picker.classList.toggle('is-open',open);
    toggle.setAttribute('aria-expanded',String(open));
    if(focus)(open?document.querySelector('#account-search'):toggle).focus({preventScroll:true});
  }
  const adminCopy=(desktop,mobile)=>`<span class="portal-desktop-copy">${desktop}</span><span class="portal-mobile-copy">${mobile}</span>`;
  const adminDisclosure=(id,title,hint)=>`<button type="button" class="portal-admin-disclosure" data-admin-disclosure="${id}" aria-controls="${id}" aria-expanded="false"><span><strong>${title}</strong><small>${hint}</small></span><span class="portal-disclosure-mark" aria-hidden="true">+</span></button>`;
  function manualAccessPanel(p){
    if(state.me?.role!=='admin'||p.registrationSource!=='manual'||p.role!=='learner')return '';
    const login=p.loginName;
    const pending=p.startExpiresAt?(Date.parse(p.startExpiresAt)>Date.now()?'Startpasswort gültig bis '+new Date(p.startExpiresAt).toLocaleString('de-DE',{timeZone:'Europe/Berlin',dateStyle:'short',timeStyle:'short'})+' Uhr':'Startpasswort abgelaufen'):'Passwort selbst festgelegt';
    return `<section class="portal-panel learner-access"><div><h3>${login?'Benutzername':'Lernzugang ohne E-Mail'}</h3>
      ${login?`<strong class="learner-name" translate="no">${safe(login)}</strong><p class="portal-hint">${safe(pending)}</p>`:'<p class="portal-hint">Mit Benutzername und Startpasswort kann der Teilnehmer lernen und Theorieprüfungen ablegen.</p>'}
      </div><button type="button" class="${login?'secondary':'primary'}" data-learner-issue="${safe(p.id)}">${login?'Neues Startpasswort':'Lernzugang erstellen'}</button></section>`;
  }
  function detail(){
    const p=state.students.find(p=>p.id===selected);if(!p)return '<section class="portal-panel"><h2>Teilnehmer auswählen</h2><p>Wähle einen Teilnehmer aus der Liste aus oder füge einen neuen Teilnehmer hinzu.</p></section>';
    const rolePanel=canManageRoles()&&p.id!==state.me.id&&p.registrationSource!=='manual'&&participantHasAccount(p)?`<section class="portal-panel portal-role-panel">
       ${adminDisclosure('account-role-options','Weitere Kontoeinstellungen','Administratorrechte verwalten')}
       <div id="account-role-options" class="portal-disclosure-content">
       <h3>Administratorrechte</h3>
       <p><strong>Aktuelle Rolle:</strong> ${p.role==='admin'?'Administrator':p.role==='trainer'?'Ausbilder':'Teilnehmer'}</p>
       <p>Administratorrechte ermöglichen die Verwaltung aller Teilnehmerzugänge und Schulungsnachweise. Rollenänderungen werden protokolliert.</p>
       <form id="role-form">
         <label class="portal-consent"><input type="checkbox" name="roleConfirmed" value="yes" required> <span>Ich bestätige die Änderung der Zugriffsrechte für dieses Konto.</span></label>
         <div class="portal-actions">
           <button class="${p.role==='admin'?'secondary':'primary'}" name="newRole" value="${p.role==='admin'?'learner':'admin'}" type="submit">${p.role==='admin'?'Administratorrechte entziehen':'Zum Administrator ernennen'}</button>
         </div>
         ${p.role==='admin'?'<p class="portal-hint">Nach dem Entzug ist der Lernzugang zunächst nicht freigeschaltet und muss bei Bedarf separat aktiviert werden.</p>':''}
         <p role="alert" class="portal-error"></p>
       </form></div></section>`:''; // injected below in native template
    if(p.role!=='learner')return `<section class="portal-account-heading"><div><span class="portal-eyebrow">Mitarbeiterkonto</span><h2>${safe(p.name)}</h2><p>${safe(p.email)}</p></div>${badge(p)}</section>`+rolePanel;
    const records=M.recordsFor(state,p.id);
    return `<section class="portal-account-heading"><div class="admin-avatar" aria-hidden="true">${safe(p.name.split(/\s+/).map(n=>n[0]).slice(0,2).join(''))}</div><div class="admin-identity"><div class="admin-identity-meta"><span class="portal-eyebrow">Teilnehmer</span>${participantSourceBadge(p)}</div><h2>${safe(p.name)}</h2><p class="abbate-account-company">${safe(originDisplay(p))}</p><p>${safe(p.email||'Keine E-Mail hinterlegt')}</p></div>${badge(p)}</section>${state.me.role==='admin'?`<section class="portal-panel abbate-admin-company"><details><summary>Namen bearbeiten</summary><form id="admin-name-form"><label>Vollständiger Vor- und Nachname<input name="fullName" type="text" maxlength="120" required autocomplete="off" value="${safe(p.name)}"></label><p class="portal-hint">Nur den tatsächlichen Namen der Person korrigieren. Bereits ausgestellte Zertifikate werden gesperrt und müssen mit dem korrigierten Namen neu ausgestellt werden.</p><button type="submit" class="secondary">Namen speichern</button><p role="alert" class="portal-error"></p></form></details></section>`:''}<section class="portal-panel abbate-admin-company" ${state.me.role!=='admin'?'hidden':''}><details><summary>Teilnahmeart bearbeiten</summary><form id="admin-company-form">${participantOriginFields(p)}<button type="submit" class="secondary">Angaben speichern</button><p role="alert" class="portal-error"></p></form></details></section>${state.me.role==='admin'?`<section class="portal-panel abbate-admin-company"><details><summary>Geburtsdatum bearbeiten${p.birthDate?' · '+safe(p.birthDate.split('-').reverse().join('.')):''}</summary><form id="admin-birth-date-form">${birthDateField(p.birthDate||'')}<p class="portal-hint">Bei einer Korrektur werden betroffene ADR-Nachweise gesperrt und können neu ausgestellt werden.</p><button class="secondary" type="submit">Geburtsdatum speichern</button><p class="portal-error" role="alert"></p></form></details></section>`:''}${paymentPanel(p,true)}${manualAccessPanel(p)}${participantHasAccount(p)?`<details class="portal-access-panel admin-section" ${state.me.role!=='admin'?'hidden':''}><summary><span class="admin-section-icon" aria-hidden="true">↗</span><span><strong>Lernzugang</strong><small>${M.access(p)?'Unbefristet aktiv':'Gesperrt'}</small></span><span class="admin-chevron" aria-hidden="true"></span></summary><div class="admin-section-body"><div><details class="portal-mobile-help"><summary>Wie funktionieren Zahlung und Zugang?</summary><ol><li><strong>Zahlung prüfen:</strong> Kontrolliere selbst, ob die Barzahlung oder Überweisung eingegangen ist. Die App verarbeitet keine Zahlungen.</li><li><strong>Direkter Zugang:</strong> Teilnehmer können nach bestätigter Registrierung ohne Ablaufdatum lernen und Prüfungen ablegen.</li><li><strong>Bei Bedarf sperren:</strong> Sperre den Zugang manuell, etwa bei einer offenen fälligen Zahlung. Alle vorhandenen Lernstände und Nachweise bleiben erhalten.</li></ol><p>Die Zahlungsbestätigung ist unabhängig vom Zugangsstatus.</p></details></div><form id="access-form"><div class="portal-actions">${M.access(p)?'<button class="secondary" name="intent" value="pause" type="submit">Zugang sperren</button>':'<button class="primary" name="intent" value="activate" type="submit">Zugang freigeben</button>'}</div><p role="alert" class="portal-error"></p></form></div></details>`:''}${certificatePanel(p)}${annualCertificatePanel(p)}${adrCertificatePanel(p)}<details class="portal-panel portal-entry admin-section"><summary><span class="admin-section-icon" aria-hidden="true">+</span><span><strong>Schulung / Prüfung erfassen</strong><small>Eintrag ohne Zertifikat</small></span><span class="admin-chevron" aria-hidden="true"></span></summary><div id="account-record-entry" class="admin-section-body"><form id="record-form" class="portal-record-form"><label class="portal-wide">${adminCopy('Bezeichnung','Was wurde durchgeführt?')}<input name="title" maxlength="200" required placeholder="z. B. Gabelstapler · Abschlussprüfung"></label><label>${adminCopy('Art','Art der Schulung oder Prüfung')}<select name="kind" id="record-kind" aria-label="Art"><option value="training">Schulung</option><option value="instruction">Unterweisung</option><option value="annual_instruction">Jährliche Unterweisung</option><option value="exam">Prüfung</option></select></label><label>Durchgeführt am<input name="completedAt" type="date" value="${M.today()}" max="${M.today()}" required></label><label>Ergebnis<select name="outcome" id="record-outcome" aria-label="Ergebnis"><option value="attended">Teilgenommen</option><option value="passed">Bestanden</option><option value="failed">Nicht bestanden</option></select></label><div class="portal-submit"><button class="primary" type="submit">${participantHasAccount(p)?'Im Schulungspass speichern':'Eintrag speichern'}</button></div><p role="alert" class="portal-error portal-wide"></p></form></div></details><details class="portal-history portal-admin-history admin-section"><summary><span class="admin-section-icon" aria-hidden="true">≡</span><span><strong>Bisherige Einträge</strong><small>${records.length} ${records.length===1?'Eintrag':'Einträge'}</small></span><span class="admin-chevron" aria-hidden="true"></span></summary><div id="account-record-history" class="admin-section-body"><div class="portal-records">${records.map(r=>recordCard(r,true)).join('')||'<p>Noch keine durchgeführten Schulungen oder Prüfungen eingetragen.</p>'}</div></div></details>${rolePanel}<details class="portal-delete" ${state.me.role!=='admin'?'hidden':''}><summary>${participantHasAccount(p)?'Konto endgültig löschen …':'Teilnehmer endgültig löschen …'}</summary><p>${participantHasAccount(p)?'Das Konto, der Lernfortschritt und alle Schulungs- und Prüfungseinträge werden unwiderruflich gelöscht. Pausieren erhält die Einträge.':'Der Teilnehmer und alle zugeordneten Schulungs- und Prüfungseinträge werden unwiderruflich gelöscht.'}</p><button class="portal-danger" data-delete-open>${participantHasAccount(p)?'Konto löschen':'Teilnehmer löschen'}</button></details><dialog id="delete-dialog" class="portal-dialog"><h2>${participantHasAccount(p)?'Konto wirklich löschen?':'Teilnehmer wirklich löschen?'}</h2><p>${safe(p.name)} und alle zugehörigen Einträge werden vom Server gelöscht.</p><label>Dein Admin-Passwort zur Bestätigung<input type="password" id="delete-password" required autocomplete="current-password"></label><p id="delete-error" role="alert" class="portal-error"></p><div class="portal-actions"><button class="secondary" data-delete-cancel>Abbrechen</button><button class="portal-danger" data-delete-confirm>Endgültig löschen</button></div></dialog>`;
  }

  let certificateDraft=null,certificatePreviewReady=false,previewSequence=0,certificatePreviewOwner=null;
  let pdfLibrary;
  // Only the server-rendered, verified draft supplies the reading view's text and signature.
  const previewText=new WeakMap();
  function certificateText(content){
    const line=y=>content.items.filter(i=>typeof i.str==='string'&&i.transform&&Math.abs(i.transform[5]-y)<1).map(i=>i.str).join(' ').replace(/\s+/g,' ').trim();
    if(line(18).includes('Noch nicht ausgestellt')&&line(492)==='Andreas Abbate'){
      // Machine stationery uses top-based rows, with a shorter heading for dense records.
      const rows=new Map();
      for(const item of content.items){
        if(!item.str?.trim()||!item.transform)continue;
        const y=Math.round(595-item.transform[5]);
        if(!rows.has(y))rows.set(y,[]);
        rows.get(y).push(item);
      }
      const row=(y,filter=()=>true)=>(rows.get(y)||[]).filter(filter).map(i=>i.str.trim()).join(' ');
      const dense=!!row(212),title=row(dense?212:253),subtitle=row(dense?234:286);
      const hasNote=row(447).startsWith('Zusatz:'),nameY=dense?268:hasNote?325:360;
      const name=[row(nameY-18),row(nameY)].filter(Boolean).join(' ');
      const statement=[...rows.keys()].filter(y=>y>nameY&&y<(hasNote?447:468)).sort((a,b)=>a-b).map(y=>row(y)).join('\n');
      const note=hasNote?[row(447),row(462)].filter(Boolean).join(' '):'';
      const signedDate=row(536,i=>i.transform[4]<300),caption=row(553,i=>i.transform[4]<300),role=row(553,i=>i.transform[4]>=300);
      if(!title||!subtitle||!name||!statement||!signedDate||!caption||!role)return null;
      return {machines:true,title,subtitle,name,statement,note,signedDate,caption,role,footer:line(18)};
    }
    const result={school:line(485),subtitle:line(403),intro:line(356),name:line(310),statement:line(281),subject:line(253),standard:line(231),date:line(208),note:[line(192),line(179),line(184),line(169)].filter(Boolean).join(' '),signedDate:line(111),footer:line(42)};
    if(!['TEILNAHMENACHWEIS','ERFOLGREICH BESTANDENE THEORIEPRÜFUNG','ERFOLGREICH BESTANDENE PRAXISPRÜFUNG'].includes(result.subtitle)||Object.values(result).some(v=>!v)||result.school!=='FAHRSCHULE ANDREAS ABBATE'||!result.footer.includes('Noch nicht ausgestellt'))return null;
    return result;
  }
  function cropCertificateArt(source,canvas,x,y,w,h){
    const sx=source.width/842,sy=source.height/595;
    canvas.width=Math.max(1,Math.round(w*sx));canvas.height=Math.max(1,Math.round(h*sy));
    canvas.getContext('2d',{alpha:false}).drawImage(source,x*sx,(595-y-h)*sy,w*sx,h*sy,0,0,canvas.width,canvas.height);
  }
  function openCertificateViewer(target,trigger){
    if(!certificatePreviewReady||!target?.isConnected)return;
    if(target.closest('form')!==certificatePreviewOwner)return;
    const source=trigger?.querySelector('canvas')||target.querySelector('.admin-preview-stage canvas'),dialog=target.querySelector('.admin-certificate-viewer');
    const canvas=dialog?.querySelector('.admin-viewer-original canvas'),page=dialog?.querySelector('.admin-viewer-page');
    if(!source||source.hidden||!canvas||!page||dialog.open||typeof dialog.showModal!=='function')return;
    canvas.width=source.width;canvas.height=source.height;
    const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)return;
    ctx.drawImage(source,0,0);
    const info=previewText.get(source),paper=page.querySelector('.admin-viewer-paper'),toggle=dialog.querySelector('[data-cert-viewer-mode]');
    if(info){
      for(const node of paper.querySelectorAll('[data-pdf-text]'))node.textContent=info[node.dataset.pdfText]||'';
      const annual=info.subtitle==='TEILNAHMENACHWEIS';
      paper.classList.toggle('machine-paper',!!info.machines);
      paper.querySelector('h2').textContent=info.title||'Zertifikat';
      paper.querySelector('[data-pdf-date-label]').textContent=info.caption||(annual?'Unterweisungsdatum':'Prüfungsdatum');
      paper.querySelector('[data-pdf-signer-role]').textContent=info.role||(annual?'Unterweisungsverantwortlicher':'Prüfungsverantwortlicher');
      if(info.machines){
        cropCertificateArt(source,paper.querySelector('[data-pdf-logo]'),46,419,758,155);
        cropCertificateArt(source,paper.querySelector('[data-pdf-signature]'),342,84,158,43);
      }else{
        cropCertificateArt(source,paper.querySelector('[data-pdf-logo]'),388,504,66,49);
        cropCertificateArt(source,paper.querySelector('[data-pdf-signature]'),522,102,156,55);
      }
    }
    page.dataset.mode=info&&window.matchMedia('(max-width:700px) and (orientation:portrait)').matches?'reading':'original';
    toggle.hidden=!info;toggle.textContent=page.dataset.mode==='reading'?'Original-PDF':'Leseansicht';
    dialog.showModal();page.scrollTop=0;
  }
  async function renderCertificateCanvas(canvas,bytes){
    if(!pdfLibrary)pdfLibrary=import(new URL('./vendor/pdfjs/pdf.min.mjs',document.baseURI).href).then(pdf=>{pdf.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.min.mjs',document.baseURI).href;return pdf;}).catch(error=>{pdfLibrary=null;throw error;});
    const pdf=await pdfLibrary;
    const task=pdf.getDocument({data:bytes,standardFontDataUrl:new URL('./vendor/pdfjs/standard_fonts/',document.baseURI).href,wasmUrl:new URL('./vendor/pdfjs/wasm/',document.baseURI).href,isEvalSupported:false,enableXfa:false,useSystemFonts:true});
    let doc;
    try{doc=await task.promise;if(doc.numPages!==1)throw Error('Ungültige Zertifikatsseitenzahl.');const page=await doc.getPage(1),base=page.getViewport({scale:1});const width=Math.min(2200,Math.max(window.matchMedia('(max-width:700px)').matches?1600:1200,Math.round((canvas.parentElement?.clientWidth||600)*Math.min(window.devicePixelRatio||1,2))));const viewport=page.getViewport({scale:width/base.width});canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw Error('Canvas nicht verfügbar.');await page.render({canvas,canvasContext:ctx,viewport}).promise;try{previewText.set(canvas,certificateText(await page.getTextContent()));}catch{previewText.delete(canvas);}page.cleanup();}finally{if(doc)await doc.destroy();else await task.destroy();}
  }
  function certificatePanel(p){
    const C=globalThis.ABBATE_CERTIFICATES;if(!C)return '';
    return `<section class="cert-panel admin-section" aria-labelledby="cert-heading"><button type="button" class="admin-section-heading cert-section-toggle" data-admin-disclosure="certificate-section-content" aria-expanded="false" aria-controls="certificate-section-content"><span class="admin-section-icon admin-gold" aria-hidden="true">✓</span><span><strong id="cert-heading">Prüfung &amp; Zertifikat</strong><small>Ausbildung und bestandene Prüfungen</small></span><span class="admin-chevron" aria-hidden="true"></span></button><div id="certificate-section-content" class="admin-section-body portal-disclosure-content">${state.me.role==='admin'&&!certStatus.signatureReady?'<p class="admin-alert">Unterschrift fehlt. Bitte in den Einstellungen hinterlegen.</p>':''}<form id="certificate-form" class="portal-record-form"><div class="portal-wide cert-parts" data-cert-parts><fieldset class="portal-wide cert-part" data-certificate-part="Ausbildung"><div class="cert-part-head portal-wide"><strong data-part-heading>Ausbildung 1</strong><button type="button" class="secondary" data-remove-part hidden>Entfernen</button></div><label class="portal-wide">Ausbildungsbereich<select name="course" required><option value="">Bitte auswählen …</option>${C.courses.filter(c=>c.kind!=='instruction').map(c=>`<option value="${safe(c.id)}">${safe(c.id==='gabelstapler'?'Gabelstapler':c.label)}</option>`).join('')}${certStatus.templatesV2?'<option value="brandschutzhelfer">Brandschutzhelfer</option>':''}</select></label><label class="portal-wide" data-proof-type hidden>Art des Nachweises<select name="proofType" disabled><option value="theory">Bestandene Theorieprüfung</option><option value="cargo">Teilnahmebescheinigung</option><option value="rope">Ausbildungsnachweis (Theorie &amp; Praxis)</option><option value="fire">Ausbildungsbescheinigung (Theorie &amp; Praxis)</option></select></label><fieldset class="portal-wide cert-exam-choice" data-exam-selection hidden><legend>Bestandene Prüfungen</legend><input type="hidden" name="examSelection" value="yes" disabled><label class="portal-consent"><input type="checkbox" name="examTheory" value="yes" disabled> Theorieprüfung bestanden</label><label class="portal-consent"><input type="checkbox" name="examPractice" value="yes" disabled> Praxisprüfung bestanden</label><p class="portal-hint">Beide ausgewählt? Es entstehen zwei getrennte Zertifikate.</p></fieldset><div class="portal-wide portal-record-form" data-special-details hidden><label data-special="cargo rope">Geburtsdatum<input type="date" name="birthDate" data-profile-birth-date="${safe(p.birthDate||'')}" value="${safe(p.birthDate||'')}" disabled></label><label data-special="rope">Geburtsort<input name="birthPlace" maxlength="80" disabled></label><label data-special="rope fire">Unternehmen<input name="company" maxlength="100" disabled></label><label data-special="rope fire">Schulungsort<input name="location" maxlength="80" disabled></label><label data-special="fire">Abteilung / Bereich (optional)<input name="department" maxlength="100" disabled></label><label class="portal-consent portal-wide" data-special="rope fire"><input type="checkbox" name="theoryConfirmed" value="yes" disabled> Theorie erfolgreich absolviert / bei Abseilen Prüfung bestanden</label><label class="portal-consent portal-wide" data-special="rope fire"><input type="checkbox" name="practiceConfirmed" value="yes" disabled> Praxis erfolgreich absolviert / bei Abseilen praktische Prüfung bestanden</label><p class="portal-hint portal-wide" data-special="fire">Ausbildungsbescheinigung; die betriebliche Bestellung erfolgt durch den Arbeitgeber.</p></div>${certificateNoteFields(true)}</fieldset></div><div class="portal-wide cert-batch-bar"><button type="button" class="secondary" data-add-part disabled>+ Weiteren Bereich hinzufügen</button><span data-cert-count aria-live="polite"></span></div><label>Prüfungs- / Schulungsdatum<input name="completedAt" type="date" value="${C.today()}" max="${C.today()}" required></label><label>Versand<select name="notification"><option value="none">Keine E-Mail</option><option value="email" ${certStatus.mailReady?'':'disabled'}>Zertifikat per E-Mail</option></select></label><label class="portal-wide" data-certificate-recipient hidden>Empfänger-E-Mail (Teilnehmer oder Firma)<input type="email" name="recipientEmail" value="${safe(p.email||'')}" maxlength="254" autocomplete="off" disabled><small class="portal-hint">Gilt nur für diesen Versand. Bitte prüfen, ob der Empfänger das Zertifikat erhalten darf.</small></label><div class="portal-wide"><button class="primary admin-preview-button" name="intent" value="preview" type="submit">PDF-Vorschau prüfen</button></div><div id="certificate-preview" data-certificate-preview class="portal-wide" aria-live="polite"></div><p role="alert" class="portal-error portal-wide"></p></form></div></section>`;
  }

  function annualCertificatePanel(p){
    const C=globalThis.ABBATE_CERTIFICATES;if(!C)return '';
    const stage2Ready=certStatus.annualStage2V1===true;
    return `<section class="cert-panel admin-section" aria-labelledby="annual-cert-heading"><button type="button" class="admin-section-heading cert-section-toggle" data-admin-disclosure="annual-certificate-section-content" aria-expanded="false" aria-controls="annual-certificate-section-content"><span class="admin-section-icon admin-gold" aria-hidden="true">↻</span><span><strong id="annual-cert-heading">Jährliche Unterweisung</strong><small>Wiederkehrende Schulungsnachweise</small></span><span class="admin-chevron" aria-hidden="true"></span></button><div id="annual-certificate-section-content" class="admin-section-body portal-disclosure-content">${state.me.role==='admin'&&!certStatus.signatureReady?'<p class="admin-alert">Unterschrift fehlt. Bitte in den Einstellungen hinterlegen.</p>':''}<form id="annual-certificate-form" class="portal-record-form"><div class="portal-wide cert-parts" data-cert-parts><fieldset class="portal-wide cert-part" data-certificate-part="Fachbereich"><div class="cert-part-head portal-wide"><strong data-part-heading>Fachbereich 1</strong><button type="button" class="secondary" data-remove-part hidden>Entfernen</button></div><input type="hidden" name="course" value="jaehrliche-unterweisung"><label class="portal-wide">Unterwiesener Fachbereich<select name="field" required><option value="">Bitte auswählen …</option>${C.fields.map(c=>`<option value="${safe(c.id)}">${safe(c.id==='gabelstapler'?'Gabelstapler':c.label)}</option>`).join('')}</select></label><label class="portal-wide portal-consent annual-stage2-option"><input type="checkbox" name="annualStage2" value="yes" ${stage2Ready?'':'disabled'}><span><strong>Zusatzausbildung Stufe 2</strong><small class="portal-hint">${stage2Ready?'Auch ohne Fachbereich auswählbar. Dokumentiert die jährliche Unterweisung, keine neue Fahrerqualifizierung.':'PDF-Dienst muss noch aktualisiert werden. Bis dahin nicht auswählbar.'}</small></span></label>${certificateNoteFields(false)}</fieldset></div><div class="portal-wide cert-batch-bar"><button type="button" class="secondary" data-add-part disabled>+ Weiteren Bereich hinzufügen</button><span data-cert-count aria-live="polite"></span></div><label>Unterweisungsdatum<input name="completedAt" type="date" value="${C.today()}" max="${C.today()}" required></label><label>Versand<select name="notification"><option value="none">Keine E-Mail</option><option value="email" ${certStatus.mailReady?'':'disabled'}>Zertifikat per E-Mail</option></select></label><label class="portal-wide" data-certificate-recipient hidden>Empfänger-E-Mail (Teilnehmer oder Firma)<input type="email" name="recipientEmail" value="${safe(p.email||'')}" maxlength="254" autocomplete="off" disabled><small class="portal-hint">Gilt nur für diesen Versand. Bitte prüfen, ob der Empfänger das Zertifikat erhalten darf.</small></label><div class="portal-wide"><button class="primary admin-preview-button" name="intent" value="preview" type="submit">PDF-Vorschau prüfen</button></div><div id="annual-certificate-preview" data-certificate-preview class="portal-wide" aria-live="polite"></div><p role="alert" class="portal-error portal-wide"></p></form></div></section>`;
  }
  function adrCertificatePanel(p){
    const C=globalThis.ABBATE_CERTIFICATES;if(!C)return '';
    const ready=certStatus.adrV1===true;
    return `<section class="cert-panel admin-section" aria-labelledby="adr-cert-heading"><button type="button" class="admin-section-heading cert-section-toggle" data-admin-disclosure="adr-certificate-section-content" aria-expanded="false" aria-controls="adr-certificate-section-content"><span class="admin-section-icon admin-gold" aria-hidden="true">✓</span><span><strong id="adr-cert-heading">Gefahrgutunterweisung</strong><small>ADR Kapitel 1.3 · Bescheinigung</small></span><span class="admin-chevron" aria-hidden="true"></span></button><div id="adr-certificate-section-content" class="admin-section-body portal-disclosure-content">${state.me.role==='admin'&&!certStatus.signatureReady?'<p class="admin-alert">Unterschrift fehlt. Bitte in den Einstellungen hinterlegen.</p>':''}<form id="adr-certificate-form" class="portal-record-form"><fieldset class="portal-wide cert-part" data-certificate-part=""><input type="hidden" name="course" value="adr-unterweisung"><input type="hidden" name="proofType" value="adr"><p class="portal-wide portal-hint">Bescheinigung gemäß Kapitel 1.3 ADR / § 27 Abs. 5 GGVSEB. Keine Online-Prüfung.</p><div class="portal-wide"><strong>Geburtsdatum</strong><p>${p.birthDate?safe(p.birthDate.split('-').reverse().join('.')):'Noch nicht hinterlegt. Bei bestehenden Teilnehmern kann der Nachweis auch ohne Geburtsdatum erstellt werden.'}</p></div>${!ready?'<p class="portal-wide portal-hint">PDF-Dienst noch nicht freigegeben.</p>':''}${certificateNoteFields(false)}</fieldset><label>Unterweisungsdatum<input name="completedAt" type="date" value="${C.today()}" max="${C.today()}" required></label><label>Versand<select name="notification"><option value="none">Keine E-Mail</option><option value="email" ${certStatus.mailReady?'':'disabled'}>Zertifikat per E-Mail</option></select></label><label class="portal-wide" data-certificate-recipient hidden>Empfänger-E-Mail (Teilnehmer oder Firma)<input type="email" name="recipientEmail" value="${safe(p.email||'')}" maxlength="254" autocomplete="off" disabled><small class="portal-hint">Gilt nur für diesen Versand. Bitte prüfen, ob der Empfänger das Zertifikat erhalten darf.</small></label><div class="portal-wide"><button class="primary admin-preview-button" name="intent" value="preview" type="submit" ${!ready||state.me.role!=='admin'?'disabled':''}>PDF-Vorschau prüfen</button></div><div id="adr-certificate-preview" data-certificate-preview class="portal-wide" aria-live="polite"></div><p role="alert" class="portal-error portal-wide"></p></form></div></section>`;
  }
  function certificateNoteFields(exam){
    if(state.me.role!=='admin'||!certStatus.certificateNotesV1)return '';
    const field=(name,title,hidden)=>`<label class="portal-wide cert-note" ${hidden?'hidden':''}><span>${title} <small>optional · bis 120 Zeichen</small></span><input type="text" name="${name}" maxlength="120" autocomplete="off" placeholder="Wird auf dieses PDF gedruckt" ${hidden?'disabled':''}></label>`;
    return exam?field('certificateNote','Zusatz · Theorie',true)+field('practiceNote','Zusatz · Praxis',true):field('certificateNote','Zusatz',false);
  }
  function certificateParts(form){
    return [...form.querySelectorAll('[data-certificate-part]')];
  }
  function certificateValues(form){
    return certificateParts(form).map(part=>Object.fromEntries([...part.elements]
      .filter(el=>el.name&&!el.disabled&&(el.type!=='checkbox'||el.checked)).map(el=>[el.name,el.value])));
  }
  function syncAnnualRequirement(current){
    current.elements.field.required=!current.elements.annualStage2.checked;
  }
  function refreshCertificateParts(form){
    const rows=certificateParts(form),annual=form.id==='annual-certificate-form';
    if(!form.querySelector('[data-cert-parts]'))return;
    const selectors=rows.map(row=>annual?row.elements.field:row.elements.course);
    let count=0;
    rows.forEach((row,i)=>{
      row.querySelector('[data-part-heading]').textContent=row.dataset.certificatePart+' '+(i+1);
      row.querySelector('[data-remove-part]').hidden=rows.length===1;
      const select=selectors[i];
      for(const opt of select.options)opt.disabled=!!opt.value&&selectors.some(other=>other!==select&&other.value===opt.value);
      if(annual){
        if(select.value||row.elements.annualStage2.checked)count++;
      }else if(select.value){
        count+=row.elements.examSelection.disabled?1:Number(row.elements.examTheory.checked)+Number(row.elements.examPractice.checked);
      }
    });
    const add=form.querySelector('[data-add-part]');
    add.disabled=rows.length>=selectors[0].options.length-(annual?0:1)||rows.some((r,i)=>!selectors[i].value&&!(annual&&r.elements.annualStage2.checked));
    form.querySelector('[data-cert-count]').textContent=count===1?'1 PDF':count?count+' separate PDFs':'';
  }
  function editCertificateParts(button){
    const form=button.form,rows=certificateParts(form);
    if(form.dataset.busy)return;
    if(button.hasAttribute('data-add-part')){
      // Render a fresh row, never clone filled controls or confirmed results.
      const fragment=document.createElement('template'),person=state.students.find(p=>p.id===selected);
      fragment.innerHTML=form.id==='certificate-form'?certificatePanel(person):annualCertificatePanel(person);
      const row=fragment.content.querySelector('[data-certificate-part]');
      form.querySelector('[data-cert-parts]').append(row);
      refreshCertificateParts(form);
      row.querySelector('select').focus();
    }else if(rows.length>1){
      button.closest('[data-certificate-part]').remove();
      refreshCertificateParts(form);
    }
    invalidateCertificatePreview(form);
  }
  function syncSpecialCertificate(form){
    const course=form.elements.course.value,type=form.elements.proofType;
    const special=certStatus.templatesV2&&({ladungssicherung:'cargo',abseilen:'rope',brandschutzhelfer:'fire'})[course];
    type.disabled=!special;form.querySelector('[data-proof-type]').hidden=!special;
    for(const opt of type.options){opt.hidden=opt.value!=='theory'&&opt.value!==special||special==='fire'&&opt.value==='theory';opt.disabled=opt.hidden;}
    if(!special)type.value='theory';else if(special==='fire')type.value='fire';else if(type.value!=='theory'&&type.value!==special)type.value='theory';
    const selectedType=special?type.value:'theory';
    const choice=form.querySelector('[data-exam-selection]');
    const showExams=!!certStatus.practiceV1&&state.me.role==='admin'&&selectedType==='theory'&&!!course&&course!=='jaehrliche-unterweisung'&&course!=='brandschutzhelfer';
    choice.hidden=!showExams;
    for(const input of choice.querySelectorAll('input'))input.disabled=!showExams;
    const note=form.elements.certificateNote;
    if(note){
      const specialProof=selectedType!=='theory';
      note.closest('label').querySelector('span').firstChild.textContent=specialProof?'Zusatz ':'Zusatz · Theorie ';
      note.disabled=!(specialProof||showExams&&form.elements.examTheory.checked);
      note.closest('label').hidden=note.disabled;
      const practice=form.elements.practiceNote;
      practice.disabled=!(showExams&&form.elements.examPractice.checked);
      practice.closest('label').hidden=practice.disabled;
    }
    form.querySelector('[data-special-details]').hidden=selectedType==='theory';
    for(const row of form.querySelectorAll('[data-special]')){
      const enabled=row.dataset.special.split(' ').includes(selectedType);row.hidden=!enabled;
      const input=row.querySelector('input');if(input){input.disabled=!enabled;input.required=enabled&&input.name!=='department';if(!enabled){if(input.type==='checkbox')input.checked=false;else input.value=input.name==='birthDate'?input.dataset.profileBirthDate||'':'';}}
    }
  }
  function invalidateCertificatePreview(form){
    const target=form.querySelector('[data-certificate-preview]');
    const alert=form.querySelector('[role="alert"]');if(alert)alert.textContent='';
    if(!target?.hasAttribute('data-abbate-update-block'))return;
    if(certificatePreviewOwner===form){certificateDraft=null;certificatePreviewReady=false;previewSequence++;certificatePreviewOwner=null;}
    const stage=target.querySelector('.admin-preview-stage');
    if(stage){
      const status=stage.querySelector('.admin-preview-message');
      stage.dataset.previewState='stale';status.hidden=false;status.textContent='Angaben geändert. Bitte PDF-Vorschau erneut prüfen.';
      const canvas=stage.querySelector('canvas');if(canvas)canvas.hidden=true;
      for(const thumbnail of target.querySelectorAll('[data-cert-viewer-open]'))thumbnail.hidden=true;
      const viewer=target.querySelector('.admin-certificate-viewer');if(viewer?.open)viewer.close();
    }
    const confirmed=target.querySelector('[name="certificateConfirmed"]');if(confirmed)confirmed.checked=false;
    target.querySelectorAll('.admin-certificate-actions button').forEach(button=>button.disabled=true);
  }
  async function planCertificates(drafts,issuing){
    // Re-read before writing. A stored pass may be reused, an issued PDF must never be replaced.
    const snapshot=await B.state(),person=snapshot.students.find(p=>p.id===drafts[0].student);
    if(!person||person.name!==drafts[0].name||snapshot.me?.id!==state.me.id||snapshot.me.school!==state.me.school||
      (issuing&&snapshot.me.role!=='admin'))throw Error('Teilnehmer oder Anmeldung wurde geändert. Bitte neu laden.');
    const records=M.recordsFor(snapshot,person.id);
    const plan=drafts.map(item=>{
      M.addCompletion({students:snapshot.students,completions:[],audit:[]},item,uuid());
      const matches=records.filter(r=>r.kind===item.kind&&r.title===item.title&&r.completedAt===item.completedAt);
      if(matches.length>1||matches.some(r=>r.outcome!==item.outcome))throw Error(item.title+' – vorhandene Einträge im Schulungspass prüfen.');
      const existing=matches[0];
      if(existing&&!issuing)throw Error(item.title+' ist bereits im Schulungspass gespeichert.');
      return {item,existing,reissue:false};
    });
    const ids=plan.filter(p=>p.existing).map(p=>p.existing.id);
    if(ids.length){
      const result=await certCall({action:'list',ids});
      if(!Array.isArray(result?.certificates))throw Error('Bestehende Zertifikate konnten nicht geprüft werden.');
      for(const row of plan){
        const stored=result.certificates.find(c=>c.completion_id===row.existing?.id);
        if(!stored)continue;
        if(!stored.invalidated_at)throw Error(row.item.title+' ist bereits ausgestellt. Bitte aus der Auswahl entfernen oder das vorhandene PDF öffnen.');
        if(certRecords.get(row.existing.id)?.invalidated_at!==stored.invalidated_at)throw Error('Zertifikatsstatus geändert. Bitte neu laden.');
        row.reissue=true;
      }
    }
    return plan;
  }
  function certificateOptions(d){
    return {expectedName:d.name,expectedTitle:d.title,expectedStudent:d.student,expectedDate:d.completedAt,
      certificateNote:d.certificateNote||'',...(d.template?{template:d.template,details:d.details,theory:d.theory,practice:d.practice}:{}),
      ...(d.examType?{examType:d.examType}:{})};
  }
  async function showCertificate(form,draft){
    const all=[draft,...(draft.additional||[])],multiple=all.length>1;
    const direct=all.some(d=>d.template||d.certificateNote);
    const mailCount=globalThis.ABBATE_CERTIFICATES.deliveryGroups(all).length;
    const titles=all.map(d=>'<li>'+safe(d.title)+(d.certificateNote?'<small>Zusatz: '+safe(d.certificateNote)+'</small>':'')+'</li>').join('');
    const summary=multiple||direct?'<ul class="cert-print-list">'+titles+'</ul>':'';
    const target=form.querySelector('[data-certificate-preview]');
    if(certificatePreviewOwner&&certificatePreviewOwner!==form)invalidateCertificatePreview(certificatePreviewOwner);
    certificatePreviewOwner=form;
    const sequence=++previewSequence;certificatePreviewReady=false;
    const marker=JSON.stringify(draft);certificateDraft=marker;
    target.setAttribute('data-abbate-update-block','');
    target.innerHTML=`<div class="cert-review"><div class="admin-preview-status"><strong>PDF-Vorschau</strong><span>Noch nicht ausgestellt</span></div><div id="${form.id}-preview-stage" class="admin-preview-stage" data-preview-state="loading"><p class="admin-preview-message" role="status">PDF wird geladen …</p><button type="button" class="admin-preview-thumbnail" data-cert-viewer-open aria-haspopup="dialog" aria-label="PDF-Vorschau vergrößern" hidden><canvas class="admin-pdf-canvas" role="img" aria-label="Zertifikatsvorschau mit Unterschrift" hidden></canvas><span class="admin-preview-tap"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg>Antippen zum Vergrößern</span></button></div><dialog class="admin-certificate-viewer" aria-label="Große PDF-Vorschau"><header class="admin-viewer-header"><div><strong>PDF-Vorschau</strong><small>Noch nicht ausgestellt</small></div><div class="admin-viewer-tools"><button type="button" class="admin-viewer-mode" data-cert-viewer-mode hidden>Original-PDF</button><button type="button" class="admin-viewer-close" data-cert-viewer-close aria-label="Vorschau schließen" autofocus><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div></header><div class="admin-viewer-page" data-mode="original"><div class="admin-viewer-original"><canvas class="admin-pdf-canvas" role="img" aria-label="Originale Zertifikatsvorschau"></canvas></div><article class="admin-viewer-paper" aria-label="Mobile Leseansicht der PDF-Vorschau"><div class="admin-paper-frame"><div class="admin-paper-brand"><canvas data-pdf-logo role="img" aria-label="Fahrschullogo"></canvas><p data-pdf-text="school"></p></div><div class="admin-paper-title"><h2>Zertifikat</h2><p data-pdf-text="subtitle"></p></div><div class="admin-paper-content"><p data-pdf-text="intro"></p><h3 data-pdf-text="name"></h3><p data-pdf-text="statement"></p><strong data-pdf-text="subject"></strong><p class="admin-paper-standard" data-pdf-text="standard"></p><p data-pdf-text="date"></p><p class="admin-paper-note" data-pdf-text="note"></p></div><div class="admin-paper-signoff"><div><span data-pdf-text="signedDate"></span><strong data-pdf-date-label></strong></div><div><canvas data-pdf-signature role="img" aria-label="Unterschrift aus der PDF-Vorschau"></canvas><strong>Andreas Abbate</strong><small data-pdf-signer-role></small></div></div><div class="admin-paper-footer"><span data-pdf-text="footer"></span><small>Mobile Leseansicht · Original-PDF unverändert</small></div></div></article></div></dialog><div class="cert-review-summary">${summary}<strong>${draft.notification==='email'?(mailCount===1?'1 E-Mail an ':mailCount+' E-Mails an ')+safe(draft.email):'Ohne E-Mail-Versand'}</strong></div><label class="portal-consent"><input type="checkbox" name="certificateConfirmed" value="yes"> <span>${multiple?'Ich bestätige für alle aufgeführten Nachweise die Personendaten, die tatsächlichen Abschlüsse und alle Zusätze.':draft.template?'Ich bestätige die tatsächlich durchgeführte Schulung, die angegebenen Personendaten und alle bescheinigten Inhalte.':draft.kind==='instruction'?'Ich bestätige die tatsächlich durchgeführte jährliche Unterweisung und die Teilnahme.':draft.examType==='practice'?'Ich bestätige die tatsächlich bestandene Praxisprüfung.':'Ich bestätige die bestandene Theorieprüfung.'}</span></label><div class="admin-certificate-actions">${state.me.role==='admin'?'<button class="primary" name="intent" value="issue" type="submit" disabled>'+(multiple?all.length+' Zertifikate ausstellen':'Zertifikat ausstellen')+(draft.notification==='email'?' und versenden':'')+'</button>':''}${direct?'':'<button class="secondary" name="intent" value="save" type="submit">'+(multiple?'Nur Nachweise speichern':'Nur Nachweis speichern')+'</button>'}</div></div>`;
    const stage=target.querySelector('.admin-preview-stage'),message=stage.querySelector('.admin-preview-message'),canvas=stage.querySelector('canvas'),issue=target.querySelector('[value="issue"]');
    const current=()=>target.isConnected&&certificateDraft===marker&&sequence===previewSequence&&stage.isConnected;
    if(state.me.role!=='admin'||!certStatus.signatureReady){
      stage.dataset.previewState='unavailable';message.textContent=state.me.role!=='admin'?'Zertifikate werden durch einen Administrator ausgestellt.':'Für die PDF-Vorschau fehlt die hinterlegte Unterschrift.';return;
    }
    try{
      for(const [index,item] of all.entries()){
        message.textContent='PDF '+(index+1)+' von '+all.length+' wird geladen …';
        const data=await certCall({action:'preview',school:state.me.school,participantId:item.student,label:item.label,field:item.field,completedAt:item.completedAt,...certificateOptions(item)});
        if(!current())return;
        if(data?.draft!==true||!data.pdf)throw Error('Keine signierte PDF-Vorschau erhalten.');
        const bytes=Uint8Array.from(atob(data.pdf),x=>x.charCodeAt(0));
        const original=target.querySelector('[data-cert-viewer-open]');
        const button=index?original.cloneNode(true):original;
        if(index)stage.append(button);
        button.setAttribute('aria-label',item.title+' vergrößern');
        if(multiple)button.querySelector('.admin-preview-tap').textContent=item.title+' · Vergrößern';
        const canvas=button.querySelector('canvas');
        await renderCertificateCanvas(canvas,bytes);
        if(!current())return;
        canvas.hidden=false;
      }
      for(const thumbnail of target.querySelectorAll('[data-cert-viewer-open]'))thumbnail.hidden=false;
      stage.dataset.previewState='ready';canvas.hidden=false;message.hidden=true;
      target.querySelector('[data-cert-viewer-open]').hidden=false;
      certificatePreviewReady=true;
      if(issue)issue.disabled=false;
    }catch(e){
      if(!current())return;
      certificatePreviewReady=false;
      stage.dataset.previewState='error';message.hidden=false;canvas.hidden=true;
      for(const thumbnail of target.querySelectorAll('[data-cert-viewer-open]'))thumbnail.hidden=true;
      message.textContent='PDF-Vorschau konnte nicht geladen werden. Bitte oben erneut prüfen. '+String(e?.message||'').slice(0,180);
      if(issue)issue.disabled=true;
      console.warn('Abbate PDF preview:',e?.name||'error');
    }
  }

  function renderDetail(){certificatePreviewOwner=null;certificateDraft=null;certificatePreviewReady=false;previewSequence++;document.querySelector('#account-detail').innerHTML=detail();addPasswordToggles();}
  function annualOverview(){
    const C=globalThis.ABBATE_CERTIFICATES;if(!C)return '';
    const people=new Map(state.students.filter(p=>p.role==='learner').map(p=>[p.id,p]));
    const due=C.reminders(state.completions).filter(r=>people.has(r.student));
    return `<details class="portal-panel admin-section"><summary><span><strong>Jährliche Unterweisungen</strong> <small>${due.length} fällig oder in 30 Tagen</small></span></summary><div class="admin-section-body"><p class="portal-hint">Planungshilfe je Fachbereich, gerechnet ab der letzten dokumentierten Unterweisung. Frühere Unterweisungen können erforderlich sein. Kein automatischer Versand.</p>${due.map(r=>`<div class="portal-record"><strong>${safe(people.get(r.student).name)}</strong><p>${safe(r.field)} · ${safe(day(r.due))} · ${r.days<0?'Überfällig':r.days===0?'Heute fällig':'In '+r.days+' Tagen'}</p><button type="button" class="secondary" data-person="${safe(r.student)}">Teilnehmer öffnen</button></div>`).join('')||'<p>Keine anstehenden Wiederholungen aus den erfassten Fachbereichsnachweisen.</p>'}</div></details>`;
  }
  // An attendance or exam record alone is not an issued certificate.
  function issuedCertificateRows(snapshot,stored){
    const people=new Map(snapshot.students.map(p=>[p.id,p]));
    return snapshot.completions.filter(r=>certificateEligible(r)&&!r.revokedAt&&stored.has(r.id)&&!stored.get(r.id).invalidated_at).map(r=>{
      const c=stored.get(r.id),p=people.get(r.student);
      const status=['accepted','not_sent','sending','uncertain'].includes(c.mail_status)?c.mail_status:'unknown';
      return {...r,name:p?.name||'Teilnehmer nicht verfügbar',email:p?.email||'',company:p?.company||'',participantOrigin:p?.participantOrigin||'unassigned',issuedAt:c.issued_at,status};
    }).sort((a,b)=>String(b.issuedAt||'').localeCompare(String(a.issuedAt||''))||a.id.localeCompare(b.id));
  }

  function originLabel(p){
    return ({private:'Privatperson',company:'Firma / Arbeitgeber',agency:'Amt / Arbeitsagentur / Jobcenter',unassigned:'Nicht zugeordnet'})[p?.participantOrigin]||'Nicht zugeordnet';
  }
  function originDisplay(p){return originLabel(p)+(p?.company?' · '+p.company:'');}
  function originSearchText(p){
    return originDisplay(p)+' '+(({private:'privat selbstzahler',company:'firma arbeitgeber unternehmen betrieb',agency:'amt arbeitsamt arbeitsagentur agentur für arbeit jobcenter behörde kostenträger',unassigned:'ohne zuordnung unbekannt'})[p?.participantOrigin||'unassigned']||'');
  }
  function matchesOrigin(p,filter='all'){return filter==='all'||(p?.participantOrigin||'unassigned')===filter;}
  function filterIssuedCertificates(rows,query,mode,origin='all'){
    const q=String(query||'').trim().toLocaleLowerCase('de-DE');
    return rows.filter(r=>matchesOrigin(r,origin)&&(mode==='all'||(mode==='review'?['sending','uncertain','unknown'].includes(r.status):r.status===mode))&&(!q||[r.name,r.email,r.title,r.reference,originSearchText(r)].some(v=>String(v||'').toLocaleLowerCase('de-DE').includes(q))));
  }
  // Staff-recorded completions, not self-study results, remain visible even without a PDF.
  function completedRecordRows(snapshot,stored,listUnavailable=false,asOf=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date())){
    const people=new Map(snapshot.students.map(p=>[p.id,p]));
    const issued=new Map(issuedCertificateRows(snapshot,stored).map(r=>[r.id,r]));
    return snapshot.completions.filter(r=>!r.revokedAt&&['exam','training','instruction'].includes(r.kind)&&['passed','failed','attended'].includes(r.outcome)&&/^\d{4}-\d{2}-\d{2}$/.test(r.completedAt||'')&&Number.isFinite(Date.parse(r.completedAt+'T12:00:00Z'))&&new Date(r.completedAt+'T12:00:00Z').toISOString().slice(0,10)===r.completedAt&&r.completedAt<=asOf).map(r=>{
      const p=people.get(r.student),c=issued.get(r.id);
      return {...r,name:p?.name||'Teilnehmer nicht verfügbar',email:p?.email||'',company:p?.company||'',participantOrigin:p?.participantOrigin||'unassigned',personAvailable:!!p,certificate:c?'issued':listUnavailable&&certificateEligible(r)?'unknown':'none'};
    }).sort((a,b)=>b.completedAt.localeCompare(a.completedAt)||a.id.localeCompare(b.id));
  }
  function filterCompletedRecords(rows,{query='',kind='all',outcome='all',from='',to='',origin='all'}={}){
    const q=String(query).trim().toLocaleLowerCase('de-DE');
    return rows.filter(r=>matchesOrigin(r,origin)&&(kind==='all'||r.kind===kind)&&(outcome==='all'||r.outcome===outcome)&&(!from||r.completedAt>=from)&&(!to||r.completedAt<=to)&&(!q||[r.name,r.email,r.title,r.reference,originSearchText(r)].some(v=>String(v||'').toLocaleLowerCase('de-DE').includes(q))));
  }
  // Print a documentation extract, never an official certificate or a signature.
  function completionPrintMarkup(record,person){
    return '<h1>Schulungs- und Prüfungseintrag</h1><p>Fahrschule Abbate · Abbate Lernraum</p><dl>'+[
      ['Teilnehmer',person?.name||'Teilnehmer nicht verfügbar'],['Bezeichnung',record.title],['Nachweisart',M.kinds[record.kind]],['Ergebnis',M.outcomes[record.outcome]],['Durchgeführt am',day(record.completedAt)],['Referenz',record.reference]
    ].map(([label,value])=>'<div><dt>'+safe(label)+'</dt><dd>'+safe(value)+'</dd></div>').join('')+'</dl><p class="admin-print-note">Auszug aus der Teilnehmerverwaltung. Kein ausgestelltes Zertifikat und kein Ersatz für einen offiziellen Befähigungsnachweis.</p>';
  }
  function printCompletionRecord(id){
    if(view!=='admin'||state.me?.role!=='admin')return;
    const record=completedRecordRows(state,certRecords,!!certStatus.listUnavailable).find(r=>r.id===id);
    if(!record)return;
    document.querySelector('#admin-print-record')?.remove();
    const sheet=document.createElement('section');
    sheet.id='admin-print-record';
    sheet.innerHTML=completionPrintMarkup(record,state.students.find(p=>p.id===record.student));
    document.body.append(sheet);
    const clean=()=>{sheet.remove();window.removeEventListener('afterprint',clean);};
    window.addEventListener('afterprint',clean,{once:true});
    try{window.print();}catch(error){clean();throw error;}
  }
  function focusOverviewRecord(id){
    const detail=document.querySelector('#account-detail');
    if(!detail)return;
    const history=detail.querySelector('.portal-admin-history');
    if(history)history.open=true;
    const record=Array.from(detail.querySelectorAll('[data-record-id]')).find(node=>node.dataset.recordId===id);
    const target=record||history||detail.querySelector('.portal-account-heading')||detail;
    target.classList.add('admin-record-target');
    target.setAttribute('tabindex','-1');
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'start',behavior:'instant'});
  }
  function completionOverviewMarkup(){
    return '<section id="completion-overview-pane" hidden aria-label="Abgeschlossene Prüfungen und Schulungen"><div id="completion-overview-stats" class="admin-cert-overview-stats"></div><div class="admin-cert-overview-filters admin-completion-filters"><label class="admin-completion-search">Name, Firma, Teilnahmeart oder Referenz<input id="completion-overview-search" type="search" placeholder="z. B. WLC, privat oder Jobcenter" autocomplete="off"></label>'+originFilterMarkup('completion-overview-origin')+'<label>Nachweisart<select id="completion-overview-kind"><option value="all">Alle Arten</option><option value="exam">Prüfungen</option><option value="training">Schulungen</option><option value="instruction">Unterweisungen</option></select></label><label>Ergebnis<select id="completion-overview-outcome"><option value="all">Alle Ergebnisse</option><option value="passed">Bestanden</option><option value="attended">Teilgenommen</option><option value="failed">Nicht bestanden</option></select></label><label>Durchgeführt ab<input id="completion-overview-from" type="date"></label><label>Durchgeführt bis<input id="completion-overview-to" type="date"></label></div><p class="portal-hint" id="completion-overview-count" role="status"></p><div id="completion-overview-results" class="admin-cert-overview-results"></div><p class="portal-hint">Nur von der Fahrschule bestätigte Einträge. Lern-App-Übungsrunden und zurückgezogene Einträge werden nicht berücksichtigt. Die Übersicht zählt einzelne Durchführungen, nicht eindeutige Teilnehmer.</p></section>';
  }
  function renderCompletionOverview(dialog){
    const rows=completedRecordRows(state,certRecords,!!certStatus.listUnavailable);
    const pane=dialog.querySelector('#completion-overview-pane'),value=id=>pane.querySelector('#completion-overview-'+id).value;
    const stats=[['Prüfungen bestanden',rows.filter(r=>r.kind==='exam'&&r.outcome==='passed').length],['Nicht bestanden',rows.filter(r=>r.kind==='exam'&&r.outcome==='failed').length],['Schulungen',rows.filter(r=>r.kind==='training').length],['Unterweisungen',rows.filter(r=>r.kind==='instruction').length]];
    pane.querySelector('#completion-overview-stats').innerHTML=stats.map(([label,n])=>'<div><small>'+label+'</small><strong>'+n+'</strong></div>').join('');
    const filtered=filterCompletedRecords(rows,{query:value('search'),kind:value('kind'),outcome:value('outcome'),from:value('from'),to:value('to'),origin:value('origin')});
    pane.querySelector('#completion-overview-count').textContent=filtered.length+' von '+rows.length+' Einträgen · Neueste Durchführung zuerst';
    const list=pane.querySelector('#completion-overview-results');
    if(value('from')&&value('to')&&value('from')>value('to')){list.innerHTML='<p class="admin-cert-empty">Bitte einen gültigen Zeitraum auswählen.</p>';return;}
    const labels={issued:'Zertifikat ausgestellt',none:'Kein Zertifikat hinterlegt',unknown:'Zertifikatsstatus unbekannt'};
    list.innerHTML=filtered.map(r=>'<article class="admin-cert-row"><div class="admin-cert-row-main"><strong>'+safe(r.name)+'</strong><small class="abbate-origin-caption">'+safe(originDisplay(r))+'</small><small>'+safe(r.email)+'</small><p>'+safe(r.title)+'</p><small>'+safe(M.kinds[r.kind])+' · Durchgeführt am '+safe(day(r.completedAt))+'</small><small>Referenz: '+safe(r.reference)+'</small></div><div class="admin-completion-row-actions"><span class="admin-cert-mail-status admin-record-outcome '+safe(r.outcome)+'">'+safe(M.outcomes[r.outcome])+'</span><small class="admin-completion-certificate">'+safe(labels[r.certificate])+'</small><div class="admin-completion-links">'+(r.certificate==='issued'?'<button type="button" class="secondary" data-cert-download="'+safe(r.id)+'">PDF öffnen / speichern</button>':'<button type="button" class="secondary" data-record-print="'+safe(r.id)+'">Eintrag als PDF speichern</button>')+(r.personAvailable?'<button type="button" class="primary" data-person="'+safe(r.student)+'" data-overview-record="'+safe(r.id)+'">Teilnehmer öffnen</button>':'')+'</div></div></article>').join('')||'<p class="admin-cert-empty">'+(rows.length?'Keine passenden Einträge gefunden.':'Noch keine Schulungen oder Prüfungen dokumentiert.')+'</p>';
  }
  function setCertificateOverviewMode(dialog,mode){
    if(!dialog||state.me?.role!=='admin')return;
    mode=mode==='completions'?'completions':'certificates';
    dialog.dataset.overviewMode=mode;
    for(const button of dialog.querySelectorAll('[data-overview-mode]'))button.setAttribute('aria-pressed',String(button.dataset.overviewMode===mode));
    dialog.querySelector('#certificate-overview-pane').hidden=mode!=='certificates';
    dialog.querySelector('#completion-overview-pane').hidden=mode!=='completions';
    dialog.querySelector('#cert-overview-error').textContent='';
    renderCertificateOverview();
    dialog.querySelector('.admin-cert-overview-body').scrollTop=0;
  }
  // Standard uncompressed ZIP (UTF-8 names, CRC32, local headers and central directory).
  // PDF payloads are already compressed; no external ZIP library or data transfer is needed.
  function certificateZip(entries,stamp=new Date()){
    const encoder=new TextEncoder(),table=new Uint32Array(256);
    for(let i=0;i<256;i++){let c=i;for(let j=0;j<8;j++)c=c&1?(0xedb88320^(c>>>1)):c>>>1;table[i]=c>>>0;}
    const crc=bytes=>{let c=0xffffffff;for(const b of bytes)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
    const year=Math.max(1980,Math.min(2107,stamp.getFullYear()));
    const date=((year-1980)<<9)|((stamp.getMonth()+1)<<5)|stamp.getDate(),time=(stamp.getHours()<<11)|(stamp.getMinutes()<<5)|(stamp.getSeconds()>>1);
    const files=[],central=[],names=new Set();let offset=0,centralSize=0;
    if(!entries.length||entries.length>65535)throw Error('Ungültige Anzahl an Archivdateien.');
    for(const entry of entries){
      if(typeof entry.name!=='string'||!entry.name||/[\\/\x00-\x1f]/.test(entry.name)||entry.name==='.'||entry.name==='..')throw Error('Ungültiger Archiv-Dateiname.');
      const key=entry.name.normalize('NFC').toLowerCase();
      if(names.has(key))throw Error('Doppelter Archiv-Dateiname.');names.add(key);
      const name=encoder.encode(entry.name),data=entry.bytes;
      if(!(data instanceof Uint8Array)||name.length>255||data.length>0xffffffff||offset+30+name.length+data.length>0xffffffff)throw Error('Archiv ist zu groß.');
      const checksum=crc(data),local=new Uint8Array(30),lv=new DataView(local.buffer);
      lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x0800,true);lv.setUint16(10,time,true);lv.setUint16(12,date,true);
      lv.setUint32(14,checksum,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);lv.setUint16(26,name.length,true);
      const head=new Uint8Array(46),cv=new DataView(head.buffer);
      cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true);cv.setUint16(12,time,true);cv.setUint16(14,date,true);
      cv.setUint32(16,checksum,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);
      files.push(local,name,data);central.push(head,name);offset+=local.length+name.length+data.length;centralSize+=head.length+name.length;
    }
    if(offset+centralSize+22>0xffffffff)throw Error('Archiv ist zu groß.');
    const end=new Uint8Array(22),ev=new DataView(end.buffer);
    ev.setUint32(0,0x06054b50,true);ev.setUint16(8,entries.length,true);ev.setUint16(10,entries.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);
    return new Blob([...files,...central,end],{type:'application/zip'});
  }
  async function freshCertificateArchiveRows(){
    const snapshot=await B.state();
    if(snapshot.me?.role!=='admin'||snapshot.me.id!==state.me?.id||snapshot.me.school!==state.me?.school)throw Error('Administrator-Zugang erforderlich.');
    const ids=snapshot.completions.filter(r=>certificateEligible(r)&&!r.revokedAt).map(r=>r.id),stored=new Map();
    for(let i=0;i<ids.length;i+=100){
      const batch=ids.slice(i,i+100),result=await certCall({action:'list',ids:batch});
      if(!Array.isArray(result?.certificates))throw Error('Zertifikatsliste konnte nicht vollständig geladen werden.');
      for(const row of result.certificates){
        if(!batch.includes(row.completion_id)||stored.has(row.completion_id))throw Error('Zertifikatsliste ist inkonsistent.');
        stored.set(row.completion_id,row);
      }
    }
    return issuedCertificateRows(snapshot,stored);
  }
  async function buildCertificateArchive(rows,fetchPDF,progress,stamp=new Date()){
    if(!rows.length)throw Error('Keine gültigen ausgestellten Zertifikate vorhanden.');
    if(rows.length>=65535)throw Error('Zu viele Zertifikate für eine ZIP-Datei.');
    const entries=[],manifest=[],names=new Set();let bytesTotal=0;
    for(const r of rows){
      if(!r.name||r.name==='Teilnehmer nicht verfügbar')throw Error('Teilnehmername fehlt für '+r.reference+'. Export abgebrochen.');
      const data=await fetchPDF(r);
      if(!data?.pdf||data.reference!==r.reference||data.issuedAt!==r.issuedAt)throw Error('Zertifikat '+r.reference+' wurde geändert oder fehlt. Export bitte erneut starten.');
      const bytes=Uint8Array.from(atob(data.pdf),x=>x.charCodeAt(0));
      if(bytes.length<5||String.fromCharCode(...bytes.slice(0,5))!=='%PDF-')throw Error('Ungültige PDF für '+r.reference+'. Export abgebrochen.');
      bytesTotal+=bytes.length;
      if(bytesTotal>512*1024*1024)throw Error('Das Archiv überschreitet 512 MB. Bitte den Export aufteilen.');
      let name=certificateFilename({name:r.name},r,r.reference);
      if(names.has(name.toLowerCase())){
        const suffix='_'+r.id+'.pdf',chars=Array.from(name.slice(0,-4)),encoder=new TextEncoder();
        while(encoder.encode(chars.join('')+suffix).length>255)chars.pop();
        name=chars.join('')+suffix;
      }
      if(names.has(name.toLowerCase()))throw Error('Doppelte Zertifikatskennung.');
      names.add(name.toLowerCase());entries.push({name,bytes});
      manifest.push({dateiname:name,teilnehmer:r.name,nachweis:r.title,referenz:r.reference,durchgefuehrtAm:r.completedAt,ausgestelltAm:r.issuedAt});
      progress?.(entries.length,rows.length);
    }
    const overview={format:1,erstelltAm:stamp.toISOString(),anzahl:manifest.length,umfang:'Alle gültigen ausgestellten Zertifikate; kein vollständiger Datenbankexport.',zertifikate:manifest};
    entries.push({name:'Archivuebersicht.json',bytes:new TextEncoder().encode(JSON.stringify(overview,null,2))});
    return certificateZip(entries,stamp);
  }
  let certificateArchiveBusy=false;
  async function exportAllCertificates(){
    if(view!=='admin'||state.me?.role!=='admin'||certificateArchiveBusy)return;
    const dialog=root.querySelector('#certificate-overview'),button=dialog?.querySelector('[data-cert-export-all]');
    if(!button||button.disabled)return;
    certificateArchiveBusy=true;button.disabled=true;
    const status=message=>{const el=root.querySelector('#cert-export-status');if(el)el.textContent=message;};
    try{
      status('Aktuelle Zertifikatsliste wird geladen …');
      const rows=await freshCertificateArchiveRows();
      if(!rows.length)throw Error('Keine gültigen ausgestellten Zertifikate vorhanden.');
      if(!confirm(rows.length+' gültige Zertifikate mit personenbezogenen Daten als ZIP herunterladen? Bitte geschützt speichern. Es wird nichts gelöscht.')){status('Export abgebrochen.');return;}
      const stamp=new Date();
      const zip=await buildCertificateArchive(rows,r=>certCall({action:'download',completionId:r.id,confirmed:true}),(n,total)=>status(n+' von '+total+' PDFs geladen …'),stamp);
      status('Vollständigkeit wird geprüft …');
      const current=await freshCertificateArchiveRows();
      const key=records=>JSON.stringify(records.map(r=>[r.id,r.reference,r.name,r.title,r.completedAt,r.issuedAt]).sort((a,b)=>a[0].localeCompare(b[0])));
      if(key(current)!==key(rows))throw Error('Das Archiv wurde während des Exports geändert. Bitte erneut herunterladen.');
      const url=URL.createObjectURL(zip),a=document.createElement('a');
      a.href=url;a.download='Abbate-Zertifikatsarchiv_'+new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(stamp)+'_'+rows.length+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
      status(rows.length+' PDFs vollständig zusammengestellt. Bitte den Download und das entpackte Archiv kontrollieren.');
      notice('ZIP-Archiv mit '+rows.length+' Zertifikaten erstellt.');
    }catch(error){status('Kein ZIP erstellt: '+String(error?.message||'Export fehlgeschlagen.'));notice('Zertifikatsexport fehlgeschlagen. Bitte erneut versuchen.');}
    finally{certificateArchiveBusy=false;const current=root.querySelector('[data-cert-export-all]');if(current)current.disabled=!!certStatus.listUnavailable||!issuedCertificateRows(state,certRecords).length;}
  }
  function certificateOverview(){
    if(state.me?.role!=='admin')return '';
    return '<dialog id="certificate-overview" class="admin-cert-overview" aria-labelledby="certificate-overview-title"><header class="admin-cert-overview-header"><div><span class="portal-eyebrow">Nachweisarchiv</span><h2 id="certificate-overview-title">Zertifikate &amp; Abschlüsse</h2><p>Schulungen, Prüfungen und ausgestellte Zertifikate im Überblick.</p></div><form method="dialog" id="cert-overview-dismiss" class="admin-overview-dismiss"><button type="submit" class="admin-viewer-close" data-cert-overview-close aria-label="Übersicht schließen"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></form></header><div class="admin-cert-overview-body"><div class="admin-overview-switch" role="group" aria-label="Übersichtsbereich"><button type="button" data-overview-mode="certificates" aria-pressed="true">Ausgestellte Zertifikate</button><button type="button" data-overview-mode="completions" aria-pressed="false">Prüfungen &amp; Schulungen</button></div><p class="portal-error" id="cert-overview-error" role="alert"></p><section id="certificate-overview-pane"><div id="cert-overview-stats" class="admin-cert-overview-stats"></div><section class="cert-export-card" aria-labelledby="cert-export-heading"><div class="cert-export-copy"><div class="cert-export-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h16v12H4zM3 4h18v4H3zM10 12h4"/></svg></div><div class="cert-export-description"><h3 id="cert-export-heading">Zertifikatsarchiv</h3><p>Alle ausgestellten, gültigen PDFs gesammelt sichern.</p><small>Dateinamen mit Teilnehmername, Nachweisart und Referenz.</small></div></div><button type="button" class="primary cert-export-button" data-cert-export-all aria-describedby="cert-export-status" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg><span data-cert-export-label>Alle Zertifikate als ZIP</span></button><p class="cert-export-status" id="cert-export-status" role="status" aria-live="polite">Unabhängig von Suchfiltern · Daten bleiben in der App erhalten.</p></section><div class="admin-cert-overview-filters"><label>Name, Firma, Teilnahmeart oder Referenz<input type="search" id="cert-overview-search" placeholder="z. B. WLC, privat oder Jobcenter" autocomplete="off"></label>'+originFilterMarkup('cert-overview-origin')+'<label>Versandstatus<select id="cert-overview-filter"><option value="all">Alle Zertifikate</option><option value="accepted">Vom Mailserver angenommen</option><option value="not_sent">Noch nicht versendet</option><option value="review">Versand prüfen</option></select></label></div><p class="portal-hint" id="cert-overview-count" role="status"></p><div id="cert-overview-results" class="admin-cert-overview-results"></div><p class="portal-hint">„Vom Mailserver angenommen“ bedeutet nicht, dass die E-Mail bereits gelesen oder im Posteingang zugestellt wurde. Zurückgezogene Nachweise werden nicht angezeigt.</p></section>'+completionOverviewMarkup()+'</div></dialog>';
  }
  function renderCertificateOverview(){
    const dialog=root.querySelector('#certificate-overview');
    if(!dialog||state.me?.role!=='admin')return;
    if(dialog.dataset.overviewMode==='completions'){renderCompletionOverview(dialog);return;}
    const stats=dialog.querySelector('#cert-overview-stats'),list=dialog.querySelector('#cert-overview-results'),count=dialog.querySelector('#cert-overview-count');
    const exportButton=dialog.querySelector('[data-cert-export-all]');
    if(exportButton)exportButton.disabled=true;
    if(certStatus.listUnavailable){
      stats.innerHTML='';list.innerHTML='<p class="admin-alert">Zertifikate konnten nicht vollständig geladen werden. Bitte die Verwaltung aktualisieren.</p>';count.textContent='';return;
    }
    const rows=issuedCertificateRows(state,certRecords);
    if(exportButton){exportButton.disabled=certificateArchiveBusy||!rows.length;exportButton.querySelector('[data-cert-export-label]').textContent='Alle '+rows.length+' als ZIP';}
    const accepted=rows.filter(r=>r.status==='accepted').length,open=rows.filter(r=>r.status==='not_sent').length;
    stats.innerHTML=[['Ausgestellt',rows.length],['Mail angenommen',accepted],['Nicht versendet',open],['Versand prüfen',rows.length-accepted-open]].map(([label,n])=>'<div><small>'+label+'</small><strong>'+n+'</strong></div>').join('');
    const filtered=filterIssuedCertificates(rows,dialog.querySelector('#cert-overview-search').value,dialog.querySelector('#cert-overview-filter').value,dialog.querySelector('#cert-overview-origin').value);
    count.textContent=filtered.length+' von '+rows.length+' Zertifikaten';
    const issuedDate=value=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeZone:'Europe/Berlin'}).format(new Date(value)):'Unbekannt';
    const labels={accepted:'Vom Mailserver angenommen',not_sent:'Nicht versendet',sending:'Versand läuft',uncertain:'Versand unklar',unknown:'Status unbekannt'};
    list.innerHTML=filtered.map(r=>'<article class="admin-cert-row"><div class="admin-cert-row-main"><strong>'+safe(r.name)+'</strong><small class="abbate-origin-caption">'+safe(originDisplay(r))+'</small><small>'+safe(r.email)+'</small><p>'+safe(r.title)+'</p><small>Ausgestellt: '+safe(issuedDate(r.issuedAt))+' · '+safe(r.reference)+'</small></div><div class="admin-cert-row-actions"><span class="admin-cert-mail-status '+safe(r.status)+'">'+safe(labels[r.status])+'</span><button type="button" class="secondary" data-cert-download="'+safe(r.id)+'">PDF öffnen / speichern</button></div></article>').join('')||'<p class="admin-cert-empty">'+(rows.length?'Keine passenden Zertifikate gefunden.':'Noch keine Zertifikate ausgestellt.')+'</p>';
  }
  const examCourses={gabelstapler:'Gabelstapler',hebebuehnen:'Hubarbeitsbühnen',krane:'Krane',lasten:'Anschlagen von Lasten',bagger:'Erdbaumaschinen & Bagger',ladungssicherung:'Ladungssicherung',abseilen:'Abseilen aus Höhen'};
  const examLabel=r=>({pending:'Bewertung offen',passed:'Bestanden',failed:'Nicht bestanden'})[r.review]||'Bewertung offen';
  const examDate=r=>new Date(r.submitted_at).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Berlin'});
  function examOverview(){
    if(!B.isStaff(state.me))return '';
    return '<dialog id="exam-overview" class="admin-cert-overview" aria-labelledby="exam-overview-title"><header class="admin-cert-overview-header"><div><span class="portal-eyebrow">Prüfungsarchiv</span><h2 id="exam-overview-title">Prüfungsergebnisse</h2><p>Alle verbindlich abgegebenen Theorieprüfungen, serverseitig ausgewertet.</p></div><form method="dialog" id="exam-overview-dismiss" class="admin-overview-dismiss"><button type="submit" class="admin-viewer-close" aria-label="Übersicht schließen">×</button></form></header><div class="admin-cert-overview-body"><div class="admin-cert-overview-filters exam-filters"><label>Name, Firma, Teilnahmeart oder Referenz<input type="search" id="exam-search" placeholder="z. B. WLC, privat oder Jobcenter"></label>'+originFilterMarkup('exam-origin-filter')+'<label>Fachbereich<select id="exam-course"><option value="">Alle Fachbereiche</option>'+Object.entries(examCourses).map(([id,name])=>'<option value="'+safe(id)+'">'+safe(name)+'</option>').join('')+'</select></label><label>Bewertung<select id="exam-review-filter"><option value="">Alle Ergebnisse</option><option value="pending">Bewertung offen</option><option value="passed">Bestanden</option><option value="failed">Nicht bestanden</option></select></label></div><div id="exam-stats" class="admin-cert-overview-stats"></div><p class="portal-hint">Neue Theorieprüfungen werden automatisch ausgewertet und ab 60 % richtigen Antworten als bestanden gewertet. Eine praktische Befähigung oder ein Zertifikat wird nicht automatisch bestätigt.</p><p id="exam-error" class="portal-error" role="alert"></p><p id="exam-count" class="portal-hint" role="status"></p><div id="exam-results" class="admin-cert-overview-results"></div><div class="portal-actions"><button class="secondary" type="button" data-exam-page="-1">Zurück</button><button class="secondary" type="button" data-exam-page="1">Weitere Ergebnisse</button></div></div></dialog>';
  }
  function renderExamOverview(){
    const d=root.querySelector('#exam-overview');if(!d)return;
    const rows=d.querySelector('#exam-results'),stats=d.querySelector('#exam-stats'),count=d.querySelector('#exam-count');
    if(examError){rows.innerHTML='<p class="admin-alert">Prüfungsergebnisse konnten nicht geladen werden. Bitte Verwaltung aktualisieren.</p>';return;}
    const people=new Map(state.students.map(p=>[p.id,p]));
    const person=r=>people.get(r.participant_id);
    const name=r=>r.guest_name||person(r)?.name||'Teilnehmer nicht verfügbar';
    const query=d.querySelector('#exam-search').value.trim().toLocaleLowerCase('de-DE'),course=d.querySelector('#exam-course').value,review=d.querySelector('#exam-review-filter').value,origin=d.querySelector('#exam-origin-filter').value;
    const filtered=examRows.filter(r=>matchesOrigin(person(r),origin)&&(!query||(name(r)+' '+r.id+' '+(person(r)?.email||'')+' '+originSearchText(person(r))).toLocaleLowerCase('de-DE').includes(query))&&(!course||r.course===course)&&(!review||r.review===review));
    stats.innerHTML=[['Abgegeben',examRows.length],['Bewertung offen',examRows.filter(r=>r.review==='pending').length],['Bestanden',examRows.filter(r=>r.review==='passed').length],['Nicht bestanden',examRows.filter(r=>r.review==='failed').length]].map(([label,n])=>'<div><small>'+label+'</small><strong>'+n+'</strong></div>').join('');
    const size=25;examPage=Math.min(Math.max(0,examPage),Math.max(0,Math.ceil(filtered.length/size)-1));
    count.textContent=filtered.length+' von '+examRows.length+' Prüfungen · Seite '+(examPage+1)+' / '+Math.max(1,Math.ceil(filtered.length/size));
    d.querySelector('[data-exam-page="-1"]').disabled=examPage===0;d.querySelector('[data-exam-page="1"]').disabled=(examPage+1)*size>=filtered.length;
    rows.innerHTML=filtered.slice(examPage*size,(examPage+1)*size).map(r=>'<article class="admin-cert-row exam-result-row"><div class="admin-cert-row-main"><strong>'+safe(name(r))+'</strong><small class="abbate-origin-caption">'+safe(originDisplay(person(r)))+'</small><p>'+safe(examCourses[r.course]||r.course)+' · '+r.score+' / '+r.total+' richtig ('+Math.round(r.score/r.total*100)+' %)</p><small>'+safe(examDate(r))+' · '+safe(r.id.slice(0,8).toUpperCase())+' · Sprache '+safe(r.language)+'</small><p><strong>'+safe(examLabel(r))+'</strong></p></div><div class="admin-cert-row-actions"><button class="secondary" type="button" data-exam-detail="'+safe(r.id)+'">Antworten ansehen</button><label>Bewertung<select data-exam-review="'+safe(r.id)+'"><option value="pending" '+(r.review==='pending'?'selected':'')+'>Offen</option><option value="passed" '+(r.review==='passed'?'selected':'')+'>Bestanden</option><option value="failed" '+(r.review==='failed'?'selected':'')+'>Nicht bestanden</option></select></label></div><div class="exam-answer-details portal-wide" data-exam-answers="'+safe(r.id)+'" hidden></div></article>').join('')||'<p class="admin-cert-empty">Keine passenden abgegebenen Prüfungen.</p>';
  }
  async function openExamAnswers(button){
    const id=button.dataset.examDetail,target=button.closest('.exam-result-row')?.querySelector('[data-exam-answers]');if(!target)return;
    if(!target.hidden){target.hidden=true;return;}target.hidden=false;target.textContent='Antworten werden geladen …';button.disabled=true;
    try{
      const r=await B.examDetail(id);
      target.innerHTML=(r.details||[]).map((q,i)=>'<div class="portal-record"><strong>'+String(i+1)+'. '+safe(q.title)+'</strong><p>'+safe(q.context||'')+'</p><p>Antwort: '+safe(Number.isInteger(q.selected)?q.answers[q.selected]:'Nicht beantwortet')+'</p><p>Richtige Antwort laut Fragenkatalog: '+safe(q.answers[q.correct])+'</p><small>'+ (q.correct===q.selected?'Richtig':'Falsch / offen')+'</small></div>').join('')||'<p>Keine Antwortdetails vorhanden.</p>';
    }catch{target.textContent='Antworten konnten nicht geladen werden.';}finally{button.disabled=false;}
  }
  function participantEntryData(values){
    try{
      const clean=value=>String(value||'').trim().replace(/\s+/g,' ');
      const names=registrationNames({firstName:clean(values.firstName),lastName:clean(values.lastName)});
      const email=String(values.email||'').trim();
      if(email&&registrationEmailProblem(email))throw Error('Bitte eine gültige E-Mail-Adresse eingeben oder das optionale Feld leer lassen.');
      const origin=participantOriginData(values);
      return {firstName:names.first_name,lastName:names.last_name,
        birthDate:values.birthDate?validBirthDate(values.birthDate):'',email,...origin};
    }catch(error){error.code='invalid_participant_entry';throw error;}
  }
  function participantRequestId(){
    if(globalThis.crypto?.randomUUID)return globalThis.crypto.randomUUID();
    const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
    const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
  }
  function participantCreateDialog(){
    if(state.me?.role!=='admin')return '';
    return `<dialog id="participant-create-dialog" class="participant-create-dialog" aria-labelledby="participant-create-title" aria-describedby="participant-create-description">
      <header class="participant-create-header"><div><span class="portal-eyebrow">Teilnehmerverwaltung</span><h2 id="participant-create-title">Teilnehmer hinzufügen</h2><p id="participant-create-description">Erfasse einen Teilnehmer für Schulungen und Nachweise. Eine eigene Registrierung ist dafür nicht erforderlich.</p></div><button class="participant-create-close" type="button" data-participant-create-close aria-label="Teilnehmerformular schließen">×</button></header>
      <form id="participant-create-form" autocomplete="off">
        <fieldset class="participant-create-fields" data-participant-fields><legend class="admin-sr-only">Teilnehmerdaten</legend>
          <label>Vorname<input name="firstName" type="text" maxlength="120" autocomplete="off" data-lpignore="true" data-1p-ignore required></label>
          <label>Nachname<input name="lastName" type="text" maxlength="120" autocomplete="off" data-lpignore="true" data-1p-ignore required></label>
          <label>Geburtsdatum (optional)<input name="birthDate" type="date" min="1900-01-01" max="${M.today()}" autocomplete="off"></label>
          <label>E-Mail-Adresse (optional)<input name="email" type="email" maxlength="254" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="participant-email-hint"><small id="participant-email-hint" class="portal-hint">Kontaktadresse, z. B. für den späteren Zertifikatsversand.</small></label>
          ${participantOriginFields().replace('<legend>Wie nimmst du teil?</legend>','<legend>Teilnahmeart</legend>')}
          <label class="learner-option"><input name="learnerAccess" type="checkbox" value="yes"><span><strong>Lernzugang erstellen</strong><small>Benutzername und einmaliges Startpasswort für Lerninhalte und Theorieprüfungen. Auch ohne E-Mail.</small></span></label>
        </fieldset>
        <div class="participant-create-note"><span class="participant-source-badge">Selbst eingetragen</span><p>Ohne Auswahl hat der Teilnehmer keinen eigenen Lernzugang. Du kannst ihn später in der Akte erstellen.</p></div>
        <p id="participant-create-error" class="portal-error" role="alert" tabindex="-1"></p>
        <p class="participant-create-status" data-participant-create-status role="status" aria-live="polite"></p>
        <footer class="participant-create-actions"><button class="secondary" type="button" data-participant-create-discard>Eingaben verwerfen</button><button class="primary" type="submit" data-participant-create-save>Teilnehmer speichern</button></footer>
      </form>
    </dialog>`;
  }
  let participantDialogTrigger=null;
  function openParticipantCreate(trigger){
    if(view!=='admin'||state?.me?.role!=='admin')return;
    const dialog=root.querySelector('#participant-create-dialog'),form=dialog?.querySelector('#participant-create-form');
    if(!dialog||!form||dialog.open)return;
    participantDialogTrigger=trigger;
    form.dataset.requestId ||= participantRequestId();
    dialog.setAttribute('data-abbate-update-block','');
    dialog.showModal();
    (form.dataset.createdId?form.querySelector('[data-participant-create-save]'):form.querySelector('[name="firstName"]'))?.focus();
  }
  function closeParticipantCreate(discard=false){
    const dialog=root.querySelector('#participant-create-dialog');
    const form=dialog?.querySelector('#participant-create-form');
    if(!dialog||!form||form.dataset.busy)return;
    if(discard&&!form.dataset.createdId){
      form.reset();syncParticipantOrigin(form);
      delete form.dataset.requestId;
      form.querySelector('#participant-create-error').textContent='';
      form.querySelector('[data-participant-create-status]').textContent='';
    }
    dialog.close();
  }
  function wireParticipantCreate(){
    const dialog=root.querySelector('#participant-create-dialog');if(!dialog)return;
    dialog.addEventListener('cancel',event=>{if(dialog.querySelector('#participant-create-form')?.dataset.busy)event.preventDefault();});
    dialog.addEventListener('close',()=>{
      dialog.removeAttribute('data-abbate-update-block');
      if(dialog.returnValue!=='created'&&participantDialogTrigger?.isConnected)participantDialogTrigger.focus({preventScroll:true});
      participantDialogTrigger=null;
    });
  }
  async function issueLearnerLogin(id,button){
    const p=state.students.find(person=>person.id===id);
    if(view!=='admin'||state.me?.role!=='admin'||p?.registrationSource!=='manual'||p.role!=='learner')return;
    const reset=!!p.loginName;
    if(reset&&!confirm('Neues Startpasswort für '+p.name+' ausstellen? Bisherige Zugänge und offene Sitzungen werden gesperrt. Der Benutzername bleibt gleich.'))return;
    if(button)button.disabled=true;
    try{
      const data=await B.issueLearnerLogin(id,reset);
      p.loginName=data.username;p.hasAccount=true;p.startExpiresAt=data.expiresAt;
      if(!reset)p.access='active';
      const modal=document.createElement('dialog');
      modal.className='portal-dialog learner-credentials';modal.setAttribute('aria-labelledby','learner-login-title');
      modal.setAttribute('data-abbate-update-block','');
      modal.innerHTML=`<span class="portal-eyebrow">Persönlicher Lernzugang</span><h2 id="learner-login-title">${safe(p.name)}</h2>
        <p>Gib diese Daten nur an den Teilnehmer weiter. Das Startpasswort wird nur jetzt angezeigt.</p>
        <dl><dt>Benutzername</dt><dd translate="no"></dd><dt>Startpasswort</dt><dd translate="no"></dd></dl>
        <p>Gültig bis ${safe(new Date(data.expiresAt).toLocaleString('de-DE',{timeZone:'Europe/Berlin',dateStyle:'medium',timeStyle:'short'}))} Uhr. Beim ersten Einloggen muss der Teilnehmer ein eigenes Passwort festlegen.</p>
        ${M.access(p)?'':'<p><strong>Zugang gesperrt.</strong> Zum Einloggen erst den Lernzugang freigeben.</p>'}
        <button type="button" class="primary">Daten übernommen</button>`;
      const fields=modal.querySelectorAll('dd');
      fields[0].textContent=data.username;fields[1].textContent=data.starter;
      const clean=()=>{modal.replaceChildren();modal.remove();window.removeEventListener('pagehide',clean);};
      modal.addEventListener('close',clean,{once:true});
      window.addEventListener('pagehide',clean,{once:true});
      modal.querySelector('button').onclick=()=>modal.close();
      document.body.append(modal);modal.showModal();
      admin();
    }catch{
      notice('Die Teilnehmerakte ist gespeichert. Bitte die Liste neu laden und den Lernzugang in der Akte prüfen. Falls nötig, ein neues Startpasswort ausstellen.');
    }finally{if(button)button.disabled=false;}
  }
  async function saveParticipantCreate(form){
    if(form.dataset.busy)return;
    const errorNode=form.querySelector('#participant-create-error'),status=form.querySelector('[data-participant-create-status]');
    const fields=form.querySelector('[data-participant-fields]'),submit=form.querySelector('[data-participant-create-save]');
    const dialog=form.closest('#participant-create-dialog');
    errorNode.textContent='';status.textContent='';
    try{
      if(view!=='admin'||state?.me?.role!=='admin')throw Error('Administrator access required');
      if(!form.reportValidity())return;
      const entry=form.dataset.createdId?null:participantEntryData(Object.fromEntries(new FormData(form)));
      form.dataset.requestId ||= participantRequestId();
      form.dataset.busy='true';form.setAttribute('aria-busy','true');
      fields.disabled=true;submit.disabled=true;
      dialog.querySelectorAll('[data-participant-create-close],[data-participant-create-discard]').forEach(button=>button.disabled=true);
      submit.textContent=form.dataset.createdId?'Wird geladen …':'Wird gespeichert …';
      status.textContent=form.dataset.createdId?'Teilnehmer wird geladen …':'Teilnehmer wird gespeichert …';
      if(!form.dataset.createdId){
        const result=await B.createParticipant({...entry,requestId:form.dataset.requestId});
        if(!result?.id)throw Error('Invalid participant response');
        form.dataset.createdId=result.id;
      }
      // Remember a confirmed save separately: a failed list refresh must never
      // turn a retry into a second participant or clear the entered details.
      await load();
      const id=form.dataset.createdId;
      if(!state?.me||state.me.role!=='admin'||!state.students.some(p=>p.id===id))throw Error('Participant refresh failed');
      selected=id;search='';filter='all';originFilter='all';
      const enable=form.elements?.namedItem('learnerAccess')?.checked;
      dialog.close('created');admin();
      if(enable){await issueLearnerLogin(id,root.querySelector('[data-learner-issue]'));return;}
      notice('Teilnehmer hinzugefügt und als „Selbst eingetragen“ gekennzeichnet.');
      requestAnimationFrame(()=>root.querySelector('#account-detail')?.focus({preventScroll:true}));
    }catch(error){
      status.textContent='';
      errorNode.textContent=form.dataset.createdId
        ?'Der Teilnehmer ist gespeichert. Die Liste konnte gerade nicht aktualisiert werden. Bitte „Teilnehmer anzeigen“ erneut wählen.'
        :error?.code==='invalid_participant_entry'?error.message:B.message(error);
      errorNode.focus();
    }finally{
      delete form.dataset.busy;form.removeAttribute('aria-busy');
      fields.disabled=!!form.dataset.createdId;submit.disabled=false;
      submit.textContent=form.dataset.createdId?'Teilnehmer anzeigen':'Teilnehmer speichern';
      dialog.querySelectorAll('[data-participant-create-close],[data-participant-create-discard]').forEach(button=>button.disabled=false);
      const discard=form.querySelector('[data-participant-create-discard]');
      if(discard)discard.textContent=form.dataset.createdId?'Schließen':'Eingaben verwerfen';
    }
  }
  function admin(){
    rememberPaymentOverview();
    certificatePreviewOwner=null;certificateDraft=null;certificatePreviewReady=false;previewSequence++;
    const workspace=state.me.role==='admin'?'<nav class="abbate-workspaces" aria-label="Arbeitsbereich"><span aria-current="page">Schulungsverwaltung</span><a href="./container.html">Containerprüfungen</a></nav>':'';
    root.innerHTML=`${workspace}<section class="portal-admin-heading"><div><span class="portal-eyebrow">Abbate Lernraum</span><h1>Teilnehmerverwaltung</h1><p class="admin-sr-only">Schulungen und Prüfungsergebnisse</p></div><div class="admin-toolbar">${state.me.role==='admin'?'<button type="button" class="primary admin-add-participant" data-participant-create-open aria-haspopup="dialog" aria-controls="participant-create-dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Teilnehmer hinzufügen</button>':''}<button type="button" class="secondary" data-refresh aria-label="Teilnehmer aktualisieren">Aktualisieren</button><button type="button" class="secondary admin-cert-overview-trigger" data-exam-overview-open aria-haspopup="dialog">Prüfungsergebnisse (${examError?'–':examRows.length})</button>${state.me.role==='admin'?'<button type="button" class="secondary admin-cert-overview-trigger" data-cert-overview-open aria-haspopup="dialog">Zertifikate &amp; Abschlüsse</button><button type="button" class="secondary admin-cert-overview-trigger" data-payment-overview-open aria-haspopup="dialog">Zahlungen</button>':''}<details class="admin-tools"><summary>Einstellungen</summary><div class="admin-tools-content">${signaturePanel()}<details class="portal-qr"><summary>QR-Code für alle Karten</summary><p>Der QR-Code führt zur Anmeldeseite und kann auf allen Schülerkarten verwendet werden.</p><canvas id="portal-qr" aria-label="Gemeinsamer Karten-QR-Code" style="image-rendering:pixelated"></canvas><p class="portal-hint">Der QR-Code enthält keine personenbezogenen Daten.</p><a class="portal-text" href="${AbbateCardQR.target}" target="_blank" rel="noopener noreferrer">Anmeldeseite öffnen ↗</a><button class="secondary" id="download-qr" type="button" disabled>PNG (Druckqualität) herunterladen</button><button class="secondary" id="download-qr-svg" type="button" disabled>SVG (Vektorformat) herunterladen</button></details><a class="portal-text" href="./konto.html#einstellungen">Mein Konto</a><button class="portal-text" data-logout>Abmelden</button></div></details></div></section><section class="portal-stats" aria-label="Teilnehmerübersicht">${accountStats()}</section>${annualOverview()}<div class="portal-admin-layout"><aside class="portal-sidebar" id="account-picker"><button type="button" id="account-picker-toggle" class="portal-picker-toggle" aria-expanded="false" aria-controls="account-picker-panel">${pickerLabel()}</button><div id="account-picker-panel" class="portal-picker-panel"><h2 class="admin-list-heading">Teilnehmer</h2><label class="admin-sr-only" for="account-search">Teilnehmer suchen</label><input id="account-search" type="search" name="abbate-directory-query" autocomplete="off" autocapitalize="none" spellcheck="false" data-lpignore="true" data-1p-ignore placeholder="Name, Firma, privat oder Amt" value="${safe(search)}"><label class="admin-sr-only" for="account-filter">Zugangsstatus</label><select id="account-filter"><option value="all">Alle Teilnehmer</option><option value="manual">Selbst eingetragen</option><option value="active">Aktiv</option><option value="inactive">Gesperrt</option><option value="payment:open">Zahlung offen</option><option value="payment:reported">Zahlung gemeldet</option><option value="payment:confirmed">Zahlung bestätigt</option></select>${originFilterMarkup('account-origin-filter',originFilter)}<div id="account-list" class="portal-people">${peopleList()}</div><a href="./konto.html#registrieren" class="portal-text" target="_blank" rel="noopener noreferrer">Registrierungsseite öffnen ↗</a></div></aside><div id="account-detail" class="portal-detail" tabindex="-1">${detail()}</div></div>${certificateOverview()}${examOverview()}${paymentDialog()}${participantCreateDialog()}`;
    wireParticipantCreate();
    document.querySelector('#account-filter').value=filter;
    document.querySelector('#account-origin-filter').value=originFilter;
    const canvas=document.querySelector('#portal-qr');
    AbbateCardQR.render(canvas).then(()=>{
      document.querySelector('#download-qr').disabled=false;
      document.querySelector('#download-qr-svg').disabled=false;
    }).catch(()=>{
      canvas.hidden=true;
      notice('QR-Code konnte nicht erstellt werden. Bitte die Seite aktualisieren.');
    });
  }
  function failure(error){root.innerHTML=`<section class="portal-empty"><h1>Gerade nicht erreichbar.</h1><p>${safe(B.message(error))}</p><button class="primary" data-refresh>Erneut versuchen</button><a class="portal-text" href="./konto.html">Zur Anmeldung</a></section>`;}
  // A recovery link must be confirmed by Supabase's PASSWORD_RECOVERY event.
  // A previously-used link can coexist with an already-signed-in browser:
  // never treat that existing session as proof that a reset link is valid.
  // The callback was captured before Supabase initialized and removed the URL fragment.
  // Preserve only boolean flags; never copy tokens to storage or application logs.
  const authReturn = globalThis.ABBATE_AUTH_RETURN || {recovery:false, failed:false};
  const recoveryLinkAttempt = authReturn.recovery === true;
  const failedAuthLink = authReturn.failed === true;
  let recoveryMode = false, passwordResetCompleted = false;
  function passwordResetSuccess(){
    root.innerHTML=`<section class="portal-empty portal-reset-success" role="status"><span class="portal-reset-success-icon" aria-hidden="true">✓</span><span class="portal-eyebrow">Passwort erfolgreich geändert</span><h1>Dein neues Passwort ist gespeichert.</h1><p>Du kannst dich jetzt mit deinem neuen Passwort bei Abbate Lernraum anmelden.</p><a class="primary" href="./konto.html">Jetzt anmelden ↗</a></section>`;
  }
  function invalidResetLink(){
    root.innerHTML=`<section class="portal-empty"><span class="portal-eyebrow">Dein Zugang</span><h1>Dieser Link ist nicht mehr gültig.</h1><p>Der Link wurde möglicherweise bereits verwendet oder ist abgelaufen. Fordere bitte einen neuen Link an, um dein Passwort sicher zurückzusetzen.</p><a class="primary" href="./konto.html?reset=neu#passwort">Neuen Link anfordern</a><a class="portal-text" href="./konto.html">Zur Anmeldung</a></section>`;
  }
  async function render(){
    root.setAttribute('aria-busy','true');
    try{
      // Handle auth callbacks BEFORE resolving profiles or performing signed-in redirects.
      // A replayed/expired recovery link must never fall through to the account page,
      // even when the browser still holds a perfectly valid prior session.
      // A successful password update must win over the old one-time recovery token.
      // SIGNED_OUT may fire before location.replace and trigger another render.
      if(view==='login' && (passwordResetCompleted || (location.hash==='#passwort-gesetzt'&&!failedAuthLink))){
        passwordResetSuccess();return;
      }
      if(view==='login' && failedAuthLink){invalidResetLink();return;}
      if(view==='login' && (recoveryLinkAttempt || recoveryMode)){
        // A session from an earlier login is NOT proof of a fresh recovery link.
        // Only Supabase's PASSWORD_RECOVERY callback authorizes this screen.
        // getSession waits for initial token processing, allowing the event to fire.
        const {data,error} = await B.client.auth.getSession();
        if(error || !data?.session || !recoveryMode){invalidResetLink();return;}
        const checked=await B.client.auth.getUser();
        if(checked.error || !checked.data?.user || checked.data.user.id!==data.session.user?.id){
          invalidResetLink();return;
        }
        newPassword();
        return;
      }
      await load();
      if(state.me && !(await B.termsAccepted())){termsGate();return;}
      if(view==='admin'){
        if(!state.me){root.innerHTML='<section class="portal-empty"><h1>Verwaltung anmelden.</h1><p>Dieser Bereich ist nur für berechtigte Mitarbeiter zugänglich.</p><a class="primary" href="./konto.html?next=verwaltung">Zur Anmeldung</a></section>';return;}
        if(!B.isStaff(state.me)){root.innerHTML='<section class="portal-empty"><h1>Kein Verwaltungszugang.</h1><p>Dein Konto besitzt keine aktive Mitarbeiterberechtigung.</p><a class="primary" href="./nachweise.html">Zu meinen Schulungen</a></section>';return;}
        if(!state.students.some(p=>p.id===selected&&p.id!==state.me.id))selected=state.students.find(p=>p.role==='learner'&&p.access==='pending')?.id||state.students.find(p=>p.id!==state.me.id)?.id||null;
        admin();
      }else if(view==='login'){
        if(location.hash==='#passwort'){recovery();return;}
        if(state.me){if(!(await B.termsAccepted())){termsGate();return;}if(location.search==='?next=verwaltung'){location.replace('./verwaltung.html');return;}if(location.hash==='#einstellungen'){settings();return;}location.replace('./nachweise.html');return;}
        if(registrationSuccessEmail){registrationComplete(registrationSuccessEmail);return;}
        login();
        if(new URLSearchParams(location.search).get('session')==='expired')notice("Du wurdest nach 5 Minuten Inaktivität abgemeldet. Bitte melde dich erneut an.");
      }else reader();
    }catch(error){failure(error);}finally{addPasswordToggles();syncShell();root.removeAttribute('aria-busy');}
  }
  async function mutate(work,success){await work();await load();if(view==='admin')admin();else reader();notice(success);}
  root.addEventListener('submit',async event=>{
    const form=event.target;
    // Preserve the browser's native dialog dismissal; it must never enter mutation handling.
    if(['cert-overview-dismiss','exam-overview-dismiss','payment-overview-dismiss'].includes(form.id)&&form.method==='dialog')return;
    if(form.id==='participant-create-form'){event.preventDefault();await saveParticipantCreate(form);return;}
    event.preventDefault();if(form.dataset.busy)return;
    const values=Object.fromEntries(new FormData(form));form.dataset.busy='true';form.setAttribute('aria-busy','true');
    const submit=event.submitter;if(submit)submit.disabled=true;
    if(form.id==='login-form'||form.id==='register-form')syncAuthNavigation();
    if(['certificate-form','annual-certificate-form','adr-certificate-form'].includes(form.id)&&(!submit||submit.value==='preview'))form.querySelector('[data-certificate-preview]')?.setAttribute('data-abbate-update-block','');
    try{
      let result;
      if(form.id==='terms-form'){if(values.termsAccepted!=='yes')throw Error('Bitte akzeptiere die AGB.');await B.acceptTerms();await render();return;}
      if(form.id==='login-form'){
        const user=values.email.trim(),isName=!user.includes('@');
        if(!isName&&user.toLowerCase().endsWith('@lernzugang.gabelstaplerfahrschule-andreas.de'))throw Error('invalid_credentials');
        const email=B.loginEmail(user);
        const starter=values.password.trim().replace(/^start-/i,'Start-');
        const first=isName&&/^Start-([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/.test(starter);
        const setup=form.querySelector('[data-first-password]');
        let password=values.password;
        if(first){
          if(setup.hidden){
            setup.hidden=false;setup.disabled=false;
            form.querySelector('button[type=submit]').textContent='Passwort festlegen und einloggen';
            form.querySelector('[role=alert]').textContent='';
            form.elements.newPassword.focus();return;
          }
          password=values.newPassword;
          if(password!==values.repeatPassword||password.trim().length<12||new TextEncoder().encode(password).length>72||/^start-/i.test(password)){
            form.querySelector('[role=alert]').textContent=password!==values.repeatPassword?'Die Passwörter stimmen nicht überein.':'Wähle mindestens 12 Zeichen, höchstens 72 Byte und keinen Beginn mit „Start-“.';
            return;
          }
          await B.activateLearner(user.toUpperCase(),starter,password);
          setup.disabled=true;setup.hidden=true;form.elements.password.value='';
          form.elements.newPassword.value='';form.elements.repeatPassword.value='';
          form.querySelector('button[type=submit]').textContent='Einloggen';
        }
        result=await B.client.auth.signInWithPassword({email,password});if(result.error)throw result.error;
        if(isName){
          const check=await B.client.from('abbate_memberships').select('login_name').eq('user_id',result.data.user.id).maybeSingle();
          if(check.error||!check.data?.login_name){
            await B.client.auth.signOut({scope:'local'});
            throw Object.assign(Error('Bitte nutze das aktuelle Startpasswort oder wende dich an die Fahrschule.'),{code:'learner_login'});
          }
        }
        location.replace(location.search==='?next=verwaltung'?'./verwaltung.html':'./nachweise.html');return;
      }
      if(form.id==='register-form'){
        const emailInput=form.querySelector('[name="email"]');
        const problem=registrationEmailProblem(values.email);
        showRegistrationEmailProblem(emailInput,problem);
        if(problem){emailInput.focus();return;}
        if(values.termsAccepted!=='yes')throw Error('Bitte akzeptiere die AGB vor der Registrierung.');
        const origin=participantOriginData(values);
        result=await B.client.auth.signUp({email:values.email.trim(),password:values.password,options:{data:{...registrationNames(values),birth_date:validBirthDate(values.birthDate),company:origin.company,participant_origin:origin.participantOrigin,abbate_terms_version:'2026-11-28',abbate_terms_accepted:true},emailRedirectTo:globalThis.ABBATE_CONFIG.portalUrl}});if(result.error)throw result.error;
        if(result.data?.session){location.replace('./nachweise.html');return;}
        registrationSuccessEmail=values.email.trim();
        registrationComplete(registrationSuccessEmail);
        return;
      }
      if(form.id==='recovery-form'){
        result=await B.client.auth.resetPasswordForEmail(values.email.trim(),{redirectTo:globalThis.ABBATE_CONFIG.portalUrl});if(result.error)throw result.error;
        notice('Falls ein Konto mit dieser Adresse existiert, erhältst du einen Link zum Zurücksetzen. Bitte auch den Spamordner prüfen.');return;
      }
      if(form.id==='change-password-form'){
        result=await B.client.auth.signInWithPassword({email:B.loginEmail(state.me.loginName||state.me.email),password:values.current});if(result.error)throw result.error;
      }
      if(form.id==='password-form'||form.id==='change-password-form'){
        result=await B.client.auth.updateUser({password:values.password});if(result.error)throw result.error;
        recoveryMode=false;
        if(form.id==='password-form'){
          passwordResetCompleted=true;
          passwordResetSuccess();
          // Password recovery invalidates existing refresh sessions across devices.
          // The learner must authenticate again with the new password.
          const signOutResult=await B.client.auth.signOut({scope:'global'});
          if(signOutResult.error)throw signOutResult.error;
          location.replace('./konto.html#passwort-gesetzt');
          return;
        }
        location.hash='einstellungen';await render();notice('Dein neues Passwort ist gespeichert.');return;
      }
      if(form.id==='self-birth-date-form'){
        if(state?.me?.role!=='learner'||state.me.birthDate)throw Error('Bitte für Korrekturen an die Fahrschule wenden.');
        await B.setBirthDate(state.me.id,validBirthDate(values.birthDate));await render();notice('Geburtsdatum gespeichert.');return;
      }
      if(form.id==='self-company-form'){
        if(state?.me?.role!=='learner')throw Error('Teilnehmerkonto erforderlich.');
        const origin=participantOriginData(values);
        await B.setParticipantOrigin(state.me.id,origin.participantOrigin,origin.company);
        await render();notice('Angaben gespeichert.');return;
      }
      if(form.id==='self-delete-form'){await B.deleteAccount(state.me.id,values.password);location.replace('./konto.html#konto-geloescht');return;}
      if(!B.isStaff(state.me))throw Error('Staff access required');
      if(form.id==='admin-name-form'){
        if(state.me?.role!=='admin'||!selected)throw Error('Administrator access required');
        const person=state.students.find(p=>p.id===selected),name=String(values.fullName||'').trim().replace(/\s+/g,' ');
        if(!person||person.role!=='learner')throw Error('Teilnehmerkonto erforderlich.');
        if(!/^\S+\s+\S/.test(name)||name.length>120)throw Error('Bitte den echten vollständigen Vor- und Nachnamen eingeben (maximal 120 Zeichen).');
        if(name===person.name)return;
        if(!confirm('Namen von '+person.name+' in '+name+' ändern? Vorhandene PDFs müssen gegebenenfalls neu ausgestellt werden.'))return;
        const count=await B.setName(person.id,name);await load();admin();notice('Name gespeichert.'+(count?' '+count+' bisherige Zertifikate gesperrt. Bitte mit dem neuen Namen neu ausstellen.':''));return;
      }
      else if(form.id==='admin-birth-date-form'){
        if(state.me.role!=='admin'||!selected)throw Error('Administrator access required');
        const date=validBirthDate(values.birthDate);
        if(!confirm('Geburtsdatum speichern? Bei einer Korrektur werden betroffene ADR-Nachweise gesperrt.'))return;
        await mutate(()=>B.setBirthDate(selected,date),'Geburtsdatum gespeichert.');
      }
      else if(form.id==='admin-company-form'){
        if(state.me?.role!=='admin'||!selected)throw Error('Administrator access required');
        const origin=participantOriginData(values);
        await mutate(()=>B.setParticipantOrigin(selected,origin.participantOrigin,origin.company),'Angaben gespeichert.');
      }
      else if(form.id==='access-form'){
        if(!participantHasAccount(state.students.find(p=>p.id===selected)))throw Error('Administrator access required');
        await mutate(()=>B.setAccess(selected,submit?.value||'activate'),'Zugangsstatus auf dem Server gespeichert.');
      }
      else if(form.id==='role-form'){
        if(values.roleConfirmed!=='yes')throw Error('Rollenänderung muss bestätigt werden.');
        if(!canManageRoles()||!selected||selected===state.me.id||!participantHasAccount(state.students.find(p=>p.id===selected)))throw Error('Administrator access required');
        const newRole=submit?.value;
        if(!['admin','learner'].includes(newRole))throw Error('Ungültige Rollenänderung.');
        await mutate(()=>B.setRole(selected,newRole),newRole==='admin'?'Administratorrechte vergeben.':'Administratorrechte entzogen.');
      }
      else if(form.id==='signature-form'){
        if(state.me.role!=='admin'||values.authorized!=='yes')throw Error('Administratorfreigabe erforderlich.');
        const file=form.elements.signature.files[0];
        if(!file||file.type!=='image/png'||file.size>1048576)throw Error('Bitte PNG bis 1 MB auswählen.');
        const bytes=new Uint8Array(await file.arrayBuffer());let binary='';
        for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
        await certCall({action:'signature',school:state.me.school,confirmed:true,png:btoa(binary)});
        await load();admin();notice('Unterschrift geschützt gespeichert.');
      }
      else if(['certificate-form','annual-certificate-form','adr-certificate-form'].includes(form.id)){
        const C=globalThis.ABBATE_CERTIFICATES;
        const person=state.students.find(p=>p.id===selected);
        if(form.id==='annual-certificate-form'&&values.annualStage2==='yes'&&certStatus.annualStage2V1!==true)throw Error('Zusatzausbildung Stufe 2: PDF-Dienst noch nicht freigegeben.');
        if(form.id==='adr-certificate-form'&&(!certStatus.adrV1||state.me.role!=='admin'))throw Error('ADR-Nachweis noch nicht freigegeben.');
        const drafts=C.prepareBatch(person,values,certificateValues(form));
        const error=form.querySelector('[role="alert"]');if(error)error.textContent='';
        const draft=drafts.length===1?drafts[0]:{...drafts[0],additional:drafts.slice(1)};
        if(drafts.some(d=>d.examType==='practice')&&(state.me.role!=='admin'||!certStatus.practiceV1))throw Error('Praxisnachweise erfordern Administratorrechte.');
        if(!['save','issue'].includes(submit?.value)){
          const existingRecords=M.recordsFor(state,draft.student);
          for(const d of drafts){
            const r=existingRecords.find(r=>r.kind===d.kind&&r.title===d.title&&r.completedAt===d.completedAt);
            const stored=r&&certRecords.get(r.id);
            if(stored&&!stored.invalidated_at)throw Error(d.title+' ist bereits ausgestellt. Bitte aus der Auswahl entfernen oder das vorhandene PDF öffnen.');
          }
          await showCertificate(form,draft);return;
        }
        if(certificatePreviewOwner!==form||certificateDraft!==JSON.stringify(draft)||values.certificateConfirmed!=='yes')throw Error('Bitte die aktuelle Vorschau und den tatsächlichen Abschluss ausdrücklich bestätigen.');
        const issuing=submit.value==='issue';
        if((draft.template&&!issuing)||(!issuing&&drafts.some(d=>d.template||d.certificateNote)))throw Error('Bitte diesen Nachweis direkt als PDF ausstellen.');
        if(issuing&&(state.me.role!=='admin'||!certStatus.signatureReady||!certificatePreviewReady))throw Error('Ausstellung noch nicht freigegeben.');
        if(issuing&&draft.notification==='email'&&!certStatus.mailReady)throw Error('E-Mail-Versand nicht eingerichtet.');
        const groups=C.deliveryGroups(drafts),send=issuing&&draft.notification==='email';
        const quantity=drafts.length===1?'1 Zertifikat':drafts.length+' Zertifikate';
        const delivery=send?' und '+groups.length+(groups.length===1?' E-Mail':' E-Mails')+' an '+draft.email+' senden':'';
        if(issuing&&!confirm(quantity+' für '+draft.name+' ausstellen'+delivery+'?\n\n'+drafts.map(d=>d.title+(d.certificateNote?' – Zusatz: '+d.certificateNote:'')).join('\n')))return;
        form.inert=true;
        const feedback=form.querySelector('[role="alert"]');
        const plan=await planCertificates(drafts,issuing);
        if(!form.isConnected||certificatePreviewOwner!==form||certificateDraft!==JSON.stringify(draft))throw Error('Bitte die aktuelle Vorschau erneut prüfen.');
        const completed=new Map(),problems=[];
        for(const {item,existing,reissue} of plan){
          feedback.textContent=(issuing?'Ausstellung ':'Speichern ')+(completed.size+1)+' / '+drafts.length+' · '+item.title;
          try{
            const id=existing?.id||await B.addCompletion(item);
            if(!id)throw Error('Nachweis konnte nicht bestätigt werden.');
            if(issuing)await certCall({action:'issue',completionId:id,confirmed:true,reissue,...certificateOptions(item)});
            completed.set(item,id);
          }catch(e){
            problems.push(item.title+' – '+e.message+' Bitte vor dem Wiederholen den Schulungspass prüfen.');
            break;
          }
        }
        let msg=issuing?completed.size+' von '+drafts.length+' Zertifikaten ausgestellt.':completed.size+' von '+drafts.length+' Nachweisen gespeichert.';
        if(completed.size===1&&drafts.length===1)msg=issuing?'Zertifikat ausgestellt.':'Nachweis gespeichert.';
        if(!send||problems.length)msg+=' Keine E-Mail versendet.';
        else{
          for(const group of groups){
            const ids=group.map(d=>completed.get(d)),id=ids[0];
            const recipient={alternateRecipient:draft.alternateRecipient===true,resend:false};
            try{
              const sent=ids.length===2
                ?await certCall({action:'mail_batch',completionIds:ids,confirmed:true,email:draft.email,...recipient})
                :await certCall({action:'mail',completionId:id,confirmed:true,email:draft.email,...recipient});
              msg+=' '+(groups.length>1?(group[0].field||group[0].label)+' – ':'')+mailFeedback(sent);
            }catch(e){problems.push((group[0].field||group[0].label)+' – Versand prüfen. '+e.message);}
          }
        }
        invalidateCertificatePreview(form);
        await load();admin();notice([msg,...problems].join(' '));
      }
      else if(form.id==='record-form'){
        if(values.kind==='annual_instruction'){
          values.kind='instruction';
          const subject=values.title.trim();
          values.title=/^Jährliche Unterweisung(?:\s|$)/i.test(subject)?subject:'Jährliche Unterweisung · '+subject;
        }
        M.addCompletion({students:state.students,completions:[],audit:[]},{...values,student:selected},uuid());
        await mutate(()=>B.addCompletion({...values,student:selected}),participantHasAccount(state.students.find(p=>p.id===selected))?'Durchführung und Ergebnis gespeichert. Der Teilnehmer sieht den Eintrag in seinem Schulungspass.':'Durchführung und Ergebnis in der Teilnehmerakte gespeichert.');
      }
    }catch(error){
      const emailProblem=form.id==='register-form'?registrationEmailServerProblem(error):'';
      if(emailProblem){
        const input=form.querySelector('[name="email"]');
        showRegistrationEmailProblem(input,emailProblem);input.focus();return;
      }
      const msg=(form.querySelector('[data-certificate-preview]')&&error?.constructor===Error)||['invalid_registration_name','invalid_participant_origin','learner_login'].includes(error?.code)||form.id==='admin-name-form'?error.message:B.message(error);
      const el=form.querySelector('[role="alert"]');if(el)el.textContent=msg;notice(msg);
    }
    finally{if(form.inert)form.inert=false;delete form.dataset.busy;form.removeAttribute('aria-busy');if(submit)submit.disabled=['certificate-form','annual-certificate-form','adr-certificate-form'].includes(form.id)&&submit.value==='issue'&&!certificatePreviewReady;if(form.id==='login-form'||form.id==='register-form')syncAuthNavigation();}
  });
  root.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&event.target.closest('#account-picker')&&window.matchMedia('(max-width:700px)').matches){
      event.preventDefault();setPickerOpen(false,true);
    }
  });
  root.addEventListener('invalid',event=>{
    const input=event.target;
    if(input.name==='email'&&input.closest('#register-form'))showRegistrationEmailProblem(input,registrationEmailProblem(input.value)||'E-Mail-Adresse prüfen! Bitte überprüfe die Schreibweise deiner E-Mail-Adresse.');
  },true);
  root.addEventListener('focusout',event=>{
    const input=event.target;
    if(input.name==='email'&&input.closest('#register-form')&&input.value.trim())showRegistrationEmailProblem(input,registrationEmailProblem(input.value));
  });
  root.addEventListener('input',event=>{
    const form=event.target.closest('#login-form');
    if(!form||!['email','password'].includes(event.target.name))return;
    const setup=form.querySelector('[data-first-password]');
    if(!setup.hidden){
      setup.disabled=true;setup.hidden=true;
      form.elements.newPassword.value='';form.elements.repeatPassword.value='';
      form.querySelector('button[type=submit]').textContent='Einloggen';
    }
  });
  root.addEventListener('input',event=>{if(event.target.name==='email'&&event.target.closest('#register-form')){showRegistrationEmailProblem(event.target,'');return;}if(['recipientEmail','certificateNote','practiceNote'].includes(event.target.name)&&event.target.closest('#certificate-form,#annual-certificate-form,#adr-certificate-form')){invalidateCertificatePreview(event.target.closest('#certificate-form,#annual-certificate-form,#adr-certificate-form'));return;}if(view==='admin'&&state?.me?.role==='admin'&&event.target.id==='payment-overview-search'){paymentQuery=event.target.value;refreshPaymentOverview();return;}if(event.target.id==='exam-search'){examPage=0;renderExamOverview();return;}if(['cert-overview-search','completion-overview-search'].includes(event.target.id)){renderCertificateOverview();return;}if(view==='admin'&&event.target.id==='account-search'){const input=event.target;let autofilled=false;try{autofilled=input.matches?.(':autofill')===true;}catch{}if(autofilled||('activeElement' in document&&document.activeElement!==input)){input.value=search;return;}search=input.value;document.querySelector('#account-list').innerHTML=peopleList();}});
  root.addEventListener('change',async event=>{
    if(event.target.name==='participantOrigin'){syncParticipantOrigin(event.target.form);return;}
    if(view!=='admin'||!B.isStaff(state.me))return;
    if(event.target.id==='account-origin-filter'){
      originFilter=event.target.value;
      const matching=people();
      if(!matching.some(p=>p.id===selected)){selected=matching[0]?.id||null;root.querySelector('#account-picker-toggle').innerHTML=pickerLabel();renderDetail();}
      root.querySelector('#account-list').innerHTML=peopleList();return;
    }
    if(['exam-course','exam-review-filter','exam-origin-filter'].includes(event.target.id)){examPage=0;renderExamOverview();return;}
    if(event.target.matches('[data-exam-review]')){const el=event.target,r=examRows.find(r=>r.id===el.dataset.examReview);if(!r)return;const next=el.value;if(!confirm('Bewertung wirklich auf „'+({passed:'Bestanden',failed:'Nicht bestanden',pending:'Offen'})[next]+'“ setzen?')){el.value=r.review;return;}el.disabled=true;try{const updated=await B.reviewExam(r.id,next);examRows=examRows.map(x=>x.id===r.id?updated:x);renderExamOverview();}catch{el.value=r.review;root.querySelector('#exam-error').textContent='Bewertung konnte nicht gespeichert werden.';}finally{el.disabled=false;}return;}
    if(['cert-overview-filter','cert-overview-origin','completion-overview-origin','completion-overview-kind','completion-overview-outcome','completion-overview-from','completion-overview-to'].includes(event.target.id)){renderCertificateOverview();return;}
    if(event.target.closest('#certificate-form,#annual-certificate-form,#adr-certificate-form')&&['course','field','annualStage2','completedAt','notification','recipientEmail','proofType','birthDate','birthPlace','company','location','department','theoryConfirmed','practiceConfirmed','examTheory','examPractice'].includes(event.target.name)){
      const current=event.target.closest('#certificate-form,#annual-certificate-form,#adr-certificate-form');
      const part=event.target.closest('[data-certificate-part]');
      if(part){
        if(['course','proofType','field'].includes(event.target.name)){
          for(const input of part.querySelectorAll('.cert-note input,input[type="checkbox"]:not([name="annualStage2"])')){
            if(input.type==='checkbox')input.checked=false;else input.value='';
          }
        }
        if(current.id==='certificate-form')syncSpecialCertificate(part);
        if(current.id==='annual-certificate-form')syncAnnualRequirement(part);
        refreshCertificateParts(current);
      }
      const mail=current.elements.notification.value==='email';
      current.querySelector('[data-certificate-recipient]').hidden=!mail;
      current.elements.recipientEmail.disabled=!mail;
      current.elements.recipientEmail.required=mail;
      const values=Object.fromEntries(new FormData(current));
      try{const ds=globalThis.ABBATE_CERTIFICATES.prepareBatch(state.students.find(p=>p.id===selected),values,certificateValues(current));if(certificatePreviewOwner===current&&certificateDraft===JSON.stringify(ds.length===1?ds[0]:{...ds[0],additional:ds.slice(1)}))return;}catch{}
      invalidateCertificatePreview(current);
      return;
    }
    if(event.target.matches('[data-result]')){
      event.target.disabled=true;
      try{await B.updateRecord(event.target.dataset.result,{outcome:event.target.value});await load();renderDetail();notice('Ergebnis korrigiert. Die Änderung ist auf dem Server protokolliert.');}
      catch(error){notice(B.message(error));event.target.disabled=false;await load();renderDetail();}return;
    }
    if(event.target.id==='account-filter'){filter=event.target.value;document.querySelector('#account-list').innerHTML=peopleList();syncAccountStats();}
    if(event.target.id==='record-kind'){const title=document.querySelector('#record-form [name="title"]');title.maxLength=event.target.value==='annual_instruction'?176:200;const outcome=document.querySelector('#record-outcome');outcome.querySelector('[value="attended"]').disabled=event.target.value==='exam';if(event.target.value==='exam'&&outcome.value==='attended')outcome.value='passed';}
  });
  root.addEventListener('click',async event=>{
    const editPart=event.target.closest('button[data-add-part],button[data-remove-part]');
    if(editPart){editCertificateParts(editPart);return;}
    const authChoice=event.target.closest('button[data-auth-view]');
    if(authChoice){if(!authChoice.disabled){maskPasswords();selectAuthView(authChoice.dataset.authView);}return;}
    const issue=event.target.closest('[data-learner-issue]');
    if(issue){if(!issue.disabled)await issueLearnerLogin(issue.dataset.learnerIssue,issue);return;}
    const createParticipant=event.target.closest('[data-participant-create-open]');
    if(createParticipant){openParticipantCreate(createParticipant);return;}
    if(event.target.closest('[data-participant-create-discard]')){closeParticipantCreate(true);return;}
    if(event.target.closest('[data-participant-create-close]')){closeParticipantCreate();return;}
    const stat=event.target.closest('[data-account-stat]');
    if(stat&&view==='admin'&&B.isStaff(state?.me)){selectAccountStat(stat.dataset.accountStat);return;}
    if(event.target.closest('[data-payment-overview-open]')){
      if(view==='admin'&&state?.me?.role==='admin'){
        const d=root.querySelector('#payment-overview-dialog');
        if(d&&!d.open)d.showModal();
      }
      return;
    }
    if(event.target.closest('[data-exam-overview-open]')){if(view==='admin'&&B.isStaff(state.me)){const d=root.querySelector('#exam-overview');if(d&&!d.open){examPage=0;try{examRows=await B.listExams();examError=false;}catch{examError=true;}renderExamOverview();d.showModal();}}return;}
    const examDetailButton=event.target.closest('[data-exam-detail]');if(examDetailButton&&B.isStaff(state?.me)){await openExamAnswers(examDetailButton);return;}
    const examPageButton=event.target.closest('[data-exam-page]');if(examPageButton){examPage+=Number(examPageButton.dataset.examPage);renderExamOverview();return;}
    if(event.target.closest('[data-cert-overview-open]')){if(view==='admin'&&state.me?.role==='admin'){const d=root.querySelector('#certificate-overview');if(d&&!d.open){setCertificateOverviewMode(d,d.dataset.overviewMode||'certificates');d.showModal();}}return;}
    const overviewMode=event.target.closest('button[data-overview-mode]');if(overviewMode){setCertificateOverviewMode(overviewMode.closest('#certificate-overview'),overviewMode.dataset.overviewMode);return;}
    if(event.target.closest('[data-cert-overview-close]'))return; // Native method=dialog form handles dismissal.
    const viewerMode=event.target.closest('[data-cert-viewer-mode]');
    if(viewerMode){const page=viewerMode.closest('dialog')?.querySelector('.admin-viewer-page');if(page){page.dataset.mode=page.dataset.mode==='reading'?'original':'reading';viewerMode.textContent=page.dataset.mode==='reading'?'Original-PDF':'Leseansicht';page.scrollTop=0;}return;}
    const viewerClose=event.target.closest('[data-cert-viewer-close]');
    if(viewerClose){const dialog=viewerClose.closest('dialog'),trigger=dialog?.closest('[data-certificate-preview]')?.querySelector('[data-cert-viewer-open]');dialog?.close();trigger?.focus({preventScroll:true});return;}
    const viewerOpen=event.target.closest('[data-cert-viewer-open]');
    if(viewerOpen){if(view==='admin'&&B.isStaff(state?.me))openCertificateViewer(viewerOpen.closest('[data-certificate-preview]'),viewerOpen);return;}
    const paymentButton=event.target.closest('[data-payment-action]');
    if(paymentButton){
      const action=paymentButton.dataset.paymentAction,participant=paymentButton.dataset.paymentPerson;
      if(!['report','confirm','reopen'].includes(action))return;
      if(action==='report'&&(participant!==state?.me?.id||state.me.role!=='learner'))return;
      if(action!=='report'&&(view!=='admin'||state?.me?.role!=='admin'))return;
      const question={report:'Hast du die Zahlung bereits durchgeführt? Die Fahrschule wird den Geldeingang prüfen.',
        confirm:'Ist die Zahlung auf dem Konto oder bar eingegangen? Diese Bestätigung ist verbindlich.',
        reopen:'Zahlungsbestätigung wirklich zurücksetzen? Die Änderung wird protokolliert.'};
      if(!confirm(question[action]))return;
      paymentButton.disabled=true;
      try{
        const modalOpen=!!root.querySelector('#payment-overview-dialog')?.open;
        await B.setPayment(participant,action);
        await load();
        if(view==='admin'){
          admin();
          if(modalOpen)root.querySelector('#payment-overview-dialog')?.showModal();
        }else reader();
        notice(({report:'Zahlung gemeldet. Die Fahrschule prüft den Eingang.',confirm:'Zahlung bestätigt und gespeichert.',reopen:'Zahlungsstatus zurückgesetzt.'})[action]);
      }catch(error){notice(B.message(error));paymentButton.disabled=false;}
      return;
    }
    const paymentPerson=event.target.closest('[data-payment-open]');
    if(paymentPerson){
      if(view!=='admin'||state?.me?.role!=='admin')return;
      const id=paymentPerson.dataset.paymentOpen;
      if(!state.students.some(p=>p.id===id&&p.role==='learner'))return;
      const dialog=root.querySelector('#payment-overview-dialog');
      if(dialog?.open)dialog.close();
      selected=id;search='';filter='all';originFilter='all';
      const originSelect=root.querySelector('#account-origin-filter');if(originSelect)originSelect.value='all';
      const searchInput=root.querySelector('#account-search'),accessFilter=root.querySelector('#account-filter');
      if(searchInput)searchInput.value='';
      if(accessFilter)accessFilter.value='all';syncAccountStats();
      root.querySelector('#account-list').innerHTML=peopleList();
      root.querySelector('#account-picker-toggle').innerHTML=pickerLabel();
      renderDetail();
      if(window.matchMedia('(max-width:700px)').matches)setPickerOpen(false);
      const target=root.querySelector('#account-detail');
      target?.scrollIntoView?.({behavior:'smooth',block:'start'});
      target?.focus?.({preventScroll:true});
      return;
    }
    if(event.target.closest('[data-refresh]')){await render();return;}
    if(event.target.closest('[data-resend-confirmation]')){await resendConfirmation();return;}
    if(event.target.closest('[data-recovery]')){location.hash='passwort';recovery();return;}
    if(event.target.closest('[data-logout]')){await B.client.auth.signOut({scope:'local'});location.replace('./konto.html');return;}
    if(event.target.closest('[data-cert-export-all]')){await exportAllCertificates();return;}
    const printButton=event.target.closest('[data-record-print]');
    if(printButton){try{printCompletionRecord(printButton.dataset.recordPrint);}catch(e){const error=printButton.closest('#certificate-overview')?.querySelector('#cert-overview-error');if(error)error.textContent='Druckansicht konnte nicht geöffnet werden.';}return;}
    const testMail=event.target.closest('[data-cert-test-mail]');
    if(testMail){
      if(view!=='admin'||state.me?.role!=='admin'||!certStatus.testMailV1||testMail.disabled)return;
      if(!confirm('Gabelstapler-Musterzertifikat an '+state.me.email+' senden?'))return;
      const result=root.querySelector('#cert-test-mail-result');testMail.disabled=true;
      if(result)result.textContent='Test-E-Mail wird versendet …';
      try{
        const data=await certCall({action:'test_mail',school:state.me.school,confirmed:true});
        const feedback=data.mailStatus==='accepted'?'Test-E-Mail vom Mailserver angenommen. Bitte Posteingang und Spamordner prüfen.':mailFeedback(data);
        if(result)result.textContent=feedback;notice(feedback);
      }catch(e){if(result)result.textContent=e.message;notice(e.message);}
      finally{testMail.disabled=false;}
      return;
    }
    const certButton=event.target.closest('[data-cert-download],[data-cert-issue],[data-cert-mail],[data-cert-mail-pair]');
    if(certButton){
      const id=certButton.dataset.certDownload||certButton.dataset.certIssue||certButton.dataset.certMail||certButton.dataset.certMailPair;
      const record=state.completions.find(r=>r.id===id);if(!record)return;
      const action=certButton.dataset.certDownload?'download':certButton.dataset.certIssue?'issue':certButton.dataset.certMailPair?'mail_batch':'mail';
      if(action!=='download'&&(view!=='admin'||state.me.role!=='admin'))return;
      const person=state.students.find(p=>p.id===record.student);
      const stored=certRecords.get(id);let payload={action,completionId:id,confirmed:true};
      if(action==='mail'||action==='mail_batch'){
        const pair=action==='mail_batch'?pairedRecord(record):null;
        if(!person||!canSendStored(stored)||(action==='mail_batch'&&(!pair||pair.id!==certButton.dataset.pairId)))return;
        const resend=stored.mail_status!=='not_sent'||(pair&&certRecords.get(pair.id)?.mail_status!=='not_sent');
        const email=prompt('Empfänger-E-Mail-Adresse prüfen oder ändern:',person.email||'');
        if(email===null)return;
        const recipient=email.trim();
        if(registrationEmailProblem(recipient)){notice('Bitte eine gültige Empfänger-E-Mail-Adresse eingeben.');return;}
        if(!confirm((pair?'Beide Zertifikate':'Zertifikat')+' an '+recipient+(resend?' erneut':'')+' versenden?'))return;
        const alternateRecipient=person?.registrationSource==='manual'||!participantHasAccount(person)||recipient.toLowerCase()!==String(person.email||'').toLowerCase();
        const override=alternateRecipient||confirm('Empfängeradresse manuell geprüft? OK: Auch ohne E-Mail-Bestätigung ausdrücklich an diese Adresse versenden. Abbrechen: Nur an eine bestätigte Konto-E-Mail senden.');
        payload={...payload,email:recipient,alternateRecipient:override,resend:!!resend,...(pair?{completionIds:[id,pair.id]}:{})};
      }else if(action==='issue'){
        if(!person)return;
        const note=certStatus.certificateNotesV1?prompt(record.title+'\nOptionaler Zusatz auf dem PDF (max. 120 Zeichen).'+(stored?.invalidated_at?' Frühere Zusätze bei Bedarf neu eingeben.':''),''):'';
        if(note===null)return;
        if(note.length>120){notice('Bitte den Zusatz auf 120 Zeichen kürzen.');return;}
        if(!confirm((stored?.invalidated_at?'Zertifikat neu ausstellen':'Zertifikat ausstellen')+' für '+person.name+'?\n'+record.title+'\n'+(note.trim()?'Zusatz: '+note.trim():'Ohne Zusatz')))return;
        Object.assign(payload,{expectedStudent:person.id,expectedName:person.name,expectedTitle:record.title,expectedDate:record.completedAt,certificateNote:note.trim()});
        payload.reissue=!!stored?.invalidated_at;
      }
      certButton.disabled=true;
      try{const data=await certCall(payload);if(action==='download')downloadCertificate(data,person,record);else{await load();admin();notice(action==='mail'||action==='mail_batch'?mailFeedback(data):'Zertifikat ausgestellt.');}}
      catch(e){const error=certButton.closest('#certificate-overview')?.querySelector('#cert-overview-error')||certButton.closest('[data-record-id]')?.querySelector('[data-certificate-error]');if(error)error.textContent=e.message;notice(e.message);}finally{certButton.disabled=false;}
      return;
    }
    if(view!=='admin'||!B.isStaff(state?.me))return;
    const disclosure=event.target.closest('[data-admin-disclosure]');
    if(disclosure){
      const open=disclosure.getAttribute('aria-expanded')!=='true';
      disclosure.setAttribute('aria-expanded',String(open));
      document.getElementById(disclosure.dataset.adminDisclosure)?.classList.toggle('is-open',open);
      const mark=disclosure.querySelector('.portal-disclosure-mark');if(mark)mark.textContent=open?'−':'+';
      return;
    }
    const pickerToggle=event.target.closest('#account-picker-toggle');
    if(pickerToggle){setPickerOpen(pickerToggle.getAttribute('aria-expanded')!=='true',true);return;}
    const person=event.target.closest('[data-person]');if(person){
      const archiveRecord=person.dataset.overviewRecord;
      event.target.closest('#certificate-overview')?.close();
      selected=person.dataset.person;
      if(archiveRecord){
        search='';filter='all';originFilter='all';
        const originSelect=root.querySelector('#account-origin-filter');if(originSelect)originSelect.value='all';
        const input=document.querySelector('#account-search'),status=document.querySelector('#account-filter');
        if(input)input.value='';if(status)status.value='all';syncAccountStats();
      }
      document.querySelector('#account-list').innerHTML=peopleList();
      document.querySelector('#account-picker-toggle').innerHTML=pickerLabel();
      renderDetail();
      if(archiveRecord){
        setPickerOpen(false,false);
        const participant=selected;
        requestAnimationFrame(()=>{if(selected===participant)focusOverviewRecord(archiveRecord);});
      }else if(window.matchMedia('(max-width:700px)').matches)setPickerOpen(false,true);
      else document.querySelector('#account-list [data-person][aria-pressed="true"]')?.focus({preventScroll:true});
      return;
    }
    const qrButton=event.target.closest('#download-qr, #download-qr-svg');
    if(qrButton){
      if(qrButton.disabled)return;
      qrButton.disabled=true;
      try{
        if(qrButton.id==='download-qr-svg')await AbbateCardQR.downloadSvg();
        else await AbbateCardQR.downloadPng();
        notice('QR-Code als druckfähige Datei gespeichert. Bitte einmal mit dem Handy testen.');
      }catch(error){notice('QR-Code-Download fehlgeschlagen: '+error.message);}
      finally{qrButton.disabled=false;}
      return;
    }
    if(event.target.closest('[data-delete-open]')){if(state.me?.role!=='admin')return;document.querySelector('#delete-dialog').showModal();return;}
    if(event.target.closest('[data-delete-cancel]')){document.querySelector('#delete-dialog').close();return;}
    const del=event.target.closest('[data-delete-confirm]');
    if(del){if(state.me?.role!=='admin')return;del.disabled=true;try{
      const password=document.querySelector('#delete-password').value;if(!password)throw Error('Please sign in again');
      const hadAccount=participantHasAccount(state.students.find(p=>p.id===selected));
      await B.deleteAccount(selected,password);selected=null;await render();notice(hadAccount?'Konto und persönliche Einträge endgültig vom Server gelöscht.':'Teilnehmer und zugeordnete Einträge endgültig vom Server gelöscht.');
    }catch(error){document.querySelector('#delete-error').textContent=B.message(error);del.disabled=false;}return;}
    const revoke=event.target.closest('[data-revoke]');if(revoke){revoke.disabled=true;try{await B.updateRecord(revoke.dataset.revoke,{revoked_at:new Date().toISOString()});await load();renderDetail();notice('Fehleintrag zurückgezogen. Er erscheint nicht mehr beim Teilnehmer.');}catch(error){notice(B.message(error));revoke.disabled=false;}}
  });
  function addPasswordToggles(){
    for(const input of root.querySelectorAll('label > input[type="password"]')){
      const label=input.parentElement;
      if(label.closest('.portal-password-field'))continue;
      const field=document.createElement('div'),button=document.createElement('button');
      field.className='portal-password-field';
      if(label.style.margin){field.style.margin=label.style.margin;label.style.margin='0';}
      label.before(field);
      field.append(label,button);
      input.form?.addEventListener("submit",maskPasswords);
      button.type='button';
      button.className='portal-password-toggle';
      button.setAttribute('aria-label','Passwort anzeigen');
      button.setAttribute('aria-pressed','false');
      button.innerHTML='<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="eye-slash" d="M3 3l18 18"/></svg>';
      button.addEventListener('pointerdown',event=>{
        if(document.activeElement===input)event.preventDefault();
      });
      button.addEventListener('click',()=>{
        const visible=input.type==='password';
        input.type=visible?'text':'password';
        button.setAttribute('aria-pressed',String(visible));
      });
    }
  }
  function maskPasswords(){
    for(const button of root.querySelectorAll('.portal-password-toggle[aria-pressed="true"]')){
      button.parentElement.querySelector('input').type='password';
      button.setAttribute('aria-pressed','false');
    }
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)maskPasswords();});
  addEventListener('pagehide',maskPasswords);
  root.addEventListener('reset',maskPasswords);

  B.client.auth.onAuthStateChange(event=>{
    if(event==='PASSWORD_RECOVERY' && !failedAuthLink && !passwordResetCompleted && view==='login'){
      recoveryMode=true;
      setTimeout(render,0);
    }
    if(event==='SIGNED_OUT'&&!passwordResetCompleted&&!B.idleExpired)setTimeout(render,0);
  });
  addEventListener('hashchange',()=>{if(view==='login')render();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&view!=='admin')render();});
  setInterval(()=>{if(!document.hidden&&view==='reader')render();},30000);
  if(location.hash==='#konto-geloescht')notice('Dein Konto und die zugehörigen Daten wurden gelöscht.');
  if(location.hash==='#passwort-gesetzt')notice('Dein Passwort wurde geändert. Bitte melde dich mit deinem neuen Passwort an.');
  // Refresh dates and rendered account records after a language change without affecting credentials.
  addEventListener('abbate:language-change',()=>{if(view==='reader'||(view==='admin'&&!document.querySelector('[data-certificate-preview][data-abbate-update-block]')&&!document.querySelector('#participant-create-dialog[open]')))render();});
  render();
})();

