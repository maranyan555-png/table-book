'use strict';
// Demo catalogue created on first run (fictional venues). No users and no bookings are seeded:
// the first account registered becomes the administrator.
(function (TB) {
  const img = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=900&q=70`;

  const RESTAURANTS = [
    {
      name: 'Նռան այգի', city: 'yerevan', cuisine: ['armenian'], address: 'Աբովյան փ. 12',
      description: 'Ավանդական հայկական խոհանոց ժամանակակից մատուցմամբ․ խորոված, տոլմա և տեղական գինիներ բակային այգում։',
      image: img('1517248135467-4c7edcad34c4'), avgCheck: 9000, phone: '+37410520101', open: '11:00', close: '23:00',
      tables: [[2, 'hall'], [2, 'hall'], [4, 'hall'], [4, 'window'], [6, 'terrace'], [8, 'vip']],
    },
    {
      name: 'Կասկադ Կոֆի', city: 'yerevan', cuisine: ['cafe', 'european'], address: 'Թամանյան փ. 5',
      description: 'Լուսավոր սրճարան Կասկադի մոտ․ սպեշալթի սուրճ, թարմ թխվածքներ և նախաճաշեր ամբողջ օրը։',
      image: img('1554118811-1e0d58224f24'), avgCheck: 4500, phone: '+37410520102', open: '08:00', close: '22:00',
      tables: [[2, 'window'], [2, 'window'], [2, 'hall'], [4, 'hall'], [4, 'terrace']],
    },
    {
      name: 'Տրատորիա Լուչե', city: 'yerevan', cuisine: ['italian'], address: 'Սարյան փ. 18',
      description: 'Ձեռագործ պաստա, փայտի վառարանի պիցցա և իտալական դեսերտներ ջերմ, ընտանեկան մթնոլորտում։',
      image: img('1555396273-367ea4eb4db5'), avgCheck: 11000, phone: '+37410520103', open: '12:00', close: '23:30',
      tables: [[2, 'hall'], [4, 'hall'], [4, 'hall'], [6, 'hall'], [4, 'terrace'], [10, 'vip']],
    },
    {
      name: 'Թիֆլիս Հաուս', city: 'yerevan', cuisine: ['georgian'], address: 'Պուշկինի փ. 27',
      description: 'Խաչապուրի, խինկալի և վրացական գինիներ․ մեծ սեղաններ ընկերական հավաքների համար։',
      image: img('1414235077428-338989a2e8c0'), avgCheck: 8000, phone: '+37410520104', open: '12:00', close: '00:00',
      tables: [[4, 'hall'], [4, 'hall'], [6, 'hall'], [8, 'hall'], [12, 'vip']],
    },
    {
      name: 'Սակուրա Բար', city: 'yerevan', cuisine: ['asian'], address: 'Մաշտոցի պող. 41',
      description: 'Սուշի, ռամեն և վոկ․ բաց խոհանոց, որտեղ կարող եք հետևել շեֆերի աշխատանքին։',
      image: img('1552566626-52f8b828add9'), avgCheck: 12000, phone: '+37410520105', open: '12:00', close: '23:00',
      tables: [[2, 'window'], [2, 'hall'], [4, 'hall'], [4, 'hall'], [6, 'vip']],
    },
    {
      name: 'Սև Ծովակ', city: 'gyumri', cuisine: ['armenian', 'european'], address: 'Ռիժկովի փ. 3',
      description: 'Գյումրիի պատմական կենտրոնում՝ քարե սրահ, տնական ուտեստներ և կենդանի երաժշտություն ուրբաթ երեկոները։',
      image: img('1559339352-11d035aa65de'), avgCheck: 7000, phone: '+37431220106', open: '11:00', close: '23:00',
      tables: [[2, 'hall'], [4, 'hall'], [4, 'hall'], [6, 'hall'], [8, 'terrace']],
    },
    {
      name: 'Անտառի տնակ', city: 'dilijan', cuisine: ['armenian', 'grill'], address: 'Մյասնիկյան փ. 8',
      description: 'Փայտե տնակ անտառի եզրին․ մանղալ, տեղական պանիրներ և խոտաբույսերով թեյ բուխարու մոտ։',
      image: img('1600891964599-f61ba0e24092'), avgCheck: 8500, phone: '+37426820107', open: '10:00', close: '22:00',
      tables: [[2, 'terrace'], [4, 'terrace'], [4, 'hall'], [6, 'hall'], [8, 'vip']],
    },
    {
      name: 'Լճափնյա սրճարան', city: 'sevan', cuisine: ['cafe', 'fish'], address: 'Սևանի թերակղզի',
      description: 'Լճի տեսարանով սրճարան․ իշխան, թարմ աղցաններ և սուրճ բաց պատշգամբում։',
      image: img('1501339847302-ac426a4a7cbb'), avgCheck: 6500, phone: '+37426120108', open: '09:00', close: '21:00',
      tables: [[2, 'terrace'], [2, 'terrace'], [4, 'terrace'], [4, 'hall'], [6, 'hall']],
    },
  ];

  TB.seed = function seed(state) {
    const now = new Date().toISOString();
    RESTAURANTS.forEach((r, i) => {
      const id = 'r_seed' + (i + 1);
      const { tables, ...rest } = r;
      state.restaurants.push({ id, ...rest, slotMinutes: 30, durationMin: 120, active: true, createdAt: now });
      tables.forEach(([seats, zone], j) => {
        state.tables.push({ id: `t_seed${i + 1}_${j + 1}`, restaurantId: id, label: String(j + 1), seats, zone, active: true });
      });
    });
  };
})(window.TB);
