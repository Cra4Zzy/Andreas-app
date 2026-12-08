'use strict';
const fs=require('node:fs');
// Repair only the exact legacy suffix emitted by the old workflow.
function parseMetadata(raw){
  let metadata;
  try { metadata=JSON.parse(raw); }
  catch(error){
    if(!raw.endsWith('\\n'))throw error;
    metadata=JSON.parse(raw.slice(0,-2));
  }
  if(!metadata||!Number.isInteger(metadata.versionCode)||metadata.versionCode<1||typeof metadata.sha256!=='string'||!(/^[a-f0-9]{64}$/).test(metadata.sha256))throw Error('Invalid Android installer metadata');
  return metadata;
}
function serializeMetadata(metadata){return JSON.stringify(metadata)+'\n';}
if(require.main===module){
  const file=process.argv[2];
  const metadata=parseMetadata(fs.readFileSync(file,'utf8'));
  fs.writeFileSync(file,serializeMetadata(metadata));
  console.log(metadata.versionCode);
}
module.exports={parseMetadata,serializeMetadata};
