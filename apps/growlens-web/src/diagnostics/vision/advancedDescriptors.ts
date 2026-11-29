import {rgbToLab,rgbToHsv,luminanceEntropy} from './preprocessing';
import {edgeOrientation,measureRegionalDistribution,summarizeRegionAreas} from './spatialAnalysis';
import {connectedRegions} from './lesionAnalysis';
/** Camera-space measurements only; candidate masks are not confirmed anatomy. */
export function advancedDescriptors(data:Uint8ClampedArray,width:number,height:number,tissue?:Uint8Array,affected?:Uint8Array){
 if(affected&&!tissue)throw new Error('Affected mask requires a tissue mask');
 // Spatial statistics must use the same opaque pixels as color measurements.
 if(tissue){
 if(tissue.length!==width*height||tissue.some(v=>v>1))throw new Error('Invalid tissue mask');
 tissue=tissue.map((v,i)=>v&&data[i*4+3]>=250?1:0);
 }
 const entropy=luminanceEntropy(data,width,height,tissue);
 const orientation=edgeOrientation(data,width,height,tissue);
 let samples=0,l=0,a=0,b=0,s=0,v=0;
 for(let i=0;i<width*height;i++){const j=i*4;if(data[j+3]<250||(tissue&&!tissue[i]))continue;
 const lab=rgbToLab(data[j],data[j+1],data[j+2]),hsv=rgbToHsv(data[j],data[j+1],data[j+2]);
 samples++;l+=lab.l;a+=lab.a;b+=lab.b;s+=hsv.s;v+=hsv.v;
 }
 const distribution=tissue&&affected?measureRegionalDistribution(tissue,affected,width,height):null;
 const areas=tissue&&affected?summarizeRegionAreas(connectedRegions(affected.map((x,i)=>x&&tissue[i]?1:0),width,height).map(r=>r.area)):null;
 return {samples,meanLab:samples?{l:l/samples,a:a/samples,b:b/samples}:null,meanSaturation:samples?s/samples:null,meanValue:samples?v/samples:null,entropy,orientation,distribution,areas};
}
