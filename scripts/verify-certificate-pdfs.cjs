'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {transformSync}=require('esbuild');
const {PDFDocument,StandardFonts,rgb}=require('pdf-lib');
const C=require('../dist/certificate-model.js');
async function main(){
 const source=readFileSync('backend/functions/abbate-certificates/index.ts','utf8');
 const start=source.indexOf('const courses:'),end=source.indexOf('const uuid='),pdfStart=source.indexOf('const textDate='),pdfEnd=source.indexOf('Deno.serve(');
 assert.ok(start>=0&&end>start&&pdfStart>0&&pdfEnd>pdfStart);
 const isolated=source.slice(start,end)+source.slice(pdfStart,pdfEnd)+'\nreturn {createPDF,templateDetails,templates};';
 const js=transformSync('function load(){'+isolated+'}',{loader:'ts',target:'es2022'}).code+'\nreturn load();';
 const movements=[];
 const {setCharacterSpacing}=require('pdf-lib'),fontkit=require('@pdf-lib/fontkit');
 const assets=readFileSync('backend/functions/abbate-certificates/machine-assets.ts','utf8');
 const machineAssets=JSON.parse(assets.slice(assets.indexOf('{'),assets.lastIndexOf('}')+1));
 const wrapped={load:async src=>{
   const pdf=await PDFDocument.load(src);
   const page=pdf.getPages()[0],draw=page.drawText.bind(page);
   page.drawText=(text,opts)=>{
     const width=opts.font.widthOfTextAtSize(text,opts.size);
     assert.ok(opts.x>=24&&opts.x+width<=678,'text inside column: '+text);
     assert.ok(opts.y>=16&&opts.y+opts.size<=571,'text height: '+text);
     if(opts.y>=85&&opts.y<130)assert.ok(opts.x+width<340,'signature clear: '+text);
     movements.push({text,y:opts.y});
     return draw(text,opts);
   };
   return pdf;
 }};
 const S=new Function('PDFDocument','StandardFonts','rgb','setCharacterSpacing','fontkit','machineAssets','Fault',js)(wrapped,StandardFonts,rgb,setCharacterSpacing,fontkit,machineAssets,Error);
 const signature=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXuoAAAAASUVORK5CYII=','base64');
 const p={id:'synthetic',role:'learner',name:'Musterteilnehmer',email:'test@example.invalid'};
 const v={completedAt:'2026-11-18',notification:'none',birthDate:'1990-01-01',birthPlace:'Berlin',company:'Muster GmbH',location:'Satteldorf',department:'Lagerhalle',theoryConfirmed:'yes',practiceConfirmed:'yes'};
 const record={completed_at:v.completedAt,reference:'AB-TEST'};
 for(const t of Object.values(C.templates)){
   const d=C.prepare(p,{...v,course:t.course,proofType:t.id},'2026-11-19');
   const detail=S.templateDetails(S.templates[t.id],d,d.completedAt);
   assert.deepEqual(detail,d.details);
   for(const draft of [true,false]){
     movements.length=0;
     const data=await S.createPDF(p.name,t.label,record,signature,draft,null,S.templates[t.id],detail);
     const pdf=await PDFDocument.load(data);
     assert.equal(pdf.getPageCount(),1);assert.equal(pdf.getPages()[0].getWidth(),842);
     assert.equal(pdf.getTitle(),'Abbate – '+t.proof);
     assert.ok(movements.some(m=>m.text.includes(draft?'Noch nicht ausgestellt':'AB-TEST')));
     if(t.id==='fire')assert.ok(movements.some(m=>m.text.includes('Arbeitgeber')));
     if(t.id==='rope')assert.ok(movements.some(m=>m.text.includes('12 Monate')));
     if(t.id==='cargo')assert.ok(movements.some(m=>m.text.includes('VDI 2700ff')));
   }
 }
 for(const c of C.fields){
   movements.length=0;
   const pdf=await PDFDocument.load(await S.createPDF(p.name,c.label,record,signature,false));
   assert.equal(pdf.getTitle(),'Abbate – Nachweis der Theorieprüfung');
   assert.ok(movements.some(m=>m.text==='ZERTIFIKAT'));
   assert.ok(movements.some(m=>m.text===c.standard));
   assert.ok(movements.some(m=>m.text==='Nachweis der bestandenen theoretischen Teilprüfung · AB-TEST'&&m.y===18));
   assert.equal(pdf.getPageCount(),1);
   const annual=await PDFDocument.load(await S.createPDF(p.name,'Jährliche Unterweisung',record,signature,false,c.label));
   assert.equal(annual.getTitle(),'Abbate – Jährliche Unterweisung');
 }
 for(const field of C.annualSubjects.filter(f=>f.label.includes('Zusatzausbildung Stufe 2'))){
   for(const draft of [true,false]){
     movements.length=0;
     const pdf=await PDFDocument.load(await S.createPDF(p.name,'Jährliche Unterweisung',record,signature,draft,field.label));
     assert.equal(pdf.getTitle(),'Abbate – Jährliche Unterweisung');
     assert.equal(pdf.getPageCount(),1);
     assert.ok(movements.some(m=>m.text==='Jährliche Unterweisung – '+field.label));
   }
 }
 const adr=C.prepare({...p,birthDate:v.birthDate},{...v,course:C.adr.course,proofType:'adr'},'2026-11-19');
 assert.equal(adr.kind,'instruction');assert.equal(adr.outcome,'attended');
 const adrDetails=S.templateDetails(S.templates.adr,adr,adr.completedAt);
 for(const birthDate of [v.birthDate,''])for(const draft of [true,false]){
   movements.length=0;
   const details=S.templateDetails(S.templates.adr,{...adr,details:{birthDate}},adr.completedAt);
   const pdf=await PDFDocument.load(await S.createPDF(p.name,C.adr.label,record,signature,draft,null,S.templates.adr,details));
   assert.equal(pdf.getTitle(),'Abbate – Teilnahmebescheinigung Gefahrgutunterweisung');
   assert.equal(pdf.getPageCount(),1);
   assert.ok(movements.some(m=>m.text.includes('Kapitel 1.3 ADR / § 27 Abs. 5 GGVSEB')));
   assert.equal(movements.some(m=>m.text==='geboren am 1. Januar 1990'),!!birthDate);
   assert.equal(movements.some(m=>m.text.startsWith('geboren am ')),!!birthDate);
   assert.ok(movements.some(m=>m.text==='TEILNAHMEBESCHEINIGUNG'));
   assert.ok(movements.some(m=>m.text==='GEFAHRGUTUNTERWEISUNG   /   ADR 1.3'));
   assert.ok(!movements.some(m=>m.text.includes('Eignungs- und Tauglichkeitsbeurteilung G25')));
   assert.ok(!movements.some(m=>m.text.includes('Ausbilder für Brandschutzhelfer')));
   assert.ok(!movements.some(m=>m.text.includes('Ausbilder für Kranführer')));
   assert.ok(movements.some(m=>m.text.includes('Unterweisungsdatum')));
   assert.ok(movements.some(m=>m.text.includes(draft?'Noch nicht ausgestellt':'AB-TEST')));
   assert.ok(movements.some(m=>m.text.includes('mit Gefahrgut und zu dessen Beförderung teilgenommen.')));
   assert.ok(!movements.some(m=>/bestandene.*Prüfung/i.test(m.text)));
 }
 for(const draft of [true,false]){
   movements.length=0;
   const pdf=await PDFDocument.load(await S.createPDF(p.name,'Teleskopmaschinen',record,signature,draft,null,null,{},true));
   assert.equal(pdf.getTitle(),'Abbate – Nachweis der Praxisprüfung');
   assert.equal(pdf.getPageCount(),1);
   assert.ok(movements.some(m=>m.text.includes('Teleskopmaschinen')));
   assert.ok(movements.some(m=>m.text.includes('308-009')));
 }
 const note='Der Teilnehmer darf ausschließlich unter Aufsicht fahren.';
 for(const draft of [true,false]){
   for(const [label,field,template,practice] of [
     ['Krane',null,null,false],[C.fields[0].label,null,null,true],
     ['Jährliche Unterweisung','Krane',null,false],
     ...[...Object.values(C.templates),C.adr].map(t=>[t.label,null,t,false])
   ]){
     movements.length=0;
     const bytes=await S.createPDF(p.name,label,record,signature,draft,field,template,v,practice,note);
     const pdf=await PDFDocument.load(bytes);
     assert.equal(pdf.getPageCount(),1);
     assert.equal(movements.filter(m=>m.text==='Zusatz: '+note).length,1);
     assert.ok(movements.some(m=>m.text.includes(draft?'Noch nicht ausgestellt':record.reference)));
   }
 }
 for(const bad of ['X'.repeat(121),'\n','\u202e','🚧',123]){
   await assert.rejects(S.createPDF(p.name,'Krane',record,signature,true,null,null,{},false,bad),/Zusatz/);
 }
 movements.length=0;
 const twoLines='Weg nur unter Aufsicht und mit Einweisung befahren. '.repeat(2).trim();
 await S.createPDF(p.name,'Krane',record,signature,false,null,null,{},false,twoLines);
 assert.equal(movements.filter(m=>[148,133].includes(m.y)).map(m=>m.text).join(' '),'Zusatz: '+twoLines);
 const longName='Alexandra-Maria Großmann-Weiß Rodríguez Černý';
 for(const practice of [false,true]){
   movements.length=0;
   const data=await S.createPDF(longName,C.fields[0].label,record,signature,true,null,null,{},practice,twoLines);
   assert.ok(data.length<1500000);
   assert.ok(movements.some(m=>m.text===longName));
   assert.ok(movements.some(m=>m.text.includes(practice?'PRAXISPRÜFUNG':'THEORIEPRÜFUNG')));
 }
 console.log('Certificate PDFs passed with and without additions. Synthetic data only.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
