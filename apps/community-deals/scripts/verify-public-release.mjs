import {readFileSync} from 'node:fs';
import {verifyPublicRelease,PUBLIC_ASSETS} from '../src/publication/verify-public-release.mjs';
try{
  if(process.argv.length!==2)throw new Error('unexpected-arguments');
  const expected=new Map(PUBLIC_ASSETS.map(name=>[name,readFileSync(new URL('../src/public/'+name,import.meta.url))]));
  const result=await verifyPublicRelease({route:'https://dtfseeds.com/deals/',expected});
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
}catch(error){
  process.stderr.write('Community Deals live verification failed: '+(error instanceof Error?error.message:'unknown error')+'\n');
  process.exitCode=1;
}
