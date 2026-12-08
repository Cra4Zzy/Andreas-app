'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {parseMetadata,serializeMetadata}=require('../scripts/android-live-metadata.cjs');
const meta={versionCode:2,sha256:'a'.repeat(64),liveFrontend:true};
test('Android metadata accepts valid JSON and repairs only the known literal newline suffix',()=>{
  const valid=serializeMetadata(meta);
  assert.deepEqual(parseMetadata(valid),meta);
  assert.deepEqual(parseMetadata(JSON.stringify(meta)+'\\n'),meta);
  assert.equal(serializeMetadata(parseMetadata(JSON.stringify(meta)+'\\n')),valid);
  assert.throws(()=>parseMetadata(JSON.stringify(meta)+'garbage'));
  assert.throws(()=>parseMetadata(JSON.stringify(meta)+'\\n\\n'));
  assert.throws(()=>parseMetadata(JSON.stringify({...meta,sha256:'bad'})+'\\n'));
  assert.throws(()=>parseMetadata(JSON.stringify({...meta,versionCode:0})));
  assert.throws(()=>parseMetadata('null'));
});
test('workflow normalizes existing metadata, still verifies APK hash and writes an actual newline',()=>{
  const pipeline=fs.readFileSync('.github/workflows/deploy-allinkl.yml','utf8');
  assert.match(pipeline,/existing_version=\$\(node scripts\/android-live-metadata\.cjs "\$meta"\)/);
  assert.ok(pipeline.includes('m.sha256!==c.createHash("sha256")'));
  assert.ok(pipeline.includes('})+"\\n")'));
  assert.ok(!pipeline.includes('})+"\\\\n")'));
});
