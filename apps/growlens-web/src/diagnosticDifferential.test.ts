import {describe,it,expect} from 'vitest';
import {diagnoseSymptoms,verifyDifferential} from './diagnostics';
describe('differential safeguards',()=>{
 it('does not diagnose without symptoms',()=>expect(diagnoseSymptoms([])).toEqual([]));
 it('includes iron uptake for young interveinal yellowing',()=>expect(diagnoseSymptoms(['new-growth-yellow','interveinal-yellowing']).some(r=>r.cause==='Possible iron uptake issue')).toBe(true));
 it('reduces confidence when conflicting moisture symptoms coexist',()=>{
 const results=diagnoseSymptoms(['drooping-wet-medium','drooping-dry-medium','slow-growth','lower-leaf-yellowing']);
 expect(results.some(r=>r.conflicts.length>0)).toBe(true);
 expect(results.filter(r=>r.conflicts.length>0).every(r=>r.confidence==='low')).toBe(true);
 });
});

it("recognizes white-powder",()=>expect(diagnoseSymptoms(["white-powder"]).some(r=>r.cause==="Possible powdery mildew"&&r.confidence!=='high')).toBe(true));
it("recognizes gray-fuzzy-decay",()=>expect(diagnoseSymptoms(["gray-fuzzy-decay"]).some(r=>r.cause==="Possible gray mold"&&r.confidence!=='high')).toBe(true));
it("recognizes raised-blisters",()=>expect(diagnoseSymptoms(["raised-blisters"]).some(r=>r.cause==="Possible edema"&&r.confidence!=='high')).toBe(true));
it("recognizes spray-pattern",()=>expect(diagnoseSymptoms(["spray-pattern"]).some(r=>r.cause==="Possible chemical contact injury"&&r.confidence!=='high')).toBe(true));
it("recognizes cold-exposure",()=>expect(diagnoseSymptoms(["cold-exposure"]).some(r=>r.cause==="Possible cold injury"&&r.confidence!=='high')).toBe(true));
it("recognizes stem-wound",()=>expect(diagnoseSymptoms(["stem-wound"]).some(r=>r.cause==="Possible mechanical stem injury"&&r.confidence!=='high')).toBe(true));
it("recognizes root-decay",()=>expect(diagnoseSymptoms(["root-decay"]).some(r=>r.cause==="Possible root decay"&&r.confidence!=='high')).toBe(true));
it("recognizes serpentine-trails",()=>expect(diagnoseSymptoms(["serpentine-trails"]).some(r=>r.cause==="Possible leaf miner injury"&&r.confidence!=='high')).toBe(true));

it('does not elevate confidence from a single symptom or repeated input',()=>{
 for(const symptoms of [['white-powder'],['white-powder','white-powder'],['visible-insects']]){
 const results=diagnoseSymptoms(symptoms);expect(results.length).toBeGreaterThan(0);expect(results.every(r=>r.confidence==='low')).toBe(true);
 }
});

it('never confirms a cause from ranking alone',()=>{
 expect(verifyDifferential([]).status).toBe('insufficient-evidence');
 const r=diagnoseSymptoms(['white-powder','gray-fuzzy-decay']);
 expect(verifyDifferential(r).status).toBe('ambiguous');
 expect(verifyDifferential(r).confirmed).toBe(false);
 expect(verifyDifferential(r).checks.length).toBeGreaterThan(0);
});

it("Possible spider mite injury",()=>expect(diagnoseSymptoms(["mites-under-leaf"]).some(r=>r.cause==="Possible spider mite injury"&&r.confidence==='low')).toBe(true));
it("Possible thrips injury",()=>expect(diagnoseSymptoms(["slender-insects"]).some(r=>r.cause==="Possible thrips injury"&&r.confidence==='low')).toBe(true));
it("Possible aphid infestation",()=>expect(diagnoseSymptoms(["aphid-colonies"]).some(r=>r.cause==="Possible aphid infestation"&&r.confidence==='low')).toBe(true));
it("Possible whitefly infestation",()=>expect(diagnoseSymptoms(["white-winged-insects"]).some(r=>r.cause==="Possible whitefly infestation"&&r.confidence==='low')).toBe(true));
it("Possible scale insect infestation",()=>expect(diagnoseSymptoms(["attached-shells"]).some(r=>r.cause==="Possible scale insect infestation"&&r.confidence==='low')).toBe(true));

it("Possible potassium uptake issue",()=>expect(diagnoseSymptoms(["older-margin-necrosis"]).some(r=>r.cause==="Possible potassium uptake issue"&&r.confidence==='low')).toBe(true));
it("Possible phosphorus uptake issue",()=>expect(diagnoseSymptoms(["unusual-purple-leaves"]).some(r=>r.cause==="Possible phosphorus uptake issue"&&r.confidence==='low')).toBe(true));
it("Possible sulfur uptake issue",()=>expect(diagnoseSymptoms(["young-uniform-yellow"]).some(r=>r.cause==="Possible sulfur uptake issue"&&r.confidence==='low')).toBe(true));
it("Possible manganese uptake issue",()=>expect(diagnoseSymptoms(["young-speckled-chlorosis"]).some(r=>r.cause==="Possible manganese uptake issue"&&r.confidence==='low')).toBe(true));
it("Possible zinc uptake issue",()=>expect(diagnoseSymptoms(["small-malformed-leaves"]).some(r=>r.cause==="Possible zinc uptake issue"&&r.confidence==='low')).toBe(true));
it("Possible boron uptake issue",()=>expect(diagnoseSymptoms(["growing-tip-death"]).some(r=>r.cause==="Possible boron uptake issue"&&r.confidence==='low')).toBe(true));

it("Possible root restriction",()=>expect(diagnoseSymptoms(["circling-roots"]).some(r=>r.cause==="Possible root restriction"&&r.confidence==='low')).toBe(true));
it("Possible substrate compaction",()=>expect(diagnoseSymptoms(["compacted-medium"]).some(r=>r.cause==="Possible substrate compaction"&&r.confidence==='low')).toBe(true));
it("Possible transplant injury",()=>expect(diagnoseSymptoms(["recent-transplant-wilt"]).some(r=>r.cause==="Possible transplant injury"&&r.confidence==='low')).toBe(true));
it("Possible waterlogging",()=>expect(diagnoseSymptoms(["standing-water"]).some(r=>r.cause==="Possible waterlogging"&&r.confidence==='low')).toBe(true));
it("Possible wind injury",()=>expect(diagnoseSymptoms(["windward-damage"]).some(r=>r.cause==="Possible wind injury"&&r.confidence==='low')).toBe(true));
it("Possible frost injury",()=>expect(diagnoseSymptoms(["post-frost-collapse"]).some(r=>r.cause==="Possible frost injury"&&r.confidence==='low')).toBe(true));
it("Possible sunscald",()=>expect(diagnoseSymptoms(["exposed-bleached-patches"]).some(r=>r.cause==="Possible sunscald"&&r.confidence==='low')).toBe(true));
it("Possible herbicide drift injury",()=>expect(diagnoseSymptoms(["drift-pattern"]).some(r=>r.cause==="Possible herbicide drift injury"&&r.confidence==='low')).toBe(true));

it("Possible bacterial leaf spot",()=>expect(diagnoseSymptoms(["water-soaked-spots"]).some(r=>r.cause==="Possible bacterial leaf spot"&&r.confidence==='low')).toBe(true));
it("Possible fungal leaf spot",()=>expect(diagnoseSymptoms(["expanding-ringed-spots"]).some(r=>r.cause==="Possible fungal leaf spot"&&r.confidence==='low')).toBe(true));
it("Possible vascular wilt",()=>expect(diagnoseSymptoms(["vascular-browning"]).some(r=>r.cause==="Possible vascular wilt"&&r.confidence==='low')).toBe(true));
it("Possible damping-off",()=>expect(diagnoseSymptoms(["seedling-base-collapse"]).some(r=>r.cause==="Possible damping-off"&&r.confidence==='low')).toBe(true));
it("Possible viral disease",()=>expect(diagnoseSymptoms(["mosaic-pattern"]).some(r=>r.cause==="Possible viral disease"&&r.confidence==='low')).toBe(true));
it("Possible genetic variegation",()=>expect(diagnoseSymptoms(["stable-variegation"]).some(r=>r.cause==="Possible genetic variegation"&&r.confidence==='low')).toBe(true));
it("Possible guttation residue",()=>expect(diagnoseSymptoms(["margin-crystals"]).some(r=>r.cause==="Possible guttation residue"&&r.confidence==='low')).toBe(true));
it("Possible abrasion",()=>expect(diagnoseSymptoms(["surface-scrapes"]).some(r=>r.cause==="Possible abrasion"&&r.confidence==='low')).toBe(true));

it("Possible salt deposition",()=>expect(diagnoseSymptoms(["surface-salt-crust"]).some(r=>r.cause==="Possible salt deposition"&&r.confidence==='low')).toBe(true));
it("Possible iron toxicity",()=>expect(diagnoseSymptoms(["bronzing-young-leaves"]).some(r=>r.cause==="Possible iron toxicity"&&r.confidence==='low')).toBe(true));
it("Possible manganese toxicity",()=>expect(diagnoseSymptoms(["dark-speckling"]).some(r=>r.cause==="Possible manganese toxicity"&&r.confidence==='low')).toBe(true));
it("Possible copper uptake disorder",()=>expect(diagnoseSymptoms(["distorted-wilting-tips"]).some(r=>r.cause==="Possible copper uptake disorder"&&r.confidence==='low')).toBe(true));
it("Possible molybdenum uptake disorder",()=>expect(diagnoseSymptoms(["marginal-chlorosis"]).some(r=>r.cause==="Possible molybdenum uptake disorder"&&r.confidence==='low')).toBe(true));
it("Possible sodium injury",()=>expect(diagnoseSymptoms(["salt-exposure-history"]).some(r=>r.cause==="Possible sodium injury"&&r.confidence==='low')).toBe(true));
it("Possible chloride injury",()=>expect(diagnoseSymptoms(["chloride-exposure-history"]).some(r=>r.cause==="Possible chloride injury"&&r.confidence==='low')).toBe(true));
it("Possible mealybug infestation",()=>expect(diagnoseSymptoms(["cottony-insect-clusters"]).some(r=>r.cause==="Possible mealybug infestation"&&r.confidence==='low')).toBe(true));
it("Possible caterpillar injury",()=>expect(diagnoseSymptoms(["chewed-leaves-frass"]).some(r=>r.cause==="Possible caterpillar injury"&&r.confidence==='low')).toBe(true));
it("Possible slug or snail injury",()=>expect(diagnoseSymptoms(["slime-trails"]).some(r=>r.cause==="Possible slug or snail injury"&&r.confidence==='low')).toBe(true));

it("Possible fungus gnat presence",()=>expect(diagnoseSymptoms(["small-flies-substrate"]).some(r=>r.cause==="Possible fungus gnat presence"&&r.confidence==='low')).toBe(true));
it("Possible root aphid infestation",()=>expect(diagnoseSymptoms(["root-insect-colonies"]).some(r=>r.cause==="Possible root aphid infestation"&&r.confidence==='low')).toBe(true));
it("Possible nematode-associated root injury",()=>expect(diagnoseSymptoms(["root-galls"]).some(r=>r.cause==="Possible nematode-associated root injury"&&r.confidence==='low')).toBe(true));
it("Possible stem canker",()=>expect(diagnoseSymptoms(["sunken-stem-lesion"]).some(r=>r.cause==="Possible stem canker"&&r.confidence==='low')).toBe(true));
it("Possible mineral residue on foliage",()=>expect(diagnoseSymptoms(["droplet-residue"]).some(r=>r.cause==="Possible mineral residue on foliage"&&r.confidence==='low')).toBe(true));
it("Possible natural anthocyanin pigmentation",()=>expect(diagnoseSymptoms(["stable-purple-pigment"]).some(r=>r.cause==="Possible natural anthocyanin pigmentation"&&r.confidence==='low')).toBe(true));
it("Possible mechanical girdling",()=>expect(diagnoseSymptoms(["stem-constriction"]).some(r=>r.cause==="Possible mechanical girdling"&&r.confidence==='low')).toBe(true));
it("Possible root desiccation injury",()=>expect(diagnoseSymptoms(["dry-brittle-roots"]).some(r=>r.cause==="Possible root desiccation injury"&&r.confidence==='low')).toBe(true));
