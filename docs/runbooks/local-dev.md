# Local development

This runbook takes a new engineer from `git clone` to both apps running against a local Supabase stack, with a phone connected over the machine's LAN IP. Every command is meant to be pasted as written from the repo root unless the block says otherwise.

The commands were written for macOS. The steps that need a physical phone or an EAS account are marked **Device step** and are the only ones that cannot be checked from a laptop alone.

If Node 26 is not your default, run `source ~/.nvm/nvm.sh && nvm use 26` in each new terminal before anything else.

## 1. Prerequisites

| Tool                                                 | Version             | Why                                                                                                          |
| ---------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------ |
| git                                                  | any current version | Clone the repo. On a fresh Mac, `git clone` prompts you to install the Command Line Tools. That is not Xcode |
| [nvm](https://github.com/nvm-sh/nvm) with Node       | 26 (see note below) | The db scripts run TypeScript through Node's built-in type stripping                                         |
| pnpm, through the corepack package                   | 10.34.5 (pinned)    | `package.json` pins it with `packageManager`, Corepack resolves it. Node 26 does not bundle Corepack         |
| Docker Desktop, running                              | any current version | `supabase start` runs the whole local backend in containers                                                  |
| [Supabase CLI](https://supabase.com/docs/guides/cli) | 2.106 or later      | Starts the stack, applies migrations, generates types, runs the pgTAP tests                                  |

The repo pins Node 26 in `.nvmrc`, and `package.json` requires `26.x`. The db scripts run TypeScript through Node's built-in type stripping, which is on by default.

Node 25 and later do not bundle Corepack, so install the `corepack` package from npm, then turn it on:

```sh
nvm install
nvm use
node -v
npm install --global corepack
corepack enable pnpm
```

`nvm install` reads `.nvmrc`, so run it from inside the clone. The global install lands in the prefix of the Node you are on, so repeat the last two commands after you install a new Node. Corepack only picks the pinned pnpm inside the repo. Outside it, `pnpm -v` reports a different default version, so check the version from the repo root:

```sh
pnpm -v
```

It should print `10.34.5`.

Two things you do not need:

- Xcode and Android Studio. The JavaScript loop (tests, Metro, `expo export`) runs without them, and the native dev client is built in the EAS cloud, not on your machine.
- A global Expo or EAS CLI. Expo's CLI is a dependency of `apps/mobile`, so `npx expo` inside that folder uses the pinned one. Use `npx eas-cli` when you need EAS (section 5). It needs an EAS login only for builds.

## 2. Clone and install

```sh
git clone https://github.com/zeenotheinventor/KeyLow.git
cd KeyLow
pnpm install
```

What to expect:

- The `prepare` script installs the lefthook pre-commit hook (prettier, then eslint on staged files).
- pnpm ends with an "Ignored build scripts: unrs-resolver" warning. That is expected. The build script is deliberately not approved, so do not run `pnpm approve-builds`.
- `.npmrc` sets `node-linker=hoisted`. This is required for Expo (see Troubleshooting).

## 3. Local Supabase

Start the stack. The first run pulls several Docker images and takes a few minutes.

```sh
pnpm dev:db
```

When it finishes, the CLI prints the service URLs:

| Service                 | URL                                                       |
| ----------------------- | --------------------------------------------------------- |
| API (what the apps use) | `http://127.0.0.1:54321`                                  |
| Postgres                | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` |
| Studio (database UI)    | `http://127.0.0.1:54323`                                  |
| Mailpit (local inbox)   | `http://127.0.0.1:54324`                                  |

The first `supabase start` creates the database, applies `packages/db/supabase/migrations/` and runs `packages/db/supabase/seed.sql`, then the food seeds in `packages/db/supabase/seeds/` (see Food seeds below). After that, apply the migrations a pull or a new branch brought in without touching your data:

```sh
pnpm --filter @keylow/db migration:up
```

This runs `supabase migration up --local` from `packages/db` and applies only the migrations the database does not have yet. It keeps every row and every account you created by signing up. The local database is shared by every checkout of KeyLow on this machine (the project id is `keylow`), so never reset it as a tidiness step. `pnpm --filter @keylow/db db:reset` drops and recreates the database, reapplies the migrations and reloads the seed, and it deletes your accounts in every checkout. It is for a genuinely broken local database only, and you announce it before you run it. See the troubleshooting entry about `supabase start is already running`.

`seed.sql` holds one demo user and its profile row:

| Field    | Value               |
| -------- | ------------------- |
| Email    | `demo@keylow.local` |
| Password | `keylow-demo-local` |

These are local test values and are never loaded into production.

Both apps need the API's publishable key. `supabase status` reads the project from the `supabase/` folder it is run in, so run it from `packages/db` or pass `--workdir`. From the repo root with no flag it fails with `No such container: supabase_db_<folder name>`. Print the key with:

```sh
supabase status --workdir packages/db -o env | grep PUBLISHABLE_KEY
```

The output wraps the value in double quotes. Copy only what is between them, and paste it without the quotes. Keep that value for sections 4 and 5. The keys are the same every time the local stack starts, so you only copy them once.

Generate the database types and run the database tests:

```sh
pnpm gen-types
git diff --exit-code packages/db/src/types.gen.ts
pnpm check:integration
```

- `pnpm gen-types` rewrites `packages/db/src/types.gen.ts` from the running database. On a clean checkout with every migration applied it leaves no diff, so `git diff --exit-code` exits 0.
- `pnpm check:integration` first bundles core and checks the Edge Functions under Deno (see Edge Functions below), then runs the pgTAP tests in `packages/db/supabase/tests/` and ends with `Result: PASS`, then runs the Edge Function suites. The pgTAP part needs the stack running, and the function suites also need the functions served (see Running the Edge Function test suites below).

Leave the stack running, because sections 4 and 5 need it. When you finish for the day, stop it:

```sh
pnpm --filter @keylow/db stop:db
```

Stopping keeps your data in a Docker volume, and the next `pnpm dev:db` picks it up.

### Food seeds

A fresh stack loads `seed.sql` first and then every file in `packages/db/supabase/seeds/` in name order. That covers `supabase start` on a new database, `pnpm --filter @keylow/db db:reset` and every CI run, so the seeded pgTAP test passes in CI without any step of its own.

| File                        | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `10_cofid_subset.sql`       | 277 CoFID foods (chicken, chick peas, yogurt, milk, oil, bread, rice, cheese and the other staples, per 100 ml drinks and three suspect foods) with their source data. Generated, never edited.                                                                                                                                                                                                                                                                      |
| `20_off_sample.sql`         | Five Open Food Facts products for the barcode path and the suspect review gate with no network. Hand written. Their barcodes start with 2, the range GS1 keeps for internal use, so no real product has one.                                                                                                                                                                                                                                                         |
| `30_cofid_portions.sql`     | The natural portions of 91 CoFID foods (1 almond, 1 pistachio, 1 anchovy, 1 peach half, 1 medium bagel, 1 egg for quail, turkey and duck, 1 medium banana, 1 chicken thigh, 1 garlic clove, 1 celery stalk, 1 nectarine by size, 1 pineapple slice, 1 broccoli floret, 1 asparagus spear by size, eggs by size, slices, potatoes by size), each weight copied from a USDA FoodData Central portion. Generated from `data/portions/cofid-portions.csv`, never edited. |
| `90_estimated_portions.sql` | The estimated portions migration's statements (see CoFID portions below), run after every other seed, because on a fresh stack the migrations run before the seeds and the migration finds no CoFID food. Generated from core's estimate table, never edited.                                                                                                                                                                                                        |

The seeds never reach production. `supabase db push` does not run seeds unless it is given `--include-seed`, and `deploy-supabase.yml` does not give it. The exercise library is not a seed for that reason: it is a migration (see Exercise library below). The natural portions of `30_cofid_portions.sql` reach production the same way, through a generated migration (see CoFID portions below).

To load the seeds into a stack that is already running, which is how a database that was started before the seeds existed gets them, run these from the repository root:

```sh
docker exec -i supabase_db_keylow psql -U postgres -v ON_ERROR_STOP=1 < packages/db/supabase/seeds/10_cofid_subset.sql
docker exec -i supabase_db_keylow psql -U postgres -v ON_ERROR_STOP=1 < packages/db/supabase/seeds/20_off_sample.sql
docker exec -i supabase_db_keylow psql -U postgres -v ON_ERROR_STOP=1 < packages/db/supabase/seeds/30_cofid_portions.sql
docker exec -i supabase_db_keylow psql -U postgres -v ON_ERROR_STOP=1 < packages/db/supabase/seeds/90_estimated_portions.sql
```

Each file is one transaction and every statement is an upsert, so running them again is safe and changes nothing. On a database that already holds the full CoFID import, the subset foods keep their values. Only the source data rows of those 270 foods are pointed at the seed's import run, instead of the run that wrote them. `packages/db/supabase/tests/search_foods_seeded.test.sql` needs `10_cofid_subset.sql` and `20_off_sample.sql` loaded, and the integration test `cofid-portions-seed.test.ts` needs `30_cofid_portions.sql`. Each says so when it fails because its seed is not loaded.

To regenerate the subset seed after editing `packages/db/data/cofid/subset.txt` (one food code per line, `#` starts a comment) or the CoFID mapping, run this from the repository root:

```sh
pnpm --filter @keylow/db import:cofid import --csv data/cofid/cofid-2021.normalised.csv --label seed-subset --subset data/cofid/subset.txt --emit-sql supabase/seeds/10_cofid_subset.sql
```

It reads the committed CSV and writes the file without connecting to any database. Commit the result, and keep the code list in `search_foods_seeded.test.sql` the same as `subset.txt`. A unit test fails when either the seed or that list is out of step.

To regenerate the portions seed after editing `packages/db/data/portions/cofid-portions.csv`, run this from the repository root:

```sh
pnpm --filter @keylow/db import:portions --file data/portions/cofid-portions.csv --emit-sql supabase/seeds/30_cofid_portions.sql
```

It writes the file without connecting to any database, and a unit test fails when the seed is out of step with the CSV. The seed is for a local stack. Production gets the same portions from a migration (see CoFID portions below), so regenerate the seed and add a migration together. The file lists one portion per row. Every weight is copied from a USDA FoodData Central portion row (Foundation Foods or SR Legacy, public domain under CC0), and `fdc_id`, `fdc_description` and `source` name the food and the portion it came from so a reviewer can check each one. The loader ignores those columns. A CoFID food is matched to an FDC food by name and state (raw or cooked, flesh only or meat and skin, with or without bone), and a food with no clear match is left out of the file. Each portion has a deterministic id made from its food code and label, so loading the file again changes nothing, a corrected weight updates the same row, and the diary entries that link to a portion keep working. The loader never deletes a portion that a later edition of the file drops. A portion that is relabelled gets a new id, because the id comes from the label, and the old row stays, so a rename leaves a duplicate chip until the old row is removed by hand.

### Exercise library

The 673 global exercises of the curated library (`packages/db/data/exercises/exercises.curated.csv`) are loaded by a generated migration, `packages/db/supabase/migrations/20261019030000_exercise_library.sql`, not by a seed. A migration is the one place data reaches production without anyone running a command: Deploy Supabase runs `supabase db push` when it lands on `main`, so production gets the library on that deploy and nobody runs anything for it. A local `supabase db reset` loads it with the rest of the migrations. Each exercise is one call of `public.import_exercises`, so the file can be applied twice and changes nothing the second time.

When the curated CSV changes (see `packages/db/data/exercises/VERIFICATION.md`), generate a new migration with a later timestamp, from the repository root:

```sh
pnpm --filter @keylow/db import:exercises --emit-migration supabase/migrations/<timestamp>_exercise_library.sql
```

It writes the file without connecting to any database. Commit the result. Never edit a migration that has been applied, and never regenerate over one: the new file is a new migration, and the old one stays as it was. A unit test regenerates the newest `*_exercise_library.sql` from the CSV and the source file and fails when the two differ. The migration adds and updates exercises and never soft deletes one, so an exercise that leaves the CSV needs a migration of its own.

To load the library into a running stack through the import instead, run `pnpm --filter @keylow/db import:exercises --label <label>` (add `--dry-run` to check the CSV and write nothing). Importing again changes nothing, and an exercise that has left the CSV is soft deleted. The import's integration tests leave soft-deleted `key349-` exercises behind, because `service_role` has no delete grant on the exercise tables. They are harmless, and only a reset of the database clears them.

### Weigh-in seed

`packages/db/supabase/seeds/40_weigh_ins.sql` gives the demo user (`demo@keylow.local`) six weeks of weigh-ins, dated relative to today in the demo profile's time zone: a drift from about 85.0 to 83.6 kg, a gap of five days (12 to 16 days ago), a spike of 99.0 kg 6 days ago that the trend rejects, one day with two readings, about one reading in three imported from Health Connect, and one soft-deleted import (`seed-hc-deleted`). The demo user is settled (at least seven accepted readings in the last 14 days). The settling state belongs to a brand-new account, so use one for it. A fresh stack loads the file with the other seeds. To load it into a stack that is already running, which is how the shared stack gets it without a reset, run this from the repository root:

```sh
docker exec -i supabase_db_keylow psql -U postgres -v ON_ERROR_STOP=1 < packages/db/supabase/seeds/40_weigh_ins.sql
```

The file is one transaction and every row has a fixed id, so running it again moves the same rows to today and adds none. The dates are relative, so load it again on a later day to keep the chart's ranges full. The integration test `packages/db/test/integration/database/weigh-ins-seed.test.ts` needs it loaded and says so when it fails because it is not, or because it was loaded on an earlier day. The seed never reaches production.

### Body measurement seed

`packages/db/supabase/seeds/41_body_measurements.sql` gives the demo user six weeks of body fat and lean mass readings, dated relative to today in the demo profile's time zone: body fat drifting from about 22.8 to 22.0 per cent and lean mass from about 65.6 to 65.2 kg, readings on about two days in three, a gap of five days (12 to 16 days ago), one day with two body fat readings (20 days ago), every reading imported from Health Connect (`seed-hc-bf-<n>` and `seed-hc-lm-<n>`), and one soft-deleted body fat import (`seed-hc-bf-deleted`). The demo user is settled for both kinds (at least seven readings in the last 14 days). The settling state belongs to a brand-new account, so use one for it. A fresh stack loads the file with the other seeds. To load it into a stack that is already running, which is how the shared stack gets it without a reset, run this from the repository root:

```sh
docker exec -i supabase_db_keylow psql -U postgres -v ON_ERROR_STOP=1 < packages/db/supabase/seeds/41_body_measurements.sql
```

The file is one transaction and every row has a fixed id, so running it again moves the same rows to today and adds none. The dates are relative, so load it again on a later day to keep the chart's ranges full. The integration test `packages/db/test/integration/database/body-measurements-seed.test.ts` needs it loaded and says so when it fails because it is not, or because it was loaded on an earlier day. The seed never reaches production.

### CoFID portions

The natural portions in `packages/db/data/portions/cofid-portions.csv` (156 rows for 91 CoFID foods, such as 1 garlic clove, the three celery stalks, the fruit batch of KEY-523, the vegetable batch of KEY-524, the bakery, dairy and eggs batch of KEY-525 and the store cupboard batch of KEY-526) reach production through generated migrations: `20261023120000_cofid_portions.sql` carried the first 86 rows, `20261023130000_cofid_portions.sql` the first 111, `20261023140000_cofid_portions.sql` the first 131, `20261023150000_cofid_portions.sql` the first 148 and `20261023160000_cofid_portions.sql` carried all 156, and `20261110200000_cofid_portions.sql` carries the same 156 with `1 fillet` as the default of both cods (KEY-934), so the newest `*_cofid_portions.sql` always holds the whole file. Deploy Supabase runs `supabase db push` when it lands on `main`, so production gets the portions on that deploy and nobody runs anything, and nobody holds the service role key for it. Each row is upserted under the same id the seed and the loader use (made from the food code and label), so a row an earlier load wrote is updated, never duplicated. Each row is selected from the CoFID food with its code, so a database that lacks a food gets no row for it and the migration does not fail. It clears and sets defaults in an order that never leaves two defaults on a food, touches only shared portions (`owner_id is null`) and never deletes anything. The migration does not import foods: the portions attach to the CoFID foods production is expected to have already, and a missing food is skipped.

On a fresh local `supabase db reset` the migrations run before the seeds, so the CoFID foods are not there yet and the migration writes nothing. `30_cofid_portions.sql` then loads the portions. The migration matters for a database that already holds the foods, which is production.

A change to the portions file ships as a new generated migration with a later timestamp. An applied migration is never edited, and never regenerated over. Generate it from the repository root:

```sh
pnpm --filter @keylow/db import:portions --file data/portions/cofid-portions.csv --emit-migration supabase/migrations/<timestamp>_cofid_portions.sql
```

It writes the file without connecting to any database, and refuses a path that holds a file already. Commit the result, and regenerate the seed too (see Food seeds above). A unit test regenerates the newest `*_cofid_portions.sql` from the CSV and fails when the two differ, and the integration test `cofid-portions-migration.test.ts` applies the migration to the running stack inside a transaction that is rolled back and checks garlic, celery, applying it twice, a moved default and a missing food. A migration only adds and updates: a portion that leaves the file, or is relabelled (the label is part of its id), stays until a migration of its own removes it.

The terminal loader stays for a local stack or a one-off at most. Production does not use it:

```sh
pnpm --filter @keylow/db import:portions --file data/portions/cofid-portions.csv --dry-run
pnpm --filter @keylow/db import:portions --file data/portions/cofid-portions.csv
```

It targets the local stack unless `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set, and `--strict` makes it exit 1 when a food code in the file is not in the database.

### Estimated portions

Every food opens on a serving or a natural unit, never on 100 g (KEY-934). A curated or stored portion is used when there is one. For every other food the migration `20261110210000_estimated_portions.sql` adds one stored default row, such as "1 typical burger" or "1 typical serving", sized from the estimate table in `packages/core/src/foods/estimatedPortion.ts` (the same table KEY-930 uses for a new Open Food Facts product). The file is generated from that table and from `estimatedPortion` itself, so no rule is written by hand in SQL. It does four things in this order, each idempotent:

- A food of any source that has portions and no default gets its first portion (lowest position, then lowest id) as the default, the way `withDefaultPortion` does for a person's own food. It gets no extra row, and the statement picks one row per food from foods with no default, so it cannot meet the one-default-per-food index.
- A shared default whose label is only a measure ("240 g") is relabelled "1 serving". The size stays, and a person's own label is left alone.
- A CoFID food with no default gets the row of its food group. The group is its first one or two letters, matched exactly, so a single letter row such as `F` only matches the group `F`. Only a food with no portions reaches this and the next step.
- Any food with no portions at all, of any source and including a person's own, gets the row for its energy band. `owner_id` is copied from the food and the row goes after its existing portions. The size is in `grams` or `ml` by the food's basis.

A food that already has a default keeps it, and a logged entry keeps its own snapshot, so no entry changes. A stored Open Food Facts food gets an estimate here, and the refresh of KEY-932 replaces it with the real serving or pack the first time the food is opened.

A change to the estimate table ships as a new generated migration with a later timestamp. An applied migration is never edited, and never regenerated over. Generate it from the repository root:

```sh
pnpm --filter @keylow/db emit:estimated-portions supabase/migrations/<timestamp>_estimated_portions.sql
```

It writes the file without connecting to any database and refuses a path that holds a file already. A unit test regenerates the newest `*_estimated_portions.sql` from core and fails when the two differ. The integration test `estimated-portions-migration.test.ts` creates its own uniquely named foods, runs the statements inside a transaction that is rolled back and checks only those rows. On a fresh stack the migrations run before the seeds, so the seeded CoFID foods do not exist when the migration runs, which is why the test makes its own rows and why `seeds/90_estimated_portions.sql` exists: it holds the same statements, written by the same generator (`pnpm --filter @keylow/db emit:estimated-portions --seed supabase/seeds/90_estimated_portions.sql`), and runs after the other seeds so a fresh stack matches production. A unit test regenerates it from core and fails when it differs. Production already holds the foods, so the migration writes their rows when Deploy Supabase applies it.

#### Keeping every food on a default (KEY-946)

Three things keep the rule true after the one-off migration:

- A person's own food and its portions are written in one transaction. `createFood` calls the `create_food` database function and `replaceFoodPortions` calls `replace_food_portions`. Both are security invoker, so row-level security applies as it does to a direct write. A failed create leaves nothing behind, and a failed edit leaves the food's previous portions in place. `replace_food_portions` refuses a list with no default or with two, so a food is never left with none. When `updateFood` changes the food and then cannot replace its portions, it throws `FoodsPartialWriteError`, and the previous portions are kept.
- `store_off_product` refuses a product whose portions have no default, as well as one with two.
- `public.give_foods_default_portions(p_food_ids uuid[] default null)` runs the four statements above, for the given foods or for every food when it gets no ids, and is callable by the service role only. The migration `*_give_foods_default_portions.sql` is generated from core with `pnpm --filter @keylow/db emit:estimated-portions --function supabase/migrations/<timestamp>_give_foods_default_portions.sql`, and a change to the estimate table is a new migration that replaces the function. `pnpm --filter @keylow/db import:cofid import` (against a database) calls it with the ids of each batch it wrote, and `import:usda emit-migration` ends its migration with a call with no ids. The CoFID `--emit-sql` seed does not, because the natural portions of seed 30 bring their own default and the table allows one per food, so seed 90 gives the rest after every seed has loaded.

### USDA foods

Some foods have no CoFID entry, so they come from the USDA FoodData Central SR Legacy release of April 2018 (public domain under CC0). Two files hold them:

- `packages/db/data/usda/usda-foods.csv` is the curated list: the FDC id, the Ki-Lo name, the natural portion, the SR description it was checked against and why CoFID does not cover the food.
- `packages/db/data/usda/usda-sr-legacy.normalised.csv` (with its `.sha256` file) is what the list becomes once each food is read from SR Legacy. It holds the mapped nutrients per 100 g, the micronutrients, the quality flags and the portion's weight, one row per food. The same list always gives the same bytes.

The SR Legacy zip and its raw CSVs are never committed. Only the normalised CSV is, so every later step reads that file and nobody needs the zip again. To rebuild the CSV, unpack `FoodData_Central_sr_legacy_food_csv_2018-04.zip` and run this from the repository root:

```sh
pnpm --filter @keylow/db import:usda normalise --sr <unpacked SR Legacy folder> --zip <path to the zip>
```

`--zip` refuses to run unless the zip is the April 2018 release.

The foods reach production through a generated migration, the way the exercise library does, and not the way the CoFID portions do. The CoFID portions migration skips a food the database lacks, but USDA foods exist nowhere else, so `*_usda_foods.sql` inserts them. Deploy Supabase runs `supabase db push` when it lands on `main`, so production gets the foods on that deploy and nobody runs anything or holds the service role key for it. The migration:

- writes one `import_runs` row (`source 'usda'`, label `usda-sr-2018-04`, the CSV's checksum) under an id made from that checksum
- upserts each food on `(source, source_ref)` with `source_ref` set to the FDC id, under an id that is a version 5 UUID over `usda:<fdc_id>`, so the file is byte-stable and the portion rows can name their food directly
- upserts the food's source data (the normalised row as JSON) on the food id
- upserts the natural portion under the same id the CoFID portions use (`portionId("usda:<fdc_id>", label)`), as the food's default, after clearing any other shared default on that food, so a food never holds two

It only adds and updates. It never deletes a food, a portion or a row of source data, and it never touches `deleted_at`, so a food that is soft deleted stays that way. A change to the CSV ships as a new migration with a later timestamp. An applied migration is never edited and never regenerated over. Generate it from the repository root:

```sh
pnpm --filter @keylow/db import:usda emit-migration --csv data/usda/usda-sr-legacy.normalised.csv --out supabase/migrations/<timestamp>_usda_foods.sql
```

It writes the file without connecting to any database, and refuses a path that holds a file already. Commit the result. Each migration holds every food in the CSV, so the newest `*_usda_foods.sql` always carries the whole file. A unit test regenerates it from the CSV and fails when the two differ (it passes while there is no such file), and the integration test `usda-foods-migration.test.ts` applies a rendered migration to the running stack inside a transaction that is rolled back and checks the foods, their portions, applying it twice, a renamed food, a moved default and `search_foods`. A food that leaves the CSV, or whose portion is relabelled (the label is part of its id), stays until a migration of its own removes it.

### Restaurant foods

Restaurant chains publish nutrition for their own menus, and Ki-Lo copies the facts. `packages/db/data/restaurants/restaurant-foods.csv` holds one row per food: its ref (`greggs-gb:sausage-roll`), the wave, the chain, the item name, the standard portion's label and weight, how the weight is known (`published`, `derived` or `none`), the nutrients of one portion as the chain publishes them, the chain's own per 100 g energy where it publishes one, the page it was read from and the date. `data/restaurants/VERIFICATION.md` records each chain's source, the method and the reviewer's sample. The CSV holds facts only: no marketing text, images or copied pages, and only the chain's own UK figures.

The generator picks the shape of each food (ADR 0003 Amendment 18). A row with a weight becomes a `per_100g` food, with each figure scaled to 100 g and rounded to two decimals, and one default portion such as "1 burger" with its grams. A row with no weight becomes a `per_portion` food that keeps the published figures, with a count portion that has no grams. The `wave` column decides what ships: a migration holds every row up to its wave. Wave 1 holds weight rows only, and wave 2 (McDonald's and KFC) holds rows with no weight, so those foods are stored per portion. The foods reach production through a generated migration, as the USDA foods do, and it writes one `import_runs` row (`source 'restaurant'`), upserts each food on `(source, source_ref)` under a version 5 UUID over `restaurant:<ref>`, upserts the CSV row as the food's source data and upserts the default portion after clearing any other shared default. It only adds and updates. Generate it from the repository root:

```sh
pnpm --filter @keylow/db import:restaurant emit-migration --wave 2 --out supabase/migrations/<timestamp>_restaurant_foods.sql
```

It writes the file without connecting to any database, and refuses a path that holds a file already. A corrected figure or a later wave is a new migration with a later timestamp. A unit test regenerates the newest `*_restaurant_foods.sql` from the CSV and its wave and fails when the two differ, and it fails when that migration does not hold a `per_portion` food for every CSV row up to its wave that has no weight. Apply it to the local stack with `pnpm --filter @keylow/db migration:up`.

Nando's publishes energy only, so its rows (wave 4) carry the published kcal and macros estimated from each dish's ingredients (ADR 0003 Amendment 20). `data/restaurants/nandos-estimates.json` holds each item's components, CoFID reference codes, assumed weights and scale factor. Print the CSV lines it works out with `pnpm --filter @keylow/db import:restaurant nandos-rows`, and a unit test fails when the CSV and the estimates differ. The generated migration marks those foods `quality.macros_estimated`.

### Edge Functions

Edge Functions live in `packages/db/supabase/functions/` and run under Deno. The Node tools (ESLint, `tsc`) ignore that folder, and Deno checks it instead. Shared helpers are in `_shared/`, and each function is a folder with an `index.ts`. A folder whose name starts with an underscore is never deployed as a function.

Functions import `@keylow/core` through a generated bundle in `_shared/core/`. The bundle is not committed. Git, Prettier and EAS all ignore it, so a fresh clone does not have it. Write it, and write it again after any change in `packages/core`:

```sh
pnpm --filter @keylow/db bundle-core-for-deno
```

This writes `packages/db/supabase/functions/_shared/core/index.js` (zod included), `index.d.ts` (the rolled-up types Deno checks against) and `database.types.ts` (a copy of the generated database types, so the function clients are typed). The same run writes the api-client repos to `_shared/repos/`, which is ignored the same way and which functions import through `_shared/repos.ts`. It needs no network and no running stack.

Type-check and lint the functions:

```sh
pnpm --filter @keylow/db check:functions
```

This runs `deno check` on every function entry and every `_shared` module, then `deno lint`, with the Deno that the `deno` npm package pins (`pnpm exec deno --version` prints it). The first run downloads supabase-js and zod into Deno's cache, so it needs the network. `check:functions` bundles core first, so it never runs against a stale or missing bundle. `pnpm check:integration` runs it too. `pnpm check` never runs Deno, so it stays offline.

Serve the functions against the running stack, with the test environment:

```sh
(cd packages/db && supabase functions serve --env-file supabase/functions/.env.test --no-verify-jwt)
```

A function is then at `http://127.0.0.1:54321/functions/v1/<name>`. The stack has one edge-runtime container for every checkout on this machine, so serve from one checkout at a time and stop it with Ctrl-C when you are done. `supabase/functions/.env.test` is committed and holds no secrets. It points the Open Food Facts calls at a mock server on the host (`http://host.docker.internal:24399`, because functions run in a container), sets a test User-Agent and sets small per-user rate limits, so a test reaches a limit in a few calls. The CLI accepts the comments in that file.

### Running the Edge Function test suites

The HTTP suites in `packages/db/test/integration/functions/` call the real functions through the local API gateway, with the JWT of a user the test creates. They need three things running: the stack, the functions served, and the Open Food Facts mock. The suite starts the mock itself, so you start the first two.

1. Terminal one, from the repo root, with the stack up (`pnpm dev:db`). Write the core bundle, then serve:

   ```sh
   pnpm --filter @keylow/db bundle-core-for-deno
   (cd packages/db && supabase functions serve --env-file supabase/functions/.env.test --no-verify-jwt)
   ```

   Wait for `Serving functions on http://127.0.0.1:54321/functions/v1/<function-name>`. The first start pulls the edge-runtime image. A change to a function's own files is picked up while it is served. After a change in `packages/core`, write the bundle again, and restart the serve if the function still behaves as before.

2. Terminal two, from the repo root:

   ```sh
   pnpm --filter @keylow/db test:integration:functions
   ```

   `pnpm check:integration` runs the same suite after the pgTAP tests, so it needs the functions served too.

If the stack or the served function is missing, the suite stops within a few seconds and says which one, with the command to start it. It never waits for a function to appear.

What the suite starts and what it leaves behind:

- The Open Food Facts mock is a small Node server on port 24399, bound to every interface because the function container reaches it through the host. The port is below the range the operating system gives to outgoing connections, so one of them can never be holding it. It exists for the length of one run. A run that finds the port taken stops and says so, which usually means another run is still going. The mock answers `GET /api/v2/product/<code>` and `GET /search` (Search-a-licious, in its `{hits}` envelope with `brands` as an array) like Open Food Facts. `off-search` calls `https://search.openfoodfacts.org` unless `OFF_BASE_URL` is set, and the tests set it, so the mock answers both. A test controls the mock through `POST /__mock/register` (what a barcode answers, from a fixture in `packages/core/test/fixtures/off`), `POST /__mock/register-search` (what a search answers, as a list of fixture products, a raw JSON body or a raw text body, and optionally `followedBy`, the answers to the repeats of the same search, which is how a test makes a first attempt fail and the retry succeed), `GET /__mock/calls?code=` and `GET /__mock/calls?searchTerms=` (the requests it received, with their full URL and headers) and `POST /__mock/reset`. A search is registered under its words without the `countries_tags` and `nutriments` clauses the function adds to `q`, in lower case, because the function cleans the typed words first.
- The recipe import evals (`pnpm --filter @keylow/assistant-evals check:assistant`) start a page server of their own on port 24401, bound to every interface for the same reason. The first recipe case starts it and the eval session stops it, so a run of another set binds nothing. The served `mcp` function reads the reserved host `recipes.keylow.test` from it when `RECIPE_PAGE_TEST_ORIGIN` in `.env.test` is set and `SUPABASE_URL` is a local stack (`_shared/recipePageTestOrigin.ts`). Nothing listens there during `pnpm check:integration`, which does not use it.
- The same server answers the Messages API under `/anthropic` (`POST /anthropic/v1/messages`, streamed, which is where `ANTHROPIC_BASE_URL` in `.env.test` points). A test registers the replies for a marker it puts in its own user text with `POST /__mock/anthropic/register`, reads the request bodies with `GET /__mock/anthropic/requests?marker=` and clears them with `POST /__mock/anthropic/forget`, all through `support/anthropicMock.ts`. A request with no registered marker gets one short text reply that ends the turn, and `POST /__mock/reset` leaves these scripts alone. Only `mock:serve` turns on the development mode that answers differently (see A photo on a development build below).
- Every test creates its own users (`integration-<suite>-<uuid>@keylow.test`, for example `integration-k46-<uuid>@keylow.test` for off-product and `integration-k52-<uuid>@keylow.test` for off-search, the same scheme the api-client integration suites use) and uses barcodes generated for that run, so runs and parallel files never share rows. The suite deletes its users and the food rows it created when it finishes. A run that is killed halfway can leave them behind. They are harmless and easy to find by the `integration-` prefix on the `@keylow.test` domain. The `rate_limits` rows for each user's buckets (`off-product:user:<uuid>`, `off-search:user:<uuid>`) go when the suite deletes its users, because a trigger on `auth.users` purges them (ADR 0003, Amendment 28). The same goes for the `off_search_results` rows that the off-search tests leave under their run-unique words (ADR 0003, Amendment 16). They hold no user id, and the next stored search deletes the ones older than 14 days, 100 at a time.

Stop the served functions with Ctrl-C in terminal one. The CLI may leave the `supabase_edge_runtime_keylow` container running after it exits. That is harmless, because the next serve replaces it, and `docker rm -f supabase_edge_runtime_keylow` clears it if you want the stack back to how `pnpm dev:db` left it.

### A photo on a development build

A photo taken on an emulator or a development build can come back as foods against the local stack with no model call. The Messages API mock has a development mode that the integration suite never turns on. In it, a photo request that matches no registered marker is answered with a canned plate, and the food pick that follows takes the first candidate of each line that has one, except the plate's green sauce line, which it leaves not found.

1. Serve the functions with `.env.test`, as in the previous section. It sets `ASSISTANT_PHOTO=1` and points `ANTHROPIC_BASE_URL` at the mock.
2. In a second terminal, from the repo root, start the mock and leave it running:

   ```sh
   pnpm --filter @keylow/db mock:serve
   ```

   It binds port 24399, the port the suite uses, so stop it before you run `pnpm --filter @keylow/db test:integration:functions`. A taken port stops it with the same message the suite gives.

3. Point the development build at the local stack, as in section 5, and sign in as a local test user who has turned the assistant on (accepted its consent).
4. Take a photo. The plate fills with the canned foods: chicken breast grilled 150 g, basmati rice boiled 180 g and broccoli boiled 80 g, each matched to a food of the local catalogue, and green sauce 30 g, which the mock always answers as not found, so the board reads "green sauce" and "Search for green sauce".

To reach the other boards, switch the canned answer with `POST /__mock/anthropic/dev-photo`. The answer stays until the next switch or a restart.

```sh
curl -X POST http://localhost:24399/__mock/anthropic/dev-photo -H 'Content-Type: application/json' -d '{"answer":"no_food"}'
```

| Answer          | The photo comes back as                                           |
| --------------- | ----------------------------------------------------------------- |
| `foods`         | The four foods above. This is the answer after a start.           |
| `all_not_found` | Three foods that no catalogue holds, all not found.               |
| `no_food`       | No food in the photo.                                             |
| `unclear`       | A photo that cannot be read.                                      |
| `refused`       | A refusal.                                                        |
| `slow`          | No answer in time: the call ends after 30 seconds as `timed_out`. |

The mock is for local runs only. Nothing in a deployed project reaches it, and `ASSISTANT_PHOTO` stays unset outside `.env.test`. No photo is kept: in this mode the mock replaces the data of every image it receives with its length, so `GET /__mock/anthropic/requests?marker=` (with an empty marker for the requests no script owns) shows a length where the photo was.

## 4. Web app

Create the web env file from the example and fill in the key:

```sh
cp apps/web/.env.example apps/web/.env.local
```

Edit `apps/web/.env.local` so it reads as below, with the `PUBLISHABLE_KEY` value from section 3 (without its double quotes) after the `=`. The variable is still called `ANON_KEY` for historical reasons. The value to use is the publishable key.

```sh
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<PUBLISHABLE_KEY value>
```

`.env.local` is ignored by git. Never commit it.

Start the dev server:

```sh
pnpm --filter @keylow/web dev
```

Open <http://localhost:3000>. You should see:

- `/login` shows a form with Email and Password fields and "Sign in" and "Create account" buttons.
- Visiting `/dashboard`, `/diary`, `/foods`, `/recipes` or `/more` while signed out redirects to `/login`.
- Signing in as the demo user, or creating a new account, lands on `/dashboard` with a navigation bar of Dashboard, Diary and More. Recipes, Weight and Settings are reached through More, and Sign out on More returns you to `/login`.
- Sign-up needs no email confirmation locally (see Troubleshooting).
- "Continue with Google" does not work against the local stack. Google is disabled in the local config and needs real OAuth credentials.

Run the unit tests and the end-to-end tests:

```sh
pnpm --filter @keylow/web test
pnpm --filter @keylow/web exec playwright install chromium
pnpm --filter @keylow/web test:e2e
```

- `playwright install chromium` downloads the browser Playwright drives. It is a one-time step per Playwright version and does nothing once the browser is present.
- `test:e2e` starts its own `next dev`, so the stack must be running, `apps/web/.env.local` must exist and **port 3000 must be free**. Stop your own dev server first. Playwright refuses to run when something already listens on 3000. Expect every test to pass. The tests create throwaway accounts in your local database.

### Storybook

Storybook (`@storybook/nextjs`, the webpack framework) shows the web components in every state. It uses the app's PostCSS and Tailwind setup, so a story is styled exactly like the app. It needs no Supabase stack and no `.env.local`.

```sh
pnpm storybook
pnpm --filter @keylow/web build-storybook
```

- `pnpm storybook` runs the web app's `storybook` script from the repo root and serves on <http://localhost:6006>. Add `--port <port>` to use another port. `build-storybook` writes the static site to `apps/web/storybook-static/`, which git, Prettier and ESLint ignore. CI no longer builds the web Storybook, so run `pnpm --filter @keylow/web build-storybook` locally when you change stories or the Storybook config.
- The **Theme** toolbar item flips `data-theme` on `html` between Dark (the default) and Light, the same attribute the app's layout sets from the cookie. The **Viewport** item has Desktop 1280 and Mobile 375.
- Stories live next to the components, as `components/**/*.stories.tsx`. Vitest only runs `test/**`, so stories are never run as unit tests. The states a component must have a story for are listed beside it in `storyStates.ts`, and `test/ui/story-manifest.test.ts` reads every folder.
- The **Accessibility** panel runs axe on the open story. Fix a violation before you merge a story.
- Storybook's `next/font` mock loads Geist from Google's font servers when the page opens, so a story shows the fallback font offline.
- The root `package.json` pins `postcss-loader` to 8.1.1, the lowest version `@storybook/nextjs` accepts. Version 8.2 depends on `jiti` 2 while Tailwind 3 needs `jiti` 1, and with both in the lockfile `pnpm dedupe --check` flips between two answers from one run to the next. Drop the pin once Tailwind moves to version 4.

## 5. Mobile app

The mobile app runs on a development client, not Expo Go. Expo Go is not supported.

### Point the app at your Mac

A phone cannot reach `127.0.0.1` on your Mac, so the mobile app takes its Supabase URL from the machine's LAN IP. Find it. Wi-Fi is usually `en0`, but a Mac with built-in Ethernet may have Wi-Fi on `en1`:

```sh
ipconfig getifaddr en0
```

This form picks whichever interface carries your default route, so it works on either:

```sh
ipconfig getifaddr $(route get default | awk '/interface:/ {print $2}')
```

If both print nothing, look up the address in System Settings under Network.

Create the mobile env file:

```sh
cp apps/mobile/.env.example apps/mobile/.env.local
```

Edit the two Supabase lines in `apps/mobile/.env.local`, using your LAN IP and the `PUBLISHABLE_KEY` value from section 3 (without its double quotes):

```sh
EXPO_PUBLIC_SUPABASE_URL=http://<LAN-IP>:54321
EXPO_PUBLIC_SUPABASE_ANON_KEY=<PUBLISHABLE_KEY value>
```

The file also holds `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`. They come pre-filled from `.env.example` with the real Google client ids (they are public values), so leave them as they are. Without them the Google button shows an error and email sign-in keeps working.

`apps/mobile/lib/supabase.ts` reads the two Supabase names and throws `EXPO_PUBLIC_SUPABASE_URL is not set` (or the same for `EXPO_PUBLIC_SUPABASE_ANON_KEY`) if either is empty. Metro loads `.env.local` itself and inlines `EXPO_PUBLIC_` values into the bundle when it builds it, so after any edit restart Metro with `--clear` (below).

`.env.local` is only for runs through Metro, which is what a development client on your phone does. It is ignored by git and never reaches EAS. Builds made by EAS get their values from the `env` block of the `base` profile in `apps/mobile/eas.json` (which `development` and `production` extend, and `production-apk` extends `production`), and `.github/workflows/eas-update.yml` sets the same four values for the OTA publish. Those point at production Supabase, so a development client built by EAS still talks to your local stack because Metro serves a fresh bundle from your `.env.local`. If a Google client id changes, update `.env.example`, `eas.json` and the workflow together. Any edit to `eas.json` changes the native fingerprint (the file is hashed whole), so expect the CI fingerprint comment. OTA publishes belong to CI only: a local `eas update` would bundle your `.env.local` values, including the LAN Supabase URL, into the production channel.

Docker publishes the API on every interface, so the LAN IP reaches the same stack as `127.0.0.1`. Confirm it from your Mac. A healthy API answers `200` with a JSON body naming GoTrue:

```sh
curl -i http://<LAN-IP>:54321/auth/v1/health
```

`supabase status` only prints the `127.0.0.1` URLs and does not show which interfaces are bound, so use this `curl` as the check. Opening the same URL in the phone's browser proves the phone can reach the Mac.

### Start Metro

```sh
pnpm --filter @keylow/mobile start
```

This runs `expo start --dev-client`. Metro serves on port 8081 and listens on the LAN, so `http://<LAN-IP>:8081/status` answers `packager-status:running`. In an interactive terminal it prints a QR code and a URL. To restart with a clean cache after changing `.env.local`:

```sh
pnpm --filter @keylow/mobile start --clear
```

To update and start in one go, run this from the repo root:

```sh
pnpm mobile:dev
```

It pulls the current branch, runs `pnpm install`, and starts Metro with a clean cache. It stops before starting Metro if the pull cannot fast-forward (your branch has diverged) or would overwrite a file you have edited and not committed. pnpm runs under whichever Node your shell found, so run `source ~/.nvm/nvm.sh && nvm alias default 26` once if new terminals do not start on Node 26.

### Two Ki-Lo apps on one phone

The phone can hold two Ki-Lo apps side by side. They are different Android apps, because each has its own package id.

| App         | Package id                | Name      | Built with profile   | Loads its JavaScript from                                |
| ----------- | ------------------------- | --------- | -------------------- | -------------------------------------------------------- |
| Development | `com.sojisoft.keylow.dev` | Ki-Lo Dev | `development-device` | Metro on your Mac                                        |
| Main        | `com.sojisoft.keylow`     | Ki-Lo     | `production-apk`     | EAS Update, the `production` channel (what main shipped) |

- **Ki-Lo Dev** is the development client in the next sections. Use it for work in progress: it needs Metro running and shows what is on your Mac.
- **Ki-Lo** is the main app. It is a release build (no Metro, no launcher) that runs the JavaScript bundled in the APK and, on each launch, downloads the newest update that `.github/workflows/eas-update.yml` published to the `production` channel. A downloaded update runs from the next launch, so close the app fully and open it again to see a fresh merge. Every qualifying merge to `main` publishes one automatically, because the `production` GitHub environment has only a branch policy and no approval step. Use it to see what main looks like on a real phone. It talks to production Supabase.

The profile `development` sets `APP_VARIANT=development` in its `env`, and `apps/mobile/app.config.ts` reads that to give the build its own Android package and name. Everything else comes from `app.json`. iOS keeps `com.sojisoft.keylow` (a second iOS bundle id would need a second iOS Google client), so an iOS development build shares its bundle id with the TestFlight build and only the display name changes there. See "First iOS build (TestFlight)" below.

Build the main app with:

```sh
npx eas-cli build --profile production-apk --platform android
```

It extends `production`, with internal distribution so EAS produces an installable APK and a link or QR code instead of a store bundle, and `buildType: apk`. Do not use `production` for this: it builds the store AAB, which cannot be sideloaded.

When each app needs a rebuild:

- Both apps run on a native build plus JavaScript. A change that only touches JavaScript (screens, hooks, copy, styles) needs no rebuild: Ki-Lo Dev gets it from Metro, and Ki-Lo gets it from the next EAS Update after the merge.
- A native change (a new native dependency, a config plugin, an Expo SDK bump, any edit to `eas.json`, or an edit to `app.json` or `app.config.ts` that changes the resolved native config) changes the native fingerprint, which is the runtime version. CI then comments on the pull request. An update published after such a merge is never delivered to an old build, so rebuild **Ki-Lo** with `production-apk`. Rebuild **Ki-Lo Dev** with `development-device` only if the code you are running in Metro needs the new native code.
- The two apps get their runtime version from different configs (the development variant changes the package and name, which are part of the fingerprint), so their fingerprints differ on purpose. The main app's matches what CI computes, which is why it receives updates. Check with `npx fingerprint fingerprint:generate --platform android` from `apps/mobile`, run without `APP_VARIANT`: that hash must be the one the `production-apk` build uses (`npx eas-cli fingerprint:generate --build-profile production-apk --platform android`).
- Metro needs no extra setting for Ki-Lo Dev. The dev client accepts what Metro serves whatever package, name or runtime version it carries. To make Metro serve the development variant anyway (the dev menu then shows "Ki-Lo Dev"), start it with `APP_VARIANT=development pnpm mobile:dev`.

Never set `APP_VARIANT` in an EAS environment (expo.dev, Environment variables). The `production-apk` build and the CI `eas update` both read the EAS `production` environment, so a value there would turn the main app into the development variant.

Both apps register the link scheme `keylow://`, so when you tap a `keylow://auth/callback` link (the email confirmation) Android asks which app should open it. Pick the one you signed up in.

#### Google sign-in for each package id

Email sign-in needs nothing. Google sign-in on Android needs an OAuth client of type Android in the Google Cloud project `KeyLow`, one for each package id and signing key. The app and Supabase need no change: the app asks Google for a token for the existing web client, and Android clients are only matched by package id and SHA-1. EAS keeps one keystore per package id, so the first Android build of `com.sojisoft.keylow.dev` generates a new keystore (EAS asks, or generates without asking under `--non-interactive`; accept it), and its SHA-1 is new. The SHA-1 is a public certificate fingerprint, not a secret, but never download or share the keystore itself.

1. Build once: `npx eas-cli build --profile development-device --platform android`. The build creates the keystore.
2. Read the SHA-1. Either run `npx eas-cli credentials --platform android` from `apps/mobile`, pick the `development-device` profile, then "Keystore: Manage everything needed to build your project", and copy the `SHA1 Fingerprint` line (only look, do not choose a remove or upload option), or open expo.dev, the `sojisoft/keylow` project, Credentials, Android, `com.sojisoft.keylow.dev`, and copy the SHA-1 from the keystore.
3. In Google Cloud console, project `KeyLow`: APIs & Services, Credentials, Create credentials, OAuth client ID. Application type "Android", name "KeyLow Android dev", package name `com.sojisoft.keylow.dev`, the SHA-1 from step 2. Create it. Google can take some minutes (occasionally a few hours) to start honouring a new client.
4. The main app `com.sojisoft.keylow` needs the same, with the SHA-1 of the keystore that signs the `production-apk` build. EAS keys keystores by package id, not by profile, so it reuses the keystore of the build you already have for `com.sojisoft.keylow` if there is one. Check whether an Android client with that SHA-1 already exists and create one if not (name "KeyLow Android"). Repeat step 2 for `com.sojisoft.keylow` to get it.

### First iOS build (TestFlight)

Nobody has built Ki-Lo for iOS yet. The route is TestFlight with a public link, not ad hoc distribution, so no tester's device needs registering with Apple. A build for the store uses the `production` profile in `apps/mobile/eas.json`, which reads the EAS `production` environment the way `production-apk` does. The steps below are human steps that need an Apple Developer account and cannot be run from a script.

1. **Xcode (only to run the app in the iOS Simulator).** Install Xcode from the Mac App Store, then point the command line tools at it: `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`. The EAS build itself runs in the cloud and does not need Xcode. The `development` profile builds a Simulator app (`npx eas-cli build --profile development --platform ios`) that needs no Apple account.
2. **App Store Connect.** Sign in, accept any agreements it asks for, and create the app record for the bundle id `com.sojisoft.keylow`.
3. **Build and upload.** From `apps/mobile`:

   ```sh
   npx eas-cli build --profile production --platform ios
   npx eas-cli submit --platform ios --latest
   ```

   The build asks you to sign in with your Apple ID in the terminal. EAS then creates the distribution certificate and the App Store provisioning profile and keeps them in the EAS account. The `submit` command uploads the newest iOS build to App Store Connect, and the build appears in TestFlight once Apple has processed it.

4. **TestFlight.** In App Store Connect, open the app, then TestFlight. Fill in the test information (what to test and a contact). Give the beta reviewer a working test login, because the first external build goes through a short Apple review that signs in. Create an external group, add the build to it and turn on its public link. Anyone with the link can install the build through the TestFlight app.

What to know about it:

- A TestFlight build expires 90 days after it is uploaded. Upload a new build before then.
- The iOS build gets over-the-air updates from the `production` channel, under its own runtime version. The iOS and Android fingerprints differ, so an update published for one is never delivered to the other. Check the iOS hash with `npx fingerprint fingerprint:generate --platform ios` from `apps/mobile`.
- `app.json` sets `ios.supportsTablet` to `false` because the app is portrait only and has no iPad layout. An iPad build that lacks all four orientations fails App Store Connect validation. It also sets `ios.config.usesNonExemptEncryption` to `false`, which writes `ITSAppUsesNonExemptEncryption` into the build so Apple does not ask the export compliance question on every upload.
- HealthKit is not part of the iOS build. Nothing in the app reads Apple Health, so the plugin and its entitlement are gone. Add a HealthKit provider first, and its plugin and usage text with it, when iOS health import is built. Weigh-ins from Health Connect are an Android feature, and on iOS the Weight screen shows no Health Connect row.
- The Android widgets, the Health Connect plugin and the Android-only build properties add nothing to the iOS project.
- Merging a pull request that moves the fingerprint strands the installed Android APK until a new `production-apk` build is installed, because updates published afterwards never reach it. This pull request moves both fingerprints, so its description must say so (see "When each app needs a rebuild" above). The iOS counterpart of the Android check there is `npx eas-cli fingerprint:generate --build-profile production --platform ios`, which must give the hash that `npx fingerprint fingerprint:generate --platform ios` gives from `apps/mobile`, run without `APP_VARIANT`.
- External TestFlight testing needs a Privacy Policy URL in the app's information in App Store Connect. The Apple account that does the setup needs the Account Holder, Admin or App Manager role.
- The iOS store build uploads source maps and debug symbols to Sentry during the build, with the same `SENTRY_AUTH_TOKEN` EAS secret as Android. What is and is not confirmed is in `docs/runbooks/error-monitoring.md`, section "Source maps".
- Google sign-in on iOS depends on the hosted Supabase Google provider. It must list the iOS client id as an authorised client, and its "skip nonce checks" setting must be on, because the native iOS sheet passes no nonce. These are hosted settings that the repository cannot show. The first thing to test on a TestFlight build is Google sign-in.
- Known risk for beta review: App Store Review Guideline 4.8 expects an app that offers a third-party sign-in such as Google to also offer an equivalent option such as Sign in with Apple. Ki-Lo offers Google and email with a password. If the reviewer objects, the fallbacks are to add Sign in with Apple or to hide Google on iOS. Neither is built.
- An iOS `development-device` build (a real iPhone) shares the bundle id `com.sojisoft.keylow` with the TestFlight install, so the two cannot sit side by side on one phone. The Simulator is unaffected.

### Get a development client onto the phone

**Device step, not run by the author of this runbook.** The repo is not ready for it yet, so read this part as the plan:

```sh
npx eas-cli build --profile development-device
```

This builds an internal-distribution development client in the EAS cloud (profile `development-device` in `apps/mobile/eas.json`). The `development` profile builds an iOS simulator app instead, which only runs in the iOS Simulator, so you need Xcode on your machine to run it. The EAS build itself does not need Xcode. Before the first build works you need these things:

- An EAS login (`npx eas-cli login`) with access to the `sojisoft` Expo organisation. The account signs in through the browser; the CLI opens it.
- Bundle identifiers and the EAS project are already in `apps/mobile/app.json` (`com.sojisoft.keylow` for both platforms, project `@sojisoft/keylow`). The development build overrides the Android package to `com.sojisoft.keylow.dev` (see "Two Ki-Lo apps on one phone").
- The first Android build for a package id has no signing keystore yet. EAS asks whether to generate one, and `--non-interactive` generates one without asking. Let it generate: the keystore lives in your EAS account, and the Google sign-in client for that package needs its SHA-1 (see "Google sign-in for each package id" above).
- For an iOS internal-distribution build, an Apple Developer account and the phone's UDID registered with `npx eas-cli device:create`. Android needs neither.

The first build itself is tracked as a manual ticket. Until it is done, nobody can install a dev client, but everything else in this section still works.

### Rebuild the development client after the design foundation

The design foundation (KEY-88) adds native modules and native configuration, so a development client built before it cannot run the code that uses them. Build a new one when it merges, and again whenever the CI fingerprint comment says the native fingerprint changed.

What the new build contains that the old one does not:

- `react-native-svg` and `lucide-react-native` (icons), `expo-haptics`, `expo-system-ui`, `expo-font` and `expo-splash-screen`.
- `react-native-gesture-handler`, which Storybook for React Native needs (KEY-89).
- Geist embedded in three weights (`Geist-Regular`, `Geist-Medium`, `Geist-SemiBold`). An old client does not fail on a missing font, it falls back to the system font without a warning, so text that is not Geist means the client is old.
- `userInterfaceStyle: "automatic"`, so the keyboard and dialogs follow the scheme the app sets, and "Match device" follows the phone.
- A dark window and splash background, so a cold start no longer flashes white.

JavaScript-only work still runs on the old client through Metro until the first import of one of these modules. Build with `npx eas-cli build --profile development-device --platform android` from `apps/mobile`.

### Connect the phone

**Device step, not run.** With a dev client installed:

1. Put the phone and the Mac on the same Wi-Fi network.
2. Keep the stack running (section 3) and Metro running (above).
3. Open the Ki-Lo Dev app. Its launcher lists the Metro server it finds on the network. Tap it, or choose to enter a URL and type `http://<LAN-IP>:8081`.
4. The app opens on the sign-in screen. Sign in as `demo@keylow.local` or create an account. The app talks to Supabase at the `EXPO_PUBLIC_SUPABASE_URL` you set.

### Open Storybook on the phone

Storybook for React Native runs inside the dev client, on the real runtime, so a component is judged on the device it ships to. It is off by default, and a build made without the flag carries none of it. Stories sit next to their components as `*.stories.tsx` under `apps/mobile/components`.

1. Start Metro with the flag on, from the repo root:

   ```sh
   EXPO_PUBLIC_STORYBOOK=true pnpm --filter @keylow/mobile start --clear
   ```

   `--clear` matters when you switch the flag, because Metro inlines it into the bundle. Metro turns Storybook telemetry off for you (`STORYBOOK_DISABLE_TELEMETRY=1`, set in `metro.config.js` when the flag is on). It also rewrites the story index, `apps/mobile/.rnstorybook/storybook.requires.ts`, on every start. That file is generated and not committed (git ignores it), so a story added or removed never touches a shared file. `pnpm generate:lists` writes it for tsc, ESLint and Jest, which turbo runs before them. It is not a package script on purpose: a script name is part of the native fingerprint.

2. Open the dev client and connect to Metro as in "Connect the phone".
3. Open the deep link `keylow://storybook`. On Android, `adb shell am start -a android.intent.action.VIEW -d "keylow://storybook" com.sojisoft.keylow.dev` does it, and on a phone you can type `keylow://storybook` into the browser. No sign-in is needed, because `AuthGate` lets the `storybook` route through while the flag is on.
4. The bottom bar shows the story and opens the story list. The icon at its right opens the addons panel, whose **Theme** tab switches the story between **Dark** and **Light**. The on-device Storybook has no toolbar, so the switch is a panel. It runs through the app's own `ThemeProvider` with the scheme fixed, so a story takes the real theme path while your saved Appearance setting and the Storybook screens are left alone.

Without `EXPO_PUBLIC_STORYBOOK=true`, `/storybook` redirects to the home route and `npx expo export` produces a bundle with no Storybook code. Check that with `npx expo export --platform android --no-bytecode --output-dir <dir>` and a search of the bundle for `UI/Button` or `kilo/theme`, which only a Storybook build contains.

### The stored diary cache

The mobile app keeps the diary and training reads on the phone so the diary and the body map open at once, and without a connection. This is health data (what a person ate, their targets, the sets they logged), so the rules below are part of how the app is run.

- **What is stored.** The queries for a diary day, a diary week, the complete days of a month, one diary entry by its id (so an entry opened from the diary can be viewed offline), the recent foods, the targets, the profile time zone and the Terms acceptance, and for training the sets of the newest heat window only (one start day, the most recently read), the active routine and each week's sessions (Zee, 2026-10-18). Nothing else: a food search, a barcode lookup, a food's detail and an exercise search are not, and neither is any write. The list is `PERSISTED_QUERY_KEYS` in `apps/mobile/lib/diaryCache/persistedQueryKeys.ts`. The time zone is there because the diary reads its days in it, and the acceptance because the Terms gate needs it to open the app offline.
- **Where.** One `AsyncStorage` item, `keylow.diary-cache`, in the app's own private storage. It is not encrypted by the app (the session is, in `LargeSecureStore`), so it can also end up in Android Auto Backup and in iOS device and iCloud backups; the native backup settings are not changed here. It is never written to a log: a cache that cannot be read is discarded with a fixed message.
- **How long.** A query's data is kept for 7 days (`DIARY_CACHE_MAX_AGE_MS`), in memory and in storage. When the cache is read back, each query's own `dataUpdatedAt` is held to that limit, and a cache last saved more than 7 days ago is not read at all.
- **Changing the shape of a stored query.** Bump `DIARY_CACHE_SCHEMA_VERSION` in `apps/mobile/lib/diaryCache/constants.ts`. The cache stamped with the old number is thrown away on the next start.
- **When it is removed.** On a sign out, and the cache in memory is reset at the same time. Deleting an account removes it directly as well, before its sign out, because a refused token refresh can send the sign out event first. The deletion also removes the other per-account items and the device settings (the map is `apps/mobile/lib/accountDeletion/deviceStorage.ts`), and has no screen yet. Supabase reporting no session at a start does not remove it, on purpose (see the item after next).
- **Whose it is.** The user id of the account that stored it travels with it. It is read back only if the session stored on the phone is that account's. Another account's cache, a cache stored with no owner, and a start where no stored session can be found are all removed before they reach memory. The id comes from the phone's own storage (`readStoredUserId` in `apps/mobile/lib/supabase.ts`), not from the network.
- **Opening offline once the access token has expired.** The access token lasts an hour. With no connection Supabase then tries the refresh for about 25 seconds and answers with no session and a network error, although the person is still signed in. `AuthGate` therefore treats a session in the phone's storage as signed in at once, and treats that network error as signed in too. A refused refresh token, any other auth error, a sign out event and a start with nothing stored still send the person to sign-in. When the connection returns Supabase refreshes the token, or finds it dead and signs out.
- **The Terms.** A stored cache is read only if it records that its account accepted the current Terms version. After a new Terms version ships, the cache is dropped on the first start, and the account sees the accept screen with nothing of its diary in memory.
- **Web does not store a cache.** It is not persisted in M3.

To see the offline diary on a device or emulator, open today's diary online, then turn the connection off and restart the app. To start from nothing, clear the app's storage in the system settings (or reinstall).

### Checks that need no device

Run these from `apps/mobile`:

```sh
cd apps/mobile
pnpm test
npx expo-doctor
npx expo export --platform ios --no-bytecode
cd ../..
```

- `pnpm test` runs the jest-expo suite and should report every suite passed.
- `npx expo-doctor` should end with `No issues detected!`. A patch-only version mismatch is expected between Expo patch batches. Run `npx expo install --fix` when you build a new native binary.
- `npx expo export --platform ios --no-bytecode` bundles the app with Metro and writes `apps/mobile/dist/`, which git ignores. It is the closest thing to a smoke test without a device. It reads `.env.local` for the two `EXPO_PUBLIC_` values.

## Adding to the shared lists

Files that every feature used to edit are now derived from folders, so a pull request that adds a component, an icon, an icon tone or an animation touches only new files and cannot conflict with another one. The one list still edited by hand is the copy index, which takes one line per module (see below).

**Add a mobile kit component** (`apps/mobile/components/ui`): create the folder `Name/` with `Name.tsx`, `types.ts`, `index.ts`, `Name.stories.tsx`, `storyStates.ts` (`export const storyStates = ["Default", ...]`, the names of the story exports) and `test/ui/Name.test.tsx`. Nothing else. `components/ui/index.ts` is generated from the folders, so you add no line to it. Start `index.ts` with `// @not-in-barrel` for a component only other kit components use.

**Add a web kit component** (`apps/web/components/ui`): create the folder with the component, `index.ts`, `Name.stories.tsx` and `storyStates.ts`. `test/ui/story-manifest.test.ts` finds them with `import.meta.glob`.

**Add an icon**: create `apps/mobile/components/ui/Icon/icons/Name.ts` containing `export { Name } from "lucide-react-native";`, where `Name` is the Lucide name and the file name. `Icon/iconMap.ts` is generated from that folder. `test/ui/iconMap.test.ts` fails a file that does not export exactly the name it is called, so each icon name can exist once.

**Add an icon tone**: create `Icon/tones/name.ts` with `export const colorName = "colour-token" satisfies ColorName;` and a one-line comment saying what the tone is for. `Icon/iconColorTones.ts` is generated from that folder, and both the `IconTone` type and the colour lookup read it.

**Add a copy module** (`packages/core/src/copy`): create `name.ts`, add one line, `export * from "./name";`, to `copy/index.ts`, and create `test/copy/samples/name.ts` with a row for each function it exports (`test/copy/voice.test.ts` finds the file). `copy/index.test.ts` fails when the line is missing or twice. Start a module that is not part of `@keylow/core/copy` with `// @not-in-barrel`. `copy/index.ts` is committed because the Deno bundle, Vercel and EAS all read it, so two pull requests that both add a new module still touch the same file. `.gitattributes` marks it `merge=union`, which makes the local rebase clean, but GitHub ignores that attribute: it shows both pull requests as conflicting until you merge or rebase main into the second one locally (git then keeps both lines, so push the result).

**Add an animation** (`apps/web/tailwind/animations`): create `name.json` with its `keyframes` and `animation`. See the README in that folder.

How it stays conflict-free:

- `pnpm generate:lists` (the `tools/generate-lists` package) writes `apps/mobile/components/ui/index.ts`, `Icon/iconMap.ts`, `Icon/iconColorTones.ts` and `apps/mobile/.rnstorybook/storybook.requires.ts`. All four are ignored by git, so no pull request can conflict on them. Turbo runs it before the mobile app's `lint`, `typecheck` and `test` (`apps/mobile/turbo.json`), and `metro.config.js` and `jest.config.js` run it too, so a fresh clone needs no manual step and a pulled change to the folders is picked up. If tsc or your editor cannot find one of them, run it by hand.
- `copy/index.ts` is the only committed list, with one independent entry per line and `merge=union` in `.gitattributes`. A local rebase that leaves a duplicate or a missing line is caught by the tests and the type check. Do not put a file in `.gitattributes` unless its lines are single and independent.
- `pnpm-lock.yaml` still conflicts when two branches change dependencies. Take either side and run `pnpm install`, which repairs the lockfile, then commit it.

## Version line

Both About screens show one line, `Version 0.5.0 (a1b2c3d)`: the product version, then the first seven characters of the commit the running code was built from. Both apps build it with `formatAppVersion` from `@keylow/core/format`, so the two cannot drift. The phone adds a second line from `formatBuildLine`, in the device time zone: `Built 23 Oct 2026, 22:53` for the bundle inside the installed app, `Updated 23 Oct 2026, 22:53` once an over-the-air update is running, and `Shipped with this build` if the embedded bundle has no date. The date is `Updates.createdAt`, which expo-updates sets for the running update whether it is embedded or downloaded.

- **Product version**: `APP_VERSION` in `packages/core/src/format/appVersion.ts`. To bump it, change that one line. It ships with the next web deploy and the next update to the phone. The rule: a minor bump when a milestone closes, a patch bump with each production APK build, and `1.0.0` at the M7 exit gate. Until then the number is `0.x.y`, so `0.5.0` is M1 to M5 shipped or at their gate.
- **Web commit**: `VERCEL_GIT_COMMIT_SHA`, which Vercel sets during the build when "Automatically expose System Environment Variables" is on for the project (the default). The About page is prerendered, so each deployment keeps its own commit. Locally it is unset and the line is just `Version 0.5.0`.
- **Phone commit, over-the-air update**: `EXPO_PUBLIC_COMMIT_SHA`, set in the environment of the `eas update` step in `.github/workflows/eas-update.yml` (to `${{ github.sha }}`). Metro inlines it into the bundle at export. The screen reads it as the literal `process.env.EXPO_PUBLIC_COMMIT_SHA`. The phone can show an older commit than the web, because EAS Update runs only when the app or the shared packages change.
- **Phone commit, EAS build (APK)**: the `eas-build-pre-install` script in `apps/mobile/package.json` runs `apps/mobile/scripts/writeCommitEnv.js` on the builder before the install. EAS runs the hooks of the app directory's `package.json`, with that directory as the working directory. The script writes `EXPO_PUBLIC_COMMIT_SHA=<EAS_BUILD_GIT_COMMIT_HASH>` to `apps/mobile/.env.local`, and Expo CLI reads `.env.local` when it bundles the app (`export:embed` loads the env files of the project root), so Metro inlines the commit into the embedded bundle. The script does nothing, and does not fail the build, when the variable is absent or is not 40 hex characters, a failed write only logs a warning (the script always exits 0), and it never overwrites a `.env.local` that exists. When it writes, it prints `wrote EXPO_PUBLIC_COMMIT_SHA to .env.local`, so the build log shows the hook ran. `.env.local` is git-ignored, so the file never ships in a commit.
- **Never put the commit in `app.json`, `app.config.ts` or `eas.json`.** The Expo fingerprint hashes the whole config, so a value that changes on every commit would change the runtime version on every merge and stop updates reaching installed apps. `apps/mobile/fingerprint.config.js` skips `ExpoConfigVersions`, so editing `app.json` `version` (or an Android `versionCode` or an iOS `buildNumber`) leaves the fingerprint alone, and a version bump never makes an update incompatible with an installed build. The number is still the installed binary's own, so it only reaches users with the next build.
- **What the fingerprint hashes here.** `.env.local` is not a source of `apps/mobile/fingerprint.config.js` or of the default sources, so the file the hook writes does not change the hash. The `scripts` block of `apps/mobile/package.json` is a source (`packageJson:scripts`), so adding the `eas-build-pre-install` entry moved the fingerprint once. The logic lives in `scripts/writeCommitEnv.js` for that reason: the file is not hashed, so editing it later leaves the fingerprint alone. Keep the one-line command unchanged.

To check that the fingerprint has not moved, run this from the repository root on the branch and on a worktree of `origin/main`, and compare the two `hash` values. Run it once more on the branch with `EXPO_PUBLIC_COMMIT_SHA` set to any 40-character hex value, and the hash must still be the same:

```sh
pnpm --filter @keylow/mobile exec fingerprint fingerprint:generate
```

## 6. Everyday commands

Run from the repo root.

| Command                                  | What it does                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check`                             | `turbo run format:check lint typecheck test`. The full gate. Run it when a root file, a shared package's public API or a config changes, and when asked. Otherwise run `pnpm check:affected` before a push. CI runs the same checks as parallel jobs (see `.github/workflows/ci.yml`), plus the Supabase stack jobs, the web app build, the web Storybook build and the Expo doctor gate. |
| `pnpm check --force`                     | The same, ignoring the Turborepo cache                                                                                                                                                                                                                                                                                                                                                    |
| `pnpm check:affected`                    | Checks what your change can affect against `origin/main` and prints the packages it picked, then the whole repository's formatting and the two repository-wide suites. A root file change runs everything, as in CI. Half the cores. Run it before a push. `--base <ref>` measures against another ref.                                                                                   |
| `pnpm check:integration`                 | Deno check and lint of the Edge Functions, the pgTAP tests in `packages/db/supabase/tests/`, then the Edge Function suites. Needs the stack running and the functions served.                                                                                                                                                                                                             |
| `pnpm dedupe --check`                    | Fails if the lockfile has duplicates that `pnpm dedupe` would remove                                                                                                                                                                                                                                                                                                                      |
| `pnpm exec prettier --write <path>`      | Formats a file the way `format:check` expects. Markdown is checked too.                                                                                                                                                                                                                                                                                                                   |
| `pnpm generate:lists`                    | Writes the generated, uncommitted lists (the mobile kit barrel, icon map, icon tones and story index). Turbo does it for you before the mobile app's `lint`, `typecheck` and `test`.                                                                                                                                                                                                      |
| `pnpm storybook`                         | Starts the web Storybook on <http://localhost:6006>                                                                                                                                                                                                                                                                                                                                       |
| `pnpm gen-types`                         | Regenerates `packages/db/src/types.gen.ts`. Run it after every migration, then commit the result.                                                                                                                                                                                                                                                                                         |
| `pnpm --filter @keylow/db migration:up`  | Applies the migrations the local database does not have yet, and keeps its data                                                                                                                                                                                                                                                                                                           |
| `pnpm --filter @keylow/db db:reset`      | Rebuilds the local database from nothing. Only for a broken database, announce it first                                                                                                                                                                                                                                                                                                   |
| `pnpm --filter @keylow/mobile typecheck` | Type-checks the mobile app with its own TypeScript                                                                                                                                                                                                                                                                                                                                        |
| `cd apps/mobile && npx expo-doctor`      | The Expo project health check. CI runs it through `tools/expo-doctor-gate`: a package that is only a patch behind is a warning there, anything else fails.                                                                                                                                                                                                                                |

After you change the schema, the sequence is: add a migration in `packages/db/supabase/migrations/`, run `pnpm --filter @keylow/db migration:up`, run `pnpm gen-types`, add or update a pgTAP test in `packages/db/supabase/tests/`, run `pnpm check:integration`, then commit the migration, the test and the regenerated types together.

Before a push, run `pnpm check:affected` from inside the checkout you are pushing from. It checks what the change reaches and leaves the rest to CI, which runs the full gate on the pull request. Test runs use half the cores (`maxWorkers` in the Vitest configs and in `apps/mobile/jest.config.js`, and turbo's `--concurrency=50%`), so several runs at once do not make the machine unusable. In CI the `CI` environment variable is set and the caps are off. Testing Library waits for `waitFor` and `findBy*` for up to 5 s in every package, set in `test/support` (see `asyncWaitDefault.ts` in `apps/web` and `apps/mobile`, and `setup.ts` in `packages/api-client`).

## 7. Troubleshooting

**`pnpm install --frozen-lockfile` fails after a merge or rebase.** The lockfile no longer matches the manifests, often because two branches changed dependencies. Run `pnpm install` to regenerate `pnpm-lock.yaml`, commit it, then confirm with `pnpm install --frozen-lockfile`.

**Duplicate React, "Invalid hook call", or hooks that break only on the phone.** Two copies of React are loaded. Three guards prevent that, and none of them should be removed:

- `.npmrc` sets `node-linker=hoisted`, so Metro finds one `node_modules` tree.
- The root `package.json` has `pnpm.overrides` pinning `react` and `react-dom` to the version Expo SDK 57 needs (19.2.3).
- `pnpm dedupe --check` catches duplicates a new dependency adds. Run `pnpm dedupe` to fix them.

The same overrides also pin `@types/react` and `@types/react-dom` to the 19.2 line (the exact `@types/react` version Expo SDK 57 pins). This is a types guard, not a runtime one. Without it the web app loads two copies of `@types/react`, and a web file that spreads DOM props onto an element fails `next build` (error TS2322) even though `tsc --noEmit` passes. When an Expo upgrade moves its `@types/react` pin, bump the override to match; `expo-doctor` flags the mismatch.

Never add `react-native` or a native module to anything under `packages/`.

**expo-doctor complains about `disableHierarchicalLookup`.** `apps/mobile/metro.config.js` deliberately leaves it unset, because expo-doctor on SDK 57 rejects `true`. Do not "fix" it by setting it. The three guards above cover duplicate React instead.

**`supabase status` says `No such container: supabase_db_<folder name>`.** You ran it outside `packages/db`. Run it there or add `--workdir packages/db`.

**The first `supabase start`, `supabase test db` or `supabase gen types` hangs while pulling an image.** The Docker credential helper can hang on a first pull. Run the command with an empty Docker config:

```sh
DOCKER_CONFIG=$(mktemp -d) pnpm dev:db
```

The same prefix works for `pnpm check:integration` (which pulls the pgTAP runner) and `pnpm gen-types` (which pulls postgres-meta). It affects only that one command.

**`pnpm dev:db` says `supabase start is already running` but you did not start it.** Another checkout's stack is up. The project id in `config.toml` is fixed as `keylow`, so every clone shares the same container names and ports, and the running database holds that other checkout's migrations. Stop it with `pnpm --filter @keylow/db stop:db` (from either checkout), then start it again here and run `pnpm --filter @keylow/db migration:up`. If it reports remote migrations that are missing from the local migrations directory, the database belongs to a branch with migrations this checkout does not have. Switch to that branch. For a genuinely divergent database, and only after announcing it in the team notes, run `db:reset`. Never run `supabase migration repair` against the shared database.

**`pnpm --filter @keylow/web test:e2e` fails with `http://localhost:3000 is already used`.** Stop whatever listens on port 3000. Find it with `lsof -nP -iTCP:3000 -sTCP:LISTEN`.

**The phone cannot reach Supabase or Metro.**

- Confirm the phone and the Mac are on the same network. Guest Wi-Fi often isolates clients from each other.
- Check the LAN IP in `.env.local` still matches the address you found in section 5. DHCP can hand the Mac a new address, and then you must update `.env.local` and restart Metro with `--clear`.
- Run the `curl` health check from section 5. If it works on the Mac but not in the phone's browser, look at the macOS firewall and any VPN.
- If the dev client shows a Metro URL with the wrong address (for example on a machine with several network interfaces or a VPN), start Metro with the address pinned: `REACT_NATIVE_PACKAGER_HOSTNAME=<LAN-IP> pnpm --filter @keylow/mobile start`.

**`EXPO_PUBLIC_SUPABASE_URL is not set` (or the same for `EXPO_PUBLIC_SUPABASE_ANON_KEY`) on the phone.** The message names whichever variable is empty. `apps/mobile/.env.local` is missing or that value is empty. Fix the file and restart Metro with `--clear`.

**Sign-up creates the account but never asks for email confirmation.** That is intended locally. `packages/db/supabase/config.toml` sets `enable_confirmations = false` under `[auth.email]`, so sign-up returns a session straight away. Production has confirmation on.

**A sign-in redirect is rejected after you add a new URL.** The allow-list of redirect targets lives in `packages/db/supabase/config.toml` under `[auth]` as `additional_redirect_urls`. It currently covers the web callbacks on `localhost:3000` and `127.0.0.1:3000` and the mobile scheme `keylow://auth/callback`. GoTrue matches these exactly. A config change only takes effect after a full restart:

```sh
pnpm --filter @keylow/db stop:db
pnpm dev:db
```

**EAS builds fail on missing files, or upload files you did not expect.** `.easignore` at the repo root replaces every `.gitignore` for EAS uploads, it does not add to them. It repeats the root and `apps/mobile` ignore rules and then excludes what the app does not need (`apps/web`, `docs`, `packages/db/data`, e2e). When you change a `.gitignore`, make the same change in `.easignore`.

**TypeScript is 6.x in `apps/mobile` and 5.9 elsewhere.** A bare `tsc` at the root picks the wrong one. Always type-check through the package script: `pnpm --filter @keylow/mobile typecheck`, or `pnpm check` for everything.

**Files that appear after running things but never show in `git status`.** Playwright writes `test-results/` and `playwright-report/`, `expo export` writes `apps/mobile/dist/`, and Next generates `apps/web/next-env.d.ts`. All of them are gitignored. If one shows up as untracked, a `.gitignore` rule was lost.
