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
