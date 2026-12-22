import {packageRelease} from '../src/publication/package-release.mjs';

const [file,outputParent,...rest]=process.argv.slice(2);
try{
  if(!file||!outputParent||rest.length)throw new Error('usage');
  // Optional prior public snapshot on stdin, bounded before parsing.
  const chunks=[];let bytes=0;
  for await(const chunk of process.stdin){bytes+=chunk.length;if(bytes>1024*1024)throw new Error('input-too-large');chunks.push(chunk);}
  const raw=Buffer.concat(chunks).toString('utf8').trim();
  const result=packageRelease({file,outputParent,previous:raw?JSON.parse(raw):null});
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
}catch{process.stderr.write('Release packaging failed. Check private paths, database and snapshot. No deployment attempted.\n');process.exitCode=1;}
