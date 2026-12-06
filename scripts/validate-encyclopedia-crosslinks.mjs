#!/usr/bin/env node
import { loadEncyclopediaRegistry } from './lib/encyclopedia-registry.mjs';
import { readCanonicalEncyclopediaLessons } from './lib/encyclopedia-canonical-lessons.mjs';
import { indexLearningLessons } from './lib/encyclopedia-learning-evidence.mjs';
import { inspectLessonCrossLinks } from './lib/encyclopedia-crosslinks.mjs';
const root=process.cwd();
const registry=loadEncyclopediaRegistry(root);
const valid=new Set(registry.entries.map(entry=>entry.id));
const lessons=indexLearningLessons(registry.entries,readCanonicalEncyclopediaLessons(root));
const errors=[],warnings=[];
for(const entry of registry.entries){
  const lesson=lessons.get(entry.id);
  if(!lesson){errors.push(entry.id+': missing canonical lesson');continue;}
  const result=inspectLessonCrossLinks(lesson.crossLinks,valid,lesson.id);
  errors.push(...result.errors.map(error=>lesson.id+': '+error));
  if(result.ids.length<2)warnings.push(lesson.id+': fewer than 2 registered related lessons');
}
if(errors.length){console.error('Cross-link validation failed:');errors.forEach(error=>console.error(' - '+error));process.exit(1);}
console.log('Encyclopedia cross-links PASS: '+lessons.size+' lessons; '+warnings.length+' lessons have fewer than 2 registered related lessons and remain improvement candidates.');
