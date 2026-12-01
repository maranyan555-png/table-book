# Table-Book

## 1. Ինչ է Table-Book-ը

Սրճարանների և ռեստորանների սեղանների ամրագրման և սննդի առաքման վեբ հավելված (հայերեն, ֏)։ Այցելուն գտնում է վայրը, ընտրում ամսաթիվը, ժամը և հյուրերի քանակը, ամրագրում ազատ սեղանը (կանխավճարով վայրերում՝ վճարելով) կամ պատվիրում առաքում։ Ադմինը կառավարում է վայրերը, սեղանները, մենյուն, ամրագրումները, պատվերները, հաղորդագրությունները և օգտատերերին։

## 2. Կառուցվածք

```
backend/            սերվերը՝ REST API, բիզնես կանոններ, SQLite բազա (Node.js, առանց փաթեթների)
  server.js         սերվերի մեկնարկը (port 3000), ծառայում է նաև frontend/dist-ը
  server/           API (app.js), SQLite պահոց (store.js), JWT (jwt.js)
  js/               բիզնես կանոններ (api.js), REST հասցեներ (routes.js), թարգմանություններ, seeder, config
  database/         սխեման (schema.sql), փորձնական տվյալներ (seed.sql), աշխատող բազան (table-book.db, git-ում չէ)
  scripts/          ադմինի գաղտնաբառ, բազայի և Postman-ի հավաքածուի ստեղծում
  postman/          Postman-ի հավաքածուն
frontend/           կայքի էջերը՝ React + Vite (port 5173)
  client/           React-ի էջերը, բաղադրիչները, API-ի կանչերը
  css/              ոճեր
```

React-ը թարգմանությունները և API-ի հասցեները վերցնում է `backend/js/`-ից (`i18n.js`, `locales/hy.js`, `util.js`, `routes.js`), ուստի դրանք սերվերի հետ միշտ նույնն են։

## 3. Պահանջներ

[Node.js](https://nodejs.org) **22.5** կամ ավելի նոր (ներկառուցված SQLite-ի համար)։ Հրամանները աշխատում են Git Bash-ում (Windows), macOS-ի և Linux-ի տերմինալում։

## 4. Գործարկում

Պետք է երկու տերմինալ։

**Backend** (առաջին տերմինալ, `backend` պանակից).

```bash
cd backend
npm start
```

- Սերվերը աշխատում է http://localhost:3000 հասցեում։
- `npm install` պետք չէ. սերվերը փաթեթներ չունի։
- Առաջին գործարկման ժամանակ սերվերն ինքն է ստեղծում `database/table-book.db`-ն (8 փորձնական վայրով և ադմինի հաշվով) և JWT-ի բանալին՝ `database/jwt-secret.key`։ `.env` ֆայլ պետք չէ։ Բանալին կարելի է տալ նաև `JWT_SECRET` փոփոխականով (առնվազն 32 նիշ)։
- Այլ պորտ՝ `PORT=8080 npm start`։

**Frontend** (երկրորդ տերմինալ, `frontend` պանակից).

```bash
cd frontend
npm install
npm run dev
```

- Բացեք http://localhost:5173 ։
- `/api` հարցումները Vite-ը ուղարկում է backend-ին (localhost:3000), ուստի backend-ը պետք է աշխատի։
- `npm install`-ը պետք է մեկ անգամ (և երբ `frontend/package.json`-ը փոխվում է)։

**Մեկ պորտով** (առանց Vite-ի). `frontend` պանակում `npm run build`, և backend-ը կծառայի պատրաստի կայքը http://localhost:3000 հասցեում։

| Հրաման | Պանակ | Ինչ է անում |
|---|---|---|
| `npm start` | `backend` | սերվերը (API + `frontend/dist`) |
| `npm run set-admin` | `backend` | ադմինի մուտքանուն և գաղտնաբառ |
| `npm run db` | `backend` | նոր բազա schema.sql + seed.sql-ից (`npm run db -- --force`՝ ջնջել և սկսել նորից) |
| `npm run seed-sql` | `backend` | `database/seed.sql`-ը `js/seed.js`-ից |
| `npm run postman` | `backend` | Postman-ի հավաքածուն՝ `postman/table-book.postman_collection.json` |
| `npm run dev` | `frontend` | մշակման ռեժիմ, http://localhost:5173 |
| `npm run build` | `frontend` | պատրաստի կայքը `frontend/dist/`-ում |
| `npm run preview` | `frontend` | ցույց է տալիս `dist/`-ը |

## 5. Ադմին

Ադմինը մեկն է. նրա մուտքանունն ու գաղտնաբառի hash-ը `backend/js/config.js`-ում են, իսկ հաշիվը ստեղծում է seeder-ը (`backend/js/seed.js`) սերվերի ամեն մեկնարկի ժամանակ։ Մուտքանունը կամ գաղտնաբառը փոխելու համար `backend` պանակից.

```bash
cd backend
npm run set-admin
```

Հետո վերագործարկեք սերվերը։ Ադմինը մտնում է սովորական «Մուտք» էջից, իսկ վահանակը բացվում է `/admin` հասցեում։

## 6. API

Հասցեները և մեթոդները `backend/js/routes.js`-ից են։ Body-ն JSON է (`Content-Type: application/json`)։ Պատասխանը՝ `{ "ok": true, "data": … }` կամ `{ "error": { "code": "…", "extra": {…} } }`։

**Ով կարող է կանչել.** «բոլորը»՝ առանց մուտքի, «օգտատեր»՝ `Authorization: Bearer <token>` (token-ը տալիս են `login`-ը և `register/confirm`-ը), «ադմին»՝ ադմինի token-ով։

| Մեթոդ | Հասցե | Ով | Հաջողություն |
|---|---|---|---|
| POST | `/api/auth/register` | բոլորը | 200 |
| POST | `/api/auth/register/confirm` | բոլորը (նույն կլիենտը, `tb_cid` cookie) | 200 + token |
| POST | `/api/auth/register/resend` | բոլորը | 200 |
| DELETE | `/api/auth/register` | բոլորը | 200 |
| POST | `/api/auth/login` | բոլորը | 200 + token |
| POST | `/api/auth/logout` | բոլորը (token-ով՝ այն անվավեր է դառնում) | 200 |
| GET | `/api/me` | բոլորը (առանց մուտքի՝ `data: null`) | 200 |
| PUT | `/api/me` | օգտատեր | 200 |
| GET | `/api/me/bookings` | օգտատեր | 200 |
| GET | `/api/me/orders` | օգտատեր | 200 |
| GET | `/api/restaurants` | բոլորը | 200 |
| GET | `/api/restaurants/filters` | բոլորը | 200 |
| GET | `/api/restaurants/:id` | բոլորը | 200 |
| GET | `/api/restaurants/:id/slots` | բոլորը | 200 |
| GET | `/api/restaurants/:id/tables` | բոլորը | 200 |
| GET | `/api/restaurants/:id/menu` | բոլորը | 200 |
| POST | `/api/bookings` | օգտատեր | 201 |
| GET | `/api/bookings/:id` | օգտատեր | 200 |
| POST | `/api/bookings/:id/cancel` | օգտատեր | 200 |
| POST | `/api/bookings/:id/pay` | օգտատեր | 200 |
| POST | `/api/orders` | օգտատեր | 201 |
| GET | `/api/orders/:id` | օգտատեր | 200 |
| POST | `/api/orders/:id/cancel` | օգտատեր | 200 |
| POST | `/api/messages` | բոլորը | 201 |
| GET | `/api/admin/stats` | ադմին | 200 |
| GET · POST | `/api/admin/restaurants` | ադմին | 200 · 201 |
| GET · PUT · DELETE | `/api/admin/restaurants/:id` | ադմին | 200 |
| GET · POST | `/api/admin/restaurants/:id/tables` | ադմին | 200 · 201 |
| PUT · DELETE | `/api/admin/tables/:id` | ադմին | 200 |
| GET · POST | `/api/admin/restaurants/:id/menu` | ադմին | 200 · 201 |
| PUT · DELETE | `/api/admin/menu/:id` | ադմին | 200 |
| GET | `/api/admin/bookings` | ադմին | 200 |
| PUT | `/api/admin/bookings/:id/status` | ադմին | 200 |
| DELETE | `/api/admin/bookings/:id` | ադմին | 200 |
| GET | `/api/admin/users` | ադմին | 200 |
| PUT | `/api/admin/users/:id/blocked` | ադմին | 200 |
| DELETE | `/api/admin/users/:id` | ադմին | 200 |
| GET | `/api/admin/orders` | ադմին | 200 |
| PUT | `/api/admin/orders/:id/status` | ադմին | 200 |
| GET | `/api/admin/messages` | ադմին | 200 |
| PUT | `/api/admin/messages/:id/status` | ադմին | 200 |
| DELETE | `/api/admin/messages/:id` | ադմին | 200 |
| GET | `/api/meta` | բոլորը | 200 (ցանկեր և հաստատուններ էջերի համար) |
| GET | `/api/events` | բոլորը | 200 (Server-Sent Events, տվյալների փոփոխություններ) |

`:id`-ի տեղը վայրերի համար կարելի է գրել թե՛ `id`-ն (`r_seed3`), թե՛ պարզ համարը (`3`)։

**Սխալների կոդերը.** `400` սխալ տվյալներ, `401` մուտք չկա կամ սխալ գաղտնաբառ, `403` արգելված կամ արգելափակված, `404` չգտնվեց, `405` մեթոդը թույլատրված չէ, `409` կանոնը թույլ չտվեց (օրինակ՝ սեղանը զբաղված է), `413` body-ն շատ մեծ է, `415` body-ն JSON չէ, `429` չափազանց շատ փորձեր։

**Postman.** `backend` պանակում `npm run postman`, հետո Postman-ում **Import** → `backend/postman/table-book.postman_collection.json`։ Նախ ուղարկեք `POST /api/auth/login`-ը. այն token-ը պահում է `{{token}}`-ում։
