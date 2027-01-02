import fs from 'node:fs';
import path from 'node:path';
import { assertPublicHeaderNavigation, PUBLIC_HEADER_NAV } from './lib/wordpress-shared-shell-reconcile.mjs';
import { getWordPressSitewideHeaderBlock } from './lib/sitewide-header-template-v6.mjs';

const root = process.cwd();
const nav = JSON.parse(fs.readFileSync(path.join(root, 'data/public-navigation.json'), 'utf8'));
const shell = JSON.parse(fs.readFileSync(path.join(root, 'data/site-navigation-v6.json'), 'utf8'));
const apps = JSON.parse(fs.readFileSync(path.join(root, 'site/deployment/public-apps.json'), 'utf8'));
const overlay = JSON.parse(fs.readFileSync(path.join(root, 'site/deployment/dtf420-static-overlay.json'), 'utf8'));
const hub = fs.readFileSync(path.join(root, 'site/public-route-patch/games/index.html'), 'utf8');
const projectsHub = fs.readFileSync(path.join(root, 'site/public-route-patch/projects/index.html'), 'utf8');
const headerV5 = fs.readFileSync(path.join(root, 'scripts/lib/sitewide-header-template.mjs'), 'utf8');
const headerV6 = fs.readFileSync(path.join(root, 'scripts/lib/sitewide-header-template-v6.mjs'), 'utf8');
const liveV6Verifier = fs.readFileSync(path.join(root, 'scripts/verify-sitewide-header-v6-live.mjs'), 'utf8');
const liveSitewideAuditor = fs.readFileSync(path.join(root, 'scripts/audit-sitewide-header-live.mjs'), 'utf8');
const wordpressHeaderPublisher = fs.readFileSync(path.join(root, '.github/workflows/sitewide-header-v4-production.yml'), 'utf8');
const suiteHubNormalizer = fs.readFileSync(path.join(root, 'scripts/normalize-public-suite-hub-shells.mjs'), 'utf8');
const suiteResourcePackager = fs.readFileSync(path.join(root, 'scripts/package-public-suite-wordpress-resource-aware.py'), 'utf8');
const wordpressNavigationRepair = fs.readFileSync(path.join(root, 'scripts/repair-wordpress-presentation-rest.mjs'), 'utf8');

const deployableShellFiles = [
  'site/public-route-patch/projects/index.html',
  'site/public-route-patch/tools/index.html',
  'site/public-route-patch/games/index.html',
  'site/public-route-patch/games/high-life/index.html',
  'site/public-route-patch/games/high-iq/index.html',
  'site/public-route-patch/games/grower-conversations/index.html',
  'site/public-route-patch/games/seed-man-platformer/index.html',
];

function primaryNavMarkup(html) {
  return html.match(/<nav\b[^>]*aria-label=["']Primary(?: navigation)?["'][^>]*>[\s\S]*?<\/nav>/i)?.[0] || '';
}
const errors = [];
const assert = (condition, message) => { if (!condition) errors.push(message); };

// All release paths use a single executable contract: seven direct public
// links, exact nested dropdowns, search, and the existing suspended-commerce hold.
for (const [name, source] of [
  ['V6 live verifier', liveV6Verifier], ['sitewide live auditor', liveSitewideAuditor],
  ['WordPress production publisher', wordpressHeaderPublisher],
  ['Public Suite normalizer', suiteHubNormalizer], ['Public Suite package gate', suiteResourcePackager],
]) {
  assert(source.includes('assertPublicHeaderNavigation('), name+' must invoke the canonical navigation and sales-hold contract');
}
try {
  const generated=getWordPressSitewideHeaderBlock();
  assert(JSON.stringify(assertPublicHeaderNavigation(generated))===JSON.stringify(PUBLIC_HEADER_NAV), 'Generated header must satisfy canonical public navigation');
  for (const bad of [
    generated.replace('</header>','<a href="/shop/">Shop</a></header>'),
    generated.replace('</header>','<a href="/my-account/">Account</a></header>'),
    generated.replace('</header>','<button aria-label="Cart">Cart</button></header>'),
    generated.replace('aria-label="Search DTF Genetics"','aria-label="Missing search"'),
  ]) {
    let rejected=false;
    try{assertPublicHeaderNavigation(bad);}catch{rejected=true;}
    assert(rejected,'Header contract must reject commerce controls and missing Search');
  }
} catch(error) { errors.push('Canonical header execution failed: '+error.message); }
assert(!wordpressNavigationRepair.includes("['Shop', '/shop/']"), 'WordPress presentation repair must not reinsert Shop in primary nav');
const canonicalPrimary = [
  { id: 'home', label: 'Home', route: '/' },
  { id: 'thc-lab', label: 'THC Lab', route: '/learn/' },
  { id: 'encyclopedia', label: 'Encyclopedia', route: '/learn/encyclopedia/' },
  { id: 'academy', label: 'Academy', route: '/courses/' },
  { id: 'diagnostic', label: 'Tools', route: '/tools/' },
  { id: 'atlases', label: 'Atlases', route: '/atlas/' },
  { id: 'games', label: 'Games', route: '/games/' },
  { id: 'genetics', label: 'Genetics', route: '/seeds/' },
  { id: 'community', label: 'Community', route: '/community/' },
  { id: 'shop', label: 'Shop', route: '/shop/' }
];

assert(shell.status === 'canonical', 'site-navigation-v6 must be marked canonical');
assert(shell.brandHome?.route === '/', 'DTF Genetics brand must remain the Home control');
assert(Array.isArray(shell.primaryNavigation), 'site-navigation-v6 primaryNavigation must be an array');
assert(shell.primaryNavigation.length === canonicalPrimary.length, `V6 primary navigation must contain exactly ${canonicalPrimary.length} canonical items`);

for (let index = 0; index < canonicalPrimary.length; index += 1) {
  const actual = shell.primaryNavigation[index];
  const expected = canonicalPrimary[index];
  assert(actual?.id === expected.id, `V6 primary navigation item ${index + 1} id must be '${expected.id}'`);
  assert(actual?.label === expected.label, `V6 primary navigation item ${index + 1} label must be '${expected.label}'`);
  assert(actual?.route === expected.route, `V6 primary navigation item ${index + 1} route must be '${expected.route}'`);
}

const primaryLabels = shell.primaryNavigation.map((item) => item.label);
for (const required of ['Home', 'THC Lab', 'Encyclopedia', 'Academy', 'Tools', 'Atlases', 'Games', 'Genetics', 'Community', 'Shop']) {
  assert(primaryLabels.includes(required), `required primary label '${required}' must appear in the V6 primary navigation`);
}
for (const obsolete of ['Diagnostic']) {
  assert(!primaryLabels.includes(obsolete), `retired primary label '${obsolete}' must not appear in the V6 primary navigation`);
}

for (const rel of deployableShellFiles) {
  const html = fs.readFileSync(path.join(root, rel), 'utf8');
  const primary = primaryNavMarkup(html);
  // /tools/ is a byte-for-byte dtfgenetics/Tools mirror. Its source nav is owned
  // by Tools; Public Suite packaging injects the canonical V6 header afterwards.
  if (rel === 'site/public-route-patch/tools/index.html') {
    if (primary) {
      const normalizedPrimary = primary.replaceAll("'", '"').replace(/\s+/g, ' ');
      assert(!normalizedPrimary.includes('href="/shop/"'), `${rel} must not expose Shop while seed sales are on hold`);
    }
    continue;
  }
  assert(Boolean(primary), `${rel} must expose a canonical primary navigation`);
  if (!primary) continue;

  const normalizedPrimary = primary.replaceAll("'", '"').replace(/\s+/g, ' ');
  let lastIndex = -1;
  for (const item of canonicalPrimary) {
    const hrefIndex = normalizedPrimary.indexOf(`href="${item.route}"`);
    if (item.route === '/shop/' && hrefIndex < 0) continue; // Sales hold permits Shop-free public navigation.
    assert(hrefIndex >= 0, `${rel} primary navigation is missing route ${item.route}`);
    if (hrefIndex < 0) continue;
    const linkTail = normalizedPrimary.slice(hrefIndex, hrefIndex + 220);
    assert(linkTail.includes(`>${item.label}</a>`), `${rel} primary navigation route ${item.route} must be labeled ${item.label}`);
    assert(hrefIndex > lastIndex, `${rel} primary navigation order must match the canonical nine-section sequence`);
    lastIndex = hrefIndex;
  }

  assert(!/>\s*Diagnostic\s*<\/a>/i.test(primary), `${rel} still exposes retired primary label Diagnostic`);
}

for (const [label, source] of [['v5 WordPress header', headerV5], ['v6 WordPress header', headerV6]]) {
  assert(source.includes('data-dtf-sitewide-header="canonical-five-v1"'), `${label} must retain the deployed compatibility marker while rendering the canonical nine-section header`);
  for (const item of canonicalPrimary) {
    if (item.route === '/shop/') continue;
    // The v5 template is retained only as the base style source for v6; its markup is not rendered.
    if (label === 'v5 WordPress header' && ['/learn/encyclopedia/', '/atlas/'].includes(item.route)) continue;
    assert(source.includes(`href="${item.route}"`), `${label} must include primary route ${item.route}`);
  }
  assert(!source.includes('href="/shop/" data-dtf-nav-group="shop"'), `${label} must not expose Shop during sales hold`);
  assert(!source.includes('href="/cart/" aria-label="Cart"'), `${label} must not expose Cart during sales hold`);
}
assert(headerV6.includes("if(group==='home')active=path==='/';"), 'v6 WordPress header must activate Home only at the root route');
assert(headerV6.includes("else if(group==='academy')active=/^\\/(courses|learn\\/learning-hub)\\//.test(path);"), 'v6 WordPress header must map Learning Hub course routes into Academy');
assert(headerV6.includes("else if(group==='community')active=/^\\/(community|gallery)\\//.test(path);"), 'v6 WordPress header must map Gallery into Community');
assert(headerV5.includes("if(group==='home')active=path==='/';"), 'v5 compatibility header must activate Home only at the root route');
assert(headerV5.includes("else if(group==='academy')active=/^\\/(courses|learn\\/learning-hub)\\//.test(path);"), 'v5 compatibility header must map Learning Hub course routes into Academy');

assert(shell.sectionOwnership?.courses?.includes('/courses/'), 'Courses must own /courses/');
assert(shell.sectionOwnership?.courses?.includes('/learn/learning-hub/'), 'Courses must own historical Learning Hub course URLs');
assert(shell.sectionOwnership?.diagnostic?.includes('/growlens/'), 'Tools must own GrowLens');
assert(shell.sectionOwnership?.diagnostic?.includes('/thc-grow-doc/'), 'Tools must own THC Grow Doc');
assert(shell.sectionOwnership?.shop?.includes('/cart/'), 'Shop must own Cart');
assert(shell.sectionOwnership?.shop?.includes('/my-account/'), 'Shop must own Account');

// Both navigation registries are authoritative and must agree on the eight-section primary row.
assert(JSON.stringify(nav.primaryNavigation) === JSON.stringify(shell.primaryNavigation), 'public-navigation and site-navigation-v6 primary navigation must match exactly');
assert(shell.brandHome?.route === '/', 'brand must remain the Home control');
assert((shell.secondaryNavigation || []).some((item) => item.route === '/courses/'), 'Courses must remain visible in secondary navigation');
assert((shell.secondaryNavigation || []).some((item) => item.route === '/community/'), 'Community must remain visible in secondary navigation');
assert(nav.learn?.route === '/learn/', 'Learn registry root must remain /learn/');
assert(nav.courses?.route === '/courses/', 'Courses registry root must remain /courses/');
assert(nav.diagnostic?.route === '/tools/', 'Tools registry data must remain owned by /tools/');
assert(!(nav.learn?.sections || []).some((item) => item.route === '/learn/academy/'), 'Legacy /learn/academy/ must not be promoted as the public Courses entry point');
const academyCompatibility = (overlay.legacyCompatibilityRoutes || []).find((item) => item.prefix === 'learn/academy');
assert(Boolean(academyCompatibility), 'Dtf420 overlay must classify /learn/academy/ as an explicit legacy compatibility route while it remains staged');
assert(academyCompatibility?.canonicalReplacement === '/courses/', 'Legacy /learn/academy/ must point to /courses/ as the canonical replacement');
assert(academyCompatibility?.structuredLearningReplacement === '/learn/learning-hub/', 'Legacy /learn/academy/ must point to Learning Hub for structured course content');
assert((overlay.wordpressOwnedRoutes || []).includes('/courses/'), 'Dtf420 overlay contract must preserve WordPress ownership of /courses/');
assert((nav.courses?.sections || []).some((item) => item.route === '/learn/learning-hub/'), 'Courses must expose the Learning Hub as its structured course tree');
assert((nav.diagnostic?.tools || []).some((item) => item.route === '/growlens/'), 'Tools registry must include GrowLens');
assert((nav.diagnostic?.tools || []).some((item) => item.route === '/thc-grow-doc/'), 'Tools registry must include THC Grow Doc');
for (const route of ['/atlas/', '/terpene-atlas/', '/ph-meter/', '/tds-meter/', '/vpd-chart/', '/ppfd-chart/']) {
  assert((nav.diagnostic?.tools || []).some((item) => item.route === route), `Tools registry must include reference route ${route}`);
}
const toolsHub = fs.readFileSync(path.join(root, 'site/public-route-patch/tools/index.html'), 'utf8');
for (const route of ['/atlas/', '/terpene-atlas/', '/ph-meter/', '/tds-meter/', '/vpd-chart/', '/ppfd-chart/']) {
  assert(toolsHub.includes(`href="${route}"`) || toolsHub.includes(`href='${route}'`), `Tools hub must link reference route ${route}`);
}
for (const rel of ['site/public-route-patch/ph-meter/index.html', 'site/public-route-patch/tds-meter/index.html', 'site/public-route-patch/vpd-chart/index.html', 'site/public-route-patch/ppfd-chart/index.html']) {
  assert(fs.existsSync(path.join(root, rel)), `${rel} must exist as a standalone reference page`);
}

const allInternal = [
  ...shell.primaryNavigation,
  ...(shell.secondaryNavigation || []),
  ...(shell.utilityNavigation || []),
  ...(nav.footerNavigation || []),
  ...(nav.homeQuickActions || []),
  ...(nav.learn?.sections || []),
  ...(nav.courses?.sections || []),
  ...(nav.diagnostic?.tools || []),
  ...(nav.tools || [])
].map((item) => item.route).filter(Boolean);

for (const route of allInternal) assert(route.startsWith('/') && route.endsWith('/'), `internal route must start and end with /: ${route}`);

const primaryIds = shell.primaryNavigation.map((item) => item.id);
assert(new Set(primaryIds).size === primaryIds.length, 'V6 primary navigation IDs must be unique');
const primaryRoutes = shell.primaryNavigation.map((item) => item.route);
assert(new Set(primaryRoutes).size === primaryRoutes.length, 'V6 primary navigation routes must be unique');

const appById = new Map(apps.apps.map((app) => [app.id, app]));
const publicGames = nav.games.filter((game) => game.public);
const privateGames = nav.games.filter((game) => !game.public);
const hubPlayableCount = hub.match(/<strong>(\d+)<\/strong><span>playable browser games<\/span>/i);
const hubLiveMultiplayerCount = hub.match(/<strong>(\d+)<\/strong><span>live multiplayer tables<\/span>/i);
const hubCandidateCount = hub.match(/<strong>(\d+)<\/strong><span>release\/runtime candidates<\/span>/i);
const publicMultiplayerGames = publicGames.filter((game) => game.status === 'multiplayer');
const releaseCandidates = privateGames.filter((game) => typeof game.candidateRoute === 'string' && game.candidateRoute.length > 0);

const projectsPublicCount = projectsHub.match(/<strong>(\d+)<\/strong><span>public browser games<\/span>/i);
const projectsMultiplayerCount = projectsHub.match(/<strong>(\d+)<\/strong><span>public multiplayer games<\/span>/i);
const projectsCandidateCount = projectsHub.match(/<strong>(\d+)<\/strong><span>release\/runtime candidates<\/span>/i);

assert(Boolean(hubPlayableCount), 'Game Hub must expose its playable-game count');
if (hubPlayableCount) {
  assert(Number(hubPlayableCount[1]) === publicGames.length, `Game Hub playable count ${hubPlayableCount[1]} does not match ${publicGames.length} public games`);
}
assert(Boolean(hubLiveMultiplayerCount), 'Game Hub must expose its live-multiplayer count');
if (hubLiveMultiplayerCount) {
  assert(Number(hubLiveMultiplayerCount[1]) === publicMultiplayerGames.length, `Game Hub live multiplayer count ${hubLiveMultiplayerCount[1]} does not match ${publicMultiplayerGames.length} public multiplayer games`);
}
assert(Boolean(hubCandidateCount), 'Game Hub must expose its release/runtime candidate count');
if (hubCandidateCount) {
  assert(Number(hubCandidateCount[1]) === releaseCandidates.length, `Game Hub candidate count ${hubCandidateCount[1]} does not match ${releaseCandidates.length} registered candidates`);
}

assert(Boolean(projectsPublicCount), 'Projects page must expose its public-game count');
if (projectsPublicCount) {
  assert(Number(projectsPublicCount[1]) === publicGames.length, `Projects public-game count ${projectsPublicCount[1]} does not match ${publicGames.length} public games`);
}
assert(Boolean(projectsMultiplayerCount), 'Projects page must expose its public-multiplayer count');
if (projectsMultiplayerCount) {
  assert(Number(projectsMultiplayerCount[1]) === publicMultiplayerGames.length, `Projects multiplayer count ${projectsMultiplayerCount[1]} does not match ${publicMultiplayerGames.length} public multiplayer games`);
}
assert(Boolean(projectsCandidateCount), 'Projects page must expose its release/runtime candidate count');
if (projectsCandidateCount) {
  assert(Number(projectsCandidateCount[1]) === releaseCandidates.length, `Projects candidate count ${projectsCandidateCount[1]} does not match ${releaseCandidates.length} registered candidates`);
}
for (const game of releaseCandidates) {
  assert(!projectsHub.includes(`href="${game.candidateRoute}"`) && !projectsHub.includes(`href='${game.candidateRoute}'`), `Projects page must not expose a Play link for non-public candidate ${game.id}`);
}

for (const game of publicGames) {
  assert(Boolean(game.route), `${game.id} is public but has no route`);
  const app = appById.get(game.id);
  assert(Boolean(app), `${game.id} is public but missing from site/deployment/public-apps.json`);
  if (app && game.route) assert(app.route === game.route, `${game.id} route mismatch: nav=${game.route} deployment=${app.route}`);
  if (game.route) assert(hub.includes(`href=\"${game.route}\"`) || hub.includes(`href='${game.route}'`), `${game.id} is public but Game Hub does not link ${game.route}`);
}

for (const game of privateGames) {
  assert(!game.route, `${game.id} is not public but still has a public route`);
  if (game.candidateRoute) {
    const app = appById.get(game.id);
    assert(game.status === 'development', `${game.id} has candidateRoute but is not marked development`);
    assert(app?.status === 'runtime-integration' || app?.status === 'release-candidate' || app?.status === 'ready-to-package', `${game.id} candidateRoute has unexpected deployment status ${app?.status || '<missing>'}`);
    assert(app?.route === game.candidateRoute, `${game.id} candidateRoute mismatch: nav=${game.candidateRoute} deployment=${app?.route || '<none>'}`);
    assert(!hub.includes(`href="${game.candidateRoute}"`) && !hub.includes(`href='${game.candidateRoute}'`), `${game.id} is not public but Game Hub still links candidate route ${game.candidateRoute}`);
  }
}

const validStatuses = new Set(nav.principles.statusLabels);
for (const game of nav.games) assert(validStatuses.has(game.status), `${game.id} has unknown status ${game.status}`);
for (const tool of nav.diagnostic?.tools || []) assert(validStatuses.has(tool.status), `${tool.id} has unknown status ${tool.status}`);

const expectedExternal = nav.external.find((item) => item.id === 'discord');
assert(expectedExternal?.url === 'https://discord.gg/xJbUeHFPMt', 'official Discord URL must remain canonical');

if (errors.length) {
  console.error(`Public navigation validation failed with ${errors.length} issue(s):`);
  for (const error of errors) console.error(` - ${error}`);
  process.exit(1);
}

console.log(`Public navigation validation passed: ${shell.primaryNavigation.length} canonical primary destinations, ${publicGames.length} public games, ${privateGames.length} development-only games.`);
