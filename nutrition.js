// Grov kcal-uppskattning. Värden per 100 g är avrundade ungefärliga värden för vanliga
// svenska livsmedel (i linje med Livsmedelsverkets livsmedelsdatabas). Det är en uppskattning.
// [nyckelord (regex), kcal/100 g, protein g/100 g, gram per ml (densitet), gram per styck]
const FOODS = [
  // såser, smaksättare och konserver (före de bredare orden nedan)
  [/chutney/, 230, 0.6, 1.2, 0], [/sambal|chilisås|sriracha/, 60, 1.5, 1.05, 0], [/soja|soya|teriyaki|ostronsås|fisksås/, 60, 6, 1.1, 0],
  [/ketchup/, 110, 1.2, 1.15, 0], [/majonnäs|majonäs|aioli/, 700, 1, 0.95, 0], [/bearnaise/, 500, 1, 1.0, 0],
  [/pesto/, 450, 5, 1.0, 0], [/curry ?pasta|currypasta|red curry|green curry/, 150, 3, 1.0, 0],
  [/tacosås|salsa/, 40, 1.5, 1.05, 230], [/tomatsås|pastasås/, 60, 1.5, 1.05, 500], [/barbecuesås|bbq/, 170, 1, 1.15, 0],
  [/kvarg/, 65, 11, 1.05, 0], [/keso|cottage/, 90, 12, 1.0, 250], [/turkisk yoghurt|grekisk yoghurt/, 120, 6, 1.05, 0],
  [/havredryck|sojadryck|mandeldryck/, 45, 1, 1.03, 0], [/glass/, 200, 3.5, 0.6, 0], [/choklad/, 540, 7, 0.6, 0],
  [/jordnötssmör/, 600, 25, 1.0, 0], [/jordnöt/, 590, 26, 0.6, 0], [/sesamfrö|solrosfrö|pumpafrö|frön/, 580, 22, 0.6, 0],
  [/quinoa|bulgur|couscous/, 360, 13, 0.75, 0], [/mango/, 60, 0.8, 0.6, 200], [/ananas/, 50, 0.5, 0.6, 0], [/russin/, 300, 3, 0.6, 0],
  [/räkor|scampi/, 90, 19, 0.6, 0], [/ugnsbakad|grillad kyckling|kycklingklubb|kycklinglår/, 190, 20, 0, 120],
  [/chorizo|salami/, 400, 22, 0, 0], [/falukorv/, 230, 10, 0, 800], [/prinskorv|grillkorv|wienerkorv/, 230, 11, 0, 50],
  [/lövbiff|entrecote|ryggbiff/, 150, 22, 0, 0], [/lamm/, 230, 18, 0, 0], [/vilt|älg|hjort/, 120, 22, 0, 0],
  [/sill/, 200, 12, 0, 0], [/makrill/, 250, 18, 0, 0], [/kräftor|krabba|musslor/, 80, 15, 0, 0],
  [/purjo/, 30, 1.5, 0.3, 200], [/selleri/, 20, 1, 0.5, 50], [/kål|grönkål|vitkål|rödkål|brysselkål/, 30, 2, 0.3, 800],
  [/rödbet/, 40, 1.5, 0.6, 100], [/aubergine/, 22, 1, 0, 300], [/bönor|kikärt|linser/, 110, 7, 0.75, 400],
  [/sötmandel|hasselnöt|valnöt|pecan/, 650, 15, 0.55, 0], [/kokos/, 650, 7, 0.4, 0],
  [/potatismos/, 100, 2, 1.0, 0], [/pommes/, 250, 3, 0, 0], [/gnocchi/, 150, 4, 0, 0],
  [/buljong|fond|vatten|vin\b|salt|peppar|krydd|pulver|senap|ättika|vinäger|soja/, 0, 0, 1.0, 0],
  [/vitlök/, 140, 6, 0.6, 5], [/sötpotatis/, 85, 1.6, 0, 250],
  [/vispgrädde/, 300, 2, 1.0, 0], [/matlagningsgrädde|matgrädde/, 150, 3, 1.0, 0], [/kaffegrädde/, 120, 3, 1.0, 0],
  [/gräddfil/, 200, 3, 1.0, 0], [/crème fraiche|creme fraiche/, 290, 2.5, 1.0, 0], [/kokosmjölk/, 180, 2, 1.0, 400],
  [/filmjölk|yoghurt/, 60, 3.5, 1.0, 0], [/mjölk/, 50, 3.5, 1.03, 0],
  [/smör|margarin/, 740, 0.5, 0.95, 0], [/olja/, 900, 0, 0.92, 0],
  [/parmesan/, 400, 35, 0.4, 0], [/mozzarella/, 250, 18, 0.5, 125], [/fetaost/, 270, 17, 0.6, 150], [/halloumi/, 320, 22, 0.6, 200],
  [/(^|\s)(riven |rivd )?ost(\s|$)|ost,|cheddar|prästost|grevé|herrgård|västerbotten/, 350, 27, 0.45, 0], [/ägg/, 140, 12.5, 1.0, 55],
  [/bacon/, 400, 14, 0, 0], [/korv/, 250, 11, 0, 0], [/skinka/, 120, 19, 0, 0],
  [/kycklingfilé|kycklingbröst/, 110, 23, 0, 130], [/kyckling/, 170, 20, 0, 0],
  [/köttfärs|nötfärs/, 230, 19, 0, 0], [/blandfärs/, 250, 17, 0, 0], [/färs/, 220, 18, 0, 0],
  [/fläskfilé/, 120, 22, 0, 0], [/fläsk/, 250, 17, 0, 0], [/biff|oxfilé|nötkött|högrev/, 170, 21, 0, 0],
  [/lax/, 200, 20, 0, 125], [/torsk|sej|kolja|vit fisk/, 80, 18, 0, 125], [/räkor/, 90, 19, 0, 0], [/tonfisk/, 110, 25, 0, 0],
  [/tofu/, 130, 13, 0, 0], [/bönor|kikärt|linser/, 110, 7, 0.75, 400],
  [/vetemjöl|mjöl/, 350, 10, 0.6, 0], [/socker/, 400, 0, 0.85, 0], [/honung|sirap/, 310, 0.3, 1.4, 0],
  [/ris/, 350, 7, 0.85, 0], [/pasta|spagetti|makaron|penne|nudlar|lasagneplattor/, 360, 12, 0.4, 0],
  [/havregryn/, 370, 13, 0.35, 0], [/ströbröd/, 380, 12, 0.45, 0], [/bröd/, 250, 8, 0, 40], [/tortilla/, 300, 8, 0, 40],
  [/potatis/, 75, 2, 0, 100],
  [/lök/, 35, 1, 0.6, 100], [/morot|morötter/, 35, 0.8, 0.6, 70],
  [/tomatpuré/, 90, 4, 1.1, 0], [/krossade tomater|passerade tomater/, 25, 1.2, 1.0, 400], [/tomat/, 20, 0.9, 0.6, 100],
  [/paprika(?!pulver)/, 30, 1, 0.5, 150], [/gurka/, 12, 0.7, 0, 300], [/zucchini|squash/, 17, 1.2, 0, 250],
  [/broccoli|blomkål/, 30, 3, 0.3, 400], [/spenat|sallad|ruccola/, 20, 2.5, 0.1, 0], [/champinjon|svamp/, 25, 3, 0.4, 0],
  [/majs/, 90, 3, 0.7, 300], [/ärtor/, 75, 5.5, 0.65, 0], [/avokado/, 200, 2, 0, 150], [/citron|lime/, 30, 1, 1.0, 100],
  [/äpple/, 50, 0.3, 0, 150], [/banan/, 90, 1.1, 0, 120], [/nötter|mandel|cashew/, 600, 20, 0.55, 0],
  [/bröst|filé/, 120, 22, 0, 130], // generell reserv
];

const VOL_ML = { ml: 1, cl: 10, dl: 100, l: 1000, krm: 1, tsk: 5, msk: 15 };
const MASS_G = { g: 1, hg: 100, kg: 1000 };
const PACK_G = { förp: 400, burk: 400, paket: 400 };

function lookup(name) {
  const n = name.toLowerCase();
  return FOODS.find(([re]) => re.test(n));
}

function grams(ing, food) {
  const a = ing.amount;
  if (a == null) return 0;
  const u = (ing.unit || '').toLowerCase();
  if (MASS_G[u]) return a * MASS_G[u];
  if (VOL_ML[u]) return a * VOL_ML[u] * (food[3] || 1);
  if (PACK_G[u]) return a * (food[4] || PACK_G[u]);
  if (u === 'klyfta') return a * 5;
  if (!u || u === 'st') return a * (food[4] || 100);
  return 0;
}

// Returnerar { perPortion, total, proteinPerPortion, proteinTotal, missing } eller null.
// missing = ingredienser med mängd som inte kändes igen (då är summan ofullständig).
export function estimateKcal(recipe) {
  let total = 0, protein = 0, counted = 0;
  const missing = [];
  for (const ing of recipe.ingredients || []) {
    const food = lookup(ing.name || '');
    if (!food) { if (ing.amount != null && ing.name) missing.push(ing.name); continue; }
    if (food[1] === 0) continue;
    const g = grams(ing, food);
    if (g > 0) { total += (g * food[1]) / 100; protein += (g * food[2]) / 100; counted++; }
  }
  if (!counted) return null;
  const sv = recipe.servings || 1;
  return {
    total: Math.round(total), perPortion: Math.round(total / sv / 10) * 10,
    proteinTotal: Math.round(protein), proteinPerPortion: Math.round(protein / sv),
    missing,
  };
}
