// Conceptual photosynthetic plant cell; proportions are schematic, not measured.
export const cellParts=Object.freeze([
 {id:'wall',label:'Cell wall',description:'A cellulose-rich extracellular layer supports the cell and resists turgor pressure.',color:'#86ae56',opacity:.45},
 {id:'membrane',label:'Plasma membrane',description:'A selectively permeable boundary regulates transport between the cytoplasm and its surroundings.',color:'#4a9e83',opacity:.38},
 {id:'vacuole',label:'Central vacuole',description:'A membrane-bound compartment stores solutes and contributes to turgor pressure.',color:'#62bdd2',opacity:.82},
 {id:'nucleus',label:'Nucleus',description:'Contains most of the cell’s genetic material and participates in regulation of gene expression.',color:'#ab83c3',opacity:1},
 {id:'chloroplast',label:'Chloroplasts',description:'Perform photosynthesis; thylakoid membranes host light-dependent reactions.',color:'#67ad46',opacity:1},
 {id:'mitochondrion',label:'Mitochondria',description:'Participate in cellular respiration and ATP production.',color:'#d38a65',opacity:1}
].map(Object.freeze));
export function resolveCellPart(id){return cellParts.find(p=>p.id===id)||null;}
