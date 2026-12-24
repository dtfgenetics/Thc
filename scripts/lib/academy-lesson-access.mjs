// Accessible, script-free markup for public Technician I/II lesson publishers.
// Curriculum and assessment authorization remain the publishers' responsibility.
const escape = (value = '') => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');

export function renderLessonObjectives(objectives, prefix, panelClass) {
  if (!Array.isArray(objectives) || !objectives.length) return '';
  return `<section class="${prefix}-section ${panelClass}"><h2>Learning objectives</h2><ul>${objectives.map(objective => `<li>${escape(objective)}</li>`).join('')}</ul></section>`;
}

export function renderLessonReferenceTable(block, prefix) {
  const title = escape(block.title || 'Reference table');
  const headers = block.headers || block.columns || [];
  const rows = block.rows || [];
  const caption = block.caption ? `<caption>${escape(block.caption)}</caption>` : '';
  const head = headers.length ? `<thead><tr>${headers.map(header => `<th scope="col">${escape(header)}</th>`).join('')}</tr></thead>` : '';
  const body = rows.map(row => `<tr>${(Array.isArray(row) ? row : Object.values(row)).map(cell => `<td>${escape(cell)}</td>`).join('')}</tr>`).join('');
  return `<section class="${prefix}-section"><h2>${title}</h2><div class="${prefix}-table" role="region" aria-label="${title}" tabindex="0"><table>${caption}${head}<tbody>${body}</tbody></table></div></section>`;
}

// The last lesson leads to the released study check, never a restricted or graded final.
export function renderLessonNavigation(course, index, prefix, assessmentRoute) {
  const lessonUrl = number => `${course.route}lesson-${String(number).padStart(2, '0')}/`;
  const previous = index > 0
    ? `<a class="${prefix}-btn ${prefix}-lesson-previous" href="${escape(lessonUrl(index))}">← Previous lesson</a>`
    : '';
  let next = { url: lessonUrl(index + 2), label: 'Next lesson' };
  if (index === course.lessons.length - 1) {
    const study = course.assessments?.find(assessment => assessment.purpose === 'formative');
    const route = study ? assessmentRoute(course, study) : null;
    next = route
      ? { url: `${course.route}${route.slug}/`, label: route.label }
      : { url: course.route, label: 'Course overview' };
  }
  return `<nav class="${prefix}-nav ${prefix}-lesson-nav" aria-label="Lesson navigation"><span class="${prefix}-lesson-count">Lesson ${index + 1} of ${course.lessons.length}</span>${previous}<a class="${prefix}-btn ${prefix}-lesson-next" href="${escape(next.url)}">${escape(next.label)} →</a></nav>`;
}
