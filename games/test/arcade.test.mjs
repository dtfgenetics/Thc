import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {buildGame, ids, seedData} from '../../scripts/build-arcade.mjs';
import {dailyCode, createMission} from '../shared-platform/src/mission.mjs';
import * as defense from '../grow-room-defense/src/engine.mjs';
import * as hustle from '../harvest-hustle/src/engine.mjs';
import * as wheel from '../spin-the-strain/src/engine.mjs';

const read = path => readFileSync(path,'utf8');
const json = path => JSON.parse(read(path));
const root = 'site/public-route-patch/games/';
const hub = read(root+'index.html');
new Script(hub.split('<script>').at(-1).split('</script>')[0]);
const games = json('data/public-navigation.json').games.filter(g=>g.public);
assert.equal(games.length,24);
for (const {id,route} of games) {
  assert(hub.includes(" '"+id+"':["),id+' needs an objective');
  assert(hub.includes('href="'+route+'"'),id+' missing link');
}
const campaign = read(root+'seed-man-platformer/index.html');
assert.deepEqual(JSON.parse(campaign.split('id="seed-man-campaign-data">')[1].split('</script>')[0]),seedData());
for (const id of ids) {
  assert.equal(read(root+id+'/app.js'),buildGame(id));
  assert.match(read(root+id+'/index.html'),/src="\.\/app\.js\?v=arcade-/);
}
const ipm = json('games/grow-room-defense/data/ipm.json');
const shift = json('games/harvest-hustle/data/shift.json');
const wheels = json('games/spin-the-strain/data/wheels.json');
const clock = new Date('2026-12-17T00:00:00Z');
const days = 1000;
for (let i=0;i<days;i++,clock.setUTCDate(clock.getUTCDate()+1)) {
  const code = id => dailyCode(id,clock);
  for (const id of ids) assert.match(code(id),/^[A-HJ-NP-Z2-9]{6}$/);
  let room = defense.createGame({code:code('grow-room-defense')},ipm);
  for(let turn=0;turn<12;turn++) {
    const {threatId,laneId} = room.lastSpawn;
    const {toolId} = defense.bestToolsForThreat(threatId,ipm).find(c=>c.quality==='strong');
    room=defense.applyAction(room,{laneId,toolId},ipm);
  }
  assert.equal(room.status,'won');
  assert.equal(room.totalDamage,0);
  let line = hustle.createShift({code:code('harvest-hustle')},shift);
  for (let step=0;step<75 && line.status==='playing';step++) {
    const batch=line.queue[0];
    line=hustle.applyStation(line,{instanceId:batch.instanceId,stationId:hustle.expectedStationId(batch,shift)},shift);
  }
  assert.equal(line.status,'complete');
  assert(line.completed>=3);
  let spin = wheel.createWheel({code:code('spin-the-strain')},wheels);
  const labels=new Set();
  for(let n=0;n<18;n++) {
    spin=wheel.spinWheel(spin,wheels);
    labels.add(spin.lastResult.label);
  }
  assert.equal(labels.size,18);
}
const node = () => ({style:{},append(){},after(){},setAttribute(){}});
globalThis.document={getElementById:node,createElement:node,createTextNode:node};
const data = new Map();
globalThis.localStorage={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
const update = createMission('case','Solve','case','points',true);
update('AAA234',false,0);
assert.equal(data.size,0);
update('AAA234',true,6);
update(dailyCode('case'),true,8);
assert.deepEqual(JSON.parse(data.get('dtf-arcade-v1:case')),{best:6,daily:dailyCode('case')});
delete globalThis.localStorage;
createMission('private','Finish',null,'points')(null,true,30);
console.log('24 guides, 10 bundles, Seed Man data, local records, '+days+' daily codes × 3 completed simulations passed.');
