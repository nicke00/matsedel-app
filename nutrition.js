// Ungefärlig kcal- och proteinuppskattning. Värdena per 100 g är avrundade och i linje med
// vanliga värden i Livsmedelsverkets livsmedelsdatabas. Det är en uppskattning, inte exakt.
//
// Rad: 'nyckelord|synonym|...': [kcal/100 g, protein g/100 g, gram per ml, gram per styck/förp]
// Matchning: längsta nyckelord som finns i ingrediensnamnet vinner, annars ungefärlig träff.
const TABLE = {
  // --- Mejeri ---
  'vispgrädde|grädde 40|40% grädde|tjock grädde': [340, 2, 1.0, 0],
  'grädde|gräddskvätt': [300, 2, 1.0, 0],
  'matlagningsgrädde|matgrädde|grädde 15|15% grädde|lätt grädde': [150, 3, 1.0, 0],
  'kaffegrädde|grädde 12': [120, 3, 1.0, 0],
  'havregrädde|sojagrädde|ikaffe|växtbaserad grädde|oatly': [150, 1, 1.0, 0],
  'crème fraiche|creme fraiche|cremefraiche|fraiche': [290, 2.5, 1.0, 200],
  'lätt crème fraiche|lätt creme fraiche': [150, 3, 1.0, 200],
  'gräddfil': [200, 3, 1.0, 300],
  'turkisk yoghurt|grekisk yoghurt': [120, 6, 1.05, 0],
  'yoghurt|filmjölk|a-fil|kefir': [60, 3.5, 1.03, 0],
  'kvarg': [65, 11, 1.05, 500],
  'keso|cottage cheese|cottagecheese': [90, 12, 1.0, 250],
  'mjölk|standardmjölk|mellanmjölk|lättmjölk': [50, 3.5, 1.03, 0],
  'havredryck|havremjölk|sojadryck|sojamjölk|mandeldryck|växtdryck': [45, 1, 1.03, 0],
  'kokosmjölk|kokosgrädde': [180, 2, 1.0, 400],
  'smör|bregott|margarin|matfett|flytande margarin': [720, 0.5, 0.95, 0],
  'olja|olivolja|rapsolja|solrosolja|sesamolja|kokosolja': [900, 0, 0.92, 0],
  'ost|riven ost|hårdost|prästost|herrgård|grevé|västerbotten|cheddar|gouda|emmentaler|gratängost': [380, 27, 0.4, 0],
  'parmesan|parmigiano|grana padano|pecorino': [400, 35, 0.4, 0],
  'mozzarella|burrata': [250, 18, 0.5, 125],
  'fetaost|feta|salladsost|vitost': [270, 17, 0.6, 150],
  'halloumi|grillost': [320, 22, 0.6, 200],
  'färskost|philadelphia|mascarpone|cream cheese': [250, 6, 1.0, 200],
  'getost|chevre|brie|camembert|ädelost|gorgonzola|blåmögelost': [330, 20, 0.5, 0],
  'ricotta': [150, 10, 1.0, 250],
  'ägg|ägget|äggula|äggvita': [140, 12.5, 1.0, 55],
  // --- Fågel ---
  'kyckling|kycklingkött|strimlad kyckling': [150, 21, 0, 0],
  'kycklingfilé|kycklingbröst|kycklinginnerfilé|innerfilé': [110, 23, 0, 130],
  'kycklinglår|kycklinglårfilé|lårfilé|kycklingben|kycklingklubba|kycklingklubbor|klubbor|kycklingvingar|kycklingvinge|kycklingvingarna': [180, 19, 0, 120],
  'hel kyckling|grillad kyckling|grillkyckling': [190, 20, 0, 1200],
  'kycklingfärs': [150, 18, 0, 0],
  'kalkon|kalkonfilé|kalkonbröst': [110, 24, 0, 0],
  'anka|ankbröst': [200, 19, 0, 0],
  // --- Kött ---
  'köttfärs|nötfärs|blandfärs|färs': [230, 18, 0, 0],
  'fläskfärs': [250, 17, 0, 0],
  'lammfärs': [250, 17, 0, 0],
  'högrev|grytbitar|nötkött|oxkött|rostbiff|biff|lövbiff|entrecote|ryggbiff|oxfilé|flankstek|innanlår': [170, 21, 0, 0],
  'fläskfilé': [120, 22, 0, 400],
  'fläskkotlett|kotlett|karré|fläskkarré|fläskytterfilé|fläskkött|fläsk': [220, 19, 0, 150],
  'sidfläsk|rimmat fläsk|stekfläsk|fläsksida': [450, 13, 0, 0],
  'pulled pork|bogfläsk': [230, 18, 0, 0],
  'lamm|lammkött|lammstek|lammracks|lammkotlett': [230, 18, 0, 0],
  'viltkött|älg|hjort|rådjur|renskav|viltfärs': [120, 22, 0, 0],
  'kalv|kalvkött|kalvfärs': [150, 20, 0, 0],
  'bacon|baconskivor': [400, 14, 0, 0],
  'skinka|kokt skinka|rökt skinka|kassler|prosciutto|parmaskinka|serranoskinka': [140, 20, 0, 0],
  'korv|falukorv|prinskorv|grillkorv|wienerkorv|kabanoss|isterband': [250, 11, 0, 0],
  'chorizo|salami|pepperoni': [400, 22, 0, 0],
  'leverpastej': [250, 10, 0, 0],
  'köttbullar': [230, 14, 0, 15],
  'hamburgare|burgare': [250, 17, 0, 125],
  // --- Fisk och skaldjur ---
  'lax|laxfilé|rökt lax|gravad lax|varmrökt lax': [200, 20, 0, 125],
  'torsk|torskfilé|torskrygg|sej|kolja|vitfisk|vit fisk|gös|abborre|tilapia|pangasius|hoki|kummel|fiskfilé|fisk': [80, 18, 0, 125],
  'rödspätta|spätta|sjötunga|piggvar|hälleflundra': [90, 18, 0, 125],
  'regnbåge|röding': [150, 20, 0, 125],
  'makrill|sill|strömming|inlagd sill': [220, 16, 0, 0],
  'tonfisk': [110, 25, 0, 150],
  'räkor|räka|scampi|jätteräkor|handskalade räkor': [90, 19, 0.6, 0],
  'kräftor|krabba|hummer|musslor|blåmusslor|bläckfisk|calamares|pilgrimsmusslor': [80, 15, 0, 0],
  'fiskpinnar|panerad fisk': [200, 12, 0, 25],
  'kaviar|stenbitsrom|löjrom': [250, 15, 1.0, 0],
  // --- Vegetariskt protein ---
  'tofu': [130, 13, 0, 400],
  'quorn|sojafärs|vegofärs|vegansk färs|växtbaserad färs|oumph|vegobitar|sojabitar|filébitar': [170, 18, 0, 0],
  'tempeh': [190, 19, 0, 0],
  'bönor|kidneybönor|vita bönor|svarta bönor|bruna bönor|borlottibönor|edamame': [110, 7, 0.75, 400],
  'kikärtor|kikärter|kikärt': [140, 7, 0.75, 400],
  'linser|röda linser|gröna linser|belugalinser': [120, 9, 0.8, 0],
  'torkade linser|torkade bönor|torkade kikärtor': [340, 23, 0.85, 0],
  'hummus': [250, 7, 1.0, 0],
  'jordnötssmör': [600, 25, 1.0, 0],
  'jordnötter|jordnöt|cashew|cashewnötter|mandel|mandlar|nötter|hasselnötter|valnötter|pecannötter|pistage': [600, 20, 0.55, 0],
  'sesamfrön|solrosfrön|pumpafrön|chiafrön|linfrön|frön': [550, 22, 0.6, 0],
  // --- Spannmål, ris, pasta, bröd ---
  'ris|jasminris|basmatiris|fullkornsris|långkornigt ris|arborioris|risottoris|sushiris': [350, 7, 0.85, 0],
  'kokt ris': [130, 2.7, 0.75, 0],
  'pasta|spaghetti|spagetti|makaroner|penne|fusilli|tagliatelle|lasagneplattor|farfalle|rigatoni|linguine|orzo|tortellini|ravioli': [360, 12, 0.4, 0],
  'nudlar|äggnudlar|risnudlar|glasnudlar|udon|ramen': [360, 10, 0.4, 0],
  'couscous|bulgur|matvete|quinoa|korngryn': [360, 12, 0.75, 0],
  'havregryn|müsli|granola': [370, 13, 0.35, 0],
  'vetemjöl|mjöl|rågmjöl|grahamsmjöl|dinkelmjöl|majsstärkelse|maizena|potatismjöl': [350, 10, 0.6, 0],
  'ströbröd|panko': [380, 12, 0.45, 0],
  'bröd|limpa|formbröd|baguette|ciabatta|surdegsbröd|rostbröd|hamburgerbröd|pitabröd|naanbröd|naan': [260, 8, 0, 40],
  'tortilla|tortillabröd|wraps|tunnbröd': [300, 8, 0, 40],
  'knäckebröd': [350, 10, 0, 12],
  'pizzadeg|smördeg|pajdeg|pajskal': [350, 7, 0, 0],
  'tacoskal': [480, 6, 0, 12],
  'gnocchi': [150, 4, 0, 0],
  // --- Potatis och rotfrukter ---
  'potatis|färskpotatis|fast potatis|mjölig potatis|klyftpotatis': [75, 2, 0.7, 100],
  'sötpotatis': [85, 1.6, 0.7, 250],
  'potatismos': [100, 2, 1.0, 0],
  'pommes|pommes frites': [250, 3, 0, 0],
  'morot|morötter': [35, 0.8, 0.6, 70],
  'palsternacka|rotselleri|kålrot|rödbeta|rödbetor|jordärtskocka': [40, 1.5, 0.6, 150],
  // --- Grönsaker ---
  'lök|gul lök|rödlök|schalottenlök|silverlök|salladslök|vårlök|purjolök|purjo': [35, 1.2, 0.6, 100],
  'vitlök|vitlöksklyfta|vitlöksklyftor': [140, 6, 0.6, 5],
  'tomat|tomater|körsbärstomater|cocktailtomater|plommontomater': [20, 0.9, 0.6, 100],
  'krossade tomater|passerade tomater|tomatkross|tomatpassata|hela tomater|tomater på burk': [25, 1.2, 1.0, 400],
  'tomatpuré|tomatpure': [90, 4, 1.1, 0],
  'soltorkade tomater': [200, 5, 0.6, 0],
  'paprika|röd paprika|gul paprika|grön paprika|spetspaprika': [30, 1, 0.5, 150],
  'gurka|slanggurka': [12, 0.7, 0.5, 300],
  'zucchini|squash|aubergine': [20, 1.2, 0.5, 250],
  'broccoli|blomkål|romanesco|broccolini': [30, 3, 0.3, 400],
  'kål|vitkål|rödkål|spetskål|savoykål|grönkål|brysselkål|pak choi|salladskål': [30, 2, 0.3, 800],
  'spenat|bladspenat|sallad|isbergssallad|romansallad|ruccola|babyspenat|mangold': [20, 2.5, 0.1, 0],
  'champinjoner|champinjon|svamp|kantareller|skogssvamp|shiitake|portabello|ostronskivling': [25, 3, 0.4, 0],
  'majs|majskorn|majskolv': [90, 3, 0.7, 300],
  'ärtor|gröna ärtor|sockerärtor|haricots verts|gröna bönor|brytbönor|frysta grönsaker|wokgrönsaker': [60, 4, 0.6, 0],
  'avokado': [200, 2, 0, 150],
  'oliver': [150, 1, 0.6, 0],
  'kapris|jalapeño|jalapeno|chilifrukt|ingefära': [30, 1.5, 0.6, 10],
  'sparris': [20, 2.5, 0, 20],
  'fänkål|selleri|blekselleri|stjälkselleri': [20, 1, 0.5, 50],
  // --- Frukt och bär ---
  'äpple|äpplen|päron': [50, 0.3, 0.6, 150],
  'banan|bananer': [90, 1.1, 0, 120],
  'citron|lime|apelsin|clementin|grapefrukt': [35, 1, 1.0, 100],
  'citronsaft|limesaft|pressad citron|apelsinjuice|juice': [30, 0.4, 1.0, 0],
  'mango|ananas|melon|vattenmelon|kiwi|persika|nektarin|plommon|druvor|vindruvor': [55, 0.7, 0.6, 200],
  'bär|blåbär|hallon|jordgubbar|lingon|frysta bär': [45, 0.8, 0.6, 0],
  'russin|dadlar|torkad frukt': [300, 3, 0.6, 0],
  'kokosflingor|riven kokos': [650, 7, 0.4, 0],
  // --- Såser och smaksättare ---
  'chutney|mango chutney|mangochutney': [230, 0.6, 1.2, 0],
  'sambal|sambal oelek|chilisås|sriracha|sweet chili|sweet chilisås': [80, 1.5, 1.1, 0],
  'soja|soya|sojasås|soyasås|japansk soja|teriyaki|ostronsås|fisksås|hoisin': [70, 5, 1.1, 0],
  'ketchup': [110, 1.2, 1.15, 0],
  'majonnäs|majonäs|aioli|remoulad|bearnaise|hollandaise': [600, 1, 0.95, 0],
  'pesto|rött pesto|grönt pesto': [450, 5, 1.0, 0],
  'currypasta|röd currypasta|grön currypasta|tikka masala|curry paste': [150, 3, 1.0, 0],
  'tacosås|salsa': [40, 1.5, 1.05, 230],
  'tomatsås|pastasås|pizzasås|marinara': [60, 1.5, 1.05, 500],
  'barbecuesås|bbq-sås|bbq sås|grillsås': [170, 1, 1.15, 0],
  'senap|dijonsenap|grovkornig senap': [100, 6, 1.05, 0],
  'socker|strösocker|farinsocker|råsocker|florsocker': [400, 0, 0.85, 0],
  'honung|sirap|lönnsirap|agavesirap|ljus sirap|mörk sirap': [310, 0.3, 1.4, 0],
  'sylt|marmelad|lingonsylt': [200, 0.4, 1.3, 0],
  'choklad|mörk choklad|mjölkchoklad|kakao': [540, 7, 0.6, 0],
  'glass|vaniljglass': [200, 3.5, 0.6, 0],
  // --- Försumbart (räknas inte) ---
  'buljong|fond|buljongtärning|kycklingfond|grönsaksfond|kalvfond|vatten|salt|flingsalt|peppar|svartpeppar|vitpeppar|krydda|kryddor|kryddmix|tacokrydda|paprikapulver|curry|currypulver|spiskummin|kummin|kanel|kardemumma|muskot|nejlika|oregano|timjan|basilika|rosmarin|dragon|persilja|dill|gräslök|koriander|mynta|lagerblad|chiliflakes|chilipulver|cayennepeppar|gurkmeja|garam masala|vinäger|ättika|vitvinsvinäger|balsamvinäger|bakpulver|bikarbonat|jäst|vaniljsocker|vanilj|gelatin|citronskal|limeskal|worcestershiresås|tabasco|vitt vin|rött vin|vin|öl': [0, 0, 1.0, 0],
  // --- Utökat register (2026-12-06): fler vanliga varor i svenska recept ---
  'chili|chilifrukt|röd chili|grön chili|jalapeño|jalapeños|habanero': [40, 2, 0, 15],
  'västerbottensost|gruyère|grevéost|herrgårdsost|emmentaler|manchego|pecorino|gouda|edamer|brie|chèvre|getost|blåmögelost|gorgonzola|grana padano': [400, 27, 0.45, 0],
  'cottage cheese|kvarg|skyr|grekisk yoghurt|turkisk yoghurt|matlagningsyoghurt': [90, 10, 1.05, 0],
  'pärlsocker|rörsocker|muscovadosocker|kokossocker': [390, 0, 0.85, 0],
  'pinjenötter|solroskärnor|pumpakärnor|linfrön|chiafrön|hampafrön|pistagenötter|pekannötter|paranötter|macadamianötter': [580, 20, 0.6, 0],
  'sweet chilisås|sweet chili|chilisås|sriracha|sambal oelek|harissa|gochujang|chipotlepasta|currypasta|röd currypasta|grön currypasta|tomatpesto': [150, 2, 1.1, 0],
  'tahini|jordnötssmör|mandelsmör': [600, 20, 1.0, 0],
  'aioli|bearnaisesås|hollandaisesås|tzatziki|guacamole|salsa|dressing|vinägrett|caesardressing|tapenade|hummus|baba ganoush': [250, 3, 1.0, 0],
  'bbq-sås|bbqsås|grillsås|teriyakisås|hoisinsås|ostronsås|fisksås|chutney|mangochutney|soja light|ketjap manis': [150, 2, 1.15, 0],
  'soltorkade tomater|oliver|kalamataoliver|kapris|cornichons|inlagd gurka|syltlök|pickles|rostad paprika': [120, 2, 0, 0],
  'haricots verts|bondbönor|edamamebönor|sojabönor|vaxbönor|bönor i tomatsås|borlottibönor|cannellinibönor|pintobönor': [80, 7, 0, 0],
  'ostronsvamp|shiitake|portabello|trattkantareller|karljohansvamp|skogssvamp|svampmix': [30, 3, 0, 0],
  'fänkål|blekselleri|selleri|sparris|kronärtskocka|rädisor|rädisa|pak choi|mangold|endive|vattenkrasse|kålrabbi|jordärtskocka|rotfrukter|majrova|savoykål|salladskål|böngroddar|sockerärtor': [25, 2, 0, 100],
  'pumpa|butternutpumpa|hokkaidopumpa|squash': [35, 1, 0, 800],
  'granatäpple|kiwi|melon|vattenmelon|honungsmelon|persika|nektarin|plommon|vindruvor|druvor|fikon|aprikos|aprikoser|körsbär|passionsfrukt|papaya|clementin|clementiner|mandarin|grapefrukt|rabarber|krusbär|vinbär|björnbär|tranbär': [50, 1, 0, 120],
  'torkade aprikoser|torkade tranbär|torkade fikon|katrinplommon|torkad frukt': [280, 3, 0, 0],
  'kokosflingor|riven kokos|kokos': [660, 6, 0.35, 0],
  'filodeg|pajdeg|pizzadeg|smördeg|mördeg|wrap|wraps|tortilla|pitabröd|naanbröd|baguette|ciabatta|surdegsbröd|rostbröd|fralla|frallor|tunnbröd|korvbröd|levain|focaccia|bröd': [270, 8, 0, 60],
  'gnocchi|ravioli|tortellini|färsk pasta|färsk lasagne': [180, 6, 0, 0],
  'glasnudlar|udonnudlar|ramennudlar|risnudlar|äggnudlar|sobanudlar|vetenudlar|nudlar': [350, 10, 0, 0],
  'polenta|mannagryn|majsmjöl|rismjöl|mandelmjöl|kokosmjöl|grahamsmjöl|fullkornsmjöl|havremjöl|dinkelmjöl|rågmjöl|speltmjöl|durumvete|semolina': [350, 11, 0.55, 0],
  'risottoris|arborioris|sushiris|fullkornsris|vildris|råris|jasminris|basmatiris|parboiled ris': [350, 7, 0.85, 0],
  'matvete|korngryn|dinkel|bovete|hirs|freekeh': [350, 12, 0.8, 0],
  'fiskpinnar|fiskbullar|surimi|crabsticks': [170, 11, 0, 0],
  'rökt lax|gravad lax|varmrökt lax|kallrökt lax|lax i skivor': [200, 22, 0, 0],
  'ansjovis|sardeller|sardiner|kaviar|löjrom|stenbitsrom|rom|matjessill|inlagd sill|sill': [200, 15, 0, 0],
  'kycklingvingar|kycklingben|hel kyckling|kalkonfilé|kalkonbröst|kalkon|anka|ankbröst|anklår|majskyckling': [190, 21, 0, 0],
  'pulled pork|revbensspjäll|fläskytterfilé|fläskkotlett|kotletter|fläsksida|pancetta|prosciutto|serranoskinka|parmaskinka|lufttorkad skinka|kokt skinka|rökt skinka|salsiccia|medisterkorv|grillkorv|wienerkorv|kabanoss|isterband|rökt korv|frukostkorv|bratwurst|nduja': [280, 16, 0, 0],
  'lammstek|lammfilé|lammracks|lammkotletter|lammkött|lammbog|älgfärs|viltfärs|hjortfärs|renskav|älgkött|hjortkött|rådjur|vildsvin|viltkött': [170, 21, 0, 0],
  'oxbringa|fransyska|rostbiff|ryggbiff|flankstek|lövbiff|grytbitar|innanlår|tjälknöl|kalvfilé|kalvkött|kalvfärs|nötkött|högrevsfärs|biff|biffkött|oxkött|entrecôte|ribeye|sirloin|picanha|black angus': [170, 21, 0, 0],
  'tempeh|seitan|sojabitar|sojastrimlor|oumph|vegobitar|vegokorv|vegobullar|sojafärs|ärtprotein|formbar vegofärs': [180, 18, 0, 0],
  'mandelmassa|marsipan|nutella|kolasås|dulce de leche|lemon curd|chokladknappar|chokladbitar|vit choklad|blockchoklad|kakaonibs|strössel|digestivekex|mariekex|ballerinakex|havrekex|kex': [460, 6, 0.9, 0],
  'kondenserad mjölk|kondensmjölk|mjölkpulver': [320, 8, 1.3, 0],
  'kokosolja|sesamolja|jordnötsolja|solrosolja|tryffelolja|chiliolja|avokadoolja|stekfett|ghee|smält smör|flytande margarin|matfett': [880, 0, 0.92, 0],
  'äppelcidervinäger|risvinäger|sherryvinäger|rödvinsvinäger|champagnevinäger|äppelcidervinäger|mirin|sake': [20, 0, 1.0, 0],
  'grönsaksbuljong|köttbuljong|kycklingbuljong|hönsbuljong|fiskbuljong|oxfond|fiskfond|hummerfond|svampfond|skaldjursfond|viltfond|buljongpulver|köttbuljongtärning|kycklingbuljongtärning|grönsaksbuljongtärning|fiskbuljongtärning|kalvbuljong|rödvin|vitvin|torrt vitt vin|rosévin|portvin|marsala|sherry|cognac|konjak|kryddpeppar|anis|stjärnanis|fänkålsfrö|senapsfrö|kryddnejlika|saffran|vaniljstång|vaniljpulver|cajunkrydda|zaatar|ras el hanout|fem kryddor|rökt paprikapulver|kycklingkrydda|grillkrydda|örtsalt|citronpeppar|mejram|salvia|chilipeppar|torkad timjan|torkad oregano|torkad basilika|lökpulver|vitlökspulver|ingefärspulver|korianderfrö|fänkål frö|kummin|svartkummin|sumak|bbq-krydda|pizzakrydda|gulaschkrydda|currykrydda|chilikrydda|pepparrot|wasabi|gelatinblad|agar agar|citronsyra|pektin|natron|hjorthornssalt|vaniljextrakt|mandelessens|rosenvatten|kaffe|espresso|te|isbitar': [0, 0, 1.0, 0],
};

// ---------- Uppslag ----------
const ENTRIES = [];
for (const [keys, v] of Object.entries(TABLE)) for (const k of keys.split('|')) ENTRIES.push([k, v]);

const norm = (s) => s.toLowerCase().replace(/['´`]e/g, 'e').replace(/[éèê]/g, 'e').replace(/[îï]/g, 'i').replace(/[ôò]/g, 'o').replace(/[àâ]/g, 'a').replace(/ç/g, 'c')
  .replace(/\(.*?\)/g, ' ').replace(/\b(färska?|frysta?|finhackade?|hackade?|skivade?|tärnade?|rivna?|riven|rensade?|skalade?|ekologiska?)\s/g, ' ').replace(/[^a-zåäö0-9% -]/g, ' ').replace(/\s+/g, ' ').trim();
for (const e of ENTRIES) e[0] = norm(e[0]);
ENTRIES.sort((a, b) => b[0].length - a[0].length); // längsta nyckelord först

function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

const memo = new Map();
// Returnerar [nyckelord, värden] eller null
function lookupEntry(name) {
  const n = norm(name || '');
  if (memo.has(n)) return memo.get(n);
  let hit = null;
  // 1) längsta nyckelord som finns i namnet (fångar sammansättningar som "kycklinglårfilé")
  const padded = ' ' + n + ' ';
  hit = ENTRIES.find(([k]) => (k.length <= 3 ? padded.includes(' ' + k + ' ') : n.includes(k))) || null;
  // 2) ungefärlig träff per ord: böjningar och stavfel ("kycklingen", "tomatter", "graddfil")
  if (!hit) {
    const single = ENTRIES.filter(([k]) => k.length >= 4 && !k.includes(' '));
    const words = n.split(' ').filter((w) => w.length >= 4).sort((a, b) => b.length - a.length);
    for (const w of words) {
      const stem = w.replace(/(arna|orna|erna|en|et|na|ar|or|er)$/, '');
      hit = single.find(([k]) => k === w || k === stem);
      if (!hit) {
        let best = null, bestD = 9;
        for (const e of single) {
          const max = e[0].length >= 7 ? 2 : 1;
          if (e[0][0] !== w[0]) continue; // stavfel tillåts inte i första bokstaven (lökpulver ≠ bakpulver)
          const d = editDistance(w, e[0], max);
          if (d <= max && d < bestD) { best = e; bestD = d; }
        }
        hit = best;
      }
      if (!hit && stem.length >= 5) {
        hit = single.filter(([k]) => k.startsWith(stem)).sort((a, b) => a[0].length - b[0].length)[0] || null;
      }
      if (hit) break;
    }
  }
  memo.set(n, hit || null);
  return hit || null;
}
export const lookup = (name) => lookupEntry(name)?.[1] || null;

// För inköpslistan: samma vara under ett namn, även med olika stavning och böjning
const SHOP_ALIAS = {
  tomat: 'tomater', morot: 'morötter', vitlök: 'vitlöksklyftor', vitlöksklyfta: 'vitlöksklyftor',
  // olika delar är olika varor; bara "kyckling" utan del gissas vara kycklingfilé
  kyckling: 'kycklingfilé', kycklingbröst: 'kycklingfilé', kycklingkött: 'kycklingfilé', 'strimlad kyckling': 'kycklingfilé',
  lårfilé: 'kycklinglårfilé', innerfilé: 'kycklinginnerfilé', färs: 'köttfärs',
  'gul lök': 'lök', champinjon: 'champinjoner', räka: 'räkor', ägget: 'ägg', bananer: 'banan', äpplen: 'äpple',
  kikärter: 'kikärtor', kikärt: 'kikärtor', spaghetti: 'spagetti', matgrädde: 'matlagningsgrädde',
  'creme fraiche': 'crème fraiche', cremefraiche: 'crème fraiche', fraiche: 'crème fraiche', soya: 'soja',
  'sojasås': 'soja', 'soyasås': 'soja', majonäs: 'majonnäs', 'tomatpure': 'tomatpuré', jordnöt: 'jordnötter',
  mandel: 'mandlar', 'körsbärstomater': 'körsbärstomater',
};
const ALIAS_N = Object.fromEntries(Object.entries(SHOP_ALIAS).map(([k, v]) => [norm(k), v]));
// normaliserat nyckelord -> originalstavning (med accenter) för visning
const PRETTY = {};
for (const keys of Object.keys(TABLE)) for (const k of keys.split('|')) PRETTY[norm(k)] ||= k;
// Strängare matchning för inköpslistan: bara hela ord/fraser, böjningar och små stavfel.
// Aldrig delord ("lökpulver" ska inte bli "bakpulver"). Hellre en egen rad än fel ihopslagning.
const shopMemo = new Map();
function shopEntry(name) {
  const n = norm(name || '');
  if (shopMemo.has(n)) return shopMemo.get(n);
  const padded = ' ' + n + ' ';
  let hit = ENTRIES.find(([k]) => padded.includes(' ' + k + ' ')) || null;
  if (!hit) {
    const words = n.split(' ').filter((w) => w.length >= 4).sort((a, b) => b.length - a.length);
    for (const w of words) {
      const stem = w.replace(/(arna|orna|erna|en|et|na|ar|or|er)$/, '');
      hit = ENTRIES.find(([k]) => k === w || k === stem || (ALIAS_N[w] && k === norm(ALIAS_N[w]))) || null;
      if (!hit && w.length >= 5) hit = ENTRIES.find(([k]) => !k.includes(' ') && k.length >= 5 && k.slice(0, 2) === w.slice(0, 2) && editDistance(w, k, 1) <= 1) || null;
      if (hit) break;
    }
  }
  shopMemo.set(n, hit);
  return hit;
}
export function shopInfo(name) {
  const e = shopEntry(name);
  if (!e) return null;
  const display = ALIAS_N[e[0]] || PRETTY[e[0]] || e[0];
  const target = lookupEntry(display) || e; // värden för varan vi slår ihop till
  return { key: norm(display), display, gPerMl: target[1][2] || 0, gPerPiece: target[1][3] || 0 };
}

// ---------- Mängd i gram ----------
const VOL_ML = { ml: 1, cl: 10, dl: 100, l: 1000, krm: 1, tsk: 5, msk: 15 };
const MASS_G = { g: 1, hg: 100, kg: 1000 };
const PACK_G = { förp: 400, burk: 400, paket: 400, påse: 300, ask: 250 };

function grams(ing, v) {
  const a = ing.amount;
  if (a == null) return 0;
  const u = (ing.unit || '').toLowerCase();
  if (MASS_G[u]) return a * MASS_G[u];
  if (VOL_ML[u]) return a * VOL_ML[u] * (v[2] || 1);
  if (PACK_G[u]) return a * (v[3] || PACK_G[u]);
  if (u === 'klyfta') return a * 5;
  if (u === 'port') return a * 75; // portion torrvara (ris, pasta) ungefär
  if (u === 'skiva') return a * 20;
  if (u === 'nypa' || u === 'kvist' || u === 'knippe' || u === 'kruka') return 0;
  if (!u || u === 'st') return a * (v[3] || 100);
  return 0;
}

// Små mängder (kryddor, skvättar) är bara bonus och påverkar inte bedömningen
const isSmall = (ing) => ing.amount == null || ['krm', 'tsk', 'msk', 'nypa', 'kvist', 'klyfta', 'knippe', 'kruka'].includes((ing.unit || '').toLowerCase());

// Returnerar { perPortion, total, proteinPerPortion, proteinTotal, missing } eller null.
// missing = större ingredienser som inte kändes igen (då blir siffran något för låg).
export function estimateKcal(recipe) {
  let total = 0, protein = 0, counted = 0;
  const missing = [];
  for (const ing of recipe.ingredients || []) {
    const v = lookup(ing.name);
    if (!v) { if (!isSmall(ing) && ing.name) missing.push(ing.name); continue; }
    if (v[0] === 0) continue;
    const g = grams(ing, v);
    if (g > 0) { total += (g * v[0]) / 100; protein += (g * v[1]) / 100; counted++; }
  }
  if (!counted) return null;
  const sv = recipe.servings || 1;
  return {
    total: Math.round(total), perPortion: Math.round(total / sv / 10) * 10,
    proteinTotal: Math.round(protein), proteinPerPortion: Math.round(protein / sv),
    missing,
  };
}

// ---------- Proteintyp (för färgkodning) ----------
export const PROTEINS = {
  kyckling: { label: 'Kyckling', color: 'var(--p-chicken)' },
  nöt: { label: 'Nöt & lamm', color: 'var(--p-beef)' },
  fläsk: { label: 'Fläsk', color: 'var(--p-pork)' },
  färs: { label: 'Färs', color: 'var(--p-mince)' },
  fisk: { label: 'Fisk & skaldjur', color: 'var(--p-fish)' },
  vego: { label: 'Vegetariskt', color: 'var(--p-veg)' },
};
// Matchas mot normaliserad text (gemener, é → e), så skriv utan accenter: "oxfile", inte "oxfilé".
// \b fungerar inte med åäö i JS, därför (?<![a-zåäö]) och (?![a-zåäö]) som ordgräns.
// Ordningen spelar roll: färs före allt (hjortfärs = färs), kyckling före fläsk (kycklingkorv), fläsk före nöt (fläskgrytbitar).
const PROTEIN_RE = [
  ['färs', /färs|köttbull|hamburgare|burgare|pannbiff|järpar|frikadell|kåldolm|kebabkött|biffar(?![a-zåäö])/],
  ['kyckling', /kyckling|kalkon|(?<![a-zåäö])anka(?![a-zåäö])|ankbröst|anklår|(?<![a-zåäö])ank(?![a-zåäö])|(?<![a-zåäö])gås|lårfile|innerfile|klubbor|vingar|(?<![a-zåäö])höna(?![a-zåäö])|unghöns|pärlhöns|vaktel|broiler/],
  ['fisk', /lax|torsk|sej(?![a-zåäö])|(?<![a-zåäö])sej|kolja|fisk|gös|abborre|tilapia|pangasius|hoki|kummel|spätta|sjötunga|piggvar|hälleflundra|regnbåge|röding|makrill|(?<![a-zåäö])sill|strömming|tonfisk|räk|scampi|kräft|krabb|hummer|langust|mussl|ostron|pilgrim|bläckfisk|calamar|kaviar|stenbitsrom|löjrom|(?<![a-zåäö])rom(?![a-zåäö])|sardell|ansjovis|sardin|marulk|(?<![a-zåäö])sik(?![a-zåäö])|gädda|(?<![a-zåäö])ål(?![a-zåäö])|surimi|dorad|havskatt|bacalao|klippfisk|lutfisk/],
  ['fläsk', /fläsk|(?<![a-zåäö])gris|kotlett|karre|bacon|skinka|kassler|korv|isterband|kabanoss|chorizo|salami|pepperoni|prosciutto|pancetta|guanciale|lardo|salsiccia|nduja|coppa|pulled pork|revben|spjäll|pork/],
  ['nöt', /nöt|biff|högrev|grytbitar|(?<![a-zåäö])oxe?|oxfile|oxbringa|oxsvans|oxkind|rostbiff|entrecote|flankstek|flank steak|innanlår|ytterlår|fransyska|tjälknöl|bringa|rulle|picanha|ribeye|rib eye|t-bone|sirloin|brisket|bresaola|carpaccio|(?<![a-zåäö])steak|beef|kalv|lamm|(?<![a-zåäö])får(?![a-zåäö])|fårkött|fårstek|vilt|(?<![a-zåäö])älg|hjort|rådjur|renskav|renstek|renfile|(?<![a-zåäö])ren(?![a-zåäö])|vildsvin|(?<![a-zåäö])hare(?![a-zåäö])|struts|bison/],
];
// Huvudproteinet = den köttsort/fisk som väger mest i receptet, annars vegetariskt
export function proteinType(recipe) {
  if (recipe.protein && PROTEINS[recipe.protein]) return recipe.protein;
  const weight = {};
  for (const ing of recipe.ingredients || []) {
    const e = lookupEntry(ing.name);
    if (e && e[1][0] === 0) continue; // buljong, fond, kryddor
    const text = (e ? e[0] : '') + ' ' + norm(ing.name || '');
    const hit = PROTEIN_RE.find(([, re]) => re.test(text));
    if (!hit) continue;
    const g = e ? grams(ing, e[1]) : 0;
    weight[hit[0]] = (weight[hit[0]] || 0) + (g || 50);
  }
  const best = Object.entries(weight).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : 'vego';
}

// ---------- Mat eller bakverk ----------
export const BAKE = { label: 'Bakverk', color: 'var(--p-bake)' };
const BAKE_NAME = /kaka|kakor|bulle|bullar|tårta|muffins?|cupcake|bröd|limpa|frallor|scones|cookies|kladdkaka|cheesecake|brownie|biskvi|småkak|dessert|glass|pannacotta|mousse|smulpaj|äppelpaj|blåbärspaj|mazarin|semla|semlor|lussekatt|pepparkak|maräng|wienerbröd|croissant|munk|donut|pralin|tryffel|fudge|kola/;
// Gissning: bakverk om namnet säger det, eller om det finns mjöl + socker + jäst/bakpulver och inget kött/fisk
export function guessKind(r) {
  const name = norm(r.name || '');
  if (BAKE_NAME.test(name) && !/kött|kyckling|fisk|lax|skinka|ost-? ?och|pizza|smörgås/.test(name)) return 'bak';
  const ing = (r.ingredients || []).map((i) => norm(i.name || '')).join(' | ');
  const hasMeat = (r.ingredients || []).some((i) => { const e = lookupEntry(i.name); return e && PROTEIN_RE.some(([, re]) => re.test(e[0])); });
  if (!hasMeat && /mjöl/.test(ing) && /socker|sirap|honung/.test(ing) && /jäst|bakpulver|bikarbonat|hjorthornssalt/.test(ing)) return 'bak';
  return 'mat';
}
