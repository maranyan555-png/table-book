'use strict';
// Delivery menus of the demo venues, keyed by restaurant id. Static catalogue data (like the seed
// translations), so it also works with data saved before delivery existed.
// Venues without a menu here (e.g. added by an admin) simply don't offer delivery.
(function (TB) {
  // item: [id, emoji, price ֏, { hy: [name, description], en: [...], ru: [...] }]
  const M = {
    r_seed1: [
      ['khorovats', '🍖', 4500, { hy: ['Խոզի խորոված', 'Մանղալի վրա, սոխով և լավաշով'], en: ['Pork khorovats', 'Grilled over charcoal, with onion and lavash'], ru: ['Хоровац из свинины', 'На мангале, с луком и лавашем'] }],
      ['dolma', '🍇', 3200, { hy: ['Տոլմա', 'Խաղողի տերևով, մածունով'], en: ['Dolma', 'In vine leaves, with matsun'], ru: ['Толма', 'В виноградных листьях, с мацуном'] }],
      ['khashlama', '🍲', 4800, { hy: ['Խաշլամա', 'Գառան միս բանջարեղենով'], en: ['Khashlama', 'Lamb stewed with vegetables'], ru: ['Хашлама', 'Баранина, тушённая с овощами'] }],
      ['salad', '🥗', 2200, { hy: ['Ամառային աղցան', 'Լոլիկ, վարունգ, կանաչի'], en: ['Summer salad', 'Tomato, cucumber, herbs'], ru: ['Летний салат', 'Помидоры, огурцы, зелень'] }],
      ['gata', '🥐', 1500, { hy: ['Գաթա', 'Տնական, քաղցր խորիզով'], en: ['Gata', 'Homemade sweet bread'], ru: ['Гата', 'Домашняя сладкая выпечка'] }],
      ['tan', '🥛', 600, { hy: ['Թան', '0.5 լ'], en: ['Tan', 'Yogurt drink, 0.5 l'], ru: ['Тан', 'Кисломолочный напиток, 0,5 л'] }],
    ],
    r_seed2: [
      ['cappuccino', '☕', 1400, { hy: ['Կապուչինո', 'Սպեշալթի սուրճ, 300 մլ'], en: ['Cappuccino', 'Specialty coffee, 300 ml'], ru: ['Капучино', 'Спешелти-кофе, 300 мл'] }],
      ['flatwhite', '☕', 1600, { hy: ['Ֆլեթ ուայթ', 'Կրկնակի էսպրեսո կաթով'], en: ['Flat white', 'Double espresso with milk'], ru: ['Флэт уайт', 'Двойной эспрессо с молоком'] }],
      ['croissant', '🥐', 1200, { hy: ['Կրուասան', 'Կարագով, թարմ թխված'], en: ['Croissant', 'Butter, freshly baked'], ru: ['Круассан', 'Сливочный, свежая выпечка'] }],
      ['avotoast', '🥑', 2800, { hy: ['Ավոկադո տոստ', 'Ձվով և ծիլերով'], en: ['Avocado toast', 'With egg and sprouts'], ru: ['Тост с авокадо', 'С яйцом и микрозеленью'] }],
      ['cheesecake', '🍰', 2200, { hy: ['Չիզքեյք', 'Նյու Յորք, հատապտուղներով'], en: ['Cheesecake', 'New York style, with berries'], ru: ['Чизкейк', 'Нью-Йорк, с ягодами'] }],
      ['lemonade', '🍋', 1300, { hy: ['Լիմոնադ', 'Տնական, անանուխով'], en: ['Lemonade', 'Homemade, with mint'], ru: ['Лимонад', 'Домашний, с мятой'] }],
    ],
    r_seed3: [
      ['margherita', '🍕', 3800, { hy: ['Պիցցա Մարգարիտա', 'Մոցարելլա, լոլիկ, ռեհան'], en: ['Pizza Margherita', 'Mozzarella, tomato, basil'], ru: ['Пицца Маргарита', 'Моцарелла, томаты, базилик'] }],
      ['diavola', '🌶️', 4500, { hy: ['Պիցցա Դիավոլա', 'Կծու սալյամի'], en: ['Pizza Diavola', 'Spicy salami'], ru: ['Пицца Дьявола', 'Острая салями'] }],
      ['carbonara', '🍝', 4200, { hy: ['Կարբոնարա', 'Ձեռագործ սպագետի, գուանչալե'], en: ['Carbonara', 'Handmade spaghetti, guanciale'], ru: ['Карбонара', 'Спагетти ручной работы, гуанчале'] }],
      ['lasagna', '🧀', 4600, { hy: ['Լազանյա', 'Բոլոնեզ և բեշամել'], en: ['Lasagna', 'Bolognese and béchamel'], ru: ['Лазанья', 'Болоньезе и бешамель'] }],
      ['caprese', '🍅', 2900, { hy: ['Կապրեզե', 'Մոցարելլա և լոլիկ'], en: ['Caprese', 'Mozzarella and tomato'], ru: ['Капрезе', 'Моцарелла и томаты'] }],
      ['tiramisu', '🍮', 2400, { hy: ['Տիրամիսու', 'Դասական'], en: ['Tiramisu', 'Classic'], ru: ['Тирамису', 'Классический'] }],
    ],
    r_seed4: [
      ['khachapuri', '🧀', 3500, { hy: ['Աջարական խաչապուրի', 'Պանիր, ձու, կարագ'], en: ['Adjarian khachapuri', 'Cheese, egg, butter'], ru: ['Хачапури по-аджарски', 'Сыр, яйцо, сливочное масло'] }],
      ['khinkali', '🥟', 3000, { hy: ['Խինկալի (5 հատ)', 'Տավարի և խոզի մսով'], en: ['Khinkali (5 pcs)', 'Beef and pork'], ru: ['Хинкали (5 шт.)', 'Говядина и свинина'] }],
      ['chakapuli', '🍲', 4400, { hy: ['Չակապուլի', 'Գառան միս թարխունով'], en: ['Chakapuli', 'Lamb with tarragon'], ru: ['Чакапули', 'Баранина с тархуном'] }],
      ['pkhali', '🥬', 2600, { hy: ['Փխալի', 'Սպանախ և ընկույզ'], en: ['Pkhali', 'Spinach and walnuts'], ru: ['Пхали', 'Шпинат и грецкий орех'] }],
      ['churchkhela', '🍬', 900, { hy: ['Չուրչխելա', 'Ընկույզով'], en: ['Churchkhela', 'With walnuts'], ru: ['Чурчхела', 'С грецким орехом'] }],
      ['lagidze', '🥤', 900, { hy: ['Լագիձե', 'Թարխունի լիմոնադ'], en: ['Lagidze', 'Tarragon lemonade'], ru: ['Лагидзе', 'Тархунный лимонад'] }],
    ],
    r_seed5: [
      ['philadelphia', '🍣', 5200, { hy: ['Ֆիլադելֆիա ռոլ', 'Սաղմոն, կրեմ-պանիր, 8 հատ'], en: ['Philadelphia roll', 'Salmon, cream cheese, 8 pcs'], ru: ['Филадельфия', 'Лосось, сливочный сыр, 8 шт.'] }],
      ['california', '🍤', 4400, { hy: ['Կալիֆոռնիա ռոլ', 'Ծովախեցգետին, ավոկադո'], en: ['California roll', 'Crab, avocado'], ru: ['Калифорния', 'Краб, авокадо'] }],
      ['ramen', '🍜', 4800, { hy: ['Ռամեն', 'Խոզի մսով և ձվով'], en: ['Ramen', 'With pork and egg'], ru: ['Рамен', 'Со свининой и яйцом'] }],
      ['wok', '🥡', 3900, { hy: ['Վոկ հավով', 'Նուդլս, բանջարեղեն, տերիյակի'], en: ['Chicken wok', 'Noodles, vegetables, teriyaki'], ru: ['Вок с курицей', 'Лапша, овощи, терияки'] }],
      ['edamame', '🫛', 1800, { hy: ['Էդամամե', 'Աղով'], en: ['Edamame', 'Salted'], ru: ['Эдамаме', 'С солью'] }],
      ['mochi', '🍡', 1600, { hy: ['Մոչի', '3 հատ'], en: ['Mochi', '3 pcs'], ru: ['Моти', '3 шт.'] }],
    ],
    r_seed6: [
      ['kchuch', '🍲', 4200, { hy: ['Կճուճ', 'Միս և բանջարեղեն կավե ամանում'], en: ['Kchuch', 'Meat and vegetables in a clay pot'], ru: ['Кчуч', 'Мясо и овощи в глиняном горшке'] }],
      ['tjvjik', '🍳', 3400, { hy: ['Տժվժիկ', 'Տնական'], en: ['Tjvjik', 'Homemade fried liver'], ru: ['Тжвжик', 'Домашняя жареная печень'] }],
      ['lahmajo', '🫓', 1200, { hy: ['Լահմաջո', 'Բարակ խմոր, աղացած միս'], en: ['Lahmajun', 'Thin dough, minced meat'], ru: ['Лахмаджо', 'Тонкое тесто, фарш'] }],
      ['schnitzel', '🍗', 3800, { hy: ['Հավի շնիցել', 'Կարտոֆիլով'], en: ['Chicken schnitzel', 'With potatoes'], ru: ['Куриный шницель', 'С картофелем'] }],
      ['gyumri_salad', '🥗', 2100, { hy: ['Գյումրիական աղցան', 'Բանջարեղեն և պանիր'], en: ['Gyumri salad', 'Vegetables and cheese'], ru: ['Гюмрийский салат', 'Овощи и сыр'] }],
      ['pakhlava', '🍯', 1400, { hy: ['Փախլավա', 'Մեղրով և ընկույզով'], en: ['Baklava', 'Honey and walnuts'], ru: ['Пахлава', 'С мёдом и орехами'] }],
    ],
    r_seed7: [
      ['chicken_bbq', '🍗', 3900, { hy: ['Հավի խորոված', 'Մանղալի վրա'], en: ['Chicken barbecue', 'Grilled over charcoal'], ru: ['Шашлык из курицы', 'На мангале'] }],
      ['lamb_bbq', '🍖', 5200, { hy: ['Գառան խորոված', 'Մանղալի վրա'], en: ['Lamb barbecue', 'Grilled over charcoal'], ru: ['Шашлык из баранины', 'На мангале'] }],
      ['veg_bbq', '🫑', 2400, { hy: ['Բանջարեղենի խորոված', 'Սմբուկ, պղպեղ, լոլիկ'], en: ['Grilled vegetables', 'Eggplant, pepper, tomato'], ru: ['Овощи на мангале', 'Баклажан, перец, томаты'] }],
      ['cheese_plate', '🧀', 3600, { hy: ['Պանրի ափսե', 'Տեղական պանիրներ'], en: ['Cheese plate', 'Local cheeses'], ru: ['Сырная тарелка', 'Местные сыры'] }],
      ['herbal_tea', '🍵', 1200, { hy: ['Խոտաբույսերի թեյ', 'Թեյնիկ'], en: ['Herbal tea', 'A pot'], ru: ['Травяной чай', 'Чайник'] }],
      ['honey_cake', '🍰', 1800, { hy: ['Մեղրով տորթ', 'Կտոր'], en: ['Honey cake', 'A slice'], ru: ['Медовик', 'Кусочек'] }],
    ],
    r_seed8: [
      ['ishkhan', '🐟', 6500, { hy: ['Իշխան', 'Թարմ, մանղալի վրա'], en: ['Ishkhan trout', 'Fresh, grilled'], ru: ['Ишхан', 'Свежий, на мангале'] }],
      ['sig', '🐠', 4200, { hy: ['Սիգ', 'Տապակած'], en: ['Whitefish', 'Fried'], ru: ['Сиг', 'Жареный'] }],
      ['fish_soup', '🥣', 2800, { hy: ['Ձկան ապուր', 'Բանջարեղենով'], en: ['Fish soup', 'With vegetables'], ru: ['Уха', 'С овощами'] }],
      ['greek_salad', '🥗', 2400, { hy: ['Հունական աղցան', 'Ֆետա և ձիթապտուղ'], en: ['Greek salad', 'Feta and olives'], ru: ['Греческий салат', 'Фета и маслины'] }],
      ['latte', '☕', 1300, { hy: ['Լատե', '300 մլ'], en: ['Latte', '300 ml'], ru: ['Латте', '300 мл'] }],
      ['brownie', '🍫', 1500, { hy: ['Բրաունի', 'Շոկոլադե'], en: ['Brownie', 'Chocolate'], ru: ['Брауни', 'Шоколадный'] }],
    ],
  };

  // Delivery terms (same for every venue in this demo)
  const TERMS = { fee: 1000, freeFrom: 15000, minOrder: 3000, etaMin: 40, etaMax: 60, closeBuffer: 30 };

  // Menu of a venue in `lang` (falls back to Armenian), or null when the venue doesn't deliver
  function menuFor(restaurantId, lang) {
    const list = M[restaurantId];
    if (!list) return null;
    return list.map(([id, emoji, price, tr]) => {
      const [name, description] = tr[lang] || tr.hy;
      return { id, emoji, price, name, description };
    });
  }

  TB.menu = { menuFor, TERMS };
})(window.TB);
