import fs from 'node:fs';
import vm from 'node:vm';
import { SITEWIDE_HEADER_HTML } from './lib/sitewide-header-template-v6.mjs';

const read = path => fs.readFileSync(path, 'utf8');
const responsive = read('site/wordpress/assets/responsive-layout-v1.css');
const ux = read('site/wordpress/assets/sitewide-ux-polish-v1.css');
const header = read('scripts/lib/sitewide-header-template-v6.mjs');
const footer = read('scripts/lib/sitewide-footer-template-v6.mjs');
const publicNav = JSON.parse(read('data/public-navigation.json'));
const siteNav = JSON.parse(read('data/site-navigation-v6.json'));
const siteRegistry = JSON.parse(read('data/site-registry.json'));

const failures = [];
const requireToken = (source, token, label) => {
  if (!source.includes(token)) failures.push(`${label}: missing ${token}`);
};

for (const token of [
  '--dtf-layout-max:1360px',
  '--dtf-reading-max:76ch',
  '--dtf-layout-gutter:clamp(14px,3vw,40px)',
  '--dtf-layout-touch:44px',
  '@media (min-width:701px) and (max-width:1120px)',
  '@media (max-width:700px)',
  '@media (max-width:420px)',
  'overflow-x:auto',
  'scroll-snap-type:x proximity',
  'prefers-reduced-motion:reduce',
]) requireToken(responsive, token, 'responsive system');

for (const token of [
  ':focus-visible',
  'min-height:44px',
  'scroll-padding-top:',
  '--dtf-ux-reading:72ch',
  '--dtf-ux-heading-leading:1.12',
  '.v3 .feature{min-height:0!important}',
  '.v3 .hero{padding-block:clamp(28px,7vw,48px)!important}',
  '--dtf-ux-max:var(--dtf-layout-max,1360px)',
  '--dtf-ux-section:var(--dtf-layout-section,clamp(56px,7vw,92px))',
  'text-wrap:balance',
  'body:has(.dc6) :where(.wp-block-post-title,.entry-title,.page-title)',
  'body:has(.dtf-courses) :where(.wp-block-post-title,.entry-title,.page-title)',
]) requireToken(ux, token, 'UX system');

for (const token of [
  'data-dtf-shell="header-v6"',
  'data-dtf-sitewide-header="canonical-five-v1"',
  'href="/tools/" data-dtf-nav-group="tools">Tools</a>',
  'aria-expanded="false"',
  'aria-controls="dtf-global-primary-nav"',
  "event.key==='Escape'",
  "if(window.innerWidth>1259)setOpen(false)",
  'SITEWIDE_MOBILE_POLISH_STYLE_TAG',
]) requireToken(header, token, 'header');

for (const token of [
  'data-dtf-shell="footer-v6"',
  'data-dtf-sitewide-footer="canonical-eight-v1"',
  'href="/tools/">Tools</a>',
]) requireToken(footer, token, 'footer');

const canonicalLabels = ['Home','THC Lab','Encyclopedia','Academy','Tools','Atlases','Games','Genetics','Community','Shop'];
for (const [label, nav] of [['public-navigation', publicNav.primaryNavigation], ['site-navigation-v6', siteNav.primaryNavigation], ['site-registry', siteRegistry.information_architecture?.canonical_primary_navigation]]) {
  const labels = (nav || []).map(item => item.label);
  if (JSON.stringify(labels) !== JSON.stringify(canonicalLabels)) failures.push(`${label}: canonical labels drifted: ${JSON.stringify(labels)}`);
}

const registryFamilies = siteRegistry.information_architecture?.route_families || [];
for (const required of canonicalLabels) {
  const route = ({ Home: '/', 'THC Lab': '/learn/', Encyclopedia: '/learn/encyclopedia/', Academy: '/courses/', Genetics: '/seeds/', Atlases: '/atlas/' })[required] || `/${required.toLowerCase()}/`;
  if (!registryFamilies.some(item => item.root === route)) failures.push(`site-registry: missing canonical route family ${route}`);
}

if (header.includes('>Diagnostic</a>') || footer.includes('>Diagnostic</a>')) {
  failures.push('canonical shell must label /tools/ as Tools, not Diagnostic');
}
if (header.includes('data-dtf-nav-group="diagnostic"')) {
  failures.push('canonical header still contains obsolete diagnostic nav-group');
}

// Execute the actual shared header runtime with a minimal DOM fixture.
const scriptMatch = header.match(/const SITEWIDE_HEADER_SCRIPT=String\.raw`([^\x60]*)`;/);
if (!scriptMatch) failures.push('Unable to locate shared header runtime');
else {
  const links = [
    ['/', 'home'], ['/learn/', 'thc-lab'], ['/learn/encyclopedia/', 'encyclopedia'], ['/courses/', 'academy'],
    ['/tools/', 'tools'], ['/atlas/', 'atlases'], ['/games/', 'games'], ['/seeds/', 'genetics'], ['/community/', 'community'],
  ];
  const cases = [
    ['/', '/'], ['/seeds/blue-mango/', '/seeds/'], ['/learn/search/', '/learn/'],
    ['/learn/encyclopedia/topic/', '/learn/encyclopedia/'], ['/learn/learning-hub/', '/courses/'],
    ['/learn/learning-hub/technician-i/lesson/', '/courses/'],
    ['/courses/', '/courses/'], ['/games/high-land/', '/games/'],
    ['/gallery/', '/community/'], ['/shop/', null], ['/cart/', null],
    ['/checkout/', null], ['/my-account/', null], ['/unknown/', null],
    ...publicNav.tools.filter(item => item.route && !/^\/(atlas|terpene-atlas|breeder-pedigree)\/$/.test(item.route)).map(item => [item.route, '/tools/']),
    ['/science-labs/', '/tools/'], ['/anatomy-explorer/', '/tools/'],
    ['/atlas/', '/atlas/'], ['/terpene-atlas/', '/atlas/'], ['/breeder-pedigree/', '/seeds/'],
    ['/learn/genetics-breeding/', '/seeds/'], ['/learn/start-here/', '/learn/'],
  ];
  for (const [pathname, expected] of cases) {
    const anchors = links.map(([href, group]) => {
      const attrs = new Map();
      return { href, attrs, dataset: { dtfNavGroup: group },
        getAttribute: key => key === 'href' ? href : attrs.get(key),
        setAttribute: (key, value) => attrs.set(key, value),
        removeAttribute: key => attrs.delete(key),
        classList: { toggle: (key, active) => attrs.set(key, active) },
      };
    });
    const document = { readyState: 'complete',
      querySelector: selector => selector === '[data-dtf-shell="header-v6"]'
        ? { querySelector: () => null, querySelectorAll: () => anchors } : null,
    };
    try {
      vm.runInNewContext(scriptMatch[1], { document, location: { pathname } }, { timeout: 1000 });
      const active = anchors.filter(anchor => anchor.attrs.get('is-active')).map(anchor => anchor.href);
      const current = anchors.filter(anchor => anchor.attrs.get('aria-current') === 'page').map(anchor => anchor.href);
      const target = expected ? [expected] : [];
      if (JSON.stringify(active) !== JSON.stringify(target) || JSON.stringify(current) !== JSON.stringify(target)) {
        failures.push(`Header route ${pathname}: expected ${JSON.stringify(target)}, active ${JSON.stringify(active)}, aria-current ${JSON.stringify(current)}`);
      }
    } catch (error) {
      failures.push(`Header runtime ${pathname}: ${error.message}`);
    }
  }
}

// A real disclosure runtime must retain usable navigation without JS and
// synchronize keyboard, pointer and responsive dismissal when JS initializes.
for (const token of [
  'grid-template-columns:minmax(0,1fr) auto auto!important',
  '.dtf-global-header:not([data-dtf-menu-ready]) .dtf-global-nav{display:grid!important}',
  '.dtf-global-header:not([data-dtf-menu-ready]) .dtf-global-menu{display:none!important}',
  'max-height:calc(100dvh - 110px);overflow-y:auto',
]) requireToken(header, token, 'mobile disclosure fallback');
if (header.includes('.dtf-global-actions__icons .dtf-global-icon:nth-child(2){display:none!important}')) failures.push('mobile header must retain the account utility');
if (scriptMatch) {
  try {
    const listeners = {};
    const attrs = new Map();
    const menuAttrs = new Map();
    const classes = new Set();
    let focused = false;
    const bind = prefix => (name, fn) => { listeners[prefix + ':' + name] = fn; };
    const inside = {};
    const outside = {};
    const menu = {dataset:{}, addEventListener:bind('menu'), setAttribute:(key,value)=>menuAttrs.set(key,value), focus:()=>{focused=true;}};
    const nav = {addEventListener:bind('nav'),classList:{contains:key=>classes.has(key),toggle:(key,on)=>on?classes.add(key):classes.delete(key)}};
    const shell = {querySelector:selector=>selector==='.dtf-global-menu'?menu:nav,querySelectorAll:()=>[],contains:node=>node===inside||node===menu||node===nav,addEventListener:bind('header'),setAttribute:(key,value)=>attrs.set(key,value)};
    const document = {readyState:'complete',querySelector:selector=>selector==='[data-dtf-shell="header-v6"]'?shell:null,addEventListener:bind('document')};
    const window = {innerWidth:390,addEventListener:bind('window')};
    const check = (condition,message)=>{if(!condition)failures.push(message);};
    const opened = ()=>classes.has('is-open')&&menuAttrs.get('aria-expanded')==='true';
    const closed = ()=>!classes.has('is-open')&&menuAttrs.get('aria-expanded')==='false';
    vm.runInNewContext(scriptMatch[1],{document,window,location:{pathname:'/learn/'}},{timeout:1000});
    check(attrs.get('data-dtf-menu-ready')==='true'&&closed(),'mobile menu initializes closed only after binding');
    listeners['menu:click']();
    check(opened(),'mobile menu opens with correct expanded state');
    listeners['document:click']({target:inside});
    check(opened(),'inside pointer click must not dismiss menu');
    listeners['document:keydown']({key:'Escape'});
    check(closed()&&focused,'Escape closes menu and restores button focus');
    listeners['menu:click']();
    listeners['document:click']({target:outside});
    check(closed(),'outside click dismisses menu');
    listeners['menu:click']();
    listeners['header:focusout']({relatedTarget:inside});
    check(opened(),'focus within header must not dismiss menu');
    listeners['header:focusout']({relatedTarget:outside});
    check(closed(),'focus leaving header dismisses menu');
    listeners['menu:click']();
    window.innerWidth=1280;
    listeners['window:resize']();
    check(closed(),'desktop resize clears mobile open state');
  } catch(error) { failures.push('mobile navigation runtime: '+error.message); }
}

for (const token of [
  '<details class="dtf-global-search">',
  '<summary class="dtf-global-search__toggle" aria-label="Search DTF Genetics">',
  '<form class="dtf-global-search__form" role="search" method="get" action="/">',
  '<label for="dtf-global-search-query">Search DTF Genetics</label>',
  'name="s" type="search" placeholder="Enter a search term" required maxlength="120"',
  '<button type="submit">Search</button>',
  '.dtf-global-search:not([open]) .dtf-global-search__panel{display:none!important}',
  'width:min(380px,100%)',
  'closeSearch(true)',
]) requireToken(header, token, 'site-wide search entry');
if (header.includes('href="/?s="')) failures.push('Search must request a real query, not navigate to an empty result list');
if (scriptMatch) {
  try {
    const listeners = {};
    const attrs = new Map();
    const classes = new Set();
    const bind = prefix => (name, fn) => {listeners[prefix + ':' + name] = fn;};
    let focused = false;
    const summary = {focus:()=>{focused=true;}};
    const input = {};
    const outside = {};
    const search = {tagName:'DETAILS',open:false,querySelector:()=>summary,addEventListener:bind('search'),contains:node=>node===search||node===summary||node===input};
    const menu = {dataset:{},addEventListener:bind('menu'),setAttribute:(k,v)=>attrs.set(k,v),focus:()=>{}};
    const nav = {addEventListener:bind('nav'),classList:{contains:key=>classes.has(key),toggle:(key,on)=>on?classes.add(key):classes.delete(key)}};
    const shell = {querySelector:selector=>selector==='.dtf-global-menu'?menu:selector==='.dtf-global-search'?search:nav,querySelectorAll:()=>[],contains:node=>node!==outside,addEventListener:bind('header'),setAttribute:()=>{}};
    const document = {readyState:'complete',querySelector:selector=>selector==='[data-dtf-shell="header-v6"]'?shell:null,addEventListener:bind('document')};
    const window = {innerWidth:390,addEventListener:bind('window')};
    vm.runInNewContext(scriptMatch[1],{document,window,location:{pathname:'/learn/'}},{timeout:1000});
    const check=(ok,label)=>{if(!ok)failures.push(label);};
    listeners['menu:click']();
    search.open=true;
    listeners['search:toggle']();
    check(!classes.has('is-open') && search.open,'Opening search closes the mobile menu');
    listeners['document:click']({target:input});
    check(search.open,'Clicking search input must not close search');
    listeners['document:keydown']({key:'Escape'});
    check(!search.open && focused,'Escape closes search and returns focus to summary');
    search.open=true;
    listeners['menu:click']();
    check(!search.open&&classes.has('is-open'),'Opening mobile menu closes search');
    search.open=true;
    listeners['search:toggle']();
    listeners['document:click']({target:outside});
    check(!search.open,'Outside click dismisses search');
    search.open=true;
    listeners['header:focusout']({relatedTarget:outside});
    check(!search.open,'Focus leaving header dismisses search');
  } catch(error) { failures.push('search disclosure runtime: '+error.message); }
}

// Test rendered native markup, not a hand-written substitute.
const navHtml = SITEWIDE_HEADER_HTML.match(/<nav id="dtf-global-primary-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1] || '';
const expectedGroups = {
  'THC Lab': ['/learn/start-here/', '/learn/infographics/', '/learn/search/'],
  Academy: ['/learn/learning-hub/cultivation-technician-i/', '/learn/learning-hub/cultivation-technician-ii/', '/courses/#credentials'],
  Tools: ['/tools/#choose-tool', '/tools/#measure', '/tools/#diagnose', '/tools/#learn'],
  Atlases: ['/atlas/', '/terpene-atlas/'],
  Genetics: ['/seeds/', '/breeder-pedigree/', '/learn/genetics-breeding/'],
  Community: ['/gallery/', '/contact/'],
};
const groupMarkup = [...navHtml.matchAll(/<details class="dtf-global-nav-disclosure"><summary aria-label="More ([^"]+) destinations">[\s\S]*?<\/summary><div class="dtf-global-nav-panel">([\s\S]*?)<\/div><\/details>/g)];
if (JSON.stringify(groupMarkup.map(match=>match[1]))!==JSON.stringify(Object.keys(expectedGroups))) failures.push('Native category disclosures missing or reordered');
for (const [,label,panel] of groupMarkup) {
  const childRoutes = [...panel.matchAll(/<a href="([^"]+)" data-dtf-nav-secondary="true">[^<]+<\/a>/g)].map(match=>match[1]);
  if (JSON.stringify(childRoutes)!==JSON.stringify(expectedGroups[label])) failures.push('Incorrect dropdown destinations: '+label);
}
// Remove disclosure elements by index scanning, not regex tag
// stripping (js/bad-tag-filter incomplete-sanitization pattern).
const stripDetails = markup => {
  const lower = markup.toLowerCase();
  let out = '', cursor = 0;
  for (;;) {
    const open = lower.indexOf('<details', cursor);
    if (open === -1) { out += markup.slice(cursor); break; }
    out += markup.slice(cursor, open);
    let depth = 1, scan = open + 8;
    while (depth > 0) {
      const nextOpen = lower.indexOf('<details', scan);
      const nextClose = lower.indexOf('</details', scan);
      if (nextClose === -1) { scan = markup.length; break; }
      if (nextOpen !== -1 && nextOpen < nextClose) { depth += 1; scan = nextOpen + 8; }
      else { depth -= 1; scan = nextClose + 9; }
    }
    const closeEnd = markup.indexOf('>', scan);
    cursor = closeEnd === -1 ? markup.length : closeEnd + 1;
  }
  return out;
};
const topLevel = stripDetails(navHtml);
const primaryLinks = [...topLevel.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(match=>[match[1],match[2]]);
if (JSON.stringify(primaryLinks)!==JSON.stringify([['/','Home'],['/learn/','THC Lab'],['/learn/encyclopedia/','Encyclopedia'],['/courses/','Academy'],['/tools/','Tools'],['/atlas/','Atlases'],['/games/','Games'],['/seeds/','Genetics'],['/community/','Community']])) failures.push('Direct public navigation changed or commerce became visible');
if (/<(?:a|details|summary)\b[^>]*\brole="(?:menu|menuitem|menubar)"/.test(navHtml)) failures.push('Site navigation must use ordinary links and native disclosures, not application menu roles');
for (const token of [
  '.dtf-global-header .dtf-global-nav-disclosure:not([open])>.dtf-global-nav-panel{display:none!important}',
  '.dtf-global-header .dtf-global-nav,.dtf-global-header .dtf-global-nav.is-open{grid-template-columns:minmax(0,1fr)!important',
  'height:44px!important',
  '.dtf-global-header .dtf-global-nav :is(a,summary):focus-visible',
]) requireToken(header, token, 'category disclosures');

// Exercise the actual header script in both menu and disclosure modes.
if (scriptMatch) {
  try {
    const listeners = {};
    const classes = new Set();
    const bind = prefix => (name, fn) => { listeners[prefix+':'+name]=fn; };
    let focused = '';
    const makeGroup = name => {
      const summary = {focus:()=>{focused=name;}};
      const child = {};
      const group = {tagName:'DETAILS',open:false,summary,child,querySelector:()=>summary,addEventListener:bind(name),contains:node=>[group,summary,child].includes(node)};
      return group;
    };
    const learn=makeGroup('Learn'), courses=makeGroup('Courses'), tools=makeGroup('Tools'), community=makeGroup('Community'), search=makeGroup('Search');
    const disclosures=[learn,courses,tools,community];
    const outside={};
    const menu={dataset:{},addEventListener:bind('menu'),setAttribute:()=>{},focus:()=>{focused='Menu';}};
    const nav={addEventListener:bind('nav'),classList:{contains:key=>classes.has(key),toggle:(key,on)=>on?classes.add(key):classes.delete(key)}};
    const secondary={dataset:{dtfNavSecondary:'true'},getAttribute:()=>{throw new Error('Secondary links must not enter primary active-route matching');}};
    const shell={querySelector:selector=>selector==='.dtf-global-menu'?menu:selector==='.dtf-global-search'?search:nav,querySelectorAll:selector=>selector==='.dtf-global-nav-disclosure'?disclosures:[secondary],contains:node=>node!==outside,addEventListener:bind('header'),setAttribute:()=>{}};
    const document={readyState:'complete',querySelector:selector=>selector==='[data-dtf-shell="header-v6"]'?shell:null,addEventListener:bind('document')};
    const window={innerWidth:390,addEventListener:bind('window')};
    const check=(ok,label)=>{if(!ok)failures.push('category disclosure: '+label);};
    vm.runInNewContext(scriptMatch[1],{document,window,location:{pathname:'/learn/encyclopedia/'}},{timeout:1000});
    const open=(group,name)=>{group.open=true;listeners[name+':toggle']();};
    const escape=()=>listeners['document:keydown']({key:'Escape'});
    listeners['menu:click']();
    open(learn,'Learn');
    check(learn.open&&classes.has('is-open'),'mobile category stays within the open menu');
    listeners['document:click']({target:learn.child});
    check(learn.open,'interaction inside a disclosure does not dismiss it');
    // Pointer focus precedes activation. Closing an in-flow mobile panel here
    // would move the next summary out from under the pointer before click.
    listeners['document:pointerdown']();
    listeners['header:focusout']({relatedTarget:courses.summary});
    check(learn.open,'pointer focus must not reflow the menu before activation');
    listeners['document:click']({target:courses.summary});
    check(!learn.open,'completed pointer click closes the previous dropdown');
    open(courses,'Courses');
    check(courses.open&&!learn.open,'opening a peer closes previous disclosure');
    escape();
    check(!courses.open&&focused==='Courses'&&classes.has('is-open'),'first Escape returns focus to category, not menu');
    escape();
    check(!classes.has('is-open')&&focused==='Menu','second Escape closes mobile menu and restores menu focus');
    window.innerWidth=1280;
    open(tools,'Tools');
    listeners['header:focusout']({relatedTarget:tools.child});
    check(tools.open,'focus inside disclosure keeps it open');
    listeners['header:focusout']({relatedTarget:community.summary});
    check(!tools.open,'focus leaving disclosure dismisses it');
    open(community,'Community');
    listeners['document:click']({target:outside});
    check(!community.open,'outside pointer click dismisses desktop dropdown');
    window.innerWidth=390;
    listeners['menu:click']();
    open(learn,'Learn');
    listeners['Search:click']({target:{closest:()=>search.summary}});
    check(!classes.has('is-open')&&!learn.open,'search activation closes mobile navigation before native toggle');
    open(search,'Search');
    check(search.open&&!learn.open,'opening search closes navigation disclosure');
    open(tools,'Tools');
    check(tools.open&&!search.open,'opening navigation disclosure closes search');
    listeners['nav:click']({target:{closest:()=>({})}});
    check(!tools.open,'selecting a link closes its disclosure');
    open(community,'Community');
    window.innerWidth=1280;
    listeners['window:resize']();
    check(!community.open,'desktop resize clears stale disclosure');
  } catch(error) { failures.push('category disclosure runtime: '+error.message); }
}

if (failures.length) {
  console.error('Shared UI production standard verification failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(JSON.stringify({
  ok: true,
  shell: 'header-v6/footer-v6',
  navigation: canonicalLabels,
  responsiveStates: ['desktop','tablet','mobile','narrow-mobile'],
  enforced: [
    'shared container system',
    'minimum touch targets',
    'responsive tables/rails',
    'focus visibility',
    'reduced motion',
    'canonical Tools hub navigation',
    'native category dropdowns, unchanged primary destinations and disclosure interaction state',
  ],
}, null, 2));
