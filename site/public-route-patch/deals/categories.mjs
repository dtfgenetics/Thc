// Shared, browser-safe catalog. Classification is not evidence of product eligibility.
export const categories=Object.freeze([
  ['media','Soil, growing media and amendments'],
  ['containers','Pots, containers, trays and bags'],
  ['testing','Testing, meters and laboratory services'],
  ['structures','Tents, greenhouses and shelving'],
  ['irrigation','Watering, pumps and irrigation'],
  ['water-treatment','Water filters and treatment equipment'],
  ['lighting','General horticultural lighting'],
  ['environment','Ventilation and environmental equipment'],
  ['tools','Hand tools and garden equipment'],
  ['safety','Protective equipment and workplace safety'],
  ['cleaning','Cleaning and maintenance supplies'],
  ['monitoring','Sensors, timers and monitoring'],
  ['storage','Equipment storage and organization'],
  ['outdoor','Outdoor gardening supplies'],
  ['repair','Replacement parts and accessories'],
  ['education','Gardening books and educational materials']
].map(pair=>Object.freeze(pair)));
export const isCategory=value=>typeof value==='string'&&categories.some(([key])=>key===value);
export const categoryLabel=value=>categories.find(([key])=>key===value)?.[1]??null;
