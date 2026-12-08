-- Asserts public.refund_rate_limit() (ADR 0003 Amendment 30): it takes one hit
-- back from the window that held a given moment, only when the row exists and
-- holds a hit, and only the service role can call it.
--
-- `supabase test db` runs this file as postgres inside a transaction that is
-- rolled back, so nothing created here persists. Every bucket name is unique
-- to this file. Each actor is entered with `set local role` and left with
-- `reset role`.
--
-- The function reads no clock, so the rows and the moments here are fixed.
-- The windows are one day long, aligned to the epoch, and 2026-01-01 00:00 UTC
-- is the start of one. consume_rate_limit() is never called, so nothing prunes
-- the rows.

begin;

select plan(30);

-- Function attributes.
select function_returns(
  'public', 'refund_rate_limit', array['text', 'integer', 'timestamp with time zone'], 'boolean',
  'refund_rate_limit returns a boolean'
);

select ok(
  (select prosecdef from pg_proc where oid = 'public.refund_rate_limit(text, integer, timestamptz)'::regprocedure),
  'refund_rate_limit is security definer'
);

select ok(
  (select proconfig @> array['search_path=""'] from pg_proc where oid = 'public.refund_rate_limit(text, integer, timestamptz)'::regprocedure),
  'refund_rate_limit pins an empty search_path'
);

select is(
  (select provolatile::text from pg_proc where oid = 'public.refund_rate_limit(text, integer, timestamptz)'::regprocedure),
  'v',
  'refund_rate_limit is volatile'
);

-- Gives one back. The row holds two hits, and each call takes one off.
insert into public.rate_limits (bucket, window_start, hits)
values ('test-refund-basic', '2026-01-01 00:00:00+00', 2);

select is(
  public.refund_rate_limit('test-refund-basic', 86400, '2026-01-01 12:00:00+00'),
  true,
  'a refund answers true when it took a hit off'
);

select is(
  (select hits from public.rate_limits where bucket = 'test-refund-basic'),
  1,
  'a row of 2 hits holds 1 after one refund'
);

select is(
  public.refund_rate_limit('test-refund-basic', 86400, '2026-01-01 12:00:00+00'),
  true,
  'a second refund answers true when it takes the last hit off'
);

select is(
  (select hits from public.rate_limits where bucket = 'test-refund-basic'),
  0,
  'a row of 1 hit holds 0 after a refund'
);

-- Never below zero.
select is(
  public.refund_rate_limit('test-refund-basic', 86400, '2026-01-01 12:00:00+00'),
  false,
  'a refund answers false when the row holds no hit'
);

select is(
  (select hits from public.rate_limits where bucket = 'test-refund-basic'),
  0,
  'a row at 0 hits stays at 0, never negative'
);

-- Never inserts.
select is(
  public.refund_rate_limit('test-refund-missing', 86400, '2026-01-01 12:00:00+00'),
  false,
  'a refund answers false when the bucket has no row'
);

select is(
  (select count(*)::int from public.rate_limits where bucket = 'test-refund-missing'),
  0,
  'a refund with no row inserts none'
);

-- Another window is never touched. The turn was taken at 23:59:59 on the
-- first day and the refund is for it, whatever the time of the call, so the
-- second day's row must not move.
insert into public.rate_limits (bucket, window_start, hits) values
  ('test-refund-windows', '2026-01-01 00:00:00+00', 3),
  ('test-refund-windows', '2026-01-02 00:00:00+00', 3);

select is(
  public.refund_rate_limit('test-refund-windows', 86400, '2026-01-01 23:59:59+00'),
  true,
  'a turn taken at 23:59:59 is given back from its own window'
);

select is(
  (select hits from public.rate_limits where bucket = 'test-refund-windows' and window_start = '2026-01-01 00:00:00+00'),
  2,
  'the window that held the moment lost one hit'
);

select is(
  (select hits from public.rate_limits where bucket = 'test-refund-windows' and window_start = '2026-01-02 00:00:00+00'),
  3,
  'the next day window is left alone, so a refund after midnight cannot take a hit off the new day'
);

select is(
  public.refund_rate_limit('test-refund-windows', 86400, '2026-01-02 00:00:10+00'),
  true,
  'a turn taken at 00:00:10 is given back from the second window'
);

select results_eq(
  $$ select window_start::text, hits from public.rate_limits where bucket = 'test-refund-windows' order by window_start $$,
  $$ values ('2026-01-01 00:00:00+00', 2), ('2026-01-02 00:00:00+00', 2) $$,
  'each refund took exactly one hit off its own window'
);

-- A moment exactly on a window start belongs to the window that starts there.
insert into public.rate_limits (bucket, window_start, hits) values
  ('test-refund-edge', '2026-01-01 00:00:00+00', 1),
  ('test-refund-edge', '2026-01-02 00:00:00+00', 1);

select is(
  public.refund_rate_limit('test-refund-edge', 86400, '2026-01-02 00:00:00+00'),
  true,
  'a moment exactly at midnight is given back from the window that starts there'
);

select results_eq(
  $$ select window_start::text, hits from public.rate_limits where bucket = 'test-refund-edge' order by window_start $$,
  $$ values ('2026-01-01 00:00:00+00', 1), ('2026-01-02 00:00:00+00', 0) $$,
  'the window that ended at midnight kept its hit'
);

-- Another bucket is never touched.
insert into public.rate_limits (bucket, window_start, hits) values
  ('test-refund-mine', '2026-01-01 00:00:00+00', 2),
  ('test-refund-bystander', '2026-01-01 00:00:00+00', 2);

select is(
  public.refund_rate_limit('test-refund-mine', 86400, '2026-01-01 12:00:00+00'),
  true,
  'a refund on one bucket answers true'
);

select is(
  (select hits from public.rate_limits where bucket = 'test-refund-bystander'),
  2,
  'a refund leaves another bucket in the same window alone'
);

-- consume_rate_limit() counts a hit it refuses, so a row can sit above its
-- limit. A refund follows an allowed hit and takes one off whatever the count.
insert into public.rate_limits (bucket, window_start, hits)
values ('test-refund-over', '2026-01-01 00:00:00+00', 5);

select is(
  public.refund_rate_limit('test-refund-over', 86400, '2026-01-01 12:00:00+00'),
  true,
  'a refund answers true on a row that sits above its limit'
);

select is(
  (select hits from public.rate_limits where bucket = 'test-refund-over'),
  4,
  'a row above its limit loses exactly one hit'
);

-- A null bucket matches no row.
select is(
  public.refund_rate_limit(null, 86400, '2026-01-01 12:00:00+00'),
  false,
  'a null bucket matches no row and answers false'
);

-- Bad arguments.
select throws_ok(
  $$ select public.refund_rate_limit('test-refund-invalid', 0, '2026-01-01 12:00:00+00') $$,
  '22023',
  'p_window_seconds must be at least 1',
  'a p_window_seconds of 0 is rejected with invalid_parameter_value'
);

select throws_ok(
  $$ select public.refund_rate_limit('test-refund-invalid', null, '2026-01-01 12:00:00+00') $$,
  '22023',
  'p_window_seconds must be at least 1',
  'a null p_window_seconds is rejected with invalid_parameter_value'
);

select throws_ok(
  $$ select public.refund_rate_limit('test-refund-invalid', 86400, null) $$,
  '22023',
  'p_taken_at must not be null',
  'a null p_taken_at is rejected with invalid_parameter_value'
);

-- Anon.
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

select throws_ok(
  $$ select public.refund_rate_limit('test-refund-mine', 86400, '2026-01-01 12:00:00+00') $$,
  '42501',
  'permission denied for function refund_rate_limit',
  'anon cannot call refund_rate_limit'
);

reset role;

-- Authenticated.
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"41000000-0000-4000-8000-00000000000a"}';

select throws_ok(
  $$ select public.refund_rate_limit('test-refund-mine', 86400, '2026-01-01 12:00:00+00') $$,
  '42501',
  'permission denied for function refund_rate_limit',
  'authenticated cannot call refund_rate_limit'
);

reset role;

-- Service role.
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';

select lives_ok(
  $$ select public.refund_rate_limit('test-refund-mine', 86400, '2026-01-01 12:00:00+00') $$,
  'service_role can call refund_rate_limit'
);

reset role;

select * from finish();
