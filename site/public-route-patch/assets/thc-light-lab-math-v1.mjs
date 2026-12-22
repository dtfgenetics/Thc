import {dliFromPpfd,ppfdFromDli,integrateDli} from './thc-cultivation-math-v1.mjs';

export function parseLightValue(value,min,max){
 if(typeof value!=='number'&&(typeof value!=='string'||value.trim()===''))return null;
 const n=Number(value);
 return Number.isFinite(n)&&n>=min&&n<=max?n:null;
}

// Preserve small positive measurements instead of displaying them as zero.
// This changes presentation only; calculations retain the original value.
export function formatLightReadout(value,digits=1,missing='—'){
 const n=parseLightValue(value,0,Number.MAX_VALUE);
 if(n===null)return missing;
 const rounded=n.toFixed(digits);
 return n>0&&Number(rounded)===0?n.toPrecision(2):rounded;
}

// Preserve missing readings and use the selected light pattern in every report.
export function calculateSurveyLight({ppfd,hours,lightPattern='constant',schedule=[]}={}){
 const p=parseLightValue(ppfd,0,3000),h=parseLightValue(hours,1,24);
 const variable=lightPattern==='variable'?calculateVariableLight(schedule):null;
 return {ppfd:p,hours:h,dli:variable?variable.dli:p!==null&&h!==null?dliFromPpfd(p,h):null,
  scheduledHours:variable&&variable.dli!==null?variable.hours:null};
}

export function calculateStableLight({ppfd,hours,targetDli=null}){
 const dli=dliFromPpfd(ppfd,hours);
 const requiredPpfd=targetDli===null||targetDli===''?null:ppfdFromDli(targetDli,hours);
 return {dli,requiredPpfd};
}

export function calculateVariableLight(blocks){
 const source=Array.isArray(blocks)?blocks:[];
 const valid=block=>block&&parseLightValue(block.ppfd,0,3000)!==null&&parseLightValue(block.hours,0,24)!==null;
 const invalidSegments=source.filter(block=>!valid(block)).length;
 const segments=source.filter(valid).map(block=>({ppfd:Number(block.ppfd),hours:Number(block.hours)}));
 const hours=segments.reduce((sum,block)=>sum+block.hours,0);
 const validDay=invalidSegments===0&&hours<=24;
 return {dli:segments.length&&validDay?integrateDli(segments):null,hours,segments,validDay,invalidSegments};
}

export function dliRangeForMap(values,hours){
 const nums=(Array.isArray(values)?values:[]).map(value=>parseLightValue(value,0,3000)).filter(value=>value!==null);
 const h=parseLightValue(hours,1,24);
 if(!nums.length||h===null)return null;
 return {min:dliFromPpfd(Math.min(...nums),h),max:dliFromPpfd(Math.max(...nums),h)};
}
