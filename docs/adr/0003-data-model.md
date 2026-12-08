# 0003: Data model (Supabase Postgres)

## Status

Accepted, 2026-09-22. Amendment 1 appended 2026-10-07. Amendment 2 appended 2026-10-15. Amendment 3 appended 2026-10-15. Amendment 4 appended 2026-10-15. Amendment 5 appended 2026-10-15. Amendment 6 appended 2026-10-15. Amendment 7 appended 2026-10-15. Amendment 8 appended 2026-10-16. Amendment 9 appended 2026-10-18. Amendment 10 appended 2026-10-23. Amendment 11 appended 2026-10-23. Amendment 12 appended 2026-10-23. Amendment 13 appended 2026-10-23. Amendment 14 appended 2026-10-26, with addenda of 2026-11-03 and 2026-11-07. Amendment 15 appended 2026-10-29. Amendment 16 appended 2026-11-10. Amendment 17 appended 2026-11-10. Amendment 18 appended 2026-11-10. Amendment 19 appended 2026-11-11. Amendment 20 appended 2026-11-11. Amendment 21 appended 2026-11-11. Amendment 22 appended 2026-11-13. Amendment 23 appended 2026-11-13. Amendment 24 appended 2026-11-13. Amendment 25 appended 2026-11-13. Amendment 26 appended 2026-11-19. Amendment 27 appended 2026-11-19. Amendment 28 appended 2026-11-24. Amendment 29 appended 2026-12-07. Amendment 30 appended 2026-12-08.

## Context

M2 onward builds a Postgres schema whose shape (tables, columns, the `day_totals` view, RLS, and the CoFID/OFF field mappings) needs to be fixed before those milestones start. Per the M1 Foundations brief (KEY-1), M1 implements only `profiles`. Its migration 0001 scope is `profiles` plus `handle_new_user`, and its Out of scope section excludes any domain schema beyond `profiles` until M2 onward. Freezing the column lists here, verbatim from the Build Plan & Engineering Context document's Data model section, lets a reviewer diff a migration against this ADR instead of the source document.

## Decision

The following, transcribed verbatim from the document's Data model (Supabase Postgres) section, is frozen:

- `profiles` (id -> auth.users, sex, birth_date, height_cm, activity, weight_unit, energy_unit, timezone, checkin_weekday, onboarding_weight_kg, onboarding_completed_at)
- `weigh_ins` (user_id, measured_at, local_date, tz, weight_kg 20..400, source manual|healthkit|health_connect|import, external_id, note, deleted_at); unique `(user_id, source, external_id)` where not null (superseded in part by Amendment 9: the unique key is a plain constraint that also covers soft-deleted rows, and is not partial)
- `foods` (source off|cofid|user, source_ref, owner_id null for global, name, brand, barcode digits-only, basis per_100g|per_100ml, density_g_per_ml, kcal, protein_g, fat_g, sat_fat_g, carbs_g EU-style, sugars_g, fibre_g, salt_g, micros jsonb, quality jsonb {kcal_derived, suspect, fields_missing}, food_group, fetched_at, search tsvector, deleted_at); unique `(source, source_ref)` for non-user rows; gin on search and `name gin_trgm_ops`; check `(source='user') = (owner_id is not null)`
- `food_portions` (food_id, owner_id denormalised for RLS, label, grams or ml, is_default, position)
- `food_source_data` (food_id, import_run_id, raw jsonb) and `import_runs` (source, label, file_sha256, started/finished, row_count): service role only
- `recipes` (owner_id, name, servings > 0, yield_grams nullable, notes, computed jsonb cache, is_archived) (superseded in part by Amendment 8: `notes` is dropped and `instructions text[]` takes its place)
- `recipe_ingredients` (recipe_id, owner_id, position, food_id, quantity, unit, portion_id, resolved_grams, snapshot jsonb); sub-recipes deferred
- `food_log_entries` (user_id, local_date, meal_slot breakfast|lunch|dinner|snack, logged_at, item_type food|recipe|quick, food_id, recipe_id, quantity, unit, portion_id, resolved_grams, snapshot jsonb, nutrients jsonb, kcal generated, deleted_at); indexes on `(user_id, local_date)`, `(user_id, logged_at desc)`, `(user_id, food_id)` (superseded in part by Amendment 5: `meal_slot` is dropped, and the `(user_id, local_date)` index is replaced by `(user_id, local_date, logged_at)`)
- `day_logs` (user_id, local_date, is_complete, completed_at, note), PK `(user_id, local_date)`
- `programs` (user_id, goal, rate_pct_per_week, protein_g_per_kg, fat_fraction_of_remaining, split_preset, dow_offsets_kcal int[7], goal_weight_kg, started_on, ended_on, next_checkin_date); one active per user
- `expenditure_snapshots` (user_id, as_of_date, mu_kcal, var_kcal2, measurement jsonb, trend_weight_kg, engine_version, params jsonb); unique `(user_id, as_of_date)`
- `targets` (user_id, program_id, expenditure_snapshot_id, effective_from, effective_to null = current, calories_kcal, protein_g, fat_g, carbs_g, dow_calories_kcal int[7], basis jsonb, engine_version); one current per user
- view `day_totals` (security_invoker) summing entry `nutrients` per user per day (a null nutrient is skipped in the sum, so a day's total is null, never 0, only when every live entry leaves that nutrient null or absent; soft-deleted entries are excluded; KEY-182)

RLS: owner-only on every user table using `(select auth.uid())`; `foods` and `food_portions` readable where `owner_id is null or owner_id = uid`, writable only for `source='user'` own rows; global rows written only by the service role (CoFID import, `off-product`). pgTAP asserts every policy.

CoFID mapping: per 100 g edible portion; energy from the kcal column; `salt_g = sodium_mg × 2.5 / 1000`; fibre AOAC where present else Englyst with `quality.fibre_method`; "Tr" -> 0 with `quality.trace_fields`, "N" -> null; everything else into `micros`; full source row into `food_source_data.raw`. CoFID has no portion sizes, so `packages/db/data/portions/cofid-portions.csv` holds curated natural portions for common generic foods (KEY-256), each weight copied from a USDA FoodData Central portion and shipped to production by a generated migration (KEY-514; `import:portions` stays for a local stack).

OFF mapping: prefer `energy-kcal_100g`, else kJ / 4.184, else derive `4P + 9F + 4C + 2·fibre` with `quality.kcal_derived`; per-serving-only data converted via `serving_quantity` or flagged; liquids get `per_100ml`; products missing any of the four macros are stored `quality.suspect` and must be confirmed before first log; US-labelled carbs (fibre included) need a country-of-sale heuristic and a UI note.

## Consequences

- Per the M1 Foundations brief (KEY-1), M1 implements only `profiles`. Every other table, the `day_totals` view, RLS, and the CoFID/OFF mappings above are a forward contract: M2 onward migrations match these column lists exactly, they do not redesign them.
- Any change to a frozen column list, the RLS rule, or a mapping paragraph is a schema decision and needs a new ADR or an explicit amendment to this one before the migration that implements it lands.
- pgTAP is expected to assert every RLS policy named above, per the source document's testing conventions.

## Amendment 1 (M2, 2026-10-07)

### Status

Recorded on 2026-10-07 by the M2 planning session. Implements decisions Q7 to Q10 on KEY-2 (Zee, 2026-10-07). The remaining details (among them the barcode rules, the `carbs_convention` semantics, the `micros` default, the `fetched_at` check, the fixed-uuid seed rule and the `delete` grant on portions) are interpretations made for implementation. Zee confirms them by approving the PR that carries this amendment. The frozen Decision text above is unchanged. This amendment fills in details the frozen text leaves open and overrides nothing in it. It also admits one new table, `rate_limits`.

### Surrogate and audit columns

Every new table carries these two columns, with these exact definitions:

- `id uuid primary key default gen_random_uuid()`
- `created_at timestamptz not null default now()`

There are four exceptions (the third was added with the diary migration, KEY-181, and the fourth with the Open Food Facts search store, Amendment 16):

- `food_source_data` is keyed by `food_id` and has no `id`.
- `rate_limits` has the composite primary key `(bucket, window_start)` and has neither `id` nor `created_at`.
- `day_logs` has the frozen primary key `(user_id, local_date)` and so has no `id`. It keeps `created_at`.
- `off_search_results` has the natural key `query_key` and has neither `id` nor `created_at` (Amendment 16).

There is no `updated_at` on any table, matching `profiles`.

### Enums

- `food_source ('off', 'cofid', 'user')`
- `nutrient_basis ('per_100g', 'per_100ml')`

### `foods` columns

| Column                                                                                | Definition                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kcal`, `protein_g`, `fat_g`, `sat_fat_g`, `carbs_g`, `sugars_g`, `fibre_g`, `salt_g` | Nullable `numeric`, each with a `>= 0` check. Missing data is null, never 0.                                                                                                                                                                                                                            |
| `name`                                                                                | `text not null`.                                                                                                                                                                                                                                                                                        |
| `brand`                                                                               | `text`, nullable.                                                                                                                                                                                                                                                                                       |
| `barcode`                                                                             | `text`, nullable, with check `barcode ~ '^[0-9]{8,14}$'`. Stored in canonical form (see below).                                                                                                                                                                                                         |
| `basis`                                                                               | `nutrient_basis not null`.                                                                                                                                                                                                                                                                              |
| `density_g_per_ml`                                                                    | `numeric`, nullable, `> 0` when present.                                                                                                                                                                                                                                                                |
| `micros`                                                                              | `jsonb not null default '{}'`. An empty object means none recorded.                                                                                                                                                                                                                                     |
| `quality`                                                                             | `jsonb not null default '{}'`. Semantics are in the `quality` section below.                                                                                                                                                                                                                            |
| `food_group`                                                                          | `text`, nullable.                                                                                                                                                                                                                                                                                       |
| `fetched_at`                                                                          | `timestamptz`, nullable, with check `((source = 'off') = (fetched_at is not null))`. Every OFF row has it and no other row does.                                                                                                                                                                        |
| `search`                                                                              | `tsvector generated always as (setweight(to_tsvector('english', coalesce(name, '')), 'A') \|\| setweight(to_tsvector('english', coalesce(brand, '')), 'B')) stored`.                                                                                                                                    |
| `deleted_at`                                                                          | `timestamptz`, nullable.                                                                                                                                                                                                                                                                                |
| `owner_id`                                                                            | `uuid references auth.users (id) on delete cascade`, nullable, with no default. Null exactly when the row is global (`source` is `cofid` or `off`), which is the frozen check `(source = 'user') = (owner_id is not null)`. The client sends `auth.uid()` and the RLS with-check rejects anything else. |
| `source`                                                                              | `food_source not null`.                                                                                                                                                                                                                                                                                 |
| `source_ref`                                                                          | `text`, nullable. See the uniqueness section.                                                                                                                                                                                                                                                           |

Indexes on `foods`:

- `unique (source, source_ref)` (the constraint described below).
- `gin (search)`.
- `gin (name extensions.gin_trgm_ops)` (`pg_trgm` lives in the `extensions` schema).
- Partial `(barcode) where barcode is not null and deleted_at is null`.
- Partial `(owner_id) where owner_id is not null`.

### Barcode canonical form

Decision Q8 fixes the canonical form: digits only, UPC-A zero-padded to 13, UPC-E expanded to its UPC-A form and then padded, EAN-8 kept at 8, check digit validated by the application before storage. The following rules make that implementable. The 8-digit disambiguation and the GTIN-14 handling are an interpretation of decision Q8 by the planning session, 2026-10-07, and are additions for Zee to confirm.

`normaliseBarcode(raw, symbology?)` strips spaces and hyphens and accepts an optional symbology hint (the camera reports one, manual entry has none). Then, by digit count:

- 13 digits: EAN-13. The check digit is validated and the code is kept.
- 12 digits: UPC-A. The check digit is validated and the code is zero-padded to 13.
- 8 digits: with a hint, the hint decides and there is no fallback to the other reading (EAN-8 is validated as a GTIN-8 and kept at 8, UPC-E is expanded to UPC-A, validated and padded to 13). The hint only matters at 8 digits and is ignored for 12, 13 and 14. Its vocabulary is the camera's symbology names, fixed by KEY-37. Without a hint, the code is treated as EAN-8 when the GTIN-8 check digit validates. Otherwise it is treated as UPC-E when the first digit is 0 or 1 and its expansion to UPC-A has a valid check digit (then padded to 13). Otherwise it is invalid.
- 14 digits: a GTIN-14 whose indicator digit is 0 is the same product as its 13-digit EAN, so its check digit is validated, the leading 0 is stripped and 13 digits are stored. Any other indicator digit is kept at 14 digits with its check digit validated.
- Anything else is invalid and is never looked up.

The database check `^[0-9]{8,14}$` is deliberately wider than the set of canonical lengths (8, 13 and 14). Canonical form and check digits are enforced by the application.

### Uniqueness of `(source, source_ref)`

The frozen "unique `(source, source_ref)` for non-user rows" is implemented as a plain `unique (source, source_ref)` constraint plus `check ((source = 'user') = (source_ref is null))`. Nulls are distinct in a unique constraint, so user rows (which always have a null `source_ref`) never collide. PostgREST `upsert(..., { onConflict: 'source,source_ref' })` can target a plain constraint but cannot target a partial unique index. A consequence is that non-user rows must carry a non-null `source_ref`.

### Privileges and RLS

Baseline for every one of the five tables (`foods`, `food_portions`, `food_source_data`, `import_runs`, `rate_limits`): `revoke all on <table> from anon, authenticated` comes first, then grants. `anon` gets nothing on any of the five tables.

`foods`:

- `authenticated` gets `select` on all columns, including `quality`, `source_ref` and `fetched_at`. RLS, not column grants, limits which rows are visible.
- `authenticated` gets column-scoped `insert` and `update` on exactly these columns: `name`, `brand`, `barcode`, `basis`, `density_g_per_ml`, `kcal`, `protein_g`, `fat_g`, `sat_fat_g`, `carbs_g`, `sugars_g`, `fibre_g`, `salt_g`, `micros`, `food_group`, `deleted_at`. Insert additionally gets `owner_id` and `source`.
- Not granted for write: `id`, `source_ref`, `quality`, `fetched_at`, `search`, `created_at`, and (on update) `owner_id` and `source`.
- `authenticated` is never granted `delete` on `foods` (decision Q10). Removing a custom food sets `deleted_at`.

`food_portions`:

- `authenticated` gets `select` on all columns and `insert`, `update` and `delete` on all columns.
- Decision Q10 is about `foods`: a custom food is removed with `deleted_at` so log entries can keep pointing at it. Portions are child rows with no `deleted_at`. The plan's KEY-36 and KEY-45 tickets (approved 2026-10-07) replace a food's portions by deleting the user's own portions and then inserting the new ones, so `delete` on portions is granted and RLS limits it to own rows.

`food_source_data` and `import_runs`: no privileges for `anon` or `authenticated`. RLS is enabled with no policies.

`rate_limits`: RLS is enabled with no policies. The revoke also covers `service_role`. The function is `security definer`, so `service_role` needs no DML on the table, and the CLI default ACL would otherwise leave it `TRUNCATE`, `REFERENCES` and `TRIGGER`.

`service_role` gets explicit `select`, `insert`, `update` and `delete` on `foods`, `food_portions`, `food_source_data` and `import_runs`. The Supabase CLI default ACL grants the API roles no DML on tables created by a migration, and the privileges are set explicitly so nothing relies on a changing default (the same approach as `0001_init.sql`).

Policies, as predicates (RLS is enabled on all five tables):

- `foods_select`: using `owner_id is null or owner_id = (select auth.uid())`.
- `foods_insert_own`: with check `source = 'user' and owner_id = (select auth.uid())`.
- `foods_update_own`: using and with check `source = 'user' and owner_id = (select auth.uid())`.
- `food_portions_select`: using `owner_id is null or owner_id = (select auth.uid())`.
- `food_portions_write_own`: one `for all` policy (or three, with `using` omitted on insert) whose using and with check are `owner_id = (select auth.uid()) and exists (select 1 from public.foods f where f.id = food_id and f.owner_id = (select auth.uid()) and f.source = 'user')`.

Soft-deleted rows stay selectable through RLS. Filtering on `deleted_at` is done by `search_foods` and the clients, not by policy.

### `food_portions`

| Column       | Definition                                                                                                                                                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `food_id`    | `uuid not null references foods (id) on delete cascade`.                                                                                                                                                                                              |
| `owner_id`   | `uuid references auth.users (id) on delete cascade`, nullable. A denormalised copy of the parent food's `owner_id`, null exactly when the parent is global. Supplied by the writer (the client for user foods, the service role for global portions). |
| `label`      | `text not null`.                                                                                                                                                                                                                                      |
| `grams`      | `numeric`, nullable, `> 0` when present.                                                                                                                                                                                                              |
| `ml`         | `numeric`, nullable, `> 0` when present.                                                                                                                                                                                                              |
| `is_default` | `boolean not null default false`.                                                                                                                                                                                                                     |
| `position`   | `integer not null default 0`.                                                                                                                                                                                                                         |

- `check (num_nonnulls(grams, ml) = 1)`: exactly one of `grams` and `ml` is set.
- A partial unique index on `(food_id) where is_default` allows at most one default portion per food.
- A plain index on `(food_id)`.
- Invariant: a portion's `owner_id` equals its parent food's `owner_id`. The join to `foods` in the `food_portions_write_own` policy is what enforces the equality.

### `food_source_data`

- `food_id uuid primary key references foods (id) on delete cascade`: one row per food.
- `import_run_id uuid references import_runs (id)`, nullable, because OFF raw payloads have no import run.
- `raw jsonb not null`.

### `import_runs`

- `source food_source not null check (source <> 'user')`.
- `label text not null`.
- `file_sha256 text`, nullable.
- `started_at timestamptz not null default now()`.
- `finished_at timestamptz`, nullable.
- `row_count integer`, nullable.

### `foods.quality` key set

| Key                     | Type                    | Origin                  |
| ----------------------- | ----------------------- | ----------------------- |
| `kcal_derived`          | boolean                 | Frozen list             |
| `suspect`               | boolean                 | Frozen list             |
| `fields_missing`        | text array              | Frozen list             |
| `fibre_method`          | `'aoac'` or `'englyst'` | CoFID mapping paragraph |
| `trace_fields`          | text array              | CoFID mapping paragraph |
| `per_serving_converted` | boolean                 | OFF mapping paragraph   |
| `carbs_convention`      | `'eu'` or `'us_total'`  | OFF mapping paragraph   |

The zod schema in `@keylow/core` is the source of truth for this key set and its types.

Semantics:

- Keys are optional. An absent boolean reads as false and an absent array reads as empty, so `'{}'` is the neutral value.
- `carbs_convention` describes the stored `carbs_g`. It is `'eu'` by default, including after a successful conversion from a US label by subtracting fibre. It is `'us_total'` only when the source label was US-style and fibre was missing, so the value could not be converted. In that case `suspect` is also true and `fields_missing` includes `fibre_g`.
- A CoFID "Tr" is a recorded 0 listed in `quality.trace_fields`, not missing data. So "missing is null, never 0" and "Tr to 0" both hold.

### `rate_limits` and `consume_rate_limit()`

New table `public.rate_limits`:

- `bucket text not null`.
- `window_start timestamptz not null`.
- `hits integer not null default 0`.
- `primary key (bucket, window_start)`.
- RLS is enabled with no policies, and all privileges are revoked from `anon`, `authenticated` and `service_role` (see the privileges section).

Bucket names are `off-search:user:<uuid>`, `off-search:global`, `off-product:user:<uuid>` and `off-product:global`. The Edge Function derives the per-user bucket from the verified caller, never from the request body.

New function `public.consume_rate_limit(p_bucket text, p_max integer, p_window_seconds integer)`:

- Returns `table (allowed boolean, retry_after_seconds integer)`.
- `language plpgsql volatile`, `security definer`, with `set search_path = ''`.
- Upsert-increments `hits` for the current window, where `window_start` is the `date_bin` bucket of `now()` for `p_window_seconds`, anchored at the epoch.
- Deletes that bucket's expired windows in the same call.
- Returns `allowed = hits <= p_max`.
- `retry_after_seconds` is the whole seconds left in the current window, rounded up, so it is between 1 and `p_window_seconds` whether the call was allowed or refused.
- `execute` is revoked from `public`, `anon` and `authenticated`, and granted to `service_role` only. A caller able to execute it could burn the global bucket.

Limits are not stored in the database. They live in Edge Function environment variables with defaults in code, so they can be retuned without a migration (decision Q7):

| Environment variable           | Default per minute        |
| ------------------------------ | ------------------------- |
| `OFF_SEARCH_PER_USER_PER_MIN`  | 30 (was 4, Amendment 16)  |
| `OFF_SEARCH_GLOBAL_PER_MIN`    | 120 (was 8, Amendment 16) |
| `OFF_PRODUCT_PER_USER_PER_MIN` | 30                        |
| `OFF_PRODUCT_GLOBAL_PER_MIN`   | 80                        |

### Migration file naming and the schema lane

- New migrations are created with `supabase migration new <snake_name>` from `packages/db` and carry the CLI timestamp prefix (`YYYYMMDDHHMMSS_<snake_name>.sql`). `0001_init.sql` stays as it is. The CLI orders versions as strings, so `0001` sorts before every timestamp.
- Out-of-order rule: if `origin/main` holds a migration with a later timestamp than yours, rename yours to a fresh timestamp before merging, because production `supabase db push` refuses a local migration older than the newest remote one.
- Migrations are applied locally with `supabase migration up --local`, and never by `supabase db reset` on the shared database.
- `packages/db/src/types.gen.ts` is generated from the shared database, so at most one migration-bearing ticket is in flight at a time across M2 and M5. Two branches with unmerged applied migrations would each generate types containing the other's tables, and the CI drift check would fail.

### Seed files

- Seeds live in `supabase/seeds/*.sql` and are loaded through `[db.seed] sql_paths`, after `seed.sql`, in file name order.
- Every seed insert is idempotent, so a seed can be applied to a running database without a reset. Rows with a natural key (`foods`, via `(source, source_ref)`) use `on conflict (source, source_ref) do update`. Rows without one (`import_runs` and `food_portions`) use fixed literal uuids chosen by the seed generator and `on conflict (id) do nothing`. `food_source_data` is keyed by `food_id` and uses `on conflict (food_id) do update`.
- The CoFID subset seed is generated by the import script and committed.
- M5 adds its own numbered seed file.

### Consequences of Amendment 1

Migrations KEY-36, KEY-40 and KEY-41 implement exactly this amendment, and the core zod schemas in KEY-37 mirror it. Any further deviation from the frozen Decision or from this amendment needs an Amendment 2 before the migration that implements it lands.

## Amendment 2 (M3 prerequisites, 2026-10-15)

### Status

Recorded on 2026-10-15 under KEY-153. Implements the five rulings Zee made on 2026-10-15 on KEY-68 (M3 prerequisites). The remaining details are interpretations made for implementation. They are, in full: the plain (non-unique) index on each `portion_id`, the rule for when the snapshot `portion` is set and its shape, the rule that "log again" uses `portion_id` while it is still set, the rule that an optional nutrient key is present only when the source food has a non-null value, and the rules that the drop comparisons are strict `>` and apply only at copy time and that an absent optional input key is never written on update. Zee confirms them by approving the PR that carries this amendment. The frozen Decision text and Amendment 1 are unchanged. This amendment fills in details they leave open and overrides nothing in them. It adds no table or column and needs no migration at M2. M3's diary migration implements the `portion_id` rules below.

### `portion_id` on log entries and recipe ingredients

The frozen Decision lists `portion_id` on `food_log_entries` and `recipe_ingredients` and says nothing about what it references. M3's diary migration declares both columns as nullable:

- `food_log_entries.portion_id uuid references public.food_portions (id) on delete set null`.
- `recipe_ingredients.portion_id uuid references public.food_portions (id) on delete set null`.
- Each table gets a plain index on `portion_id`. Postgres does not index the referencing side of a foreign key, and without the index every portion delete scans the whole table to find the rows to clear.

The reason is the delete-and-reinsert pattern recorded in the "Privileges and RLS" section above (decision Q10, under `food_portions`). Editing a custom food deletes the user's portions and inserts the new ones, so every portion comes back with a new id. An OFF refresh does the same for the shared portions of an OFF food. With `on delete set null`, those deletes clear the link and succeed, and no log row or ingredient row is ever deleted or blocked by them. There is no portion diff-update, which means no matching of old portions to new ones and no remapping of ids.

The snapshot, not the link, is the record. A log entry's and an ingredient's snapshot stores the portion it was logged with in `portion`:

- `portion` is `{ label: string, grams: number }` or `{ label: string, ml: number }`, with the other key absent. That mirrors the `food_portions` check `num_nonnulls(grams, ml) = 1`.
- `portion` is non-null exactly when the entry's `unit` is `'portion'`. It is null for every other unit (g, ml, oz, fl_oz, serving) and for quick entries. This shape and this null rule are interpretations, the rulings do not state them.
- `resolved_grams` and the snapshot's `per100` keep the entry's numbers, so nutrients are rebuilt from the snapshot alone and never from `food_portions`.

The accepted trade-off: after a food edit or an OFF refresh, `portion_id` is null on the affected entries. "Log again" uses the portion `portion_id` points to while it is still set (an interpretation). When it is null, the order of fallbacks is not fixed by this ADR and is M3's call. The options are a label match on `portion.label` from the old snapshot, the food's default portion, or a direct amount.

Implemented by M3's diary migration (the two columns and their indexes) and by M3's `buildFoodSnapshot` (the `portion` shape).

### Log entry `nutrients` key set

A `food_log_entries.nutrients` object holds the five required keys `kcal`, `protein_g`, `fat_g`, `carbs_g` and `fibre_g`, plus `sat_fat_g`, `sugars_g` and `salt_g` when present. It never holds micronutrients. The key set is the one `nutrientsSchema` in `@keylow/core` already defines, and `scaleNutrients` already produces it from a snapshot's `per100`: the five required keys are always written, an optional key is written only when `per100` carries it, and an absent optional key stays absent. Each of the five required keys may be null, because `nutrientsSchema` allows it and `scaleNutrients` keeps a null as null, so `buildFoodSnapshot` and its callers must handle null. An optional key is "present" when the source food records a non-null value for it. It is `buildFoodSnapshot`'s duty to omit a null `sat_fat_g`, `sugars_g` or `salt_g` column from `per100`, because `scaleNutrients` passes a null through as null rather than dropping the key (an interpretation, the rulings do not state it). The view `day_totals` sums these keys per user per day as the frozen Decision says.

The display contract does not change for M2:

- Food detail follows the boards, which show none of saturated fat, sugars, salt or micronutrients.
- A CoFID "Tr" is a recorded 0 listed in `quality.trace_fields` (see the "`foods.quality` key set" section above), so a food detail or log row showing it as 0 g is correct.
- The log row's visual content comes from the M3 diary frames.
- The label saying a value was converted from kilojoules stays off, because no `quality` key records that conversion.

Implemented by M3's `buildFoodSnapshot` and the M3 diary screens. No M2 ticket changes the display.

### `micros` and `food_group` stay raw source data

`foods.micros` and `foods.food_group` hold what the source gave, in the source's own vocabulary (OFF nutriment names and categories, CoFID column names and food groups). Two sources do not share a vocabulary, so the columns have no common meaning yet. Therefore:

- Nothing in v1 reads them. They are not part of a snapshot, a log entry's `nutrients` or any screen.
- They are never copied to a `source = 'user'` food. A user food is created with `micros = '{}'` and a null `food_group`, as `createFood` already does, and the "Copy to your foods" flow does not carry them.
- Any layer that maps source vocabularies to one set of names is post-v1. Until then the columns keep their Amendment 1 definitions and are not dropped.

This matches the build plan, whose line 24 puts `micros` out of v1. The three frozen columns `sat_fat_g`, `sugars_g` and `salt_g` stay stored and are carried by the copy flow, per Zee's ruling. Implemented by KEY-154 (the copy carries neither column).

### Soft delete and `getFood`

Removing a custom food sets its `deleted_at`, as decision Q10 and the "Privileges and RLS" section above already say. This amendment adds only how reads treat a deleted food:

- `getFood` is deliberately unfiltered on `deleted_at`. A log entry or a recipe ingredient that points at a deleted food must still resolve it, which is why Q10 uses a soft delete at all. A caller that has to hide a deleted food reads `deleted_at` from the row it gets back.
- List and lookup reads filter `deleted_at is null`: `search_foods` (in the database), and `getFoodByBarcode` and `listOwnFoods` (in `@keylow/api-client`). This is the existing "Filtering on `deleted_at` is done by `search_foods` and the clients, not by policy" rule, and it stands.
- The API lands now and the screen later. `@keylow/api-client` gains `softDeleteFood` (an update setting `deleted_at`, which the existing column grant already allows) and the `useDeleteFood` hook. The delete UI waits for a board and is not part of the M3 diary brief.

Implemented by KEY-156.

### Copy flow carries saturated fat, sugars and salt

"Copy to your foods" creates a `source = 'user'` food from a shared food. The boards give the form no fields for saturated fat, sugars or salt, so the copy carries them invisibly from the source food into the new food's `sat_fat_g`, `sugars_g` and `salt_g` columns. The `foods` insert grant already covers all three columns, so no migration is needed. The drop rules apply once, at copy time, to the values the user submitted in the form:

- `sat_fat_g` is dropped (written as null) when it is greater than the edited `fat_g`.
- `sugars_g` is dropped (written as null) when it is greater than the edited `carbs_g`.
- `salt_g` has no rule and is carried as it is.
- A carried value that is null stays null.

Updates never clear the three columns. `updateFood` already leaves them untouched, because the editable columns it writes exclude them. The drop rules do not run on update, so a later edit of fat or carbs can leave a stored value above it. That is accepted.

`customFoodInputSchema` in `@keylow/core` gains `sat_fat_g`, `sugars_g` and `salt_g` as optional keys, each a non-negative number and not nullable, like `fibre_g`. A null value on the source food is omitted from the input, never passed as null, so an update can never clear a column. An absent key on create is stored as null. An absent key on update is never written, so the existing value stays (an interpretation of "updates never clear them"). The ordinary create and edit forms do not send these keys, so for them nothing changes.

Implemented by KEY-154 (the schema keys, the drop rules in `@keylow/core` and the carrying in `@keylow/api-client`) and by KEY-155 (the apps' copy flow, which calls the core helper `withCarriedNutrients`, which wraps `carriedNutrients`, where the drop rules are applied).

### Consequences of Amendment 2

M3's diary migration matches the `portion_id` rules above, and its `buildFoodSnapshot` produces the `portion` and `nutrients` shapes above. KEY-154, KEY-155 and KEY-156 implement the rest, and none of them needs a schema change. Any further deviation from the frozen Decision, from Amendment 1 or from this amendment needs an Amendment 3 before the migration or code that implements it lands.

## Amendment 3 (Profiles: terms acceptance, 2026-10-15)

### Status

Recorded on 2026-10-15 under KEY-157. Implements Zee's rulings on KEY-136 (2026-10-14 and 2026-10-15). Sign-up requires ticking acceptance of the Terms and the Privacy Policy, and that acceptance is the explicit consent for health data. It is recorded on the profile in the same step that creates the account. On the Google path the user ticks first and the acceptance is recorded straight after sign-in. An accept-to-continue gate catches any signed-in account without a current acceptance. The remaining details are interpretations made for implementation. They are, in full: the check that pairs the two columns, the rule that a blank version counts as no version, the narrowing of `insert` as well as `update`, the exclusion of `id` and `created_at` from both column lists, the grant of `accept_terms` to `authenticated` only, and the error raised when the caller has no profile row. Zee confirms them by approving the PR that carries this amendment. The frozen Decision text, Amendment 1 and Amendment 2 are unchanged. This amendment adds two columns to `profiles`, which the frozen column list does not name, and narrows two grants that `0001_init.sql` set wide.

### `profiles` columns

| Column              | Definition                                                                                                                             |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `terms_accepted_at` | `timestamptz`, nullable. When the user accepted, taken from the database clock.                                                        |
| `terms_version`     | `text`, nullable. The version of the Terms and Privacy Policy the user accepted. The app's `TERMS_VERSION` constant in `@keylow/core`. |

Both are null until the user accepts. A check, `profiles_terms_acceptance_paired`, requires `(terms_accepted_at is null) = (terms_version is null)`, so a row never carries a version without a time or a time without a version. The database does not know which version is current, so it does not validate the value. Deciding whether a stored version is current is the app's job and is what the accept-to-continue gate does. A stored version is the version the user saw, not a claim that it is the latest.

### Sign-up trigger

`handle_new_user()` keeps everything it did before (insert the `profiles` row for the new `auth.users` row, security definer, empty `search_path`, execute revoked) and now also reads `raw_user_meta_data ->> 'terms_version'`:

- When it is a non-blank string, the new row gets that `terms_version` and `terms_accepted_at = now()`.
- When it is missing, null or blank (empty or only whitespace), both columns stay null.
- The time is always the database's. A `terms_accepted_at` key in the metadata is ignored.

The client sends the version as user metadata in the same call that creates the account (`options.data.terms_version`), so the account and its acceptance are written in one transaction. The trigger fires on insert only, so changing user metadata later does not change the profile. The value is client-supplied, so a client could claim any version string. That is accepted. The record shows what the app said it showed, and the timestamp is the part that cannot be chosen by the client.

### `accept_terms(p_version text)`

`public.accept_terms(p_version text) returns void`, security definer, `search_path = ''`:

- Raises `28000` when there is no signed-in user (`auth.uid()` is null).
- Raises `22023` when `p_version` is null or blank.
- Updates the caller's own row only (`where id = (select auth.uid())`), setting `terms_version = p_version` and `terms_accepted_at = now()`.
- Raises `P0002` when the caller has no `profiles` row, so a user without a profile does not get a silent success.
- Accepting a newer version overwrites both columns. The earlier acceptance is not kept. History of acceptances is out of scope.

Execute is revoked from `public` and `anon` and granted to `authenticated`. `service_role` is not granted it, unlike `search_foods`, because the function acts on the caller and `service_role` has none.

It serves the Google path (record the acceptance straight after sign-in) and the accept-to-continue gate (record a newer version).

### Privileges

`0001_init.sql` granted `authenticated` `insert` and `update` on every column of `profiles`. Both are now explicit column lists, the same approach as `foods` in Amendment 1:

- `insert`: `id`, `sex`, `birth_date`, `height_cm`, `activity`, `weight_unit`, `energy_unit`, `timezone`, `checkin_weekday`, `onboarding_weight_kg`, `onboarding_completed_at`.
- `update`: the same list without `id`.
- Neither list has `terms_accepted_at`, `terms_version` or `created_at`. The terms columns are written only by the trigger and by `accept_terms`, because a client that could write them could record consent it never gave. `created_at` is an audit column the database fills in.
- `id` is not updatable. A row's id is its `auth.users` id and no client changes it. This turns the one existing case where an update to `id` failed on the `profiles_update_own` check into a failure on privileges instead, which is still an error with code `42501`.
- `id` stays insertable and `insert` is narrowed rather than removed. No app code inserts `profiles` rows, because the trigger does. The grant is kept so the `profiles_insert_own` policy still has a statement to guard. A user who deletes their row and inserts it again gets a row with no acceptance, which the accept-to-continue gate then catches.
- `select` and `delete` are unchanged. The four owner-only policies are unchanged.

A column added to `profiles` later is not writable by clients until the migration that adds it grants it.

### Consequences of Amendment 3

The sign-up screens (KEY-159 and KEY-160), the Google path and the accept-to-continue gate (KEY-161 and KEY-162) read and write acceptance only through the `terms_version` metadata key and `accept_terms`. The api-client functions that wrap them are KEY-158. M3's target columns on `profiles` are not part of this amendment. They follow in an Amendment 4 and must add their own column grants on top of the lists above. Any further deviation from the frozen Decision, from Amendment 1, Amendment 2 or this amendment needs an Amendment 4 before the migration or code that implements it lands.

## Amendment 4 (Profiles: manual calorie and macro target, 2026-10-15)

### Status

Recorded on 2026-10-15 under KEY-180. Implements the manual target that KEY-3 scope 4 asks for and the targets brief (brief 14) describes: a calorie and macro target the user types in More, which the diary reads until M6's live `targets` replace it. The calorie range of 800 to 6000 kcal is Zee's confirmed range for the app, from the canvas review on 2026-10-15 (KEY-178: "targets of 800 to 6,000 kcal"). Enforcing that range as a database check, and the checks that each macro is `>= 0` with no upper bound, come from the KEY-180 ticket spec, not from a ruling. The remaining details are interpretations made for implementation. They are, in full: the choice that each target column is independently nullable with no check pairing them, the rule that a null macro column means no bar for that macro alone, the decision that the client writes `targets_updated_at`, the widening of `insert` as well as `update`, and the rule that the diary reads no target from a null `target_kcal`. Zee confirms them by approving the PR that carries this amendment. The frozen Decision text and Amendments 1 to 3 are unchanged. This amendment adds five columns to `profiles`, which the frozen column list does not name, and extends the two column grants that Amendment 3 narrowed.

### `profiles` columns

| Column               | Definition                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `target_kcal`        | `int`, nullable. The daily calorie target. Check `profiles_target_kcal_range`: `target_kcal between 800 and 6000`.       |
| `target_protein_g`   | `numeric`, nullable. The daily protein target in grams. Covered by `profiles_target_macros_nonnegative`.                 |
| `target_carbs_g`     | `numeric`, nullable. The daily carbohydrate target in grams (EU-style). Covered by `profiles_target_macros_nonnegative`. |
| `target_fat_g`       | `numeric`, nullable. The daily fat target in grams. Covered by `profiles_target_macros_nonnegative`.                     |
| `targets_updated_at` | `timestamptz`, nullable. When the user last saved their targets. Null until a target has been saved.                     |

- Null means no target is set. A Postgres check passes on null, so a null column needs no extra rule.
- Two named checks, which KEY-182's pgTAP asserts: `profiles_target_kcal_range` and `profiles_target_macros_nonnegative`. The second is one check, `target_protein_g >= 0 and target_carbs_g >= 0 and target_fat_g >= 0`, and a null column passes it. The macros have no upper bound, and `numeric >= 0` accepts `NaN` and `Infinity`, the same accepted risk as the `foods` nutrient columns.
- The columns are independent. There is no check that pairs them, and no check that the macros add up to `target_kcal`. Brief 14 shows "Macros add up to 2,150 kcal" as information only, computed in the app, as quick add is. A user can therefore hold a calorie target with no macros, or the reverse.
- The diary treats a null `target_kcal` as no calorie target. Its progress bars show the day's total with no bar for that column, and the `diary.no-target` board and its "Set target" banner follow from it. A null macro column does the same for that macro alone. The diary shows a target exactly as the user typed it, with no "(est.)" marker.
- The app, not the database, requires `target_kcal` on the targets screen: the form refuses a blank calorie field. The database allows a row with macros and no calories, so a client other than the app cannot be locked out by a rule only one screen enforces.
- `targets_updated_at` is set by the client to the time of the save. Unlike `terms_accepted_at`, it records nothing a client could gain by forging, so it needs no trigger or function, and the table grants below let the client write it.
- No other table changes. `day_totals` does not read these columns. The diary reads them from the user's own `profiles` row.

### Privileges

Amendment 3 made the `insert` and `update` grants on `profiles` explicit column lists. This amendment adds the five columns above to both, so the lists become:

- `insert`: `id`, `sex`, `birth_date`, `height_cm`, `activity`, `weight_unit`, `energy_unit`, `timezone`, `checkin_weekday`, `onboarding_weight_kg`, `onboarding_completed_at`, `target_kcal`, `target_protein_g`, `target_carbs_g`, `target_fat_g`, `targets_updated_at`.
- `update`: the same list without `id`.
- Amendment 3's exclusions stand: neither list has `terms_accepted_at`, `terms_version` or `created_at`, and `id` is not updatable.
- `select` and `delete` are unchanged, and `select` is table-wide, so the new columns are readable by the owner with no further grant. The four owner-only policies are unchanged, so a user reads and writes only their own targets.

The migration that adds the columns grants them. The rule at the end of Amendment 3's Privileges section still applies to every later `profiles` column.

### Lifetime

The columns are a stopgap. In M6 the adaptive engine writes live rows to `targets`, and once a user has one, the app stops reading these five columns. They are not dropped in v1, so nothing needs a migration to remove them. How M6 treats a user with typed targets and no `targets` row yet is M6's call.

### Consequences of Amendment 4

The diary migration (KEY-182) adds the five columns, their checks and the extended column grants, and matches the lists above. The targets screens on mobile and web, and the diary's progress bars and `no-target` state, read and write them through the owner's `profiles` row. Any further deviation from the frozen Decision, from Amendments 1 to 3 or from this amendment needs an Amendment 5 before the migration or code that implements it lands.

## Amendment 5 (Diary: a timeline by time, no meal slots, 2026-10-15)

### Status

Recorded on 2026-10-15 under KEY-221. Implements Zee's ruling of 2026-10-15 on the M3 diary canvas review (KEY-178, brief 16): the diary is a timeline by time and not a set of meal slots. Food is logged at a time, the user can change that time, and there is no Breakfast, Lunch, Dinner or Snacks. Brief 17 (the hour-by-hour log) builds on it and needs no schema of its own, because a client groups a day's entries by the hour of `logged_at`. The remaining details are interpretations made for implementation. They are, in full: the rule that the database does not check `local_date` against `logged_at`, the rule that a copy keeps the wall-clock time in the profile's time zone, the rule that the `now()` default serves a new entry only when the client sends no time, the rule that times display in the current profile time zone, the `id` tie-break in the ordering, the grants on the time columns, and the handling of daylight saving changes when copying. Zee confirms them by approving the PR that carries this amendment. Unlike Amendments 1 to 4, this amendment changes the frozen Decision text, in one place only, and says so in the "Supersedes" section below and inline on that line. Amendments 1 to 4 are unchanged.

### Supersedes

The frozen `food_log_entries` line in the Decision changes in two ways:

- `meal_slot breakfast|lunch|dinner|snack` is dropped. No column replaces it.
- The index on `(user_id, local_date)` is replaced by an index on `(user_id, local_date, logged_at)`. The indexes on `(user_id, logged_at desc)` and `(user_id, food_id)` stay.

Nothing else on that line changes. The line carries an inline note pointing here, and the rest of the Decision is untouched.

No data is migrated. `food_log_entries` does not exist in any database yet, so M3's diary migration (KEY-181) creates it without `meal_slot` and with the new index. Nothing earlier in this ADR refers to meal slots, so no other text needs a note.

### `food_log_entries` time columns

| Column       | Definition                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `logged_at`  | `timestamptz not null default now()`. The entry's time. The user can edit it. It is the time the food was eaten, not only the time it was saved. |
| `local_date` | `date not null`. The day the entry belongs to, in the time zone of the user's profile (`profiles.timezone`).                                     |

- Adding food stamps the current time. The client sends no `logged_at` then, and the `now()` default applies. The client sends one in two cases: on a past day, where it is the current clock time on that day, and when the user adds at an hour (the hour's "+"), where it is that hour, for example 12:00. Future times on today are allowed (an interpretation).
- When the user edits `logged_at`, the client recomputes `local_date` from the new value, so an entry moved across midnight moves to the other day. The two always change together.
- The database does not check that `local_date` agrees with `logged_at`. The agreement depends on the profile's time zone, which the user can change, and a stored entry keeps the day it was logged on. This is an interpretation.
- Quick entries (`item_type = 'quick'`) have a `logged_at` like any other entry.
- The clock time and the hour the diary shows use the current `profiles.timezone`. There is no `tz` column on a log entry in v1. After the user changes time zone, an old entry's shown hour can shift, and can even fall outside its stored `local_date`. That is the accepted consequence (an interpretation).
- `day_totals` and `day_logs` group by `local_date` and never by `logged_at`, so a day's totals do not move when a time zone changes.

### Ordering and index

The diary lists a day by `logged_at`, then `created_at` (the audit column from Amendment 1), then `id`. Entries logged at the same time therefore appear in the order they were saved. Rows saved in one statement share a `created_at`, because it is the transaction time, so the order among them falls to `id`, which is a random uuid: stable from one read to the next, but otherwise arbitrary. The index is on `(user_id, local_date, logged_at)`, which serves the day query. `created_at` and `id` are only the tie-breaks and are not in the index. The `id` tie-break is an interpretation.

### Copy yesterday

Copy yesterday copies a whole day. There is no copy of a single meal. The same rule serves the web week view's "Copy to today", which copies a past day whole.

- Each copied entry keeps its clock time on the target day. The clock time is the wall-clock time in the profile's time zone, and `local_date` is the target day (an interpretation).
- A copy goes after anything already logged at the same time, because it is saved later and so has a later `created_at`. Copies from one statement share a `created_at`, so their order among themselves follows the tie-break above.
- A copied wall-clock time that falls in a daylight saving gap or overlap on the target day takes the platform's standard (compatible) resolution (an interpretation).

### Privileges

M3's diary migration (KEY-181) sets the full column grants for `food_log_entries`. This amendment fixes only the time columns among them, in the style of Amendment 3:

- `logged_at` and `local_date` are in both the `insert` and the `update` column lists, because the client sets them on insert and rewrites both when the user edits an entry's time.
- `created_at` is in neither list, as an audit column the database fills in. `id` is in neither list either.

### Consequences of Amendment 5

M3's diary migration (KEY-181) creates `food_log_entries` with the time columns and index above and without `meal_slot`. KEY-183 (merged in #119) already takes `loggedAt` and `localDate` in place of a slot and drops the slot schema. KEY-184 is the one follow-on: it drops the slot helper and adds time formatting and copying a whole day, and it matches this amendment. Any further deviation from the frozen Decision, from Amendments 1 to 4 or from this amendment needs an Amendment 6 before the migration or code that implements it lands.

## Amendment 6 (Food search: ranking, index use, lean rows, and database hardening, 2026-10-15)

### Status

Recorded on 2026-10-15 under KEY-64, KEY-59 and KEY-70. Implements Zee's ruling on the plausibility bounds for a food typed in by a person (KEY-70): at most 900 kcal and at most 100 g of each of protein, fat, carbohydrate, fibre, sugars and salt per 100 g or 100 ml, and saturated fat no more than fat. The remaining details are interpretations made for implementation. They are, in full:

- the way the ranking is fixed (a cap on the trigram term, not a change to the matching), the first word bonus and its three sizes, and the tie-break order of fewer commas, then shorter, then name, then id;
- that `search_foods` keeps its weights and that the score is rounded to four decimal places;
- the security definer helper `search_food_candidate_ids`, its `rows 50` estimate, its being an RPC the API roles can call, and the `service_role` clause in its visibility filter;
- the lean column list of `search_foods`, including `fibre_g` and `quality` although no list draws them yet;
- the four default portion columns and the rule that the join sits in the invoker function;
- the 200 character limit as a check constraint that counts characters, and the cut of Open Food Facts names to fit it;
- the exact set of privileges revoked from `service_role`;
- that the plausibility bounds are an input rule and not a row rule;
- the wording of the "too large" form sentence, and that a saturated fat issue is shown in the form's summary because the form has no saturated fat field.

Zee confirms them by approving the PR that carries this amendment. The frozen Decision text and Amendments 1 to 5 are unchanged. This amendment changes the return type of `search_foods` (from Amendment 1), adds one function, one check constraint and a narrowing of grants, and corrects two statements of Amendment 1 by restating them below.

### Supersedes

- Amendment 1's `search_foods` return shape ("every column of `foods` except `search`, then `score`") is replaced by the lean shape below. The ranking in the header of migration `20261007020200_search_foods.sql` is replaced by the ranking below, and its note that the gin indexes are not used under row level security (KEY-59) no longer holds. The migrations themselves are immutable and are not edited.
- Two statements in Amendment 1 are wrong, and the text above is left as it was written:
  - Amendment 1, "Privileges and RLS", says the Supabase CLI default ACL grants the API roles no DML on tables created by a migration. The live database showed the opposite: `service_role` held every table privilege, `TRUNCATE`, `REFERENCES` and `TRIGGER` included, which is why only `rate_limits` revoked them. The privileges are now narrowed as set out in "Privileges" below.
  - Amendment 1, "`foods.quality` key set", says `carbs_convention` is `'eu'` by default. In the code the key is left absent unless a US label was seen (`resolveCarbs` in `offRules.ts`): absent means no US-specific handling happened, `'eu'` means a US label was converted by subtracting fibre, and `'us_total'` means a US label could not be converted because fibre was missing.

### Ranking

`search_foods` still scores a food as `ts_rank_cd` plus the trigram weight times `word_similarity`, plus the own food boost of 0.3 and the CoFID boost of 0.1, with those weights unchanged. Three things change:

- The word being typed is a prefix, not a word. `word_similarity` scores a whole word higher than a longer word that starts with it (the closing trigram of "chick" is in "chick peas" and not in "chicken"), so "chick" returned chick peas before every chicken. The trigram term is now capped at what a food would score if every word matched and the last one only began with the query. The cap is computed from the query alone. Spelling variants stay below the cap and keep their order.
- A name that begins with the word being typed is the better match. The first word of the name (the first run of letters and digits) earns a bonus against the query's last word, or only word: 0.2 when the two are the same word, 0.15 when they are the same by English stem ("onions" for "onion"), and 0.1 when the first word only starts with the query's word. Exact beats prefix, and both beat a match deeper in the name. This is KEY-64's own suggestion, "weight a match on the first word of the name". Without it, the cap alone left finished words tied and let the simplest name win, and "stew" lost "Stew, beef, homemade" to "Damsons, stewed". Measured on the full CoFID import, for each distinct first word (about 650 of them), the best rank of a food whose first word is exactly that word, against the ranking before this amendment: 135 better, the rest the same, none worse.
- Equal scores are ordered by fewer commas in the name, then shorter name, then name, then id. This replaces the earlier name, then id. The score is rounded to four decimal places so floating point noise cannot hide a tie. `@keylow/api-client` keeps the order the function returns, and no longer sorts again by score and name, so the same order reaches both apps.

The weights, with the first word bonuses, stay in the `weights` CTE of the function. The tsquery is built as before: the last word gets `:*`, every other word is a stemmed exact match, and no part of the query is parsed as tsquery syntax. On the CoFID data "chick" now returns foods named Chicken in its first three results. "chicken breast" still puts "Chicken breast/steak, coated, baked" first, because it is the only tied row with two commas and the others have three or more. That is accepted: it is a reasonable first result for that query.

### Index use for an authenticated caller

Under row level security the planner refuses an index condition whose operator is not leakproof, and neither `@@` on a `tsvector` nor `%>` from pg_trgm is, so `foods_search_idx` and `foods_name_trgm_idx` were never used by a signed-in caller. The fix is a function, not a policy change.

`public.search_food_candidate_ids(search_phrase text, search_tsquery tsquery) returns setof uuid` is `security definer`, with `search_path = ''` and `row_security = off`. It returns the ids of live foods that match the tsquery or are word-similar to the phrase, so the planner can use both gin indexes. Its visibility filter mirrors `foods_select`: `owner_id is null or owner_id = auth.uid()`, with `deleted_at is null` added because search never returns a soft deleted food. It also lets the service role through, since the service role bypasses row level security everywhere else and `search_foods` has always shown it every live food. It tells the service role apart by `current_setting('role')`, which PostgREST and `set role` establish and a function cannot change. If `foods_select` changes, the filter changes with it.

`search_foods` stays `security invoker` and reads the candidate rows again under the caller's row level security, so row level security still has the last word: a wrong id from the helper can only be dropped, never leak a row. Execute on the helper is revoked from `public` and `anon` and granted to `authenticated` and `service_role`. As a `public` function it is also an RPC, which returns only ids the caller could already see. Its row estimate is 50, because the default of 1,000 made the planner read the whole of `foods` in the outer query. Measured with `auto_explain` as an authenticated user for "chicken breast" on 2,893 foods: a bitmap `OR` of both gin indexes in the helper, then a `foods_pkey` lookup per candidate, in 6 to 7 ms and with no sequential scan.

### Lean search rows

`search_foods(q text, lim integer default 25)` now returns, in this order: `id`, `source`, `name`, `brand`, `basis`, `kcal`, `protein_g`, `fat_g`, `carbs_g`, `fibre_g`, `quality`, `default_portion_id`, `default_portion_label`, `default_portion_grams`, `default_portion_ml`, `score`. It no longer returns `source_ref`, `owner_id`, `barcode`, `density_g_per_ml`, `sat_fat_g`, `sugars_g`, `salt_g`, `micros`, `food_group`, `fetched_at`, `deleted_at` or `created_at`. A full food is read by id with `getFood`, which is unchanged. The reason is size: a row with `micros` averaged 2.3 KB on CoFID, and 25 rows of "chicken" came to about 90 KB. `fibre_g` and `quality` are kept although no result list draws them yet, for the review flag and the carbs convention.

The default portion is the food's `food_portions` row with `is_default`, of which there is at most one (the unique index from Amendment 1). All four `default_portion_*` columns are null when the food has none, and `default_portion_grams` and `_ml` are mutually exclusive. The join is a left join in the invoker function, never in the definer helper, so `food_portions_select` applies and another user's portion cannot appear in a row.

### `foods.name` length

`foods` gets the check `foods_name_length_check`: `char_length(name) <= 200`, the same cap as `name` in `@keylow/core`. It counts characters, not bytes. The longest name in the seed and the full CoFID import is 91 characters, so no existing data is touched. The cap is the one `customFoodInputSchema` in `@keylow/core` already applies to a name typed by a person (the source of the number 200), and the check closes the gap that a direct API insert skipped it. It applies to Open Food Facts writes as well, so the OFF normaliser in core (`pickName`, through `capFoodName`) cuts a name to at most 200 characters before it is written: the name is trimmed, then cut at the last space at or before the 200th character, so no word is split, and any spaces or commas left at the cut are dropped. A name with no space in its first 200 characters is cut at 200, backing up one if that would split a character written as a surrogate pair. A name with nothing left after the cut, such as one made only of commas, is passed over like a missing name, and the normaliser tries the other name. A name of 200 characters or fewer is untouched.

### Privileges

`service_role` loses `TRUNCATE`, `REFERENCES` and `TRIGGER` on `foods`, `food_portions`, `food_source_data` and `import_runs`, and keeps `SELECT`, `INSERT`, `UPDATE` and `DELETE`. That is what `rate_limits` already does, and what the import scripts need. pgTAP asserts the exact privilege set per table.

### Plausibility bounds on typed input

A food a person types in or copies has plausible limits per 100 g or 100 ml: energy at most 900 kcal, each of protein, fat, carbohydrate, fibre, sugars and salt at most 100 g, and saturated fat no more than fat. They live in `customFoodInputSchema` in `@keylow/core`, through `MAX_KCAL_PER_100` and `MAX_GRAMS_PER_100` and the `kcalPer100InputSchema` and `gramsPer100InputSchema` in `nutrients.ts`. The saturated fat rule is a refinement whose issue sits on `sat_fat_g`.

These are an input rule, not a row rule. They do not apply to `foodRowSchema`, `nutrientAmountSchema`, the diary entry and day total schemas, or the Open Food Facts and CoFID reads. A day's energy is far above 900, a source records what it records, and a bad source value is flagged by `quality` and not rejected, so a bound on a read would make one bad product throw on a barcode lookup. The form maps a nutrient over its limit to a new "too large" sentence on that field ("Energy cannot be more than 900 kcal per 100 g or 100 ml"). The form has no saturated fat, sugars or salt field, so an issue on those keys shows in the form's summary.

One consequence is recorded, with the CoFID figures measured on the full import of 2,885 foods: energy peaks at exactly 900, so no CoFID food fails the energy bound. Five CoFID foods have carbohydrate above 100 g per 100 g (brown sugar 101.3, Demerara 104.5, icing 104.9, white 105 and peppermints 102.7), because CoFID states sugars as monosaccharide equivalents. Copying one of them asks the user to lower the carbohydrate, which is the accepted cost of the bound. One CoFID food (bananas, weighed with skin) has saturated fat of 0.03 against fat of 0, which a copy already drops under Amendment 2's rule, so it never reaches the new refinement.

### Consequences of Amendment 6

The migration `20261015180000_search_foods_ranking_and_index_use.sql` creates the helper, the check and the revokes, and replaces `search_foods`. `@keylow/api-client` parses the lean row as `FoodSearchHit` and no longer expects a whole food from the search. `getFood` and `listFoodPortions` are unchanged. Any further deviation from the frozen Decision, from Amendments 1 to 5 or from this amendment needs an Amendment 7 before the migration or code that implements it lands.

## Amendment 7 (Open Food Facts store: one transaction, 2026-10-15)

### Status

Recorded on 2026-10-15 under KEY-60. It replaces the three separate writes the `off-product` Edge Function made to store an Open Food Facts product with one database function that does them in one transaction. The details are interpretations made for implementation. They are, in full:

- that the function takes and returns JSON, and the three argument names `p_food`, `p_portions` and `p_raw`;
- that the database, not the caller, sets `fetched_at`, and from the statement clock (`clock_timestamp()`), not the transaction start;
- that the writers of one barcode are serialised by the row lock of the food upsert, with no advisory lock, and that the portions are replaced by delete and insert and not by a diff;
- that a payload which is not an object, is not an `off` food, has an owner, has no `source_ref` or has more than one default portion is refused with `22023` before anything is written, and that every other bad value is left to the table's own check;
- that an empty portions array is valid and clears the food's portions, and a null one is refused (superseded by Amendment 17: an empty array, or one with no default, is refused too);
- that `execute` is held by `service_role` alone;
- that the stale-refresh claim stays in the Edge Function.

Zee confirms them by approving the PR that carries this amendment. The frozen Decision text and Amendments 1 to 6 are unchanged. This amendment adds one function and no table, column or policy.

### Why

PostgREST has no transaction between calls, so the three writes (upsert the food, delete and insert its global portions, upsert its raw data) had three failures that code in the Edge Function could only soften:

- Simultaneous first lookups of one barcode raced on the portions insert and collided on `food_portions_one_default_per_food_idx` (`23505`). The function treated that error as "another writer won" and re-read.
- A reader could see a fresh food with no portions between the delete and the insert of a refresh.
- A portions insert that failed after the delete left the food without portions until its next refresh, which is 90 days away.

### `store_off_product(p_food jsonb, p_portions jsonb, p_raw jsonb) returns jsonb`

`security definer`, `set search_path = ''` and `set row_security = off`, with every name schema-qualified, as `search_food_candidate_ids` is. Row security is off so that a policy can never silently hide the row being updated: the function sees it or fails. In one transaction it:

1. Upserts the food on `(source, source_ref)`. The columns and the conflict rule are the ones the Edge Function used: on a conflict every sent column is updated, and `id`, `created_at` and `deleted_at` are left alone. `source` is `'off'`, `owner_id` is null, and `fetched_at` is the database clock.
2. Upserts `food_source_data` (`import_run_id` null, `raw` replaced).
3. Deletes the food's portions and inserts the sent ones as global rows (`owner_id` null), in the order sent, with `position` the index in the array.

`p_food` holds the columns the OFF normaliser fills plus `source` and `source_ref`. Keys the function does not know, including `id`, `fetched_at`, `deleted_at` and `created_at`, are ignored, so a caller cannot set them. Each value is read with its column's type. `p_portions` is an array of `{ label, grams, ml, is_default }`. `p_raw` is the product as OFF sent it.

It returns `{ food, portions }`: the stored food with every column except the generated `search`, and the stored portions in order. That is the body of the `off-product` response, which the Edge Function parses with `offProductResponseSchema`, so one round trip stores a product and reads it back. When callers race for one barcode, each answers with what its own call stored, and the last writer replaces the portions, so a losing caller's response can carry portion ids that no longer exist. The old code had the same gap. It is accepted for a personal app, where concurrent first lookups of one barcode are rare.

### Input checks

Before any write, `22023` (`invalid_parameter_value`) with a message that says what is wrong, for: a food, raw product or portions list of the wrong JSON type (a null counts as the wrong type); a `source` other than `off`; a non-null `owner_id`; a missing or blank `source_ref`; and more than one portion with `is_default` true. The last is checked up front so the caller gets a clear error and not the unique violation. Everything else is left to the tables: a portion with both `grams` and `ml`, or an amount of zero or less, fails the table's check (`23514`), a missing `name`, `basis`, `micros` or `quality` fails `not null` (`23502`), and the whole call rolls back. `jsonb_populate_record` applies no column defaults, so `micros` and `quality` do not fall back to `{}`; the Edge Function always sends both.

### Concurrency

Two calls for one barcode are serialised by the row lock that the food upsert takes, and no advisory lock is used. `insert ... on conflict do update` on `(source, source_ref)` inserts the row or locks the existing one until the transaction ends. A second writer waits at that statement for the first to commit, then updates the row, and only then deletes and inserts the portions, in a statement of its own that sees what the first committed. So a writer never inserts a default portion beside another writer's, no `23505` can come back, both calls succeed and the last to commit wins, with its food columns, portions and raw data all from one writer. Two writers take their locks in one order (the food, its raw data, its portions), so they cannot deadlock.

An advisory lock on a hash of `source_ref` was the alternative. It would also serialise the writers, but it takes a lock on a made up key that nothing else respects, it needs a hash of text with a chance of a collision between two barcodes, and it adds a statement that does nothing the upsert's lock does not already do. The cost of the chosen design is a constraint on the code: the food upsert must stay the first write of the function. A comment in the migration says so, and the integration test `test/integration/database/store-off-product.test.ts` fails when it does not hold. That test runs eight simultaneous calls on separate connections, for a first store and for a refresh, and it fails against a variant that does not lock the existing row.

Replacing the portions by delete and insert and not by a diff means the portion rows get new ids on every refresh. Amendment 2 already accepts this for an OFF refresh: nothing references a global portion by id that must survive it, because `portion_id` on a log entry is `on delete set null` and the entry keeps its own snapshot. A diff would keep the ids, at the price of matching portions by label, and OFF gives a product at most one portion, so it was not worth it.

### Privileges

`execute` is revoked from `public`, `anon` and `authenticated` and granted to `service_role` alone. It is not an RPC for a signed-in user: it writes the shared catalogue, which only the Edge Function does, with the service role key. pgTAP asserts the exact set of roles that can execute it, and that an `authenticated` and an `anon` call fail with `42501`.

### The stale-refresh claim stays in the Edge Function

`claimRefresh` moves `fetched_at` forward with a compare-and-set before a refresh so that one request in a burst refreshes. It happens before the OFF call, when there is nothing to store yet, and it is a decision about whether to call OFF at all. Moving it into `store_off_product` would put the decision after the call it exists to avoid. It is unchanged.

### Consequences of Amendment 7

The migration `20261015190000_store_off_product.sql` creates the function and its grants. The `off-product` Edge Function calls it through `.rpc` and no longer treats `23505` as a lost race or re-reads the cache after a store: a failed store is an error (500 `internal_error`), and nothing is half written. `packages/db/src/types.gen.ts` gains `store_off_product`. Any further deviation from the frozen Decision, from Amendments 1 to 6 or from this amendment needs an Amendment 8 before the migration or code that implements it lands.

## Amendment 8 (Recipes, 2026-10-16)

### Status

Recorded on 2026-10-16 under KEY-282. Implements Zee's rulings of 2026-10-16 on KEY-4 (the recipes brief). Creating or editing a recipe covers adding the foods and writing the instructions. The instructions are ordered text steps, stored on the recipe as an ordered list, `instructions text[]`, and the frozen `notes` column is dropped. Those are rulings. The recipe log entry is the part the M3 handoff asked to be decided here. The remaining details are interpretations made for implementation. They are, in full:

- the numbers in "The numbers" below (name, servings, yield, step, ingredient and ingredient amount bounds), and that a blank step is refused by the database and dropped by the editors.
- that a recipe may be stored with no instructions and with no ingredients, although the editors require at least one ingredient.
- that `recipes.computed` is `not null` with no default, the shape of the cache, and what a recipe with no ingredients computes to.
- that `recipe_ingredients` has no `update` grant, because ingredients are replaced as a whole, and that the database has no list of units.
- the name `save_recipe`, its argument names and JSON shapes, that keys it does not know are ignored and `position` is assigned from the array index, the error codes `22023` and `P0002`, that `execute` is held by `authenticated` alone, and that the database always chooses a new recipe's id.
- the content of the recipe snapshot, its two units (`serving` and `g`), that its `effectiveGrams` is above 0, that a recipe is logged from its `computed` cache, and that neither `SNAPSHOT_VERSION` nor `NUTRITION_ENGINE_VERSION` moves.
- the `no action` rule on `food_log_entries.recipe_id`, the partial index, the change to the insert policy, and the fallback to a deferred constraint if the account deletion proof fails.
- that `service_role` gets no privileges on the two new tables.
- that recipe name search is an `ilike` through PostgREST with no new function.
- the export and account deletion contract recorded for M7.

Zee confirms them by approving the PR that carries this amendment. Amendments 1 to 7 are unchanged. The frozen Decision text is unchanged except for one inline note on the `recipes` line, which "Supersedes" explains. This amendment drops one column that the frozen `recipes` line names and adds one it does not, adds one function, one foreign key and one snapshot kind, and changes one policy. It adds no table, because the frozen Decision already names both. Amendment 1's `id` and `created_at` columns apply to both tables, as they do to every new table.

### Supersedes

The frozen `recipes` line in the Decision changes in one way:

- `notes` is dropped. `instructions text[]` takes its place (see "Instructions").

Nothing else on that line or on the `recipe_ingredients` line changes. The `recipes` line carries an inline note pointing here, and the rest of the Decision is untouched.

The reason is the same shape as Amendment 5's for `meal_slot`, with a replacement. `notes` was a placeholder for free text on a recipe. Zee's ruling asks for ordered steps, and a second free text field beside them would give the editor two places for one purpose, so a user would put the method in one or the other and the screens would have to decide which to show. Nothing writes `notes`, because no `recipes` table exists in any database yet (no migration creates it, and the diary migration says as much for `recipe_id`). So no data is migrated and nothing needs a migration to remove the column. If a note on a recipe is wanted later, it is a new column and a later amendment. Nothing earlier in this ADR refers to the `notes` column of `recipes`, so no other text needs a note.

### The numbers

Every bound this amendment sets for recipes is in this table, so that core and the migration use the same ones.

| What                        | Rule                                                  |
| --------------------------- | ----------------------------------------------------- |
| Recipe name                 | Not blank, at most 200 characters.                    |
| Servings                    | Greater than 0, at most 1,000. Fractions are allowed. |
| Yield (`yield_grams`)       | Null, or greater than 0 and at most 100,000.          |
| Instruction steps           | At most 50 steps in a recipe.                         |
| One step                    | Not null, not blank, at most 1,000 characters.        |
| Ingredients                 | At most 100 in a recipe.                              |
| Ingredient `quantity`       | Greater than 0.                                       |
| Ingredient `resolved_grams` | Greater than 0, at most 100,000.                      |

- Lengths count characters, not bytes, as `foods_name_length_check` does in Amendment 6. The 200 for a name is that check's number, so a recipe name and a food name read alike.
- Blank means empty or only whitespace. The editors trim a name and every step before saving and drop blank steps (KEY-285). The database does not trim. It refuses blank text and text over the length, so a client other than the app cannot store what the app would never send.
- The ingredient count has a maximum and no minimum in the database. A recipe with no ingredients can be stored, because a client must not be locked out by a rule only the editors enforce (the argument of Amendment 4), and the editors require at least one.
- Unlike the bounds in Amendment 6, these are row rules and not only input rules. Amendment 6 left a bound off the stored food because a source records what it records. A recipe row is only ever typed by its owner, so there is no source to be tolerant of, and a bound on the row stops a direct API write from skipping it.
- The sizes are generous for a home recipe and keep the longest possible row (50 steps of 1,000 characters and 100 ingredient snapshots) well under a megabyte.
- Core exports each number as a constant from `@keylow/core/recipes` (KEY-284) and the migration (KEY-283) writes the same numbers into its checks and into `save_recipe`. If they ever differ, this table wins.

### Instructions

Answer: `recipes.instructions text[] not null default '{}'`. Step order is array order, so the first element is step 1. The whole list is replaced when a recipe is saved, so adding, editing, deleting and moving a step are all the same write: the editors build the new list (KEY-285) and `save_recipe` stores it. There is no per-step id, because M4 has no timers and no link from a step to an ingredient (Zee's ruling), so nothing refers to a single step. A recipe may have no steps, because the ruling asks that the editor can hold instructions and does not make them required.

A step is a line of text that is not null, not blank and at most 1,000 characters, and a recipe has at most 50 (see "The numbers"). A blank step is not stored. The editors drop blank steps when saving, and the database refuses one rather than dropping it, in the spirit of Amendment 7: a function that repaired its input would hide a client bug. A `check` cannot hold a subquery, so how the per-step checks are written (for example through an immutable helper function) is the migration's call. The bounds are the contract.

Why not a `recipe_steps` table. A table was considered and rejected for M4. It would need its own `owner_id`, its own policies and grants, a rewrite of the positions on every reorder (with a unique position that a naive move would collide with), and its own cascade and export handling, all for a feature that never addresses a single row. Why not a `jsonb` array. It has no advantage over `text[]`: it holds anything, so every element needs a type check, and a `text[]` already arrives and leaves PostgREST as a plain array of strings. If steps later gain timers or links to ingredients, they move to a table in a later amendment, and the move is a one-off read of the array.

Implemented by KEY-283 (the column and its checks), KEY-284 (the shape and the bounds as constants) and KEY-285 (the step operations and `normaliseSteps`).

### `recipes`

| Column         | Definition                                                                                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `owner_id`     | `uuid not null default auth.uid() references auth.users (id) on delete cascade`. The RLS with-check rejects any value but the caller's.                                               |
| `name`         | `text not null`, not blank, at most 200 characters.                                                                                                                                   |
| `servings`     | `numeric not null`, greater than 0 and at most 1,000. Fractional servings are allowed: a batch that makes 2.5 servings is a normal thing to say, and the maths divides by it as by 4. |
| `yield_grams`  | `numeric`, nullable. Null means no measured cooked weight. When present, greater than 0 and at most 100,000.                                                                          |
| `instructions` | `text[] not null default '{}'`, as in "Instructions".                                                                                                                                 |
| `computed`     | `jsonb not null`, with a check that it is an object. No default: a recipe is always saved with its cache. The shape is in "The `computed` cache".                                     |
| `is_archived`  | `boolean not null default false`.                                                                                                                                                     |

- Indexes: a plain `(owner_id, name)`, which serves the library (the caller's recipes in name order) and gives the cascade from `auth.users` an index on the referencing column, for the reason Amendment 2 gives for `portion_id`. The trigram index is in "Name search".
- A recipe is archived, never deleted. `is_archived` is set and cleared by a plain column update. An archived recipe stays readable, keeps its ingredients and stays referenced by the log entries that point at it. Row level security does not filter it. The library does, as the clients filter `deleted_at` on foods (Amendment 1).
- The library lists the caller's recipes by name, then `id`. Amendment 1 says no table has `updated_at`, so there is no "recently edited" order. If the approved M4 boards (KEY-292) ask for one, that is a later amendment that adds the column, not a silent addition.
- `owner_id` references `auth.users` with `on delete cascade`, so deleting the account deletes the recipes, and through them the ingredients.

Implemented by KEY-283.

### `recipe_ingredients`

| Column           | Definition                                                                                                                                                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `recipe_id`      | `uuid not null references public.recipes (id) on delete cascade`. The frozen line names it.                                                                                                                                                     |
| `owner_id`       | `uuid not null default auth.uid() references auth.users (id) on delete cascade`. A denormalised copy of the recipe's `owner_id` for RLS, as `food_portions` has. The policy requires that it is the caller and that the recipe is the caller's. |
| `position`       | `integer not null`, at least 0. Unique with `recipe_id`.                                                                                                                                                                                        |
| `food_id`        | `uuid not null references public.foods (id)`, with no cascade.                                                                                                                                                                                  |
| `quantity`       | `numeric not null`, greater than 0.                                                                                                                                                                                                             |
| `unit`           | `text not null`. The unit is one of core's `quantityUnitSchema` (`g`, `ml`, `oz`, `fl_oz`, `portion`). Core validates it, as for log entries, and the database has no list of its own.                                                          |
| `portion_id`     | `uuid references public.food_portions (id) on delete set null`, with a plain index, exactly as Amendment 2 specifies for this table. Set only for the `portion` unit and only for a portion that is a table row. A spoon has `portion_id` null. |
| `resolved_grams` | `numeric not null`, greater than 0 and at most 100,000.                                                                                                                                                                                         |
| `snapshot`       | `jsonb not null`, with a check that it is an object.                                                                                                                                                                                            |

- `snapshot` is a `FoodSnapshot` exactly as `foodSnapshotSchema` in core defines it: kind `food`, `ref` the id of the food, built by `buildFoodSnapshot`. The ingredient therefore freezes the food's `per100`, its basis, the portion it was added with and the density that `densityForLogging` froze (the food's own, else the estimate for its group, else the density of its serving label such as "1 tbsp (15 g)"). A spoon ingredient has `portion_id` null and the snapshot portion `{ label, ml }`, as a log entry has. The snapshot's `quantity`, `unit`, `portion` and `resolvedGrams` repeat the columns, and core builds both from the same snapshot, as `foodEntryFields` does for entries. Amendment 2's `portion` rules apply unchanged.
- The freeze is the second invariant of the recipes brief. A later edit of the food, an Open Food Facts refresh or a retune of the density table never changes a stored ingredient. The only path by which a changed food reaches a recipe is "Refresh ingredients" (KEY-287 builds the new rows and the diff, KEY-290 saves them), which replaces the ingredients through `save_recipe` like any other edit.
- `food_id` has no cascade, the rule of `food_log_entries.food_id`. A custom food is soft deleted (Amendment 2, "Soft delete and `getFood`"), so an ingredient still resolves it. A plain index on `food_id` keeps the foreign key check from scanning the table when a user's foods go with their account, the reason Amendment 2 gives for `portion_id`.
- `position` is unique within a recipe through `unique (recipe_id, position)`. `save_recipe` assigns it from the index in the array, starting at 0, so a caller can neither repeat nor skip one. That index also serves reading a recipe's ingredients in order and the cascade from `recipes`.
- Ingredients are replaced as a whole on every save: the recipe's rows are deleted and the sent rows inserted. Their `id` is new each time, so nothing may reference an ingredient's id.
- A recipe has at most 100 ingredients (see "The numbers").

Implemented by KEY-283 (the table), KEY-284 (the shape and `buildRecipeIngredient`) and KEY-287 (the refresh).

### Saving a recipe is one transaction

Answer: a `security invoker` function, `public.save_recipe(p_recipe_id uuid, p_recipe jsonb, p_ingredients jsonb) returns uuid`. It creates the recipe when `p_recipe_id` is null and otherwise replaces the name, servings, yield, instructions, cache and ingredients of the caller's recipe, all or nothing.

Why a function. PostgREST has no transaction between calls, and a save writes the recipe row, replaces the ingredients and writes the cache. As separate requests each step has a failure that code in the client can only soften. An ingredient insert that fails after the delete leaves the recipe with no ingredients under a cache that describes the old ones. A reader between the calls sees half a recipe. Two devices saving at once can interleave and end with one device's ingredients under the other's cache. Amendment 7 made the same argument for the Open Food Facts store. The fallback, separate writes with a partial-write error as `copyDay` has (`CopyDayPartialWriteError`), is rejected. A half-copied day is still a set of valid entries. A recipe with half its ingredients is wrong data that its own cache contradicts, and the user would see a total that is not the sum of what is listed.

The function:

- is `language plpgsql volatile`, `security invoker`, with `set search_path = ''` and every name schema-qualified. It does not turn row level security off, so every policy in "Privileges and row level security" applies to its writes. The caller can only touch their own recipe, can only name foods and portions they can see, and a failed policy or constraint rolls back the whole call.
- takes `p_recipe` as an object with the keys `name`, `servings`, `yield_grams`, `instructions` (an array of strings) and `computed` (an object), and `p_ingredients` as an array of objects with the keys `food_id`, `quantity`, `unit`, `portion_id`, `resolved_grams` and `snapshot`, in the order they are to be listed. Keys the function does not know, among them `id`, `owner_id`, `is_archived`, `created_at`, `recipe_id` and `position`, are ignored, so a caller cannot set them. `is_archived` is neither read nor changed: a new recipe starts live and archiving stays a plain column update.
- refuses with `22023` (`invalid_parameter_value`), before anything is written: a `p_recipe` that is not an object, a `p_ingredients` that is not an array (a null counts as the wrong type), an ingredient that is not an object, a `computed` that is not an object, a name, a servings value or a yield outside "The numbers", an `instructions` that is not an array of strings, more than 50 steps or a null, blank or over-long step, and more than 100 ingredients. Each message states the rule and quotes no value, for example "a recipe has at most 50 steps".
- creates when `p_recipe_id` is null. The owner is the caller (the column default) and the database chooses the id, which is returned. A client never picks the id of a new recipe, so an id cannot be used to probe whether another user's recipe exists.
- updates when `p_recipe_id` is given. The update of the recipe row is the first write, with the caller's row level security. If it matches no row, because the recipe does not exist or is not the caller's (row level security makes the two look the same), the function raises `P0002` (`no_data_found`) and nothing else is written.
- then deletes the recipe's ingredients, inserts the sent ones with `position` the index in the array, and returns the recipe's id.
- is serialised per recipe by the row lock that first update takes. A second save of the same recipe waits, then replaces what the first wrote, and the last to commit wins. There is no optimistic concurrency, as for custom foods. As in Amendment 7, a constraint on the code follows: the update of the recipe row must stay the first write of the function.

`execute` is revoked from `public`, `anon` and `service_role` and granted to `authenticated` alone, as Amendment 3 does for `accept_terms`: the function acts on the caller and `service_role` has none.

Archive and unarchive stay plain column updates on `is_archived`. Duplicate is a client-side copy saved through the same function with a null `p_recipe_id`: the copy carries the stored ingredient snapshots as they are (frozen values stay frozen, and only a refresh moves them), the servings, the yield, the steps and the cache, and takes a name from the caller because the wording of "copy" is screen copy.

A table check that fails still puts the failing row in the detail of the Postgres error, and no function can remove that. The function checks everything a person types before it writes (the list above), so a step, a name or a figure does not reach a table check. A malformed ingredient row can, but core builds those rows, so only a hand-made call gets that far. The rule that no recipe value reaches a log is held at the client: an error from a recipe read or write carries the action and the code only (see "Health data").

Implemented by KEY-283 (the function and its pgTAP), KEY-289 (the repo calls it, and nothing else writes a recipe and its ingredients) and KEY-290 (the refresh saves through it).

### The `computed` cache

Answer: `recipes.computed` is written by the client with the recipe, computed by core `computeRecipe` at write time (the build plan's rule is that anything with a branch lives in core), in the same transaction as the ingredient change through `save_recipe`, so from the app it is never stale. The api-client repo computes it from the ingredients it is given and never accepts a cache from a caller (KEY-289). The database does not recompute or verify it. A hand-made call can store any cache for its own recipe. That is accepted, as it is for `nutrients` on a log entry: it is the owner's own data, and a log entry freezes its own copy of the figures it uses.

Its shape is a JSON object with these keys, named as the keys of a snapshot are:

| Key              | Value                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------ |
| `total`          | The nutrients of the whole recipe, in the `nutrientsSchema` key set.                                         |
| `perServing`     | `total` divided by `servings`.                                                                               |
| `per100g`        | `total` divided by `effectiveGrams`, times 100.                                                              |
| `totalGrams`     | The raw total: the sum of the ingredients' `resolved_grams`.                                                 |
| `effectiveGrams` | `yield_grams` when it is set, otherwise `totalGrams`.                                                        |
| `engineVersion`  | `NUTRITION_ENGINE_VERSION` at the time of the write. It is the version of the maths, as it is on a snapshot. |

- An ingredient's numbers come from `nutrientsOfSnapshot` of its own snapshot, so the cache is rebuilt from stored snapshots and never from a live food.
- Nothing is rounded. Only the screens round.
- The five required nutrient keys are always written, null when unknown. `sat_fat_g`, `sugars_g` and `salt_g` are written only when the sum has a value (Amendment 2's rule for an optional key).
- The null rule is the `day_totals` rule (KEY-182) and core `sumEntries`. A null nutrient on an ingredient is skipped in the sum, and a total is null only when every ingredient leaves it null. This is not `sumNutrients`, which makes the whole sum unknown when any term is. Consequently a total over ingredients that only partly record a nutrient is a floor for it, not an exact figure, as a day's total is. `perServing` and `per100g` keep a null as null.
- A recipe with no ingredients computes to: `totalGrams` 0, `effectiveGrams` the yield or 0, and `total`, `perServing` and `per100g` with every required key null. `per100g` is also null whenever `effectiveGrams` is 0, so the maths never divides by 0 and never produces `NaN` or `Infinity`. The database stores such a recipe. It cannot be logged, because a recipe snapshot needs an `effectiveGrams` above 0.
- The worked example is the chicken, rice and oil golden: 500 g chicken, 200 g dry rice and 20 g oil total 1496.8 kcal and 720 g raw. With a yield of 1,100 g and 4 servings, that is 374.2 kcal per serving and 136.0727 kcal per 100 g. With no yield, `effectiveGrams` is 720 and 275 g comes to 571.694 kcal (1496.8 × 275 / 720, corrected by Zee on 2026-10-16 from 571.8).

Implemented by KEY-284 (the shape, `computeRecipe` and the golden) and KEY-289 (the write).

### The recipe log entry snapshot

Answer: a new snapshot kind, `recipe`, at `v` 1, for `item_type = 'recipe'`. It freezes these fields, and only these:

| Field            | Value                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `v`              | `SNAPSHOT_VERSION`, which is 1.                                                                                                 |
| `kind`           | `recipe`.                                                                                                                       |
| `ref`            | The id of the recipe the snapshot was taken from.                                                                               |
| `name`           | The recipe's name.                                                                                                              |
| `servings`       | The recipe's servings.                                                                                                          |
| `yieldGrams`     | The recipe's yield, or null when it had none.                                                                                   |
| `effectiveGrams` | The recipe's `effectiveGrams`, greater than 0.                                                                                  |
| `total`          | The recipe's total nutrients, in the `nutrientsSchema` key set. One serving is therefore exactly `total` divided by `servings`. |
| `quantity`       | The amount logged, 0 or more.                                                                                                   |
| `unit`           | `serving` or `g`.                                                                                                               |
| `resolvedGrams`  | The grams the amount comes to.                                                                                                  |
| `engineVersion`  | `NUTRITION_ENGINE_VERSION` at the time of logging, as on a food snapshot.                                                       |

- There is no `portion` and no `density`. A recipe has neither: its grams are cooked weight.
- The entry freezes the totals and not the recipe. It does not freeze the ingredient list, the ingredients' own figures, the instructions, `totalGrams`, `perServing` or `per100g`. The entry only needs the nutrients, the rest is either derivable from `total` or none of the diary's business, and leaving the ingredients and steps out keeps a user's cooking habits out of the diary row.
- The entry's totals are read from the recipe's `computed` cache, which the user saw when they chose the amount. What the screen showed is what is logged, and logging needs one row and not the ingredients.
- Logging is by serving (unit `serving`, the quantity a number of servings) or by grams of cooked weight (unit `g`, `resolvedGrams` = the grams). These are the only two ways in M4. By serving, `resolvedGrams` is (quantity × `effectiveGrams`) / `servings`. The entry's `nutrients` are computed per nutrient key as (`total` × quantity) / `servings` for a serving and (`total` × grams) / `effectiveGrams` for grams, with nothing rounded. The evaluation order is part of the contract, because floating point makes the two orders differ in the last digits and the immutability contract promises bit-for-bit equality: core's one function evaluates in exactly that order, and the golden fixtures are generated with it. The `nutrients` carry the five required keys, plus `sat_fat_g`, `sugars_g` and `salt_g` when `total` has them, and never micronutrients (Amendment 2).
- The `nutrients` are rebuildable from the snapshot alone, bit for bit, as a food entry's are: no recipe row is read, and changing an entry's quantity or unit recomputes from its own snapshot and never from the live recipe. That is the immutability contract. One function in core builds, recomputes and previews, so the screen's number and the stored number agree to the digit.
- The entry row has `item_type = 'recipe'`, `recipe_id` the recipe's id, and `food_id` and `portion_id` null. The `food_log_entries_item_type_ids` check on main already requires exactly this for a recipe (`recipe_id is not null and food_id is null`). The columns `quantity`, `unit` and `resolved_grams` repeat the snapshot, as they do for a food.
- Editing the recipe later changes nothing about an entry already logged, and neither does archiving it. The entry keeps its frozen name and figures. Recipes are not deleted, so there is no case where a recipe vanishes.

`SNAPSHOT_VERSION` does not move. The `quick` kind was added at version 1 without a bump, so a new kind at version 1 is the precedent. `v` describes the shape of one kind, existing version 1 snapshots parse exactly as before, and no existing shape changes. `NUTRITION_ENGINE_VERSION` stays 1 for the same reason: the maths from a snapshot to its nutrients is unchanged for the kinds that exist, and the recipe snapshot records the same constant. `packages/core/test/fixtures/diary/goldenV1Snapshots.json` is untouched, and a PR that carries any change to it is wrong. A new golden fixture file for recipe snapshots is added instead (KEY-286 names it `goldenRecipeV1Snapshots.json`, beside the old one), with a test that rebuilds each entry's `nutrients` from its stored snapshot.

The unit is a separate two value enum of the recipe snapshot. `quantityUnitSchema` for foods stays as it is, with no `serving` in it (its comment says recipe servings are resolved elsewhere). Amendment 2 lists `serving` among the units that leave a food's `portion` null, which the code never carries, and this amendment does not edit that sentence.

Reads must learn the kind before any client writes it. Today core's `logEntryInsertSchema` is a union of food and quick, the api-client's `logEntrySchema` is built from it, the diary read does not select `recipe_id`, and the apps treat any entry that is not a food as a quick add. A recipe entry in a day would fail that day's parse. So core adds the kind (KEY-286) without widening what the api-client reads, the write hook (KEY-291) is exported and unused, and no client writes a recipe entry in any build whose diary cannot read one. The read support lands with the first diary screen slice, after the M4 canvas (KEY-292) is approved.

Implemented by KEY-286 (the schema, the entry builder, the recompute, the preview and the new golden file) and KEY-291 (the write).

### `food_log_entries.recipe_id`: foreign key, index and on-delete rule

Today `recipe_id` is a plain nullable uuid with no foreign key, and the diary migration says the M4 migration adds the constraint and the index when it creates `recipes`. Answer:

- `foreign key (recipe_id) references public.recipes (id)` with the default `no action` rule.
- A partial index on `food_log_entries (recipe_id) where recipe_id is not null`. Most rows are foods, so most rows have no recipe, and Postgres does not index the referencing side of a foreign key. The foreign key check does a lookup on `recipe_id = $1`, which this index serves.
- Nothing writes `recipe_id` today, so the count of rows with a non-null value should be 0. The migration checks the count before adding the constraint and reports it in its PR, because a non-zero count would make the constraint fail the deploy.
- `recipe_id` stays insert only: it is in the insert grant and not in the update grant, as on main. An entry never changes its recipe.

Why `no action`, with the others set aside:

- `on delete cascade` would delete diary history if a recipe row were ever removed. A log entry is a frozen record that must outlive its recipe, so removing a recipe must never take entries with it.
- `on delete set null` would turn a recipe entry into a row with no recipe, which `food_log_entries_item_type_ids` refuses. The delete would fail on that check, with a confusing error, and the rule would only pretend to clear the link.
- Nothing in the app deletes a recipe. Recipes are archived, and there is no `delete` grant (see "Privileges and row level security"). So the rule matters only for two things: a stray manual delete, which should be refused, and account deletion, which has to succeed.
- `restrict` is the same refusal for a stray delete, and cannot be deferred. It is not chosen because it is no safer than the default and gives the migration no way to defer the check if it ever has to.
- `no action` is the default, refuses a delete of a referenced recipe, and is the one rule that can be made `deferrable` without changing the foreign key's meaning. It was checked on PostgreSQL 17.6 in a model of this schema (users, recipes and entries, with the cascades in either order): deleting a user with a recipe and an entry on it succeeded under `no action`, under `deferrable initially deferred` and under `restrict`. Postgres queues every foreign key check and runs it after the cascade actions, which is why account deletion works. The pgTAP proof below confirms it on the real tables.

The model is not the real schema, so the migration proves it again on the real tables. The proof is a pgTAP assertion in KEY-283, in `packages/db/supabase/tests/recipes_rls.test.sql`: deleting an auth user who has recipes, ingredients and recipe log entries succeeds and leaves none of them. A throwaway user is used, in the style of the cascade check in `food_provenance_rls.test.sql`, and that user also has a custom food that one of their entries references, because the same question exists today for `food_log_entries.food_id` and a user's own foods. No test on main covers that case: the cascade check there deletes a user with foods and no entries. On main the entries' `user_id` cascade is created before `recipes` exists, so the proof exercises the entries-first order and is a regression guard. `deferrable initially deferred` stays a pre-authorised fallback only, not the rule: if the proof fails for `recipe_id`, the migration declares the foreign key that way, which moves the check to the end of the transaction, when every cascade has run. Nothing else in this section changes, and the PR says so. If it fails for `food_id`, that is reported and fixed on its own ticket and not folded into the recipes migration.

The insert policy gains a term. A foreign key is checked without row level security, so on its own it would let a user log against another user's recipe id. With `no action`, that entry would also block the other user's account deletion, because their cascade could not remove an entry owned by someone else, and a success against a failure would tell anyone whether a given id exists. This is the reason Amendment 2 and the diary migration give for `food_id` and `portion_id`. `food_log_entries_insert_own` therefore adds `recipe_id is null or exists (select 1 from public.recipes r where r.id = food_log_entries.recipe_id)`, to the terms it has. The subquery runs as the caller under the owner-only `recipes` policy, so only the caller's own recipes pass, and an id that does not exist fails the same way as one that is not theirs. The policy does not look at `is_archived`: archiving is a library filter and not a ban on logging. The update policy is unchanged because `recipe_id` is not updatable. A policy cannot be extended in place, so the migration replaces its expression with the existing terms plus this one.

Implemented by KEY-283.

### Privileges and row level security

Baseline, in the style of the diary migration: `revoke all` on both tables from `anon`, `authenticated` and `service_role`, then explicit column grants to `authenticated`. `anon` gets nothing. `service_role` gets nothing either, because nothing server side reads or writes recipes yet (M7's export decides what it needs, and grants it then). RLS is enabled on both tables.

`recipes`:

- `select` on all columns.
- `insert` on `owner_id`, `name`, `servings`, `yield_grams`, `instructions` and `computed`. `is_archived` is not insertable, so a new recipe starts live.
- `update` on `name`, `servings`, `yield_grams`, `instructions`, `computed` and `is_archived`. An update never changes `owner_id`, `id` or `created_at`.
- No `delete`. A recipe is archived, never deleted. Account deletion cascades regardless of grants, because a foreign key action does not run as the caller.

`recipe_ingredients`:

- `select` on all columns.
- `insert` on `recipe_id`, `owner_id`, `position`, `food_id`, `quantity`, `unit`, `portion_id`, `resolved_grams` and `snapshot`.
- `delete`, because ingredients are replaced as a whole.
- No `update`. A stored ingredient is never edited in place, so its frozen snapshot cannot be rewritten by a stray update. A refresh or an edit replaces the rows through `save_recipe`.

Policies, as predicates, all for `authenticated` and all using `(select auth.uid())`:

- `recipes_select_own`: using `owner_id = (select auth.uid())`.
- `recipes_insert_own`: with check `owner_id = (select auth.uid())`.
- `recipes_update_own`: using and with check `owner_id = (select auth.uid())`.
- `recipe_ingredients_select_own`: using `owner_id = (select auth.uid())`.
- `recipe_ingredients_insert_own`: with check `owner_id = (select auth.uid())`, and the recipe is the caller's (`exists (select 1 from public.recipes r where r.id = recipe_ingredients.recipe_id and r.owner_id = (select auth.uid()))`), and the food is visible to the caller (`exists (select 1 from public.foods f where f.id = recipe_ingredients.food_id)`), and the portion, when set, is visible to the caller (`portion_id is null or exists (select 1 from public.food_portions p where p.id = recipe_ingredients.portion_id)`). The `exists` subqueries run under the `foods`, `food_portions` and `recipes` policies, so only global rows and the caller's own pass, and an id that does not exist fails the same way as one that is not theirs. Without them a foreign key, which is checked without row level security, would let a user build a recipe on another user's private food, and the ingredient would then block that user's account deletion.
- `recipe_ingredients_delete_own`: using `owner_id = (select auth.uid())`.

There is no `delete` policy on `recipes`, because there is no grant. `save_recipe` is `security invoker`, so every predicate above applies to it. A column added later is not writable by clients until a migration grants it, the rule of Amendments 3 and 4.

Implemented by KEY-283, with pgTAP asserting every policy and the exact privilege set per table.

### Name search

Answer: a `gin (name extensions.gin_trgm_ops)` index on `recipes.name` (`pg_trgm` lives in the `extensions` schema and `foods` already uses it), and a case-insensitive `ilike` over the caller's own rows through PostgREST, with `%`, `_` and the escape character escaped by the client so that they match literally. There is no new search function and no RPC, so the api-client does not invent one. The table is per user and small, and row level security already scopes it to the caller.

The trigram index is not guaranteed to be used by a signed-in caller. Amendment 6 found that under row level security the planner refuses an index condition whose operator is not leakproof, and `ilike` may fall under the same restriction. That is not measured here and does not matter at this size, because the `(owner_id, name)` index narrows the read to the caller's own recipes before the pattern is applied. If a measured need ever appears, the answer is Amendment 6's helper pattern, in a later amendment.

Implemented by KEY-283 (the index) and KEY-288 (the query and the escaping).

### Health data

A recipe reveals dietary habits. Recipe and ingredient values and step text never appear in a log, an error report or an analytics event. Only ids and counts do. That covers a recipe's name, its ingredients, their amounts, the steps and every nutrient figure. The rule binds the code we write. PostgreSQL's own error log, and so the Supabase logs, can hold a failing row in the DETAIL of a check constraint violation ("Failing row contains ..."), which no client can prevent. That is why `save_recipe` checks every typed field before any write and refuses with value-free messages. The rule has three parts:

- `save_recipe` raises no `notice` or `warning` that quotes a value, and its own errors state the rule and not the value (see its section).
- No client code reads, logs or reports the message or detail of a database error from a recipe read or write. An error carries the action and the code only, which is how `targets.ts` builds its errors and what KEY-273 proposes as the shared helper (KEY-288 and KEY-289).
- Core's thrown errors state the rule and not the value (KEY-284 to KEY-287).

### Export and account deletion

There is no data export and no in-app account deletion today. Verified on main on 2026-10-16: the Privacy Policy and the Terms in `packages/core/src/copy/legal.ts` say that both are done by email for now and that the in-app versions "are on the way". The build lives in M7 (KEY-7, Settings: "export my data" and "delete account"). M4 builds neither screen. This amendment records the contract M7 will use:

- Export includes the user's recipes, ingredients and instructions: every column of their `recipes` rows (including `instructions` and `computed`) and of their `recipe_ingredients` rows in `position` order (including `snapshot`), together with their log entries and the recipe snapshots in them. The `service_role` grant that an export path needs is M7's to add.
- Account deletion works through the `on delete cascade` foreign keys from `auth.users`: `recipes.owner_id`, `recipe_ingredients.owner_id` and `recipe_ingredients.recipe_id` on the new tables, and `food_log_entries.user_id` on the diary. It needs no code, and it is the case the pgTAP proof in "`food_log_entries.recipe_id`" covers.
- The Privacy Policy already lists "Your custom foods and recipes", so no policy copy changes.

Implemented by KEY-283 (the cascades and their proof). The screens are KEY-7's.

### Sub-recipes

Sub-recipes (a recipe used as an ingredient) stay deferred, as the frozen `recipe_ingredients` line says, and belong to Housekeeping. Nothing in the schema anticipates them: `food_id` stays `not null`, and there is no second foreign key column on an ingredient.

### Implemented by

- KEY-283, the migration: `recipes` and `recipe_ingredients` with their checks and indexes, the trigram index, the foreign key and partial index on `food_log_entries.recipe_id`, the extended insert policy, the grants and policies, `save_recipe`, pgTAP (every policy, the exact privileges, the bounds, the atomic save and the account deletion proof) and the regenerated `packages/db/src/types.gen.ts`.
- KEY-284, core shapes and maths: the recipe, ingredient row and `computed` shapes, the numbers in "The numbers" as exported constants, `buildRecipeIngredient`, `computeRecipe` and the golden (with 571.694).
- KEY-285, core editor rules: the step operations, `normaliseSteps` and `validateRecipeDraft`, using those constants.
- KEY-286, core recipe log entry: the recipe snapshot and entry schemas, the builder, the recompute, the amount start and preview, and the new golden fixture file. `goldenV1Snapshots.json` is untouched.
- KEY-287, core refresh: the new ingredient rows from the current foods and the before and after diff.
- KEY-288, api-client reads: the library list in name order, one recipe with its ingredients and steps, and the name search without a function.
- KEY-289, api-client writes: create, edit, archive and duplicate through `save_recipe`, with the cache computed by `computeRecipe`.
- KEY-290, api-client refresh: preview and apply, saved through `save_recipe`.
- KEY-291, api-client log a serving: the write path only, unused by a screen until the diary reads recipe entries.
- KEY-7 (M7), outside this amendment: the export and delete account screens.

Any further deviation from the frozen Decision, from Amendments 1 to 7 or from this amendment needs an Amendment 9 before the migration or code that implements it lands.

## Amendment 9 (Weigh-ins and trend, 2026-10-18)

### Status

Recorded on 2026-10-18 under KEY-358. Implements Zee's rulings on KEY-5 (the M5 brief, weight and trend). The rulings are these:

- Of 2026-10-14, in the Build Plan: the health data rules recorded under "Health data" below.
- Of 2026-10-15: terms acceptance is not in any row level security policy, because Zee cancelled KEY-233 and left consent with the app gates.
- Of 2026-10-17: M5 builds Health Connect only, with no Apple support until Zee says otherwise. No M5 change is expected to alter the native fingerprint, so every M5 piece goes out over the air. The weight chart offers 1 week, 30 days, 90 days and 1 year (7, 30, 90 and 365 days).
- Of 2026-10-18: the Health import does not wait for KEY-278 (mobile error reporting with health data scrubbed).

The remaining details are interpretations made for implementation. They are, in full:

- the columns, types and checks of `weigh_ins`, among them `numeric(6,3)` for the weight, no default on `measured_at` and `source`, and the name `weigh_in_source` for the enum.
- the plain unique constraint that replaces the partial key, and the two reasons given for it.
- the check that pairs `external_id` with `source`, and that `import` may have either.
- the rules for `tz` and `local_date`, among them that an import uses the profile zone and that an edit of the time recomputes both.
- the note rule.
- that an imported weigh-in cannot be edited and that the api-client, and not the database, enforces it, and that soft-deleted rows are kept for good.
- the column grants and the three policies, and that `service_role` gets nothing.
- the two indexes.
- the trend output shape, the rule that gives a list row its status, and when the trend is settling.
- that the import anchor lives on the device in `expo-secure-store`, its key and value, the 7 day overlap, the 365 day first read, and when the anchor moves.
- that the 30 day Health Connect history limit is accepted and the history permission is not added.
- the accepted limits of import.
- the export and account deletion contract recorded for M7.
- the health data rules for weigh-ins.

Zee confirms them by approving the PR that carries this amendment. Amendments 1 to 8 are unchanged. The frozen Decision text is unchanged except for one inline note on the `weigh_ins` line, which "Supersedes" explains. This amendment replaces one key on the frozen `weigh_ins` line, adds one enum and fills in the columns the line names. It adds no table, because the frozen Decision already names `weigh_ins`. Amendment 1's `id` and `created_at` columns apply to it, as they do to every new table.

### Supersedes

The frozen `weigh_ins` line in the Decision changes in one way:

- `unique (user_id, source, external_id) where not null` becomes a plain `unique (user_id, source, external_id)` constraint. It is not partial, and it covers soft-deleted rows.

Nothing else on that line changes. The line carries an inline note pointing here, and the rest of the Decision is untouched. See "The import key outlives a delete" for the reasons.

No data is migrated. `weigh_ins` does not exist in any database yet (no migration creates it), so M5's migration (KEY-360) creates it with the plain constraint.

### The numbers

Every figure this amendment sets for weigh-ins is in this table, so that the migration and core use the same ones.

| What                                          | Rule                                                                                               | Core constant (KEY-361)              |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Weight (`weight_kg`)                          | `numeric(6,3)`, from 20 to 400 inclusive. Three decimals is one gram.                              | `WEIGH_IN_MIN_KG`, `WEIGH_IN_MAX_KG` |
| Weight typed and shown                        | One decimal. Core limits manual entry to one decimal. The column does not.                         |                                      |
| Weight stored                                 | The column rounds to 3 decimals, half away from zero, and the check applies to the rounded value.  |                                      |
| Note                                          | Null, or 1 to 200 characters.                                                                      | `WEIGH_IN_NOTE_MAX_CHARS`            |
| Health sample id (`external_id`)              | When present, 1 to 200 characters.                                                                 |                                      |
| Import overlap                                | Each import re-reads from 7 days before the anchor.                                                | `HEALTH_IMPORT_OVERLAP_DAYS`         |
| First import                                  | As far back as Health Connect allows, up to 365 days (the longest chart range).                    |                                      |
| Health Connect history without the permission | The 30 days before the date the read permission was first granted. A platform fact, not a choice.  |                                      |
| Chart ranges                                  | 7, 30, 90 and 365 days, in that order.                                                             | `WEIGHT_RANGES`                      |
| Settling                                      | Fewer than 7 accepted readings (days) on the last trend point.                                     | `TREND_SETTLED_OBS`                  |
| Gap that starts a new trend segment           | More than 30 days between readings. This is the engine parameter `maxGapDays`, which KEY-359 owns. |                                      |

- Lengths count characters, not bytes, as `foods_name_length_check` does in Amendment 6.
- The constants are named as KEY-361 names them. Core exports each one and the migration (KEY-360) writes the same numbers into its checks. If they ever differ, this table wins.
- Kilograms are the only stored unit. Pounds are display only (the Build Plan's rule for units).

### `weigh_ins`

| Column        | Definition                                                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | `uuid primary key default gen_random_uuid()` (Amendment 1).                                                                                  |
| `user_id`     | `uuid not null default auth.uid() references auth.users (id) on delete cascade`. The RLS with-check rejects any value but the caller's.      |
| `measured_at` | `timestamptz not null`, with no default. The instant of the reading. The client always sends it, because `local_date` and `tz` depend on it. |
| `local_date`  | `date not null`. See "`local_date` and `tz`".                                                                                                |
| `tz`          | `text not null`. See "`local_date` and `tz`". The database does not validate it.                                                             |
| `weight_kg`   | `numeric(6,3) not null`, with a check that it is from 20 to 400 inclusive (`weight_kg between 20 and 400`).                                  |
| `source`      | `public.weigh_in_source not null`, with no default.                                                                                          |
| `external_id` | `text`, nullable, with the pairing check in "`source` and `external_id`".                                                                    |
| `note`        | `text`, nullable, with the check in "Note".                                                                                                  |
| `deleted_at`  | `timestamptz`, nullable. Null means live.                                                                                                    |
| `created_at`  | `timestamptz not null default now()` (Amendment 1).                                                                                          |

- Rounding. The column rounds what it is given to 3 decimals, half away from zero, and the check of 20 to 400 applies to the rounded value. So 19.9996 is stored as 20.000 and passes, and 19.9994 is stored as 19.999 and fails. A value of 1000 or more cannot be stored in `numeric(6,3)` and fails with "numeric field overflow" (SQLSTATE 22003) before the check runs. Core's Health sample mapper and manual-entry builder round to 3 decimals before sending, so the client and the column agree on what is stored.
- Precision. Three decimals keeps a smart scale's reading to the gram, so the trend sees what the scale reported. The screens show one decimal, and a manual entry is limited to one decimal by core (the entry sheet's rule, "Up to one decimal place"), not by the column.
- Several weigh-ins on one date are allowed, and nothing in the table limits them. The trend takes the median of a date's readings.
- `user_id` references `auth.users` with `on delete cascade`, so deleting the account deletes its weigh-ins, soft-deleted rows included.
- The names of the constraints are the migration's call. The rules are the contract.

Implemented by KEY-360.

### `source` and `external_id`

Answer: an enum `public.weigh_in_source ('manual', 'healthkit', 'health_connect', 'import')`. The four values are the frozen ones, in the style of Amendment 1's enums.

- M5 writes only `manual` and `health_connect`.
- There is no Apple support in M5 (Zee, 2026-10-17). `healthkit` stays in the enum so that a later HealthKit implementation needs no migration, but nothing writes it and no code reads it specially. The `HealthProvider` adapter stays, so HealthKit can be added later without rework.
- `import` is for a future file import. M5 does not build one.

`external_id` pairs with `source` in one check on the table:

- a `manual` row has a null `external_id`.
- a `healthkit` or `health_connect` row has an `external_id`, the Health sample id, of 1 to 200 characters.
- an `import` row may have either, and when it has one, it is 1 to 200 characters.

A `check` passes when its expression is null, and `char_length(null)` is null. Each branch that requires an id therefore spells out `external_id is not null and char_length(external_id) between 1 and 200`, and does not rely on the length test alone. The database does not trim `external_id`. It is a machine id and the client stores it as the platform gave it. Core's Health sample mapper returns null, and so skips the sample, for a sample id outside 1 to 200 characters, so one bad sample cannot fail a whole batch.

Implemented by KEY-360 (the enum and the check), KEY-361 (the mapper that sets both) and KEY-363 (the adapter that supplies the sample id).

### `local_date` and `tz`

Answer:

- `tz` is the IANA zone of the user's profile (`profiles.timezone`) at the moment the row is written.
- `local_date` is the calendar date of `measured_at` in that zone. The client computes it with core `toLocalDate`.
- `local_date` is never recomputed when the profile zone changes later. A stored weigh-in keeps its day, which is the precedent of Amendment 5 for a log entry. The difference from a log entry is that the weigh-in also stores the zone it used, so the day can be explained.
- An import uses the profile zone, not the zone offset of the Health sample. An offset is not a zone, and it is not safe across clock changes: the same offset belongs to many zones, and a zone's offset changes whenever its clocks change.
- When the user edits the time of a manual weigh-in, the client recomputes `local_date` and `tz` from the new `measured_at` and the profile zone at that moment, so the three change together as they do for a log entry's `logged_at` in Amendment 5. An edit of the value or the note touches none of them.
- The database does not check that `measured_at`, `local_date` and `tz` agree. The agreement depends on a zone the user can change, and a stored row keeps the day it was written on, as in Amendment 5.

The trend, the list and the chart ranges all group and filter by `local_date`, never by `measured_at`, so a day's weight does not move when a zone changes.

Implemented by KEY-361 (`buildManualWeighIn` and the Health sample mapper, which call `toLocalDate`) and KEY-362 (the edit).

### Note

Answer: `note` is optional. The client trims it and stores a blank note as null. When present it is 1 to 200 characters, enforced by a check on the column (`note is null or char_length(note) between 1 and 200`). The database does not trim, so a hand-made call can store a note of spaces. That is accepted: it is the owner's own data, and the screens treat a blank note as none.

A note is health data. It never appears in a log, an error report or an analytics event (see "Health data").

Implemented by KEY-360 (the check) and KEY-361 (`validateNote`).

### The import key outlives a delete

Answer: the frozen key becomes a plain constraint, `unique (user_id, source, external_id)`. It is not a partial index, and it covers every row, soft-deleted ones included. Postgres treats nulls as distinct in a unique constraint, so a plain constraint behaves exactly as the partial one did for manual rows, which all have a null `external_id`.

Why, in two parts:

1. A deleted import must never come back. Import re-reads an overlap window every time (see "Where the import anchor lives"), so a sample the user deleted is read again at the next import. If the key forgot the row when it was soft-deleted, the import would insert it a second time. With the key covering soft-deleted rows, the import skips it like any other duplicate. This is also what the weigh-in sheet tells the user: deleting an imported reading removes it from Ki-Lo only, and it "won't come back on the next import".
2. A partial index cannot serve the bulk import. `ON CONFLICT (user_id, source, external_id)` can infer a partial unique index only when the statement repeats the index predicate, and PostgREST's `on_conflict` takes column names only, so there is no way to repeat it. The import would fail with error 42P10. A plain constraint is inferred from the column list alone.

Part 2 was checked before it was written, on 2026-10-18, in one throwaway `psql` session against the local database (PostgreSQL 17.6, `docker exec -i supabase_db_keylow psql -U postgres -v ON_ERROR_STOP=1`, with `\set VERBOSITY verbose` so that the error shows its SQLSTATE). It used temporary tables only, which vanish when the session ends, so nothing real was created, altered or dropped. `p` has a partial unique index and `q` a plain constraint:

```sql
\set VERBOSITY verbose
create temp table p (a uuid, b text, c text);
create unique index on p (a, b, c) where c is not null;
create temp table q (a uuid, b text, c text, unique (a, b, c));
```

| Table                     | Statement                                                | Result                                                                                            |
| ------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `q`, plain constraint     | `insert ... on conflict (a, b, c) do nothing`, a new key | `INSERT 0 1`                                                                                      |
| `q`                       | the same statement with the same key                     | `INSERT 0 0`, and `q` still holds one row                                                         |
| `q`                       | the same statement twice with `c` null                   | `INSERT 0 1` both times, and `q` holds three rows, so null keys are distinct                      |
| `p`, partial unique index | `insert ... on conflict (a, b, c) do nothing`, a new key | `ERROR: 42P10: there is no unique or exclusion constraint matching the ON CONFLICT specification` |

So `p` raises 42P10 and `q` does not. With `on_error_stop` set, the session ended at that error, which is why `p` was run last.

Consequences:

- The import is one bulk insert that ignores duplicates (`on conflict (user_id, source, external_id) do nothing`, which PostgREST sends for an upsert with `ignoreDuplicates`). It needs no `update` grant on `source` or `external_id`.
- A soft-deleted row is kept for good, because it holds the key. See "Edit and delete rules".
- A user who deletes an imported reading and wants it back has no screen for that in M5. Clearing `deleted_at` restores a row, and nothing in M5 does it.

Implemented by KEY-360 (the constraint and its pgTAP) and KEY-362 (the bulk import and its proofs that a deleted import does not come back).

### Edit and delete rules

Answer:

- A manual weigh-in can be edited (value, time, note) and deleted.
- An imported weigh-in cannot be edited, only deleted. The weigh-in sheet says so ("Imported readings can only be deleted here."), and it shows a delete button and no save button for an imported reading.
- Delete is a soft delete: `deleted_at` is set. There is no `delete` grant and no hard delete.
- Clearing `deleted_at` restores a row. Nothing in M5 uses that.
- Soft-deleted rows are kept for good. They keep every column. A soft-deleted weigh-in therefore keeps its value and note until account deletion, because the row holds the import key. This matches the Privacy Policy, which keeps information until the account is deleted. Account deletion removes them through the `auth.users` cascade.

The database does not enforce the edit rule, because column grants cannot tell one row from another, and a trigger is more than the rule is worth. The api-client enforces it: it updates only rows with `source = 'manual'` (`.eq("source", "manual")`), and an update that matches no row is an error that holds no value. A soft delete applies to a row of any source, because `deleted_at` is in the update grant for every row. A hand-made call can therefore edit an imported row of its own. That is accepted, for the reason Amendment 8 gives for `computed`: it is the owner's own data, and the import key makes the next import skip the row regardless.

Implemented by KEY-362 (the repo functions and the hooks).

### Privileges and row level security

In the style of Amendment 8: `revoke all` on the table from `anon`, `authenticated` and `service_role`, then explicit column grants to `authenticated`. RLS is enabled.

- `select` on all columns.
- `insert` on `user_id`, `measured_at`, `local_date`, `tz`, `weight_kg`, `source`, `external_id` and `note`.
- `update` on `measured_at`, `local_date`, `tz`, `weight_kg`, `note` and `deleted_at`. `user_id`, `source` and `external_id` are insert only, so a row never changes owner, source or key.
- No `delete`. `id` and `created_at` are in neither list. Account deletion cascades regardless of grants, because a foreign key action does not run as the caller.
- `anon` gets nothing, and `service_role` gets nothing. Nothing server side reads or writes weigh-ins yet. M6's `run-checkin` reads weigh-ins to run `computeTrend`, and M7's export reads them too. Each grants what it needs in its own migration.

Policies, as predicates, all for `authenticated` and all using `(select auth.uid())`:

- `weigh_ins_select_own`: using `user_id = (select auth.uid())`.
- `weigh_ins_insert_own`: with check `user_id = (select auth.uid())`.
- `weigh_ins_update_own`: using and with check `user_id = (select auth.uid())`.

There is no `delete` policy, because there is no grant. Terms acceptance is not in the policies: Zee cancelled KEY-233 on 2026-10-15, and consent stays with the app gates. The select policy does not filter `deleted_at`. The clients filter it, as they do for foods (Amendment 1). A column added later is not writable by clients until a migration grants it, the rule of Amendments 3 and 4.

Implemented by KEY-360, with pgTAP asserting every policy and the exact privilege set.

### Indexes

- The unique constraint above. Its index leads with `user_id`.
- One list index, `(user_id, local_date desc, measured_at desc)`. It serves the list (newest first), the trend (the whole history of the caller, in date order) and the chart ranges (a `local_date` window). Ties are broken by `id` in the read and not in the index, as in Amendment 5.

Both indexes lead with `user_id`, so the cascade from `auth.users` has an index on the referencing column, for the reason Amendment 2 gives for `portion_id`. No other index is added. A partial index on live rows is not needed at this size.

Implemented by KEY-360.

### The trend output shape

This is the contract between core `computeTrend` and every reader of it. KEY-359 implements it, and a change to it is an amendment. `computeTrend` is the function ADR 0002 names. Its boundary and its purity rule are unchanged. M5 builds it ahead of the rest of the engine because the weight screen needs it.

<!-- prettier-ignore -->
```ts
// Input: one entry per live (not soft-deleted) weigh-in.
interface TrendInput { localDate: string; weightKg: number }   // YYYY-MM-DD, kg

// Output of computeTrend: one point per calendar day from the first to the last reading of
// each segment, in date order across segments. Nothing is rounded.
interface TrendPoint {
  date: string;          // YYYY-MM-DD
  segment: number;       // 0-based, goes up after a gap of more than maxGapDays between readings
  trendKg: number;       // the bias-corrected EWMA on that day
  rawKg: number | null;  // the daily median of that date's readings, null on a day with none
  usedKg: number;        // the value fed to the EWMA: the median, the winsorised median, or the fill
  rejected: boolean;     // the reading was rejected as an isolated spike (rawKg shows it, usedKg is the fill)
  winsorised: boolean;   // the reading was pulled to the winsor limit (84.0 used as 82.0)
  interpolated: boolean; // no accepted reading drove this day: a day with none, or a rejected day
  nObs: number;          // accepted readings (days) so far in this segment, this day included
}
```

- A weigh-in row's status in the list is the status of its date's point. The list marks a row rejected when its date's point has `rejected`, and every row of that date shares it.
- "Settling" is `nObs < 7` on the last point. The constant is `TREND_SETTLED_OBS`, and it lives in the core helpers (KEY-361).
- The last reading cannot be judged as a spike until a later one exists, so it shows as winsorised, not rejected, until then. The full rule belongs to `computeTrend` (KEY-359). A reading more than 15 per cent from the trend, once 5 accepted readings exist before it in its segment, is rejected when the next reading does not agree with it. Otherwise it is winsorised, or used as it is before 5 readings.
- The input is live rows only. Every reader drops soft-deleted rows before the call, and the api-client's list already returns live rows only.
- The trend is derived and never stored on its own. The mobile app runs `computeTrend` over its cached list (KEY-362), and the check-in function runs the same function over the same rows (M6).

Implemented by KEY-359 (the function and its golden numbers), KEY-361 (`weeklyRateKg` and `isTrendSettling`, which read these points) and KEY-362 (`useWeightTrend`, which exposes the points and a map from date to point).

### Where the import anchor lives

Answer: on the device, in `expo-secure-store`, one key per user. The key is `health-import-anchor.<user id>` and the value is an ISO instant. It is not in a table.

Why, written out:

- The anchor says how far this phone has read from this phone's Health Connect. In a table it would be shared with a second device of the same user, which would then start its read from a point the first device reached and skip data that its own Health Connect holds.
- A table needs a migration and a policy. The device store needs neither.
- The Build Plan has account deletion wipe the on-device secure store, so an anchor kept there goes with the account. AsyncStorage would not. M7 builds that deletion.
- Losing the anchor is harmless. It is an optimisation only, because the import key makes every import idempotent. With no anchor the next import reads the first-import window again and inserts nothing that is already there.
- The key uses only letters, digits, `.` and `-`, which `expo-secure-store` allows in a key.

The rules of the import, which KEY-364 implements:

- The anchor value is the timestamp of the newest sample read. It is never later than the device clock, and it never moves back.
- Each import re-reads from 7 days before the anchor, so a sample that arrives late with an older timestamp is still seen.
- The first import has no anchor and reads as far back as Health Connect allows, up to 365 days (the longest chart range).
- The anchor moves only after the save succeeded. A failed save leaves it untouched, so the next import reads the same window again.
- The import runs when the app comes to the foreground and on pull to refresh, and only while signed in.

Implemented by KEY-363 (the adapter, which reads and does not apply the overlap or move the anchor) and KEY-364 (the anchor store and the import runner).

### Health Connect's history limit

Answer: accept it. Without the `READ_HEALTH_DATA_HISTORY` permission, Android lets an app read only the 30 days before the date its read permission was first granted. `apps/mobile/app.json` declares only `android.permission.health.READ_WEIGHT`.

Why the permission is not added in M5, written out. Adding it edits the Android manifest, which changes the native fingerprint, and a new fingerprint needs a new APK. Zee ruled on 2026-10-17 that no M5 change is expected to alter the fingerprint, and that the Health Connect adapter ticket stops and comes back to Zee before any new APK. The ruling holds, so the permission waits for Zee. Adding it later loses nothing: the anchor would be cleared once so that the next import reads further back, and the import key skips every reading that is already stored.

The consequences:

- The first import brings in at most the 30 days before the permission was granted, even though the first-import window is 365 days. The window is the ceiling and the platform sets the floor.
- The limit is on the depth of history, not on new data. Once the permission is granted, every later reading is readable.
- A user's 90 day and 1 year ranges fill from there, from manual weigh-ins and from new readings.
- It is not verified here whether Android returns the allowed part of a window that starts before the limit or refuses it. If it refuses, the first import must ask for 30 days. KEY-363 reads the library and the Android documentation and reports which it is.

This is raised as a question for Zee on the pull request that carries this amendment: whether to add the permission in a later build. No code in M5 depends on the answer.

Implemented by KEY-363 (the first read) and KEY-364 (the runner).

### Accepted limits of import

- A sample edited later in Health Connect keeps its id, so the first imported value stays. The key skips the edited one.
- A sample deleted in Health Connect is not deleted here.
- A sample that reaches Health Connect more than 7 days after its timestamp, after a newer sample has already moved the anchor past it, is not imported. The overlap window is what catches late samples, and it is 7 days.
- Ki-Lo never writes weight back to Health. That is out of scope.
- There is no background delivery. Import runs on app foreground and on pull to refresh only (KEY-5, out of scope). No background task, observer or scheduled job is used.
- There is no Apple support in M5. `healthkit` stays in the enum.

### Health data

A weigh-in is health data (the Build Plan's rules of 2026-10-14). A weight value, a note and anything read from a Health sample (its id, its time and its value) never appear in a log, an error report or an analytics event. Only row ids and counts do. A row id is our own uuid. A Health sample id is not.

- An imported row keeps only the value, the timestamp and the sample id from the Health record. Nothing else the record carries (device, source app, metadata) is read or stored.
- The Privacy Policy already tells users that error reports never contain their weigh-ins, so this is a promise already made and not only a rule of the code.
- The rule binds the code we write. PostgreSQL's own error log, and so the Supabase logs, can hold a failing row in the DETAIL of a check violation, which no client can prevent. Core therefore checks the weight, the note and the sample id before they are sent, so a typed value does not reach a check.
- No client code reads, logs or reports the message or detail of a database error from a weigh-in read or write. An error carries the action and the code only, which is how `targets.ts` builds its errors.
- The import does not wait for KEY-278, by Zee's ruling of 2026-10-18. The rule is therefore held in the code that touches the data (KEY-361, KEY-362, KEY-363 and KEY-364), and not by a scrubber.

### Export and account deletion

There is no data export and no in-app account deletion today. Verified on main on 2026-10-18: the Privacy Policy and the Terms in `packages/core/src/copy/legal.ts` say that both are done by email for now and that the in-app versions "are on the way". No code on main exports or deletes an account. The build lives in M7 (KEY-7, Settings: "export my data" and "delete account"). M5 builds neither screen. This amendment records the contract M7 will use:

- Export includes every column of every `weigh_ins` row of the user, soft-deleted rows included. The `service_role` grant that an export path needs is M7's to add.
- Account deletion works through the `on delete cascade` foreign key from `auth.users` (`weigh_ins.user_id`). It needs no code. M7's deletion also wipes the on-device secure store, which holds the import anchor.
- The Privacy Policy already lists "Your weigh-ins, including any imported from Apple Health or Health Connect", so no policy copy changes. It was read in `packages/core/src/copy/legal.ts` for this amendment. The words "Apple Health" describe what the app may import, which stays true if HealthKit is added later, so they are left as they are.

Implemented by KEY-360 (the cascade and its proof). The screens are KEY-7's.

### Implemented by

- KEY-360, the migration and seed: the enum `weigh_in_source`, `weigh_ins` with its checks, the plain unique constraint and the list index, the grants and policies, pgTAP (every policy, the exact privileges, the bounds, the import key and the account deletion cascade), the regenerated `packages/db/src/types.gen.ts`, and weigh-ins in the seed.
- KEY-359, the engine: `computeTrend` and the `TrendInput` and `TrendPoint` shapes above, with the golden numbers.
- KEY-361, the core helpers: the constants in "The numbers", the weight and note checks, the manual weigh-in builder, display units, the weekly rate, settling, the chart ranges and the Health sample mapper.
- KEY-362, the api-client: the weigh-in repo and hooks (list, add, edit, delete), the trend over the cached list, and the bulk import that ignores duplicates.
- KEY-363, the Health adapter: the `HealthProvider` interface and the Health Connect implementation.
- KEY-364, the import runner: the anchor store, the runner with a single flight, and the foreground trigger.
- KEY-7 (M7), outside this amendment: the export and delete account screens.

### Consequences of Amendment 9

The migration (KEY-360) creates the enum, the table, the constraint, the index, the grants and the policies, and `packages/db/src/types.gen.ts` gains `weigh_ins` and `weigh_in_source`. Core, the api-client and the mobile app build to the numbers and the shapes above. Any further deviation from the frozen Decision, from Amendments 1 to 8 or from this amendment needs an Amendment 10 before the migration or code that implements it lands.

## Amendment 10 (Open Food Facts: products stored before the portion rules are fetched again, 2026-10-23)

### Status

Recorded on 2026-10-23 under KEY-521, part of KEY-516. It adds a rule to the `off-product` Edge Function, with no table, column, function or policy. The details are interpretations made for implementation. Zee confirms them by approving the PR that carries this amendment. The frozen Decision text and Amendments 1 to 9 are unchanged.

### The rule

Portions are written when an Open Food Facts product is stored, so a product stored before the pack portion (KEY-518) and the borrowed natural units (KEY-520) lacks them. Core exports `OFF_PORTION_RULES_FROM`, an ISO instant, and `isBeforePortionRules(fetchedAt)`, which is true when the fetch time is before it or cannot be parsed. The constant is `2026-10-23T02:16:15Z`: the moment the Deploy Supabase run for KEY-520, which also carried KEY-518, completed in production. It was moved to `2026-11-10T16:25:42Z` under KEY-932, the moment the Deploy Supabase run for KEY-930 completed, as "Changing the portion rules" below describes.

When `off-product` finds a cached food with `isBeforePortionRules(fetched_at)`, it fetches and stores the product inline, with the same call a first lookup makes, and charges the user and the global bucket as a first lookup does. The response carries the new portions and the new `fetched_at`. The store sets `fetched_at` from the database clock, which is after the constant, so each product is fetched again once. Re-requesting the product also brings its `packaging_tags`, so a refreshed product gets the best pack name.

If OFF fails, answers with something that cannot be used, no longer has the product (a 404), or a rate limit is reached, the cached product is returned as it is and no error is thrown. `fetched_at` is not moved then, so the next lookup tries again and is charged again. This is accepted: a product OFF has dropped, or returns in an unusable form, costs one call per lookup, which the per-user and global limits cap, and the alternative (moving `fetched_at` first, as the 90 day claim does) would leave a product that met a passing OFF failure with the old portions for 90 days.

The 90 day stale-while-revalidate rule and its claim (Amendment 7) are unchanged and apply to a food fetched at or after the constant. A food that is both before the constant and over 90 days old takes the new path.

### Changing the portion rules

Whoever changes the portion rules sets `OFF_PORTION_RULES_FROM` to the moment the change is live in production, in a change made after the deploy that carries the new rules has completed. The next lookup of each stored product then fetches it again. The date is never set earlier than the deploy: a product stored by the old rules after that date would not be fetched again. A product stored between that deploy and the date change is fetched once more, which is harmless. There is no backfill and no script. Logged diary entries are not touched: the snapshot, not the link, is the record (Amendment 2). As Amendment 2 accepts for any OFF refresh, the store replaces the food's portions, so `portion_id` is null on an entry that pointed at one of the old portions.

### Implemented by

- KEY-521: the constant and the predicate in `packages/core/src/foods/freshness.ts`, the decision in `supabase/functions/_shared/cachedLookupPlan.ts` and its use in `off-product`.

### Consequences of Amendment 10

`off-product` gains one branch and no migration. The app asking for the lookup of a product it already holds is KEY-522. Any further deviation from the frozen Decision, from Amendments 1 to 9 or from this amendment needs an Amendment 11 before the migration or code that implements it lands.

## Amendment 11 (Body measurements: body fat and lean mass, 2026-10-23)

### Status

Recorded on 2026-10-23 under KEY-569, part of KEY-5 (the M5 brief, body composition). It implements Zee's ruling of 2026-10-23 on KEY-5: body fat percentage and lean mass in kilograms are imported from Health Connect only, there is no manual entry in v1, and a smoothed trend comes later in core. The remaining details are interpretations made for implementation. They are, in full:

- that the readings live in a new table, `body_measurements`, and not in new columns on `weigh_ins`.
- the enum `body_measurement_kind` and its two values, and that the `weigh_in_source` enum is reused.
- the single `value` column, its type, and the per-kind bounds and rounding.
- the columns and the `external_id` pairing check.
- the plain import key, with `kind` in it.
- the column grants (`update` on `deleted_at` only), the three policies, and that `service_role` gets nothing.
- the list index.
- that the table is import only.
- the export and account deletion contract recorded for M7.
- the health data rules for body measurements.

Zee confirms them by approving the PR that carries this amendment. Amendments 1 to 10 are unchanged. The frozen Decision text is unchanged, because it names no table for body composition. This amendment adds one enum and one table.

### Why a new table

Health Connect delivers body fat (a `BodyFat` record) and lean mass (a `LeanBodyMass` record) as records of their own, each with its own sample id and timestamp. A smart scale writes the three at the same instant, but nothing ties them together, and either of the new two can arrive without a weight (a body fat reading from a different app, or a weight with no body composition). Columns on `weigh_ins` would need a second import key for each new column, would allow rows with no weight, and would force every weight list and the weight trend to hide them. A `kind` column also leaves room for bone mass or body water later without another table.

### The kind enum and the source enum

Answer: an enum `public.body_measurement_kind ('body_fat_pct', 'lean_mass_kg')`, in the style of Amendment 9's `weigh_in_source`. The values are listed in that order, and the order is part of the contract.

`source` reuses `public.weigh_in_source ('manual', 'healthkit', 'health_connect', 'import')`. The enum keeps its name, for three reasons:

- Renaming an enum, or adding a second one with the same four values, would touch a type that `weigh_ins` already uses in production, for no gain.
- The enum names where a reading came from, which is the same fact for a weight and for a body measurement. Both come from the same two platform stores or from a file import.
- A type name in the generated types is a name clients import. One source type for every body reading is simpler to read than two that must be kept equal.

M5 writes only `health_connect` to `body_measurements`. `manual`, `healthkit` and `import` stay valid so that a later entry screen or HealthKit needs no migration, and nothing writes them or reads them specially.

### The numbers

Every figure this amendment sets is in this table, so that the migration and core use the same ones.

| What                             | Rule                                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------------- |
| Body fat (`body_fat_pct`)        | Percentage points, from 1 to 75 inclusive.                                                        |
| Lean mass (`lean_mass_kg`)       | Kilograms, from 10 to 300 inclusive.                                                              |
| Value column                     | `numeric(6,3)` for both kinds. Three decimals is one thousandth of a point or of a kilogram.      |
| Value stored                     | The column rounds to 3 decimals, half away from zero, and the check applies to the rounded value. |
| Health sample id (`external_id`) | When present, 1 to 200 characters, counted in characters.                                         |

- The bounds are the planner's and they are written as one table check, so that the two kinds cannot drift apart: `(kind = 'body_fat_pct' and value between 1 and 75) or (kind = 'lean_mass_kg' and value between 10 and 300)`.
- A zero or an implausible reading is a sensor fault. Core skips it before it is sent (KEY-570), so the check is a backstop and not the first line.
- If a later amendment moves a bound, core's constants follow it. If they ever differ, this table wins.
- Kilograms are the only stored mass unit, as for weights. Pounds are display only.

### `body_measurements`

| Column        | Definition                                                                                                                              |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | `uuid primary key default gen_random_uuid()` (Amendment 1).                                                                             |
| `user_id`     | `uuid not null default auth.uid() references auth.users (id) on delete cascade`. The RLS with-check rejects any value but the caller's. |
| `kind`        | `public.body_measurement_kind not null`, with no default.                                                                               |
| `measured_at` | `timestamptz not null`, with no default. The instant of the reading, always sent by the client.                                         |
| `local_date`  | `date not null`. The rules of Amendment 9, "`local_date` and `tz`", apply unchanged.                                                    |
| `tz`          | `text not null`. The database does not validate it.                                                                                     |
| `value`       | `numeric(6,3) not null`, with the per-kind check in "The numbers".                                                                      |
| `source`      | `public.weigh_in_source not null`, with no default.                                                                                     |
| `external_id` | `text`, nullable, with the pairing check below.                                                                                         |
| `deleted_at`  | `timestamptz`, nullable. Null means live.                                                                                               |
| `created_at`  | `timestamptz not null default now()` (Amendment 1).                                                                                     |

- There is no `note` column. Nothing in M5 lets a user type against a body reading.
- Rounding works as Amendment 9 describes for the weight. So for body fat, 0.9996 is stored as 1.000 and passes, 0.9994 is stored as 0.999 and fails, 75.0004 is stored as 75.000 and passes, and 75.0006 is stored as 75.001 and fails. For lean mass, 9.9996 is stored as 10.000 and passes. A value of 1000 or more cannot be stored in `numeric(6,3)` and fails with "numeric field overflow" (SQLSTATE 22003) before the check runs.
- The check is cross-kind. A value of 30 is valid for both kinds, 5 is valid as body fat and refused as lean mass, and 150 is refused as body fat and valid as lean mass.
- Several readings of one kind on one date are allowed. A later trend takes the median of a date's readings, as the weight trend does.
- `user_id` references `auth.users` with `on delete cascade`, so deleting the account deletes its body measurements, soft-deleted rows included.
- The names of the constraints are the migration's call. The rules are the contract.

### `external_id` and the import key

`external_id` pairs with `source` in the same check as Amendment 9 sets for `weigh_ins`:

- a `manual` row has a null `external_id`.
- a `healthkit` or `health_connect` row has an `external_id`, the Health sample id, of 1 to 200 characters.
- an `import` row may have either, and when it has one, it is 1 to 200 characters.

A check passes when its expression is null, and `char_length(null)` is null, so each branch that requires an id spells out `external_id is not null`. Core's Health sample mapper returns null, and so skips the sample, for a sample id outside 1 to 200 characters.

The import key is a plain constraint, `unique (user_id, kind, source, external_id)`. It is not a partial index, and it covers every row, soft-deleted ones included. Amendment 9, "The import key outlives a delete", gives the two reasons: a deleted import must never come back at the next import, and PostgREST's `on_conflict` takes column names only, so a partial index fails with SQLSTATE 42P10. Those reasons hold here without change, and the proof recorded there is not repeated.

`kind` is in the key so that a sample id shared by two record types could never drop a reading silently. Health Connect gives each record its own id, and nothing promises that an id of a `BodyFat` record differs from an id of a `LeanBodyMass` record. With `kind` in the key, the same id under the other kind is a different reading and both are stored.

The bulk import is one insert that ignores duplicates (`on conflict (user_id, kind, source, external_id) do nothing`, which PostgREST sends for an upsert with `ignoreDuplicates`). It needs no `update` grant on any key column.

### Import only

M5 imports body fat and lean mass from Health Connect and builds no manual entry for them (Zee, 2026-10-23, who prefers sourced data to typing). If a typed body fat entry is wanted later, it is a screen and a core builder and needs no migration, because the insert grant, the `manual` source and the pairing check are already here.

Because the rows are imported, there is no edit of a value. A wrong reading is removed, not corrected, and the next import cannot bring it back, since the soft-deleted row holds the import key. Soft-deleted rows are kept for good, until the account is deleted, for the reason Amendment 9 gives in "Edit and delete rules".

### Privileges and row level security

In the style of Amendments 8 and 9: `revoke all` on the table from `anon`, `authenticated` and `service_role`, then explicit column grants to `authenticated`. RLS is enabled.

- `select` on all columns.
- `insert` on `user_id`, `kind`, `measured_at`, `local_date`, `tz`, `value`, `source` and `external_id`.
- `update` on `deleted_at` only. `user_id`, `kind`, `measured_at`, `local_date`, `tz`, `value`, `source` and `external_id` are insert only, so a row never changes owner, kind, value or key. The soft delete grant is there so that a later "remove this reading" screen needs no migration.
- No `delete`. `id` and `created_at` are in neither list. Account deletion cascades regardless of grants, because a foreign key action does not run as the caller.
- `anon` gets nothing, and `service_role` gets nothing. Nothing server side reads or writes body measurements yet. The M7 export grants what it needs in its own migration.

Policies, as predicates, all for `authenticated` and all using `(select auth.uid())`:

- `body_measurements_select_own`: using `user_id = (select auth.uid())`.
- `body_measurements_insert_own`: with check `user_id = (select auth.uid())`.
- `body_measurements_update_own`: using and with check `user_id = (select auth.uid())`.

There is no `delete` policy, because there is no grant. The select policy does not filter `deleted_at`, and the clients filter it. Terms acceptance is not in the policies, as in Amendment 9. A column added later is not writable by clients until a migration grants it.

### Indexes

- The unique constraint above. Its index leads with `user_id`.
- One list index, `(user_id, kind, local_date desc, measured_at desc)`. It serves the list of one kind, the trend over the whole history of a kind, and the range windows (a `local_date` window of one kind). Ties are broken by `id` in the read and not in the index, as in Amendment 5.

Both indexes lead with `user_id`, so the cascade from `auth.users` has an index on the referencing column. No other index is added.

### Health data

A body fat or lean mass reading is health data, under the same rules as a weigh-in (Amendment 9, "Health data"). A value and anything read from a Health sample (its id, its time and its value) never appear in a log, an error report or an analytics event. Only row ids and counts do.

- An imported row keeps only the value, the timestamp and the sample id from the Health record. Nothing else the record carries is read or stored.
- The rule binds the code we write. PostgreSQL's own error log, and so the Supabase logs, can hold a failing row in the DETAIL of a check violation, which no client can prevent. Core therefore checks the value and the sample id before they are sent (KEY-570).
- No client code reads, logs or reports the message or detail of a database error from a body measurement read or write. An error carries the action and the code only.
- The migration, the seed and the tests of KEY-569 neither log a value nor raise a notice with one.

### Export and account deletion

There is no data export and no in-app account deletion today (Amendment 9, "Export and account deletion"). This amendment adds to the contract M7 will use:

- Export includes every column of every `body_measurements` row of the user, soft-deleted rows included. The M7 export brief (KEY-7) must add this table to its list. The `service_role` grant that an export path needs is M7's to add.
- Account deletion works through the `on delete cascade` foreign key from `auth.users` (`body_measurements.user_id`) and needs no code.

The Privacy Policy lists the health data the app imports. KEY-574 names body fat and lean mass in the Privacy Policy and raises `TERMS_VERSION`, so this amendment changes no policy copy.

### Implemented by

- KEY-569, the migration and seed: the enum `body_measurement_kind`, `body_measurements` with its checks, the plain unique constraint and the list index, the grants and policies, pgTAP (every policy, the exact privileges, the bounds per kind, the import key and the account deletion cascade), the regenerated `packages/db/src/types.gen.ts`, and body measurements in the seed.
- KEY-570, the core helpers: the constants in "The numbers", the Health sample mappers and the smoothed trend. It builds to the numbers above and must not merge before this amendment is approved.
- KEY-571, the api-client: the list, the bulk import that ignores duplicates, and the trend over the cached list.
- KEY-572, the adapter: the Health Connect permissions for body fat and lean mass, and the read methods for both.
- KEY-573, the Health import: an anchor per kind and the import runner, which reads body fat and lean mass in the same foreground pass.
- KEY-574, the Privacy Policy: it names body fat and lean mass and raises `TERMS_VERSION`.
- KEY-580, the permission flow: body fat and lean mass are allowed in the Health Connect flow.
- KEY-581, the Body composition section on the Weight screen.
- KEY-7 (M7), outside this amendment: the export, which must include this table.

### Consequences of Amendment 11

The migration (KEY-569) creates the enum, the table, the constraint, the index, the grants and the policies, and `packages/db/src/types.gen.ts` gains `body_measurements` and `body_measurement_kind`. Core and the api-client build to the numbers above. The M7 export brief must add `body_measurements`. Any further deviation from the frozen Decision, from Amendments 1 to 10 or from this amendment needs an Amendment 12 before the migration or code that implements it lands.

## Amendment 12 (Setup wizard: programs, and the profile fields the wizard writes, 2026-10-23)

### Status

Recorded on 2026-10-23 under KEY-594, part of KEY-6 (the M6 brief, scopes 1 and 5). It implements Zee's rulings of 2026-10-23 on the setup wizard, quoted below. The frozen Decision names `programs` and lists its columns with no types, defaults or checks. This amendment gives them, and adds what the wizard needs around it: two enums, a type change and a check on `profiles`, and the marking of existing accounts as set up. ADR 0002, Amendment 1, holds the engine side (the starting estimate and how the wizard uses it). The remaining details are interpretations made for implementation. They are, in full:

- the enum `activity_level`, its values and their order, and the conversion of `profiles.activity`, in which a value that is not one of the five levels becomes null, with a count-only notice (Zee's ruling of 2026-10-23, in "`activity_level` and `profiles.activity`" below).
- the check `sex in ('female', 'male', 'other')`, and that "prefer not to say" is stored as `other`.
- the enum `goal_type`, its values and their order.
- the types, defaults and checks of every `programs` column, among them that `rate_pct_per_week` is a magnitude checked together with `goal` in one check, the bounds of each numeric column, and that `split_preset` is `text` with a check and not an enum.
- that `dow_offsets_kcal` is an `int[]` with a length check and not `int[7]`, and that its elements are never null.
- the `updated_at` column, and that the client writes it.
- the partial unique index that makes one program active per user, that a recalculation updates the active row in place, and that the api-client reads the active row and does not upsert against that index.
- the column grants, among them that `user_id` is in no insert or update list, and the four policies. `anon` and `service_role` get nothing.
- that every profile that exists when the migration runs, with `onboarding_completed_at` null, is marked set up.
- that the wizard records the weight it was given as a `manual` weigh-in, the order in which it saves (weigh-in, program, profile last), and that "I'll set my own targets" stamps `onboarding_completed_at` and nothing else.
- that `handle_new_user()` is not changed by this amendment.
- the export and account deletion contract recorded for M7.
- the health data rules for programs.
- that `TERMS_VERSION` does not change.

Decided by the orchestrator on review, 2026-10-23. These are not Zee's rulings:

- what the wizard writes to `programs` on insert and on update, that `started_on` is insert only, and that a unique violation (SQLSTATE 23505) from a double press or a second device is step 2 with the code, after which a retry updates the active row.
- that the wizard writes `weight_unit` as `kg` or `lb` only when the stored value is null, never overwrites a stored value (`st` included), and enters weights in lb when `st` is stored.
- that the wizard skips the weigh-in whenever the weight entered equals the value of the user's latest weigh-in, not only today's.
- the exact check on `dow_offsets_kcal`, and that KEY-600 verifies its accept and reject cases.
- that `split_preset` values are the keys of the engine's params directly, with no mapping.
- that KEY-600's `seed.sql` marks the demo user set up.
- that how M6 sets the prior for an account with no stats is open.

The first list comes from the KEY-594 ticket's plan and the second was decided on review. Neither list is a ruling of Zee's: his rulings are quoted below, and he can overturn any interpretation here by a later amendment. Amendments 1 to 11 are unchanged. The frozen Decision text is unchanged except that two things on the `programs` line are realised in a form Postgres allows: `int[7]` becomes `int[]` with a length check, and "one active per user" becomes a partial unique index. Both are in "`programs`" below. This amendment adds one table and two enums, converts one `profiles` column and adds one `profiles` check.

### Zee's rulings

Zee, 2026-10-23, approved the ten recommended setup wizard answers on KEY-6 and KEY-594:

> "Yes, start M6 in its own session now, with the ten recommended setup wizard answers."

The ten answers, as approved, quoted in full with their original numbers:

> **1.** Questions. Sex (female, male, prefer not to say), date of birth, height, weight, one activity question with five levels, goal, rate, protein (moderate 1.6, high 2.0, very high 2.2 g/kg) and diet style (balanced, low fat, low carb). No keto, training type or workouts per week.
>
> **2.** Existing users. No forced wizard. Existing accounts are marked set up, and "Estimate my targets" on Targets runs the wizard prefilled.
>
> **3.** Body fat. Not asked.
>
> **4.** Safety.
>
> - Under 18 from the birth date: no "lose" goal, with a line to talk to a professional.
> - Under 13: not accepted.
> - Pregnancy and breastfeeding: a note on the goal step, with no question and nothing stored.
> - The engine guardrails apply to everyone and are shown when they change the result.
>
> **5.** Web. Mobile first. Web boards and tickets (W1 to W3) come after the mobile wizard has shipped and Zee has used it.
>
> **6.** Escape. First run offers "I'll set my own targets". Single questions cannot be skipped.
>
> **7.** Rates. Lose 0.25, 0.5, 0.75 or 1.0% a week, default 0.5. Gain 0.1, 0.25 or 0.5% a week, default 0.25. Each is also shown as kg (or lb) a week.
>
> **8.** Check-in weekday. Not asked now. M6 decides it.
>
> **9.** Landing. First run ends on the Diary. A recalculation returns to Targets.
>
> **10.** Milestone. The tickets are filed under M6, and the non-UI tickets start now.

Answers 1, 2, 3, 4, 6, 7 and 8 touch the data model, and the sections below apply them. Answers 5 (web), 9 (landing) and 10 (milestone) do not.

"Prefer not to say" is stored as `other`, as the KEY-594 comment of the same date records.

### What the wizard writes on `profiles`

The wizard adds no column to `profiles` and changes no grant. Every column it writes exists and is already granted for `insert` and `update` by Amendments 3 and 4:

| Column                                                                                    | What the wizard writes                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sex`                                                                                     | `female`, `male` or `other`. The check below applies.                                                                                                                                                                                                                  |
| `birth_date`                                                                              | The date of birth. Nothing is stored for an age under 13, which is not accepted.                                                                                                                                                                                       |
| `height_cm`                                                                               | The height.                                                                                                                                                                                                                                                            |
| `onboarding_weight_kg`                                                                    | The weight entered, on every run, so it is the weight of the most recent run. M6's first snapshot takes it as part of its prior (ADR 0002, Amendment 1).                                                                                                               |
| `activity`                                                                                | One of the five `activity_level` values.                                                                                                                                                                                                                               |
| `weight_unit`                                                                             | `kg` or `lb`, only when the stored `weight_unit` is null (the first set up). The wizard never overwrites a stored value, including `st`. When `st` is stored, the wizard's weight entry uses lb. The same goes for any other stored setting the wizard does not offer. |
| `target_kcal`, `target_protein_g`, `target_carbs_g`, `target_fat_g`, `targets_updated_at` | The result of `deriveTargets`, as the manual target (Amendment 4).                                                                                                                                                                                                     |
| `onboarding_completed_at`                                                                 | Set by the final update of a save, or alone by the escape. See "How the wizard saves".                                                                                                                                                                                 |

The wizard sets no `checkin_weekday` (Zee's ruling 8). Nothing about pregnancy or breastfeeding is stored (ruling 4), and there is no column for it. There is no body fat column (ruling 3). The wizard leaves `energy_unit` as it is, and any other stored setting it does not offer.

A column grant names the column and not its type, so converting `activity` below does not change any grant.

### How the wizard saves

"The stats" below means `sex`, `birth_date`, `height_cm`, `activity`, `weight_unit` and `onboarding_weight_kg`, the profile fields the core `startingPlan` hands the api-client (KEY-599). The api-client saves in this order (KEY-602):

1. **The weigh-in.** The weight entered is recorded as a `manual` weigh-in for today (Amendment 9), through the existing `addWeighIn` repo. It is skipped whenever the weight entered equals the value of the user's latest weigh-in, not only today's, so a recalculation does not write a stale value dated today.
2. **The program.** The active program is updated in place if there is one, and inserted if there is not. What each write carries is in "What the wizard writes to `programs`" below.
3. **The profile, last, in one update of the user's own row.** The stats, the four target columns, `targets_updated_at` and `onboarding_completed_at`, which is the client's time.

Because the profile is last, a failure at step 1 or 2 leaves `onboarding_completed_at` as it was, so the account is not marked set up and the user can try again. A retry after a failure in step 2 or 3 may add a second `manual` weigh-in for today. That is accepted, because the weight trend uses the median of a day's weigh-ins.

`onboarding_weight_kg` is the weight the wizard was given, written with the stats in step 3. The same weight is also the `manual` weigh-in of step 1, unless that step is skipped for the reason above, when a weigh-in of the same value already exists. M6's first snapshot reads `onboarding_weight_kg` as its prior's weight (ADR 0002, Amendment 1) and is not told to look at the weigh-in.

**The escape.** "I'll set my own targets" (Zee's ruling 6) writes `onboarding_completed_at` and nothing else, then opens Targets, so the first-run wizard does not appear again. It writes no stats, no program and no targets. This is how the draft of the first-run screen ticket (S7, in the KEY-6 document "Setup wizard UI tickets, to file when the canvas is approved") follows ruling 6.

### `activity_level` and `profiles.activity`

Answer: an enum `public.activity_level ('sedentary', 'light', 'moderate', 'very', 'extra')`, in that order, which is the order of the factors 1.2, 1.375, 1.55, 1.725 and 1.9 in ADR 0002, Amendment 1. The order is part of the contract.

`profiles.activity`, which `0001_init.sql` made `text`, becomes `public.activity_level`. No code writes the column today. The migration converts with `using (case when activity in ('sedentary', 'light', 'moderate', 'very', 'extra') then activity::public.activity_level else null end)`. A value that is one of the five levels is kept, and any other value becomes null. Before converting, a `do` block raises a notice with the count of such values and never a value. The migration never raises because of what the column holds, so it deploys safely whatever production holds and needs no manual check first.

This is Zee's ruling of 2026-10-23, which replaced the earlier design (an assertion that every value is null, which failed the deploy otherwise, plus a read-only production query before merge):

> "i shoudn't need to run a query on production, make a migration"

A value that is not a level is no loss, because no code has written the column.

### `profiles.sex`

`profiles.sex` stays `text` and gets the check `sex in ('female', 'male', 'other')`. A check passes on null, so a profile with no sex is valid. No code writes the column today. Before adding the check, the migration sets `sex` to null on every row whose value is not `female`, `male` or `other`, and raises a notice with the count and never a value, so the check cannot fail the deploy. This follows the same ruling of Zee's, 2026-10-23, quoted under "`activity_level` and `profiles.activity`".

`other` is what the wizard stores for "prefer not to say". It is the value the engine reads as a BMR offset of −78, the mean of the two (ADR 0002, Amendment 1).

### `goal_type`

Answer: an enum `public.goal_type ('lose', 'maintain', 'gain')`, in that order.

### `programs`

| Column                      | Definition                                                                                                                                            |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                        | `uuid primary key default gen_random_uuid()` (Amendment 1).                                                                                           |
| `user_id`                   | `uuid not null default auth.uid() references auth.users (id) on delete cascade`.                                                                      |
| `goal`                      | `public.goal_type not null`, with no default.                                                                                                         |
| `rate_pct_per_week`         | `numeric not null`. A magnitude, in percent of body weight a week. Covered by the goal and rate check below.                                          |
| `protein_g_per_kg`          | `numeric not null`. Check: above 0 and at most 3.0.                                                                                                   |
| `fat_fraction_of_remaining` | `numeric not null`. Check: above 0 and below 1.                                                                                                       |
| `split_preset`              | `text not null`. Check: `split_preset in ('balanced', 'low_fat', 'low_carb')`.                                                                        |
| `dow_offsets_kcal`          | `int[] not null default '{0,0,0,0,0,0,0}'`. Check: length 7, no null element, elements sum to 0.                                                      |
| `goal_weight_kg`            | `numeric`, nullable. Check: null, or from 20 to 400 inclusive.                                                                                        |
| `started_on`                | `date not null`, with no default. The user's local date, sent by the client.                                                                          |
| `ended_on`                  | `date`, nullable. Null means the program is active. Check: null, or on or after `started_on`.                                                         |
| `next_checkin_date`         | `date`, nullable. M6 sets it. The wizard leaves it null.                                                                                              |
| `created_at`                | `timestamptz not null default now()` (Amendment 1).                                                                                                   |
| `updated_at`                | `timestamptz not null default now()`. The client writes it on every update, as it writes `targets_updated_at` (Amendment 4), and there is no trigger. |

- The goal and rate check is one check, so that the three goals cannot drift apart: `(goal = 'maintain' and rate_pct_per_week = 0) or (goal = 'lose' and rate_pct_per_week > 0 and rate_pct_per_week <= 1.0) or (goal = 'gain' and rate_pct_per_week > 0 and rate_pct_per_week <= 0.5)`. The rate is a magnitude, so a `lose` row holds 0.5, not −0.5, and the direction is the goal. The bounds are the engine's rate caps (1.0 a week to lose, 0.5 a week to gain). The wizard offers fewer rates than the check admits (Zee's ruling 7: lose 0.25, 0.5, 0.75 or 1.0, default 0.5, gain 0.1, 0.25 or 0.5, default 0.25). Because the bounds equal the engine's rate caps, a stored rate never makes the engine record `max_rate`.
- `protein_g_per_kg` and `fat_fraction_of_remaining` are the engine's protein and fat inputs. The wizard's protein presets (1.6, 2.0 and 2.2 g/kg) and the fat fractions that go with the diet styles (balanced 0.40, low fat 0.28, low carb 0.60) are core's, in `@keylow/core/setup`. No check pairs `split_preset` with `fat_fraction_of_remaining`.
- `split_preset` is stored in snake_case (`balanced`, `low_fat`, `low_carb`) and is `text` with a check, not an enum. These three values are the keys of the engine's fat fraction params directly (ADR 0002, Amendment 1), so no mapping is needed.
- `dow_offsets_kcal` is `int[]` and not the frozen `int[7]`, because Postgres ignores a declared array size, so the length is a check. The elements must not be null, because a null element would make the sum null and a check passes on null. A check cannot use a subquery, so the check is written out in full, and the migration uses it: `array_ndims(dow_offsets_kcal) = 1 and array_lower(dow_offsets_kcal, 1) = 1 and cardinality(dow_offsets_kcal) = 7 and array_position(dow_offsets_kcal, null) is null and dow_offsets_kcal[1] + dow_offsets_kcal[2] + dow_offsets_kcal[3] + dow_offsets_kcal[4] + dow_offsets_kcal[5] + dow_offsets_kcal[6] + dow_offsets_kcal[7] = 0`. The first two terms are a review correction made on 2026-10-23: an array with a lower bound other than 1 (`'[0:6]={100,0,0,0,0,0,0}'`, `'[2:8]={0,0,0,0,0,0,0}'`) has seven elements and no null, but `dow_offsets_kcal[7]` is then out of bounds, the sum is null, and a check passes on null. A two-dimensional array is refused by the first term, before `array_position` can raise. KEY-600 verifies its accept and reject cases (seven zeros, a sum that is not 0, six or eight elements, a null element, a lower bound other than 1, a two-dimensional array) in a rolled-back transaction. The wizard leaves the default of seven zeros, and the day-of-week UI is v2. The engine and the column support offsets in v1 (the Build Plan).
- `goal_weight_kg` is not asked by the wizard and stays null. It uses the same 20 to 400 range as a weight (Amendment 9).
- The names of the constraints are the migration's call. The rules are the contract.

### One active program per user

A unique index on `(user_id) where ended_on is null`. A user has at most one row with a null `ended_on`, which is the frozen "one active per user".

- A recalculation (the wizard run again from "Estimate my targets") updates the active row in place, and so does M6's "edit program". It does not end one row and insert another.
- Ending a program is setting `ended_on`. After that the user may start another.
- The index is partial, so PostgREST's `on_conflict` cannot name it, for the reason Amendment 9 gives in "The import key outlives a delete". The api-client therefore reads the active row (`ended_on is null`) and then inserts or updates it. It does not upsert.
- The index leads with `user_id`, so the cascade from `auth.users` has an index on the referencing column. No other index is added.

### What the wizard writes to `programs`

- **On insert** (the first save): `goal`, `rate_pct_per_week`, `protein_g_per_kg`, `fat_fraction_of_remaining`, `split_preset`, `started_on` (today, the user's local date) and `updated_at`.
- **On update of the active row** (a recalculation): `goal`, `rate_pct_per_week`, `protein_g_per_kg`, `fat_fraction_of_remaining`, `split_preset` and `updated_at` only. `started_on` is insert only, so a recalculation does not move it.
- **Never written by the wizard:** `dow_offsets_kcal`, `goal_weight_kg`, `next_checkin_date` and `ended_on`.
- A double press, or a second device saving for the first time at the same moment, can make two inserts race. The one-active index refuses the second with a unique violation (SQLSTATE 23505). That surfaces as step 2 plus the code, and a retry then finds the active row and updates it.

### Privileges and row level security

In the style of Amendments 8 and 9: `revoke all` on the table from `anon`, `authenticated` and `service_role`, then explicit grants to `authenticated`. RLS is enabled.

- `select` and `delete` on the table.
- `insert` and `update` on every column except `id`, `user_id` and `created_at`. That is `goal`, `rate_pct_per_week`, `protein_g_per_kg`, `fat_fraction_of_remaining`, `split_preset`, `dow_offsets_kcal`, `goal_weight_kg`, `started_on`, `ended_on`, `next_checkin_date` and `updated_at`.
- `user_id` is in neither list. A column default applies to a column the caller cannot write, so every inserted row gets `auth.uid()`, a row can never be inserted for another user, and no row ever changes owner.
- `anon` gets nothing, and `service_role` gets nothing. Nothing server side reads or writes programs yet. M6's amendment grants the service role what `run-checkin` needs.

Policies, as predicates, all for `authenticated` and all using `(select auth.uid())`:

- `programs_select_own`: using `user_id = (select auth.uid())`.
- `programs_insert_own`: with check `user_id = (select auth.uid())`.
- `programs_update_own`: using and with check `user_id = (select auth.uid())`.
- `programs_delete_own`: using `user_id = (select auth.uid())`.

Terms acceptance is not in the policies, as in Amendment 9. A column added later is not writable by clients until a migration grants it, the rule of Amendments 3 and 4.

### Existing accounts are marked set up

Zee's ruling 2 is that there is no forced wizard and that existing accounts are marked set up. The migration therefore sets `onboarding_completed_at = now()` on every profile that exists when it runs and has `onboarding_completed_at` null. A profile that already has a value keeps it.

An account created later has `onboarding_completed_at` null, because `handle_new_user()` is not changed by this amendment (see Amendment 3), and so sees the first-run wizard. "Estimate my targets" on Targets runs the wizard prefilled for an account already marked set up.

### Health data

A program row is health data: the goal, the rate and the goal weight are, as are the profile stats the wizard writes (Zee, 2026-10-14, in the KEY-6 brief). They are collected because the engine uses them, and nothing beyond them is. A value from a program or from the wizard's inputs never appears in a log, an error report or an analytics event. Only row ids and counts do. No client code reads, logs or reports the message or detail of a database error from a program read or write. An error carries the action and the code only. The migration, the seed and the tests neither log a value nor raise a notice with one.

The safety rules of ADR 0002, Amendment 1 (no "lose" goal under 18, nothing accepted under 13) are product rules in `@keylow/core/setup`. The database holds no check on age, and nothing about pregnancy or breastfeeding is stored.

### Export and account deletion

There is no data export and no in-app account deletion today (Amendment 9, "Export and account deletion"). This amendment adds to the contract M7 will use:

- Export includes every column of every `programs` row of the user, ended rows included. The M7 export brief (KEY-7) must add this table to its list. The `service_role` grant that an export path needs is M7's to add.
- Account deletion works through the `on delete cascade` foreign key from `auth.users` (`programs.user_id`) and needs no code.

### Terms

The Privacy Policy already lists "Your profile stats." and "Your goals, your targets and your expenditure estimates.", in `packages/core/src/copy/legal.ts`. The wizard stores nothing that is not on that list, so no policy copy changes and `TERMS_VERSION` does not change.

### Open

- The check-in weekday and `next_checkin_date`. Zee's ruling 8 is that M6 decides the weekday. The wizard writes neither.
- The service role's grants on `programs`, and the tables `expenditure_snapshots` and `targets`. M6 builds them, with their own amendment.
- The web wizard. Zee's ruling 5 puts the web boards and tickets (W1 to W3) after the mobile wizard has shipped and Zee has used it. They need no schema change.
- The prior for an account with no stats. An existing account marked set up whose profile has null stats, and a user who took the escape, has nothing to compute the starting estimate from. M6 decides what its first snapshot uses (ADR 0002, Amendment 1).

### Implemented by

- KEY-600, the migration and seed: the enums `activity_level` and `goal_type`, the conversion of `profiles.activity`, the check on `profiles.sex`, `programs` with its checks, the partial unique index, the grants and policies, existing accounts marked set up, `seed.sql` marking the demo user set up, pgTAP (every policy, the exact privileges, each check, the one-active index and the account deletion cascade), and the regenerated `packages/db/src/types.gen.ts`.
- `seed.sql` marks the demo user set up (`onboarding_completed_at` set). `handle_new_user` creates the demo profile with `onboarding_completed_at` null, after the migration's backfill has run, so without this the first-run gate would trap the demo user and any end-to-end flow. It is a file change only. Nobody reseeds the shared stack.
- KEY-601 and KEY-602, the api-client: reading and saving the setup, including the read of the active program and the insert or update that follows.
- KEY-595 to KEY-599, the core side, ADR 0002 Amendment 1.
- KEY-7 (M7), outside this amendment: the export, which must include this table.

### Consequences of Amendment 12

The migration (KEY-600) creates the enums, the table, the checks, the index, the grants and the policies, converts `profiles.activity`, adds the check on `profiles.sex` and marks existing accounts set up, and `packages/db/src/types.gen.ts` gains `programs`, `activity_level` and `goal_type`. Core and the api-client build to the numbers above. The M7 export brief must add `programs`. Any further deviation from the frozen Decision, from Amendments 1 to 11 or from this amendment needs an Amendment 13 before the migration or code that implements it lands.

## Amendment 13 (The weekly check-in: snapshots, targets, the writer functions and the backstop, 2026-10-23)

### Status

Recorded on 2026-10-23 under KEY-604, part of KEY-6 (the M6 brief, scopes 1, 4 and 6). It implements Zee's answers of 2026-10-23 to the open questions Q1 to Q8, recorded in ADR 0002, Amendment 2, which holds the engine side (the check-in's rules, the schedule, the run-checkin contract and the golden numbers). The frozen Decision names `expenditure_snapshots` and `targets` and lists their columns with no types, defaults or checks. This amendment gives them, and adds what the check-in needs around them: the two functions that are the only writers, the service role's reads, a check on `profiles.checkin_weekday`, and the hourly backstop. The remaining details are interpretations made for implementation. They are, in full:

- the added columns of `expenditure_snapshots` (`id`, `program_id`, `kind`, `created_at`) and of `targets` (`id`, `created_at`, and `params jsonb not null`, which the frozen list does not have), and that `kind` is `text` with a check and not an enum.
- the checks of both tables: the ranges of `mu_kcal`, `var_kcal2` and `trend_weight_kg`, `measurement` null exactly when `kind = 'start'`, the range and sign checks on `targets`, the length of `dow_calories_kcal`, and `effective_to` null or on or after `effective_from`.
- the foreign keys and what each does on delete: the user cascades, and `program_id` and `expenditure_snapshot_id` are set null.
- that `effective_from` is inclusive and `effective_to` is exclusive, and that a replacement on the same day closes the old row at its own `effective_from`.
- the unique constraint on `(user_id, as_of_date)`, the unique index that allows one current target per user, the list index, and the three indexes on the foreign keys.
- that clients get `select` only, with an owner-only policy on each table, and that `anon` gets no privilege on the two tables and `service_role` gets `select` only.
- that every write goes through two `security definer` functions, `record_checkin` and `record_targets`, with `set search_path = ''` and execute granted to `service_role` only, and what each does in one transaction.
- that `record_checkin` answers `duplicate` and writes nothing when the snapshot for `(user_id, as_of_date)` exists, `program_ended` and writes nothing when the program has ended, and `recorded` otherwise.
- the service role's `select` on `profiles`, `programs`, `weigh_ins`, `food_log_entries`, `day_logs`, `day_totals`, `expenditure_snapshots` and `targets`.
- the check `profiles.checkin_weekday between 1 and 7`.
- the backstop: the extensions `pg_cron` and `pg_net`, the function `invoke_checkin_backstop()` with its Vault secrets, that it does nothing when either secret is missing, and the schedule `17 * * * *`.
- that the two Vault secrets are created by hand in the hosted dashboard and never in a migration, because the repository is public.
- the export and account deletion contract recorded for M7 and the health data rules for both tables.
- that `TERMS_VERSION` does not change.

Zee's answers, recorded below, settle two of these directly. Q5 (an active program's targets win, saving your own ends the program) is why `targets` is the table the diary reads, and Q7 (the backstop runs hourly at minute 17) is the schedule above. The rest of the questions are engine rules (ADR 0002, Amendment 2).

Decided by the orchestrator on review, 2026-10-23. These are not Zee's rulings:

- that a check-in's targets row has `effective_from` equal to the later of `as_of_date` and the current row's `effective_from`, and a recompute's the later of the user's today and the current row's, that the current row closes at that same date, that intervals never overlap, and that the latest write wins. With no current row the writers only insert.
- that `record_checkin` moves `next_checkin_date` on the program its snapshot names (`program_id`), and `record_targets` on the program its targets row names.
- that replacing the start snapshot updates the row in place, keeping its `id` and `created_at`, so that earlier targets rows still point at it, and that `record_targets` raises `start_conflict` when the date it is given names a `checkin` row.
- that `record_targets` answers the `id` of the new targets row, which is `{ targetsId }` of `run-checkin`'s recompute mode, and that a `null` `p_next_checkin_date` or `p_checkin_weekday` leaves that column as it is.
- that both writers lock the user's `profiles` row first, which serialises writers per user, and that after a `duplicate` answer `run-checkin` re-reads the newest snapshot and `next_checkin_date` and continues from the stored values.
- that every column is built from named keys of the jsonb, that `user_id`, `id`, `created_at` and `effective_to` are never read from it, that the program update is limited to the user's own row, that `program_id` and `expenditure_snapshot_id` must belong to `p_user_id` or the function raises `not_owner`, and that KEY-611's pgTAP includes a hostile jsonb.
- that every object in the functions is schema-qualified.
- that a start snapshot's `trend_weight_kg` is the trend weight on `as_of_date − 1` when a weigh-in exists on or before it, and null otherwise.
- that the foreign keys get three indexes: on `targets.program_id`, on `targets.expenditure_snapshot_id` and on `expenditure_snapshots.program_id`.
- that a measurement with no update fields (an ineligible one) is valid in `measurement`.
- that the checks the ticket does not name are the ones above and no more, in particular no check on the elements of `dow_calories_kcal`, which the engine builds.
- the column types, for which the frozen list gives none (`numeric` for the estimate, the variance, the weight and the grams, which hold whole grams, `integer` for calories, and `integer[]` for `dow_calories_kcal`).
- that the check on `profiles.checkin_weekday` is KEY-610's, in the migration for the tables, and that the migration sets any value outside 1 to 7 to null before it adds the check. This is a review correction made on 2026-10-23. It replaces an earlier line that gave the check to KEY-611. Zee, 2026-10-23: "i shoudn't need to run a query on production, make a migration".
- that the backstop passes no `Authorization` header, sets a request timeout of 30 000 milliseconds, and takes `keylow_project_url` as the base URL with no trailing slash, to which the function appends `/functions/v1/run-checkin`.
- that a program's end leaves its last targets row with `effective_to` null, and that a history reader must not label it current after the program ends.
- a known minor point about the cascade and a partial index, recorded under "Known minor points" below, with no change to the merged text of Amendment 12.

The frozen Decision text is not edited. Where it says `int[7]` on the `targets` line, `int[]` with a length check is what is built, as Amendment 12 did for `programs`, and where it says "one current per user", a partial unique index is. Amendments 1 to 12 are unchanged. This amendment adds no table beyond the two the Decision names, adds one check on `profiles`, two functions, a job, and the service role's reads.

### Zee's rulings

Zee's words on 2026-10-23, on KEY-604 and KEY-6, are one sentence:

> "Take all the recommended answers: Q1 to Q8 for the rest of M6 and the six setup canvas questions."

The orchestrator's record of the answers, on KEY-604, 2026-10-23. These are the recommended answers as they stand in the ticket, which that sentence took. They are not Zee's words:

- Q1: the check-in weekday is the weekday the user set up, the first check-in two weeks later, then weekly.
- Q2: one check-in per missed week, oldest first.
- Q3: the check-in uses the trend weight, so the end-to-end gate is 2140 kcal / P 126 / F 73 / C 245, and 2150 / 126 / 73 / 247 stays as `deriveTargets`' unit golden.
- Q4: during settling, a recalculation restarts from the new answers. After the first measurement, it keeps the measured expenditure.
- Q5: an active program's targets win, and saving your own targets ends the program.
- Q6: an 80% band.
- Q7: the backstop runs hourly at minute 17.
- Q8: the gate case is a check-in whose window has fewer than 10 complete days.

Ruling 8 of the setup wizard answers (Zee, 2026-10-23, quoted in Amendment 12) left the weekday to M6:

> "8. Check-in weekday. Not asked now. M6 decides it."

KEY-6's health data rules (Zee, 2026-10-14) apply to both tables:

> "profile stats (sex, date of birth, height, activity), goals, expenditure snapshots and targets are health data, including the derived values. They are all used by the engine, so they are collected; nothing beyond them is. Rules for every sub-ticket: `run-checkin` logs user ids, counts and durations only, never intake, weight or expenditure values; the replay harness runs on seed or exported data, never against production; estimates are labelled as estimates and the program screen carries the not-medical-advice note."

### `expenditure_snapshots`

The frozen columns plus four:

| Column            | Definition                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | `uuid primary key default gen_random_uuid()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `user_id`         | `uuid not null references auth.users (id) on delete cascade`. No default, because no client inserts.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `program_id`      | `uuid references public.programs (id) on delete set null`.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `as_of_date`      | `date not null`. The user's local date of the check-in, or of the start snapshot.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `kind`            | `text not null`. Check: `kind in ('start', 'checkin')`.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `mu_kcal`         | `numeric not null`. Check: from 800 to 6000 inclusive, the engine's `z` clamp (ADR 0002, Amendment 1).                                                                                                                                                                                                                                                                                                                                                                                                                |
| `var_kcal2`       | `numeric not null`. Check: above 0.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `measurement`     | `jsonb`. Null exactly when `kind = 'start'` (the check below), and otherwise the key set of ADR 0002, Amendment 2: the measurement, plus the update fields when it is eligible.                                                                                                                                                                                                                                                                                                                                       |
| `trend_weight_kg` | `numeric`. Check: null, or from 20 to 400 inclusive, the weight range (Amendment 9). On a `checkin` row it is the trend weight the targets used, or null when the user had no weigh-in and the onboarding weight stood in (`basis.trendWeightKg` on the targets row always holds the weight `deriveTargets` was given). On a `start` row it is the trend weight on `as_of_date − 1` when a weigh-in exists on or before it, and null otherwise, so a column named for the trend never holds a weight that is not one. |
| `engine_version`  | `text not null`. The `EngineParams` version the row was computed with.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `params`          | `jsonb not null`. The `EngineParams` the row was computed with, so retuning never rewrites history (ADR 0002 Decision). Every snapshot and target row carries them.                                                                                                                                                                                                                                                                                                                                                   |
| `created_at`      | `timestamptz not null default now()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

- The kind check is one check: `(kind = 'start') = (measurement is null)`. A `start` row has no measurement, and a `checkin` row always has one. A `checkin` row whose measurement is ineligible carries that ineligible object (`eligible: false`, with no update fields), because a drifting week is a check-in and its summary says why.
- Unique `(user_id, as_of_date)`, a plain constraint. It is the idempotency key of `run-checkin`, and it leads with `user_id`, so the cascade from `auth.users` has an index on the referencing column.
- An index on `program_id`, so that deleting a program does not scan the table to set the column null.
- `program_id` is set null on delete, so ending or deleting a program leaves its history.
- The names of the constraints and indexes are the migration's call. The rules are the contract.

### `targets`

The frozen columns plus three:

| Column                          | Definition                                                                                                                                                                                                                                                                             |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                            | `uuid primary key default gen_random_uuid()`.                                                                                                                                                                                                                                          |
| `user_id`                       | `uuid not null references auth.users (id) on delete cascade`. No default, because no client inserts.                                                                                                                                                                                   |
| `program_id`                    | `uuid references public.programs (id) on delete set null`.                                                                                                                                                                                                                             |
| `expenditure_snapshot_id`       | `uuid references public.expenditure_snapshots (id) on delete set null`.                                                                                                                                                                                                                |
| `effective_from`                | `date not null`. Inclusive.                                                                                                                                                                                                                                                            |
| `effective_to`                  | `date`. Exclusive, and null means the row is current. Check: null, or on or after `effective_from`.                                                                                                                                                                                    |
| `calories_kcal`                 | `integer not null`. Check: from 800 to 6000 inclusive, the range of `profiles_target_kcal_range` (Amendment 4).                                                                                                                                                                        |
| `protein_g`, `fat_g`, `carbs_g` | `numeric not null`, each with a `>= 0` check. They hold whole grams, rounded to nearest.                                                                                                                                                                                               |
| `dow_calories_kcal`             | `integer[] not null`. Check: one dimensional, lower bound 1, `cardinality(dow_calories_kcal) = 7` (the first two terms are a review correction made on 2026-10-23, as for `dow_offsets_kcal` in Amendment 12). `int[]` and not the frozen `int[7]`, for the reason Amendment 12 gives. |
| `basis`                         | `jsonb not null`. The key set of ADR 0002, Amendment 2: `{ source, tdeeKcal, trendWeightKg, bmrKcal, goal, ratePctPerWeek, effectiveRatePctPerWeek, proteinGPerKg, fatFraction, dowOffsetsKcal, clamps }`.                                                                             |
| `engine_version`                | `text not null`.                                                                                                                                                                                                                                                                       |
| `params`                        | `jsonb not null`. The brief's acceptance says every target row carries the params, and the frozen list has only `engine_version`.                                                                                                                                                      |
| `created_at`                    | `timestamptz not null default now()`.                                                                                                                                                                                                                                                  |

- **One current target per user**: a unique index on `(user_id) where effective_to is null`. It is the frozen "one current per user". Being partial, it does not serve the cascade from `auth.users`, which looks up every row of the user. The list index below does.
- **The list index**: `(user_id, effective_from desc)`, for the targets history and for the cascade.
- **Indexes on the foreign keys**: one on `program_id` and one on `expenditure_snapshot_id`, so that deleting a program or a snapshot does not scan the table to set the column null.
- **The interval.** A row applies from `effective_from` (inclusive) to `effective_to` (exclusive). A replacement on the same day closes the old row at its own `effective_from`, so the old row is empty, and the check admits it because `effective_to` may equal `effective_from`.
- **Which date a new row takes.** The new row's `effective_from` is the later of the date it is for (`as_of_date` for a check-in, the user's today for a recompute) and the current row's `effective_from`. The current row closes at that same date, which is an empty interval when the two are equal. Intervals never overlap, there is one current row, and the latest write wins. A catch-up check-in written after a recompute on the same day therefore replaces the recompute's row. With no current row, the writers only insert.
- `calories_kcal` and each day of `dow_calories_kcal` are within 800 to 6000 because the engine keeps them so (ADR 0002, Amendment 2, "Day-of-week offsets"). The database checks the weekly figure and the length, and does not check each day.
- `program_id` and `expenditure_snapshot_id` are set null on delete, so a deleted program or snapshot leaves the target history readable.
- **After a program ends.** Ending a program writes `ended_on` and leaves its last targets row with `effective_to` null. That row is in force only while the active program exists, which is the read rule of ADR 0002, Amendment 2 ("Engine targets and manual targets"). A history reader (KEY-620) must not label it current after the program ends.

### Privileges and row level security

In the style of Amendments 8, 9 and 12: `revoke all` on each table from `anon`, `authenticated` and `service_role`, then explicit grants. RLS is enabled on both.

- `authenticated`: `select` on both tables and nothing else. No `insert`, `update` or `delete`, so a client cannot write a target, a snapshot or its `params`. This is the brief's "select-only for clients".
- `anon`: nothing.
- `service_role`: no privilege on these two tables except the `select` below. It writes only through the two functions.

Policies, as predicates, for `authenticated` and using `(select auth.uid())`:

- `expenditure_snapshots_select_own`: using `user_id = (select auth.uid())`.
- `targets_select_own`: using `user_id = (select auth.uid())`.

Terms acceptance is not in the policies, as in Amendments 9 and 12.

**The service role's reads.** Amendment 12 left "the service role's grants on `programs`, and the tables `expenditure_snapshots` and `targets`" to M6. This closes it: `service_role` gets `select` on what `run-checkin` reads, namely `profiles`, `programs`, `weigh_ins`, `food_log_entries`, `day_logs`, `day_totals`, `expenditure_snapshots` and `targets`. `day_totals` is a `security_invoker` view, so the role needs `select` on its source tables as well as on the view, and `food_log_entries` is on the list for that reason. A grant the role already has stays as it is. No other privilege is added to any table.

### The writer functions

Two functions in `public`, both `security definer` with `set search_path = ''`, every object named with its schema (`public.`, `pg_catalog.`), `revoke execute` from `public`, `anon` and `authenticated`, and `execute` granted to `service_role` only. They take the user as `p_user_id`, because the caller is the service role and there is no `auth.uid()`, and `run-checkin` has already verified the user's JWT. An error carries a code and never a value.

**What the jsonb may carry.** Every column of a row is built from a named key of the jsonb. `user_id`, `id`, `created_at` and `effective_to` are never read from it, and `expenditure_snapshot_id` is read only by `record_targets`, from `p_targets`. The program update is `where id = ... and user_id = p_user_id`. `program_id` and `expenditure_snapshot_id` must belong to `p_user_id`, or the function raises `not_owner`. So whatever the caller sends, no row is written for, or points at, another user. KEY-611's pgTAP includes a hostile jsonb that names another user's `user_id`, `program_id` and `expenditure_snapshot_id`.

**Serialising.** Both functions begin with `select 1 from public.profiles where id = p_user_id for update`, which serialises writers per user. It is the row lock of Amendment 7 ("Concurrency"), and there is no advisory lock. A missing profile raises `no_profile`.

**`record_checkin(p_user_id uuid, p_snapshot jsonb, p_targets jsonb, p_next_checkin_date date)`** returns `text`, `recorded`, `duplicate` or `program_ended`. In one transaction:

1. It takes the lock above.
2. It inserts the snapshot `on conflict (user_id, as_of_date) do nothing`. When nothing was inserted, it writes nothing else and returns `duplicate`.
3. Otherwise it closes the current target and inserts the new one with `expenditure_snapshot_id` pointing at the snapshot (dates as in "Which date a new row takes"), and moves the `next_checkin_date` of the program the snapshot names to `p_next_checkin_date`. A null `p_next_checkin_date` leaves the column as it is, as in `record_targets`.
4. It returns `recorded`.

When the program the snapshot names has ended (`ended_on` is set), `record_checkin` returns `program_ended` and writes nothing, so a check-in that races the user saving their own targets, which ends the program (ADR 0002, Amendment 2, Q5), cannot put engine targets back over the manual ones. The ownership check comes first, so another user's ended program is still `not_owner`, and `record_targets` checks ownership only.

After `duplicate`, `run-checkin` re-reads the newest snapshot and `next_checkin_date` and continues from the stored values. So `run-checkin` twice for the same user and date leaves one snapshot and one targets row, which is the brief's acceptance.

**`record_targets(p_user_id uuid, p_targets jsonb, p_start_snapshot jsonb, p_next_checkin_date date, p_checkin_weekday int)`** returns `uuid`, the new targets row's `id`. In one transaction:

1. It takes the lock above.
2. When `p_start_snapshot` is not null, it writes the start snapshot, or replaces it. A snapshot for `(user_id, as_of_date)` that is a `start` row is updated in place, keeping its `id` and `created_at`. When that row is a `checkin` row, the function raises `start_conflict`. The new targets row then points at this snapshot. When `p_start_snapshot` is null, `p_targets` carries the `expenditure_snapshot_id` of the newest snapshot, which the recompute read.
3. It closes the current target and inserts the new one.
4. When `p_next_checkin_date` is not null it sets the named program's `next_checkin_date`, and when `p_checkin_weekday` is not null it sets `profiles.checkin_weekday`. This is "the schedule" of ADR 0002, Amendment 2, and it is how a null `next_checkin_date` becomes set. A null argument leaves the column as it is.

### `profiles.checkin_weekday`

The column stays `int` (it is `int` in `0001_init.sql`) and gets the check `checkin_weekday between 1 and 7`, ISO 1 (Monday) to 7 (Sunday). A check passes on null, so a profile with no weekday is valid, and every profile has none today, because the wizard never writes it (Amendment 12). The migration (KEY-610) first sets any value outside 1 to 7 to null and raises a notice with the count and never a value (Zee, 2026-10-23), then adds the check, so it deploys safely whatever production holds. The grants of Amendments 3 and 4 are unchanged, so a client can still write the column, which the app does not do. A client can likewise still write `programs.next_checkin_date`, which Amendment 12 grants. The schedule runs on `programs.next_checkin_date` and the engine reads whatever is stored, so a stray weekday moves no check-in.

### The backstop

An hourly job that makes the check-in happen in the first hour of each user's local day, whether or not the app was opened (Q7). `pg_net` lets the database call the function and `pg_cron` runs it on a schedule.

- The extensions `pg_cron` and `pg_net` are created.
- The function `invoke_checkin_backstop()` is `security definer` with `set search_path = ''`, and execute is revoked from everyone. Its objects are schema-qualified (`net.http_post`, `vault.decrypted_secrets`). It reads two Vault secrets, `keylow_project_url` and `checkin_cron_secret`. `keylow_project_url` holds the base URL with no trailing slash, and the function appends `/functions/v1/run-checkin`. It posts `{ "mode": "backstop" }` there with the header `x-checkin-secret` set to the second secret, and no `Authorization` header. `net.http_post` gets an explicit `timeout_milliseconds` of 30000. It does nothing when either secret is missing, which is true of a local stack and of CI, so neither calls anything.
- The job is `cron.schedule('run-checkin-backstop', '17 * * * *', ...)`, calling that function. It runs at minute 17 of every hour. One run handles at most the oldest 200 due users (ADR 0002, Amendment 2), and the hourly cadence drains the rest.
- **The secrets are created by hand** in the hosted dashboard and never in a migration, because the repository is public. `checkin_cron_secret` holds the same value as the function secret `CHECKIN_CRON_SECRET` that `run-checkin` compares the header with. KEY-615 is that human step, and it comes before the job (KEY-616). No secret, URL or key is written in any file, issue or pull request.
- The function `run-checkin` is deployed with `verify_jwt = false` (ADR 0002, Amendment 2, "`run-checkin`"). CI serves the functions with `--no-verify-jwt`, so the hosted gateway check, that one hourly run answers 200 and not 401, is a post-deploy check for KEY-615 or KEY-625.
- The frozen "daily pg_cron backstop" of ADR 0002 is hourly by Q7.

### Health data

A snapshot and a targets row are health data, with their derived values: the expenditure estimate and its variance, the measurement, the trend weight, the targets and the basis (Zee, 2026-10-14, in the KEY-6 brief). They are collected because the engine uses them, and nothing beyond them is. A value from either table never appears in a log, an error report or an analytics event. Only row ids and counts do. `run-checkin` and the functions above log user ids, counts, durations and error codes, never a value. No client code reads, logs or reports the message or detail of a database error from these tables. An error carries the action and the code only. The migration, the seed and the tests neither log a value nor raise a notice with one. The replay harness runs on a fixture and never against production.

### Export and account deletion

There is no data export and no in-app account deletion today (Amendment 9, "Export and account deletion"). This amendment adds to the contract M7 will use:

- Export includes every column of every `expenditure_snapshots` row and every `targets` row of the user, ended and closed rows included, with their `measurement`, `basis` and `params`. The M7 export brief (KEY-7) must add both tables to its list, next to `programs` (Amendment 12). The `service_role` grant that an export path needs is M7's to add.
- Account deletion works through the `on delete cascade` foreign key from `auth.users` (`user_id` on both tables) and needs no code. Deleting a program, or a snapshot, sets the `program_id` and `expenditure_snapshot_id` of the rows that name it to null and deletes none of them.

### Terms

The Privacy Policy already lists "Your goals, your targets and your expenditure estimates.", in `packages/core/src/copy/legal.ts`, as Amendment 12 records. These two tables hold nothing that is not on that list, so no policy copy changes and `TERMS_VERSION` does not change.

### What this closes

From Amendment 12, "Open": the check-in weekday and `next_checkin_date` (the check, `record_targets` and ADR 0002, Amendment 2), the service role's grants on `programs` and on the two tables (above), and the prior for an account with no stats (ADR 0002, Amendment 2, which makes no snapshot without stats). The web wizard stays open.

### Known minor points

- Amendment 12 says the partial unique index on `programs (user_id) where ended_on is null` gives the cascade from `auth.users` an index on the referencing column. That is not exact. The partial index serves a lookup of `user_id` for active rows, but a cascade for a user who has only ended programs scans the table. It is minor, because `programs` is small and a user has few rows. The merged text of Amendment 12 is not changed, and this records the point.

### Open

- Zee may ask for Undo on edits (`update_entry`, `update_recipe`) later. That would need a stored previous-value snapshot, which is health data (flagged to Zee, 2026-10-26).

### Implemented by

- KEY-610, the migration for the tables: `expenditure_snapshots` and `targets` with their checks, the unique constraint and indexes (including the three foreign key indexes), the select-only grants and policies, the check on `profiles.checkin_weekday`, after setting any value outside 1 to 7 to null with a count-only notice, pgTAP (every policy, the exact privileges, each check and its accept and reject cases, the unique `(user_id, as_of_date)`, the one-current index, and the deletion cascade and the set null), and the regenerated `packages/db/src/types.gen.ts`.
- KEY-611, the migration for the writers: `record_checkin` and `record_targets`, the service role's reads, and pgTAP (the privileges of the two functions, `recorded` and `duplicate`, the rollback of a failed write, the schedule, the in-place replacement of a start snapshot, `start_conflict`, the target dates, and a hostile jsonb that names another user's `user_id`, `program_id` and `expenditure_snapshot_id`).
- KEY-616, the migration for the job: the extensions, `invoke_checkin_backstop()` and the schedule, with pgTAP that proves the job exists, runs at `17 * * * *` and that the function does nothing without its secrets. KEY-615 is the hand step that creates the secrets in the hosted project.
- KEY-612, KEY-613 and KEY-614, `run-checkin`, which calls the functions through the service role.
- KEY-617, the diary on live targets, and KEY-620, the api-client reads, which do not label a program's last row current after it ends.
- KEY-7 (M7), outside this amendment: the export, which must include both tables.

### Consequences of Amendment 13

The migrations (KEY-610, KEY-611 and KEY-616) create the tables, the checks, the indexes, the grants, the policies, the two functions, the check on `profiles.checkin_weekday` and the job, and `packages/db/src/types.gen.ts` gains `expenditure_snapshots` and `targets` and the two functions. Core, the functions and the api-client build to the numbers above and to ADR 0002, Amendment 2. The M7 export brief must add both tables. Any further deviation from the frozen Decision, from Amendments 1 to 12 or from this amendment needs an Amendment 14 before the migration or code that implements it lands.

## Amendment 14 (The assistant: conversations, turns, messages, actions, usage, entitlements, consent and a recipe link, 2026-10-26)

### Status

Recorded on 2026-10-26 under KEY-662, part of KEY-185 (the M8 brief, with its Amendment 1 and Amendment 2). It is the data side of ADR 0006, which holds the decisions and their reasons. The frozen Decision lists none of these tables, so by the rule at the top of this ADR they need an amendment before their migrations. KEY-664, KEY-665 and KEY-666 build it and cite it. This amendment adds six tables (`assistant_conversations`, `assistant_turns`, `assistant_messages`, `assistant_actions`, `assistant_usage`, `entitlements`), one view (`assistant_usage_daily`), three functions (`assistant_spend_this_month`, `assistant_access`, `has_entitlement`), two columns on `profiles` and one on `recipes`. It adds no embedding column, because semantic food search is deferred to Housekeeping (ADR 0006). The remaining details are interpretations made for implementation. They are, in full:

- the column types, defaults and checks that the brief does not give, and the names of the columns that Amendment 2 of KEY-185 and the contract do not fix.
- the turn statuses (`open`, `complete`, `clarify`, `confirm`, `stopped`, `failed`, `refused`), which are the values the app contract (`stopped`), the turn loop (KEY-682) and compaction (`complete`, `clarify`, `confirm`) name. They replace the three that KEY-662 first listed (`open`, `done`, `failed`), which cannot tell a finished turn from one that asked a question.
- that `assistant_actions.turn_id` and `assistant_actions.conversation_id` are both nullable and set null on delete, so an action outlives its conversation and its turns.
- that `assistant_usage.turn_id` has no foreign key and is not null, so deleting a conversation never lowers the month's spend.
- that `route` and `transport` are checked against the values named here (`recipe_parse` was added as an orchestrator decision, 2026-10-26).
- that a non-null `daily_turns` on a `free` or `plus` row is that row's daily limit, that null on such a row means the free default of 15, and that no daily cap is `unlimited` only. The column check is `> 0`.
- that the consent columns are written by the client, with the client's clock, unlike the terms columns of Amendment 3.
- that `save_recipe` is replaced so it carries `source_url`.
- the checks that pair the two compaction columns and the two consent columns, and the check on `recipes.source_url`.
- the indexes, including the ones on foreign keys and on `user_id`.
- that `updated_at` on `assistant_conversations` is set by the writer, because no trigger helper exists.
- that the 10 slots of a turn count write tool calls and not rows, and the two columns of `assistant_actions` that make that work (`target_ids` and `target_local_date`).
- that `assistant_messages` carries a `seq` per conversation for ordering.
- the privileges, the policies, the view's column names and the definition of `assistant_spend_this_month()` as a calendar month in UTC.
- that `assistant_consent_version` holds the `TERMS_VERSION` the person saw when they switched the assistant on (changed on 2026-11-07, see the addendum of that date).
- the column grants on `profiles` and `recipes` that carry the three new columns.
- the export and account deletion contract and the health data rules.
- that `TERMS_VERSION` does not change here (KEY-663 changes it).

Zee's answers of 2026-10-25 on KEY-662 settle the rest, and ADR 0006 records all thirteen. The ones that shape the data are Q3 (`recipes.source_url`), Q7 (15 free turns a day, and the `unlimited` plan with no daily cap), Q11 (conversations in the export and in account deletion) and Q13 (compaction, which adds two columns to `assistant_conversations`).

### Zee's rulings

Zee's words that shape these tables, 2026-10-25. The first and third are from his round 2 comment on KEY-662, and the second is quoted in KEY-185 Amendment 2 C:

> "I thought we could write our own MCP client that calls our own tool MCP server... It also kinda keeps us agnostic of the model."

> "Build a whole-account data export in M8, conversations included"

> "I feel also I'll learn more here."

The first is why `assistant_usage.transport` has the value `mcp_http`. The second is the export contract below. His round 3 comment on KEY-662 ("M7 builds the export, no export button in M8") is superseded by Amendment 2 C, which has the export built in M8. The third is why compaction is Ki-Lo's own and why `assistant_conversations` carries the note. Q7 added the `unlimited` plan, and Q3 the `recipes.source_url` column. Q10, no hand measures, adds no column.

Decided by the author of this amendment on reading the tickets and the plan, 2026-10-26, and confirmed or ruled by the orchestrator the same day. These are not Zee's rulings, and each is in the list above:

- **Turn statuses (orchestrator decision, 2026-10-26).** KEY-662 listed `open|done|failed`. The app contract says the function saves a partial reply with the turn status `stopped`, the turn loop stores `complete`, `clarify`, `confirm`, `stopped`, `failed` and `refused`, and compaction runs only after a turn that ended `complete`. A check of three values would reject all of that, so the check has seven.
- **An action outlives its turn.** KEY-662 gave `conversation_id` as "null on conversation delete" and said nothing of `turn_id`. Deleting a conversation deletes its turns, so a non-null `turn_id` could not survive it. Both are set null, as KEY-665 says for `turn_id`.
- **Spend survives a deleted conversation.** `assistant_usage.turn_id` has no foreign key and no `on delete`, because a key that cascaded would let a person lower the month's spend by deleting a conversation.
- **Slots count write tool calls, and two columns name what a call changed (orchestrator decision, 2026-10-26, built by KEY-665 for the columns and KEY-693 for `copy_day`).** `day_logs` has the key `(user_id, local_date)` and no `id`, so `target_id` cannot name a day, and a whole-day copy changes many rows in one call. `assistant_actions` therefore gains `target_local_date` and `target_ids`, and `turn_seq` 1 to 10 is one slot per write tool call. A `copy_day` of a whole day takes one slot whatever the entry count.
- **Recipe parse is a usage route (orchestrator decision, 2026-10-26).** KEY-698 makes one tool-less model call per recipe parse, so `assistant_usage.route` also allows `recipe_parse`, with transport `none`.
- **A null `daily_turns` row column (orchestrator decision, 2026-10-26).** The column check is `> 0`, because `consume_rate_limit` raises for a limit below 1. A non-null value on a `free` or `plus` row is that row's limit, and null on such a row means 15.
- **Consent is client-written (orchestrator decision, 2026-10-26).** The consent columns are set by the owner's client with the client's clock, a deliberate departure from the terms columns of Amendment 3, because consent here only gates the person's own use of the assistant.
- **`save_recipe` carries `source_url` (orchestrator decision, 2026-10-26).** See "`profiles` and `recipes`".
- **Message order.** A `seq` integer per conversation orders `assistant_messages`, because `created_at` can tie when one transaction stores several messages. The tables have a precedent for an explicit order column (`position` on `recipe_ingredients`, Amendment 8).
- **A null `daily_turns` is not a way round the quota.** `assistant_access` returns null for `unlimited` and for nothing else. A `free` or `plus` row whose column is null returns 15.

### `assistant_conversations`

| Column                      | Definition                                                                                                                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                        | `uuid primary key default gen_random_uuid()`.                                                                                                                                                            |
| `user_id`                   | `uuid not null references auth.users (id) on delete cascade`. No default, because no client inserts.                                                                                                     |
| `title`                     | `text`, nullable. M8 never writes it, so it is always null, and no screen shows it because the app shows one running conversation and no list.                                                           |
| `compaction_summary`        | `text`, nullable. The compaction note (ADR 0006), null until the first compaction. It holds foods and amounts, so it is health data.                                                                     |
| `compacted_through_turn_id` | `uuid`, nullable. The last turn the note covers. No foreign key: a turn only ever goes when its conversation goes, and a key from conversations to turns would make the two tables reference each other. |
| `created_at`                | `timestamptz not null default now()`.                                                                                                                                                                    |
| `updated_at`                | `timestamptz not null default now()`. Set by the writer when it stores a turn or a note, because no trigger helper exists. Compaction's compare-and-set reads it.                                        |

- The two compaction columns are null together or set together: `(compaction_summary is null) = (compacted_through_turn_id is null)`.
- An index on `(user_id, updated_at desc)`, which finds the newest conversation and serves the cascade from `auth.users`.
- Only the service role writes either compaction column, because `authenticated` has no insert or update.

### `assistant_turns`

| Column                 | Definition                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                   | `uuid primary key default gen_random_uuid()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `conversation_id`      | `uuid not null references public.assistant_conversations (id) on delete cascade`.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `user_id`              | `uuid not null references auth.users (id) on delete cascade`.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `user_message_id`      | `uuid not null`. The id of the user's message in `assistant_messages` that started the turn. No foreign key, because that row names this turn and a key each way would make the tables reference each other. The writer generates the id, stores the turn first, then the message.                                                                                                                                                                                                                 |
| `status`               | `text not null default 'open'`. Check: `status in ('open', 'complete', 'clarify', 'confirm', 'stopped', 'failed', 'refused')`. `open` while the turn runs. `complete` when it ended with an answer or a card, `clarify` when it ended with a question, `confirm` when it ended asking for a confirmation, `stopped` when the request was aborted, `failed` when an error ended it, and `refused` when the model stopped with a refusal. Both `failed` and `refused` send the `turn_failed` notice. |
| `pending_confirmation` | `jsonb`, nullable. The confirmation the turn is waiting on, as data: its id, the tool name, a hash of the input (KEY-670) and the words of the confirm button (`confirm_label`, such as "Delete 2 entries", fixed words and a count of rows), and no health value. Null otherwise.                                                                                                                                                                                                                 |
| `created_at`           | `timestamptz not null default now()`. The `mcp` function's turn binding measures its 5 minutes from here.                                                                                                                                                                                                                                                                                                                                                                                          |
| `finished_at`          | `timestamptz`, nullable. Null while the turn is open.                                                                                                                                                                                                                                                                                                                                                                                                                                              |

- An index on `(conversation_id, created_at)`, and one on `user_id` for the cascade from `auth.users`.

### `assistant_messages`

| Column            | Definition                                                                                                                                                                                                                    |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | `uuid primary key default gen_random_uuid()`.                                                                                                                                                                                 |
| `conversation_id` | `uuid not null references public.assistant_conversations (id) on delete cascade`.                                                                                                                                             |
| `turn_id`         | `uuid not null references public.assistant_turns (id) on delete cascade`.                                                                                                                                                     |
| `user_id`         | `uuid not null references auth.users (id) on delete cascade`.                                                                                                                                                                 |
| `role`            | `text not null`. Check: `role in ('user', 'assistant')`, the two roles of the Messages API. A `user` message holds the person's text or the tool results of that turn.                                                        |
| `content`         | `jsonb not null`. The raw Messages API content blocks as sent and received, so the next turn replays history unchanged and the cache holds. It holds what the person typed and what the tools returned, so it is health data. |
| `seq`             | `integer not null`. The message's place in its conversation, from 1, assigned by the writer. Unique `(conversation_id, seq)`. Replays read in this order, and `created_at` is never used to order.                            |
| `created_at`      | `timestamptz not null default now()`.                                                                                                                                                                                         |

- The unique key `(conversation_id, seq)` is the ordering index. There is also an index on `turn_id` for the cascade and one on `user_id`.

### `assistant_actions`

| Column              | Definition                                                                                                                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | `uuid primary key default gen_random_uuid()`.                                                                                                                                                                       |
| `user_id`           | `uuid not null references auth.users (id) on delete cascade`.                                                                                                                                                       |
| `conversation_id`   | `uuid references public.assistant_conversations (id) on delete set null`. Null once the conversation is deleted, so "What the assistant changed" keeps the row.                                                     |
| `turn_id`           | `uuid references public.assistant_turns (id) on delete set null`. Set null when the turn goes with its conversation.                                                                                                |
| `turn_seq`          | `integer not null`. The slot, 1 to 10, one per write tool call. Check: `turn_seq between 1 and 10`. Unique `(turn_id, turn_seq)`.                                                                                   |
| `tool`              | `text not null`. The tool name, such as `log_entry`.                                                                                                                                                                |
| `target_table`      | `text not null`. The table the write changed.                                                                                                                                                                       |
| `target_id`         | `uuid`, nullable. The id of the row a single-row write created or changed. Null while the slot is only reserved. No foreign key, because it names rows in different tables.                                         |
| `target_ids`        | `uuid[]`, nullable. The ids of the rows a multi-row write created or changed, such as the entries of a `copy_day` or the ids of a `delete_entry` that names several. Check: null, or `cardinality(target_ids) > 0`. |
| `target_local_date` | `date`, nullable. The diary day a write names: the day `set_day_complete` changed, and the target day of a `copy_day`. `day_logs` has no `id`, so a date is how an action names it.                                 |
| `target_updated_at` | `timestamptz`, nullable. The target's change time as the write left it, filled in when the write lands. Undo answers `undo_unavailable` when the target has changed since (KEY-670).                                |
| `created_at`        | `timestamptz not null default now()`.                                                                                                                                                                               |
| `undone_at`         | `timestamptz`, nullable. Set when the action is undone. It is also how an undo is recorded as a signal, since the replay set of real corrections is deferred (ADR 0006, Q6).                                        |

- **Ids and one date only.** No column can hold a nutrient, a weight, a quantity or free text beyond the tool name and the table name. The one date names a diary day and no value. A test lists the columns.
- **What Undo can restore** is set out in ADR 0006, Guards. It reads only ids and one date, never a value. `set_day_complete` records an action only when the call changed the day's state, and `update_targets` Undo is offered only when a programme was active (orchestrator decision, 2026-10-26).
- **Ten slots per turn, one per write tool call.** The unique key and the check are what the executor's reservation relies on (ADR 0006): parallel writes cannot take the same slot or an eleventh. The slots count tool calls and not rows, so a `copy_day` of a whole day, or a `delete_entry` that names several ids, takes one slot whatever the row count, and the rows are listed in `target_ids`. A row with `target_id`, `target_ids` and `target_local_date` all null is a reserved slot, and the executor deletes it when the write fails. This is orchestrator decision, 2026-10-26, built by KEY-665 (the columns) and KEY-693 (`copy_day`).
- **No check that a landed write names a target.** A reserved slot and a landed write differ only in whether the executor has filled a target in, and the database has no marker for "landed", so a check that one of the three is set would reject the reservation itself. The executor's tests assert it instead (KEY-670).
- Indexes: `(user_id, created_at desc)` for the changes list and the cascade, and `conversation_id` for the set null. The unique key leads with `turn_id`, so it serves that foreign key.

### `assistant_usage`

| Column                        | Definition                                                                                                                                                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                          | `uuid primary key default gen_random_uuid()`.                                                                                                                                                                                                                 |
| `user_id`                     | `uuid not null references auth.users (id) on delete cascade`.                                                                                                                                                                                                 |
| `turn_id`                     | `uuid not null`. The turn the model call belongs to. A compaction call carries the id of the turn it followed. No foreign key (see above).                                                                                                                    |
| `route`                       | `text not null`. Check: `route in ('describe_or_ask', 'compact', 'recipe_parse')`. `recipe_parse` is the tool-less structured call that reads a fetched recipe page (KEY-698). The coaching wave adds its own value in its own amendment.                     |
| `model`                       | `text not null`. The model id, such as `claude-haiku-5-5`.                                                                                                                                                                                                    |
| `input_tokens`                | `integer not null`. Check: `>= 0`.                                                                                                                                                                                                                            |
| `output_tokens`               | `integer not null`. Check: `>= 0`.                                                                                                                                                                                                                            |
| `cache_read_input_tokens`     | `integer not null`. Check: `>= 0`.                                                                                                                                                                                                                            |
| `cache_creation_input_tokens` | `integer not null`. Check: `>= 0`.                                                                                                                                                                                                                            |
| `cost_usd_micros`             | `bigint not null`. Check: `>= 0`. Millionths of a US dollar.                                                                                                                                                                                                  |
| `latency_ms`                  | `integer not null`. Check: `>= 0`.                                                                                                                                                                                                                            |
| `stop_reason`                 | `text`, nullable. The API's stop reason, null when the call failed before one arrived.                                                                                                                                                                        |
| `transport`                   | `text not null`. Check: `transport in ('mcp_http', 'none')`. `mcp_http` for a turn's model calls (route `describe_or_ask`), which reach their tools through Ki-Lo's MCP client. `none` for a compaction call and for a recipe parse call, which use no tools. |
| `created_at`                  | `timestamptz not null default now()`.                                                                                                                                                                                                                         |

- One row per model call. A turn with three tool rounds writes four rows.
- **The route check has been widened since.** Amendment 22 added `recipe_generate` and `plan_generate`, and Amendment 29 added `photo_read`. Amendment 29 holds the current list.
- **Counts only.** No column can hold text beyond the route, the model id, the stop reason and the transport. A test lists the columns.
- Indexes: `(user_id, created_at)` for the daily view and the cascade, and `(created_at)` for the monthly sum.

**`assistant_usage_daily`** is a view with `security_invoker = true`, one row per user per UTC day: `user_id`, `usage_date` (the UTC date of `created_at`), `turns` (the distinct `turn_id` of rows whose route is `describe_or_ask`, so compaction and recipe parse rows add tokens and cost but no turn), `input_tokens`, `output_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens` and `cost_usd_micros` (each the sum). Being `security_invoker`, it shows a person only their own rows.

**`assistant_spend_this_month()`** returns `bigint`, `security definer` with `set search_path = ''` and schema-qualified objects: the sum of `cost_usd_micros` over all users since the first instant of the current UTC month, and 0 when there are no rows. Execute is revoked from `public`, `anon` and `authenticated` and granted to `service_role` only. The `assistant` function compares it with `readLimit('ASSISTANT_MONTHLY_CAP_USD_MICROS', 10000000)` (ADR 0006).

### `entitlements`

| Column        | Definition                                                                                                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user_id`     | `uuid not null references auth.users (id) on delete cascade`.                                                                                                                                |
| `feature`     | `text not null`. Check: `feature in ('assistant')`.                                                                                                                                          |
| `plan`        | `text not null`. Check: `plan in ('free', 'plus', 'unlimited')`.                                                                                                                             |
| `granted_at`  | `timestamptz not null default now()`.                                                                                                                                                        |
| `expires_at`  | `timestamptz`, nullable. Null means the row does not expire.                                                                                                                                 |
| `source`      | `text not null`. Where the row came from. `manual` for a row Zee adds in the dashboard.                                                                                                      |
| `daily_turns` | `integer`, nullable. Check: null or `> 0`, because `consume_rate_limit` raises for a limit below 1. On a `free` or `plus` row, a non-null value is that row's daily limit and null means 15. |

- Primary key `(user_id, feature)`. It leads with `user_id`, so the cascade has an index.
- No row is inserted for any existing user. The free plan is a default, not a row.
- **Granting unlimited access** is one row in the Supabase dashboard table editor: `feature` `assistant`, `plan` `unlimited`, `source` `manual`, `expires_at` empty or a date. It takes effect on the user's next turn. Removing the row, or its expiry passing, restores the free plan.

**`assistant_access(p_user_id uuid)`** returns `table (plan text, daily_turns integer, source text)`, `security definer`, `set search_path = ''`:

- The user's unexpired `assistant` row wins (`expires_at` null or in the future). Without one it returns `('free', 15, 'default')`.
- For `unlimited` it returns a null `daily_turns` whatever the column holds, and null means no daily cap: the `assistant` function skips the per-user daily counter for that user. For a `free` or `plus` row with a non-null `daily_turns` it returns that value, and with a null one it returns 15, so null never means unlimited by accident.
- Execute is revoked from `public`, `anon` and `authenticated` and granted to `service_role` only.

**`has_entitlement(p_user_id uuid, p_feature text)`** returns `boolean`, defined the same way: true for the free default and for an unexpired row of that feature. Execute for `service_role` only.

### `profiles` and `recipes`

- `profiles.assistant_consent_at timestamptz` and `profiles.assistant_consent_version text`, both nullable and both null for every existing and new profile, so the assistant is off by default. A check, in the style of `profiles_terms_acceptance_paired` (Amendment 3), requires `(assistant_consent_at is null) = (assistant_consent_version is null)`. The version is the `TERMS_VERSION` the person saw when they switched the assistant on (changed on 2026-11-07, see the addendum of that date). The owner sets both to turn the assistant on and sets both to null to turn it off. The database does not know which version is current, as in Amendment 3. Unlike the terms columns of Amendment 3, which only the trigger and `accept_terms` write, these are written by the owner's client with the client's clock (a deliberate departure, orchestrator decision, 2026-10-26). Consent here only gates the person's own use of the assistant, so a client that claims a consent it did not give harms nobody but that person.
- **Column grants.** Amendment 3 made the `profiles` column lists explicit, and a column added later is not writable until its migration grants it. KEY-666 adds the two consent columns to the `update` grant on `profiles` for `authenticated`, and not to `insert`, because the signup trigger creates the row with both null. The existing `profiles_update_own` policy applies unchanged.
- `recipes.source_url text`, nullable, with the check `source_url is null or source_url ~ '^https?://'`, which refuses a `javascript:` address. It holds the page a recipe was imported from (Q3), since `recipes.notes` no longer exists (Amendment 8). The `recipes` grants are explicit column lists too, so KEY-666 adds `source_url` to both the `insert` and the `update` grant for `authenticated`, and the exact-privilege assertions in the recipes pgTAP change with it.
- **`save_recipe` carries it (orchestrator decision, 2026-10-26).** Recipes are saved through `public.save_recipe(uuid, jsonb, jsonb)` (Amendment 8), which builds each column from named keys, so a column grant alone would leave `source_url` unwritable. KEY-666's migration replaces that function, same signature, so that it reads an optional `source_url` key from the recipe object, validates it against `^https?://`, and on update keeps the stored value when the key is absent, as `is_archived` behaves. An explicit JSON null on update clears the link, and on create means no link. An absent key keeps it on update. KEY-666's pgTAP asserts both. The recipes pgTAP is updated with it.

### Privileges and row level security

In the style of Amendments 9, 12 and 13: `revoke all` on each table from `anon`, `authenticated` and `service_role`, then explicit grants. RLS is enabled on all six tables.

| Table                     | `authenticated`    | `service_role`                         |
| ------------------------- | ------------------ | -------------------------------------- |
| `assistant_conversations` | `select`, `delete` | `select`, `insert`, `update`           |
| `assistant_turns`         | `select`           | `select`, `insert`, `update`           |
| `assistant_messages`      | `select`           | `select`, `insert`, `update`           |
| `assistant_actions`       | `select`           | `select`, `insert`, `update`, `delete` |
| `assistant_usage`         | `select`           | `insert`                               |
| `entitlements`            | `select`           | `insert`, `update`, `delete`           |

- `anon` gets nothing on any of them. `authenticated` gets `select` on `assistant_usage_daily` and nothing else on the view.
- No client can insert or update any of these tables, so a client cannot write an action, a usage row, a plan, a turn, a message or a compaction note. The `assistant` function writes with the service client and filters every write by the user it has verified.
- A person deletes a conversation, and its turns and messages go by the cascade. There is no client delete on turns or messages, because a foreign key action does not run as the caller.
- Policies, as predicates, for `authenticated` and using `(select auth.uid())`: `<table>_select_own` on each of the six tables, `using user_id = (select auth.uid())`, and `assistant_conversations_delete_own`, `using user_id = (select auth.uid())`. Every table carries `user_id`, so no policy joins.
- Terms acceptance is not in the policies, as in Amendments 9, 12 and 13.

### Health data

A conversation is health data: the text a person typed, what the tools returned (diary rows, weights, targets), and the compaction note. They are owner-only under RLS, never written to a log, an error message, a Sentry event or an analytics event, and never in a committed fixture (the eval user's diary is synthetic). A turn's `pending_confirmation` holds an id, a tool name, a hash and the confirm button's words and no health value. `assistant_actions` holds ids and one diary date, and `assistant_usage` holds counts, and neither holds a health value. Conversation text is sent to Anthropic as a processor, which the Privacy Policy names (KEY-663).

### Export and account deletion

There is no data export and no in-app account deletion today (Amendment 9, "Export and account deletion"). This amendment adds to the contract:

- **Export (Zee, 2026-10-25, Q11).** Conversations are included in the data export. The whole-account export is built in M8, last, on the client under the user's JWT (KEY-707 and KEY-708). It includes every column of every row the user owns in `assistant_conversations`, `assistant_turns`, `assistant_messages`, `assistant_actions`, `assistant_usage` and `entitlements`, with `profiles.assistant_consent_at`, `profiles.assistant_consent_version` and `recipes.source_url` inside their tables, rows as stored. `authenticated` has `select` on all six, so it needs no `service_role` grant. The earlier amendments' line that the `service_role` grant an export path needs is M7's to add is moot for these tables, because KEY-707 reads under the user's JWT. Until it ships, conversations are within the privacy policy's manual export and deletion path (KEY-136).
- **Deleting conversations.** A person deletes all their conversations from Settings. Their turns and messages go with them, and their actions stay with `conversation_id` and `turn_id` null.
- **Account deletion** works through the `on delete cascade` foreign key from `auth.users` (`user_id` on every new table) and needs no code. It deletes the person's usage rows too, which lowers the month's spend by their share.

### Terms

These tables hold nothing the Privacy Policy does not already have to say once it names Anthropic. KEY-663 changes the policy's words and bumps `TERMS_VERSION` (Q8). This amendment changes no copy and no constant.

### What this closes

From ADR 0003, the decision (e) of KEY-185 (conversations stored per user, with row-level security, deletable, included in export and account deletion), and the entitlement seam of decision (a) (an `entitlements` table, a `has_entitlement` check, no billing).

### Open

- Zee may ask for Undo on edits (`update_entry`, `update_recipe`) later. That would need a stored previous-value snapshot, which is health data (flagged to Zee, 2026-10-26).

### Implemented by

- KEY-664, the migration for the conversations: `assistant_conversations`, `assistant_turns` and `assistant_messages` with the columns above (compaction columns included), the owner `select` and conversation `delete` policies, the service role's grants, the indexes, pgTAP (a person sees only their own rows, no client insert or update, delete cascades to turns and messages, the account cascade, never another person's note), and `types.gen.ts`.
- KEY-665, the migration for the actions and usage: `assistant_actions` with its slot key and check, `assistant_usage` with its counts, `assistant_usage_daily` and `assistant_spend_this_month()`, with pgTAP (the eleventh slot, the same slot twice, the actions kept when a conversation is deleted, the view's scope, the month's sum, no column that can hold health data), and `types.gen.ts`.
- KEY-666, the migration for access: `entitlements`, `assistant_access`, `has_entitlement`, the consent columns and their column grant, `recipes.source_url` and its grants, with pgTAP (the free default, a live and an expired row, `unlimited` with a null limit, the grants, the check on the link), the changed exact-privilege assertions, and `types.gen.ts`.
- KEY-670, KEY-681, KEY-682 and KEY-706, which write these tables (the executor reserves the slots, the gates read access and spend, the turn loop stores turns, messages and usage, compaction writes the note).
- KEY-707 and KEY-708, the whole-account export. KEY-663, the policy words and `TERMS_VERSION`.

### Addendum to Amendment 14 (`assistant_messages.display`, 2026-11-03)

Recorded under the KEY-686 review. The executor puts only a tool's model-facing `data` in the `text` of a result, and the card, the confirmation, the citation and the estimate live in the structured outcome that never reaches the model, so the raw `content` of a stored message can never rebuild the thread. `assistant_messages` therefore gains `display jsonb null`. On the user-role message that carries `tool_result` blocks it is a map keyed by `tool_use_id`, `{ [toolUseId]: { card?, confirm?, citation?, estimate?, undo? } }`, where `undo` is `{ actionId, previous, fingerprint }` from a training write's structured outcome (the previous value its Undo restores, ADR 0006, Amendment 1, added 2026-11-07), and `confirm` is `{ confirmationId, question, confirmLabel, cancelLabel, tone }` from the executor's `needs_confirmation` outcome and the write tool's words. It is null on every other message and is never replayed to the model, so the prompt cache is unaffected. It is health data, like `content`, and `undo` is the only place a previous value is kept: `assistant_actions` still holds ids and one date and never a value, and deleting a conversation deletes the value with it. The service role already holds `select`, `insert` and `update` on the table and the owner `select` policy covers every column, so no grant or policy changes. The migration adds the column only, inserts no row and applies to any data. The turn loop (KEY-682) writes it with the message, and `useAssistantConversation` (KEY-686) reads it.

### Addendum to Amendment 14 (`food_log_entries.updated_at`, 2026-11-03)

Recorded under KEY-688 (the assistant's diary write tools). This deviates from Amendment 1, which says "there is no `updated_at` on any table". The reason: Undo of `log_entry`, `delete_entry` and the card's "Undo is off" state both need to know whether the person changed an entry after the assistant did, and `assistant_actions.target_updated_at` can only hold an instant (Amendment 14: ids and one date, never a value). Before this addendum nothing on `food_log_entries` moved when an entry was edited: an edit rewrites `quantity`, `unit`, `portion_id`, `resolved_grams`, `snapshot`, `nutrients` and `logged_at`, and `created_at` never changes. Using `deleted_at` or `logged_at` as the stamp would miss an amount edit, and a multi-row delete stamps each row with its own client clock.

`food_log_entries` therefore gains `updated_at timestamptz not null default now()`, set to `now()` by a `before update` trigger (`food_log_entries_stamp_updated_at`, security invoker, empty `search_path`, execute revoked from every role). Every writer is covered, including a restore, and a client cannot choose the value: the column has no insert or update grant. One `update` statement over several rows gives them all the transaction's one `now()`, and the repo `softDeleteLogEntries` is written as one such statement, so a multi-row assistant action records one `target_updated_at` that equals every row's `updated_at`. The assistant's tools read the stamp back after the write and record it, and the changes list reads `updated_at` back through `assistantTargetSources`. A mismatch means the person changed the entry since, and Undo answers `undo_unavailable`.

It is not a health value. The migration adds one column with a default, so the existing rows are filled with the migration's time and it applies to a database that holds any data. No other table gains the column. `update_entry` has no Undo in M8, so it records the stamp only so that its changes row can read "changed since" like the others.

### Addendum to Amendment 14 (`assistant_consent_version`, 2026-11-07)

Recorded under KEY-883, for ADR 0006, Amendment 1 and KEY-885. This changes the meaning of one column and no schema. Amendment 14 says that `profiles.assistant_consent_version` holds the `TERMS_VERSION` the person saw when they switched the assistant on. From KEY-885 it holds `ASSISTANT_CONSENT_VERSION`, a date in core that moves only when the assistant's own consent words change, so a later change to the Terms does not switch the assistant off. The gate answers `consent_needed` when the stored version is older than the constant, and `assistant_consent_at` alone is no longer enough. The column is still `text`, the check that pairs the two consent columns still holds, and no migration, grant or policy changes. Existing rows keep their old `TERMS_VERSION` value, which reads as older, so every account that has the assistant on accepts again.

### Consequences of Amendment 14

The migrations (KEY-664, KEY-665 and KEY-666) create the tables, the checks, the indexes, the grants, the policies, the view, the three functions and the three columns, and `packages/db/src/types.gen.ts` gains them. Each migration copes with any data already in the database, since no row is inserted for an existing user and the new columns start null. The functions, the api-client and the screens build to these names and to ADR 0006. A change to a name here goes back into ADR 0006 in the same pull request.

## Amendment 15 (Shopping list, 2026-10-29)

### Status

Recorded on 2026-10-29 for Zee's request of the same day: "a shopping mode where I can add the ingredients of multiple recipes to a list and tick them off", leaving out the general store cupboard items (salt, pepper, soy sauce and the like) and keeping the bulky ingredients and the perishable herbs and vegetables. The frozen Decision names no shopping list, so by the rule at the top of this ADR the table needs an amendment before its migration. This amendment adds one table, `shopping_list_items`, and one function, `save_shopping_items`. The details are interpretations made for implementation, and Zee confirms them by approving the pull request that carries this amendment. They are, in full:

- one list per person, with no list table: every row belongs to its owner, and the list is the owner's rows.
- the columns, types, checks and indexes below, and the numbers in "The numbers".
- that an item keeps the name it had when it was added, so editing or renaming a food never changes the list, as a logged entry keeps its snapshot (Amendment 2).
- that which ingredients are store cupboard items is decided in core when a recipe is added, from the food's name first and its `food_group` as a hint, and is not stored. A store cupboard item the person chose to add anyway is an ordinary row.
- that a count of portions is kept only when every recipe that added the food used the same portion, and that the grams are always kept for an item that came from a recipe.
- that adding recipes merges into the open (unticked) row of the same food, that a ticked row is never merged into, and that an item typed by hand never merges. The merge is worked out in core (`planListMerge`) and written by one call of `save_shopping_items`, so it is all or nothing.
- that ticked rows stay until the person clears them, and that clearing deletes them.
- that the list needs a connection, so nothing about it is kept on the device.

The frozen Decision and Amendments 1 to 14 are unchanged. Amendment 1's `id` and `created_at` columns apply to the new table, as they do to every new table.

### The numbers

| What                                   | Rule                                          |
| -------------------------------------- | --------------------------------------------- |
| `name`                                 | Not blank, at most 200 characters             |
| `grams`                                | Null, or above 0 and at most 100000           |
| `portion_label`                        | Null, or not blank and at most 200 characters |
| `portion_count`                        | Null, or above 0 and at most 10000            |
| `sources`                              | A JSON array of at most 50 entries            |
| `position`                             | 0 or more                                     |
| Rows in one `save_shopping_items` call | At most 500                                   |

`portion_label` and `portion_count` are both null or both set. Core exports the same numbers from `packages/core/src/shopping/bounds.ts`. If they ever differ, this table wins.

### `shopping_list_items`

- `id uuid` primary key, default `gen_random_uuid()`.
- `owner_id uuid not null default auth.uid()`, references `auth.users (id) on delete cascade`.
- `food_id uuid`, nullable, references `foods (id) on delete set null`. Null for an item typed by hand. A food that is removed leaves its items as typed items with their names, so a delete never fails because of a list.
- `name text not null`, the food's name as the recipe froze it in its snapshot, or the typed words.
- `grams numeric`, nullable: the summed and scaled `resolved_grams` of every ingredient that added the item. Null for a typed item.
- `portion_label text` and `portion_count numeric`, both nullable, such as `1 medium` and `2`.
- `sources jsonb not null default '[]'`: the recipes that added the item, as `[{ "recipeId": uuid, "name": text }]`, each recipe once, in the order they were added. The name is frozen like the item's.
- `position integer not null`: the order of the list, new items at the end.
- `checked_at timestamptz`, nullable: when the item was ticked. Null is still to buy.
- `created_at timestamptz not null default now()`.
- Indexes: `(owner_id, position)`, which serves the list in order and the cascade from `auth.users`, and a plain index on `food_id`, which serves the foreign key check when a food is deleted (the reason Amendment 2 gives for the same index on log entries).

### `save_shopping_items(p_items jsonb)`

Adding recipes writes several rows at once: new rows, and open rows whose grams, count and sources grow. PostgREST's upsert writes every column it is sent in its update clause, `id` and `food_id` included, which the column grants below refuse by design, and separate calls would leave half a merge after a failure. So the write is one function. It takes an array of at most 500 objects with the keys `id`, `food_id`, `name`, `grams`, `portion_label`, `portion_count`, `sources`, `position` and `checked_at`, and does one `insert ... on conflict (id) do update` that changes only the updatable columns. A null `id` is a new row and gets a new id. Keys it does not know are ignored, so a caller cannot set `owner_id` or `created_at`.

It is `security invoker` with an empty `search_path`, so every policy below applies to its writes: an id that is another person's fails the update policy, a food the caller cannot see fails the insert policy, and any failure rolls the call back. Its refusals are `22023` with a message that states the rule and quotes no value. It returns nothing. `execute` is held by `authenticated` alone. It has no branch of its own beyond its input checks: what to merge is core's.

### Privileges and row level security

In the style of Amendments 9, 12 and 13: `revoke all` from `anon`, `authenticated` and `service_role`, then explicit grants. RLS is enabled.

- `authenticated`: `select` and `delete` on the table. `insert` on `id`, `owner_id`, `food_id`, `name`, `grams`, `portion_label`, `portion_count`, `sources`, `position` and `checked_at`. `update` on `name`, `grams`, `portion_label`, `portion_count`, `sources`, `position` and `checked_at`, so an item never changes owner, id or food.
- `anon` and `service_role` get nothing. Nothing server side reads the list.
- Policies for `authenticated`, using `(select auth.uid())`: `shopping_list_items_select_own`, `_update_own` and `_delete_own` on `owner_id = (select auth.uid())`, and `shopping_list_items_insert_own`, which also requires `food_id is null` or a food the caller can see, through an `exists` subquery that runs under the `foods` policy. The reason is the one `recipe_ingredients` gives: a foreign key is checked without row level security, so without it a person could point an item at another person's private food and learn whether an id exists.
- Terms acceptance is not in the policies, as in Amendments 9, 12 and 13.

### Health data

A shopping list reveals what a person cooks and eats, so it is treated as health data like the recipes it comes from. It is owner-only under RLS, and it is never written to a log, an error message, a Sentry event or an analytics event, and never in a committed fixture. A repository error names the action and the code only.

### Export and account deletion

- **Export.** The whole-account export (KEY-707 and KEY-708) includes every column of every row the user owns in `shopping_list_items`, rows as stored. `authenticated` has `select`, so it needs no `service_role` grant.
- **Account deletion** works through the `on delete cascade` foreign key from `auth.users` and needs no code.

### Terms

The list holds nothing the Privacy Policy does not already cover for recipes. This amendment changes no copy and no constant.

### Implemented by

- The migration `20261029030000_shopping_list.sql`: the table, its checks and indexes, the grants, the policies and `save_shopping_items`, with pgTAP in `shopping_list_rls.test.sql` (every policy, the exact privileges, the bounds, the merge in one call, the food visibility check and the account cascade) and the regenerated `packages/db/src/types.gen.ts`.
- Core, `packages/core/src/shopping/`: the numbers, `classifyIngredient`, `aggregateIngredients`, `planListMerge` and the row schemas. The words are in `packages/core/src/copy/shoppingList.ts`.
- The api-client repository `repos/shoppingList.ts` and its hooks, and the shopping list screens on web and mobile.

### Consequences of Amendment 15

The migration creates the table, the checks, the indexes, the grants, the policies and the function, and `packages/db/src/types.gen.ts` gains them. It inserts no row, so it copes with any database. Any further deviation from the frozen Decision, from Amendments 1 to 14 or from this amendment needs an Amendment 16 before the migration or code that implements it lands.

## Amendment 16 (A shared store of Open Food Facts search results, 2026-11-10)

### Status

Recorded on 2026-11-10 under KEY-937. Until now `off-search` wrote nothing: every search that passed the limiter called Open Food Facts, and most of the "Open Food Facts is busy" notices were Ki-Lo's own limiter answering `rate_limited`. This amendment adds one table, `off_search_results`, and one function, `store_off_search_results`, so that a search someone else already made costs nothing, and so that a stored answer is served when Open Food Facts fails or the limiter refuses. The frozen Decision names no such table, so by the rule at the top of this ADR it needs an amendment before its migration. The details are interpretations made for implementation, and Zee confirms them by approving the pull request that carries this amendment. They are, in full:

- that the table is a fourth exception to Amendment 1's `id` and `created_at` columns, because it is a keyed cache row that is replaced whole.
- that the row holds no user id, ever, and that the result is shared across people on purpose.
- that a row holds normalised candidates and not upstream hits.
- that the key is the cleaned search text (`normaliseOffSearchTerms`), and that text which cleans to fewer than 2 or more than 100 characters is neither read nor stored.
- that the table is bounded by a 14 day horizon, enforced by the writer in the same call and not by a scheduled job.
- the ages in "When a row can be served", the rule that a row exactly at a boundary counts as the older state, and the absence of a version column.
- that an empty row is reused for an hour and is never served as stale.
- that a row that does not parse is a miss.
- that a read or store failure never fails a search, and is reported once.
- the order of the steps in "How `off-search` uses the store", including that only a search that reaches Open Food Facts spends a limit.
- the new limit defaults of 30 and 120.
- that the stored search words are not personal data once detached from every person, so the table is not exported, is not touched by account deletion and changes no Privacy Policy copy.

The frozen Decision and Amendments 1 to 15 are unchanged, except that the two `off-search` rows of Amendment 1's limits table now carry the new defaults and say so. Amendment 1's `id` and `created_at` columns apply to every table but the exceptions it lists, and this table is now one of them.

### `off_search_results`

| Column       | Type                                                    |
| ------------ | ------------------------------------------------------- |
| `query_key`  | `text` primary key, with a check of 2 to 100 characters |
| `candidates` | `jsonb not null`, with a check that it is an array      |
| `fetched_at` | `timestamptz not null default now()`                    |

There is a plain index on `fetched_at`, which serves the horizon delete.

- **Why no `id` or `created_at`.** Like `rate_limits` and `food_source_data`, the row has a natural key. It is never edited, only replaced whole by the next successful search for the same words, so `fetched_at` is the only time that means anything and a surrogate key would be unused.
- **No user id, ever.** A row says only that someone in the world searched these words. Nothing links it to a person, a session or a device, and no later column may. The answer is shared across people on purpose, which is the point of the table. Until this amendment `off-search` wrote nothing, so this is the first time the function stores anything.
- **Normalised candidates.** The row holds what the function answers with: the list of candidates in the `offSearchResponseSchema` shape, at most 20. It is about 10 KB a row, and the row is ready to answer with and needs no second normalisation. Upstream hits are not stored.
- **The key.** It is the output of `normaliseOffSearchTerms`, so `Oat  Milk` and `(oat milk` share a row. Text that cleans to fewer than 2 characters would fail the check, and text that Unicode normalisation grew past 100 would too. Rather than let the store fail on those, the function neither reads nor stores them and searches as it did before. The length is counted in characters and not in UTF-16 units, as Postgres counts it.
- **Size.** The worst case is on the order of 150 MB, at 500 distinct queries a day held for 14 days. The real figure is far lower, because most days repeat most queries.

### Privileges and row level security

In the style of Amendments 9, 12 and 13: `revoke all` from `anon`, `authenticated` and `service_role`, then explicit grants. RLS is enabled with no policies.

- `anon` and `authenticated` hold no privilege on the table or the function.
- `service_role` holds `select` on the table and nothing else, so it cannot insert, update or delete a row directly. Every write goes through the function.

### `store_off_search_results(p_query_key text, p_candidates jsonb, p_keep_seconds integer)`

- `security definer`, `set search_path = ''`, `volatile`. `execute` is revoked from `public`, `anon` and `authenticated` and granted to `service_role` only, like `consume_rate_limit`. A caller able to execute it could fill the store with chosen answers.
- It upserts the row for `p_query_key` with `candidates = p_candidates` and `fetched_at = now()`, so a repeat store moves `fetched_at`.
- In the same call it deletes at most 100 rows whose `fetched_at` is older than `p_keep_seconds` before now, oldest first. There is no `pg_cron` in this project, and `consume_rate_limit` already cleans up after itself in the same way. A backlog is therefore cleared 100 rows a store, which is far faster than rows arrive.
- It refuses, with `22023` and a message that quotes no value, a `p_candidates` that is not a JSON array and a `p_keep_seconds` below 1. A null or out of range key fails the table's own checks.
- The horizon is not in the database. The function passes it from core (`OFF_SEARCH_KEEP_SECONDS`, 14 days), so it can move without a migration.

### When a row can be served

These are pure functions of the row's age and its candidate count, in `packages/core/src/foods/offSearchStore.ts`. The caller passes `now`, because core never reads the clock.

| Row            | Age                 | State      |
| -------------- | ------------------- | ---------- |
| Has candidates | under 24 hours      | fresh      |
| Has candidates | 24 hours to 14 days | stale      |
| Empty          | under 1 hour        | fresh      |
| Empty          | 1 hour or more      | not usable |
| Anything       | 14 days or more     | not usable |

- A row exactly at a boundary counts as the older state, as `offFreshness` does at 90 days. A `fetched_at` that cannot be read is not usable.
- A day matches the proposal in KEY-132, and it is short enough that a change to the normaliser or the candidate shape reaches every row by itself. So there is no version column.
- An empty row is never served as stale, because "no results" in place of a failure would be a lie. A fresh empty row is a real answer for an hour, because Open Food Facts did answer.
- Every row read is checked with `offSearchResponseSchema.safeParse`. A row that does not parse is a miss and never a 500, which is what lets the candidate schema change later.

### How `off-search` uses the store

In this order:

1. Authenticate and validate. Clean the words. Words that clean to nothing answer `{candidates: []}`, with nothing read, charged or called.
2. Read the row. A read failure is reported once and treated as a miss. It never fails the search.
3. A fresh row is answered. No limit is charged and Open Food Facts is not called.
4. Charge the limits. If a charge is refused and a stale row exists, answer the stale row with 200. If none exists, answer the 429 as before.
5. Call Open Food Facts, with the one short retry of KEY-936.
6. On success, store, then answer. A store failure is reported once and the search still answers. A failure is never stored, so a failed search leaves the old row and its `fetched_at` as they were.
7. On failure with a stale row, answer the stale row with 200. `reportError` has already fired for the failure, so outages stay visible in Sentry. With no stale row, answer the error as before.

The response contract is unchanged. A stale answer looks like any other answer.

### Limits

Only a search that reaches Open Food Facts is charged now, so the defaults rise and the table in Amendment 1's `rate_limits` section carries them:

| Environment variable          | Default per minute |
| ----------------------------- | ------------------ |
| `OFF_SEARCH_PER_USER_PER_MIN` | 30                 |
| `OFF_SEARCH_GLOBAL_PER_MIN`   | 120                |

30 means a new, uncached, settled search every two seconds for a whole minute, which typing does not do, and it stays out of reach while the client still searches after 250 ms of quiet. 120 is two a second to Open Food Facts. The limits were not raised before KEY-936 moved the search to Search-a-licious, because `/cgi/search.pl` allows 10 requests a minute per IP. Both stay environment variables. The test configuration keeps its small per-user value.

### Health data

Search words are not health data on their own, and here they are detached from every person. No log or report written by Ki-Lo carries the words: not a log line, an error message, a Sentry event or an analytics event. The function reports a failure by its name and code, never by the words or the database's message. The platform's own request log does carry them, because the function reads a row with a PostgREST `GET` filtered on `query_key`, so the read URL holds the words. That is no new exposure, since the same words already go to Open Food Facts.

### Export and account deletion

- **Export.** The table is not part of the whole-account export (KEY-707 and KEY-708), because no row belongs to an account.
- **Account deletion** does not touch it, for the same reason.

### Terms

The store holds words typed into a food search, with nothing that identifies who typed them. This amendment changes no copy and no constant, and Zee's approval of it also confirms that the Privacy Policy needs no change.

### Implemented by

- The migration `20261110120000_off_search_results.sql`: the table, its checks and index, the grants and `store_off_search_results`, with pgTAP in `off_search_results.test.sql` and the regenerated `packages/db/src/types.gen.ts`.
- Core, `packages/core/src/foods/offSearchStore.ts`: the ages, `offSearchRowState`, `readStoredOffSearch` and `offSearchQueryKey`, with tests at both sides of every boundary.
- The `off-search` function: reading, charging only misses, storing and the stale fallbacks.

### Consequences of Amendment 16

The migration creates the table, the index, the grants and the function, and `packages/db/src/types.gen.ts` gains them. It inserts no row, so it copes with any database and needs no reset. Deploying it does nothing until the limits in production are removed or raised, so the deploy check is to list the secret names with `supabase secrets list` and remove `OFF_BASE_URL`, and remove or raise `OFF_SEARCH_PER_USER_PER_MIN` and `OFF_SEARCH_GLOBAL_PER_MIN`, if any is set. Any further deviation from the frozen Decision, from Amendments 1 to 15 or from this amendment needs a later amendment before the migration or code that implements it lands.

## Amendment 17 (Every food keeps one default portion: atomic portion writes, 2026-11-10)

### Status

Recorded on 2026-11-10 under KEY-946, which came from the close-out review of KEY-935. KEY-934 gave every existing food a default portion through a generated migration, and nothing kept it that way. A food with no default opens on a silent 100 g. Four gaps remained: `createFood` wrote the food and then its portions as separate requests, so a failed portions insert left a food with none. `replaceFoodPortions` deleted and then inserted as separate requests, so a failed insert left a healthy food with none. `store_off_product` refused a second default but not none. A bulk import inserted foods and nothing else. This amendment adds

- that a person's own food and its portions are written in one transaction, by two security invoker functions.
- that `store_off_product` refuses a portions list with no default.
- the invariant that every food, of any source, has exactly one default portion, and how it is kept.
- one service role function that gives a default to every food that has none, which the food imports call.

The frozen Decision and Amendments 1 to 16 are unchanged, except for one pointer in Amendment 7. Its statement that an empty portions array is valid is superseded by this amendment. No table, column, index, policy or grant changes. The remaining details are interpretations made for implementation. They are the error codes, the choice of `P0002` for a food that is not visible, and the choice to answer another person's food and a missing food the same way. Zee confirms them by approving the PR that carries this amendment.

### The invariant

Every row of `foods`, whatever its `source`, has exactly one `food_portions` row with `is_default`. The one-per-food half is the partial unique index of Amendment 1. The at-least-one half was a one-off backfill (KEY-934) and is now kept by the writers below. The database does not enforce the at-least-one half with a constraint, because a food is inserted before its portions and a deferred constraint trigger would add a cost to every food write. The functions and the import step enforce it instead, and a pgTAP test creates its own foods of every source and asserts it.

### `replace_food_portions(p_food_id uuid, p_portions jsonb)`

- `security invoker`, `set search_path = ''`, `volatile`, returning `jsonb`, the stored portions in order as an array of `food_portions` rows. `execute` is revoked from `public` and `anon` and granted to `authenticated`. Row level security and the `delete` and `insert` grants of Amendment 1 apply exactly as they did to the two requests it replaces.
- `p_portions` is an array of `{ label, grams, ml, is_default }`, stored in the order sent, with `position` set from that order and `owner_id` set from the food. It must hold exactly one default, so an empty list and a list with no default are refused with `22023`, as is one that is not an array.
- A food the caller cannot see is `P0002`. Another person's food and a missing food answer the same way. A food with no owner is `42501`. Anything a table refuses, such as a portion with both grams and ml, is the table's own error.
- It deletes the food's portions and inserts the new ones in one transaction, so a failed insert rolls the delete back and the old portions stay. This is the delete and reinsert pattern of Amendment 1 and Amendment 2, so every portion still comes back with a new id and `portion_id` on a log entry still clears through `on delete set null`.

### `create_food(p_food jsonb, p_portions jsonb)`

- `security invoker`, `set search_path = ''`, `volatile`, returning `jsonb`. The grants are those of `replace_food_portions`.
- `p_food` carries the columns the form writes plus `source` and `owner_id`. The insert lists a subset of the columns Amendment 1 grants to `authenticated`: the ones the form writes, plus `source`, `owner_id` and `micros`. It leaves out `food_group` and `deleted_at`, and no other key of `p_food` is read. Row level security decides who may write the food, so a source other than `user` or another person's `owner_id` is `42501`. `micros` defaults to `{}`.
- It then calls `replace_food_portions`, so the same rules apply to the portions. It returns `{ food, portions }`, the stored food without the generated `search` column and its portions in order.
- A failure anywhere rolls back the whole call. A failed create leaves nothing behind, neither a food nor a food with no portions.

`FoodsPartialWriteError` stays for `updateFood`, which still changes the food row and then replaces its portions as two calls. It now means the food was updated and its previous portions were kept, never that portions are missing. `createFood` no longer throws it.

### `store_off_product`

It now also refuses, with `22023` and the message "store_off_product needs a default portion", a portions list that has no default, an empty list included. It still refuses more than one default. This supersedes the part of Amendment 7 that said an empty array is valid and clears the food's portions. The refusal happens before anything is written, so a refused refresh leaves the stored product as it was. The `off-product` function always sends one default, because `deriveOffPortions` in core ends on an estimate.

### `give_foods_default_portions(p_food_ids uuid[] default null)`

- `security definer`, `set search_path = ''`, `set row_security = off`, returning `void`. `execute` is revoked from `public`, `anon` and `authenticated` and granted to `service_role` only. It writes global portions, which no signed in role may. `replace_food_portions` and `create_food` are also granted to `service_role` explicitly, so no privilege check relies on default privileges.
- `p_food_ids` limits it to those foods, and null means every food. Each of the four statements carries the same filter, `p_food_ids is null or <food id> = any (p_food_ids)`. A bulk import passes the ids it wrote, so it never gives a default to a food it did not write, which matters on a stack shared by several test suites. The estimated portions migration and seed carry no filter, because they run on every food.
- Its body is the four statements of `20261110210000_estimated_portions.sql`, generated from the estimate table in `@keylow/core` by `emit-estimated-portions.ts --function`. A food of any source that has portions and no default promotes its first portion, a shared default that is only a measure is relabelled, a CoFID food with no default gets the row of its food group, and any food with no portions gets the row for its energy. A food that already has a default keeps it, nothing is deleted and running it twice changes nothing.
- A change to the estimate table is a new generated migration that replaces the function. A unit test regenerates the newest one from core and fails when they differ.
- `pnpm --filter @keylow/db import:cofid import` against a database calls it with the ids of each batch right after that batch is written, so the foods of a run that later fails are already defaulted, and a failure of the call leaves the run unfinished. `import:usda emit-migration` ends the migration it writes with a call with no ids. The CoFID `--emit-sql` seed does not call it, because the curated portions of seed 30 bring their own default and the table allows one per food, so seed 90 gives the rest after every seed has loaded.

### Consequences of Amendment 17

Two migrations add the three functions and replace `store_off_product`. They insert no row, so they are safe on live data, and existing foods are already defaulted by KEY-934. Nothing runs `give_foods_default_portions()` at deploy time. `packages/db/src/types.gen.ts` gains the three functions. A caller outside this repository that sends `store_off_product` an empty portions list is refused from this migration on.

## Amendment 18 (Restaurant foods: the restaurant source and the per portion basis, 2026-11-10)

### Status

Recorded on 2026-11-10 under KEY-939 for Zee's rulings of the same day. On a note that each restaurant food should not need a line saying Ki-Lo is not connected with the chains: "You don't need to add a 'not connected to these companies' line." On the default: "You have to launch with it. I don't care if fast food etc has 100g, you always eat the standard portions so it's more important that everything has standard default portions. 100g means nothing and shouldn't be the default."

So KFC, Burger King and Nando's are in, every restaurant food opens on its standard portion, and where a chain publishes no weight, none is invented.

The frozen Decision names no restaurant source and only two bases, so by the rule at the top of this ADR the enums need an amendment before the migrations that change them. The two food shapes, the five rules and the reading of the snapshot below are interpretations. Zee confirms them by approving the pull request that implements this amendment.

The frozen Decision and Amendments 1 to 17 are unchanged except where "What this supersedes" says so.

### The enums

- `food_source` gains `restaurant`. It already holds `usda`, which KEY-757 added in `20261029000000_food_source_usda.sql` without an amendment, so this amendment records it too. The type reads `off`, `cofid`, `user`, `usda`, `restaurant`.
- `nutrient_basis` gains `per_portion`. It reads `per_100g`, `per_100ml`, `per_portion`.

Both values are added by their own migration, `20261111000000_restaurant_enums.sql`, which holds nothing else, because a new enum value cannot be used in the transaction that adds it. A client that does not know a value fails every search that returns it, because `foodSourceSchema` and `nutrientBasisSchema` are closed enums. So web must be deployed and the mobile update published before any restaurant row exists.

### The two shapes

A restaurant food is stored in one of two shapes.

| The chain publishes a weight | `basis`       | Nutrient columns                                                          | Default portion                                       |
| ---------------------------- | ------------- | ------------------------------------------------------------------------- | ----------------------------------------------------- |
| Yes                          | `per_100g`    | Per 100 g, worked out from the chain's per portion figures and the weight | "1 burger", with its grams                            |
| No                           | `per_portion` | The values of exactly one portion, as the chain publishes them            | "1 bucket", with no grams and no ml (a count portion) |

Both open on the portion. Only the second needs anything new.

Rejected: a nominal 100 g portion that carries per portion values under `per_100g`, because it stores a weight that is false and every caption, gram chip and recipe yield would then show it or hide it. An estimated weight, because Zee ruled it out and the repository holds only facts. `per_portion` for every restaurant food, because it would lose the gram chip and recipe use for the foods that have a real weight, for no gain.

### The rules for `per_portion`

1. The nutrient columns of a `per_portion` food are the values of one default portion.
2. Only a restaurant food may be `per_portion`. The check `foods_per_portion_only_restaurant` is `basis <> 'per_portion' or source = 'restaurant'`. A person cannot create one, because the column grants and policies already allow only `source = 'user'` rows, and this check refuses the basis for those. Widening it later is a new amendment.
3. Its only portion is a count portion: one `food_portions` row, the default, with `grams` and `ml` both null. The table's check is now `food_portions_at_most_one_of_grams_ml`, `num_nonnulls(grams, ml) <= 1`, replacing `food_portions_exactly_one_of_grams_ml`, whose name would no longer be true. A trigger, `food_portions_size_matches_basis`, on `food_portions` insert and update, refuses a portion with neither on a food that is not `per_portion` and a portion with either on one that is. Row level security lets a person write portions on their own foods, so a check alone would let them store a weightless portion. The trigger runs as the caller, so it binds the service role as well. It holds no `execute` privilege for anyone, as firing a trigger needs none.
4. It is logged only as a count of portions: the unit `portion` and a quantity such as 0.5, 1 or 2. Never g, ml, oz or fl oz, because there is nothing to convert from. Core's `resolveQuantity` throws a `RangeError` for any other unit.
5. It is never a recipe ingredient. A recipe's weight and yield are sums of grams, and `recipe_ingredients.resolved_grams > 0` already refuses it in the database. Core's `canBeRecipeIngredient` is false for it, so the ingredient search and the assistant's recipe import leave it out and nobody reaches the database error. This rule is temporary. Zee ruled on 2026-11-10 that a per portion food may later be an ingredient counted in portions, with such a recipe logged by servings only. That is KEY-944, and it needs its own amendment and lifts both the check and `canBeRecipeIngredient`, which is the one place in core that holds the filter.
6. `day_totals` needs no change. It sums each entry's `nutrients`, which core computes at write time as it does now.

### The snapshot

The snapshot stays version 1. The change is additive, so a stored v1 snapshot of any existing shape parses unchanged, no logged entry changes, and `NUTRITION_ENGINE_VERSION` stays.

- `basis` may be `"per_portion"`. `per100` then holds the values of one portion. The field name is loose for this basis. Renaming it would be a version 2 snapshot with an upgrade step, which is not worth it for one basis.
- `snapshotPortionSchema` gains a third member, `{ label }` with no `grams` and no `ml`. It is valid only for this basis, and this basis allows only it, with the unit `portion`.
- `resolvedGrams` is `0` and means "no weight". No copy shows it for this basis, and a logged entry's `resolved_grams` column repeats it.
- `density` is null.

Core computes the numbers through one helper, the scale of a basis: the amount over 100 for `per_100g` and `per_100ml`, and the count for `per_portion`. `scaleNutrients` and everything that calls it use it.

### What this supersedes

- Amendment 1's `food_portions` check `num_nonnulls(grams, ml) = 1`, as rule 3 above says. A portion has exactly one of `grams` and `ml` unless its food is `per_portion`.
- Amendment 2's statement that a snapshot `portion` is `{ label, grams }` or `{ label, ml }`, and the check it mirrors. A snapshot `portion` may also be `{ label }`, for the basis `per_portion` only.

### The default portion

Amendment 17's invariant, that every food has exactly one default portion, holds for a `per_portion` food through its count portion, which is its default. The statements that give a food a default (the generated estimated portions migration, the seed and `give_foods_default_portions`) never give a `per_portion` food an estimate, because it has no weight to size one from. Promoting the first portion of a food that has portions and no default still applies to it, and the relabel of a measure only default cannot match a count portion. The estimate statement for a food with no portions at all now carries `food.basis <> 'per_portion'`. By Amendment 17's own rule that a change to the estimate generator is a new generated migration, this is `20261111000200_estimated_portions.sql`, with `20261111000300_give_foods_default_portions.sql` replacing the function and the seed regenerated. In core, `estimatedPortion` throws for the basis, and `isGeneratedEstimate` and `isOurEstimate` never take its count portion for an estimate, so the assistant never marks it as one.

### Data sources credit

The About screen credits restaurant food as one more data source, "Restaurant chains' published nutrition", with the sentence "Nutrition for restaurant food comes from each chain's own published figures." It has no licence and no address, because no single chain is the source. There is no line saying Ki-Lo is not connected with the chains, by Zee's ruling above.

### Implemented by

- The migrations `20261111000000_restaurant_enums.sql` and `20261111000100_restaurant_data_model.sql` (the check, the relaxed check and the trigger), then the generated `20261111000200_estimated_portions.sql` and `20261111000300_give_foods_default_portions.sql` and the regenerated seed `90_estimated_portions.sql` (see "The default portion"), with pgTAP in `restaurant_data_model.test.sql` and the regenerated `packages/db/src/types.gen.ts`.
- Core: the two enums, the count portion in `foodPortionSchema` and `snapshotPortionSchema`, `scaleOfBasis`, `resolveQuantity`, the snapshot builders, the serving of a search hit, the picker's amount and its starting amount, "log again", the wording of the basis and of a portion with no size, `describeFoodSource` and the Common foods group, and `canBeRecipeIngredient`.
- The credit in `DATA_SOURCE_ATTRIBUTION`, drawn by the About screens on mobile and web.

### Consequences of Amendment 18

No row of either new value exists until the restaurant foods ticket (KEY-940) loads them, so the migrations cope with any database and a reset is not needed. The screens that show and log a per portion food, and the assistant's reading of one, are KEY-942. Any further deviation from the frozen Decision, from Amendments 1 to 17 or from this amendment needs an Amendment 19 before the migration or code that implements it lands.

## Amendment 19 (A recipe may hold a food per portion: servings only recipes, 2026-11-11)

### Status

Recorded on 2026-11-11 under KEY-944 for Zee's ruling of 2026-11-10. Offered "A recipe that includes a KFC bucket adds the bucket's calories and macros as usual, but adds nothing to the recipe's weight. Any recipe holding one of these foods is logged by servings only", with the cost that grams of such a recipe cannot be weighed out, Zee replied: "Yeah that's fine. Serving is way more natural and important anyways".

This amendment lifts rule 5 of Amendment 18, that a food per portion is never a recipe ingredient. It removes the check that refused it and core's `canBeRecipeIngredient`, which was the one place in core that held the screens' filter. The frozen Decision and Amendments 1 to 18 are unchanged except for that rule. The remaining details are interpretations made for implementation. They are, in full: the checks below, the choice that `per100g` stays an object of null values and is not itself null, the refusal of a cooked weight by core and by `save_recipe`, the shape of the relaxed snapshot, the units a servings only recipe offers, the shopping list rule, and the wording of the cooked weight sentence. Zee confirms them by approving the pull request that carries this amendment.

### Definitions

- A weightless ingredient is an ingredient whose snapshot has `basis: "per_portion"`.
- A servings only recipe is a recipe with at least one weightless ingredient.

### The ingredient row

- `recipe_ingredients_resolved_grams_check` is now "`resolved_grams > 0 and resolved_grams <= 100000`, or `resolved_grams = 0` when `snapshot ->> 'basis'` is `per_portion`". A snapshot with no basis reads as not per portion, so a row of 0 grams with one is still refused.
- A new check, `recipe_ingredients_per_portion_is_portion_check`, requires the unit `portion` for such a row. Both read only the row, so they are plain checks. The 0 matches the `resolvedGrams` of the food snapshot of Amendment 18.
- `save_recipe` refuses a non-null `yield_grams` when any ingredient sent is weightless, with `22023` and a message that quotes no value. The cached `computed` stays written by the client and is not verified, as Amendment 8 says.
- `day_totals`, `food_log_entries` and the shopping list need no column change. Existing rows all have grams above 0, so no stored row changes.

### The cache

`recipes.computed` gains the key `servingsOnly: boolean`. A cache written before this amendment has no key and reads as false (a zod default), so no stored recipe changes. When it is true:

- `total` counts every ingredient. A weightless one counts its portions times its per portion values, through the basis scale of Amendment 18.
- `totalGrams` is the weight of the weighed ingredients only. It is no longer the recipe's weight.
- `effectiveGrams` is 0 and `per100g` has every key null. `yieldGrams` must be null, and core's `computeRecipe` throws for one.
- `perServing` is `total / servings` as before.

A recipe with no weightless ingredient computes exactly as before, the golden recipes are unchanged and `NUTRITION_ENGINE_VERSION` stays. Scaling a recipe scales portion counts. The recipe card and view show no grams of a serving, no cooked weight and no values per 100 g.

### Logging a servings only recipe

- The diary offers the unit `serving` only, with any quantity above 0. Grams are refused in core.
- The recipe snapshot stays version 1 and the change is additive. `effectiveGrams` may be 0 only together with the new optional `servingsOnly: true`, and then the unit is `serving`. `resolvedGrams` is 0. The nutrients are `total x quantity / servings`, the existing serving path. Old snapshots parse unchanged, and editing an entry recomputes from its snapshot alone and keeps the unit `serving`.
- No copy writes grams for such an entry: "1 serving", "0.5 servings".
- A recipe as an ingredient of another recipe does not exist, because `recipe_ingredients` holds foods only. There is nothing to change.

### The editor

A recipe with a weightless ingredient shows no Cooked weight field. A cooked weight typed before such an ingredient was added is kept, the save is refused, and the field shows "Remove the cooked weight. A recipe with a restaurant food is logged by servings." through its error slot. Nothing is cleared silently.

### The shopping list

Adding a servings only recipe leaves out its weightless ingredients, as store cupboard items are left out, because a restaurant bucket is not bought in a shop. Its weighed ingredients are added as usual.

### The assistant

`create_recipe` and `update_recipe` accept a weightless food counted in portions and refuse grams or millilitres of it. `get_recipes` reports `servings_only` and no grams. Logging a recipe through the assistant is by servings. `importRecipeFromUrl` keeps skipping weightless foods, because a web recipe is home cooking and a match to a chain's item would be wrong far more often than right.

### Implemented by

The migration `20261111070000_recipe_weightless_ingredients.sql` with pgTAP in `recipe_weightless_ingredients.test.sql`. Core: `computeRecipe`, `recipeComputedSchema`, `recipeIngredientSchema`, `recipeSnapshotSchema`, `withRecipeQuantity`, `recipeCardOf`, `recipeViewOf`, `validateRecipeDraft`, `showsCookedWeight`, `recipeUnitsOf` and `aggregateIngredients`. The recipe editor, the recipe view and the recipe amount step on phone and web.

### Consequences of Amendment 19

No column, table or enum changes, so `packages/db/src/types.gen.ts` is unchanged. A client that does not know `servingsOnly` reads such a recipe as one with no cooked weight and an `effectiveGrams` of 0, which its grams chip would refuse to log, so phone and web ship together. Any further deviation from the frozen Decision or from Amendments 1 to 18 needs an Amendment 20 before the migration or code that implements it lands.

## Amendment 20 (Restaurant foods: macros estimated from a dish's ingredients, 2026-11-11)

### Status

Recorded on 2026-11-11 under KEY-955 for Zee's ruling of the same day. Nando's UK publishes one energy figure per item and no protein, fat, carbohydrate, sugars, fibre or salt (see `data/restaurants/VERIFICATION.md`), so under the rule of KEY-940 it had no complete row. On leaving it at calories only: "nah it needs macros, i want you to estimate it based on ingeridents".

Amendment 19 is KEY-944's and is not on `main` yet, so this one is numbered 20. The frozen Decision and Amendments 1 to 18 are unchanged. The key, the method and the marking below are interpretations. Zee confirms them by approving the pull request that carries this amendment.

### The `quality` key

`foods.quality` gains one key, `macros_estimated`, a boolean. Like every other key it is optional, and absent reads as false, so `'{}'` stays the neutral value. It is true for a food whose energy is as the chain publishes it and whose protein, fat, saturates, carbohydrate, sugars, fibre and salt were estimated from the dish's ingredients. The key set in Amendment 1 is the frozen list, and this adds to it. The zod `foodQualitySchema` in `@keylow/core` stays the source of truth and gains the same key. No column, constraint or grant changes, because `quality` is `jsonb` with no check on its keys.

### The method

Every Nando's food is stored per portion (Amendment 18), with one default count portion and no weight, because Nando's publishes none. For each item:

1. `kcal` is the figure printed on `https://www.nandos.co.uk/food/menu`. It is fact and is never changed by the estimate.
2. The components are what the dish is made of, read from the item's page under `https://www.nandos.co.uk/allergens/`, with an assumed weight for each. No third-party nutrition source is used.
3. Each component is a CoFID food already in the repository, so its nutrients are the ones the CoFID import maps.
4. The components' energy is added up and every component is scaled by one factor so that the total equals the published kcal exactly. The scaled protein, fat, saturates, carbohydrate, sugars, fibre and salt are the stored figures, rounded to one decimal place (salt to two).
5. The components, reference codes, assumed weights and scale factor of every item are in `data/restaurants/nandos-estimates.json`. `import:restaurant nandos-rows` derives the CSV rows from it, and a unit test recomputes them, so the CSV cannot drift from the estimates.

A food gets the mark from its chain. `deriveFood` returns `quality: { macros_estimated: true }` for a Nando's row, and the generated migration writes `quality` for such a row only, so every other restaurant food's statements are unchanged.

### What this supersedes

Nothing. The sentence in `VERIFICATION.md` that left Nando's out for want of macros is replaced by the method above. KEY-940's rule that the chain's own UK figures are the only source still holds for the energy. The estimated figures are not the chain's, and the mark is how they are told apart.

### Implemented by

- Core: `macros_estimated` in `foodQualitySchema`.
- Scripts: `estimateNandosMacros.ts`, the `nandos-rows` command of `import-restaurant.ts`, `quality` in `deriveFood` and in `renderRestaurantMigration`.
- Data: `nandos-estimates.json` and the Nando's rows of `restaurant-foods.csv` (wave 4).
- The wave 4 migration `20261111080000_restaurant_foods.sql`, with pgTAP in `restaurant_foods_wave4.test.sql`.

### Consequences of Amendment 20

No screen says a figure is estimated. An in-app "estimated" label is a follow-up for Zee to decide, and until then the mark is in the data only. No row carries the key until the wave 4 migration is applied, so no reset is needed. Any further deviation from the frozen Decision, from Amendments 1 to 18 or from this amendment needs an Amendment 21 before the migration or code that implements it lands.

## Amendment 21 (Feature requests: one table for what people ask the app to do, 2026-11-11)

### Status

Recorded on 2026-11-11 under KEY-976 for Zee's ruling of the same day: when the assistant cannot do something because the app does not support it, it asks the person whether to send it as a feature request, with the context it was raised in, and More gets a place to type one in directly. The frozen Decision and Amendments 1 to 20 are unchanged. The table, the cap and the context shape below are interpretations. Zee confirms them by approving the pull request that carries this amendment.

### The table

`public.feature_requests`, one row per request:

- `id uuid` primary key, default `gen_random_uuid()`.
- `user_id uuid` not null, default `auth.uid()`, references `auth.users (id)` on delete cascade, so account deletion removes the rows.
- `source text` not null, check `source in ('assistant', 'more_menu')`.
- `request text` not null, check `char_length(btrim(request)) between 3 and 1000`.
- `context jsonb` null. A `more_menu` row has a null context. An `assistant` row has a context that is a JSON object of at most 16384 bytes (`pg_column_size`).
- `created_at timestamptz` not null, default `now()`.
- An index on `(user_id, created_at)`, which serves the cascade and the daily cap.

### The context shape

Written only by the assistant, and validated in `@keylow/core` as `featureRequestContextSchema` so both sides share it: `{ version: 1, ask: string (max 500), unsupported: string (max 200), recent: Array<{ role: 'user' | 'assistant', text: string (max 500) }> (max 6) }`. It holds no ids, no tool calls, no tool results and no diary rows. The database checks only that it is an object under 16 KB, because the shape belongs to core.

### Privileges and row level security

Following Amendment 14: `revoke all` from `anon`, `authenticated` and `service_role`, then `select` and a column-level `insert (source, request, context)` to `authenticated`, and `select` to `service_role` so Zee can read requests from the dashboard. A client cannot set `user_id`, `id` or `created_at`. No role can update or delete. Two policies, `feature_requests_select_own` and `feature_requests_insert_own`, both on `user_id = (select auth.uid())`.

### The daily cap

At most 20 rows per person in any rolling 24 hours, enforced by a `before insert` trigger (`security invoker`, `set search_path = ''`) that counts the caller's rows since `now() - interval '24 hours'` and raises SQLSTATE `54000` with the message `feature_requests_daily_cap`. The repository maps it to the code `rate_limited`. The count is its own audit, so `consume_rate_limit()` is not used.

### Health data

`request` and `context` can hold diary talk, so they are health data under Amendment 9. They never appear in a log, an error message, a Sentry event or an analytics call. A repository error carries the action and a code only. The whole-account export includes the table (`exported`, owner column `user_id`), because the row is the person's own data. Deleting a conversation does not delete a request filed from it: the request is a separate record the person chose to send.

### Implemented by

- Migration `20261111120000_feature_requests.sql`, with pgTAP in `feature_requests_rls.test.sql`.
- Core: `packages/core/src/featureRequests/schemas.ts`.
- Api-client: `createFeatureRequest` in `repos/featureRequests.ts`, and the export coverage entries.

### Consequences of Amendment 21

`packages/db/src/types.gen.ts` gains the table. The export gains a table and keeps `export_version` at 1, as every earlier added table did. The assistant tool (KEY-977) and the More screen (KEY-978) write through `createFeatureRequest`. Any further deviation from the frozen Decision, from Amendments 1 to 20 or from this amendment needs an Amendment 22 before the migration or code that implements it lands.

## Amendment 22 (Palate preferences, meal plans and the repeat limit, 2026-11-13)

### Status

Recorded on 2026-11-13 under KEY-1016, part of KEY-216 (the M9 brief: palate, recipe generation and meal plans). It is the data side of the kitchen jobs that ADR 0006 holds the decisions for, and it follows Zee's rulings of 2026-11-12 and 2026-11-13 on KEY-216, in particular the ones on the model for generation (ruling 1), the shared plan quota (ruling 3), the confirmed adjusted recipe (ruling 9), the variety choice (ruling 10) and the coarse food groups (ruling 11). The frozen Decision names none of these tables, so by the rule at the top of this ADR they need an amendment before their migrations. This amendment adds four tables (`palate_preferences`, `meal_plans`, `meal_plan_days`, `meal_plan_items`), one view (`palate_food_stats`), three functions (`save_meal_plan`, `replace_meal_plan_day`, `confirm_meal_plan_day`) and one column on `profiles` (`meal_plan_repeat_limit`). It also widens two checks that Amendment 14 set, and it records one reading of `foods.food_group` that Amendment 2 ruled out for v1.

The tables are created by their own tickets (KEY-1023 for the palate, KEY-1027 for the plans). Only the two check widenings ship with this amendment, in the migration `20261113010000_assistant_check_widening.sql`. The details below are interpretations made for implementation. Zee confirms them by approving the pull request that carries this amendment. The frozen Decision and Amendments 1 to 21 are unchanged except where "What this supersedes" says so. Amendment 1's `id` and `created_at` columns apply to every table below.

### `palate_preferences`

What a person states about their own taste, and the corrections they make to what the app says it has noticed.

- `id uuid` primary key, default `gen_random_uuid()`.
- `owner_id uuid not null default auth.uid()`, references `auth.users (id) on delete cascade`.
- `kind text not null`, check `kind in ('dislike', 'allergy', 'not_usual')`. A `not_usual` row is the "not true" correction on an item of the person's profile.
- `food_id uuid`, nullable, references `foods (id) on delete cascade`.
- `recipe_id uuid`, nullable, references `recipes (id) on delete cascade`. Both cascade because a preference about a row that no longer exists means nothing, and a set null would leave a `not_usual` row with none of its three references, which the check below refuses. This is an orchestrator decision of 2026-11-13, recommended while Zee was away and reversible.
- `label text`, nullable, check that it is not blank and at most 100 characters. For a `dislike` or an `allergy` it is a word such as "mushrooms" or "peanuts", which core matches against food names, because neither CoFID nor the seed carries allergen data.
- `created_at timestamptz not null default now()`.
- Check on the three references: a `not_usual` row has exactly one of `food_id`, `recipe_id` and `label`, and a `dislike` or an `allergy` row has a `label`.
- Unique on `(owner_id, kind, coalesce(food_id, recipe_id), lower(label))`, through an expression index, so the same correction cannot be stored twice. The index is declared `NULLS NOT DISTINCT` (Postgres 15 and later, and this project runs 17), so a null in `label` or in the coalesced reference counts as a value and two identical `not_usual` rows do collide. Without it a null would make every such row distinct and the index would stop nothing.
- An index on `(owner_id, kind)`, which serves the person's list and the cascade from `auth.users`, and plain indexes on `food_id` and `recipe_id`, which serve the foreign key checks when a food or a recipe row is removed (the reason Amendment 2 gives for the same index on log entries).

Row level security: `authenticated` can select, insert and delete its own rows and cannot update, so a change is a delete and an add. The insert policy also requires that a `food_id` is a food the caller can see and a `recipe_id` is a recipe the caller owns, through an `exists` subquery that runs under the `foods` and `recipes` policies. The reason is the one `recipe_ingredients` gives: a foreign key is checked without row level security, so without it a person could point a row at another person's private food and learn whether an id exists.

### `palate_food_stats`

A view with `security_invoker = true`, so the policies of `food_log_entries` apply to whoever reads it. It has one row per owner and per food or recipe, over the last 90 days of `food_log_entries` that are not soft deleted, counted back from the owner's local today in `profiles.timezone`. The zone for the bands and for the window is an orchestrator decision of 2026-11-13, recommended while Zee was away and reversible:

- `owner_id` (the entry's `user_id`), `food_id` and `recipe_id` (one of them is null).
- `entry_count`, `distinct_days`, `first_local_date` and `last_local_date`.
- `median_resolved_grams`.
- `before_eleven_count`, `eleven_to_sixteen_count` and `sixteen_or_later_count`: the entries logged before 11:00, from 11:00 to 15:59 and from 16:00 on, by the hour of `logged_at` in the owner's `profiles.timezone`. `food_log_entries` has no zone column, so the view joins `profiles` on the owner inside the invoker view and applies the zone at read time, which means a person who changes timezone sees their past entries re-banded.

The view does arithmetic only. Every branch (what counts as usual, rare or never, and the words that sum it up) is in `@keylow/core`, as the rule at the top of `AGENTS.md` requires. It has no stored rows and no grant of its own beyond `select` for `authenticated`.

### `meal_plans`

One row per plan, belonging to the person it was made for.

- `id uuid` primary key, default `gen_random_uuid()`.
- `owner_id uuid not null default auth.uid()`, references `auth.users (id) on delete cascade`.
- `start_date date not null`, the first day of the plan.
- `day_count smallint not null`, check `day_count between 1 and 7`.
- `rules jsonb not null`: the rules the plan was made under, which are `maxRepeats` (1 to 7, or null for no limit), `leftovers`, `slots` and the stored ranking of the generation call. The shape belongs to core and the database checks only that it is a JSON object. `maxRepeats` stores the limit that applied to this plan and never the profile's raw value: a profile value of 0 is stored as null (no limit), and an unset profile (null) is resolved to the default of 2 before storing, so a stored plan never depends on a later change to the default or to the profile (orchestrator decision of 2026-11-13, reversible).
- `source text not null`, check `source in ('assistant', 'app')`.
- `archived_at timestamptz`, nullable. A plan is archived and never deleted by a client, as a recipe is (Amendment 8).
- `created_at timestamptz not null default now()`.
- An index on `(owner_id, start_date)`, which serves the person's list of plans and the cascade from `auth.users`.

### `profiles.meal_plan_repeat_limit`

`smallint`, nullable, check `meal_plan_repeat_limit is null or meal_plan_repeat_limit between 0 and 7`, null for every existing and new profile. The reading, from Zee's ruling 10 of 2026-11-13:

| Value  | Meaning                                                                                                     |
| ------ | ----------------------------------------------------------------------------------------------------------- |
| null   | The person has not chosen. A limit of 2 appearances of a recipe a week applies, and the first plan says so. |
| 0      | No limit. The person does not mind eating the same thing again.                                             |
| 1 to 7 | The most appearances of one recipe in a week. A leftover counts toward a numeric limit.                     |

The default of 2 is a rule of core and is not stored, so changing it never needs a migration. The person writes the column and nothing else does, from the Plan screen or from the choice the first plan offers. The assistant never writes it. Following Amendment 3 and Amendment 14, the `profiles` column lists are explicit, so the migration that adds the column also adds it to the `update` grant for `authenticated` and not to `insert`, and the existing `profiles_update_own` policy applies unchanged.

### `meal_plan_days`

One row per day of a plan.

- `id uuid` primary key, default `gen_random_uuid()`.
- `plan_id uuid not null references meal_plans (id) on delete cascade`.
- `owner_id uuid not null default auth.uid()`, references `auth.users (id) on delete cascade`.
- `local_date date not null`.
- `target jsonb not null`: the day's kcal and macros as the planner used them, frozen at plan time. A change to the person's targets later never changes a stored day.
- `confirmed_at timestamptz`, nullable.
- `confirmed_entry_ids uuid[]`, nullable: the ids of the diary entries that confirming the day wrote. It is null until the day is confirmed.
- `created_at timestamptz not null default now()`.
- Check that `(confirmed_at is null) = (confirmed_entry_ids is null)`.
- Unique on `(plan_id, local_date)`, which also serves the foreign key to the plan. An index on `owner_id` serves the cascade from `auth.users`.

### `meal_plan_items`

One row per planned food or recipe of a day.

- `id uuid` primary key, default `gen_random_uuid()`.
- `day_id uuid not null references meal_plan_days (id) on delete cascade`.
- `owner_id uuid not null default auth.uid()`, references `auth.users (id) on delete cascade`.
- `position integer not null`, check `position >= 0`, the order within the day.
- `slot_time time`, nullable: when in the day the item is meant to be eaten. The diary has no meal slots (Amendment 5), so this is a time and not a name.
- `item_type text not null`, check `item_type in ('food', 'recipe')`.
- `food_id uuid`, nullable, references `foods (id) on delete set null`, and `recipe_id uuid`, nullable, references `recipes (id) on delete set null`. The check is that a food item has no `recipe_id` and a recipe item has no `food_id`. It cannot also require that the matching reference is present, because `on delete set null` clears it when the row is removed, and the item stays meaningful through its `snapshot` and `nutrients`.
- `servings numeric` and `grams numeric`, both nullable, and `portion_id uuid`, nullable, references `food_portions (id) on delete set null`. A recipe item has `servings` above 0. A food item has `grams` above 0 and may name the portion it was counted in.
- `nutrients jsonb not null`: the item's nutrients, computed by core at plan time and frozen, in the shape of `food_log_entries.nutrients`.
- `leftover_of uuid`, nullable, references `meal_plan_items (id) on delete set null`: the item that cooked the meal, when this item is a leftover of it.
- `snapshot jsonb not null`: the same snapshot a diary entry takes, built by core's `buildLogEntry` or `buildRecipeLogEntry`, so the item keeps the name and the figures it was planned with.
- `created_at timestamptz not null default now()`.
- An index on `(day_id, position)`, which serves a day's items and the foreign key to the day. Plain indexes on `owner_id`, `food_id`, `recipe_id`, `portion_id` and `leftover_of` serve the cascade and the foreign key checks.

### The functions

All three are `security invoker` with an empty `search_path`, so every policy below applies to their writes. `execute` is held by `authenticated` alone. Their refusals are `22023` with a message that states the rule and quotes no value, in the style of `save_recipe` and `save_shopping_items`. Each returns the values named here and no row. A key a function does not know is ignored, so a caller cannot set `owner_id`, `id` or `created_at`. None has a branch of its own beyond its input checks. What a plan contains is core's.

- `save_meal_plan(p_plan jsonb, p_days jsonb, p_items jsonb) returns uuid`: writes a plan, its days and its items in one call, all or nothing, and returns the new plan's id. Items name their day by its `local_date`, because the days have no ids until the call writes them. A `day_count` that does not match the number of days is refused.
- `replace_meal_plan_day(p_day_id uuid, p_items jsonb)`: replaces the items of one day, all or nothing, and returns nothing. It refuses a day that is confirmed, because a confirmed day is a record of what was written to the diary.
- `confirm_meal_plan_day(p_day_id uuid, p_entries jsonb) returns uuid[]`: inserts the `food_log_entries` rows that core built, stamps `confirmed_at` and `confirmed_entry_ids` on the day, and returns the new entry ids, in one transaction. It locks the day row first and refuses a day that is already confirmed, so two taps cannot write a day twice. The rows go through the same policies and the same column grants as any diary write, so the diary rules apply unchanged.

### Privileges and row level security

In the style of Amendments 9, 12, 13 and 15: `revoke all` from `anon`, `authenticated` and `service_role` on every new table, then explicit grants. RLS is enabled on all four tables.

- `palate_preferences`: as in its own section.
- `meal_plans`: `authenticated` has `select`, `insert` on `owner_id`, `start_date`, `day_count`, `rules` and `source`, and `update` on `rules` and `archived_at`. There is no `delete` grant, so a plan is archived and a client cannot lose one. Policies `meal_plans_select_own`, `_insert_own` and `_update_own` on `owner_id = (select auth.uid())`.
- `meal_plan_days`: `authenticated` has `select`, `insert` on `plan_id`, `owner_id`, `local_date` and `target`, and `update` on `target`, `confirmed_at` and `confirmed_entry_ids`. The insert policy also requires that the plan belongs to the caller, through an `exists` subquery. The reason is the one above: a foreign key is checked without row level security.
- `meal_plan_items`: `authenticated` has `select`, `delete` and `insert` on every column except `id` and `created_at`, and no `update`, because replacing a day is a delete and an add. The insert policy requires that the day belongs to the caller, that a `food_id` is a food the caller can see, that a `recipe_id` is a recipe the caller owns, and that `leftover_of` is an item of the same owner.
- **Direct writes.** The plan tables are the person's own record. A client that writes to them directly, including to a confirmed day or to `confirmed_at` and `confirmed_entry_ids`, changes only that person's own rows and no one else's, so this is accepted and not guarded by a trigger. The three functions are the supported path and the only one that keeps a day, its items and the diary consistent (orchestrator decision of 2026-11-13, reversible).
- Every policy uses `(select auth.uid())`. `anon` and `service_role` get nothing, because nothing server side reads a plan or the palate: the assistant tools run under the person's own JWT.
- Terms acceptance is not in the policies, as in Amendments 9, 12 and 13.

### Health data

Everything in this amendment is health and habit data. A palate says what a person eats and avoids, a plan says what they intend to eat, and an `allergy` row is special category data. All four tables, and the view over the diary, are owner-only under RLS. None of it is ever written to a log, an error message, a Sentry event or an analytics event, and none of it is in a committed fixture, so an evaluation fixture is synthetic and uses made up food words. A repository error names the action and a code only, never the database message or a row. The generation prompt carries palate items, food names and figures and never the user id, the email or a profile field (ADR 0006, data minimisation, unchanged). `meal_plan_repeat_limit` is a preference and carries no health value, but it sits in `profiles` and is treated with it.

### Export and account deletion

- **Export.** The whole-account export (KEY-707 and KEY-708) includes every column of every row the user owns in `palate_preferences`, `meal_plans`, `meal_plan_days` and `meal_plan_items`, with `profiles.meal_plan_repeat_limit` inside its table, rows as stored. `authenticated` has `select` on all four, so none needs a `service_role` grant. The view `palate_food_stats` has no rows of its own, because it is derived from the diary, so it is not exported. The export's completeness guard test fails until the four tables are added to it, and the ticket that creates each table adds it.
- **Account deletion** works through the `on delete cascade` foreign key from `auth.users` (`owner_id` on every new table) and needs no code.
- A recipe is archived and never hard deleted, so `recipe_id` references hold. A plan that names an archived recipe keeps it. A `food_id` that is set null leaves the item with its `snapshot` and its frozen `nutrients`.

### The two check widenings

Both widen a check that Amendment 14 set, in `20261113010000_assistant_check_widening.sql`. The migration changes no column, grant, policy or row, and it keeps each check's name.

- `assistant_messages.role` gains `system`: `role in ('user', 'assistant', 'system')`. The hidden kitchen tool group of ADR 0006 stores a `tool_addition` message with that role, so the next turn replays the same addition. A client still cannot write a message, because the table has no insert grant for it.
- `assistant_usage.route` gains `recipe_generate` and `plan_generate`: `route in ('describe_or_ask', 'compact', 'recipe_parse', 'recipe_generate', 'plan_generate')`. `recipe_generate` is the tool-less generation call for a recipe suggestion or an adjustment, and `plan_generate` is the one for a plan or a replan. Both have the `none` transport, which the transport check already allows, so the spend of the model for generation shows per job in `assistant_usage_daily` (ruling 1). `entitlements` is unchanged, because the plan quota is shared with chat turns (ruling 3). Amendment 29 later added `photo_read`.

### The `food_group` reading

Amendment 2 says nothing in v1 reads `foods.food_group`, and Amendment 15 already reads it as a hint for store cupboard items. For the palate, core may read it through exactly one mapping, `palateGroupOf(source, food_group, name)`, which returns one of a short list of coarse groups: meat, fish, eggs, dairy, grains and bread, potatoes, vegetables, fruit, legumes and nuts, fats and oils, sweets and snacks, drinks and other. The mapping is a core function with its own tests, because the column holds raw source vocabulary (CoFID codes such as `AD`, Open Food Facts categories through `pickFoodGroup`). It is never stored, so no column, grant or constraint changes, and a user food with a null `food_group` falls to its name. Cuisines are not in v1 (ruling 11), because CoFID has no cuisine field.

### Snapshot rules

- A recipe that the assistant suggests or adjusts is never written by a tool. The person saves it from the card as a new recipe through `save_recipe` with a null id (ruling 9). The original row is untouched, and every logged entry keeps its frozen snapshot (Amendment 8).
- A plan item freezes its `nutrients` and its `snapshot` at plan time. Confirming a day builds fresh diary snapshots from the foods and recipes as they are at that moment, so a food edited between the plan and the confirmation is logged as it now is, and the confirm view shows the new figure. Editing a food never changes an entry already logged (Amendment 2).

### What this supersedes

- Amendment 14's list of `assistant_messages.role` values and its `route` check, as set out in "The two check widenings".
- Amendment 2's line that nothing in v1 reads `foods.food_group`, for the one mapping in "The `food_group` reading" and for nothing else.

### Implemented by

- The migration `20261113010000_assistant_check_widening.sql` and the pgTAP in `assistant_check_widening.test.sql`, which proves that `system`, `recipe_generate` and `plan_generate` are accepted and that a value outside the lists is refused. The two Amendment 14 pgTAP files that asserted the old lists changed with it.
- KEY-1023: `palate_preferences`, `palate_food_stats` and the core palate pieces, with the export entries.
- KEY-1027: `meal_plans`, `meal_plan_days`, `meal_plan_items`, `profiles.meal_plan_repeat_limit`, the three functions and the export entries.
- ADR 0006's amendments for the kitchen tools (KEY-1022 and KEY-1026) hold the decisions and their reasons.

### Consequences of Amendment 22

`packages/db/src/types.gen.ts` does not change for the two check widenings, because a check on a `text` column does not appear in the generated types. It gains the tables, the view, the functions and the profile column when KEY-1023 and KEY-1027 land. This migration inserts no row, so it copes with any database. Any further deviation from the frozen Decision, from Amendments 1 to 21 or from this amendment needs an Amendment 23 before the migration or code that implements it lands.

### Amendment 23 (`palate_logged_days`, 2026-11-13)

Recorded under KEY-1023 by the orchestrator while Zee was away. It is reversible. The core palate profile (KEY-1024) needs the number of days the person logged anything in the window. "Most days" is a share of those days, and the profile shows its empty state below 4. `palate_food_stats` holds one row per food or recipe, so it cannot give that count.

- `palate_logged_days` is a security-invoker view with two columns, `owner_id` and `logged_days`.
  - `logged_days` counts the distinct `local_date` values of the owner's `food_log_entries` that are not soft deleted. The window and the zone are the same as `palate_food_stats`: the last 90 days counted back from the owner's local today in `profiles.timezone`, today included.
  - Quick entries count as logged days, because the person did log something that day.
- Only `authenticated` may select from it, and it reads only the caller's own rows through the invoker's row-level security.
- It is health data like the stats view. It is derived and holds no rows of its own, so it is not exported, and it goes when the entries go.
- The repository reads it as `getPalateLoggedDays`, and a person with no entries reads as 0.
- Implemented by KEY-1023, migration `20261113020100_palate_logged_days.sql`.

### Amendment 24 (meal plan details settled in the build, 2026-11-13)

Recorded under KEY-1027 by the orchestrator while Zee was away. Each change is reversible. They are what building Amendment 22's meal plan tables settled.

- **`leftover_of` is a composite foreign key, not an insert-policy check.** Amendment 22 asked the `meal_plan_items` insert policy to require that `leftover_of` names an item of the same owner. Postgres refuses that policy (`infinite recursion detected in policy`), because it reads its own table. The table instead has `unique (id, owner_id)` and `foreign key (leftover_of, owner_id) references meal_plan_items (id, owner_id) on delete set null (leftover_of)`. This holds the same rule without RLS. A missing id and another person's id both fail with `23503`, so nothing leaks.
- **A leftover names its cooking item by day and position.** The database gives items their ids, and the client has no `id` insert grant. So an item in `save_meal_plan` or `replace_meal_plan_day` may carry `leftover_of_position`, plus `leftover_of_day` when the cook is on another day.
  - The function inserts the items without links first, then the leftovers, resolving each cook.
  - `save_meal_plan` writes the days in date order, so a leftover may name an item on its own day or an earlier one.
  - A leftover whose cook is not in the plan is refused with `22023`.
  - A leftover must name its cook, not another leftover.
  - `replace_meal_plan_day` on a cook's day deletes the cook, so the foreign key sets `leftover_of` to null on the leftovers of later days. The replan tool (KEY-1033) must handle those dependants.
  - `meal_plan_items (day_id, position)` is a unique index, so a position names one item of a day and the cook lookup is never arbitrary.
- **Further input checks**, all refused with `22023` and no quoted value:
  - Every item names one of the plan's days.
  - A day holds at most 200 items and a plan at most 500.
  - A confirm carries 1 to 200 entries, each with the day's own `local_date`.
  - `rules`, `target`, `nutrients` and `snapshot` must be JSON objects.
  - A cast error (`22P02`) can quote an input value in the server log, as a check failure can quote a row. The repo keeps the code only.
- **The item insert policy also checks the portion, as `food_log_entries` does.** Amendment 22 listed the day, the food and the recipe. Review found that without a portion clause a person could name another person's private portion with a global food and, through the `23503` of a missing id, learn whether a portion id exists. The policy now requires `portion_id is null or exists (select 1 from food_portions p where p.id = meal_plan_items.portion_id)`, under the `food_portions` policy.
- **Confirming a day takes entries built in core.** `confirm_meal_plan_day(p_day_id, p_entries)` inserts rows that core built with `buildLogEntry` and `buildRecipeLogEntry`, in input order, under the same row-level security and column grants as any diary write. It locks the day row first, and stamps `confirmed_at` and `confirmed_entry_ids` in the same transaction. The function computes no snapshot.
- **Not in the database, by design.** A new plan for an overlapping week replaces only the unconfirmed days of the old one, and Undo of a plan archives it. Both rules belong to the tools (KEY-1031, KEY-1033).
- Implemented by KEY-1027, migration `20261113030000_meal_plans.sql`.

## Amendment 25 (Push tokens: where a phone's Expo push token lives, 2026-11-13)

### Status

Recorded on 2026-11-13 under KEY-1066, part of KEY-1063: the assistant function sends a reply notification to a person's phone, so it needs somewhere to read that phone's Expo push token, and the phone needs a way to write it. The frozen Decision and Amendments 1 to 24 are unchanged. The table, the policies and the two functions below are interpretations. Zee confirms them by approving the pull request that carries this amendment. KEY-1063 asked for this to be numbered Amendment 23, but Amendments 23 and 24 were already taken by the sections under Amendment 22, so it takes the next free number.

### The table

`public.push_tokens`, one row per phone token:

- `id uuid` primary key, default `gen_random_uuid()`.
- `user_id uuid` not null, default `auth.uid()`, references `auth.users (id)` on delete cascade, so account deletion removes the rows.
- `token text` not null, unique across all people, check `token like 'ExponentPushToken[_%]'` (at least one character inside the brackets) and char_length(token) <= 200`.
- `platform text` not null, check `platform in ('android', 'ios')`.
- `created_at` and `updated_at timestamptz` not null, default `now()`. A before update trigger (`push_tokens_stamp_updated_at`, `security invoker`, `set search_path = ''`) stamps `updated_at`, as `food_log_entries` does.
- An index on `user_id`, which serves the cascade and the read of one person's tokens.

### Privileges and row level security

Following Amendment 14: `revoke all` from `anon`, `authenticated` and `service_role`, then to `authenticated` `select` and `delete`, `insert (token, platform)` and `update (token, platform)`, so a client cannot set `user_id`, `id` or the timestamps. The service role gets `select` and `delete`, and no `insert` or `update`. It reads a person's tokens to send a notification and deletes one that Expo reports as no longer registered. The anon role keeps nothing. Four policies, `push_tokens_select_own`, `push_tokens_insert_own`, `push_tokens_update_own` and `push_tokens_delete_own`, all on `user_id = (select auth.uid())`, with the same check on insert and update.

### The functions

- `register_push_token(p_token text, p_platform text)` is `security definer` with `set search_path = ''`. It upserts on `token` and sets `user_id` to `auth.uid()`, so a token another person's row holds moves to the caller. A policy cannot allow that, because it would have to let one person write another's row. Registering the same token again by the same person leaves one row and changes only `platform` and `updated_at`. It refuses a call with no signed-in person. The parameters carry the `p_` prefix like every other function here, so they cannot shadow a column.
- `unregister_push_token(p_token text)` is `security invoker` and deletes the caller's row for that token. A token another person holds, or none, is left alone and is not an error.
- Both are revoked from `public`, `anon` and `service_role` and granted to `authenticated` only.

### Personal data, not health data

A push token identifies a device, so it is personal data, but it says nothing about a person's health, so it is not health data under Amendment 9. It is still never written to a log, an error message, a Sentry event or an analytics call, because anyone holding it can send a notification to that phone.

### The export

The whole-account export (KEY-707) leaves the table out. A push token is a device credential and not the person's own data, and handing it out would hand out the means to notify that phone. The export coverage records it as `notExported`.

### Implemented by

- Migration `20261113040000_push_tokens.sql`, with pgTAP in `push_tokens_rls.test.sql`.
- `packages/db/src/types.gen.ts` gains the table and the two functions, and the export coverage gains the `notExported` entry. No repository or core code changes here. The phone registration and the notification send are other tickets under KEY-1063.

### Consequences of Amendment 25

The migration inserts no row, so it applies to a database that holds any data and needs no reset. Any further deviation from the frozen Decision, from Amendments 1 to 24 or from this amendment needs an Amendment 26 before the migration or code that implements it lands.

## Amendment 26 (Achievements: what is stored, what is read, and where unlocks are decided, 2026-11-19)

### Status

Recorded on 2026-11-19 under KEY-1084, part of KEY-1079, for the spec in `docs/design/achievements/catalogue.md` and Zee's rulings on KEY-1079 and KEY-1081. The frozen Decision and Amendments 1 to 25 are unchanged. The tables, the column, the two functions and the snapshot shape below are interpretations. Zee confirms them by approving the pull request that carries this amendment.

### Unlocks are decided on the client

Whether an achievement is earned is a rule over a person's data, and every rule, threshold and window lives in `@keylow/core`. The database stores which achievements a person holds and returns the figures the rules read. It does arithmetic and grouping and nothing else. It does not know the catalogue, which is why `record_achievements` checks only that an id is a lowercase kebab slug. The spec's `day_completions` table is not built, because `day_logs` already records completion with `is_complete` and `completed_at`.

### The tables

`public.user_achievements`, one row per achievement a person holds:

- `user_id uuid` not null, default `auth.uid()`, references `auth.users (id)` on delete cascade. `achievement_id text` not null, a lowercase kebab slug of at most 64 characters. Primary key `(user_id, achievement_id)`.
- `unlocked_at timestamptz` not null, default `now()`. `seen_at timestamptz` null. `backfilled boolean` not null, default `false`.
- Following Amendment 14: `revoke all` from `anon`, `authenticated` and `service_role`, then `select` and `update (seen_at)` to `authenticated`, and `select` to `service_role`. Two policies, `user_achievements_select_own` and `user_achievements_update_own`, on `user_id = (select auth.uid())`. There is no insert policy and no insert grant, so a client cannot insert, and there is no delete.

`public.streak_freeze_events`, the append only ledger of freezes:

- `id uuid` primary key. `user_id` as above. `kind text` in (`earned`, `used`). `reason text`. `ref text` not null, 1 to 64 characters. `count smallint` greater than 0. `local_date date` not null. `created_at timestamptz` not null, default `now()`.
- Unique `(user_id, kind, reason, ref)`, so a freeze for the same cause is recorded once. `ref` is not null so the key cannot be dodged with a null.
- The reason check ties each kind to its reasons. An `earned` row has one of `daily_streak`, `training_streak`, `weigh_in_streak`, `perfect_week`, `level_reached`, `achievement_gold`, `achievement_platinum` or `first_use`, which are the ways the spec lists. A `used` row has `missed_day`.
- Privileges: `select` and `insert (kind, reason, ref, count, local_date)` to `authenticated`, `select` to `service_role`. No update, no delete, and a client cannot set `user_id`, `id` or `created_at`. Policies `streak_freeze_events_select_own` and `streak_freeze_events_insert_own`.

`profiles.achievements_backfilled_at timestamptz` null. It is readable by its owner through the table wide select, is in no update or insert grant, and is written only by `record_achievements`.

### The functions

- `record_achievements(p_ids text[], p_backfill boolean) returns text[]` inserts the ids not already held with `unlocked_at = now()` and `backfilled = p_backfill`, and returns only the ids it inserted. The insert is `on conflict do nothing ... returning`, so of two devices racing on one id only one gets it back, which is what stops a double notification. When `p_backfill` is true it sets `achievements_backfilled_at` if it is null and never moves it. A null list is an empty list. A list of more than 200 ids, or an id that is null or not a slug, is refused with a message that names no value. It refuses a call with no signed-in person.
- `record_achievements` is `security definer` with `set search_path = ''`, which differs from KEY-1084's "security invoker". An invoker function runs with the caller's privileges, and the caller has no insert privilege on `user_achievements` and no update privilege on the backfill mark, which the spec requires. It names the caller from `auth.uid()` and nothing else, as `register_push_token` does in Amendment 25.
- `achievement_stats(p_from date) returns jsonb` is `security invoker`, `stable`, with `set search_path = ''`. It returns one snapshot for the caller. Row level security applies to every read and every query also filters on the caller.
- Both are revoked from `public`, `anon` and `service_role` and granted to `authenticated` alone.

### The snapshot

Keys are snake case and core maps them to camel case. Counts cover all time. `p_from` bounds only the lists that grow with time and that a streak or week rule walks: `days`, `entry_totals.new_foods_per_week` (by the date a food was first logged over all history), `weigh_ins.dates`, `workouts.weeks` and `workouts.session_best_sets`. A null `p_from` means no lower bound. Empty lists are `[]` and absent counts are 0, never null.

- Profile: `profile_created_at`, `onboarding_completed_at`, `targets_updated_at`, `time_zone`, `manual_targets {kcal, protein_g, carbs_g, fat_g}`.
- `targets`: the engine rows `{effective_from, effective_to, calories_kcal, protein_g, carbs_g, fat_g, dow_calories_kcal}`.
- `days`: `{local_date, entry_count, kcal, protein_g, carbs_g, fat_g, fibre_g, is_complete, completed_at, earliest_entry_local_time, logged_between_midnight_and_four}`. A day appears when it has a live entry or is complete. Entry times use `profiles.timezone`, because `food_log_entries` has no zone column, and an entry's time is its `created_at`. The flag covers 00:00:00 up to but not including 04:00:00.
- `entry_totals {entries, distinct_foods, new_foods_per_week, most_logs_of_favourite_food, own_recipe_entries, most_days_for_one_recipe}`.
- `weigh_ins {count, dates, before_nine_count}` and `body_measurement_count`. Weigh-ins read in their own row's `tz`. No weight value and no goal weight is in the snapshot.
- `workouts {sessions, before_seven_count, from_twenty_one_count, working_sets, tonnage_kg, most_sets_in_session, legs_sessions, distinct_exercises, weeks, session_best_sets}`. Only finished sessions that are not deleted count, and only their sets that are not deleted and not warm-ups. Tonnage is reps times `load_kg`, a null load counting as 0. `weeks` is `{week_start, sessions, muscle_groups}` per Monday week by `local_date`, with primary muscles only. `session_best_sets` is `{started_at, local_date, sets: [{exercise_id, load_kg, reps}]}` per session, the best counted set per exercise by heavier load and then more reps.
- `training_goals {days_per_week, effective_from, effective_to}`, `active_routine_day_count`, `routines` (not archived), `recipes` (not archived), `favourites` (food and recipe favourites), `meal_plans` (archived ones too), `longest_meal_plan_days`, `distinct_planned_days`, `shopping_list_items`, `assistant_user_messages`, `assistant_conversations`, `assistant_log_entry_actions` and `assistant_create_recipe_actions` (not undone), `feature_requests`.
- `checkin_dates`: the `as_of_date` of each `expenditure_snapshots` row with `kind = 'checkin'`. `programmes`: `{started_on, ended_on}`.
- `achievements`: `{achievement_id, unlocked_at, seen_at, backfilled}`. `streak_freeze_events`: `{kind, reason, ref, count, local_date, created_at}`.

### Health data

Following Amendment 9, no function raises a notice or a warning, and every exception message is a constant that quotes no value. Postgres can still put a failing row in the DETAIL of a constraint violation, as Amendment 8 notes, and the rows here hold achievement ids and freeze reasons and no health value.

### The export

Both tables are a person's own data and belong in the whole-account export. Both are classified `exported` in `packages/api-client/src/repos/accountExportCoverage.ts`, listed in core's `ACCOUNT_EXPORT_TABLES` and `accountExportSchema`, and given a read plan in `packages/api-client/src/repos/accountExport.ts` (owner column `user_id`, ordered by `user_id` and `achievement_id` for achievements and by `id` for the ledger). `ACCOUNT_EXPORT_VERSION` stays 1, as it did when meal plans and feature requests were added.

### Implemented by

- Migration `20261119100000_achievements.sql`, with pgTAP in `achievements.test.sql`.
- `packages/db/src/types.gen.ts` gains the two tables, the column and the two functions.

### Consequences of Amendment 26

The migration inserts no row, so it applies to a database that holds any data and needs no reset. The counter events table that the spec's step 7 needs is a later amendment and a later migration. Any further deviation from the frozen Decision, from Amendments 1 to 25 or from this amendment needs an Amendment 27 before the migration or code that implements it lands.

## Amendment 27 (Achievement events: the counters the database did not record, 2026-11-19)

Recorded on 2026-11-19 under KEY-1094, part of KEY-1079. The frozen Decision and Amendments 1 to 26 are unchanged. `public.achievement_events` is one append only row for each countable action: `id`, `user_id` (default `auth.uid()`), `kind` (`barcode_scanned`, `exercise_demo_opened`, `week_view_opened`, `data_exported`, `log_from_favourites`, `shopping_item_ticked`, `recipe_draft_saved`), `ref` (a barcode or an exercise id for the first two kinds and null for the rest, never a health value) and `created_at`. Unique `(user_id, kind, ref)`, where a null `ref` never conflicts, so a barcode counts once and the others count every time. A client holds `select` and `insert (kind, ref)` only, with owner policies, and `service_role` holds `select`. `achievement_stats` is replaced with one more key, `event_counts`, holding the seven counts, and is otherwise identical. The table is classified `exported` in the whole-account export. Implemented by migration `20261119110000_achievement_events.sql` with pgTAP in `achievement_events.test.sql`. Any further deviation needs an Amendment 28 first.

## Amendment 28 (Account deletion: the hard delete, the purge of what has no foreign key, and the proof, 2026-11-24)

### Status

Recorded on 2026-11-24 under KEY-1117 (delete your account from inside the app), for KEY-1121, with Zee's rulings on KEY-1117 of 2026-11-24 and on KEY-1121 of the same day. The work that Amendments 8, 9, 11, 12, 13 and 14 give to M7 (KEY-7) under "Export and account deletion" is built by KEY-1117 and its children. The frozen Decision and Amendments 1 to 27 are unchanged.

### The contract

An account is deleted by deleting its `auth.users` row, a hard delete, through the `delete-account` Edge Function (KEY-1117's function ticket), which takes the user id from the verified token only. There is no pending state, no grace period and no schema for one (Zee, 2026-11-24). Every one of the 39 user-owned tables has an `on delete cascade` foreign key to `auth.users`, so every owned row goes with no per-table code, soft deleted rows included. The 8 tables that are not the user's are `muscles`, `exercise_form_videos`, `exercise_source_data`, `exercise_import_runs`, `food_source_data`, `import_runs`, `off_search_results` and `rate_limits`. Five keys between user-owned tables are `no action` (`food_log_entries.food_id`, `recipe_ingredients.food_id`, `food_log_entries.recipe_id`, `routine_exercises.exercise_id` and `workout_sets.exercise_id`). They cannot block a deletion, because every policy that writes one of them requires the referenced row to be the caller's own, which the test below proves for each of them and for every other one of the 34 keys between two user-owned tables. A soft delete by GoTrue is an update and does not fire the trigger below. Ki-Lo never soft deletes.

### What the trigger purges

Two places hold an account's traces without a foreign key to the user. `public.rate_limits` keeps per-user buckets as text keys, and `service_role` has no privilege on it by design (Amendment 1). `auth.audit_log_entries` keeps the user's id and email in a json `payload`, so an email address would outlive the account there. Zee ruled on 2026-11-24 that both are purged with the account.

`public.purge_deleted_user_traces()` is a `security definer` trigger function with an empty `search_path`, and `on_auth_user_deleted_purge_traces` runs it `after delete on auth.users for each row`. It deletes the `rate_limits` rows whose `bucket` ends in `:<user id>`, and the `auth.audit_log_entries` rows whose `payload->>'actor_id'` or `payload->'traits'->>'user_id'` is the user id. Nothing else. Execute is revoked from `public`, `anon`, `authenticated` and `service_role`, because firing a trigger needs none. No `service_role` grant is added anywhere, since the Edge Function deletes through the auth admin API and not through table privileges.

It is a trigger and not code in the function, so that every route purges: the Edge Function, the Supabase dashboard (how email deletion requests are handled today) and a test's admin delete. That includes the `delete-account` bucket that the function writes just before it deletes. It is `security definer` because GoTrue deletes as `supabase_auth_admin`, which holds no privilege on `rate_limits`.

The naming rule: a per-user bucket name ends in `:<user id>` and a global bucket name does not end in a uuid. A uuid holds no `%` or `_`, so the pattern is exact on the id and cannot match a global bucket or another user. A future per-user bucket is purged as long as it keeps the rule, and one that breaks it is not. The bucket formats on main at this amendment are `off-product:user:<id>` and `off-product:global` (`supabase/functions/off-product/index.ts`, lines 69 and 191), `off-search:user:<id>` and `off-search:global` (`supabase/functions/off-search/index.ts`, lines 44 and 86) and `assistant:turns:<id>` (`supabase/functions/assistant/gates.ts`, line 155). `delete-account:user:<id>` is added by the function ticket.

The trigger runs inside every deletion of an auth user, so it must never raise. The migration therefore starts with a `do` block that raises if the role applying it lacks `delete` on `public.rate_limits` or `select` and `delete` on `auth.audit_log_entries`. A missing privilege stops `supabase db push` at deploy and can never make a person's deletion fail later.

Two costs are accepted. `payload` is json with no index, so each deletion scans the audit log once, which is fine at this scale. And the purge removes the `user_deleted` entry only if GoTrue writes that entry before it deletes the `auth.users` row, in the same transaction. A real admin delete against the local stack showed it does (the entries naming a throwaway user went from 2 to 0). Once the trigger has run, the function's own log line, which carries no user id, is the only server trace of a deletion.

### What stays after a deletion

The 8 tables above, because none of them is the user's. The shared rows with a null owner (the CoFID and other reference foods, the library exercises and their muscles), which an account's rows only point at. `off_search_results`, which holds no user id (Amendment 16). Sentry events, which age out after up to 30 days, as the Privacy Policy says. `auth.flow_state` has no foreign key to `auth.users`. It holds the user id for the short life of a sign-in flow (the PKCE state of the Google sign-in), and it is not purged here. Everything else in the `auth` schema that names the user cascades from `auth.users` (identities, sessions and refresh tokens), and the audit log is purged above.

### The proof

`packages/db/supabase/tests/account_deletion.test.sql` seeds one row in every user-owned table for two accounts, runs the cross-account inserts that would block a deletion or change another account's data, deletes the first account and asserts that it has no row left anywhere, that the second account and the shared rows are unchanged, and that the buckets and audit entries of the first are gone while the second's, the global buckets and a bucket that merely contains the deleted id are untouched. The delete runs as `postgres`, because the local `postgres` role cannot assume `supabase_auth_admin`, so the test also asserts that the function is `security definer` and that `supabase_auth_admin` cannot delete from `rate_limits` itself. The `delete-account` HTTP suite deletes through GoTrue, but it cannot read `rate_limits` or the `auth` schema, so it proves that a deletion succeeds with the trigger in place and not that the purge ran. The purge under `supabase_auth_admin` was shown by hand on the local stack, counts only: in a rolled-back transaction as `supabase_admin` with `set local role supabase_auth_admin`, and through a GoTrue admin delete of a throwaway user (2 audit entries before, 0 after).

The test has a completeness guard that reads the catalogue. Every foreign key to `auth.users` outside the `auth` schema must cascade, the tables with one must equal the written list of 39, every base table in `public` must be in that list or in the list of 8, and the `no action` keys between user-owned tables must equal the written five. A new table, a new key or a new `no action` rule turns it red until it is classified. A new user-owned table is added to the test in the same pull request that creates it.

### Consequences of Amendment 28

The migration `20261124224114_account_deletion_purge.sql` inserts and deletes no row, so it applies to a database that holds any data and needs no reset. After it deploys, deleting a user in the Supabase dashboard also purges their rate limit buckets and audit log entries. Any further deviation from the frozen Decision, from Amendments 1 to 27 or from this amendment needs an Amendment 29 first.

## Amendment 29 (Photo logging: `photo_read` joins the usage routes, 2026-12-07)

### Status

Recorded on 2026-12-07 under KEY-1163, part of KEY-1143 (the brief for photo logging), for ADR 0006, Amendment 9. The frozen Decision and Amendments 1 to 28 are unchanged.

### The contract

`assistant_usage.route` gains `photo_read`: `route in ('describe_or_ask', 'compact', 'recipe_parse', 'recipe_generate', 'plan_generate', 'photo_read')`. Both model calls of a photo, the image call and the call that picks each food, write a row with this route and the `none` transport, which the transport check already allows. No column, grant, policy, view or row changes.

### Implemented by

- The migration `20261207100000_assistant_usage_photo_route.sql`, which drops and adds `assistant_usage_route_check` under the same name. Adding a value to a check can never fail on existing rows, so it applies to a database that holds any data and needs no reset.
- The pgTAP in `assistant_usage_photo_route.test.sql`, which proves that `photo_read` is accepted and that `photo_x` is refused. `assistant_check_widening.test.sql` pins the route list, so it now lists the six routes.

### Consequences of Amendment 29

`packages/db/src/types.gen.ts` does not change, because a check on a `text` column does not appear in the generated types. `assistant_usage_daily.turns` still counts `describe_or_ask` only. Any further deviation from the frozen Decision, from Amendments 1 to 28 or from this amendment needs an Amendment 30 first.

## Amendment 30 (Rate limits: `refund_rate_limit()` gives one hit back, 2026-12-08)

### Status

Recorded on 2026-12-08 under KEY-1195, for ADR 0006, Amendment 10 (a photo read gives its turn back when the server's side failed, after Zee's ruling on KEY-1193). The frozen Decision and Amendments 1 to 29 are unchanged. It adds no table and no column.

### The contract

One new function, `public.refund_rate_limit(p_bucket text, p_window_seconds integer, p_taken_at timestamptz)`, returning `boolean`.

- **What it does.** It takes one hit off the `rate_limits` row of `p_bucket` whose window holds `p_taken_at`, and only when that row exists and `hits` is above 0. The window is found as `consume_rate_limit()` finds it, by `date_bin` over `p_window_seconds` from the epoch. It answers true when it took a hit off and false when it did not.
- **It never touches another window.** The caller passes the time the hit was taken, not the time of the refund, so a turn taken at 23:59:59 and given back at 00:00:10 lowers the row of its own day and never the new one. A moment exactly on a window start belongs to the window that starts there.
- **It never goes below 0 and never inserts.** A missing row answers false and creates none. A row can be missing because the hit was never taken, or because a later `consume_rate_limit()` call on the bucket pruned the expired window. In both cases there is nothing to give back.
- **A hit above the limit.** `consume_rate_limit()` counts a hit even when it refuses it, so `hits` can sit above the limit. A refund only ever follows an allowed hit, one the caller spent and then could not use, so taking one off is right: it undoes that hit. The hits of callers who were refused stay counted.
- **Who can call it.** Security definer with an empty `search_path` and every reference schema-qualified. Execute is revoked from `public`, `anon` and `authenticated` and granted to `service_role` only, exactly as for `consume_rate_limit()`. A caller who could execute it could reopen any limit they had used up.
- **Bad arguments.** A `p_window_seconds` that is null or below 1 raises `22023`, as `consume_rate_limit()` does. A null `p_taken_at` raises `22023` too. A null `p_bucket` equals no row, so it answers false and raises nothing.
- **What the caller must do.** The function does not know whether the hit was allowed, whether it was already given back, or whether the bucket should be refundable. The caller must make one refund call per allowed hit, on its own turn bucket only, and must never retry it. A bucket such as `off-search:global` must never be refunded, because it is shared by every person and a refund would reopen a limit that protects Open Food Facts.
- **The bound on refunds is not in SQL.** The server spends it with the existing `consume_rate_limit()` on a second bucket, `assistant:refunds:<user id>`, with a maximum of 5 and a window of 86,400 seconds (ADR 0006, Amendment 10). The function knows nothing of it, so any other caller of it is bound only by what that caller does.

### Implemented by

- The migration `20261208000754_refund_rate_limit.sql`, which creates the function and its grants. It inserts and deletes no row, so it applies to a database that holds any data and needs no reset.
- The pgTAP in `refund_rate_limit.test.sql`, which proves a refund, the floor at 0, no insert, that another window, another bucket and a row above its limit behave as above, the null bucket, the raised codes and the execute rights of `anon`, `authenticated` and `service_role`.
- KEY-1196, the photo route, is the only caller. The function is unused until it merges, so merging this alone changes no behaviour.

### Consequences of Amendment 30

`packages/db/src/types.gen.ts` gains `refund_rate_limit` and nothing else. The account deletion purge of Amendment 28 matches a bucket by the ending `:<user id>`, so it already removes `assistant:refunds:<user id>`. Any further deviation from the frozen Decision, from Amendments 1 to 29 or from this amendment needs an Amendment 31 first.
