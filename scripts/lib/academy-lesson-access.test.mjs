import assert from 'node:assert/strict';
import test from 'node:test';
import { renderLessonObjectives, renderLessonReferenceTable, renderLessonNavigation } from './academy-lesson-access.mjs';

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

test('lesson navigation progresses in order, with no Previous link on the first lesson', () => {
  const course = { route: '/courses/sample/', lessons: Array(12) };
  const noAssessmentRoute = () => assert.fail('Earlier lessons should not consult assessment routes');
  assert.match(renderLessonNavigation(course, 0, 't1c', noAssessmentRoute), /href="\/courses\/sample\/lesson-02\/">Next lesson/);
  assert.doesNotMatch(renderLessonNavigation(course, 0, 't1c', noAssessmentRoute), /Previous lesson/);
  const later = renderLessonNavigation(course, 9, 't2c', noAssessmentRoute);
  assert.match(later, /href="\/courses\/sample\/lesson-09\/">← Previous lesson/);
  assert.match(later, /href="\/courses\/sample\/lesson-11\/">Next lesson/);
  assert.match(later, /aria-label="Lesson navigation"/);
});

test('last lesson leads only to a released formative check or the course overview', () => {
  const formative = { purpose: 'formative' };
  const course = { route: '/courses/sample/', lessons: [1, 2], assessments: [{ purpose: 'credential' }, { purpose: 'summative' }, formative] };
  for (const [slug, label] of [['knowledge-check', 'Knowledge check'], ['readiness-check', 'Readiness check']]) {
    const html = renderLessonNavigation(course, 1, 't2c', (currentCourse, assessment) => {
      assert.equal(currentCourse, course);
      assert.equal(assessment, formative);
      return { slug, label };
    });
    assert.ok(html.includes(`href="/courses/sample/${slug}/">${label} →</a>`));
    assert.match(html, /href="\/courses\/sample\/lesson-01\/">← Previous lesson/);
    assert.doesNotMatch(html, /lesson-03|credential|summative/);
  }
  const overview = renderLessonNavigation({ ...course, assessments: course.assessments.slice(0, 2) }, 1, 't2c', () => assert.fail('No graded or restricted links'));
  assert.match(overview, /href="\/courses\/sample\/">Course overview →/);
});
