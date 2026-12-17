// VITTA: datos estáticos (alimentos, comidas, hábitos y recetas). Sin lógica ni acceso al DOM.
/* =========================================================================
   1. FOOD DATABASE (64 everyday Latin American / Chilean foods per 100g)
   ========================================================================= */
export const FOOD_DB = [
  { id: 'huevo', name: 'Huevo entero', defaultG: 100, unitHint: '2 unidades ≈ 100g', kcal: 155, p: 13, c: 1.1, f: 11 },
  { id: 'claras', name: 'Claras de huevo', defaultG: 100, unitHint: '3 claras ≈ 100g', kcal: 52, p: 11, c: 0.7, f: 0.2 },
  { id: 'avena', name: 'Avena tradicional', defaultG: 50, unitHint: '1/2 taza ≈ 50g', kcal: 389, p: 16.9, c: 66.3, f: 6.9 },
  { id: 'pollo', name: 'Pechuga de pollo a la plancha', defaultG: 150, unitHint: '1 filete ≈ 150g', kcal: 165, p: 31, c: 0, f: 3.6 },
  { id: 'trutro', name: 'Trutro de pollo sin piel', defaultG: 150, unitHint: '1 unidad ≈ 150g', kcal: 177, p: 24, c: 0, f: 8.5 },
  { id: 'arroz_b', name: 'Arroz blanco cocido', defaultG: 150, unitHint: '1 taza ≈ 150g', kcal: 130, p: 2.7, c: 28, f: 0.3 },
  { id: 'arroz_i', name: 'Arroz integral cocido', defaultG: 150, unitHint: '1 taza ≈ 150g', kcal: 111, p: 2.6, c: 23, f: 0.9 },
  { id: 'palta', name: 'Palta / Aguacate', defaultG: 60, unitHint: '1/2 unidad ≈ 60g', kcal: 160, p: 2, c: 8.5, f: 14.7 },
  { id: 'marraqueta', name: 'Pan marraqueta', defaultG: 100, unitHint: '1 unidad ≈ 100g', kcal: 270, p: 8.5, c: 55, f: 1.5 },
  { id: 'hallulla', name: 'Pan hallulla', defaultG: 90, unitHint: '1 unidad ≈ 90g', kcal: 310, p: 8, c: 54, f: 6.5 },
  { id: 'pan_int', name: 'Pan integral de molde', defaultG: 60, unitHint: '2 rebanadas ≈ 60g', kcal: 247, p: 13, c: 41, f: 3.4 },
  { id: 'yogur_g', name: 'Yogur griego natural', defaultG: 150, unitHint: '1 pote ≈ 150g', kcal: 97, p: 9, c: 3.6, f: 5 },
  { id: 'yogur_n', name: 'Yogur natural descremado', defaultG: 150, unitHint: '1 pote ≈ 150g', kcal: 56, p: 5, c: 7.5, f: 0.4 },
  { id: 'platano', name: 'Plátano / Banana', defaultG: 120, unitHint: '1 unidad ≈ 120g', kcal: 89, p: 1.1, c: 22.8, f: 0.3 },
  { id: 'manzana', name: 'Manzana', defaultG: 150, unitHint: '1 unidad ≈ 150g', kcal: 52, p: 0.3, c: 13.8, f: 0.2 },
  { id: 'pera', name: 'Pera', defaultG: 150, unitHint: '1 unidad ≈ 150g', kcal: 57, p: 0.4, c: 15.2, f: 0.1 },
  { id: 'kiwi', name: 'Kiwi', defaultG: 100, unitHint: '1 unidad grande ≈ 100g', kcal: 61, p: 1.1, c: 14.7, f: 0.5 },
  { id: 'atun', name: 'Atún al agua (escurrido)', defaultG: 110, unitHint: '1 lata ≈ 110g', kcal: 116, p: 25.5, c: 0, f: 0.8 },
  { id: 'salmon', name: 'Salmón a la plancha', defaultG: 150, unitHint: '1 filete ≈ 150g', kcal: 208, p: 20, c: 0, f: 13 },
  { id: 'merluza', name: 'Merluza / Reineta al horno', defaultG: 160, unitHint: '1 filete ≈ 160g', kcal: 90, p: 18.5, c: 0, f: 1.5 },
  { id: 'jurel', name: 'Jurel al natural (escurrido)', defaultG: 120, unitHint: '1 porción ≈ 120g', kcal: 158, p: 22, c: 0, f: 7.5 },
  { id: 'lentejas', name: 'Lentejas cocidas', defaultG: 200, unitHint: '1 taza ≈ 200g', kcal: 116, p: 9, c: 20, f: 0.4 },
  { id: 'porotos', name: 'Porotos / Frijoles cocidos', defaultG: 180, unitHint: '1 taza ≈ 180g', kcal: 127, p: 8.7, c: 22.8, f: 0.5 },
  { id: 'garbanzos', name: 'Garbanzos cocidos', defaultG: 160, unitHint: '1 taza ≈ 160g', kcal: 164, p: 8.9, c: 27.4, f: 2.6 },
  { id: 'carne', name: 'Carne vacuno magra (posta)', defaultG: 150, unitHint: '1 filete ≈ 150g', kcal: 185, p: 28, c: 0, f: 7.5 },
  { id: 'cerdo_lomo', name: 'Lomo de cerdo magro', defaultG: 150, unitHint: '1 filete ≈ 150g', kcal: 143, p: 26, c: 0, f: 3.5 },
  { id: 'ensalada', name: 'Ensalada verde mixta', defaultG: 120, unitHint: '1 bol ≈ 120g', kcal: 18, p: 1.4, c: 3.3, f: 0.2 },
  { id: 'tomate', name: 'Tomate fresco', defaultG: 120, unitHint: '1 unidad ≈ 120g', kcal: 18, p: 0.9, c: 3.9, f: 0.2 },
  { id: 'aceite', name: 'Aceite de oliva extra virgen', defaultG: 10, unitHint: '1 cda ≈ 10g', kcal: 884, p: 0, c: 0, f: 100 },
  { id: 'almendras', name: 'Almendras naturales', defaultG: 25, unitHint: '1 puñado ≈ 25g', kcal: 579, p: 21.2, c: 21.6, f: 49.9 },
  { id: 'nueces', name: 'Nueces naturales', defaultG: 25, unitHint: '1 puñado ≈ 25g', kcal: 654, p: 15.2, c: 13.7, f: 65.2 },
  { id: 'quesillo', name: 'Queso fresco / Quesillo', defaultG: 60, unitHint: '1 tajada ≈ 60g', kcal: 150, p: 14, c: 3, f: 9 },
  { id: 'ricotta', name: 'Queso ricotta', defaultG: 80, unitHint: '3 cdas ≈ 80g', kcal: 138, p: 11, c: 3, f: 8 },
  { id: 'leche_d', name: 'Leche descremada', defaultG: 200, unitHint: '1 vaso ≈ 200ml', kcal: 34, p: 3.4, c: 5, f: 0.1 },
  { id: 'leche_alm', name: 'Bebida de almendras sin azúcar', defaultG: 200, unitHint: '1 vaso ≈ 200ml', kcal: 15, p: 0.5, c: 0.6, f: 1.2 },
  { id: 'quinoa', name: 'Quinoa cocida', defaultG: 150, unitHint: '1 taza ≈ 150g', kcal: 120, p: 4.4, c: 21.3, f: 1.9 },
  { id: 'cuscus', name: 'Cuscús cocido', defaultG: 150, unitHint: '1 taza ≈ 150g', kcal: 112, p: 3.8, c: 23.2, f: 0.2 },
  { id: 'pasta', name: 'Pasta / Fideos cocidos', defaultG: 160, unitHint: '1 plato ≈ 160g', kcal: 131, p: 5, c: 25, f: 1.1 },
  { id: 'pasta_int', name: 'Pasta integral cocida', defaultG: 160, unitHint: '1 plato ≈ 160g', kcal: 124, p: 5.3, c: 26.5, f: 0.5 },
  { id: 'papa', name: 'Papa cocida', defaultG: 150, unitHint: '1 unidad grande ≈ 150g', kcal: 87, p: 1.9, c: 20.1, f: 0.1 },
  { id: 'camote', name: 'Camote / Batata cocida', defaultG: 150, unitHint: '1 unidad ≈ 150g', kcal: 86, p: 1.6, c: 20.1, f: 0.1 },
  { id: 'choclo', name: 'Choclo / Maíz cocido', defaultG: 120, unitHint: '1 taza ≈ 120g', kcal: 96, p: 3.4, c: 21, f: 1.5 },
  { id: 'zapallo', name: 'Zapallo / Calabaza cocida', defaultG: 150, unitHint: '1 taza ≈ 150g', kcal: 26, p: 1, c: 6.5, f: 0.1 },
  { id: 'pavo', name: 'Jamón de pavo cocido', defaultG: 60, unitHint: '3 láminas ≈ 60g', kcal: 105, p: 18, c: 2, f: 2.5 },
  { id: 'mani', name: 'Mantequilla de maní natural', defaultG: 20, unitHint: '1 cda ≈ 20g', kcal: 588, p: 25, c: 20, f: 50 },
  { id: 'frutillas', name: 'Frutillas / Fresas', defaultG: 150, unitHint: '1 taza ≈ 150g', kcal: 32, p: 0.7, c: 7.7, f: 0.3 },
  { id: 'arandanos', name: 'Arándanos frescos', defaultG: 100, unitHint: '3/4 taza ≈ 100g', kcal: 57, p: 0.7, c: 14.5, f: 0.3 },
  { id: 'frambuesas', name: 'Frambuesas', defaultG: 100, unitHint: '3/4 taza ≈ 100g', kcal: 52, p: 1.2, c: 11.9, f: 0.7 },
  { id: 'naranja', name: 'Naranja', defaultG: 150, unitHint: '1 unidad ≈ 150g', kcal: 47, p: 0.9, c: 11.8, f: 0.1 },
  { id: 'mandarina', name: 'Mandarina / Clementina', defaultG: 120, unitHint: '2 unidades ≈ 120g', kcal: 53, p: 0.8, c: 13.3, f: 0.3 },
  { id: 'brocoli', name: 'Brócoli cocido', defaultG: 120, unitHint: '1 taza ≈ 120g', kcal: 35, p: 2.4, c: 7.2, f: 0.4 },
  { id: 'zanahoria', name: 'Zanahoria', defaultG: 100, unitHint: '1 unidad ≈ 100g', kcal: 41, p: 0.9, c: 9.6, f: 0.2 },
  { id: 'espinaca', name: 'Espinaca fresca', defaultG: 80, unitHint: '2 tazas ≈ 80g', kcal: 23, p: 2.9, c: 3.6, f: 0.4 },
  { id: 'zapallo_it', name: 'Zapallo italiano / Calabacín', defaultG: 150, unitHint: '1 unidad ≈ 150g', kcal: 17, p: 1.2, c: 3.1, f: 0.3 },
  { id: 'champinones', name: 'Champiñones salteados', defaultG: 100, unitHint: '1 taza ≈ 100g', kcal: 22, p: 3.1, c: 3.3, f: 0.3 },
  { id: 'pepino', name: 'Pepino fresco', defaultG: 100, unitHint: '1/2 unidad ≈ 100g', kcal: 15, p: 0.7, c: 3.6, f: 0.1 },
  { id: 'tofu', name: 'Tofu firme', defaultG: 120, unitHint: '1 porción ≈ 120g', kcal: 144, p: 17.3, c: 2.8, f: 8.7 },
  { id: 'hummus', name: 'Hummus de garbanzo', defaultG: 60, unitHint: '3 cdas ≈ 60g', kcal: 166, p: 7.9, c: 14.3, f: 9.6 },
  { id: 'whey', name: 'Proteína Whey (polvo)', defaultG: 30, unitHint: '1 scoop ≈ 30g', kcal: 400, p: 80, c: 8, f: 5 },
  { id: 'galleta_arroz', name: 'Galletas de arroz inflado', defaultG: 30, unitHint: '3 unidades ≈ 30g', kcal: 387, p: 8.2, c: 81.5, f: 2.8 },
  { id: 'chia', name: 'Semillas de chía', defaultG: 15, unitHint: '1 cda ≈ 15g', kcal: 486, p: 16.5, c: 42.1, f: 30.7 },
  { id: 'granola', name: 'Granola sin azúcar añadida', defaultG: 40, unitHint: '1/3 taza ≈ 40g', kcal: 430, p: 10, c: 58, f: 16 },
  { id: 'tortilla_int', name: 'Tortilla de trigo integral', defaultG: 50, unitHint: '1 unidad ≈ 50g', kcal: 295, p: 8.5, c: 50, f: 6.5 },
  { id: 'cacao', name: 'Chocolate negro 85% cacao', defaultG: 20, unitHint: '2 cuadritos ≈ 20g', kcal: 598, p: 9, c: 22, f: 46 }
];

export const MEAL_TYPES = [
  { key: 'desayuno', label: 'Desayuno', icon: '☀️' },
  { key: 'almuerzo', label: 'Almuerzo', icon: '🍽️' },
  { key: 'cena', label: 'Cena', icon: '🌙' },
  { key: 'snacks', label: 'Snacks', icon: '🍎' }
];

export const DAYS_OF_WEEK = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const DEFAULT_MEAL_TIMES = { desayuno: '08:00', almuerzo: '13:30', snacks: '17:00', cena: '20:00' };
export const WATER_GOAL_ML = 2000;

export const DEFAULT_HABITS = [
  { id: 'protein', text: 'Incluir proteína en cada comida principal' },
  { id: 'veggies', text: 'Consumir 2–3 porciones de frutas y verduras' },
  { id: 'water', text: 'Llegar a mi meta diaria de agua' },
  { id: 'unprocessed', text: 'Evitar ultraprocesados y bebidas azucaradas' },
  { id: 'activity', text: 'Cumplir entrenamiento o caminata diaria' }
];

export const SHOPPING_CATEGORIES = [
  'Frutas y Verduras',
  'Proteínas y Lácteos',
  'Cereales y Legumbres',
  'Platos Listos y Congelados',
  'Despensa y Grasas Saludables'
];

/* =========================================================================
   2. WEEKLY RECIPES CATALOG (with step-by-step instructions)
   ========================================================================= */
export const DEFAULT_BREAKFAST = {
  id: 'd_cafe_leche_azucar', name: 'Café con leche y azúcar', prep: '5 min',
  tags: ['balanced', 'vegetarian', 'mediterranean', 'high_protein'],
  kcal: 54, p: 3.4, c: 10, f: 0.1,
  ingredients: [
    { name: 'Café (porción para preparar)', qty: 1, unit: 'u', cat: 'Despensa y Grasas Saludables' },
    { name: 'Leche descremada', qty: 100, unit: 'ml', cat: 'Proteínas y Lácteos' },
    { name: 'Azúcar', qty: 5, unit: 'g', cat: 'Despensa y Grasas Saludables' }
  ],
  steps: ['Prepara una taza de café y agrega la leche y el azúcar.']
};

export const RECIPES = {
  desayuno: [
    DEFAULT_BREAKFAST,
    {
      id: 'd_avena_fruta', name: 'Avena cremosa con plátano, frutillas y chía', prep: '8 min',
      tags: ['balanced', 'vegetarian', 'mediterranean'], kcal: 420, p: 15, c: 64, f: 11,
      seasonings: ['Canela'],
      ingredients: [
        { name: 'Avena tradicional', qty: 55, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Leche descremada', qty: 200, unit: 'ml', cat: 'Proteínas y Lácteos' },
        { name: 'Plátano', qty: 100, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Frutillas', qty: 80, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Semillas de chía', qty: 10, unit: 'g', cat: 'Despensa y Grasas Saludables' }
      ],
      steps: [
        'Cocina la avena con la leche descremada a fuego medio durante 4–5 minutos revolviendo hasta lograr textura cremosa.',
        'Sirve en un bol y agrega el plátano en rodajas y las frutillas lavadas y picadas.',
        'Espolvorea las semillas de chía y una pizca de canela al gusto.'
      ]
    },
    {
      id: 'd_huevos_palta', name: 'Huevos revueltos con palta y pan integral', prep: '10 min',
      tags: ['balanced', 'high_protein', 'vegetarian', 'mediterranean'], kcal: 455, p: 23, c: 32, f: 25,
      seasonings: ['Sal'],
      ingredients: [
        { name: 'Huevos', qty: 2, unit: 'u', cat: 'Proteínas y Lácteos' },
        { name: 'Pan integral de molde', qty: 60, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Palta / Aguacate', qty: 70, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Tomate fresco', qty: 80, unit: 'g', cat: 'Frutas y Verduras' }
      ],
      steps: [
        'Tuesta las rebanadas de pan integral hasta que queden crujientes.',
        'Bate los huevos con una pizca de sal y cocínalos en sartén antiadherente a fuego suave.',
        'Muele la palta con un tenedor, úntala sobre el pan y acompaña con los huevos y el tomate picado.'
      ]
    },
    {
      id: 'd_yogur_berries', name: 'Yogur griego con granola y arándanos', prep: '5 min',
      tags: ['balanced', 'high_protein', 'vegetarian', 'mediterranean'], kcal: 390, p: 21, c: 44, f: 14,
      ingredients: [
        { name: 'Yogur griego natural', qty: 180, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Granola sin azúcar', qty: 40, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Arándanos frescos', qty: 80, unit: 'g', cat: 'Frutas y Verduras' }
      ],
      steps: [
        'Coloca el yogur griego frío en un bol.',
        'Añade los arándanos frescos lavados y corona con la granola justo antes de comer para mantenerla crujiente.'
      ]
    },
    {
      id: 'd_omelette_pavo', name: 'Omelette proteico de pavo y espinaca', prep: '10 min',
      tags: ['high_protein', 'balanced'], kcal: 385, p: 36, c: 26, f: 14,
      ingredients: [
        { name: 'Huevos', qty: 2, unit: 'u', cat: 'Proteínas y Lácteos' },
        { name: 'Jamón de pavo cocido', qty: 60, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Espinaca fresca', qty: 50, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Pan integral de molde', qty: 50, unit: 'g', cat: 'Cereales y Legumbres' }
      ],
      steps: [
        'Saltea brevemente la espinaca y el jamón de pavo picado en una sartén antiadherente.',
        'Vierte los huevos batidos, cocina tapado 3 minutos, dobla el omelette y sirve con el pan integral tostado.'
      ]
    },
    {
      id: 'd_tostada_med', name: 'Tostadas mediterráneas de quesillo y tomate', prep: '6 min',
      tags: ['mediterranean', 'vegetarian', 'balanced'], kcal: 410, p: 19, c: 40, f: 19,
      seasonings: ['Orégano'],
      ingredients: [
        { name: 'Pan integral de molde', qty: 70, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Queso fresco / Quesillo', qty: 80, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Tomate fresco', qty: 100, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Aceite de oliva extra virgen', qty: 10, unit: 'ml', cat: 'Despensa y Grasas Saludables' }
      ],
      steps: [
        'Tuesta el pan integral y coloca láminas de quesillo y rodajas de tomate encima.',
        'Rocía con aceite de oliva extra virgen y agrega orégano fresco o pimienta.'
      ]
    }
  ],
  almuerzo: [
    {
      id: 'a_pollo_quinoa', name: 'Pollo a la plancha con arroz integral y ensalada mixta', prep: '20 min',
      tags: ['balanced', 'high_protein', 'mediterranean'], kcal: 565, p: 46, c: 53, f: 16,
      seasonings: ['Limón', 'Ajo', 'Orégano'],
      ingredients: [
        { name: 'Pechuga de pollo', qty: 160, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Arroz integral cocido', qty: 160, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Ensalada verde mixta', qty: 120, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Palta / Aguacate', qty: 50, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Aceite de oliva extra virgen', qty: 8, unit: 'ml', cat: 'Despensa y Grasas Saludables' }
      ],
      steps: [
        'Condimenta la pechuga de pollo con limón, ajo y orégano; cocínala a la plancha 5–6 minutos por lado.',
        'Sirve junto al arroz integral tibio y la ensalada verde con cubos de palta.',
        'Aliña con aceite de oliva extra virgen y jugo de limón.'
      ]
    },
    {
      id: 'a_salmon_arroz', name: 'Salmón al horno con arroz integral y brócoli', prep: '25 min',
      tags: ['balanced', 'high_protein', 'mediterranean'], kcal: 610, p: 38, c: 48, f: 28,
      seasonings: ['Limón', 'Sal', 'Eneldo'],
      ingredients: [
        { name: 'Salmón fresco', qty: 150, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Arroz integral cocido', qty: 160, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Brócoli', qty: 130, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Aceite de oliva extra virgen', qty: 8, unit: 'ml', cat: 'Despensa y Grasas Saludables' }
      ],
      steps: [
        'Hornea el salmón a 190°C durante 15–18 minutos con limón, sal y eneldo.',
        'Cocina el brócoli al vapor por 5 minutos para que quede firme y verde.',
        'Emplata con el arroz integral y un hilo de aceite de oliva.'
      ]
    },
    {
      id: 'a_lentejas', name: 'Guiso casero de lentejas con verduras y arroz', prep: '25 min',
      tags: ['balanced', 'vegetarian', 'mediterranean'], kcal: 540, p: 24, c: 82, f: 11,
      seasonings: ['Comino', 'Pimentón dulce', 'Caldo'],
      ingredients: [
        { name: 'Lentejas cocidas', qty: 240, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Arroz integral cocido', qty: 120, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Zanahoria', qty: 80, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Aceite de oliva extra virgen', qty: 10, unit: 'ml', cat: 'Despensa y Grasas Saludables' }
      ],
      steps: [
        'Sofríe la zanahoria picada en cubitos con el aceite de oliva y especias (comino, pimentón).',
        'Incorpora las lentejas cocidas con un poco de caldo y cocina 10 minutos a fuego bajo.',
        'Sirve acompañado del arroz integral para completar el perfil de aminoácidos.'
      ]
    },
    {
      id: 'a_bowl_atun', name: 'Bowl mediterráneo de atún y garbanzos', prep: '10 min',
      tags: ['balanced', 'high_protein', 'mediterranean'], kcal: 525, p: 42, c: 48, f: 17,
      seasonings: ['Limón', 'Sal', 'Perejil fresco'],
      ingredients: [
        { name: 'Atún al agua (lata)', qty: 120, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Garbanzos cocidos', qty: 150, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Tomate fresco', qty: 120, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Pepino fresco', qty: 100, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Aceite de oliva extra virgen', qty: 12, unit: 'ml', cat: 'Despensa y Grasas Saludables' }
      ],
      steps: [
        'Escurre bien el atún y enjuaga los garbanzos cocidos.',
        'Mezcla en un bol grande con el tomate y el pepino cortados en cubos.',
        'Aliña con aceite de oliva, limón, sal y perejil fresco.'
      ]
    },
    {
      id: 'a_tofu_arroz', name: 'Tofu salteado con arroz integral y verduras', prep: '18 min',
      seasonings: ['Salsa de soya baja en sodio'],
      tags: ['vegetarian', 'balanced', 'high_protein'], kcal: 530, p: 31, c: 54, f: 20,
      ingredients: [
        { name: 'Tofu firme', qty: 150, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Arroz integral cocido', qty: 160, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Brócoli', qty: 100, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Zanahoria', qty: 80, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Aceite de oliva extra virgen', qty: 10, unit: 'ml', cat: 'Despensa y Grasas Saludables' }
      ],
      steps: [
        'Corta el tofu en cubos, sécalo con papel absorbente y dóralo en sartén con aceite de oliva.',
        'Agrega el brócoli y la zanahoria en láminas y saltea 6 minutos con un chorrito de salsa de soya baja en sodio.',
        'Sirve sobre una cama de arroz integral caliente.'
      ]
    },
    {
      id: 'a_soya_arroz', name: 'Soya salteada con arroz integral y brócoli', prep: '20 min',
      tags: ['balanced', 'vegetarian', 'high_protein'], kcal: 477, p: 42, c: 55, f: 11,
      seasonings: ['Salsa de soya baja en sodio'],
      ingredients: [
        { name: 'Soya texturizada (seca)', qty: 70, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Arroz integral cocido', qty: 160, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Brócoli', qty: 120, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Aceite de oliva extra virgen', qty: 8, unit: 'ml', cat: 'Despensa y Grasas Saludables' }
      ],
      steps: [
        'Hidrata la soya texturizada según el envase y escúrrela bien.',
        'Corta el brócoli en floretes y saltéalo con la soya y el aceite de oliva.',
        'Añade un chorrito de salsa de soya y sirve con el arroz integral.'
      ]
    },
    {
      id: 'a_carne_camote', name: 'Posta magra a la plancha con camote asado', prep: '25 min',
      seasonings: ['Romero'],
      tags: ['balanced', 'high_protein'], kcal: 575, p: 46, c: 44, f: 22,
      ingredients: [
        { name: 'Carne vacuno magra', qty: 160, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Camote / Batata', qty: 180, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Ensalada verde mixta', qty: 120, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Aceite de oliva extra virgen', qty: 10, unit: 'ml', cat: 'Despensa y Grasas Saludables' }
      ],
      steps: [
        'Corta el camote en bastones y hornéalo 20 minutos a 200°C con un poco de aceite de oliva y romero.',
        'Sella la carne a la plancha bien caliente al punto deseado.',
        'Sirve junto a la ensalada verde fresca.'
      ]
    }
  ],
  cena: [
    {
      id: 'c_wrap_pavo', name: 'Wrap integral de pavo, espinaca y quesillo', prep: '10 min',
      tags: ['balanced', 'high_protein', 'mediterranean'], kcal: 430, p: 31, c: 41, f: 15,
      ingredients: [
        { name: 'Tortilla de trigo integral', qty: 60, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Jamón de pavo cocido', qty: 80, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Queso fresco / Quesillo', qty: 50, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Espinaca fresca', qty: 50, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Tomate fresco', qty: 80, unit: 'g', cat: 'Frutas y Verduras' }
      ],
      steps: [
        'Entibia la tortilla integral 20 segundos en sartén.',
        'Rellena con espinaca, tomate en láminas, pavo y quesillo.',
        'Enrolla firmemente y dóralo 1 minuto por cada lado si prefieres un toque tostado.'
      ]
    },
    {
      id: 'c_merluza_papas', name: 'Merluza al horno con papas rústicas y ensalada', prep: '25 min',
      tags: ['balanced', 'high_protein', 'mediterranean'], kcal: 440, p: 36, c: 42, f: 14,
      seasonings: ['Limón', 'Orégano'],
      ingredients: [
        { name: 'Merluza / Pescado blanco', qty: 170, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Papa', qty: 180, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Ensalada verde mixta', qty: 120, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Aceite de oliva extra virgen', qty: 10, unit: 'ml', cat: 'Despensa y Grasas Saludables' }
      ],
      steps: [
        'Hornea las papas en gajos con aceite de oliva y orégano durante 20 minutos.',
        'Añade la merluza condimentada con limón los últimos 12 minutos.',
        'Sirve acompañado de ensalada verde fresca.'
      ]
    },
    {
      id: 'c_tortilla_verduras', name: 'Tortilla ligera de espinaca y papa', prep: '15 min',
      tags: ['balanced', 'vegetarian', 'mediterranean'], kcal: 410, p: 24, c: 28, f: 22,
      ingredients: [
        { name: 'Huevos', qty: 3, unit: 'u', cat: 'Proteínas y Lácteos' },
        { name: 'Espinaca fresca', qty: 80, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Papa', qty: 100, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Ensalada verde mixta', qty: 100, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Aceite de oliva extra virgen', qty: 8, unit: 'ml', cat: 'Despensa y Grasas Saludables' }
      ],
      steps: [
        'Saltea la papa cocida en cubitos junto con la espinaca.',
        'Bate los huevos, incorpóralos a la sartén y cuaja 4 minutos por lado.',
        'Acompaña con ensalada verde.'
      ]
    },
    {
      id: 'c_wrap_tofu', name: 'Wrap integral de tofu, palta y espinaca', prep: '12 min',
      tags: ['vegetarian', 'mediterranean', 'balanced'], kcal: 442, p: 22, c: 41, f: 21,
      seasonings: ['Pimienta'],
      ingredients: [
        { name: 'Tortilla de trigo integral', qty: 60, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Tofu firme', qty: 110, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Palta / Aguacate', qty: 50, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Espinaca fresca', qty: 60, unit: 'g', cat: 'Frutas y Verduras' }
      ],
      steps: [
        'Dora el tofu en tiras con pimienta en una sartén.',
        'Muele la palta y úntala en la tortilla integral. Agrega la espinaca fresca y el tofu caliente.',
        'Enrolla y corta por la mitad para servir.'
      ]
    },
    {
      id: 'c_soya_papas', name: 'Guiso de soya con tomate y papas', prep: '25 min',
      tags: ['balanced', 'vegetarian', 'high_protein'], kcal: 441, p: 41, c: 50, f: 10,
      seasonings: ['Orégano', 'Pimentón dulce'],
      ingredients: [
        { name: 'Soya texturizada (seca)', qty: 70, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Papa', qty: 180, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Tomate fresco', qty: 120, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Ensalada verde mixta', qty: 120, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Aceite de oliva extra virgen', qty: 8, unit: 'ml', cat: 'Despensa y Grasas Saludables' }
      ],
      steps: [
        'Hidrata la soya texturizada según el envase y escúrrela bien.',
        'Saltea el tomate picado con el aceite, el orégano y el pimentón. Agrega la soya y las papas en cubos.',
        'Cubre con un poco de agua y cocina hasta que las papas estén tiernas. Sirve con la ensalada.'
      ]
    },
    {
      id: 'c_ensalada_atun', name: 'Ensalada completa de atún, huevo y arroz integral', prep: '12 min',
      tags: ['high_protein', 'mediterranean', 'balanced'], kcal: 473, p: 37, c: 34, f: 20,
      seasonings: ['Limón'],
      ingredients: [
        { name: 'Atún al agua (lata)', qty: 110, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Huevos', qty: 1, unit: 'u', cat: 'Proteínas y Lácteos' },
        { name: 'Arroz integral cocido', qty: 100, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Palta / Aguacate', qty: 60, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Ensalada verde mixta', qty: 120, unit: 'g', cat: 'Frutas y Verduras' }
      ],
      steps: [
        'Hierve el huevo 9 minutos, enfríalo y córtalo en cuartos.',
        'Combina en un bol la ensalada verde, el arroz integral, el atún escurrido y la palta.',
        'Corona con el huevo cocido y aliña con limón.'
      ]
    }
  ],
  snacks: [
    {
      id: 'o_manzana_mani', name: 'Manzana en gajos con yogur griego natural', prep: '3 min',
      tags: ['balanced', 'vegetarian', 'mediterranean'], kcal: 224, p: 14, c: 26, f: 8,
      ingredients: [
        { name: 'Manzana', qty: 150, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Yogur griego natural', qty: 150, unit: 'g', cat: 'Proteínas y Lácteos' }
      ],
      steps: [
        'Lava y corta la manzana en gajos finos.',
        'Sirve los gajos con el yogur griego natural.'
      ]
    },
    {
      id: 'o_hummus_veg', name: 'Ricotta con bastones de zanahoria y pepino', prep: '5 min',
      tags: ['balanced', 'vegetarian', 'mediterranean'], kcal: 188, p: 11, c: 14, f: 9,
      seasonings: ['Pimentón dulce'],
      ingredients: [
        { name: 'Ricotta', qty: 80, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Zanahoria', qty: 100, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Pepino fresco', qty: 80, unit: 'g', cat: 'Frutas y Verduras' }
      ],
      steps: [
        'Corta la zanahoria y el pepino en bastones crujientes.',
        'Sirve la ricotta en un pocillo pequeño con una pizca de pimentón dulce.'
      ]
    },
    {
      id: 'o_yogur_frutillas', name: 'Yogur griego con frutillas y almendras', prep: '4 min',
      tags: ['high_protein', 'balanced', 'vegetarian'], kcal: 260, p: 20, c: 18, f: 12,
      ingredients: [
        { name: 'Yogur griego natural', qty: 160, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Frutillas', qty: 100, unit: 'g', cat: 'Frutas y Verduras' },
        { name: 'Almendras naturales', qty: 15, unit: 'g', cat: 'Despensa y Grasas Saludables' }
      ],
      steps: [
        'Mezcla el yogur griego con las frutillas picadas.',
        'Agrega las almendras laminadas o enteras encima.'
      ]
    },
    {
      id: 'o_galletas_pavo', name: 'Galletas de arroz con pavo y palta', prep: '5 min',
      tags: ['high_protein', 'balanced'], kcal: 245, p: 16, c: 24, f: 9,
      ingredients: [
        { name: 'Galletas de arroz inflado', qty: 25, unit: 'g', cat: 'Cereales y Legumbres' },
        { name: 'Jamón de pavo cocido', qty: 60, unit: 'g', cat: 'Proteínas y Lácteos' },
        { name: 'Palta / Aguacate', qty: 40, unit: 'g', cat: 'Frutas y Verduras' }
      ],
      steps: [
        'Unta la palta molida sobre las galletas de arroz.',
        'Coloca las láminas de jamón de pavo encima y disfruta.'
      ]
    }
  ]
};
