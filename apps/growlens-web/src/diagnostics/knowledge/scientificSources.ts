import {diagnosticEvidenceCatalog} from '../../diagnostics';
export interface ScientificSource {url:string;publisher:string;claim:string;scope:'general-plant-pathology';}
const sources:Readonly<Record<string,readonly ScientificSource[]>>={
 'Possible powdery mildew':[{url:'https://extension.psu.edu/powdery-mildew',publisher:'Penn State Extension',claim:'Superficial white fungal growth can indicate powdery mildew.',scope:'general-plant-pathology'}],
 'Possible gray mold':[{url:'https://www.extension.umd.edu/resource/gray-mold-or-botrytis-blight-indoor-plants',publisher:'University of Maryland Extension',claim:'Gray sporulation and collapsing tissue are characteristic signs associated with Botrytis blight.',scope:'general-plant-pathology'}]
};
export function sourcesForCause(cause:string):readonly ScientificSource[]{
 return Object.prototype.hasOwnProperty.call(sources,cause)?sources[cause]:[];
}
export function scientificCoverage(){
 const rules=diagnosticEvidenceCatalog();
 const mapped=rules.filter(r=>sourcesForCause(r.cause).length>0).map(r=>r.cause);
 const unmapped=rules.filter(r=>!sourcesForCause(r.cause).length).map(r=>r.cause);
 return {total:rules.length,mapped,unmapped};
}
