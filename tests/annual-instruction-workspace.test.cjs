'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const portal=fs.readFileSync('dist/portal.js','utf8'),css=fs.readFileSync('dist/admin-workspace.css','utf8');
const C=require('../dist/certificate-model.js');
const src=portal.slice(portal.indexOf('  function certificatePanel('),portal.indexOf('  function syncSpecialCertificate('));
function panels(ready){
 const certStatus={signatureReady:true,mailReady:true,templatesV2:true,annualStage2V1:ready};
 const f=new Function('state','certStatus','safe',src+';return {certificatePanel,annualCertificatePanel};')({me:{role:'admin'}},certStatus,String);
 const p={email:'test@example.invalid'};
 return [f.certificatePanel(p),f.annualCertificatePanel(p)];
}
test('annual instruction is a dedicated form; normal certificate selection never contains annual instruction',()=>{
 const [exam,annual]=panels(true);
 assert.match(exam,/id="certificate-form"/);assert.doesNotMatch(exam,/value="jaehrliche-unterweisung"|name="annualStage2"|name="field"/);
 assert.match(annual,/id="annual-certificate-form"/);assert.match(annual,/name="course" value="jaehrliche-unterweisung"/);
 assert.match(annual,/name="annualStage2" value="yes"/);
 assert.match(annual,/name="field" required/);assert.match(annual,/Unterweisungsdatum/);
 assert.doesNotMatch(annual,/examTheory|examPractice/);
 assert.match(annual,/id="annual-certificate-preview"/);
 assert.match(css,/#annual-certificate-section-content\.is-open\{display:block\}/);
});
test('new Stage 2 feature remains gated until the PDF service supports it',()=>{
 assert.match(panels(false)[1],/name="annualStage2" value="yes" disabled/);
 assert.doesNotMatch(panels(true)[1],/name="annualStage2" value="yes" disabled/);
 assert.match(portal,/certStatus\.annualStage2V1!==true/);
 assert.match(portal,/current\.elements\.field\.required=!current\.elements\.annualStage2\.checked/);
});
test('both forms share the existing PDF confirmation but cannot issue another form’s preview',()=>{
 assert.match(portal,/certificatePreviewOwner!==form\|\|certificateDraft!==JSON\.stringify\(draft\)/);
 assert.match(portal,/invalidateCertificatePreview\(certificatePreviewOwner\)/);
 assert.match(portal,/target\.closest\('form'\)!==certificatePreviewOwner/);
 assert.match(portal,/\['certificate-form','annual-certificate-form','adr-certificate-form'\]\.includes\(form\.id\)/);
 assert.match(portal,/action:'preview'/);assert.match(portal,/action:'issue'/);
});

test('certificate pages use a consistent cache revision for the shared portal and certificate model',()=>{
 const pages=['verwaltung','nachweise','konto'].map(name=>fs.readFileSync('dist/'+name+'.html','utf8'));
 const version=(html,name)=>{
  const match=html.match(new RegExp(name.replaceAll('.','\\.')+'\\?v=(\\d+)(?:&amp;|")'));
  assert.ok(match,'Version missing: '+name);
  return Number(match[1]);
 };
 const versions=pages.map(html=>version(html,'portal.js'));
 assert.ok(versions[0]>=25,'Separated certificate forms require portal revision 25 or newer');
 assert.ok(versions.every(v=>v===versions[0]),'All portal pages must load the same revision');
 const models=pages.slice(0,2).map(html=>version(html,'certificate-model.js'));
 assert.ok(models[0]>=8&&models[0]===models[1],'Admin and participant must use the same Stage 2 model');
 assert.ok(version(pages[0],'admin-workspace.css')>=23,'Annual section requires updated disclosure styles');
});
