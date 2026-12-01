'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const portal=fs.readFileSync('dist/portal.js','utf8'),backend=fs.readFileSync('dist/backend.js','utf8'),edge=fs.readFileSync('backend/functions/abbate-certificates/index.ts','utf8'),sql=fs.readFileSync('backend/certificate-resend-name-correction.sql','utf8');
test('explicit resend requires server-side atomic claim, cooldown and administrator permissions',()=>{
 assert.match(sql,/order by k\.completion_id for update of k/);
 assert.match(sql,/not coalesce\(p_resend,false\)/);
 assert.match(sql,/interval '60 seconds'/);
 assert.match(sql,/interval '10 minutes'/);
 assert.match(sql,/grant execute on function public\.abbate_claim_certificate_mail\(uuid\[\],text,uuid,boolean\) to service_role/);
 assert.match(sql,/certificate_mail_claim/);
 assert.match(edge,/body\.resend===true/);
 assert.match(edge,/eq\("mail_attempted_at",claim\.stamp\)/);
 assert.match(edge,/attachments=pair\?pair\.map/);
 assert.match(portal,/Erneut per E-Mail versenden/);
 assert.match(portal,/Theorie &amp; Praxis gemeinsam versenden/);
 assert.match(portal,/resend:!!resend/);
});
test('name correction is restricted to administrators and invalidates outdated certificates',()=>{
 assert.match(sql,/not abbate_private\.live_session\(\)/);
 assert.match(sql,/m\.role='learner' and abbate_private\.is_admin\(p\.school_id\)/);
 assert.match(sql,/set display_name=v_name/);
 assert.match(sql,/set invalidated_at=now\(\)/);
 assert.match(sql,/'name_changed'/);
 assert.match(backend,/rpc\('abbate_admin_rename_participant'/);
 assert.match(portal,/admin-name-form/);
 assert.match(portal,/Keine Spitznamen/);
 assert.match(portal,/Zertifikat neu ausstellen/);
 assert.match(edge,/body\.reissue!==true/);
 assert.match(sql,/certificate_revisions\(completion_id,original\) values\(p_id,to_jsonb\(v_old\)\)/);
 assert.match(sql,/v_current is distinct from p_name/);
 assert.match(sql,/mail_status='not_sent'/);
});
test('sendability blocks active claims and invalidated PDFs',()=>{
 const source=portal.slice(portal.indexOf('  function canSendStored('),portal.indexOf('  function pairedRecord('));
 const canSend=new Function(source+';return canSendStored;')();
 assert.equal(canSend({mail_status:'accepted'}),true);
 assert.equal(canSend({mail_status:'uncertain'}),true);
 assert.equal(canSend({mail_status:'not_sent',invalidated_at:'now'}),false);
 assert.equal(canSend({mail_status:'sending',mail_attempted_at:new Date().toISOString()}),false);
 assert.equal(canSend({mail_status:'sending',mail_attempted_at:new Date(Date.now()-660000).toISOString()}),true);
});

test('manual recipient approval permits an unconfirmed address without changing its confirmation status',()=>{assert.match(portal,/Empfängeradresse manuell geprüft/);assert.match(portal,/alternateRecipient:override/);assert.match(edge,/if\(alternateRecipient\)return requested/);assert.match(edge,/email_confirmed_at/);});
