import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateRoster,environmentBonus,cardEmblemLayout} from '../engine/catalog.mjs';
const roster=JSON.parse(readFileSync(new URL('../../../docs/genetic-wars/card-roster.json',import.meta.url),'utf8'));
test('canonical catalog',()=>{const counts=validateRoster(roster);assert.equal(counts.types,7);assert.ok(counts.strains>=32);assert.ok(counts.environments>=12);});
test('all single and dual environments, visible and concealed',()=>{
 const combos=roster.types.flatMap((a,i)=>[[a.type],...roster.types.slice(i+1).map(b=>[a.type,b.type])]);
 for(const env of roster.environments)for(const ids of combos){
  const card={category:'strain',environment_type_ids:ids};
  const expected={atk:0,def:0};
  for(const id of ids){const b=env.type_bonuses[id];if(b){expected.atk+=b.atk;expected.def+=b.def;}}
  assert.deepEqual(environmentBonus(card,env),expected);
  assert.deepEqual(environmentBonus(card,env,false),{atk:0,def:0});
 }
});
test('no active environment gives no bonus',()=>assert.deepEqual(environmentBonus(roster.strains[0],null),{atk:0,def:0}));
test('no duplicate bonuses',()=>{const env=roster.environments[0];assert.deepEqual(environmentBonus({category:'strain',environment_type_ids:[env.eligible_type_ids[0],env.eligible_type_ids[0]]},env),env.type_bonuses[env.eligible_type_ids[0]]);});
test('layout uses exact registered paths',()=>{for(const c of [...roster.strains,...roster.environments])assert.deepEqual(cardEmblemLayout(c,roster.types),{placement:c.category==='strain'?'top-left':'center',assets:c.emblems});for(const category of ['magic','trap'])assert.deepEqual(cardEmblemLayout({category},roster.types),{placement:'none',assets:[]});});
test('reject corrupt catalog',()=>{for(const mutate of [r=>r.strains[0].emblems=['fake.png'],r=>r.strains[0].environment_type_ids=['unknown'],r=>r.environments[0].type_bonuses.tropical.atk=999,r=>r.strains[1].engine_id=r.strains[0].engine_id]){const r=structuredClone(roster);mutate(r);assert.throws(()=>validateRoster(r));}});
