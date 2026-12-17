import {copyPrivateDatabase} from '../src/storage/recovery.mjs';
try{
  const [source,destination,...rest]=process.argv.slice(2);
  if(!source||!destination||rest.length)throw new Error('usage');
  const result=await copyPrivateDatabase(source,destination);
  console.log(JSON.stringify(result));
}catch{
  console.error('Database copy failed. Check private paths, schema, permissions and destination absence.');
  process.exitCode=1;
}
