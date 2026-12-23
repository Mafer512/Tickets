-- =====================================================================
-- Gestor de Tickets: primer acceso con correo, después con el nombre
-- Ejecutar completo en: Supabase › SQL Editor › New query › Run
-- Solo crea funciones y un disparador: no modifica tablas, cuentas,
-- contraseñas ni tickets. Se puede volver a ejecutar.
-- Es la sección 1b de schema.sql; si cambias una, cambia la otra.
-- =====================================================================

begin;

create or replace function public.nombre_de_acceso(p text)
returns text language sql immutable set search_path = public as $$
  select trim(regexp_replace(
    regexp_replace(normalize(lower(coalesce(p, '')), NFD), '[\u0300-\u036f]', '', 'g'),
    '\s+', ' ', 'g'));
$$;

create or replace function public.validar_nombre_unico()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    -- Altas desde el panel de Supabase: el nombre es provisional, no se valida
    if auth.uid() is null then return new; end if;
  elsif public.nombre_de_acceso(new.nombre) = public.nombre_de_acceso(old.nombre) then
    return new;
  end if;
  if char_length(public.nombre_de_acceso(new.nombre)) < 2 then
    raise exception 'Escribe el nombre del integrante';
  end if;
  if exists (select 1 from public.perfiles
              where id <> new.id and public.nombre_de_acceso(nombre) = public.nombre_de_acceso(new.nombre)) then
    raise exception 'Ya existe un integrante con ese nombre. Agrega un apellido para distinguirlo.';
  end if;
  return new;
end $$;

drop trigger if exists validar_nombre_unico on public.perfiles;
create trigger validar_nombre_unico before insert or update of nombre on public.perfiles
  for each row execute function public.validar_nombre_unico();

-- La usa la página de acceso antes de iniciar sesión. Devuelve null si el
-- nombre no existe o si la cuenta aún no ha entrado con su correo. La contraseña la sigue validando Supabase Auth.
create or replace function public.correo_de_acceso(p_nombre text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_correos text[];
begin
  if public.nombre_de_acceso(p_nombre) = '' then return null; end if;
  select array_agg(u.email::text) into v_correos
    from public.perfiles p join auth.users u on u.id = p.id
   where public.nombre_de_acceso(p.nombre) = public.nombre_de_acceso(p_nombre)
     and u.last_sign_in_at is not null;
  if cardinality(v_correos) > 1 then
    raise exception 'Hay más de un integrante con ese nombre. Pide al coordinador que los distinga.';
  end if;
  return v_correos[1];
end $$;

revoke all on function public.correo_de_acceso(text) from public;
grant execute on function public.correo_de_acceso(text) to anon, authenticated;

commit;
