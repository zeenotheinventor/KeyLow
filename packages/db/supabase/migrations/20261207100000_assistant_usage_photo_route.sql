-- One check widens for photo logging (ADR 0003, Amendment 29, which wins over any other description).
--
-- `assistant_usage.route` gains `photo_read`, the route of both model calls of a photo: the image call
-- that names the foods and the call that picks each food from the catalogue. Both use the `none`
-- transport, which the transport check already allows.
--
-- Nothing else changes: no column, grant, policy, view or row. The check keeps its name, and adding a
-- value to a check can never fail on existing rows, so this applies to a database that holds any data.

alter table public.assistant_usage drop constraint assistant_usage_route_check;
alter table public.assistant_usage
  add constraint assistant_usage_route_check
  check (route in (
    'describe_or_ask', 'compact', 'recipe_parse', 'recipe_generate', 'plan_generate', 'photo_read'
  ));
