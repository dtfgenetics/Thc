import {provisionSession,revokeSession} from '../src/admin/provision-session.mjs';
const [command,sessionFile,target,...rest]=process.argv.slice(2);
try{
  if(rest.length||!sessionFile||!target||!['issue','revoke'].includes(command))throw new Error('usage');
  let result;
  if(command==='issue'){
    const chunks=[];let bytes=0;
    for await(const chunk of process.stdin){bytes+=chunk.length;if(bytes>16384)throw new Error('input-too-large');chunks.push(chunk);}
    const grants=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    result=provisionSession({sessionFile,credentialFile:target,grants});
  }else result=revokeSession({sessionFile,sessionId:target});
  process.stdout.write(JSON.stringify(result)+'\n');
}catch{
  process.stderr.write('Session operation failed. Check trusted grants, private paths and usage.\n');
  process.exitCode=1;
}
