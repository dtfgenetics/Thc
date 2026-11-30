import { symptomGroup } from './diagnostics/knowledge/symptomRelationships';
import type { ObservationPlantLocation, ObservationTissue } from './types';

export type DiagnosticEvidenceQuality = 'pattern' | 'contextual' | 'direct';

export type DiagnosticContext = {
  locationOnPlant?: ObservationPlantLocation | '';
  tissue?: ObservationTissue | '';
};

export type DiagnosticResult = {
  cause: string;
  confidence: 'low' | 'medium' | 'high';
  evidenceQuality: DiagnosticEvidenceQuality;
  score: number;
  evidence: string[];
  contextualEvidence: string[];
  conflicts: string[];
  verifyNext: string[];
};

type Rule = {
  cause: string;
  supports: Record<string, number>;
  conflicts: Record<string, number>;
  directSymptoms?: string[];
  locations?: Partial<Record<ObservationPlantLocation, number>>;
  tissues?: Partial<Record<ObservationTissue, number>>;
  verifyNext: string[];
};

const rules: Rule[] = [
  {cause:"Possible fungus gnat presence",supports:{"small-flies-substrate":3},conflicts:{},verifyNext:["Identify adults and larvae; adult presence alone does not establish root damage."]},
  {cause:"Possible root aphid infestation",supports:{"root-insect-colonies":3},conflicts:{},verifyNext:["Obtain magnified identification and distinguish other root organisms."]},
  {cause:"Possible nematode-associated root injury",supports:{"root-galls":3},conflicts:{},verifyNext:["Obtain laboratory nematode identification; swellings are nonspecific."]},
  {cause:"Possible stem canker",supports:{"sunken-stem-lesion":3},conflicts:{},verifyNext:["Inspect lesion progression and obtain pathogen testing."]},
  {cause:"Possible mineral residue on foliage",supports:{"droplet-residue":3},conflicts:{},verifyNext:["Compare residue distribution with water exposure and inspect under magnification."]},
  {cause:"Possible natural anthocyanin pigmentation",supports:{"stable-purple-pigment":3},conflicts:{},verifyNext:["Compare healthy tissue and developmental history."]},
  {cause:"Possible mechanical girdling",supports:{"stem-constriction":3},conflicts:{},verifyNext:["Inspect contact point and compare tissue above and below constriction."]},
  {cause:"Possible root desiccation injury",supports:{"dry-brittle-roots":3},conflicts:{},verifyNext:["Review moisture history and distinguish dead roots from other root disorders."]},
  {cause:"Possible salt deposition",supports:{"surface-salt-crust":3},conflicts:{},verifyNext:["Distinguish mineral deposits from biological growth using water and substrate analysis."]},
  {cause:"Possible iron toxicity",supports:{"bronzing-young-leaves":3},conflicts:{},verifyNext:["Obtain tissue analysis; bronzing is nonspecific."]},
  {cause:"Possible manganese toxicity",supports:{"dark-speckling":3},conflicts:{},verifyNext:["Compare tissue analysis with unaffected plants."]},
  {cause:"Possible copper uptake disorder",supports:{"distorted-wilting-tips":3},conflicts:{},verifyNext:["Exclude physical and vascular injury and obtain tissue analysis."]},
  {cause:"Possible molybdenum uptake disorder",supports:{"marginal-chlorosis":3},conflicts:{},verifyNext:["Obtain tissue analysis; compare other nutrient disorders."]},
  {cause:"Possible sodium injury",supports:{"salt-exposure-history":3},conflicts:{},verifyNext:["Confirm sodium concentration with laboratory water or tissue analysis."]},
  {cause:"Possible chloride injury",supports:{"chloride-exposure-history":3},conflicts:{},verifyNext:["Confirm chloride concentration through laboratory testing."]},
  {cause:"Possible mealybug infestation",supports:{"cottony-insect-clusters":3},conflicts:{},verifyNext:["Inspect individual insects under magnification."]},
  {cause:"Possible caterpillar injury",supports:{"chewed-leaves-frass":3},conflicts:{},verifyNext:["Inspect for larvae and distinguish other chewing organisms."]},
  {cause:"Possible slug or snail injury",supports:{"slime-trails":3},conflicts:{},verifyNext:["Inspect for mollusks and distinguish mechanical damage."]},
  {cause:"Possible bacterial leaf spot",supports:{"water-soaked-spots":3},conflicts:{},verifyNext:["Obtain laboratory identification; fungal and abiotic spots can look similar."]},
  {cause:"Possible fungal leaf spot",supports:{"expanding-ringed-spots":3},conflicts:{},verifyNext:["Inspect lesion margins and obtain microscopy or laboratory identification."]},
  {cause:"Possible vascular wilt",supports:{"vascular-browning":3},conflicts:{},verifyNext:["Seek laboratory testing; discoloration alone does not establish a pathogen."]},
  {cause:"Possible damping-off",supports:{"seedling-base-collapse":3},conflicts:{},verifyNext:["Inspect stem base and roots; distinguish infection from physical injury."]},
  {cause:"Possible viral disease",supports:{"mosaic-pattern":3},conflicts:{},verifyNext:["Compare genetic variegation and chemical injury; obtain virus testing."]},
  {cause:"Possible genetic variegation",supports:{"stable-variegation":3},conflicts:{},verifyNext:["Compare developmental history and exclude infectious causes."]},
  {cause:"Possible guttation residue",supports:{"margin-crystals":3},conflicts:{},verifyNext:["Inspect deposits and distinguish dried droplets from fungal growth."]},
  {cause:"Possible abrasion",supports:{"surface-scrapes":3},conflicts:{},verifyNext:["Compare with contact surfaces and insect feeding patterns."]},
  {cause:"Possible root restriction",supports:{"circling-roots":3},conflicts:{},verifyNext:["Inspect root architecture and distinguish restriction from root decay."]},
  {cause:"Possible substrate compaction",supports:{"compacted-medium":3},conflicts:{},verifyNext:["Compare substrate structure and drainage with unaffected containers."]},
  {cause:"Possible transplant injury",supports:{"recent-transplant-wilt":3},conflicts:{},verifyNext:["Review timing and inspect for physical root damage."]},
  {cause:"Possible waterlogging",supports:{"standing-water":3},conflicts:{},verifyNext:["Verify drainage and distinguish temporary saturation from persistent waterlogging."]},
  {cause:"Possible wind injury",supports:{"windward-damage":3},conflicts:{},verifyNext:["Compare exposed and sheltered tissue and inspect for abrasion."]},
  {cause:"Possible frost injury",supports:{"post-frost-collapse":3},conflicts:{},verifyNext:["Review temperature records and distinguish freezing injury from decay."]},
  {cause:"Possible sunscald",supports:{"exposed-bleached-patches":3},conflicts:{},verifyNext:["Compare shaded and exposed tissue and review recent exposure changes."]},
  {cause:"Possible herbicide drift injury",supports:{"drift-pattern":3},conflicts:{},verifyNext:["Review nearby chemical applications and seek professional residue assessment."]},
  {cause:"Possible potassium uptake issue",supports:{"older-margin-necrosis":3,"older-leaves-yellow":1},conflicts:{"new-growth-twisted":2},verifyNext:["Compare age distribution and obtain substrate and tissue nutrient measurements."]},
  {cause:"Possible phosphorus uptake issue",supports:{"unusual-purple-leaves":2,"slow-growth":1},conflicts:{},verifyNext:["Distinguish genetic pigmentation and cold exposure from nutrient limitations."]},
  {cause:"Possible sulfur uptake issue",supports:{"young-uniform-yellow":3,"slow-growth":1},conflicts:{"older-leaves-yellow":2},verifyNext:["Compare with iron and nitrogen patterns; confirm with tissue analysis."]},
  {cause:"Possible manganese uptake issue",supports:{"young-speckled-chlorosis":3,"interveinal-yellowing":1},conflicts:{},verifyNext:["Compare iron-related patterns and obtain tissue analysis."]},
  {cause:"Possible zinc uptake issue",supports:{"small-malformed-leaves":3,"slow-growth":1},conflicts:{},verifyNext:["Compare genetic and environmental explanations; confirm with tissue analysis."]},
  {cause:"Possible boron uptake issue",supports:{"growing-tip-death":3,"new-growth-twisted":2},conflicts:{},verifyNext:["Distinguish physical injury, calcium transport issues and boron disorders using tissue analysis."]},
  {cause:"Possible spider mite injury",supports:{"stippling":2,"webbing":2,"mites-under-leaf":4},conflicts:{},verifyNext:["Confirm mite identity under magnification; webbing alone is not specific."]},
  {cause:"Possible thrips injury",supports:{"silver-streaks":3,"black-frass":2,"slender-insects":3},conflicts:{},verifyNext:["Inspect insects and dark deposits under magnification."]},
  {cause:"Possible aphid infestation",supports:{"aphid-colonies":4,"sticky-honeydew":2},conflicts:{},verifyNext:["Identify insects and distinguish honeydew from other sticky deposits."]},
  {cause:"Possible whitefly infestation",supports:{"white-winged-insects":4,"sticky-honeydew":2},conflicts:{},verifyNext:["Inspect adults and immature stages on leaf undersides."]},
  {cause:"Possible scale insect infestation",supports:{"attached-shells":4,"sticky-honeydew":2},conflicts:{},verifyNext:["Inspect attached structures under magnification to distinguish insects from plant tissue."]},
  {cause:"Possible powdery mildew",supports:{"white-powder":3},conflicts:{},verifyNext:["Inspect surface deposits under magnification; distinguish fungal growth from dried residue."]},
  {cause:"Possible gray mold",supports:{"gray-fuzzy-decay":3},conflicts:{},verifyNext:["Inspect affected tissue and obtain pathogen identification; avoid disturbing suspect mold."]},
  {cause:"Possible edema",supports:{"raised-blisters":3},conflicts:{},verifyNext:["Inspect underside blisters and compare with physical injury."]},
  {cause:"Possible chemical contact injury",supports:{"spray-pattern":3},conflicts:{},verifyNext:["Compare distribution with recent spray exposure."]},
  {cause:"Possible cold injury",supports:{"cold-exposure":3},conflicts:{},verifyNext:["Review recorded temperatures and timing of damage."]},
  {cause:"Possible mechanical stem injury",supports:{"stem-wound":3},conflicts:{},verifyNext:["Inspect the stem for localized damage and constriction."]},
  {cause:"Possible root decay",supports:{"root-decay":3},conflicts:{},verifyNext:["Inspect root condition and seek pathogen testing where appropriate."]},
  {cause:"Possible leaf miner injury",supports:{"serpentine-trails":3},conflicts:{},verifyNext:["Inspect trails under magnification for larvae or frass."]},
  {
    cause: 'Possible iron uptake issue',
    supports: {'new-growth-yellow':3,'interveinal-yellowing':2},
    conflicts: {'older-leaves-yellow':3},
    verifyNext:['Compare young and mature leaves.','Check substrate pH and obtain tissue analysis if needed.'],
  },
  {
    cause: 'Possible natural leaf senescence',
    supports: {'older-leaves-yellow':2,'lower-leaves-only':2},
    conflicts: {'new-growth-yellow':3,'new-growth-twisted':2},
    verifyNext:['Compare leaf age and plant developmental stage.','Check whether yellowing is spreading to younger tissue.'],
  },
  {
    cause: 'Possible physical or contact injury',
    supports: {'localized-injury':4,'rust-spots':1},
    conflicts: {'uniform-pale-color':2},
    verifyNext:['Compare affected areas with contact points or recent handling.','Check whether new damage appears without further contact.'],
  },

  {
    cause: 'Possible nitrogen deficiency',
    supports: { 'older-leaves-yellow': 3, 'slow-growth': 1, 'uniform-pale-color': 2 },
    conflicts: { 'new-growth-yellow': 2, 'leaf-tips-burned': 1 },
    locations: { 'lower-canopy': 1 },
    tissues: { leaf: 1 },
    verifyNext: ['Confirm yellowing begins on older leaves.', 'Review recent feed strength and root-zone pH.', 'Check whether the plant is naturally fading late in flower.'],
  },
  {
    cause: 'Possible magnesium deficiency or uptake issue',
    supports: { 'interveinal-yellowing': 3, 'older-leaves-yellow': 1, 'rust-spots': 2 },
    conflicts: { 'new-growth-twisted': 2 },
    locations: { 'lower-canopy': 1 },
    tissues: { leaf: 1 },
    verifyNext: ['Inspect whether veins remain green between yellow areas.', 'Measure root-zone pH before adding supplements.', 'Compare symptoms across plants sharing the same irrigation.'],
  },
  {
    cause: 'Possible calcium deficiency or transport issue',
    supports: { 'new-growth-twisted': 3, 'rust-spots': 2, 'leaf-edges-necrotic': 1 },
    conflicts: { 'older-leaves-yellow': 1 },
    locations: { 'new-growth': 1, 'upper-canopy': 1 },
    tissues: { leaf: 1, flower: 1 },
    verifyNext: ['Inspect the newest growth and active growing tips.', 'Check transpiration conditions and root-zone moisture.', 'Review water source and substrate buffering.'],
  },
  {
    cause: 'Possible overwatering or low root-zone oxygen',
    supports: { 'drooping-wet-medium': 4, 'slow-growth': 1, 'lower-leaf-yellowing': 2 },
    conflicts: { 'drooping-dry-medium': 3 },
    directSymptoms: ['drooping-wet-medium'],
    locations: { 'whole-plant': 1, 'root-zone': 1 },
    verifyNext: ['Check pot weight and moisture at depth.', 'Confirm drainage and root-zone aeration.', 'Inspect roots for odor, discoloration, or decay if safe to do so.'],
  },
  {
    cause: 'Possible underwatering',
    supports: { 'drooping-dry-medium': 4, 'leaf-edges-dry': 2 },
    conflicts: { 'drooping-wet-medium': 3 },
    directSymptoms: ['drooping-dry-medium'],
    locations: { 'whole-plant': 1, 'root-zone': 1 },
    verifyNext: ['Check container weight and moisture at root depth.', 'Confirm irrigation volume reaches the full root ball.', 'Observe recovery after a measured irrigation.'],
  },
  {
    cause: 'Possible excessive light or heat stress',
    supports: { 'top-leaves-bleached': 4, 'leaf-edges-curl-up': 2, canoeing: 2 },
    conflicts: { 'lower-leaves-only': 2 },
    locations: { 'upper-canopy': 1, 'new-growth': 1 },
    tissues: { leaf: 1 },
    verifyNext: ['Measure PPFD at the affected canopy height.', 'Compare leaf-surface and room temperature.', 'Look for a gradient that worsens nearest the fixture.'],
  },
  {
    cause: 'Possible nutrient excess or high root-zone EC',
    supports: { 'leaf-tips-burned': 3, 'dark-green-leaves': 2, clawing: 2 },
    conflicts: { 'uniform-pale-color': 1 },
    tissues: { leaf: 1 },
    verifyNext: ['Measure input and runoff or substrate EC using a consistent method.', 'Review recent feed changes and dryback.', 'Check whether symptoms progressed after concentration increased.'],
  },
  {
    cause: 'Possible pest pressure',
    supports: { stippling: 3, webbing: 5, 'silver-streaks': 3, 'visible-insects': 5 },
    conflicts: {},
    directSymptoms: ['webbing', 'visible-insects'],
    tissues: { leaf: 1, flower: 1, stem: 1 },
    verifyNext: ['Inspect leaf undersides with magnification.', 'Check multiple plants and canopy zones.', 'Use sticky cards and record pest counts before treatment.'],
  },
];

export const symptomOptions = [
  ["small-flies-substrate","Small flies emerging from substrate"],
  ["root-insect-colonies","Insect colonies on roots"],
  ["root-galls","Unusual root swellings"],
  ["sunken-stem-lesion","Expanding sunken stem lesion"],
  ["droplet-residue","Deposits following dried droplets"],
  ["stable-purple-pigment","Stable purple pigmentation without tissue death"],
  ["stem-constriction","Stem constricted by external material"],
  ["dry-brittle-roots","Dry brittle root tissue"],
  ["surface-salt-crust","Crystalline crust on substrate"],
  ["bronzing-young-leaves","Bronzing of young leaves"],
  ["dark-speckling","Dark speckling within leaf tissue"],
  ["distorted-wilting-tips","Distorted wilting shoot tips"],
  ["marginal-chlorosis","Marginal chlorosis without clear cause"],
  ["salt-exposure-history","Documented sodium exposure"],
  ["chloride-exposure-history","Documented chloride exposure"],
  ["cottony-insect-clusters","Cottony insect clusters"],
  ["chewed-leaves-frass","Chewed tissue with pellet-like deposits"],
  ["slime-trails","Slime trails near irregular holes"],
  ["water-soaked-spots","Water-soaked leaf spots"],
  ["expanding-ringed-spots","Expanding spots with concentric rings"],
  ["vascular-browning","Internal vascular discoloration"],
  ["seedling-base-collapse","Seedling collapses at substrate line"],
  ["mosaic-pattern","Irregular mosaic pigmentation"],
  ["stable-variegation","Stable patterned pigmentation across new growth"],
  ["margin-crystals","Crystalline deposits along leaf margins"],
  ["surface-scrapes","Superficial scrape marks"],
  ["circling-roots","Dense circling roots"],
  ["compacted-medium","Visibly compacted substrate"],
  ["recent-transplant-wilt","Wilting began after transplant"],
  ["standing-water","Persistent standing water around roots"],
  ["windward-damage","Damage concentrated on exposed side"],
  ["post-frost-collapse","Tissue collapse after frost exposure"],
  ["exposed-bleached-patches","Bleached patches on exposed surfaces"],
  ["drift-pattern","Distorted growth along an exposure gradient"],
  ["older-margin-necrosis","Older leaf margins yellow or die"],
  ["unusual-purple-leaves","Unusual purple leaf discoloration"],
  ["young-uniform-yellow","Uniform yellowing of young leaves"],
  ["young-speckled-chlorosis","Young leaves show chlorosis with fine necrotic specks"],
  ["small-malformed-leaves","Unusually small malformed new leaves"],
  ["growing-tip-death","Active growing tips die"],
  ["mites-under-leaf","Mites visible under leaf magnification"],
  ["slender-insects","Slender insects on affected tissue"],
  ["aphid-colonies","Clusters of soft-bodied insects"],
  ["white-winged-insects","Small white-winged insects beneath leaves"],
  ["attached-shells","Attached shell-like insects"],
  ["black-frass","Dark insect-like deposits"],
  ["sticky-honeydew","Sticky deposits on leaves"],
  ["white-powder","white powder"],
  ["gray-fuzzy-decay","gray fuzzy decay"],
  ["raised-blisters","raised blisters"],
  ["spray-pattern","spray pattern"],
  ["cold-exposure","cold exposure"],
  ["stem-wound","stem wound"],
  ["root-decay","root decay"],
  ["serpentine-trails","serpentine trails"],
  ['localized-injury', 'Damage restricted to a contact area'],
  ['older-leaves-yellow', 'Older leaves yellow first'],
  ['new-growth-yellow', 'Newest growth is yellow'],
  ['uniform-pale-color', 'Plant is uniformly pale'],
  ['interveinal-yellowing', 'Yellowing between green veins'],
  ['rust-spots', 'Rust-colored spotting'],
  ['new-growth-twisted', 'New growth is twisted or malformed'],
  ['leaf-edges-necrotic', 'Leaf edges are dying'],
  ['drooping-wet-medium', 'Drooping while medium is wet'],
  ['drooping-dry-medium', 'Drooping while medium is dry'],
  ['lower-leaf-yellowing', 'Lower leaves are yellowing'],
  ['leaf-edges-dry', 'Leaf edges feel dry or crisp'],
  ['top-leaves-bleached', 'Top leaves are bleached'],
  ['leaf-edges-curl-up', 'Leaf edges curl upward'],
  ['canoeing', 'Leaves are canoeing or tacoing'],
  ['lower-leaves-only', 'Symptoms only affect lower leaves'],
  ['leaf-tips-burned', 'Leaf tips are burned'],
  ['dark-green-leaves', 'Leaves are unusually dark green'],
  ['clawing', 'Leaf tips claw downward'],
  ['stippling', 'Fine pale stippling on leaves'],
  ['webbing', 'Fine webbing is present'],
  ['silver-streaks', 'Silver streaks or scarring'],
  ['visible-insects', 'Insects or mites are visible'],
  ['slow-growth', 'Growth has slowed'],
] as const;

export function diagnoseSymptoms(
  selectedSymptoms: string[],
  context: DiagnosticContext = {},
  absentSymptoms: readonly string[] = [],
): DiagnosticResult[] {
  const absent = new Set(absentSymptoms);
  const selected = new Set(selectedSymptoms.filter(code => !absent.has(code)));
  return rules
    .map((rule) => {
      const evidence = Object.keys(rule.supports).filter((symptom) => selected.has(symptom));
      const conflicts = Object.keys(rule.conflicts).filter((symptom) => selected.has(symptom));
      const contextualEvidence: string[] = [];
      let contextScore = 0;

      if (context.locationOnPlant && rule.locations?.[context.locationOnPlant]) {
        contextScore += rule.locations[context.locationOnPlant] ?? 0;
        contextualEvidence.push(`location:${context.locationOnPlant}`);
      }
      if (context.tissue && rule.tissues?.[context.tissue]) {
        contextScore += rule.tissues[context.tissue] ?? 0;
        contextualEvidence.push(`tissue:${context.tissue}`);
      }

      const groups = new Map<string, number>();
      for (const symptom of evidence) {
        const group = symptomGroup(symptom);
        groups.set(group, Math.max(groups.get(group) ?? 0, rule.supports[symptom]));
      }
      const positive = [...groups.values()].reduce((sum, weight) => sum + weight, 0) + contextScore;
      const absentDirect = (rule.directSymptoms ?? []).filter(code => absent.has(code));
      const negative = absentDirect.reduce((sum, code) => sum + (rule.supports[code] ?? 0), 0) + conflicts.reduce((sum, symptom) => sum + rule.conflicts[symptom], 0);
      const score = Math.max(0, positive - negative);
      const hasDirectEvidence = (rule.directSymptoms ?? []).some((symptom) => selected.has(symptom));
      const evidenceQuality: DiagnosticEvidenceQuality = hasDirectEvidence
        ? 'direct'
        : contextualEvidence.length
          ? 'contextual'
          : 'pattern';

      let confidence: DiagnosticResult['confidence'] = score >= 3 && groups.size >= 2 ? 'medium' : 'low';
      if (score >= 6 && groups.size >= 2 && hasDirectEvidence && conflicts.length === 0) confidence = 'high';
      if (conflicts.length > 0 || absentDirect.length > 0) confidence = 'low';

      return {
        cause: rule.cause,
        confidence,
        evidenceQuality,
        score,
        evidence,
        contextualEvidence,
        conflicts: [...conflicts, ...absentDirect.map(code => `absent:${code}`)],
        verifyNext: rule.verifyNext,
      } satisfies DiagnosticResult;
    })
    .filter((result) => result.score > 0 && result.evidence.length > 0)
    .sort((a, b) => b.score - a.score || b.evidence.length - a.evidence.length)
    .slice(0, 4);
}

/** Verification is independent of ranking; unmeasured evidence never confirms a cause. */
export function verifyDifferential(results:DiagnosticResult[]){
 const first=results[0],second=results[1];
 const ambiguous=!!first&&!!second&&first.score-second.score<=1;
 const status=!first?'insufficient-evidence':ambiguous||first.conflicts.length?'ambiguous':'verification-required';
 return {status,ambiguous,confirmed:false as const,checks:[...new Set(results.flatMap(r=>r.verifyNext))]};
}

export function diagnosticEvidenceCatalog(){return rules.map(r=>({cause:r.cause,supports:Object.keys(r.supports),conflicts:Object.keys(r.conflicts),direct:[...(r.directSymptoms??[])]}));}
