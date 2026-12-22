import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const path = process.argv[2] || 'scripts/rebuild-wordpress-learning-experience-v3.mjs';
const source = readFileSync(path, 'utf8');
const start = source.indexOf('function buildHome()');
const end = source.indexOf('function buildLearn(', start);
assert.ok(start >= 0 && end > start);
const renderer = source.slice(start, end);
const topicById = Object.fromEntries(['plant-biology', 'environment-vpd', 'nutrition-media'].map(id => [id, {id, title:id, summary:'Fixture topic', route:'/fixture/'+id+'/'}]));
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
const btn = (href,label) => '<a href="'+esc(href)+'">'+esc(label)+'</a>';
const img = (_,alt) => '<img src="fixture.png" alt="'+esc(alt)+'">';
const releaseCard = ({name,href}) => '<article class="release">'+btn(href,name)+'</article>';
// Exercise the actual Home template with isolated data and no publisher/network execution.
const html = new Function('css','topicById','topicImages','fallbackHero','releaseImages','btn','img','esc','textLink','releaseCard',renderer+'\nreturn buildHome();')('',topicById,{},null,{},btn,img,esc,btn,releaseCard);
const navigation = html.match(/<nav class="home-task-nav"[^>]*>([\s\S]*?)<\/nav>/);
assert.ok(navigation, 'Home has a task navigation landmark');
const links = value => Array.from(value.matchAll(/href="([^"]+)"/g), match=>match[1]);
assert.deepEqual(links(navigation[1]), ['/learn/','/courses/','/tools/','/seeds/','/games/','/community/']);
assert.ok(html.indexOf(navigation[0]) < html.indexOf('<div class="hero-media">'));
assert.equal((html.match(/<details class="home-disclosure">/g)||[]).length,2);
assert.equal((html.match(/<\/details>/g)||[]).length,2);
assert.equal((html.match(/<summary>/g)||[]).length,2);
assert.ok(!/<details\b[^>]*\bopen\b/.test(html));
for (const route of ['/learn/','/courses/','/tools/','/seeds/','/games/','/community/','/gallery/','/thc-grow-doc/','/growlens/','/seeds/blue-mango/','/seeds/blue-bubblegum/']) {
  const outside = html.replace(/<details\b[\s\S]*?<\/details>/g,'');
  assert.ok(links(outside).includes(route), 'Missing immediately available destination: '+route);
}
for (const topic of Object.values(topicById)) assert.ok(links(html).includes(topic.route), 'Missing featured topic: '+topic.route);
assert.equal((html.match(/<article class="release">/g)||[]).length,3);
assert.match(html,/role="status">Seed sales temporarily on hold/);
assert.doesNotMatch(html,/href="\/(?:shop|cart|checkout|product)(?:\/|")/i);
assert.match(html,/data-dtf-layout="home-v3"/);
assert.match(html,/Genetics first\. Learn the plant behind the pack\./);
assert.match(source,/\.v3\[data-dtf-layout="home-v3"\] \.home-task-grid/);
console.log('Home owner usability fixture passed: '+path);
