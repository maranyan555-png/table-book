'use strict';
// Seeders: data created by the app itself.
//  - TB.seed(state):      once — the demo catalogue (8 fictional venues with tables and delivery menus).
//                         Added on first run, or later into data that has no venues yet (see server/app.js).
//                         Venues the admin deletes don't come back. Empty RESTAURANTS to start empty.
//  - TB.seedAdmin(state): every start — the administrator account from js/config.js.
(function (TB) {
  const img = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=900&q=70`;

  // Menu categories
  const MAIN = 'Հիմնական ուտեստներ';
  const STARTER = 'Աղցաններ և նախուտեստներ';
  const DESSERT = 'Աղանդեր';
  const DRINK = 'Ըմպելիքներ';

  // { name, city, cuisine, address, description, image, avgCheck, phone, open, close,
  //   tables: [[seats, zone], ..], menu: [[name, category, description, price ֏], ..] }
  const RESTAURANTS = [
    {
      name: 'Նռան այգի', city: 'yerevan', cuisine: ['armenian'], address: 'Աբովյան փ. 12',
      description: 'Ավանդական հայկական խոհանոց ժամանակակից մատուցմամբ․ խորոված, տոլմա և տեղական գինիներ բակային այգում։',
      image: img('1517248135467-4c7edcad34c4'), avgCheck: 9000, phone: '+37410520101', open: '11:00', close: '23:00',
      tables: [[2, 'hall'], [2, 'hall'], [4, 'hall'], [4, 'window'], [6, 'terrace'], [8, 'vip']],
      menu: [
        ['Խոզի խորոված', MAIN, 'Մանղալի վրա, սոխով և լավաշով', 4500],
        ['Տոլմա', MAIN, 'Խաղողի տերևով, մածունով', 3200],
        ['Խաշլամա', MAIN, 'Գառան միս բանջարեղենով', 4800],
        ['Ամառային աղցան', STARTER, 'Լոլիկ, վարունգ, կանաչի', 2200],
        ['Գաթա', DESSERT, 'Տնական, քաղցր խորիզով', 1500],
        ['Թան', DRINK, '0.5 լ', 600],
      ],
    },
    {
      name: 'Կասկադ Կոֆի', city: 'yerevan', cuisine: ['cafe', 'european'], address: 'Թամանյան փ. 5',
      description: 'Լուսավոր սրճարան Կասկադի մոտ․ սպեշալթի սուրճ, թարմ թխվածքներ և նախաճաշեր ամբողջ օրը։',
      image: img('1554118811-1e0d58224f24'), avgCheck: 4500, phone: '+37410520102', open: '08:00', close: '22:00',
      tables: [[2, 'window'], [2, 'window'], [2, 'hall'], [4, 'hall'], [4, 'terrace']],
      menu: [
        ['Ավոկադո տոստ', MAIN, 'Ձվով և ծիլերով', 2800],
        ['Կրուասան', DESSERT, 'Կարագով, թարմ թխված', 1200],
        ['Չիզքեյք', DESSERT, 'Նյու Յորք, հատապտուղներով', 2200],
        ['Կապուչինո', DRINK, 'Սպեշալթի սուրճ, 300 մլ', 1400],
        ['Ֆլեթ ուայթ', DRINK, 'Կրկնակի էսպրեսո կաթով', 1600],
        ['Լիմոնադ', DRINK, 'Տնական, անանուխով', 1300],
      ],
    },
    {
      name: 'Տրատորիա Լուչե', city: 'yerevan', cuisine: ['italian'], address: 'Սարյան փ. 18',
      description: 'Ձեռագործ պաստա, փայտի վառարանի պիցցա և իտալական դեսերտներ ջերմ, ընտանեկան մթնոլորտում։',
      image: img('1555396273-367ea4eb4db5'), avgCheck: 11000, phone: '+37410520103', open: '12:00', close: '23:30',
      tables: [[2, 'hall'], [4, 'hall'], [4, 'hall'], [6, 'hall'], [4, 'terrace'], [10, 'vip']],
      menu: [
        ['Պիցցա Մարգարիտա', MAIN, 'Մոցարելլա, լոլիկ, ռեհան', 3800],
        ['Պիցցա Դիավոլա', MAIN, 'Կծու սալյամի', 4500],
        ['Կարբոնարա', MAIN, 'Ձեռագործ սպագետի, գուանչալե', 4200],
        ['Լազանյա', MAIN, 'Բոլոնեզ և բեշամել', 4600],
        ['Կապրեզե', STARTER, 'Մոցարելլա և լոլիկ', 2900],
        ['Տիրամիսու', DESSERT, 'Դասական', 2400],
      ],
    },
    {
      name: 'Թիֆլիս Հաուս', city: 'yerevan', cuisine: ['georgian'], address: 'Պուշկինի փ. 27',
      description: 'Խաչապուրի, խինկալի և վրացական գինիներ․ մեծ սեղաններ ընկերական հավաքների համար։',
      image: img('1414235077428-338989a2e8c0'), avgCheck: 8000, phone: '+37410520104', open: '12:00', close: '00:00',
      tables: [[4, 'hall'], [4, 'hall'], [6, 'hall'], [8, 'hall'], [12, 'vip']],
      menu: [
        ['Աջարական խաչապուրի', MAIN, 'Պանիր, ձու, կարագ', 3500],
        ['Խինկալի (5 հատ)', MAIN, 'Տավարի և խոզի մսով', 3000],
        ['Չակապուլի', MAIN, 'Գառան միս թարխունով', 4400],
        ['Փխալի', STARTER, 'Սպանախ և ընկույզ', 2600],
        ['Չուրչխելա', DESSERT, 'Ընկույզով', 900],
        ['Լագիձե', DRINK, 'Թարխունի լիմոնադ', 900],
      ],
    },
    {
      name: 'Սակուրա Բար', city: 'yerevan', cuisine: ['asian'], address: 'Մաշտոցի պող. 41',
      description: 'Սուշի, ռամեն և վոկ․ բաց խոհանոց, որտեղ կարող եք հետևել շեֆերի աշխատանքին։',
      image: img('1552566626-52f8b828add9'), avgCheck: 12000, phone: '+37410520105', open: '12:00', close: '23:00',
      tables: [[2, 'window'], [2, 'hall'], [4, 'hall'], [4, 'hall'], [6, 'vip']],
      menu: [
        ['Ֆիլադելֆիա ռոլ', MAIN, 'Սաղմոն, կրեմ-պանիր, 8 հատ', 5200],
        ['Կալիֆոռնիա ռոլ', MAIN, 'Ծովախեցգետին, ավոկադո', 4400],
        ['Ռամեն', MAIN, 'Խոզի մսով և ձվով', 4800],
        ['Վոկ հավով', MAIN, 'Նուդլս, բանջարեղեն, տերիյակի', 3900],
        ['Էդամամե', STARTER, 'Աղով', 1800],
        ['Մոչի', DESSERT, '3 հատ', 1600],
      ],
    },
    {
      name: 'Սև Ծովակ', city: 'gyumri', cuisine: ['armenian', 'european'], address: 'Ռիժկովի փ. 3',
      description: 'Գյումրիի պատմական կենտրոնում՝ քարե սրահ, տնական ուտեստներ և կենդանի երաժշտություն ուրբաթ երեկոները։',
      image: img('1559339352-11d035aa65de'), avgCheck: 7000, phone: '+37431220106', open: '11:00', close: '23:00',
      tables: [[2, 'hall'], [4, 'hall'], [4, 'hall'], [6, 'hall'], [8, 'terrace']],
      menu: [
        ['Կճուճ', MAIN, 'Միս և բանջարեղեն կավե ամանում', 4200],
        ['Տժվժիկ', MAIN, 'Տնական', 3400],
        ['Հավի շնիցել', MAIN, 'Կարտոֆիլով', 3800],
        ['Լահմաջո', STARTER, 'Բարակ խմոր, աղացած միս', 1200],
        ['Գյումրիական աղցան', STARTER, 'Բանջարեղեն և պանիր', 2100],
        ['Փախլավա', DESSERT, 'Մեղրով և ընկույզով', 1400],
      ],
    },
    {
      name: 'Անտառի տնակ', city: 'dilijan', cuisine: ['armenian', 'grill'], address: 'Մյասնիկյան փ. 8',
      description: 'Փայտե տնակ անտառի եզրին․ մանղալ, տեղական պանիրներ և խոտաբույսերով թեյ բուխարու մոտ։',
      image: img('1600891964599-f61ba0e24092'), avgCheck: 8500, phone: '+37426820107', open: '10:00', close: '22:00',
      tables: [[2, 'terrace'], [4, 'terrace'], [4, 'hall'], [6, 'hall'], [8, 'vip']],
      menu: [
        ['Հավի խորոված', MAIN, 'Մանղալի վրա', 3900],
        ['Գառան խորոված', MAIN, 'Մանղալի վրա', 5200],
        ['Բանջարեղենի խորոված', STARTER, 'Սմբուկ, պղպեղ, լոլիկ', 2400],
        ['Պանրի ափսե', STARTER, 'Տեղական պանիրներ', 3600],
        ['Մեղրով տորթ', DESSERT, 'Կտոր', 1800],
        ['Խոտաբույսերի թեյ', DRINK, 'Թեյնիկ', 1200],
      ],
    },
    {
      name: 'Լճափնյա սրճարան', city: 'sevan', cuisine: ['cafe', 'fish'], address: 'Սևանի թերակղզի',
      description: 'Լճի տեսարանով սրճարան․ իշխան, թարմ աղցաններ և սուրճ բաց պատշգամբում։',
      image: img('1501339847302-ac426a4a7cbb'), avgCheck: 6500, phone: '+37426120108', open: '09:00', close: '21:00',
      tables: [[2, 'terrace'], [2, 'terrace'], [4, 'terrace'], [4, 'hall'], [6, 'hall']],
      menu: [
        ['Իշխան', MAIN, 'Թարմ, մանղալի վրա', 6500],
        ['Սիգ', MAIN, 'Տապակած', 4200],
        ['Ձկան ապուր', MAIN, 'Բանջարեղենով', 2800],
        ['Հունական աղցան', STARTER, 'Ֆետա և ձիթապտուղ', 2400],
        ['Բրաունի', DESSERT, 'Շոկոլադե', 1500],
        ['Լատե', DRINK, '300 մլ', 1300],
      ],
    },
  ];

  TB.seed = function seed(state) {
    const now = new Date().toISOString();
    RESTAURANTS.forEach((r, i) => {
      const id = 'r_seed' + (i + 1);
      const { tables, menu, ...rest } = r;
      state.restaurants.push({ id, ...rest, slotMinutes: 30, durationMin: 120, active: true, delivery: true, createdAt: now });
      tables.forEach(([seats, zone], j) => {
        state.tables.push({ id: `t_seed${i + 1}_${j + 1}`, restaurantId: id, label: String(j + 1), seats, zone, active: true });
      });
      (menu || []).forEach(([name, category, description, price], j) => {
        state.menu.push({ id: `m_seed${i + 1}_${j + 1}`, restaurantId: id, name, category, description, price, available: true });
      });
    });
    // Remember that the demo was added, so venues the admin deletes don't come back
    state.demoSeeded = true;
    TB.seedNumbers(state);
  };

  // Every venue has a simple number (1, 2, 3…) besides its id: GET /api/restaurants/3.
  // Numbers are never reused: state.restaurantSeq is the last one given. Gives numbers to venues
  // that have none (demo venues, data from before numbers existed), in the order they were added.
  // Returns true if it changed something (the caller saves).
  TB.seedNumbers = function seedNumbers(state) {
    let changed = false;
    let seq = Math.max(state.restaurantSeq || 0, ...state.restaurants.map((r) => r.number || 0));
    state.restaurants.forEach((r) => {
      if (!Number.isInteger(r.number) || r.number < 1) { r.number = ++seq; changed = true; }
    });
    if (state.restaurantSeq !== seq) { state.restaurantSeq = seq; changed = true; }
    return changed;
  };

  // Ends this browser's session if it belongs to `userId` (same key as the session in js/api.js)
  function signOutIf(userId) {
    try {
      const s = JSON.parse(localStorage.getItem('tablebook.session') || 'null');
      if (s && s.userId === userId) localStorage.removeItem('tablebook.session');
    } catch { /* storage unavailable */ }
  }

  // Creates the admin account if it's missing and keeps it matching js/config.js (login + password hash),
  // so `npm run set-admin` takes effect on the next page load. Only this account is an admin.
  // Returns true when it changed something (the caller saves).
  TB.seedAdmin = function seedAdmin(state) {
    const cfg = TB.config && TB.config.admin;
    if (!cfg) return false;
    let changed = false;
    let admin = state.users.find((u) => u.email === cfg.login);
    if (!admin) {
      admin = { id: TB.util.randomId('u'), name: 'Ադմին', email: cfg.login, phone: '', createdAt: new Date().toISOString() };
      state.users.push(admin);
      changed = true;
    }
    const want = { hash: cfg.hash, salt: cfg.salt, role: 'admin', adminKey: cfg.hash, blocked: false };
    // Password changed in config: whoever is signed in as the admin in this browser must log in again
    if (admin.hash && admin.hash !== cfg.hash) signOutIf(admin.id);
    if (Object.keys(want).some((k) => admin[k] !== want[k])) { Object.assign(admin, want); changed = true; }
    state.users.forEach((u) => {
      if (u !== admin && (u.role === 'admin' || u.adminKey)) { u.role = 'user'; delete u.adminKey; changed = true; }
    });
    return changed;
  };
})(window.TB);
