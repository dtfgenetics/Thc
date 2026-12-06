import fs from 'node:fs';
import path from 'node:path';

const root=process.cwd();
const encRoot=path.join(root,'content','encyclopedia');
const registryPath=path.join(encRoot,'downloads','registry.json');
const errors=[];
const warnings=[];

const readJson=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const arr=v=>Array.isArray(v)?v:[];

if(!fs.existsSync(registryPath)){
  console.error('Missing encyclopedia practical-resource registry.');
  process.exit(1);
}

const registry=readJson(registryPath);
if(!registry || !Array.isArray(registry.resources) || registry.resources.length===0){
  console.error('Practical-resource registry must contain a nonempty resources array.');
  process.exit(1);
}
if(registry.resources.some(resource=>!resource || typeof resource!=='object' || Array.isArray(resource))){
  console.error('Practical-resource registry entries must be objects.');
  process.exit(1);
}
const resources=registry.resources;
const byId=new Map();
const byPublicRoute=new Map();

for(const resource of resources){
  if(!resource.resourceId) errors.push('Resource is missing resourceId.');
  else if(byId.has(resource.resourceId)) errors.push(`Duplicate resourceId: ${resource.resourceId}`);
  else byId.set(resource.resourceId,resource);

  const validPath=typeof resource.path==='string' && resource.path.trim().length>0 && !path.isAbsolute(resource.path) && !resource.path.includes('\\') && path.resolve(root,resource.path).startsWith(path.resolve(encRoot,'downloads')+path.sep);
  if(!validPath) errors.push(`${resource.resourceId||'unknown'}: expected a relative path inside encyclopedia downloads.`);
  if(!arr(resource.lessonIds).length) errors.push(`${resource.resourceId||'unknown'} has no lessonIds.`);
  if(arr(resource.lessonIds).some(id=>typeof id!=='string' || !/^THC-ENC-\d{3,}$/.test(id))) errors.push(`${resource.resourceId}: invalid lesson ID.`);
  if(new Set(arr(resource.lessonIds)).size!==arr(resource.lessonIds).length) errors.push(`${resource.resourceId}: duplicate lessonIds.`);
  if(typeof resource.status!=='string' || !resource.status.trim()) errors.push(`${resource.resourceId}: resource status must be a nonempty string.`);
  if(typeof resource.publicationAuthorized!=='boolean') errors.push(`${resource.resourceId}: publicationAuthorized must be boolean.`);
  if(resource.publicationAuthorized===true && resource.status!=='approved') errors.push(`${resource.resourceId}: publicationAuthorized=true requires status=approved.`);
  if(resource.status==='approved' && resource.publicationAuthorized!==true) errors.push(`${resource.resourceId}: approved resource requires publicationAuthorized=true.`);
  if(resource.status==='approved' && (typeof resource.publicRoute!=='string' || !/^\/(?:[a-zA-Z0-9_-]+\/)+$/.test(resource.publicRoute))) errors.push(`${resource.resourceId}: approved resource requires a safe canonical publicRoute.`);
  if(resource.status==='approved' && typeof resource.publicRoute==='string'){
    const routeKey=resource.publicRoute.toLowerCase();
    if(byPublicRoute.has(routeKey)) errors.push(`${resource.resourceId}: duplicate publicRoute ${resource.publicRoute} (also ${byPublicRoute.get(routeKey)}).`);
    else byPublicRoute.set(routeKey,resource.resourceId);
  }
  if(resource.status!=='approved' && resource.publicRoute) errors.push(`${resource.resourceId}: draft resource must not advertise a publicRoute.`);
  if(validPath){
    const file=path.resolve(root,resource.path);
    if(!fs.existsSync(file)) errors.push(`${resource.resourceId}: missing file ${resource.path}`);
    else {
      let data;
      try {
        const downloads=path.join(fs.realpathSync(root),'content','encyclopedia','downloads');
        const resolved=fs.realpathSync(file);
        if(!resolved.startsWith(downloads+path.sep) || !fs.statSync(resolved).isFile()){
          errors.push(`${resource.resourceId}: resource must resolve to a regular file inside encyclopedia downloads.`);
          continue;
        }
        data=readJson(resolved);
      } catch(error) {
        errors.push(`${resource.resourceId}: unreadable resource JSON (${error.message}).`);
        continue;
      }
      if(!data || typeof data!=='object' || Array.isArray(data)){
        errors.push(`${resource.resourceId}: resource JSON must be an object.`);
        continue;
      }
      if(data.resourceId!==resource.resourceId) errors.push(`${resource.resourceId}: file resourceId mismatch.`);
      if(data.status!==resource.status) errors.push(`${resource.resourceId}: file status differs from registry.`);
      const expectedLessonIds=arr(resource.lessonIds);
      if(!Array.isArray(data.lessonIds) || data.lessonIds.length!==expectedLessonIds.length || new Set(data.lessonIds).size!==data.lessonIds.length || data.lessonIds.some(id=>typeof id!=='string' || !expectedLessonIds.includes(id))){
        errors.push(`${resource.resourceId}: file lessonIds differ from registry.`);
      }
      if(resource.publicationAuthorized===true && data.reviewControl?.publicationAuthorized!==true){
        errors.push(`${resource.resourceId}: registry authorization requires explicit file publication authorization.`);
      }
      if(data.reviewControl?.publicationAuthorized===true && resource.publicationAuthorized!==true){
        errors.push(`${resource.resourceId}: file is publication-authorized but registry is not.`);
      }
    }
  }
}

const scannedLessons=new Map();
function walk(dir){
  if(!fs.existsSync(dir)) return;
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    const file=path.join(dir,entry.name);
    if(entry.isDirectory()) walk(file);
    else if(entry.isFile() && /^thc-enc-\d+\.json$/i.test(entry.name)){
      let lesson;
      try { lesson=readJson(file); }
      catch(error) {
        errors.push(`${file}: unreadable lesson JSON (${error.message}).`);
        continue;
      }
      if(!lesson || typeof lesson!=='object' || Array.isArray(lesson)){
        errors.push(`${file}: lesson JSON must be an object.`);
        continue;
      }
      if(lesson.practicalResources!==undefined && !Array.isArray(lesson.practicalResources)){
        errors.push(`${lesson.id||file}: practicalResources must be an array.`);
      }
      scannedLessons.set(file,lesson);
      if(typeof lesson.route==='string'){
        const routeKey=lesson.route.toLowerCase().replace(/\/+$/,'')+'/';
        if(byPublicRoute.has(routeKey)) errors.push(`${byPublicRoute.get(routeKey)}: publicRoute collides with lesson route ${lesson.route} (${lesson.id}).`);
      }
      const seenLinks=new Set();
      for(const link of arr(lesson.practicalResources)){
        if(!link || typeof link!=='object' || Array.isArray(link)){
          errors.push(`${lesson.id}: practical resource link must be an object.`);
          continue;
        }
        if(seenLinks.has(link.resourceId)) errors.push(`${lesson.id}: duplicate practical resource link ${link.resourceId}.`);
        seenLinks.add(link.resourceId);
        if(!link.resourceId) errors.push(`${lesson.id}: practical resource is missing resourceId.`);
        else if(!byId.has(link.resourceId)) errors.push(`${lesson.id}: unknown practical resource ${link.resourceId}.`);
        else {
          const resource=byId.get(link.resourceId);
          if(link.path && link.path!==resource.path) errors.push(`${lesson.id}: ${link.resourceId} path differs from registry.`);
          if(!arr(resource.lessonIds).includes(lesson.id)) errors.push(`${lesson.id}: ${link.resourceId} does not list this lesson in registry lessonIds.`);
          if(link.status && link.status!==resource.status) errors.push(`${lesson.id}: ${link.resourceId} status differs from registry.`);
          // The publisher renders a lesson's approved publicRoute directly.
          // A lesson may not grant itself release authorization or substitute another URL.
          if(link.publicRoute!==undefined){
            if(resource.publicationAuthorized!==true || resource.status!=='approved' || link.status!=='approved'){
              errors.push(`${lesson.id}: ${link.resourceId} publicRoute requires approved registry and lesson authorization.`);
            }
            if(typeof link.publicRoute!=='string' || link.publicRoute!==resource.publicRoute){
              errors.push(`${lesson.id}: ${link.resourceId} publicRoute differs from registry.`);
            }
          }
        }
      }
    }
  }
}
walk(encRoot);

for(const resource of resources){
  for(const lessonId of arr(resource.lessonIds)){
    let found=false;
    const number=Number(String(lessonId).match(/\d+/)?.[0]||0);
    if(number>0){
      const volume=String(Math.ceil(number/20)).padStart(2,'0');
      const file=path.join(encRoot,`volume-${volume}`,'lessons',`thc-enc-${String(number).padStart(3,'0')}.json`);
      const lesson=scannedLessons.get(file);
      if(lesson){
        found=lesson.id===lessonId && arr(lesson.practicalResources).some(x=>x?.resourceId===resource.resourceId);
      }
    }
    if(!found) errors.push(`${resource.resourceId}: expected lesson link missing from ${lessonId}.`);
  }
}

if(warnings.length){
  console.warn(`Encyclopedia practical-resource warnings: ${warnings.length}`);
  for(const warning of warnings) console.warn(`- ${warning}`);
}
if(errors.length){
  console.error(`Encyclopedia practical-resource errors: ${errors.length}`);
  for(const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log(`Encyclopedia practical resources: ${resources.length} registered · validation passed`);
