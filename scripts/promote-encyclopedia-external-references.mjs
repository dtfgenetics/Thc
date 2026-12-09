import {loadApprovedReferences} from './lib/encyclopedia-external-references.mjs';
const rows=loadApprovedReferences(process.cwd(),{promote:true});
console.log('Promoted '+[...rows.values()].flat().length+' independently approved external references. No website writes performed.');
