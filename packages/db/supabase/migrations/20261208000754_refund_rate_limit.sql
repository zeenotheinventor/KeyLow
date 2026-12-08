-- refund_rate_limit: takes one hit back from a rate limit bucket, for the
-- caller that spent it and then could not do the work. Shape and rules come
-- from docs/adr/0003-data-model.md, Amendment 30, for ADR 0006, Amendment 10.
-- Nothing calls it until the photo route of KEY-1196 does, so applying this
-- file changes no behaviour.

-- Takes one hit off the row of p_bucket whose window holds p_taken_at, and
-- says whether it did. The window is found the way consume_rate_limit() finds
-- it, by date_bin from the epoch over p_window_seconds, so the caller passes
-- the moment the hit was taken and gets the same window back. The refund
-- never goes to another window: a turn taken at 23:59:59 and given back at
-- 00:00:10 lowers the row of the day it was taken, never the new day.
--
-- It answers true when it took a hit off and false when it did not. It does
-- nothing, and answers false, when the row does not exist (the window was
-- pruned by a later consume_rate_limit() call, or the hit was never taken)
-- or when the row holds no hit. It never makes hits negative and never
-- inserts a row.
--
-- consume_rate_limit() counts a hit even when it refuses it, so hits can sit
-- above the limit. A refund only ever follows an allowed hit, one the caller
-- spent and then could not use, so taking one off is right: it undoes that
-- hit and no other. A row above its limit is still above it after the
-- refund, and the caller who was refused stays refused.
--
-- The bound on how many refunds one person gets is not here. The caller
-- spends it with consume_rate_limit() on a bucket of its own.
--
-- The function does not know whether the hit was allowed, whether it was
-- already given back, or whether the bucket should be refundable. The caller
-- must make one refund call per allowed hit, on its own turn bucket only, and
-- must never retry it. A bucket such as off-search:global must never be
-- refunded, because it is shared by every person.
--
-- Security definer, because the table is closed to every API role. The empty
-- search_path forces every object reference below to be schema-qualified.
-- Only the service role may execute it, as with consume_rate_limit(): a
-- caller who could would be able to take back hits from any bucket and
-- reopen a limit they had used up.
--
-- A p_window_seconds that is null or below 1, or a null p_taken_at, raises
-- invalid_parameter_value (SQLSTATE 22023). Neither could describe a real
-- window. A null p_bucket equals no row, so it answers false and raises
-- nothing.
create function public.refund_rate_limit(p_bucket text, p_window_seconds integer, p_taken_at timestamptz)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_window_start timestamptz;
begin
  if coalesce(p_window_seconds, 0) < 1 then
    raise exception 'p_window_seconds must be at least 1' using errcode = '22023';
  end if;
  if p_taken_at is null then
    raise exception 'p_taken_at must not be null' using errcode = '22023';
  end if;

  v_window_start := pg_catalog.date_bin(
    pg_catalog.make_interval(secs => p_window_seconds), p_taken_at, 'epoch'::timestamptz
  );

  update public.rate_limits
  set hits = hits - 1
  where bucket = p_bucket and window_start = v_window_start and hits > 0;

  return found;
end;
$$;

revoke execute on function public.refund_rate_limit(text, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.refund_rate_limit(text, integer, timestamptz) to service_role;
