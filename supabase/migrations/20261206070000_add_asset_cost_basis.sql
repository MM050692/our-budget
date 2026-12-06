alter table public.assets
  add column if not exists cost_basis numeric(20, 2),
  add column if not exists cost_currency character(3),
  add column if not exists acquired_date date;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.assets'::regclass
      and conname = 'assets_cost_basis_nonnegative'
  ) then
    alter table public.assets
      add constraint assets_cost_basis_nonnegative
      check (cost_basis is null or cost_basis >= 0);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.assets'::regclass
      and conname = 'assets_cost_currency_allowed'
  ) then
    alter table public.assets
      add constraint assets_cost_currency_allowed
      check (cost_currency is null or btrim(cost_currency) in ('AED', 'MVR', 'INR', 'USD'));
  end if;
end
$$;

comment on column public.assets.cost_basis is 'Total amount paid for the asset in cost_currency; kept separate from current value.';
comment on column public.assets.cost_currency is 'Currency used for cost_basis.';
comment on column public.assets.acquired_date is 'Optional date the household acquired the asset.';
