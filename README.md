# Table-Book

Սրճարանների և ռեստորանների սեղանների ամրագրման վեբ հավելված (հայերեն, ֏)։

## Գործարկում

Պետք է [Node.js](https://nodejs.org) 22.5 կամ ավելի նոր (ներկառուցված SQLite-ի համար)։ Կայքի էջերը գրված են **React**-ով (`client/`), և Vite-ը դրանք կառուցում է `dist/` թղթապանակում։ Այս թղթապանակից․

```
npm install
npm start
```

`npm install`-ը պետք է մեկ անգամ (և ամեն անգամ, երբ `package.json`-ը փոխվում է)։ `npm start`-ը նախ կառուցում է կայքը, հետո գործարկում սերվերը։ Բացեք http://localhost:3000 ։ Այլ պորտ՝ `PORT=8080 npm start`։ Ուրիշ սարքերից (օր.՝ հեռախոսից նույն Wi-Fi-ում) բացելու համար՝ `HOST=0.0.0.0`։

| Հրաման | Ինչ է անում |
|---|---|
| `npm start` | կառուցում է React կայքը (`vite build` → `dist/`) և գործարկում սերվերը (`server.js`) |
| `npm run serve` | միայն սերվերը, առանց նորից կառուցելու |
| `npm run dev` | մշակման ռեժիմ՝ http://localhost:5173, փոփոխությունները երևում են անմիջապես (hot reload)։ API-ն գնում է :3000 սերվերին, ուստի մյուս տերմինալում աշխատեցրեք `npm run serve` |
| `npm run build` | միայն կառուցում է կայքը `dist/`-ում |
| `npm run set-admin` | փոխում է ադմինի մուտքանունն ու գաղտնաբառը (հետո վերագործարկեք սերվերը) |
| `npm run seed-sql` | `js/seed.js`-ի փորձնական տվյալներից ստեղծում է `database/seed.sql`-ը |
| `npm run db` | նոր SQLite բազա՝ `database/table-book.db` (schema.sql + seed.sql)։ Եթե բազայում արդեն օգտատերեր կամ ամրագրումներ կան, չի փոխարինում (`npm run db -- --force`՝ ջնջել և սկսել նորից) |
| `npm run postman` | `js/routes.js`-ից ստեղծում է Postman-ի հավաքածուն՝ `postman/table-book.postman_collection.json` |

Հրամանները աշխատում են Git Bash-ում (Windows), ինչպես նաև macOS/Linux տերմինալում։

## Տվյալներ

Բոլոր տվյալները (օգտատերեր, վայրեր, սեղաններ, ամրագրումներ, տուգանքներ, մենյու, պատվերներ) պահվում են սերվերում՝ **`database/table-book.db`** SQLite ֆայլում։ Սերվերն այն ստեղծում է առաջին գործարկման ժամանակ (փորձնական 8 վայրով և ադմինի հաշվով), եթե ֆայլը չկա։ Ֆայլը կարելի է բացել [DB Browser for SQLite](https://sqlitebrowser.org/)-ով։ Պահուստային պատճեն՝ պատճենեք ֆայլը, երբ սերվերը կանգնեցված է։

- Բիզնես կանոնները (`js/api.js`) աշխատում են **սերվերում** (`server/app.js`), իսկ React էջերը նրանց կանչում են `client/api.js`-ով՝ REST հասցեներով (տես «API» բաժինը)։
- Գաղտնաբառի hash-երը և `js/config.js`-ը բրաուզեր չեն հասնում։
- Փոփոխությունները (ամրագրում, պատվեր) բոլոր բաց էջերում երևում են անմիջապես (`GET /api/events`)։
- Այլ ֆայլով գործարկել (օր.՝ թեստերի համար)՝ `node server.js --db=path/to/test.db`։

### API (REST)

Ամեն գործողություն ունի իր HTTP մեթոդն ու հասցեն (`js/routes.js`)։ Body-ն JSON է (`Content-Type: application/json`), պատասխանը՝ `{ "ok": true, "data": … }` (`200`, ստեղծելիս՝ `201`) կամ `{ "error": { "code": "…", "extra": {…} } }` HTTP կոդով՝ `400` սխալ տվյալներ, `401` մուտք չկա / սխալ գաղտնաբառ, `403` արգելված, `404` չգտնվեց, `405` սխալ մեթոդ, `409` կանոնը թույլ չտվեց (օր.՝ սեղանը զբաղված է), `415` body-ն JSON չէ, `429` շատ հարցումներ։

| Մեթոդ | Հասցե | Ինչ է անում |
|---|---|---|
| POST | `/api/auth/register` | գրանցում, քայլ 1 (`{ name, email, phone, password }`) |
| POST | `/api/auth/register/confirm` | գրանցում, քայլ 2 (`{ code }`) → token |
| POST | `/api/auth/register/resend` · DELETE `/api/auth/register` | կոդը նորից · չեղարկել գրանցումը |
| POST | `/api/auth/login` | մուտք (`{ email, password }`) → token |
| POST | `/api/auth/logout` | ելք (token-ը անվավեր է դառնում) |
| GET · PUT | `/api/me` | իմ տվյալները · փոխել (`{ name, phone }`) |
| GET | `/api/me/bookings` · `/api/me/orders` · `/api/me/penalties` | իմ ամրագրումները · պատվերները · տուգանքները |
| GET | `/api/restaurants?q=&city=&cuisine=` · `/api/restaurants/filters` | վայրերի ցանկ · քաղաքներ և խոհանոցներ |
| GET | `/api/restaurants/:id` · `/api/restaurants/:id/menu` | վայրը · մենյուն |
| GET | `/api/restaurants/:id/slots?date=&guests=` | ազատ ժամեր |
| GET | `/api/restaurants/:id/tables?date=&time=&guests=` | սեղանները այդ ժամին |
| POST · GET | `/api/bookings` · `/api/bookings/:id` | ամրագրել · ամրագրումը |
| POST | `/api/bookings/:id/cancel` | չեղարկել ամրագրումը |
| POST · GET | `/api/orders` · `/api/orders/:id` | պատվիրել · պատվերը |
| POST | `/api/orders/:id/cancel` | չեղարկել պատվերը |
| POST | `/api/messages` | «Կապ մեզ հետ» հաղորդագրություն |
| GET | `/api/admin/stats` | ադմին. ամփոփում |
| GET · POST | `/api/admin/restaurants` | վայրեր · նոր վայր |
| GET · PUT · DELETE | `/api/admin/restaurants/:id` | վայրը · փոխել · ջնջել |
| GET · POST | `/api/admin/restaurants/:id/tables` · `/menu` | սեղաններ / մենյու · ավելացնել |
| PUT · DELETE | `/api/admin/tables/:id` · `/api/admin/menu/:id` | փոխել · ջնջել |
| GET | `/api/admin/bookings` · `/orders` · `/users` · `/penalties` · `/messages` | ցանկեր (ֆիլտրերը՝ query-ով) |
| PUT | `/api/admin/{bookings,orders,penalties,messages}/:id/status` | կարգավիճակ (`{ status }`) |
| PUT · DELETE | `/api/admin/users/:id/blocked` · `/api/admin/users/:id` | արգելափակել (`{ blocked }`) · ջնջել |

**Ռեստորանի համարը.** ամեն վայր ունի պարզ թվային համար՝ `number` (1, 2, 3…), բացի ներքին `id`-ից (`r_seed3`)։ Բոլոր հասցեներում `:id`-ի տեղը և `restaurantId`-ի (query/body) տեղը կարելի է գրել թե՛ համարը, թե՛ id-ն՝ `GET /api/restaurants/3` = `GET /api/restaurants/r_seed3`։ Համարները չեն կրկնվում. ջնջված վայրի համարը նոր վայրի չի տրվում։

**Postman**՝ `npm run postman`, հետո Postman-ում **File → Import** → `postman/table-book.postman_collection.json`։ Բոլոր հարցումները պատրաստ են. սկզբում ուղարկեք `POST /api/auth/login`-ը, այն token-ը կպահի `{{token}}`-ում, և մյուսները ինքնաբերաբար կուղարկեն այն։

### Մուտք. JWT

Մուտքը **JWT**-ով է (HS256, `server/jwt.js`, 14 օր)։

- `login`-ը և `confirmRegistration`-ը պատասխանում վերադարձնում են token-ը. `{ "ok": true, "data": {…}, "token": "eyJ…", "expiresAt": "…" }`։
- Token-ը **cookie-ով չի պահվում և չի ընդունվում**. սերվերը այն կարդում է միայն `Authorization: Bearer <token>` վերնագրից։
- **Բրաուզերը** (`client/api.js`) token-ը պահում է **localStorage**-ում (`tablebook.token`) և ուղարկում ամեն հարցման հետ։ `logout`-ի ժամանակ, ինչպես նաև եթե սերվերն այլևս չի ընդունում այն (ժամկետանց, արգելափակված հաշիվ), token-ը ջնջվում է։
- **Postman / այլ ծրագրեր**՝ նույն վերնագիրը (Postman-ում՝ Authorization → Bearer Token)։
- `logout`-ը token-ը անվավեր է դարձնում անմիջապես (նաև մինչև ժամկետի ավարտը)։
- Ուշադրություն. localStorage-ը JavaScript-ի համար հասանելի է, ուստի XSS-ի դեպքում token-ը կարող է գողացվել։ React-ը բոլոր տվյալները ցույց է տալիս escape արված. մի օգտագործեք `dangerouslySetInnerHTML` օգտատիրոջ տվյալների համար (այն օգտագործվում է միայն `client/ui.jsx`-ի ֆիքսված պատկերակների համար)։
- Ստորագրման բանալին՝ `JWT_SECRET` միջավայրի փոփոխականը (առնվազն 32 նիշ), իսկ եթե այն չկա՝ `database/jwt-secret.key` ֆայլը, որը սերվերը ստեղծում է ինքը (git-ում չէ)։ Բանալին փոխելով բոլորը դուրս են գալիս հաշիվներից։
- Գրանցումը (կոդով հաստատումը) կապված է `tb_cid` cookie-ին, ուստի `register`-ը և `confirmRegistration`-ը պետք է ուղարկվեն նույն կլիենտից (Postman-ը cookie-ները պահում է ինքը)։

Postman-ում token-ը ավտոմատ պահելու համար՝ login հարցման **Scripts → Post-response**․

```js
const t = pm.response.json().token;
if (t) pm.collectionVariables.set('token', t);
```

Եվ մյուս հարցումներում՝ Authorization → Bearer Token → `{{token}}`։

### Տվյալները մի համակարգչից մյուսը (git-ով)

`table-book.db`-ն git-ում չէ (երկուական ֆայլ է և պարունակում է մուտքերը)։ Փոխարենը սերվերը **ամեն փոփոխությունից հետո** բոլոր տվյալները գրում է **`database/data.sql`** տեքստային ֆայլում (մուտքերի session-ները՝ ոչ), որը git-ում է․

1. Համակարգիչ A՝ `git add database/data.sql`, `git commit`, `git push`։
2. Համակարգիչ B՝ `git pull`, հետո `npm start`. սերվերը տեսնում է, որ `data.sql`-ը տարբեր է, և բեռնում է այն իր բազայում («Loaded the data from database/data.sql»)։

Ամեն անգամ աշխատեք մեկ համակարգչով. եթե երկուսում էլ փոփոխություններ արվեն մինչև pull, git-ը `data.sql`-ում կցույց տա կոնֆլիկտ։ `data.sql`-ում կան օգտատերերի գաղտնաբառերի hash-երը, ուստի repository-ն պահեք **private**։

## Ադմին

Ադմինը մեկն է. նրա մուտքանունն ու գաղտնաբառի hash-ը `js/config.js`-ում են։ Ադմինի հաշիվը ստեղծում է **seeder**-ը (`js/seed.js`, `TB.seedAdmin`)՝ կայքի ամեն բեռնման ժամանակ. եթե հաշիվը չկա, ստեղծում է, իսկ եթե `config.js`-ում գաղտնաբառը փոխվել է, թարմացնում է։ Գրանցվել պետք չէ, ադմինը մտնում է սովորական «Մուտք» էջից։ Ադմինի վահանակի հասցեն՝ http://localhost:3000/admin (մուտք գործած չլինելու դեպքում նախ կբացվի «Մուտք» էջը)։ Փոխել մուտքանունն ու գաղտնաբառը (հետո վերագործարկեք սերվերը)․

```
npm run set-admin
```

## Գրանցում և առաքում

- Գրանցումն ավարտվում է էլ. փոստին ուղարկվող 6-նիշանոց կոդով։ Քանի դեռ նամակ ուղարկող ծառայություն չկա, `js/config.js`-ում `testCodes: true` է, և կոդը ցույց է տրվում էկրանին։
- Առաքում․ ադմինը վայրի համար միացնում է «Առաքում»-ը և լրացնում «Մենյու»-ն։ Այցելուն ավելացնում է ուտեստներ զամբյուղ, նշում հասցեն և պատվիրում (վճարում՝ ստանալիս, առաքումն անվճար է)։ Պատվերների կարգավիճակը ադմինը փոխում է «Պատվերներ» բաժնում։

## Կառուցվածք

```
index.html            — էջի կմախք (Vite-ի մուտքը)
vite.config.js        — Vite. build → dist/, dev սերվերի /api proxy
css/styles.css        — դիզայն (light/dark, mobile-first)
client/main.jsx       — React-ի մեկնարկ (router, մուտքի վիճակ)
client/App.jsx        — header, footer, էջերի հասցեներ (/, /r/3, /login, /me, /admin/…)
client/api.js         — բրաուզեր → սերվեր. api.*-ի կանչերը REST-ով, JWT, live թարմացումներ
client/session.jsx    — ով է մուտք գործել (GET /api/me)
client/cart.js        — առաքման զամբյուղ
client/ui.jsx         — toast, modal, հաստատման պատուհան, dropdown, ձևերի սխալներ, պատկերակներ
client/hooks.js       — useAsync, useLive, useTitle
client/site.js        — կայքի կոնտակտային տվյալներ («Կապ մեզ հետ» էջ). փոխեք ձեր իրականով
client/pages/         — էջեր (գլխավոր, ռեստորան, մուտք/գրանցում, իմ ամրագրումները, առաքում, կապ)
client/pages/admin/   — ադմինի վահանակ
dist/                 — կառուցված կայքը (npm run build, git-ում չէ)
js/i18n.js            — թարգմանությունների միջուկ, ֏ և ամսաթվերի ձևաչափում  [սերվեր + բրաուզեր]
js/locales/hy.js      — հայերեն տեքստեր  [սերվեր + բրաուզեր]
js/util.js            — օգնական ֆունկցիաներ (հեռախոս +374, ամսաթվեր, …)  [սերվեր + բրաուզեր]
js/routes.js          — REST հասցեները (method + path ամեն ֆունկցիայի համար)  [սերվեր + բրաուզեր]
js/seed.js            — seeder-ներ. սկզբնական վայրեր (մեկ անգամ) և ադմինի հաշիվ (ամեն գործարկում)  [սերվեր]
js/api.js             — ողջ բիզնես-տրամաբանությունը (auth, հասանելիություն, ամրագրում, ադմին)  [սերվեր]
js/config.js          — ադմինի մուտքանուն/գաղտնաբառի hash, փորձնական կոդերի ռեժիմ  [սերվեր, դրսից չի բացվում]
server.js             — Node.js սերվեր՝ dist/-ի կայքը + API
server/app.js         — API. js/api.js-ը սերվերում, JWT, REST router, /api/meta, /api/events
scripts/make-postman.js — Postman-ի հավաքածու (npm run postman)
postman/              — Postman-ի հավաքածուն (File → Import)
server/store.js       — SQLite պահոց (database/table-book.db)
server/jwt.js         — JWT (HS256). ստորագրում և ստուգում
scripts/set-admin-password.js — ադմինի մուտքանուն/գաղտնաբառ (npm run set-admin)
scripts/make-seed-sql.js — database/seed.sql-ը js/seed.js-ից (npm run seed-sql)
database/schema.sql   — տվյալների բազայի սխեման (SQLite / PostgreSQL / MySQL)
database/seed.sql     — փորձնական տվյալներ՝ 8 վայր, սեղաններ, մենյու
database/table-book.db — աշխատող SQLite բազա (git-ում չէ)
database/data.sql     — բազայի տեքստային պատճենը git-ի համար (սերվերը թարմացնում է ինքը)
scripts/make-db.js    — database/table-book.db-ի ստեղծում
package.json          — npm հրամաններ
```

## Ամրագրման տրամաբանություն

- Ամրագրումը պահվում է `confirmed` կարգավիճակով **միայն** `api.createBooking`-ի ներսում՝ սերվերում, գրառումները հերթով կատարելիս սեղանի ազատ լինելը կրկին ստուգելուց հետո (համընկնող ժամ, տեղերի քանակ, աշխատանքային ժամեր, անցած ժամ)։ Զբաղված սեղանի դեպքում ամրագրում չի ստեղծվում, նույնիսկ եթե երկու մարդ միաժամանակ են փորձում։
- Հաստատման էջը ցույց է տալիս պահված ամրագրման իրական կարգավիճակը։
- Ցանկացած այցելուի ամրագրումը/չեղարկումը անմիջապես թարմացնում է հասանելիությունը մյուսների էջերում (`/api/events`)։

## Նոր լեզու ավելացնել

1. Պատճենեք `js/locales/hy.js` → `js/locales/en.js`, փոխեք `register('en', { name, intl, currencySymbol }, {...})` և թարգմանեք արժեքները։
2. Ավելացրեք `import '../js/locales/en.js';` `client/shared.js`-ում `hy.js`-ից հետո, և `load('js/locales/en.js')` `server/app.js`-ում։
3. Լեզվի ընտրիչը footer-ում կհայտնվի ավտոմատ։

## Սահմանափակումներ (կարևոր)

- Սերվերը մեկ պրոցես է և ամբողջ տվյալները պահում է հիշողության մեջ (փոփոխված տողերը գրում է SQLite-ում)։ Սա հարմար է փոքր կայքի համար. մեծ ծավալների համար պետք կլինի SQL հարցումներով աշխատող տարբերակ։
- Ինտերնետում հրապարակելու համար անհրաժեշտ է HTTPS (cookie-ն այդ դեպքում պետք է լինի `Secure`)։
- Հին տարբերակում (երբ տվյալները բրաուզերում էին) գրանցված օգտատերերն ու ամրագրումներն ավտոմատ չեն տեղափոխվում բազա։
