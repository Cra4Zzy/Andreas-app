import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";
import nodemailer from "npm:nodemailer@10.6.0";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store"};
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{...cors,"Content-Type":"application/json"}});
class Fault extends Error { constructor(message:string,public status=400){super(message)} }
// Subject references only; a theory certificate does not attest practical competence.
const courses:Record<string,string>={"Fahr- und Steuerpersonal / Gabelstaplerfahrer":"Theoretische Ausbildungsinhalte nach DGUV Grundsatz 308-001","Hebebühnen":"Fachlicher Bezug: DGUV Grundsatz 308-008 (Hubarbeitsbühnen)","Krane":"Fachlicher Bezug: DGUV Grundsatz 309-003","Anschlagen von Lasten":"Fachlicher Bezug: DGUV Regel 109-017 (Anhang B)","Erdbaumaschinen & Bagger":"Fachlicher Bezug: DGUV Grundsatz 301-005 (Hydraulikbagger und Radlader)","Ladungssicherung":"Fachlicher Bezug: DGUV Regel 114-615 und VDI 2700","Abseilen aus Höhen":"Fachlicher Bezug: DGUV Regeln 112-198 und 112-199","Teleskopmaschinen":"Fachlicher Bezug: DGUV Grundsatz 308-009 (geländegängige Teleskopstapler)"};
const annualLabel="Jährliche Unterweisung";
courses[annualLabel]="DGUV Vorschrift 1 § 4; bei Arbeitsmitteln § 12 BetrSichV";
const annualTitle=annualLabel+" · Unterweisungsnachweis";
const fields=Object.keys(courses).filter(x=>x!==annualLabel);
const stage2="Zusatzausbildung Stufe 2";
const annualSubjects=[...fields,stage2,...fields.map(x=>x+" + "+stage2)];
const annualFields=new Map(annualSubjects.map(x=>[annualLabel+" · "+x+" · Unterweisungsnachweis",x]));
const titleOf=(r:any)=>r.abbate_courses?.title||"";
const isAnnual=(r:any)=>r.kind==="refresher"&&r.outcome==="attended"&&(titleOf(r)===annualTitle||annualFields.has(titleOf(r)));
const templates:Record<string,any>={"cargo":{"id":"cargo","course":"ladungssicherung","label":"Ladungssicherung","title":"Ladungssicherung nach VDI 2700ff · Teilnahmebescheinigung","outcome":"attended","proof":"Teilnahmebescheinigung","standard":"VDI 2700ff"},"rope":{"id":"rope","course":"abseilen","label":"Abseilen aus Höhen","title":"Abseilen aus Höhen und Tiefen · Ausbildungsnachweis","outcome":"passed","proof":"Ausbildungsnachweis (Theorie & Praxis)","standard":"DGUV Regeln 112-198 und 112-199"},"fire":{"id":"fire","course":"brandschutzhelfer","label":"Brandschutzhelfer","title":"Brandschutzhelfer · Ausbildungsbescheinigung","outcome":"attended","proof":"Ausbildungsbescheinigung (Theorie & Praxis)","standard":"§ 10 ArbSchG · ASR A2.2 · DGUV Information 205-023"}};
const adrTemplate={"id":"adr","course":"adr-unterweisung","label":"Gefahrgutunterweisung (ADR 1.3)","title":"Gefahrgutunterweisung (ADR 1.3) · Unterweisungsnachweis","outcome":"attended","proof":"Bescheinigung über die Unterweisung","standard":"Kapitel 1.3 ADR / § 27 Abs. 5 GGVSEB"};
templates.adr=adrTemplate;
const practiceSuffix=" · Praxisprüfung",theorySuffix=" · Theorieprüfung";
const isPractice=(r:any)=>r.kind==="exam"&&r.outcome==="passed"&&titleOf(r).endsWith(practiceSuffix)&&fields.includes(titleOf(r).slice(0,-practiceSuffix.length));
function matchingExamPair(records:any[]){
 if(records.length!==2)return null;
 const practice=records.find(isPractice),theory=records.find(r=>r.kind==="exam"&&r.outcome==="passed"&&titleOf(r).endsWith(theorySuffix));
 if(!practice||!theory||practice.revoked_at||theory.revoked_at||practice.school_id!==theory.school_id||practice.participant_id!==theory.participant_id||titleOf(practice).slice(0,-practiceSuffix.length)!==titleOf(theory).slice(0,-theorySuffix.length))return null;
 return [theory,practice];
}
const specialOf=(r:any)=>r.kind==="refresher"&&titleOf(r)===adrTemplate.title&&r.outcome==="attended"?adrTemplate:r.kind==="training"?Object.values(templates).find(t=>t.id!=="adr"&&titleOf(r)===t.title&&r.outcome===t.outcome):null;
function templateDetails(t:any,body:any,date:string){
 if(!t||body.template!==t.id||!body.details||typeof body.details!=="object"||Array.isArray(body.details))throw new Fault("Bitte vollständige Vorlagenangaben bestätigen.");
 const d=body.details;const clean=(v:any,max:number,label:string)=>{if(typeof v!=="string"||!v.trim()||v.trim().length>max||/[\x00-\x1f\x7f]/.test(v))throw new Fault(label+" bitte vollständig angeben.");return v.trim();};
 const out:Record<string,string>={};
 if(t.id==="adr"&&d.birthDate===""){out.birthDate="";}
 else if(t.id==="cargo"||t.id==="rope"||t.id==="adr"){const v=d.birthDate;if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+"T12:00:00Z"))||new Date(v+"T12:00:00Z").toISOString().slice(0,10)!==v||v>date)throw new Fault("Ungültiges Geburtsdatum.");out.birthDate=v;}
 if(t.id!=="cargo"&&t.id!=="adr"){if(body.theory!==true||body.practice!==true)throw new Fault("Theorie und Praxis müssen ausdrücklich bestätigt sein.");out.company=clean(d.company,100,"Unternehmen");out.location=clean(d.location,80,"Schulungsort");}
 if(t.id==="rope")out.birthPlace=clean(d.birthPlace,80,"Geburtsort");
 if(t.id==="fire"&&d.department)out.department=clean(d.department,100,"Abteilung / Bereich");
 return out;
}
const eligible=(r:any)=>r.kind==="exam"&&r.outcome==="passed"||isAnnual(r)||!!specialOf(r);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bucket="abbate-certificate-assets";
const smtp=()=>({host:Deno.env.get("CERT_SMTP_HOST"),user:Deno.env.get("CERT_SMTP_USER"),pass:Deno.env.get("CERT_SMTP_PASSWORD"),from:Deno.env.get("CERT_SMTP_FROM")});
const mailReady=()=>{const s=smtp();return !!(s.host&&s.user&&s.pass&&s.from);};
const mailText="Guten Tag,\n\nherzlichen Glückwunsch zur bestandenen Theorieprüfung! Im Anhang findest du dein Zertifikat der Fahrschule Andreas Abbate. Du kannst den Nachweis auch in deinem persönlichen Schulungspass abrufen.\n\nViele Grüße\nFahrschule Andreas Abbate";
async function resolveMailRecipient(admin:any,r:any,expectedEmail:unknown,alternateRecipient:boolean){
 const requested=typeof expectedEmail==="string"?expectedEmail.trim():"";
 const valid=(email:string)=>email.length<=254&&/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email);
 if(!valid(requested))throw new Fault("Bitte eine gültige Empfänger-E-Mail-Adresse eingeben.");
 // This helper is reached only after the existing school-specific active admin authorization and explicit confirmation.
 if(alternateRecipient)return requested;
 const {data:recipient,error:userError}=await admin.auth.admin.getUserById(r.participant_id);
 const email=recipient?.user?.email;
 if(userError||!recipient?.user)throw new Fault("Das Teilnehmerkonto konnte nicht geprüft werden. Bitte aktualisieren und erneut versuchen.",409);
 if(!email||!valid(email))throw new Fault("Die E-Mail-Adresse dieses Teilnehmers fehlt oder ist ungültig. Bitte die Empfängeradresse prüfen.",409);
 if(!recipient.user.email_confirmed_at)throw new Fault("Versand blockiert: Die E-Mail-Adresse dieses Teilnehmers wurde noch nicht bestätigt. Bitte die Adresse manuell prüfen und den Versand ausdrücklich bestätigen oder den Teilnehmer um E-Mail-Bestätigung bitten.",409);
 if(email.toLowerCase()!==requested.toLowerCase())throw new Fault("Die E-Mail-Adresse des Teilnehmers hat sich geändert. Bitte die Versandvorschau aktualisieren.",409);
 return email;
}
const safeMailErrors=new Set(["Ungültige Versandanfrage.","Administrator access required","Nachweise gehören nicht zur selben Person oder wurden widerrufen.","Ein Zertifikat fehlt oder ist gesperrt. Bitte zuerst neu ausstellen.","Der Versand läuft bereits. Bitte warten und den Status aktualisieren.","Mindestens ein Zertifikat wurde schon versendet. Bitte erneuten Versand ausdrücklich bestätigen.","Bitte 60 Sekunden zwischen zwei Versandversuchen warten.","Gemeinsamer Versand konnte nicht reserviert werden."]);
async function claimMail(admin:any,ids:string[],email:string,actor:string,resend:boolean){
 const {data,error}=await admin.rpc("abbate_claim_certificate_mail",{p_ids:ids,p_email:email,p_actor:actor,p_resend:resend});
 if(error)throw new Fault(safeMailErrors.has(error.message)?error.message:"Versand konnte nicht reserviert werden. Bitte aktualisieren.",error.code==="42501"?403:409);
 if(!data?.stamp||!Array.isArray(data.certificates)||data.certificates.length!==ids.length)throw new Fault("Versandstatus konnte nicht geprüft werden.",500);
 return data;
}
function smtpFeedback(err:any){
 const code=typeof err?.code==="string"&&/^[A-Z_]{1,25}$/.test(err.code)?err.code:"UNKNOWN";
 const response=Number(err?.responseCode)||0;
 // Do not log recipient addresses, credentials or full SMTP responses.
 console.error("Certificate SMTP failure",code,response);
 if(code==="EAUTH"||response===535)return "Der Mailserver hat die Anmeldung abgelehnt. Bitte den technischen Support informieren.";
 if(response>=500&&response<600)return "Der Mailserver hat die Nachricht abgelehnt. Bitte Empfängeradresse prüfen oder einen anderen Empfänger wählen.";
 if(response>=400&&response<500)return "Der Mailserver nimmt momentan keine Nachrichten an. Bitte später erneut versuchen.";
 if(["ETIMEDOUT","ECONNECTION","ESOCKET","EDNS"].includes(code))return "Verbindung zum Mailserver fehlgeschlagen. Bitte später erneut versuchen und vorher den Posteingang prüfen.";
 return "Der Versand konnte nicht sicher bestätigt werden. Bitte den Posteingang prüfen, bevor erneut gesendet wird.";
}
async function transmitCertificates(admin:any,records:any[],email:string,actor:string,resend:boolean,alternateRecipient:boolean){
 const ids=records.map(r=>r.id),claim=await claimMail(admin,ids,email,actor,resend);
 const s=smtp();let status="uncertain",id=null,mailError="";
 const r=records[0],pair=records.length===2?records:null;
 try{
  const transport=nodemailer.createTransport({host:s.host,port:465,secure:true,auth:{user:s.user,pass:s.pass},connectionTimeout:12000,greetingTimeout:12000,socketTimeout:20000,tls:{rejectUnauthorized:true}});
  const pdfs=claim.certificates;
  const attachments=pair?pair.map((r:any)=>({filename:"Abbate-"+r.reference+".pdf",content:pdfs.find((x:any)=>x.completion_id===r.id)!.pdf_base64,encoding:"base64",contentType:"application/pdf"})):records.map((r:any)=>({filename:"Abbate-"+r.reference+".pdf",content:pdfs.find((x:any)=>x.completion_id===r.id)!.pdf_base64,encoding:"base64",contentType:"application/pdf"}));
  const info=await transport.sendMail({from:{name:"Fahrschule Andreas Abbate",address:s.from!},to:{name:"",address:email},subject:pair?"Schulungszertifikate – Theorie und Praxis":alternateRecipient?"Schulungszertifikat – Fahrschule Andreas Abbate":specialOf(r)?"Dein Schulungsnachweis":isAnnual(r)?"Dein Nachweis – jährliche Unterweisung":isPractice(r)?"Dein Zertifikat – bestandene Praxisprüfung":"Dein Zertifikat – bestandene Theorieprüfung",text:pair?"Guten Tag,\n\nim Anhang erhalten Sie die beiden ausgestellten Prüfungsnachweise der Fahrschule Andreas Abbate.\n\nViele Grüße\nFahrschule Andreas Abbate":alternateRecipient?"Guten Tag,\n\nim Anhang erhalten Sie den ausgestellten Schulungsnachweis der Fahrschule Andreas Abbate.\n\nViele Grüße\nFahrschule Andreas Abbate":specialOf(r)?"Guten Tag,\n\nim Anhang findest du deinen Schulungsnachweis der Fahrschule Andreas Abbate.\n\nViele Grüße\nFahrschule Andreas Abbate":isAnnual(r)?"Guten Tag,\n\nim Anhang findest du deinen Teilnahmenachweis zur jährlichen Unterweisung.\n\nViele Grüße\nFahrschule Andreas Abbate":isPractice(r)?mailText.replace("Theorieprüfung","Praxisprüfung"):mailText,attachments,disableFileAccess:true,disableUrlAccess:true});
  if(info.accepted?.length){status="accepted";id=info.messageId||null;}
  else mailError="Der Mailserver hat den Empfänger nicht bestätigt. Bitte Adresse prüfen.";
 }catch(err){mailError=smtpFeedback(err);}
 const {data:finished,error:finishError}=await admin.from("abbate_certificates").update({mail_status:status,mail_accepted_at:status==="accepted"?new Date().toISOString():null,mail_message_id:id}).in("completion_id",ids).eq("mail_status","sending").eq("mail_attempted_at",claim.stamp).select("completion_id");
 if(finishError||finished?.length!==ids.length)return {mailStatus:"uncertain",mailError:"Der Versandstatus konnte nicht gespeichert werden. Bitte Postfach prüfen, bevor erneut gesendet wird."};
 return {mailStatus:status,mailError};
}
async function sendCertificate(admin:any,r:any,expectedEmail:unknown,actor:string,alternateRecipient=false,resend=false){
 if(!mailReady())throw new Fault("Der Zertifikatsversand ist noch nicht eingerichtet.",409);
 const email=await resolveMailRecipient(admin,r,expectedEmail,alternateRecipient);
 return transmitCertificates(admin,[r],email,actor,resend,alternateRecipient);
}
const signaturePath=(school:string)=>school+"/signature.png";
const textDate=(s:string)=>new Intl.DateTimeFormat("de-DE",{dateStyle:"long",timeZone:"Europe/Berlin"}).format(new Date(s+"T12:00:00Z"));
async function createPDF(name:string,label:string,record:any,signature:ArrayBuffer,draft=false,field:string|null=null,special:any=null,details:Record<string,string>={},practice=false,rawNote:unknown=""){
 if(typeof rawNote!=="string"||rawNote.length>120||/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(rawNote))throw new Fault("Bitte einen einzeiligen Zusatz mit bis zu 120 Zeichen eingeben.");
 const note=rawNote.trim().replace(/ +/g," ");
 const pdf=await PDFDocument.create(), p=pdf.addPage([842,595]);
 const serif=await pdf.embedFont(StandardFonts.TimesRoman), bold=await pdf.embedFont(StandardFonts.HelveticaBold), regular=await pdf.embedFont(StandardFonts.Helvetica), italic=await pdf.embedFont(StandardFonts.TimesRomanItalic);
 const ink=rgb(.13,.17,.14), gold=rgb(.63,.53,.30), muted=rgb(.37,.40,.36);
 const center=(t:string,y:number,size:number,font=regular,color=ink,max=735)=>{
  let actual=size,w=font.widthOfTextAtSize(t,actual);if(w>max){actual*=max/w;w=font.widthOfTextAtSize(t,actual);}
  if(actual<10)throw new Fault("Der Name oder Ausbildungsbereich ist zu lang für das Zertifikat.");
  p.drawText(t,{x:(842-w)/2,y,size:actual,font,color});
 };
 // Fit by actual font metrics. Never truncate a restriction or shrink it to unreadable type.
 const drawNote=(y:number,width=716,x=421,size=12)=>{
  if(!note)return;
  const text="Zusatz: "+note;
  const measure=(s:string)=>bold.widthOfTextAtSize(s,size);
  try{measure(text);}catch{throw new Fault("Der Zusatz enthält Zeichen, die die PDF-Schrift nicht unterstützt.");}
  const lines:string[]=[];
  let line="";
  for(const word of text.split(" ")){
   const next=line?line+" "+word:word;
   if(measure(next)>width){lines.push(line);line=word;}else line=next;
  }
  lines.push(line);
  if(lines.length>2||lines.some(s=>!s||measure(s)>width))throw new Fault("Der Zusatz ist zu breit. Bitte kürzen oder lange Wörter trennen.");
  lines.forEach((s,i)=>p.drawText(s,{x:x-measure(s)/2,y:y-i*(size+3),size,font:bold,color:ink}));
 };
 const at=(t:string,x:number,y:number,font=regular,size=11,color=ink)=>p.drawText(t,{x:x-font.widthOfTextAtSize(t,size)/2,y,size,font,color});
 p.drawRectangle({x:0,y:0,width:842,height:595,color:rgb(.996,.992,.974)});
 p.drawRectangle({x:24,y:24,width:794,height:547,borderColor:gold,borderWidth:.8});
 for(const [x,y,dx,dy] of [[24,24,1,1],[818,24,-1,1],[24,571,1,-1],[818,571,-1,-1]]){p.drawLine({start:{x,y},end:{x:x+27*dx,y},thickness:2,color:gold});p.drawLine({start:{x,y},end:{x,y:y+27*dy},thickness:2,color:gold});}
 // The logo is fetched only from the fixed public school asset, never from a request URL.
 try{const res=await fetch("https://app.gabelstaplerfahrschule-andreas.de/dist/assets/logo-abbate.png",{signal:AbortSignal.timeout(5000)});if(res.ok){const logo=await pdf.embedPng(await res.arrayBuffer());const scale=Math.min(49/logo.height,65/logo.width);p.drawImage(logo,{x:421-logo.width*scale/2,y:504,width:logo.width*scale,height:logo.height*scale});}}catch{/* school name remains visible */}
 center("FAHRSCHULE ANDREAS ABBATE",485,12,bold);

 // Dedicated ADR layout: exact substance and qualification footer from the school's reference,
 // using the existing Abbate border, typography, logo and approved signature.
 if(special?.id==="adr"){
  center("BESCHEINIGUNG ÜBER",443,29,serif);
  center("DIE UNTERWEISUNG",410,29,serif);
  center("für",383,14,regular,muted);
  center(name,348,30,serif);
  if(details.birthDate)center("Geb. "+details.birthDate.split("-").reverse().join("."),322,15,bold);
  center("gemäß Kapitel 1.3 ADR / § 27 Abs. 5 GGVSEB.",note?294:282,16,bold);
  center("Hiermit wird bestätigt, dass die oben genannte Person eine",note?268:248,14);
  center("aufgabenbezogene Unterweisung gemäß Kapitel 1.3 ADR für den",note?248:227,14);
  center("Umgang mit und die Beförderung von Gefahrgut erhalten hat.",note?228:206,14);
  center("Unterweisungsdatum: "+textDate(record.completed_at),note?207:180,12,bold);
  drawNote(190,716,421,11);
  const sig=await pdf.embedPng(signature),scale=Math.min(155/sig.width,36/sig.height);
  p.drawImage(sig,{x:421-sig.width*scale/2,y:130,width:sig.width*scale,height:sig.height*scale});
  p.drawLine({start:{x:287,y:128},end:{x:555,y:128},color:gold,thickness:.8});
  center("Andreas Abbate",115,11,bold);
  center("Dozent & Prüfer",102,10,bold);
  const qualifications=[
   "Ausbildung Abseilen aus Höhen Grundsatz 312-001 / Ausbildung für Fahr-Steuerpersonal/Gabelstaplerfahrer /",
   "Ausbilder für Teleskopmaschinen nach DGUV Vorschrift / Ausbilder für Hebebühnen/Hubarbeitsbühnen /",
   "Ausbilder für Kranführer nach DGUV Vorschrift / Ausbilder für Erdbaumaschinenführer DGUV Vorschrift / Ausbilder für Ladungssicherung nach VDI /",
   "Ausbilder für Abseiltraining - ABSTURZSICHERUNG PSAag / Ausbilder für Brandschutzhelfer nach DGUV Vorschrift /",
   "Eignungs- und Tauglichkeitsbeurteilung G25 für Fahr- und Steuerpersonal DGUV Vorschrift"
  ];
  qualifications.forEach((line,i)=>center(line,87-i*12,10,regular,muted));
  center(draft?"PDF-Vorschau · Noch nicht ausgestellt":"Schulungsnachweis · "+record.reference,27,10,bold,muted);
  pdf.setTitle("Abbate – "+special.proof);pdf.setAuthor("Fahrschule Andreas Abbate");
  return await pdf.saveAsBase64();
 }
 center("Z E R T I F I K A T",428,42,serif);
 const annual=label===annualLabel;
 if(special){
  const sub=special.id==="cargo"?"TEILNAHMEBESCHEINIGUNG":special.id==="rope"?"AUSBILDUNGSNACHWEIS":"AUSBILDUNGSBESCHEINIGUNG";
  center(sub,403,13,bold,gold);
  center("Hiermit bestätigen wir, dass",365,12,regular,muted);
  center(name,333,30,serif);
  if(special.id==="cargo"){
   center("Geburtsdatum: "+textDate(details.birthDate),306,12,regular,muted);
   center("erfolgreich an der Schulung",276,14);
   center("Ladungssicherung nach VDI 2700ff",245,22,bold);
   center("am "+textDate(record.completed_at)+" teilgenommen hat.",212,14);
  }else{
   if(special.id==="rope"){
    center("Geburtsdatum: "+textDate(details.birthDate)+"  ·  Geburtsort: "+details.birthPlace,310,11);
    center("Unternehmen: "+details.company,294,11);
    center("Fachkunde für das Abseilen aus Höhen und Tiefen",270,18,bold);
    center("mit persönlichen Absturzschutzausrüstungen",249,16,bold);
    center(special.standard,232,11,regular,muted);
    center("Material- und Gerätekunde: Auffanggurte, Seile, Abseil- und Rettungsgeräte",213,11);
    center("Praktische Übungen: richtiges Anschlagen und Handhabung von Abseilgeräten",198,11);
    center("Schriftliche und praktische Abschlussprüfung erfolgreich abgelegt.",183,11,bold);
    center("Gültigkeit laut Ausbildervorgabe: 12 Monate ab Ausstellung.",167,10.5);
    center("Wiederkehrende Unterweisung mindestens jährlich, inklusive praktischer Übungen.",153,10.5);
   }else{
    center("Unternehmen: "+details.company,315,11);
    if(details.department)center("Abteilung / Bereich: "+details.department,299,11);
    center("Ausbildung zum Brandschutzhelfer",280,20,bold);
    center(special.standard,261,11,regular,muted);
    center("Vorbeugender Brandschutz, Aufgaben der Brandschutzhelfer, Brandlehre",242,11);
    center("Brandschutzordnung, Brandverhütung, Verhalten im Brandfall, Brandmeldung und Notruf",227,11);
    center("Brandabschnitte, Brandschutztüren, Flucht- und Rettungswege/-pläne",212,11);
    center("Evakuierung / Räumung, besondere Risiken auf Baustellen",197,11);
    center("Abwehrender Brandschutz, Löschmittel, Feuerlöscher, Wandhydranten, Personenbrände",182,11);
    center("Lernzielkontrolle, Brandschutzpraxis, praktische Löschübung am Fire-Trainer (Wasser)",167,11);
    center("Theorie und praktische Löschübung erfolgreich absolviert.",152,11,bold);
   }
   center("Schulung: "+textDate(record.completed_at)+"  ·  Ort: "+details.location,137,11);
  }
  if(special.id==="fire")center("Die betriebliche Bestellung erfolgt gesondert durch den Arbeitgeber.",116,10.5,regular,muted);
  drawNote(101,430,266,10);
  const sig=await pdf.embedPng(signature),s=Math.min(155/sig.width,47/sig.height);
  p.drawImage(sig,{x:600-sig.width*s/2,y:65,width:sig.width*s,height:sig.height*s});
  for(const x of [242,600])p.drawLine({start:{x:x-94,y:63},end:{x:x+94,y:63},color:gold,thickness:.8});
  const issued=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Berlin"}).format(new Date());
  at(textDate(issued),242,76);at("Ausstellungsdatum",242,49,bold);at("Andreas Abbate · Dozent & Prüfer",600,49,bold,10);
  center(draft?"PDF-Vorschau · Noch nicht ausgestellt":"Schulungsnachweis · "+record.reference,34,10,bold,muted);
  pdf.setTitle("Abbate – "+special.proof);pdf.setAuthor("Fahrschule Andreas Abbate");
  return await pdf.saveAsBase64();
 }
 center(annual?"TEILNAHMENACHWEIS":practice?"ERFOLGREICH BESTANDENE PRAXISPRÜFUNG":"ERFOLGREICH BESTANDENE THEORIEPRÜFUNG",403,13,bold,gold);
 center("Hiermit bestätigen wir, dass",356,13,regular,muted);
 try{center(name,310,34,serif);}catch(e){if(e instanceof Fault)throw e;throw new Fault("Der Name enthält Zeichen, die die PDF-Schrift noch nicht unterstützt. Kein Zertifikat ausgestellt.");}
 center(annual?"an der folgenden Unterweisung teilgenommen hat:":practice?"die praktische Prüfung im Ausbildungsbereich":"die Theorieprüfung im Ausbildungsbereich",281,13,regular,muted);
 center(annual&&field?annualLabel+" – "+field:label,253,19,bold);
 if(practice&&label===fields[0])center("Fachlicher Bezug: DGUV Grundsatz 308-001",231,12,regular,muted);
 else if(courses[label])center(courses[label],231,12,regular,muted);
 center("am "+textDate(record.completed_at)+(annual?"":" erfolgreich bestanden hat."),208,13,regular,muted);
 if(note)drawNote(annual?192:184,716,421,annual?10:12);
 if(!note||annual)center(annual?"Betriebsspezifische Unterweisungsinhalte sind gesondert zu dokumentieren.":"Herzlichen Glückwunsch zu dieser Leistung.",169,annual?12:17,annual?regular:italic);
 const sig=await pdf.embedPng(signature),s=Math.min(155/sig.width,55/sig.height);
 p.drawImage(sig,{x:600-sig.width*s/2,y:102,width:sig.width*s,height:sig.height*s});
 for(const x of [242,600])p.drawLine({start:{x:x-94,y:99},end:{x:x+94,y:99},color:gold,thickness:.8});
 at(textDate(record.completed_at),242,111);at(annual?"Unterweisungsdatum":"Prüfungsdatum",242,81,bold);at("Andreas Abbate",600,81,bold);at(annual?"Unterweisungsverantwortlicher":"Prüfungsverantwortlicher",600,66,regular,10,muted);
 center(draft?"PDF-Vorschau · Noch nicht ausgestellt":(annual?"Teilnahmenachweis · Kein eigenständiger Fahrausweis · ":practice?"Nur Praxisprüfung · Kein eigenständiger Fahrausweis · ":"Nachweis der bestandenen theoretischen Teilprüfung · ")+record.reference,42,10,bold,muted);
 pdf.setTitle(annual?"Abbate – Jährliche Unterweisung":practice?"Abbate – Nachweis der Praxisprüfung":"Abbate – Nachweis der Theorieprüfung");pdf.setAuthor("Fahrschule Andreas Abbate");
 return await pdf.saveAsBase64();
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 if(req.method!=="POST")return json({error:"Methode nicht erlaubt"},405);
 try{
  const token=req.headers.get("authorization")||"";
  if(!token.startsWith("Bearer "))throw new Fault("Bitte anmelden.",401);
  const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const caller=createClient(url,anon,{global:{headers:{Authorization:token}},auth:{persistSession:false,autoRefreshToken:false}});
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:auth,error:authError}=await caller.auth.getUser(token.slice(7));
  if(authError||!auth.user)throw new Fault("Bitte erneut anmelden.",401);
  const body=await req.json();
  if(!body||typeof body!=="object")throw new Fault("Ungültige Anfrage.");
  const action=body.action;
  if(!["status","signature","issue","download","list","mail","preview","mail_batch","test_mail"].includes(action))throw new Fault("Unbekannte Aktion.");
  // A live membership read is enforced by the existing RLS policy (including live_session).
  const {data:members,error:membershipError}=await caller.from("abbate_memberships").select("school_id,role,access_status,access_until").eq("user_id",auth.user.id);
  if(membershipError||!members?.length)throw new Fault("Kein gültiger Zugang.",403);
  const active=(m:any)=>m.role==="admin"&&m.access_status==="active"&&(!m.access_until||m.access_until>=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Berlin"}).format(new Date()));
  if(action==="status"||action==="signature"){
   const m=members.find((m:any)=>m.school_id===body.school&&active(m));
   if(!m)throw new Fault("Administratorrechte erforderlich.",403);
   if(action==="signature"){
    if(body.confirmed!==true||typeof body.png!=="string"||body.png.length>1400000)throw new Fault("Bitte freigegebene PNG-Datei bestätigen.");
    let bytes:Uint8Array;try{bytes=Uint8Array.from(atob(body.png),x=>x.charCodeAt(0));}catch{throw new Fault("Ungültiges PNG.");}
    if(bytes.length>1048576||bytes.length<32||![137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x))throw new Fault("Nur PNG bis 1 MB.");
    const width=new DataView(bytes.buffer).getUint32(16),height=new DataView(bytes.buffer).getUint32(20);
    if(!width||!height||width>3000||height>3000)throw new Fault("PNG-Abmessungen ungültig.");
    try{const doc=await PDFDocument.create();await doc.embedPng(bytes);}catch{throw new Fault("PNG konnte nicht gelesen werden.");}
    const {error}=await admin.storage.from(bucket).upload(signaturePath(m.school_id),bytes,{contentType:"image/png",upsert:true});
    if(error)throw new Fault("Unterschrift konnte nicht gespeichert werden.",500);
    return json({signatureReady:true,mailReady:mailReady()});
   }
   const {data:sig}=await admin.storage.from(bucket).download(signaturePath(m.school_id));
   return json({signatureReady:!!sig,mailReady:mailReady(),templatesV2:true,practiceV1:true,resendV1:true,reissueV1:true,testMailV1:true,annualStage2V1:true,adrV1:true,certificateNotesV1:true});
  }
  if(action==="test_mail"){
   const m=members.find((m:any)=>m.school_id===body.school&&active(m));
   if(!m||body.confirmed!==true)throw new Fault("Testversand erfordert eine ausdrückliche Administratorbestätigung.",403);
   // The recipient is exclusively the authenticated administrator's own confirmed address.
   const email=auth.user.email;
   if(!auth.user.email_confirmed_at||!email)throw new Fault("Bitte zuerst die eigene E-Mail-Adresse bestätigen.",409);
   if(!mailReady())throw new Fault("Der Zertifikatsversand ist noch nicht eingerichtet.",409);
   const {data:sig,error:sigError}=await admin.storage.from(bucket).download(signaturePath(m.school_id));
   if(sigError||!sig)throw new Fault("Die freigegebene Unterschrift fehlt.",409);
   const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Berlin"}).format(new Date());
   const draft=await createPDF("Musterteilnehmer (Test)","Fahr- und Steuerpersonal / Gabelstaplerfahrer",{completed_at:today,reference:"MUSTER"},await sig.arrayBuffer(),true);
   const doc=await PDFDocument.load(draft),font=await doc.embedFont(StandardFonts.HelveticaBold);
   for(const page of doc.getPages()){
     const warning="MUSTER - NICHT GUELTIG",size=21;
     page.drawRectangle({x:44,y:142,width:754,height:30,color:rgb(1,.92,.89),borderColor:rgb(.7,.12,.12),borderWidth:1});
     page.drawText(warning,{x:(page.getWidth()-font.widthOfTextAtSize(warning,size))/2,y:148,size,font,color:rgb(.65,.12,.12)});
   }
   doc.setTitle("TEST - Abbate Gabelstapler-Musterzertifikat - nicht gueltig");
   const pdf=await doc.saveAsBase64();
   const {error:claimError}=await caller.rpc("abbate_claim_test_mail",{p_school:m.school_id});
   if(claimError)throw new Fault(claimError.code==="22023"?"Bitte zwei Minuten zwischen Testmails warten.":"Testversand nicht freigegeben.",claimError.code==="22023"?429:403);
   const s=smtp();
   try{
    const transport=nodemailer.createTransport({host:s.host,port:465,secure:true,auth:{user:s.user,pass:s.pass},connectionTimeout:12000,greetingTimeout:12000,socketTimeout:20000,tls:{rejectUnauthorized:true}});
    const info=await transport.sendMail({from:{name:"Fahrschule Andreas Abbate",address:s.from!},to:{name:"",address:email},subject:"[TEST] Gabelstapler-Zertifikat – Abbate Lernraum",text:"Guten Tag,\n\nDies ist eine Test-E-Mail des Abbate-Zertifikatsdienstes. Das beigefügte Muster dient ausschließlich der Prüfung des Mailversands und ist kein gültiger Prüfungsnachweis.\n\nViele Grüße\nFahrschule Andreas Abbate",attachments:[{filename:"Abbate-Gabelstapler-TEST-NICHT-GUELTIG.pdf",content:pdf,encoding:"base64",contentType:"application/pdf"}],disableFileAccess:true,disableUrlAccess:true});
    const accepted=!!info.accepted?.length;
    console.log("Certificate test mail result",accepted?"accepted":"not_accepted");
    return json({mailStatus:accepted?"accepted":"uncertain",mailError:accepted?"":"Der Mailserver hat den Empfänger nicht bestätigt.",recipient:email,test:true});
   }catch(err){return json({mailStatus:"uncertain",mailError:smtpFeedback(err),recipient:email,test:true});}
  }
  if(action==="preview"){
   const m=members.find((m:any)=>m.school_id===body.school&&active(m));
   if(!m)throw new Fault("Administratorrechte erforderlich.",403);
   const label=body.label,date=body.completedAt,today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Berlin"}).format(new Date());
   const special=typeof body.template==="string"&&Object.hasOwn(templates,body.template)?templates[body.template]:null;
   if(body.template&&(!special||special.label!==label))throw new Fault("Ungültige Nachweisart.");
   if(typeof label!=="string"||(!Object.hasOwn(courses,label)&&!special)||!uuid.test(String(body.participantId||""))||typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+"T12:00:00Z"))||new Date(date+"T12:00:00Z").toISOString().slice(0,10)!==date||date>today)throw new Fault("Ungültige Vorschauangaben.");
   const {data:learner,error:learnerError}=await caller.from("abbate_memberships").select("user_id").eq("school_id",m.school_id).eq("user_id",body.participantId).eq("role","learner").maybeSingle();
   if(learnerError||!learner)throw new Fault("Teilnehmer nicht verfügbar.",404);
   const {data:profile,error:profileError}=await caller.from("abbate_profiles").select("display_name,birth_date").eq("school_id",m.school_id).eq("user_id",learner.user_id).maybeSingle();
   if(profileError||!profile?.display_name)throw new Fault("Teilnehmername fehlt.");
   const {data:sig,error:sigError}=await admin.storage.from(bucket).download(signaturePath(m.school_id));
   if(sigError||!sig)throw new Fault("Die freigegebene Unterschrift fehlt.",409);
   const field=label===annualLabel?body.field:null;
   if(label===annualLabel&&(typeof field!=="string"||!annualSubjects.includes(field)))throw new Fault("Bitte gültigen Fachbereich auswählen.");
   const practice=body.examType==="practice";
   if((body.examType!==undefined&&!practice)||(practice&&(special||!fields.includes(label))))throw new Fault("Ungültige Prüfungsart.");
   const details=special?templateDetails(special,body,date):{};
   if(special?.id==="adr"&&(details.birthDate||null)!==(profile.birth_date||null))throw new Fault("Geburtsdatum im Teilnehmerprofil wurde geändert. Bitte neu laden.",409);
   if(body.expectedName!==undefined&&body.expectedName!==profile.display_name)throw new Fault("Teilnehmername wurde geändert. Bitte neu laden.",409);
   const pdf=await createPDF(profile.display_name,label,{completed_at:date,reference:"ENTWURF"},await sig.arrayBuffer(),true,field,special,details,practice,body.certificateNote);
   return json({pdf,draft:true});
  }
  if(action==="list"){
   const ids=body.ids;
   if(!Array.isArray(ids)||ids.length>100||ids.some(x=>typeof x!=="string"||!uuid.test(x)))throw new Fault("Ungültige Prüfungsreferenzen.");
   if(!ids.length)return json({certificates:[]});
   const {data:allowed,error:allowedError}=await caller.from("abbate_completions").select("id,school_id,kind,outcome,abbate_courses(title)").in("id",ids).is("revoked_at",null);
   if(allowedError)throw new Fault("Zertifikate konnten nicht geprüft werden.",500);
   const eligibleRows=(allowed||[]).filter(eligible);
   if(!eligibleRows.length)return json({certificates:[]});
   const {data:rows,error:rowsError}=await admin.from("abbate_certificates").select("completion_id,issued_at,mail_status,mail_attempted_at,invalidated_at").in("completion_id",eligibleRows.map(x=>x.id));
   if(rowsError)throw new Fault("Zertifikate konnten nicht geprüft werden.",500);
   return json({certificates:(rows||[]).filter((row:any)=>!row.invalidated_at||members.some((m:any)=>active(m)&&m.school_id===eligibleRows.find((r:any)=>r.id===row.completion_id)?.school_id))});
  }
  if(action==="mail_batch"){
   if(body.confirmed!==true||!Array.isArray(body.completionIds)||body.completionIds.length!==2||new Set(body.completionIds).size!==2||body.completionIds.some((id:any)=>typeof id!=="string"||!uuid.test(id)))throw new Fault("Bitte zwei Zertifikate ausdrücklich bestätigen.");
   if(!mailReady())throw new Fault("Der Zertifikatsversand ist noch nicht eingerichtet.",409);
   const ids=body.completionIds;
   const {data:records,error:recordError}=await caller.from("abbate_completions").select("id,school_id,participant_id,kind,outcome,completed_at,reference,revoked_at,abbate_courses(title)").in("id",ids).is("revoked_at",null);
   const pair=recordError?null:matchingExamPair(records||[]);
   if(!pair||!members.some((m:any)=>m.school_id===pair[0].school_id&&active(m)))throw new Fault("Nur zusammengehörige Prüfungen einer Person durch berechtigte Administration.",403);
   const email=await resolveMailRecipient(admin,pair[0],body.email,body.alternateRecipient===true);
   return json(await transmitCertificates(admin,pair,email,auth.user.id,body.resend===true,body.alternateRecipient===true));
  }
  if(!uuid.test(String(body.completionId||"")))throw new Fault("Ungültige Prüfungsreferenz.");
  // RLS checks school, active account and live session; a learner can only read their own unrevoked record.
  const {data:r,error:recordError}=await caller.from("abbate_completions").select("id,school_id,participant_id,course_id,kind,outcome,completed_at,reference,revoked_at,abbate_courses(title)").eq("id",body.completionId).maybeSingle();
  if(recordError||!r||r.revoked_at||!eligible(r))throw new Fault("Kein berechtigter Zertifikatseintrag.",404);
  const m=members.find((m:any)=>m.school_id===r.school_id);
  if(!m||(["issue","mail"].includes(action)?!active(m):!(active(m)||m.role==="trainer"||r.participant_id===auth.user.id)))throw new Fault("Keine Berechtigung.",403);
  const {data:existing,error:existingError}=await admin.from("abbate_certificates").select("pdf_base64,invalidated_at,issued_at,mail_status").eq("completion_id",r.id).maybeSingle();
  if(existingError)throw new Fault("Zertifikat konnte nicht geprüft werden.",500);
  if(existing?.invalidated_at&&(action!=="issue"||body.reissue!==true))throw new Fault("Dieses Zertifikat wurde gesperrt. Bitte mit den korrekten Daten neu ausstellen.",409);
  if(action==="mail"){
   if(body.confirmed!==true||!existing)throw new Fault("Bitte den Versand eines ausgestellten Zertifikats ausdrücklich bestätigen.");
   const result=await sendCertificate(admin,r,body.email,auth.user.id,body.alternateRecipient===true,body.resend===true);
   return json({...result,reference:r.reference});
  }
  if(action==="download"){
   if(!existing)throw new Fault("Für diesen Nachweis wurde noch kein Zertifikat ausgestellt.",404);
   return json({pdf:existing.pdf_base64,reference:r.reference,issuedAt:existing.issued_at});
  }
  if(body.confirmed!==true)throw new Fault("Bitte Ausstellung ausdrücklich bestätigen.");
  if(existing&&!existing.invalidated_at&&(body.expectedTitle!==undefined||body.certificateNote!==undefined))throw new Fault("Zertifikat bereits ausgestellt. Das bestehende PDF bleibt unverändert.",409);
  if(existing&&!existing.invalidated_at)return json({pdf:existing.pdf_base64,reference:r.reference,issuedAt:existing.issued_at,mailStatus:existing.mail_status||"not_sent"});
  const title=(r.abbate_courses as any)?.title||"",practice=isPractice(r),suffix=practice?practiceSuffix:theorySuffix;
  const special=specialOf(r);
  if(body.template&&!special)throw new Fault("Nachweisart passt nicht zum gespeicherten Abschluss.");
  const label=special?special.label:isAnnual(r)?annualLabel:title.endsWith(suffix)?title.slice(0,-suffix.length):"";
  if((!Object.hasOwn(courses,label)&&!special)||(label===annualLabel&&!isAnnual(r)))throw new Fault("Bitte einen Prüfungseintrag aus der Zertifikatsvorbereitung auswählen.");
  const {data:profile,error:profileError}=await caller.from("abbate_profiles").select("display_name,birth_date").eq("school_id",r.school_id).eq("user_id",r.participant_id).maybeSingle();
  if(profileError||!profile?.display_name)throw new Fault("Teilnehmername fehlt.");
  const {data:sig,error:sigError}=await admin.storage.from(bucket).download(signaturePath(r.school_id));
  if(sigError||!sig)throw new Fault("Die freigegebene Unterschrift muss zuerst hinterlegt werden.",409);
  if(body.expectedTitle!==undefined&&(body.expectedTitle!==title||body.expectedName!==profile.display_name||body.expectedStudent!==r.participant_id||body.expectedDate!==r.completed_at))throw new Fault("Teilnehmer- oder Prüfungsdaten wurden geändert. Bitte neu laden.",409);
  const details=special?templateDetails(special,body,r.completed_at):{};
  if(special?.id==="adr"&&(details.birthDate||null)!==(profile.birth_date||null))throw new Fault("Geburtsdatum im Teilnehmerprofil wurde geändert. Bitte neu laden.",409);
  const pdf=await createPDF(profile.display_name,label,r,await sig.arrayBuffer(),false,isAnnual(r)?annualFields.get(title)||null:null,special,details,practice,body.certificateNote);
  const {error:saveError}=await admin.rpc(special?.id==="adr"?"abbate_save_adr_certificate_pdf":"abbate_save_certificate_pdf",{...(special?.id==="adr"?{p_birth_date:details.birthDate||null}:{}),p_id:r.id,p_actor:auth.user.id,p_name:profile.display_name,p_course:r.course_id,p_date:r.completed_at,p_kind:r.kind,p_outcome:r.outcome,p_pdf:pdf,p_invalidated:existing?.invalidated_at||null});
  if(saveError){const allowed=["Teilnehmername wurde geändert. Bitte Vorschau neu laden.","Prüfungsdaten wurden geändert. Bitte Vorschau neu laden.","Zertifikat wurde zwischenzeitlich geändert. Bitte neu laden.","Ein Zertifikatsversand läuft noch. Bitte später neu ausstellen."];throw new Fault(allowed.includes(saveError.message)?saveError.message:"Zertifikat konnte nicht gespeichert werden. Bitte neu laden.",409);}
  return json({pdf,reference:r.reference,mailStatus:"not_sent"});
 }catch(e){if(e instanceof Fault)return json({error:e.message},e.status);console.error("Certificate operation failed",e instanceof Error?e.name:"unknown");return json({error:"Zertifikatsdienst momentan nicht verfügbar."},500);}
});