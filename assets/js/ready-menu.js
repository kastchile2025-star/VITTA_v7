export const READY_METHODS = {
  microwave: 'Microondas',
  oven: 'Horno',
  airfryer: 'Freidora de aire',
  cold: 'Sin calentar'
};

export const READY_SALAD = {
  id: 'salad',
  name: 'Ensalada mixta lista', prep: 'Sirve fría según las indicaciones de la bolsa.',
  kcal: 16, p: 1.3, c: 3, f: 0.2,
  // Your Fresh Market 300 g replaced Proverde 180 g (out of stock): $1.590 ($5.300/kg) seen in Lider on 9 Dec 2026.
  // Its product page link is not known yet, so the list opens a Lider search for it.
  ingredient: {
    name: 'Ensalada Toscana Your Fresh Market (300 g)', qty: 90, unit: 'g', packGrams: 300, cat: 'Frutas y Verduras',
    catalogUrl: 'https://super.lider.cl/search?q=ensalada+toscana+your+fresh+market', similar: 'ensalada mix',
    price: 1590, priceSeen: '9 dic.'
  }
};

export const READY_POTATOES = {
  id: 'potatoes',
  name: 'Papas en rodajas al horno', prep: 'Termina las papas en el horno siguiendo la etiqueta.',
  kcal: 130, p: 3.1, c: 20.7, f: 2.9,
  ingredient: {
    name: 'Papas pre fritas en rodajas Selección (500 g)', qty: 120, unit: 'g', packGrams: 500, cat: 'Platos Listos y Congelados',
    url: 'https://super.lider.cl/ip/verduras-y-frutas-congeladas/00780122000326', similar: 'papas congeladas',
    price: 2290, priceSeen: '9 dic.'
  }
};

export const READY_RICE_PACKAGE = {
  name: 'Arroz salvaje y porotos rojos Iansa Listo Ya (220 g)', packGrams: 220, unit: 'g',
  // Product page built from its Lider code, like the yogurt link.
  cat: 'Platos Listos y Congelados', url: 'https://super.lider.cl/ip/00780150500403', sku: '00780150500403',
  similar: 'arroz listo', price: 2690
};

export const READY_RICE_SIDE = {
  id: 'rice',
  name: 'Arroz salvaje con porotos', prep: 'Sirve la porción indicada. Si la prefieres caliente, sigue la indicación de microondas del envase.',
  kcal: 148.5, p: 4.5, c: 22, f: 3.9,
  ingredient: { ...READY_RICE_PACKAGE, qty: 110 }
};

export const READY_BEETS = {
  id: 'beets',
  name: 'Betarraga cocida', prep: 'Sirve fría y conserva el resto según la etiqueta.',
  kcal: 43, p: 1.6, c: 9.6, f: 0.1,
  ingredient: {
    name: 'Betarraga cocida Proverde (500 g)', qty: 100, unit: 'g', packGrams: 500, cat: 'Frutas y Verduras',
    url: 'https://super.lider.cl/ip/verduras/00780461085405', similar: 'betarraga cocida'
  }
};

export const READY_BROCCOLI = {
  id: 'broccoli',
  name: 'Brócoli congelado', prep: 'Cocina la porción desde congelado siguiendo las indicaciones de la bolsa.',
  kcal: 14.5, p: 2.2, c: 0.9, f: 0.3,
  ingredient: {
    name: 'Brócoli congelado Lider (350 g)', qty: 85, unit: 'g', packGrams: 350, cat: 'Platos Listos y Congelados',
    url: 'https://super.lider.cl/ip/verduras-y-frutas-congeladas/00780122000230', similar: 'brocoli congelado'
  }
};

export const READY_SIDE_OPTIONS = [READY_SALAD, READY_BEETS, READY_BROCCOLI, READY_POTATOES, READY_RICE_SIDE];

export function withReadySides(meal, sides) {
  const ingredients = [meal.mainIngredient, ...sides.map(side => side.ingredient)];
  const nutrition = { ...meal.mainNutrition };
  for (const key of Object.keys(nutrition)) {
    const total = sides.reduce((value, side) => value + side[key], nutrition[key]);
    nutrition[key] = Math.round(total * 10) / 10;
  }
  return {
    ...meal, ...nutrition, sides, ingredients,
    servingGrams: ingredients.reduce((grams, item) => grams + item.qty, 0)
  };
}

export function readyProduct({ id, name, packageName, servingGrams, packGrams = servingGrams, tags, methods, prep, kcal, p, c, f, url, catalogUrl, sku, similar, price, priceSeen, cat = 'Platos Listos y Congelados', sides = [] }) {
  const steps = prep === 'Servir'
    ? ['Sirve una porción.']
    : [
        'Sigue las instrucciones de la etiqueta para el equipo que elijas.',
        methods.includes('microwave')
          ? 'Usa el envase original solo si la etiqueta indica que es apto para microondas.'
          : 'Retira el producto del envase y completa la cocción según la etiqueta.'
      ];
  // similar: generic Lider search for a replacement when this exact product is out of stock.
  // price: CLP per package. With priceSeen it is the price the user saw in Lider on that date; without it, a
  // search-engine reference (9 Dec 2026). Either way the user can type the current price in the list.
  const mainIngredient = { name: packageName, qty: servingGrams, unit: 'g', packGrams, cat, url, catalogUrl, sku, similar, price, priceSeen };
  return withReadySides({ id, name, tags, methods, prep, steps, mainIngredient, mainNutrition: { kcal, p, c, f } }, sides);
}

export const READY_MAIN_MEALS = [
  readyProduct({
    id: 'ready_chickpea', name: 'Garbanzos con zapallo y arroz',
    packageName: 'Garbanzos listos Sabores de la Pao (400 g)',
    servingGrams: 400, tags: ['balanced', 'vegetarian', 'mediterranean'],
    methods: ['microwave'], prep: 'Calentar', kcal: 224, p: 8, c: 33.2, f: 6.8, sides: [READY_SALAD],
    url: 'https://www.lider.cl/ip/arroz-y-legumbres/garbanzos-sin-gluten-platos-preparados-listos-para-consumir-400g/00060401566464',
    similar: 'garbanzos listos'
  }),
  readyProduct({
    id: 'ready_rice_beans', name: 'Arroz salvaje con porotos rojos',
    packageName: READY_RICE_PACKAGE.name,
    servingGrams: 220, tags: ['balanced', 'vegetarian', 'mediterranean'],
    methods: ['microwave'], prep: 'Calentar', kcal: 297, p: 9, c: 44, f: 7.7, sides: [READY_BEETS],
    url: READY_RICE_PACKAGE.url, sku: READY_RICE_PACKAGE.sku, similar: READY_RICE_PACKAGE.similar,
    price: READY_RICE_PACKAGE.price
  }),
  readyProduct({
    id: 'ready_corn_pie', name: 'Pastel de choclo individual',
    packageName: 'Pastel de choclo Your Fresh Market (390 g)',
    servingGrams: 390, tags: ['balanced'],
    methods: ['microwave', 'oven'], prep: 'Calentar', kcal: 484, p: 15.6, c: 70.2, f: 16.4, sides: [READY_SALAD],
    url: 'https://super.lider.cl/ip/platos-listos-individuales/00780465953428', similar: 'pastel de choclo'
  }),
  readyProduct({
    id: 'ready_fish', name: 'Filetes de merluza apanados',
    packageName: 'Merluza apanada Lider (500 g)',
    servingGrams: 250, packGrams: 500, tags: ['balanced', 'high_protein', 'mediterranean'],
    methods: ['oven'], prep: 'Terminar de cocinar', kcal: 385, p: 27.6, c: 25, f: 19.2, sides: [READY_POTATOES, READY_SALAD],
    url: 'https://super.lider.cl/ip/pescados-y-mariscos/00780959370044', similar: 'merluza apanada'
  }),
  readyProduct({
    id: 'ready_nuggets', name: 'Nuggets de pollo',
    packageName: 'Nuggets de pollo Lider (1 kg)',
    servingGrams: 150, packGrams: 1000, tags: ['balanced', 'high_protein'],
    methods: ['oven', 'airfryer'], prep: 'Terminar de cocinar', kcal: 426, p: 24, c: 27, f: 24, sides: [READY_RICE_SIDE, READY_SALAD],
    // Seen out of stock for the delivery address on 9 Dec 2026: replace it from the list with "Elegir producto".
    url: 'https://super.lider.cl/ip/hamburguesas-y-churrascos/00040005116603', similar: 'nuggets de pollo',
    price: 4990, priceSeen: '9 dic.'
  }),
  readyProduct({
    id: 'ready_plant_burger', name: 'Hamburguesa vegetal',
    packageName: 'Hamburguesa vegetal NotBurger (95 g)',
    servingGrams: 95, tags: ['balanced', 'vegetarian', 'high_protein'],
    methods: ['oven', 'airfryer'], prep: 'Terminar de cocinar', kcal: 210, p: 16.2, c: 2.9, f: 15, sides: [READY_RICE_SIDE, READY_SALAD],
    url: 'https://super.lider.cl/ip/a-base-de-plantas/00780465965112', similar: 'hamburguesa vegetal', price: 1590
  })
];

export const READY_SNACKS = [
  readyProduct({
    id: 'ready_yogurt', name: 'Yogur griego natural',
    packageName: 'Yogur griego natural (150 g)',
    servingGrams: 150, tags: ['balanced', 'vegetarian', 'high_protein', 'mediterranean'],
    methods: ['cold'], prep: 'Servir', kcal: 146, p: 13.5, c: 5.4, f: 7.5,
    cat: 'Proteínas y Lácteos', url: 'https://super.lider.cl/ip/00780295500779', similar: 'yogur griego', price: 570
  }),
  {
    id: 'ready_apple', name: 'Manzana fresca', servingGrams: 150,
    tags: ['balanced', 'vegetarian', 'mediterranean'], methods: ['cold'], prep: 'Servir',
    kcal: 78, p: 0.5, c: 20.7, f: 0.3,
    ingredients: [{ name: 'Manzana', qty: 150, unit: 'g', cat: 'Frutas y Verduras', url: 'https://super.lider.cl/ip/frutas/00200253000000' }],
    steps: ['Lava la manzana y sírvela entera o en gajos.']
  }
];
