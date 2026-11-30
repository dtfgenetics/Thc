import test from 'node:test';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const file=name=>readFileSync(path.join(root,name),'utf8');
const html=file('index.html');
const deep=file('science-deep-dive.js');
const quantitative=file('quantitative-labs.js');
const evidence=JSON.parse(file('evidence.json'));
const es=t=>0.6108*Math.exp(17.27*t/(t+237.3));
test('all ten labs are declared and linked to a single navigation entrypoint',()=>{
const ids=['anatomy','rhizosphere','diagnostics','vpd','trichomes','lifecycle','genetics','lighting','transport','academy'];
for(const id of ids)assert.match(html,new RegExp('\\["'+id+'","'));
assert.match(html,/CustomEvent\('thc:lab-change'/);
assert.match(deep,/addEventListener\('thc:lab-change'/);
assert.match(quantitative,/addEventListener\('thc:lab-change'/);
assert.match(html,/science-deep-dive\.js/);
assert.match(html,/quantitative-labs\.js/);
});
test('no legacy competing navigation patch is retained',()=>{
assert.doesNotMatch(deep,/window\.show\s*=/);
assert.doesNotMatch(quantitative,/querySelectorAll\('#navigation button'\)/);
});
test('leaf VPD example and limiting cases',()=>{
const leafVpd=(air,rh,leaf)=>es(leaf)-es(air)*rh/100;
assert.ok(Math.abs(leafVpd(26,60,24)-0.96705358)<1e-6);
assert.ok(Math.abs(leafVpd(25,100,25))<1e-12);
assert.ok(leafVpd(26,100,20)<0); // dew/condensation risk
});
test('bounded sensor uncertainty encloses nominal leaf VPD for input tolerances',()=>{
const air=26,rh=60,offset=-2,t=0.5,h=3,k=1;
const lo=es(air-t+offset-k)-es(air+t)*Math.min(100,rh+h)/100;
const hi=es(air+t+offset+k)-es(air-t)*Math.max(0,rh-h)/100;
const nominal=es(air+offset)-es(air)*rh/100;
assert.ok(lo<nominal&&nominal<hi);
});
test('daily light integral and allele frequencies',()=>{
assert.equal(500*12*3600/1e6,21.6);
for(const [p,q] of [[.5,.5],[0,0],[1,1],[.35,.8]]){
const aa=p*q,hetero=p*(1-q)+(1-p)*q,recessive=(1-p)*(1-q);
assert.ok(Math.abs(aa+hetero+recessive-1)<1e-12);
}
});
test('differential diagnosis exercise is wired and avoids pseudo-probabilities',()=>{
const script=file('diagnostic-lab.js');
assert.ok(html.includes('diagnostic-lab.js'));
assert.match(script,/thc:lab-change/);
assert.match(script,/Matching teaching cues|matching teaching cues/i);
assert.match(script,/not statistical probabilities/);
assert.match(script,/Verification:/);
assert.match(script,/aria-pressed/);
});
test('evidence registry includes explicit uncertainty boundaries',()=>{
assert.ok(evidence.sources.length>=3);
assert.ok(evidence.editorialRules.some(x=>/rhizophagy/i.test(x)));
assert.ok(evidence.editorialRules.some(x=>/certification/i.test(x)));
});

test('PPFD survey must reject missing samples instead of silently treating them as zero',()=>{
assert.match(quantitative,/x\.value\.trim\(\)===''\?NaN:Number\(x\.value\)/);
assert.match(quantitative,/blank readings are not zero/);
for(const raw of ['', ' ', '500']){
const parsed=raw.trim()===''?NaN:Number(raw);
assert.equal(Number.isFinite(parsed),raw==='500');
}
});

test('anatomy learning module links to the published canonical interactive explorer',()=>{
assert.match(html,/\["anatomy","Plant anatomy"[^\n]*"\/atlas\/anatomy-explorer\/"/);
assert.match(html,/\/atlas\/anatomy-explorer\//);
});

test('quantitative lab dispatch rejects uncontrolled module method names',()=>{
  assert.doesNotMatch(quantitative,/modules\s*\[\s*id\s*\]\s*\(/);
  for(const id of ['vpd','lighting','genetics']) {
    assert.match(quantitative,new RegExp("case '"+id+"': render=modules\\."+id));
  }
  assert.match(quantitative,/default\s*:\s*return\s*;/);
  assert.match(quantitative,/render\(slot\)/);
});


test('quantitative results announce complete values and explicit PPFD units',()=>{
  for(const target of ['out','result']) {
    for(const [attribute,value] of [['role','status'],['aria-live','polite'],['aria-atomic','true']]) {
      assert.ok(quantitative.includes(target+".setAttribute('"+attribute+"','"+value+"')"));
    }
  }
  assert.ok(quantitative.includes("fmt(Math.min(...a),1)+' µmol m⁻² s⁻¹"));
  assert.ok(quantitative.includes("fmt(Math.max(...a),1)+' µmol m⁻² s⁻¹"));
});


test('VPD chart covers signed extremes without clipping',()=>{
  assert.match(html,/const lower=Math.min\(0,Math.floor\(atHumidity\(100\)\)\),upper=Math.max\(1,Math.ceil\(atHumidity\(20\)\)\)/);
  assert.match(html,/my=yFor\(v\)/);
  assert.doesNotMatch(html,/Math.max\(-.5,Math.min\(4,/);
  for(let air=10;air<=40;air+=.5)for(let offset=-6;offset<=6;offset+=.5){
    const at=rh=>es(air+offset)-es(air)*rh/100;
    const lower=Math.min(0,Math.floor(at(100))),upper=Math.max(1,Math.ceil(at(20)));
    const y=v=>224-(v-lower)/(upper-lower)*189;
    for(const rh of [20,60,100])assert.ok(y(at(rh))>=35-1e-9&&y(at(rh))<=224+1e-9);
  }
});

test('lighting lab executes fractional, blank and zero readings',()=>{
  const nodes=[];
  function element(tag){
    const e={tag,children:[],dataset:{},value:'',textContent:'',listeners:{},
      append(x){this.children.push(x)},setAttribute(){},
      addEventListener(name,fn){this.listeners[name]=fn},
      querySelector(){return null}};
    nodes.push(e);return e;
  }
  const area=element('div');
  runInNewContext(quantitative,{
    document:{createElement:element,getElementById:id=>id==='interactive'?area:null},
    window:{addEventListener(){}},location:{hash:'#lighting'}
  });
  const inputs=nodes.filter(x=>x.tag==='input');
  const result=nodes.find(x=>x.className==='metricbox');
  assert.equal(inputs.length,5);
  for(const input of inputs){assert.equal(input.step,'any');input.value='100.5'}
  inputs[0].listeners.input();
  assert.match(result.textContent,/Mean 100\.5.*minimum 100\.5.*maximum 100\.5.*CV 0\.0%/);
  inputs[0].value='';inputs[0].listeners.input();
  assert.match(result.textContent,/blank readings are not zero/);
  for(const input of inputs)input.value='0';
  inputs[0].listeners.input();
  assert.match(result.textContent,/undefined at zero mean/);
});
test('VPD uncertainty wording accurately describes conservative outer bounds',()=>{
  assert.match(quantitative,/not necessarily attainable endpoints/);
  assert.match(quantitative,/No probability distribution is assumed/);
  assert.match(quantitative,/Conservative bounds:/);
});
