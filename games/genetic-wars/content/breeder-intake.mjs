export function validateSubmission(s){
 const errors=[];const str=x=>typeof x==="string"&&x.trim().length>0;
 if(!s||typeof s!=="object"||Array.isArray(s))return ["Submission must be an object"];
 if(!str(s.submissionId))errors.push("submissionId required");
 if(s.status!=="pending_review")errors.push("Only pending_review intake is allowed");
 if(!s.breeders||!Array.isArray(s.breeders)||!s.breeders.length)errors.push("At least one credited breeder required");
 else {const ids=new Set();for(const b of s.breeders){if(!b||!str(b.id)||!str(b.displayName))errors.push("Breeder id and displayName required");else if(ids.has(b.id))errors.push("Duplicate breeder ID");else ids.add(b.id);if(!b||!str(b.permissionEvidence))errors.push("Breeder permission evidence required");}}
 if(!s.line||!str(s.line.name)||!str(s.line.edition))errors.push("Line name and edition required");
 if(!s.line||!["verified","unverified","unknown"].includes(s.line.pedigreeStatus))errors.push("Pedigree status required");
 else if(s.line.pedigreeStatus==="verified"&&(!str(s.line.maternal)||!str(s.line.paternal)||!str(s.line.pedigreeEvidence)))errors.push("Verified pedigree requires both parents and evidence");
 if(s.line&&s.line.proposedTypes!==undefined){const t=s.line.proposedTypes;const allowed=["tropical","berry","sweet","gas","frost","earth","forest"];if(!Array.isArray(t)||t.length>2||new Set(t).size!==t.length||t.some(x=>!allowed.includes(x)))errors.push("Invalid proposed environment types");}
 if(!s.artwork||!["not_submitted","permission_documented"].includes(s.artwork.status))errors.push("Artwork permission status required");
 else if(s.artwork.status==="permission_documented"&&!str(s.artwork.evidence))errors.push("Artwork permission evidence required");
 for(const key of ["collectorId","engineId","releaseApproved","atk","def"])if(Object.hasOwn(s,key))errors.push("Intake cannot assign "+key);
 return errors;
}
