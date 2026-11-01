# Fotos de platos — índice

Generadas con Cloudflare Workers AI (`@cf/black-forest-labs/flux-1-schnell`, 8 pasos, 1024×1024) mediante la skill `level-3-image-generator`. Son **provisionales**: sirven para la demo hasta que llegue la carta real con fotos del cliente. JPEG progresivo calidad 80 (~130 KB cada una).

Cada prompt = `<sujeto>` + el sufijo de estilo común, para que la serie se vea como una sola sesión de fotos:

> professional editorial food photography, 45 degree angle, warm natural window light, rustic weathered wooden table with cream linen cloth, hint of hand-painted blue and white talavera tile in the softly blurred background, warm terracotta and cream tones, shallow depth of field, appetizing, photorealistic, no text, no logos, no watermark, no people, no hands

| Archivo | Plato | Categoría sugerida | Versión | Sujeto del prompt |
|---|---|---|---|---|
| `tacos-al-pastor.jpg` | Tacos al pastor | Tacos | 1ª | three Mexican tacos al pastor on small corn tortillas, marinated red-orange pork with pineapple chunks, chopped white onion and cilantro, lime wedges, on a round terracotta clay plate |
| `tacos-de-carnitas.jpg` | Tacos de carnitas | Tacos | 1ª | three Mexican carnitas tacos on corn tortillas, crispy golden shredded pork, chopped onion, cilantro, green salsa verde in a small clay bowl, lime wedges, on a terracotta clay plate |
| `tacos-de-birria.jpg` | Tacos de birria con consomé | Tacos | 2ª (regenerada) | three Mexican quesabirria tacos, corn tortillas dipped in red chile adobo and griddled until crispy and deep red, melted cheese, on a terracotta plate, next to a small clay cup filled with dark red beef consomme topped with chopped white onion and cilantro, lime wedges |
| `tacos-de-suadero.jpg` | Tacos de suadero | Tacos | 1ª | three Mexican suadero tacos on small corn tortillas, finely chopped glossy beef, chopped onion and cilantro, red salsa in a small clay bowl, lime wedges, on a terracotta plate |
| `taco-campechano.jpg` | Taco campechano | Tacos | 1ª | two Mexican tacos campechanos on corn tortillas, mixed chopped beef and crispy chorizo, onion, cilantro, lime wedges, small clay bowl of red salsa, on a terracotta plate |
| `tacos-vegetarianos.jpg` | Tacos vegetarianos | Tacos | 1ª | three vegetarian Mexican tacos on corn tortillas with grilled mushrooms, roasted poblano pepper strips, corn kernels, crumbled white cheese and cilantro, lime wedges, on a terracotta plate |
| `quesadilla.jpg` | Quesadilla | Especialidades | 1ª | Mexican quesadilla made with a folded corn tortilla, golden toasted, cut open showing melted stretchy white Oaxaca cheese, with green salsa and sliced avocado, on a terracotta plate |
| `burrito.jpg` | Burrito | Especialidades | 1ª | large Mexican burrito cut in half showing rice, black beans, grilled beef, cheese and pico de gallo inside, with a small bowl of guacamole, on a terracotta plate |
| `gringa.jpg` | Gringa | Especialidades | 2ª (regenerada) | Mexican gringa, a flat round flour tortilla sandwich filled with melted cheese and red al pastor pork with pineapple, cut into four triangular wedges showing melted cheese inside, stacked on a terracotta plate with a small clay bowl of green salsa and lime |
| `nachos.jpg` | Nachos | Especialidades | 1ª | plate of Mexican nachos, golden tortilla chips topped with melted cheese, black beans, pico de gallo, sliced jalapenos, sour cream and guacamole, on a large terracotta plate |
| `enchiladas.jpg` | Enchiladas | Especialidades | 1ª | three Mexican enchiladas covered in red guajillo sauce, topped with crumbled white cheese, crema, sliced red onion and cilantro, on an oval terracotta plate |
| `chilaquiles.jpg` | Chilaquiles | Especialidades | 1ª | Mexican chilaquiles verdes, tortilla chips in green salsa topped with a fried egg, crema, crumbled queso fresco, sliced onion and cilantro, in a terracotta clay dish |
| `guacamole-con-totopos.jpg` | Guacamole con totopos | Entradas y sopas | 1ª | chunky fresh guacamole in a black volcanic stone molcajete, topped with diced tomato, onion and cilantro, surrounded by golden triangular tortilla chips |
| `elote.jpg` | Elote | Entradas y sopas | 1ª | two grilled Mexican elotes, corn on the cob coated with mayonnaise, crumbled cotija cheese, chili powder and lime, on a terracotta plate with lime wedges |
| `sopa-de-tortilla.jpg` | Sopa de tortilla | Entradas y sopas | 1ª | Mexican sopa de tortilla in a clay bowl, red tomato broth with crispy tortilla strips, avocado cubes, crema, white cheese and a dried pasilla chile on top |
| `churros.jpg` | Churros | Postres | 1ª | golden Mexican churros coated in cinnamon sugar on a terracotta plate with a small clay cup of thick hot chocolate for dipping |
| `flan.jpg` | Flan | Postres | 1ª | Mexican flan napolitano, smooth caramel custard with glossy amber caramel sauce dripping, on a small cream ceramic plate |
| `agua-de-jamaica.jpg` | Agua de jamaica | Bebidas | 1ª | tall glass of deep ruby red agua de jamaica hibiscus iced drink with ice cubes, dried hibiscus flowers scattered beside a clay pitcher |
| `horchata.jpg` | Horchata | Bebidas | 1ª | tall glass of creamy white horchata rice drink with ice and a cinnamon stick, ground cinnamon on top, beside a clay pitcher |
| `agua-de-tamarindo.jpg` | Agua de tamarindo | Bebidas | 1ª | tall glass of brown amber agua de tamarindo iced drink with ice cubes, whole tamarind pods beside the glass, clay pitcher in background |
| `michelada.jpg` | Michelada | Bebidas | 2ª (regenerada) | Mexican michelada in a large clear beer mug with chili and salt rim, reddish amber beer with lime and spicy tomato mix over ice, lime wedge on the rim, plain glass with no labels |
| `margarita.jpg` | Margarita | Bebidas | 2ª (regenerada) | single classic lime margarita cocktail in a coupe glass with salted rim and a lime wheel, pale green, two lime halves on the table, nothing else on the table |
| `cerveza.jpg` | Cerveza (genérica, sin marca) | Bebidas | 1ª | cold amber lager beer poured in a plain glass next to a plain unlabeled brown glass bottle with condensation droplets and a lime wedge, no labels no logos |
| `refresco.jpg` | Refresco (genérico, sin marca) | Bebidas | 2ª (regenerada) | a plain clear glass full of bright orange soda with ice cubes and bubbles, beside a plain unlabeled clear glass bottle filled with the same orange soda, condensation droplets |

## Regeneradas y por qué

- `tacos-de-birria`: la 1ª no traía el consomé. La 2ª lo trae, pero las tortillas no salieron rojas de adobo como una birria real; un 3er intento salió peor. **Aceptable para demo; reemplazar con foto real.**
- `gringa`: la 1ª parecía tacos. La 2ª se lee como tortilla de harina con pastor, piña y queso; un 3er intento (vista cenital, cortada en triángulos) parecía pizza y se descartó. Flux no conoce bien la gringa: **reemplazar con foto real.**
- `margarita`: la 1ª tenía objetos raros en la mesa.
- `michelada`: la 1ª parecía un coctel en copa; la 2ª va en tarro cervecero con escarchado de chile.
- `refresco`: en la 1ª la botella y el vaso tenían líquidos distintos.
- `tacos-al-pastor`: se probó una 2ª y salió con tiras que parecían pimentón; se dejó la 1ª.

Revisadas una por una: sin texto, sin marcas visibles, sin manos ni personas. La botella de `cerveza.jpg` tiene etiqueta en blanco.
