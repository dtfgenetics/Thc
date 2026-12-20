import assert from 'node:assert/strict';
import test from 'node:test';
import { renderLessonObjectives, renderLessonReferenceTable } from './academy-lesson-access.mjs';

test('objectives preserve authored text and order without creating an empty region', () => {
  assert.equal(renderLessonObjectives(undefined, 't1c', 't1c-panel'), '');
  assert.equal(renderLessonObjectives([], 't2c', 't2c-objectives'), '');
  assert.equal(
    renderLessonObjectives(['First < example', 'Second & third'], 't1c', 't1c-panel'),
    '<section class="t1c-section t1c-panel"><h2>Learning objectives</h2><ul><li>First &lt; example</li><li>Second &amp; third</li></ul></section>'
  );
});

test('both Technician templates can give keyboard users access to native table captions and scoped headers', () => {
  const block = { title: 'Evidence "matrix" & notes', caption: 'Use <measured> values.', columns: ['Row & sign', 'Evidence'], rows: [['A', 'B'], { label: 'C', detail: 'D' }] };
  for (const prefix of ['t1c', 't2c']) {
    assert.equal(
      renderLessonReferenceTable(block, prefix),
      `<section class="${prefix}-section"><h2>Evidence &quot;matrix&quot; &amp; notes</h2><div class="${prefix}-table" role="region" aria-label="Evidence &quot;matrix&quot; &amp; notes" tabindex="0"><table><caption>Use &lt;measured&gt; values.</caption><thead><tr><th scope="col">Row &amp; sign</th><th scope="col">Evidence</th></tr></thead><tbody><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></tbody></table></div></section>`
    );
  }
});

test('legacy header and unnamed tables render without adding a blank caption', () => {
  const html = renderLessonReferenceTable({ headers: ['Status'], rows: [['Open']] }, 't2c');
  assert.match(html, /aria-label="Reference table" tabindex="0"/);
  assert.match(html, /<th scope="col">Status<\/th>/);
  assert.doesNotMatch(html, /<caption>/);
});
