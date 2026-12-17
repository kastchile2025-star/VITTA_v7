// Photo and reference recipe of each meal. The photos are sprite sheets of square cells.
import { getLiderItemLink } from './shopping.js';

export const MEAL_MEDIA = Object.fromEntries([
  {
    image: 'assets/img/comidas/desayunos-almuerzos.webp', columns: 4, rows: 3,
    meals: [
      ['d_cafe_leche_azucar', 'https://www.nescafe.com/co/cultura-cafe/estilo-de-vida/tips-cafe-con-leche'],
      ['d_avena_fruta', 'https://www.libredetrigo.com/recetas/porridge-de-avena-con-frutos-rojos/'],
      ['d_huevos_palta', 'https://www.directoalpaladar.com/recetas-de-sandwiches-y-bocadillos/tostada-aguacate-huevo-revuelto-mi-receta-favorita-para-empezar-dia/amp'],
      ['d_yogur_berries', 'https://www.yogurisimo.com.ar/receta-dulce/bowl-de-yogur-frutas-y-granola/'],
      ['d_omelette_pavo', 'https://thermomix-valencia.es/lourdes-jimenez-pasadas/coccion-varoma/tortilla-de-espinacas-con-jamon-de-pavo'],
      ['d_tostada_med', 'https://comoquiero.net/es-CL/receta/3071/pan-integral-con-tomate-y-queso-fresco'],
      ['a_pollo_quinoa', 'https://enmicocina.com/recetas/pollo-a-la-plancha-con-salsa-de-hierbas-y-arroz-integral'],
      ['a_salmon_arroz', 'https://fitplan.es/recetas/salmon-a-la-plancha-con-arroz-integral-y-brocoli/'],
      ['a_lentejas', 'https://www.argentina.gob.ar/sites/default/files/recetas_faciles_y_nutritivas_con_cereales_y_legumbres.pdf#page=3'],
      ['a_bowl_atun', 'https://mikuyman.pe/recetas/ensalada-de-garbanzos-con-atun/'],
      ['a_tofu_arroz', 'https://cookpad.com/es/recetas/1809848'],
      ['a_carne_camote', 'https://www.prepyoself.com/recipes/grilled-steak-with-sweet-potato/']
    ]
  },
  {
    image: 'assets/img/comidas/cenas-colaciones.webp', columns: 3, rows: 3,
    meals: [
      ['c_wrap_pavo', 'https://diabetesfoodhub.org/es/recipes/wrap-de-pavo-y-aguacate'],
      ['c_merluza_papas', 'https://comidaschilenas.com/receta-de-merluza-al-horno-con-papas/'],
      ['c_tortilla_verduras', 'https://canalcocina.es/receta/tortilla-de-patatas-espinacas'],
      ['c_wrap_tofu', 'https://www.tesco.com/recipes/en-GB/recipe/grilled-tofu-wraps-with-salsa-and-avocado'],
      ['c_ensalada_atun', 'https://recetas.elperiodico.com/receta-de-ensalada-de-arroz-atun-y-palta-59309.html'],
      ['o_manzana_mani', 'https://food.unl.edu/sites/unl.edu.ianr.extension.food/files/recipes/documents/spanish/yogort-dip-for-apples-spanish.pdf#page=1'],
      ['o_hummus_veg', 'https://www.foodnetwork.com/recipes/food-network-kitchen/ricotta-dip-for-vegetables-recipe-1928125'],
      ['o_yogur_frutillas', 'https://www.cardamomo.news/desayunos/Parfait-con-yogur-fresas-y-almendras-receta-lista-en-5-minutos-20210120-0001.html'],
      ['o_galletas_pavo', 'https://www.100daysofrealfood.com/6-ways-to-eat-rice-cakes/']
    ]
  },
  {
    image: 'assets/img/comidas/soya.webp', columns: 2, rows: 1,
    meals: [['a_soya_arroz'], ['c_soya_papas']]
  },
  {
    image: 'assets/img/comidas/platos-listos.webp', columns: 4, rows: 2,
    meals: [
      ['ready_chickpea'], ['ready_rice_beans'], ['ready_corn_pie'], ['ready_fish'],
      ['ready_nuggets'], ['ready_plant_burger'],
      ['ready_yogurt'], ['ready_apple']
    ]
  }
].flatMap(({ image, columns, rows, meals }) => meals.map(([id, reference], index) => [
  id, { image, columns, rows, column: index % columns, row: Math.floor(index / columns), reference }
])));

export function renderMealMedia(meal) {
  const media = MEAL_MEDIA[meal.id];
  const figure = document.getElementById('recipe-modal-figure');
  figure.classList.toggle('hidden', !media);
  if (media) {
    const photo = document.getElementById('recipe-modal-photo');
    photo.alt = meal.name;
    photo.src = media.image;
    photo.style.width = `${media.columns * 100}%`;
    photo.style.height = `${media.rows * 100}%`;
    photo.style.left = `${-media.column * 100}%`;
    photo.style.top = `${-media.row * 100}%`;
  }

  const { url, label } = meal.methods
    ? getLiderItemLink(meal.ingredients[0])
    : { url: media?.reference, label: 'Ver receta de referencia' };
  const link = document.getElementById('recipe-modal-product');
  link.classList.toggle('hidden', !url);
  if (url) {
    link.href = url;
    link.textContent = label;
  } else {
    link.removeAttribute('href');
  }
}
