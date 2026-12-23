-- =====================================================================
-- Gestor de Tickets: usuario por integrante (j.ramirez, ja.ramirez…)
-- Ejecutar completo en: Supabase › SQL Editor › New query › Run
-- Agrega la columna «usuario» a los perfiles que ya existen y la llena.
-- No crea cuentas ni cambia nombres, correos, contraseñas o tickets.
-- Se puede volver a ejecutar. Sustituye a acceso-por-nombre.sql.
-- Es la sección 1b de schema.sql; si cambias una, cambia la otra.
-- =====================================================================

begin;

alter table public.perfiles add column if not exists usuario text;
create unique index if not exists perfiles_usuario_unico on public.perfiles (usuario);

-- Minúsculas, sin acentos y sin espacios de más
create or replace function public.nombre_de_acceso(p text)
returns text language sql immutable set search_path = public as $$
  select trim(regexp_replace(
    regexp_replace(normalize(lower(coalesce(p, '')), NFD), '[\u0300-\u036f]', '', 'g'),
    '\s+', ' ', 'g'));
$$;

-- Propone un usuario libre para ese nombre. Con tres palabras o más, las dos
-- últimas se toman como apellidos («de la Cruz» cuenta como una sola).
create or replace function public.generar_usuario(p_nombre text, p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_palabra text;
  v_prefijo text := '';
  v_grupos text[] := '{}';     -- nombres y apellidos, con sus partículas
  v_iniciales text[] := '{}';
  v_n int;
  v_ape int;                   -- posición del primer apellido
  v_apellido text;
  v_primero text;
  v_opciones text[] := '{}';
  v_base text;
  v_u text;
  i int;
begin
  foreach v_palabra in array string_to_array(public.nombre_de_acceso(p_nombre), ' ') loop
    v_palabra := regexp_replace(v_palabra, '[^a-z0-9.]', '', 'g');
    continue when v_palabra = '';
    if v_palabra in ('de', 'del', 'la', 'las', 'los', 'y', 'da', 'di', 'van', 'von') then
      v_prefijo := v_prefijo || v_palabra;
    else
      v_grupos := v_grupos || (v_prefijo || v_palabra);
      v_iniciales := v_iniciales || left(v_palabra, 1);
      v_prefijo := '';
    end if;
  end loop;

  v_n := cardinality(v_grupos);
  if v_n >= 2 then
    v_ape := case when v_n >= 3 then v_n - 1 else 2 end;
    v_apellido := left(replace(v_grupos[v_ape], '.', ''), 30);
    v_primero := replace(v_grupos[1], '.', '');
    if v_apellido <> '' and v_primero <> '' then
      v_opciones := v_opciones || (left(v_primero, 1) || '.' || v_apellido);
      if v_ape > 2 then
        v_opciones := v_opciones || (replace(array_to_string(v_iniciales[1:v_ape - 1], ''), '.', '') || '.' || v_apellido);
      end if;
      for i in 2..least(char_length(v_primero), 20) loop
        v_opciones := v_opciones || (left(v_primero, i) || '.' || v_apellido);
      end loop;
    end if;
  end if;
  -- Una sola palabra (p. ej. la primera parte del correo): se usa tal cual
  if cardinality(v_opciones) = 0 then
    v_base := left(trim(both '.' from regexp_replace(coalesce(v_grupos[1], ''), '\.+', '.', 'g')), 40);
    v_opciones := array[case when char_length(v_base) >= 2 then trim(both '.' from v_base) else 'usuario' end];
  end if;

  foreach v_u in array v_opciones loop
    if not exists (select 1 from public.perfiles where usuario = v_u and id <> p_id) then return v_u; end if;
  end loop;
  i := 2;
  loop
    v_u := v_opciones[1] || i;
    if not exists (select 1 from public.perfiles where usuario = v_u and id <> p_id) then return v_u; end if;
    i := i + 1;
  end loop;
end $$;
revoke all on function public.generar_usuario(text, uuid) from public, anon, authenticated;

create or replace function public.asignar_usuario()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.nombre is distinct from old.nombre and char_length(public.nombre_de_acceso(new.nombre)) < 2 then
      raise exception 'Escribe el nombre del integrante';
    end if;
    -- Cambiar el nombre no cambia el usuario
    if new.usuario is not null and new.usuario is not distinct from old.usuario then return new; end if;
    if auth.uid() is not null and not public.es_coordinador() then
      raise exception 'Solo el coordinador puede cambiar el usuario';
    end if;
  end if;

  -- Uno a la vez: dos altas simultáneas no pueden tomar el mismo usuario
  perform pg_advisory_xact_lock(hashtext('perfiles.usuario'));
  new.usuario := public.nombre_de_acceso(new.usuario);
  if new.usuario = '' then
    new.usuario := public.generar_usuario(new.nombre, new.id);
  elsif new.usuario !~ '^[a-z0-9]+(\.[a-z0-9]+)*$' or char_length(new.usuario) not between 2 and 60 then
    raise exception 'El usuario solo puede llevar letras, números y puntos, por ejemplo j.ramirez';
  elsif exists (select 1 from public.perfiles where usuario = new.usuario and id <> new.id) then
    raise exception 'El usuario % ya está ocupado. Elige otro o deja el campo vacío para generarlo.', new.usuario;
  end if;
  return new;
end $$;

-- Ya puede haber dos integrantes con el mismo nombre: los distingue el usuario
drop trigger if exists validar_nombre_unico on public.perfiles;
drop function if exists public.validar_nombre_unico();
drop trigger if exists asignar_usuario on public.perfiles;
create trigger asignar_usuario before insert or update on public.perfiles
  for each row execute function public.asignar_usuario();

-- Usuario para los integrantes que ya existían, del más antiguo al más nuevo
do $$
declare v_id uuid;
begin
  for v_id in select id from public.perfiles where usuario is null order by creado_en, id loop
    update public.perfiles set usuario = null where id = v_id;
  end loop;
end $$;
alter table public.perfiles alter column usuario set not null;

-- La usa la página de acceso antes de iniciar sesión: recibe el usuario (o el
-- nombre completo) y devuelve el correo de la cuenta. Devuelve null si no
-- existe o si la cuenta aún no ha entrado con su correo. La contraseña la
-- sigue validando Supabase Auth.
create or replace function public.correo_de_acceso(p_nombre text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_dato text := public.nombre_de_acceso(p_nombre);
  v_correos text[];
begin
  if v_dato = '' then return null; end if;
  select array_agg(u.email::text) into v_correos
    from public.perfiles p join auth.users u on u.id = p.id
   where p.usuario = v_dato and u.last_sign_in_at is not null;
  if v_correos is null then
    select array_agg(u.email::text) into v_correos
      from public.perfiles p join auth.users u on u.id = p.id
     where public.nombre_de_acceso(p.nombre) = v_dato and u.last_sign_in_at is not null;
  end if;
  if cardinality(v_correos) > 1 then
    raise exception 'Hay más de un integrante con ese nombre. Entra con tu usuario o tu correo.';
  end if;
  return v_correos[1];
end $$;

revoke all on function public.correo_de_acceso(text) from public;
grant execute on function public.correo_de_acceso(text) to anon, authenticated;

commit;

notify pgrst, 'reload schema';

-- Resultado: el usuario que quedó asignado a cada integrante
select usuario, nombre, area, email, rol, activo from public.perfiles order by usuario;
