-- En Supabase los privilegios por defecto dan `execute` a anon y authenticated, y revocar a `public` no los quita:
-- cualquiera podía preguntar si un usuario ve la recaudación. Solo la usa `recaudacion_estadisticas` (por dentro).
do $$
declare
  rol text;
begin
  foreach rol in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on function public.recaudacion_puede_ver(uuid) from %I', rol);
    end if;
  end loop;
end $$;
