-- Ingreso de empleados desde ECOportal. El portal dice quién es (correo); los permisos siguen saliendo de las áreas y
-- formularios de Ecodatos.
--
-- La función es la única puerta a `auth.users`: devuelve solo id y correo, y solo la ejecuta la botonera. Toca `public`:
-- la corre el dueño (postgres), que es quien puede leer `auth`.
create or replace function public.botonera_usuario_por_email(p_email text)
returns table (id uuid, email text)
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  -- Se excluyen las cuentas dadas de baja o suspendidas (columnas de Supabase; si no existen, no filtran).
  return query
    select u.id, lower(u.email)::text
      from auth.users u
     where lower(u.email) = lower(btrim(p_email))
       and to_jsonb(u) ->> 'deleted_at' is null
       and coalesce((to_jsonb(u) ->> 'banned_until')::timestamptz, '-infinity') < now();
end;
$$;

revoke all on function public.botonera_usuario_por_email(text) from public;
do $$
declare
  rol text;
begin
  foreach rol in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on function public.botonera_usuario_por_email(text) from %I', rol);
    end if;
  end loop;
end $$;
grant execute on function public.botonera_usuario_por_email(text) to botonera;

-- Sesiones abiertas desde el portal (en la base queda solo el hash de la cookie).
create table pagos.empleado_sesiones (
  cookie_hash text primary key,
  user_id     uuid not null,
  email       text not null,
  created_at  timestamptz not null default now()
);

-- Cada pase de ingreso sirve una sola vez.
create table pagos.sso_jti (
  jti    text primary key,
  expira bigint not null
);

alter table pagos.empleado_sesiones enable row level security;
alter table pagos.sso_jti enable row level security;
create policy botonera_api on pagos.empleado_sesiones for all to botonera using (true) with check (true);
create policy botonera_api on pagos.sso_jti for all to botonera using (true) with check (true);
grant select, insert, update, delete on pagos.empleado_sesiones, pagos.sso_jti to botonera;
