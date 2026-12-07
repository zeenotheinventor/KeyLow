-- Asserts the one check that ADR 0003, Amendment 29 widens for photo logging: assistant_usage.route
-- accepts `photo_read`, the route of both model calls of a photo (the image call and the food pick call),
-- with the `none` transport. A value nobody named is still refused.
--
-- A photo's rows carry a fresh uuid in `turn_id` that names no assistant_turns row, because the column
-- has no foreign key (Amendment 14), so this file creates no turn. It inserts as service_role, the role
-- the assistant function writes usage with.
--
-- `supabase test db` runs this file as postgres inside a transaction that is rolled back, so nothing
-- created here persists. Every fixture id starts with 11630000 and the email with key1163-. The rows
-- hold a made up model name and zero counts, no health value.

begin;

select plan(5);

insert into auth.users (instance_id, id, aud, role, email) values
  ('00000000-0000-0000-0000-000000000000', '11630000-0000-4000-8000-0000000000aa', 'authenticated', 'authenticated', 'key1163-photo-route@keylow.test');

set local role service_role;

select lives_ok($$insert into public.assistant_usage (user_id, turn_id, route, model, input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens, cost_usd_micros, latency_ms, transport) values ('11630000-0000-4000-8000-0000000000aa', '11630000-0000-4000-8000-000000000b11', 'photo_read', 'test-model', 0, 0, 0, 0, 0, 0, 'none')$$, 'the route photo_read is accepted');
select lives_ok(
  $$insert into public.assistant_usage (user_id, turn_id, route, model, input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens, cost_usd_micros, latency_ms, transport) values ('11630000-0000-4000-8000-0000000000aa', '11630000-0000-4000-8000-000000000b11', 'photo_read', 'test-model', 0, 0, 0, 0, 0, 0, 'none')$$,
  'a second photo_read row with the same turn id is accepted, as the image call and the pick call share one'
);
select throws_ok(
  $$insert into public.assistant_usage (user_id, turn_id, route, model, input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens, cost_usd_micros, latency_ms, transport) values ('11630000-0000-4000-8000-0000000000aa', '11630000-0000-4000-8000-000000000b11', 'photo_x', 'test-model', 0, 0, 0, 0, 0, 0, 'none')$$,
  '23514',
  'new row for relation "assistant_usage" violates check constraint "assistant_usage_route_check"',
  'a route outside the six is refused'
);

reset role;

select is(
  (select count(*)::int from public.assistant_usage
    where user_id = '11630000-0000-4000-8000-0000000000aa' and route = 'photo_read' and transport = 'none'),
  2,
  'both photo_read rows are stored with the none transport'
);
select is(
  (select count(*)::int from public.assistant_turns
    where user_id = '11630000-0000-4000-8000-0000000000aa'),
  0,
  'a photo names no assistant_turns row'
);

select * from finish();

rollback;
