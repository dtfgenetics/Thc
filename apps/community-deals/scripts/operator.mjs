import {runOperator} from '../src/admin/operator.mjs';
// Usage: node scripts/operator.mjs /absolute/private/deals.sqlite COMMAND < input.json
const [file,command,...rest]=process.argv.slice(2);
try{
  if(!file||!command||rest.length)throw new Error('usage: operator.mjs ABSOLUTE_DB COMMAND');
  const chunks=[];let bytes=0;
  for await(const chunk of process.stdin){bytes+=chunk.length;if(bytes>1024*1024)throw new Error('input-too-large');chunks.push(chunk);}
  const raw=Buffer.concat(chunks).toString('utf8').trim();
  const result=runOperator({file,command,input:raw?JSON.parse(raw):null});
  // stdout for stage is exclusively the sanitized JSON artifact; diagnostics stay on stderr.
  if(command==='stage'){process.stdout.write(result.body);process.stderr.write(result.changed?'changed\n':'unchanged\n');}
  else process.stdout.write(JSON.stringify(result,null,2)+'\n');
}catch(e){process.stderr.write('Operator command failed. Check usage, permissions and record validation.\n');process.exitCode=1;}
