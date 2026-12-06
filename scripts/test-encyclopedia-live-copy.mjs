import assert from 'node:assert/strict';
import { visibleLessonText, normalizeLessonCopy, canonicalContentDefects } from './lib/encyclopedia-live-copy.mjs';

const lesson={coreScience:[{text:'Temperature is 20 °C.'},'The ratio is R:FR.'],misconceptions:['A THC:CBD ratio proves identity: The ratio alone is insufficient.',{claim:'All instruments are exact',correction:'Measurements carry uncertainty.'}]};
const html='<main><p>Temperature is 20 &deg;C.</p><p>The ratio is R:<em>FR</em>.</p><p>A THC:CBD ratio proves identity</p><p>The ratio alone is insufficient.</p><p>All instruments are exact</p><p>Measurements carry uncertainty.</p></main>';
assert.equal(visibleLessonText('<p>A<em>B</em> C</p><p>D</p>'),'AB C D');
assert.equal(visibleLessonText('<script>hidden</script><!-- hidden --><style>hidden</style><template>hidden</template><p>Visible</p>'),'Visible');
assert.equal(visibleLessonText('x &amp;lt; y &lt; z'),'x &lt; y < z');
assert.equal(visibleLessonText('&#xB0; &#181; &#x1F600; &#x110000;'),'° µ 😀 &#x110000;');
assert.equal(visibleLessonText('one&nbsp;two&thinsp;three'),'one two three');
assert.equal(normalizeLessonCopy('A\u2014B\u00a0\u201cC\u201d'),'a-b "c"');
assert.deepEqual(canonicalContentDefects(lesson,visibleLessonText(html)),[]);
assert.deepEqual(canonicalContentDefects(lesson,visibleLessonText(html.replace('The ratio alone is insufficient.','Unrelated text.'))),['misconception-1-correction-missing']);
assert.deepEqual(canonicalContentDefects(lesson,visibleLessonText(html.replace('A THC:CBD ratio proves identity','Different claim'))),['misconception-1-claim-missing']);
assert.deepEqual(canonicalContentDefects({misconceptions:['Broken unpaired claim']},'Broken unpaired claim'),['misconception-1-invalid-pair']);
assert.deepEqual(canonicalContentDefects(lesson,visibleLessonText(html.replace('<p>Temperature is 20 &deg;C.</p>','<script>Temperature is 20 °C.</script>'))),['core-science-1-missing']);
console.log('11 live lesson copy comparison assertions passed');
