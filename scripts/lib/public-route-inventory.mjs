import fs from 'node:fs/promises';

// Registry-derived public-page scope. A packaged application is not necessarily
// released or advertised; never add a deployment-only route to the crawl.
const files = {
  nav: 'data/public-navigation.json',
  encyclopedia: 'site/public-route-patch/learn/encyclopedia/encyclopedia-index.json',
  search: 'site/public-route-patch/learn/search/search-index.json',
  deployment: 'site/deployment/public-apps.json',
};
const origin = 'https://dtfseeds.com';
const sourceRoot = new URL('../../', import.meta.url);
const excluded = /^\/(?:shop|cart|checkout|product(?:-category|-tag)?|my-account|account|wp-admin|wp-login\.php|wp-json)(?:\/|$)/i;

function canonicalRoute(raw, base = origin) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const u = new URL(raw, base);
    if (u.origin !== new URL(base).origin || u.search || u.hash ||
        u.username || u.password || !/^\/(?:[a-z0-9._~-]+\/)*[a-z0-9._~-]*\/?$/i.test(u.pathname)) return null;
    return u.pathname.replace(/\/+$/, '') || '/';
  } catch { return null; }
}
function requiredArray(value, label) {
  if (!Array.isArray(value) || !value.length) throw new Error('Missing or empty inventory source: '+label);
  return value;
}
// Collect identity only from a real opening <main> marker, not from head
// metadata, inline JS, or nested text in another attribute.
export function readEncyclopediaLessonIdentity(html) {
  const document=String(html).replace(/<!--[\s\S]*?(?:-->|$)|<(script|style|template|textarea)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,'');
  const ids=[];
  const tags=document.matchAll(/<main\b((?:"[^"]*"|'[^']*'|[^"'<>])*)>/gi);
  for (const [,attributes] of tags) {
    for (const [,name,dq,sq,unquoted] of attributes.matchAll(/(?:^|\s+)([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g)) {
      if (name.toLowerCase()==='data-thc-encyclopedia-id') ids.push(dq??sq??unquoted??'');
    }
  }
  return ids.length===1&&/^THC-ENC-\d{3}$/.test(ids[0])?ids[0]:null;
}

export function buildPublicRouteInventory({nav, encyclopedia, search, deployment}) {
  if (nav?.site !== origin || deployment?.site !== origin ||
      nav?.schemaVersion !== 2 || ![1, 4].includes(encyclopedia?.schemaVersion) ||
      ![2, 3].includes(search?.schemaVersion) || deployment?.schemaVersion !== 1) throw new Error('Unexpected public route inventory source schema/site');
  const routes = new Map();
  const intentionallyExcluded = new Map();
  const navTools = requiredArray(nav.tools,'tools');
  const navGames = requiredArray(nav.games,'games');
  const diagnosticTools = requiredArray(nav.diagnostic?.tools,'diagnostic.tools');
  const listings = [...navTools, ...navGames, ...diagnosticTools];
  const notPublic = new Set(listings.filter(item=>item.public!==true).map(item=>canonicalRoute(item.route)).filter(Boolean));
  function add(raw, source) {
    const route=canonicalRoute(raw);
    if (!route) throw new Error('Invalid inventory route in '+source+': '+String(raw));
    if (excluded.test(route) || notPublic.has(route)) {
      const reasons=intentionallyExcluded.get(route)||new Set();
      reasons.add(excluded.test(route)?'account/commerce outside anonymous page audit':'not marked public in navigation registry');
      intentionallyExcluded.set(route,reasons);
      return;
    }
    const sources=routes.get(route)||new Set();
    sources.add(source);
    routes.set(route,sources);
  }
  for (const field of ['primaryNavigation','utilityNavigation','footerNavigation','homeQuickActions']) {
    for (const item of requiredArray(nav[field],field)) {
      if (item.kind==='action' && !item.route) continue;
      add(item.route,'navigation:'+field);
    }
  }
  for (const field of ['learn','courses','diagnostic']) {
    add(nav[field]?.route,'navigation:'+field);
    if (field!=='diagnostic') for (const item of requiredArray(nav[field]?.sections,field+'.sections')) add(item.route,'navigation:'+field+'.sections');
  }
  for (const item of listings) {
    if (item.public===true) add(item.route,'navigation:public listing');
    else if (item.route) add(item.route,'navigation:nonpublic listing');
  }
  const lessons=requiredArray(encyclopedia.lessons,'encyclopedia.lessons');
  const topics=requiredArray(encyclopedia.topics,'encyclopedia.topics');
  const published=lessons.filter(lesson=>lesson.status==='published');
  const publishedRoutes=new Set(published.map(lesson=>canonicalRoute(lesson.route)));
  if (!published.length || publishedRoutes.size!==published.length) throw new Error('Published encyclopedia route count is empty or duplicated');
  const topicSlugs=new Set();
  for (const topic of topics) {
    if (typeof topic.slug!=='string'||!/^[a-z0-9-]+$/.test(topic.slug)||topicSlugs.has(topic.slug)) throw new Error('Invalid or duplicate encyclopedia topic slug');
    topicSlugs.add(topic.slug);
    const actual=published.filter(lesson=>lesson.topicSlug===topic.slug).length;
    if (actual!==topic.publishedCount) throw new Error('Published encyclopedia count mismatch for '+topic.slug);
    if (actual>0) add('/learn/encyclopedia/'+topic.slug,'encyclopedia:published topic');
  }
  const lessonIds=new Map();
  const seenLessonIds=new Set();
  for (const lesson of published) {
    if (!topicSlugs.has(lesson.topicSlug)||!/^\/learn\/encyclopedia\/[^/]+\/?$/.test(lesson.route||'')) throw new Error('Invalid published encyclopedia lesson route/topic');
    if (!/^THC-ENC-\d{3}$/.test(lesson.id||'')||seenLessonIds.has(lesson.id)) throw new Error('Invalid or duplicate published encyclopedia lesson ID');
    seenLessonIds.add(lesson.id);
    lessonIds.set(canonicalRoute(lesson.route),lesson.id);
    add(lesson.route,'encyclopedia:published lesson');
  }
  add('/learn/search/','education search:public index page');
  for (const item of requiredArray(search.documents,'search.documents')) {
    // The public search exposes these records; future restricted/nonpublic
    // statuses must not be treated as an authorization to audit new URLs.
    if (item.status!=='' && item.status!=='public-academic') continue;
    if (item.type==='Encyclopedia' && !publishedRoutes.has(canonicalRoute(item.route))) continue;
    add(item.route,'education search:public result');
  }
  const deploymentOnly=[];
  for (const app of requiredArray(deployment.apps,'deployment.apps')) {
    const route=canonicalRoute(app.route);
    if (route && !routes.has(route) && !intentionallyExcluded.has(route)) deploymentOnly.push({route,status:app.status||'unknown'});
  }
  return {
    sourceFiles:Object.values(files),
    expected:[...routes].sort(([a],[b])=>a.localeCompare(b)).map(([route,sources])=>({route,sources:[...sources].sort(),...(lessonIds.has(route)?{lessonId:lessonIds.get(route)}:{})})),
    excluded:[...intentionallyExcluded].sort(([a],[b])=>a.localeCompare(b)).map(([route,reasons])=>({route,reasons:[...reasons].sort()})),
    deploymentOnly:deploymentOnly.sort((a,b)=>a.route.localeCompare(b.route)),
    publishedLessonCount:published.length,
    publishedTopicCount:topics.filter(topic=>topic.publishedCount>0).length,
    scope:'advertised navigation and education index routes; excludes private, account/commerce and deployment-only routes; not exhaustive of unregistered pages'
  };
}

export async function loadPublicRouteInventory() {
  const inputs=Object.fromEntries(await Promise.all(Object.entries(files).map(async ([key,file])=>[key,JSON.parse(await fs.readFile(new URL(file,sourceRoot),'utf8'))])));
  return buildPublicRouteInventory(inputs);
}

export function reconcilePublicRouteInventory(inventory, health, base=origin) {
  const results=new Map();
  for (const row of Array.isArray(health?.results)?health.results:[]) {
    const route=canonicalRoute(row.route,base);
    if (route) {
      const rows=results.get(route)||[];
      rows.push(row);
      results.set(route,rows);
    }
  }
  const failedCandidates=new Set(
    [...(Array.isArray(health?.discoveryCoverage?.failedRoutes)?health.discoveryCoverage.failedRoutes:[]),
     ...(Array.isArray(health?.discoveryCoverage?.nonHtmlRoutes)?health.discoveryCoverage.nonHtmlRoutes:[])]
      .map(row=>canonicalRoute(row.url,base)).filter(Boolean));
  const expected=inventory.expected.map(entry=>{
    const rows=results.get(entry.route)||[];
    const lessonIdentityStatus=!entry.lessonId?'not-applicable':!rows.length?'not-checked':rows.some(row=>row.lessonIdentity&&row.lessonIdentity!==entry.lessonId)?'mismatch':rows.some(row=>!row.lessonIdentity)?'missing':'matched';
    const clean=(lessonIdentityStatus==='not-applicable'||lessonIdentityStatus==='matched') && !failedCandidates.has(entry.route) && rows.length>0 && rows.every(row=>Number.isInteger(row.status)&&row.status>=200&&row.status<300&&Array.isArray(row.findings)&&row.findings.length===0&&canonicalRoute(row.finalUrl,base)===entry.route);
    return {...entry,...(entry.lessonId?{lessonIdentityStatus,observedLessonIds:[...new Set(rows.map(row=>row.lessonIdentity).filter(Boolean))]}:{}),httpStatus:clean?'passed':rows.length||failedCandidates.has(entry.route)?'failed':'not-checked',renderedInteractionStatus:'not-verified'};
  });
  const counts={expected:expected.length,httpPassed:expected.filter(r=>r.httpStatus==='passed').length,httpFailed:expected.filter(r=>r.httpStatus==='failed').length,notChecked:expected.filter(r=>r.httpStatus==='not-checked').length,renderedVerified:0};
  return {...inventory,expected,counts,expectedHttpCoveragePassed:counts.expected>0&&counts.httpPassed===counts.expected,scope:inventory.scope+'; HTTP/asset evidence only, no rendered usability claim'};
}
