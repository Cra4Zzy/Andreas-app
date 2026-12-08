'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const C=require('../dist/certificate-model.js');
const p={id:'synthetic',name:'Test Teilnehmer',role:'learner',email:'test@example.invalid',birthDate:'1990-01-01'};
const v={course:'adr-unterweisung',proofType:'adr',completedAt:'2026-12-07',notification:'none'};
test('ADR is a separate attended instruction with a profile-bound date, not a passed examination',()=>{
 const d=C.prepare(p,v,'2026-12-08');
 assert.equal(d.kind,'instruction');assert.equal(d.outcome,'attended');assert.equal(d.template,'adr');assert.equal(d.details.birthDate,p.birthDate);assert.ok(C.specialRecord(d));assert.equal(C.annualField(d.title),undefined);
 assert.equal(C.prepareSelection(p,v,'2026-12-08').length,1);
 assert.equal(C.prepare({...p,birthDate:''},v,'2026-12-08').details.birthDate,'');
 assert.equal(C.prepare({...p,birthDate:null},v,'2026-12-08').details.birthDate,'');
 for(const birthDate of ['2026-12-08','1990-02-31','1899-12-31'])assert.throws(()=>C.prepare({...p,birthDate},v,'2026-12-08'));
 assert.throws(()=>C.prepare(p,{...v,proofType:'theory'},'2026-12-08'));
});
test('ADR form uses existing confirmation and separate eligibility; profile date required at registration',()=>{
 const portal=fs.readFileSync('dist/portal.js','utf8'),backend=fs.readFileSync('dist/backend.js','utf8'),edge=fs.readFileSync('backend/functions/abbate-certificates/index.ts','utf8');
 assert.match(portal,/id="adr-certificate-form"/);assert.match(portal,/name="course" value="adr-unterweisung"/);
 assert.match(portal,/birth_date:validBirthDate\(values.birthDate\)/);
 assert.match(portal,/required autocomplete="bday"/);
 assert.match(portal,/id="self-birth-date-form"/);assert.match(portal,/id="admin-birth-date-form"/);
 assert.match(backend,/abbate_set_birth_date/);
 assert.match(edge,/adrV1:true/);assert.match(edge,/\(details.birthDate\|\|null\)!==\(profile.birth_date\|\|null\)/);assert.match(edge,/abbate_save_adr_certificate_pdf/);
});

test('ADR preview is available without a birth date when the PDF service is ready',()=>{
 const portal=fs.readFileSync('dist/portal.js','utf8');
 const start=portal.indexOf('  function adrCertificatePanel('),end=portal.indexOf('  function syncSpecialCertificate(',start);
 const render=new Function('state','certStatus','safe',portal.slice(start,end)+';return adrCertificatePanel;')({me:{role:'admin'}},{adrV1:true,signatureReady:true,mailReady:true},String);
 const html=render({...p,birthDate:''});
 assert.match(html,/Noch nicht hinterlegt/);
 assert.doesNotMatch(html,/name="intent" value="preview" type="submit" disabled/);
 assert.match(html,/PDF-Vorschau prüfen/);
 const sql=fs.readFileSync('backend/adr-optional-legacy-birth-date.sql','utf8');
 assert.match(sql,/v_birth IS DISTINCT FROM p_birth_date/);
 assert.doesNotMatch(sql,/v_birth IS NULL OR/);
 assert.match(sql,/TO service_role/);
});