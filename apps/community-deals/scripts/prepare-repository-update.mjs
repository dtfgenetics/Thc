import {readFileSync,lstatSync,realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join,relative,isAbsolute} from 'node:path';
import {runOperator} from '../src/admin/operator.mjs';
import {planRepositorySnapshot,validateRepositorySnapshot,publicDistributionSnapshot} from '../src/publication/repository-snapshot.mjs';

// Generate a candidate public artifact only. The operator must review both mirror
// changes in one PR; this tool never commits, writes to production or uploads data.
try{
  const [file,...rest]=process.argv.slice(2);
  if(!file||rest.length||!isAbsolute(file))throw new Error('usage');
  const root=realpathSync(fileURLToPath(new URL('../../../',import.meta.url)));
  const db=join(realpathSync(dirname(file)),file.split('/').at(-1));
  const rel=relative(root,db);
  if(rel===''||(!rel.startsWith('../')&&rel!=='..'&&!isAbsolute(rel)))throw new Error('database-must-be-outside-repository');
  if(!lstatSync(file).isFile())throw new Error('private-database-required');
  const a=readFileSync(join(root,'apps/community-deals/src/public/offers.json'));
  const b=readFileSync(join(root,'site/public-route-patch/deals/offers.json'));
  if(!a.equals(b))throw new Error('public-mirror-drift');
  const prior=validateRepositorySnapshot(JSON.parse(a.toString('utf8')));
  const now=new Date().toISOString();
  const release=runOperator({file,command:'stage',input:prior,clock:()=>now});
  const plan=planRepositorySnapshot(prior,publicDistributionSnapshot(JSON.parse(release.body)),now);
  // No output until the complete validation succeeds.
  process.stdout.write(plan.changed?plan.body:a);
  process.stderr.write(plan.changed?'changed: review and commit both public files together\n':'unchanged: no update needed\n');
}catch{
  process.stderr.write('Snapshot preparation failed; no release generated. Check private database, public mirror and version.\n');
  process.exitCode=1;
}
