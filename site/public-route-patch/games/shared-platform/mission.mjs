// Client-only personal records. Never an authority for competitive scores.
export function dailyCode(id, date = new Date()) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let seed = 2166136261;
  for (const c of id + date.toISOString().slice(0,10)) seed = Math.imul(seed ^ c.charCodeAt(0),16777619);
  return Array.from({length:6}, () => {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    return alphabet[Math.floor(seed / 4294967296 * alphabet.length)];
  }).join('');
}

export function createMission(id, goal, param, unit, lower = false) {
  const anchor = document.getElementById('load-status');
  if (!anchor) return () => {};
  const key = 'dtf-arcade-v1:'+id;
  const panel = document.createElement('aside');
  panel.setAttribute('aria-label','Personal challenge');
  panel.className = 'arcade-mission';
  panel.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;max-width:100%;box-sizing:border-box;margin:12px 0;padding:10px 14px;background:#0c201f;border:1px solid #376354;border-radius:14px;color:#e9fff4;font:500 14px/1.45 system-ui;text-transform:none;letter-spacing:normal;text-align:left';
  const copy = document.createElement('div');
  copy.style.flex = '1 1 170px';
  const heading = document.createElement('strong');
  heading.style.cssText = 'display:block;color:#f7cc74;font:700 11px/1.6 system-ui;letter-spacing:1.5px';
  const status = document.createElement('span');
  status.setAttribute('role','status');
  status.style.display = 'block';
  copy.append(heading,document.createTextNode(goal),status);
  panel.append(copy);
  const code = dailyCode(id);
  if (param) {
    const link = document.createElement('a');
    link.href = '?'+param+'='+code;
    link.textContent = 'Daily · '+code;
    link.title = 'Start today’s shared challenge. Replaces this run. Refreshes at midnight UTC.';
    link.style.cssText = 'display:inline-flex;align-items:center;min-height:44px;padding:0 12px;background:#bdf6d4;color:#102a20;border-radius:9px;font-weight:700;text-decoration:underline';
    panel.append(link);
  }
  anchor.after(panel);
  let record = null;
  let persistent = true;
  try {
    const item = JSON.parse(localStorage.getItem(key));
    if (Number.isFinite(item?.best)) record = item;
  } catch { persistent = false; }
  return function update(current, done, score) {
    const daily = param && current === code && dailyCode(id) === code;
    const improved = done && Number.isFinite(score) && (!record || (lower ? score < record.best : score > record.best));
    if (improved || (done && Number.isFinite(score) && daily && record?.daily !== code)) {
      record = {best: improved ? score : record?.best, daily: daily ? code : record?.daily};
      try { localStorage.setItem(key,JSON.stringify(record)); } catch { persistent = false; }
    }
    const label = done ? '✓ CHALLENGE CLEARED' : daily ? 'DAILY CHALLENGE' : 'PERSONAL CHALLENGE';
    const summary = [record ? 'Best '+record.best+' '+unit : '',record?.daily === code ? 'Daily cleared' : '',!persistent ? 'Session only' : ''].filter(Boolean).join(' · ');
    if (heading.textContent !== label) heading.textContent = label;
    if (status.textContent !== summary) status.textContent = summary;
    panel.style.borderColor = done ? '#e6bb61' : '#376354';
  };
}
