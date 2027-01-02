// Usage: node scripts/preview-encyclopedia-article.mjs <lesson.json> <output.html> [assetBase]
import {readFileSync,writeFileSync} from 'node:fs';
import {encyclopediaArticleHtml,hasArticle,validateArticle} from './lib/encyclopedia-article.mjs';
import {loadEncyclopediaRegistry} from './lib/encyclopedia-registry.mjs';
const [file,out,assetBase='']=process.argv.slice(2);
const lesson=JSON.parse(readFileSync(file,'utf8'));
if(!hasArticle(lesson)) throw new Error(`${lesson.id} has no article block.`);
const titles=new Map(loadEncyclopediaRegistry(process.cwd()).entries.map(e=>[e.id,e.title||e.displayTitle||e.id]));
const errors=validateArticle(lesson,new Set(titles.keys()));
if(errors.length) throw new Error(errors.join('\n'));
writeFileSync(out,`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${lesson.title}</title></head><body style="margin:0">${encyclopediaArticleHtml(lesson,{titleOf:id=>titles.get(id)||id,assetBase})}</body></html>`);
