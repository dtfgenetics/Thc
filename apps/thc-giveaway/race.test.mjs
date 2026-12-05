import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
const source=html.split('// Pure exhibition logic, independently extracted in the Node tests.')[1].split('// End pure exhibition logic.')[0];
const context=vm.createContext({});
vm.runInContext(source+';globalThis.api={parseRoster,makeRace,progressAt,standings}',context);
const {parseRoster,makeRace,progressAt,standings}=context.api;
test('rejects duplicates, empty roster, invalid selected recipient',()=>{assert.throws(()=>parseRoster('A\na'));assert.throws(()=>parseRoster('A'));assert.throws(()=>makeRace(['A','B'],'C'));assert.throws(()=>parseRoster(Array.from({length:31},(_,i)=>'D'+i).join('\n')));});
test('only selected recipient finishes first; all positions bounded',()=>{const names=Array.from({length:30},(_,i)=>'Duck '+i);for(const selected of names){const ducks=makeRace(names,selected);assert.equal(standings(ducks,1)[0].name,selected);assert.equal(progressAt(standings(ducks,1)[0],1),1);for(const d of ducks)for(let i=0;i<=100;i++){const p=progressAt(d,i/100);assert.ok(p>=0&&p<=1);if(i<100)assert.ok(p<1);}}});
test('discloses exhibition and does not offer prize entry',()=>{assert.match(html,/not a random prize drawing/);assert.match(html,/there are no public prize entries/);assert.doesNotMatch(html,/localStorage|fetch\(|<form\b/);});
test('canonical source and release mirror match',()=>{assert.equal(html,readFileSync(new URL('../../site/public-route-patch/giveaway/index.html',import.meta.url),'utf8'));});

test('arena retains event disclosure even in full-screen mode',()=>{
 const arena=html.split('<section class="panel race"')[1].split('</section>')[0];
 assert.match(arena,/Scripted gift reveal · preselected recipient/);
 assert.match(arena,/id="arenaRecipient"/);
 assert.match(html,/text\('arenaRecipient',recipient\)/);
 assert.match(arena,/id="autoCamera"/);
 assert.match(arena,/id="fullscreen"/);
});
test('full browser script parses',()=>{const js=html.split('<script>')[1].split('</script>')[0];assert.doesNotThrow(()=>new vm.Script(js));});
