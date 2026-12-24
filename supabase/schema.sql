-- =====================================================================
-- S.A.G.A. · Gestor de Tickets — Esquema de base de datos (Supabase)
-- Ejecutar completo en: Supabase › SQL Editor › New query › Run
-- Es idempotente: se puede volver a ejecutar sin perder datos.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Perfiles de los integrantes del grupo
-- ---------------------------------------------------------------------
create table if not exists public.perfiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  nombre     text not null default '',
  area       text not null default '',
  rol        text not null default 'agente' check (rol in ('coordinador', 'agente')),
  activo     boolean not null default true,
  creado_en  timestamptz not null default now()
);

-- Crea el perfil automáticamente al dar de alta un usuario en Authentication
create or replace function public.crear_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (id, email, nombre)
  values (new.id, new.email, coalesce(nullif(new.raw_user_meta_data->>'nombre', ''), split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.crear_perfil();

-- Perfiles para usuarios que ya existían antes de correr este script
insert into public.perfiles (id, email, nombre)
select u.id, u.email, split_part(u.email, '@', 1) from auth.users u
on conflict (id) do nothing;

-- Funciones auxiliares para las políticas
create or replace function public.es_miembro()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and activo);
$$;

create or replace function public.es_coordinador()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and activo and rol = 'coordinador');
$$;

-- Un agente puede editar su nombre y área, pero no su rol ni su estado
create or replace function public.proteger_perfil()
returns trigger language plpgsql set search_path = public as $$
begin
  -- Solo aplica a usuarios de la app; el SQL Editor (postgres) queda libre
  if current_user in ('anon', 'authenticated') and not public.es_coordinador() and (new.rol is distinct from old.rol or new.activo is distinct from old.activo or new.email is distinct from old.email) then
    raise exception 'Solo el coordinador puede cambiar roles o activar/desactivar usuarios';
  end if;
  return new;
end $$;

drop trigger if exists proteger_perfil on public.perfiles;
create trigger proteger_perfil before update on public.perfiles
  for each row execute function public.proteger_perfil();

-- ---------------------------------------------------------------------
-- 1b. Usuario de cada integrante e inicio de sesión
--     El usuario es la inicial del primer nombre y el primer apellido:
--     Juan André Ramírez Ortiz → j.ramirez. Si ya está ocupado se prueba con
--     las iniciales de los nombres (ja.ramirez), luego con más letras del
--     primer nombre (ju.ramirez…) y al final con un número (j.ramirez2).
--     La primera vez se entra con correo y contraseña; después también con
--     el usuario. El primer acceso se reconoce por auth.users.last_sign_in_at.
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- 2. Tickets
-- ---------------------------------------------------------------------
create table if not exists public.tickets (
  id                  bigint generated always as identity primary key,
  folio               text unique,
  tipo                text not null check (tipo in ('sugerencia', 'opinion', 'consulta', 'incidencia')),
  prioridad           text not null default 'media' check (prioridad in ('baja', 'media', 'alta', 'critica')),
  asunto              text not null check (char_length(asunto) between 3 and 120),
  mensaje             text not null check (char_length(mensaje) between 5 and 2000),
  solicitante_nombre  text not null check (char_length(solicitante_nombre) between 2 and 100),
  solicitante_area    text not null default '' check (char_length(solicitante_area) <= 100),
  plataforma          text not null default 'Web' check (char_length(plataforma) <= 80),
  pagina_origen       text not null default '' check (char_length(pagina_origen) <= 500),
  navegador           text not null default '' check (char_length(navegador) <= 200),
  imagen_path         text,
  estado              text not null default 'nuevo' check (estado in ('nuevo', 'asignado', 'en_proceso', 'resuelto', 'cerrado')),
  asignado_a          uuid references public.perfiles(id) on delete set null,
  asignado_por        uuid references public.perfiles(id) on delete set null,
  asignado_en         timestamptz,
  resuelto_en         timestamptz,
  origen              text not null default 'publico' check (origen in ('publico', 'interno')),
  creado_por          uuid references public.perfiles(id) on delete set null,
  creado_en           timestamptz not null default now(),
  actualizado_en      timestamptz not null default now()
);

-- Clave privada que recibe quien envía el reporte (para que el asistente
-- pueda anotar o resolver su propio folio sin iniciar sesión)
alter table public.tickets add column if not exists token_publico uuid not null default gen_random_uuid();

create index if not exists tickets_estado_idx on public.tickets (estado);
create index if not exists tickets_asignado_idx on public.tickets (asignado_a);
create index if not exists tickets_creado_idx on public.tickets (creado_en desc);

-- Folio legible: TCK-2026-00042
create or replace function public.tickets_antes_insertar()
returns trigger language plpgsql set search_path = public as $$
begin
  new.folio := 'TCK-' || to_char(now() at time zone 'America/Mexico_City', 'YYYY') || '-' || lpad(new.id::text, 5, '0');
  new.creado_en := now();
  new.actualizado_en := now();
  new.estado := case when new.asignado_a is null then 'nuevo' else 'asignado' end;
  new.resuelto_en := null;
  if new.asignado_a is not null then
    new.asignado_en := now();
    new.asignado_por := auth.uid();
  end if;
  return new;
end $$;

drop trigger if exists tickets_antes_insertar on public.tickets;
create trigger tickets_antes_insertar before insert on public.tickets
  for each row execute function public.tickets_antes_insertar();

-- Reglas al actualizar: permisos por campo, fechas automáticas
create or replace function public.tickets_antes_actualizar()
returns trigger language plpgsql set search_path = public as $$
begin
  -- Un agente solo puede cambiar el estado de los tickets que tiene asignados
  if current_user in ('anon', 'authenticated') and not public.es_coordinador() then
    if (new.tipo, new.prioridad, new.asunto, new.mensaje, new.solicitante_nombre, new.solicitante_area, new.plataforma, new.imagen_path, new.asignado_a, new.folio, new.creado_en)
       is distinct from
       (old.tipo, old.prioridad, old.asunto, old.mensaje, old.solicitante_nombre, old.solicitante_area, old.plataforma, old.imagen_path, old.asignado_a, old.folio, old.creado_en) then
      raise exception 'Solo el coordinador puede modificar o reasignar el ticket';
    end if;
  end if;

  new.folio := old.folio;
  new.creado_en := old.creado_en;
  new.actualizado_en := now();

  if new.asignado_a is distinct from old.asignado_a then
    new.asignado_en := case when new.asignado_a is null then null else now() end;
    new.asignado_por := case when new.asignado_a is null then null else auth.uid() end;
    if new.asignado_a is not null and new.estado = 'nuevo' then new.estado := 'asignado'; end if;
    if new.asignado_a is null and new.estado = 'asignado' then new.estado := 'nuevo'; end if;
  end if;

  if new.estado is distinct from old.estado then
    if new.estado in ('resuelto', 'cerrado') then
      new.resuelto_en := coalesce(old.resuelto_en, now());
    else
      new.resuelto_en := null;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists tickets_antes_actualizar on public.tickets;
create trigger tickets_antes_actualizar before update on public.tickets
  for each row execute function public.tickets_antes_actualizar();

-- ---------------------------------------------------------------------
-- 3. Bitácora de actividad (comentarios y cambios)
-- ---------------------------------------------------------------------
create table if not exists public.ticket_actividad (
  id         bigint generated always as identity primary key,
  ticket_id  bigint not null references public.tickets(id) on delete cascade,
  autor_id   uuid references public.perfiles(id) on delete set null,
  tipo       text not null default 'comentario' check (tipo in ('creacion', 'comentario', 'estado', 'asignacion', 'prioridad')),
  texto      text not null check (char_length(texto) between 1 and 2000),
  creado_en  timestamptz not null default now()
);
create index if not exists actividad_ticket_idx on public.ticket_actividad (ticket_id, creado_en);

-- Comentarios que también ve el solicitante al consultar su folio, con
-- evidencia opcional (imagen en el bucket público «evidencias»)
alter table public.ticket_actividad add column if not exists publico boolean not null default false;
alter table public.ticket_actividad add column if not exists imagen_path text;

create or replace function public.tickets_bitacora()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  nombre_asig text;
begin
  if tg_op = 'INSERT' then
    insert into public.ticket_actividad (ticket_id, autor_id, tipo, texto)
    values (new.id, auth.uid(), 'creacion',
            case when new.origen = 'publico' then 'Recibido desde ' || new.plataforma || ' (formulario público)' else 'Registrado internamente' end);
    return new;
  end if;

  if new.asignado_a is distinct from old.asignado_a then
    select nombre into nombre_asig from public.perfiles where id = new.asignado_a;
    insert into public.ticket_actividad (ticket_id, autor_id, tipo, texto)
    values (new.id, auth.uid(), 'asignacion', coalesce('Asignado a ' || nombre_asig, 'Se retiró la asignación'));
  end if;
  if new.estado is distinct from old.estado then
    insert into public.ticket_actividad (ticket_id, autor_id, tipo, texto)
    values (new.id, auth.uid(), 'estado', 'Estado: ' || replace(old.estado, '_', ' ') || ' → ' || replace(new.estado, '_', ' '));
  end if;
  if new.prioridad is distinct from old.prioridad then
    insert into public.ticket_actividad (ticket_id, autor_id, tipo, texto)
    values (new.id, auth.uid(), 'prioridad', 'Prioridad: ' || old.prioridad || ' → ' || new.prioridad);
  end if;
  return new;
end $$;

drop trigger if exists tickets_bitacora on public.tickets;
create trigger tickets_bitacora after insert or update on public.tickets
  for each row execute function public.tickets_bitacora();

-- ---------------------------------------------------------------------
-- 4. Seguridad por filas (RLS)
-- ---------------------------------------------------------------------
alter table public.perfiles enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_actividad enable row level security;

drop policy if exists perfiles_ver on public.perfiles;
create policy perfiles_ver on public.perfiles for select to authenticated
  using (public.es_miembro() or id = auth.uid());

drop policy if exists perfiles_editar on public.perfiles;
create policy perfiles_editar on public.perfiles for update to authenticated
  using (public.es_coordinador() or (id = auth.uid() and public.es_miembro()))
  with check (public.es_coordinador() or id = auth.uid());

drop policy if exists tickets_ver on public.tickets;
create policy tickets_ver on public.tickets for select to authenticated
  using (public.es_miembro());

drop policy if exists tickets_crear on public.tickets;
create policy tickets_crear on public.tickets for insert to authenticated
  with check (public.es_miembro() and origen = 'interno' and creado_por = auth.uid()
              and (asignado_a is null or public.es_coordinador()));

drop policy if exists tickets_editar on public.tickets;
create policy tickets_editar on public.tickets for update to authenticated
  using (public.es_coordinador() or (public.es_miembro() and asignado_a = auth.uid()))
  with check (public.es_coordinador() or (public.es_miembro() and asignado_a = auth.uid()));

drop policy if exists tickets_borrar on public.tickets;
create policy tickets_borrar on public.tickets for delete to authenticated
  using (public.es_coordinador());

drop policy if exists actividad_ver on public.ticket_actividad;
create policy actividad_ver on public.ticket_actividad for select to authenticated
  using (public.es_miembro());

drop policy if exists actividad_comentar on public.ticket_actividad;
create policy actividad_comentar on public.ticket_actividad for insert to authenticated
  with check (public.es_miembro() and autor_id = auth.uid() and tipo = 'comentario'
              and (imagen_path is null
                   or (publico and imagen_path ~ '^[A-Za-z0-9._-]+$')
                   or (not publico and imagen_path ~ '^interno/[A-Za-z0-9._-]+$')));

-- Permisos de tabla para la API. Los proyectos nuevos de Supabase ya no
-- los conceden solos; las políticas RLS de arriba siguen filtrando las
-- filas. El público (anon) NO recibe acceso a ninguna tabla.
grant usage on schema public to anon, authenticated;
grant select, update on public.perfiles to authenticated;
grant select, insert, update, delete on public.tickets to authenticated;
grant select, insert on public.ticket_actividad to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.es_miembro() to authenticated;
grant execute on function public.es_coordinador() to authenticated;

-- ---------------------------------------------------------------------
-- 5. Formulario público (sin inicio de sesión)
--    El público NO tiene acceso directo a las tablas: solo a estas dos
--    funciones, que validan los datos y devuelven el mínimo necesario.
-- ---------------------------------------------------------------------
-- Desde la v2 devuelve { id, folio, token } y solo acepta incidencias y
-- consultas: las ideas y opiniones van a la Comunidad (sección 9).
drop function if exists public.crear_ticket_publico(text, text, text, text, text, text, text, text, text, text);
create or replace function public.crear_ticket_publico(
  p_tipo text, p_prioridad text, p_asunto text, p_mensaje text,
  p_nombre text, p_area text default '', p_plataforma text default 'Web',
  p_pagina text default '', p_navegador text default '', p_imagen_path text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_t public.tickets;
  v_recientes int;
begin
  if p_tipo not in ('incidencia', 'consulta') then
    raise exception 'Las ideas y opiniones se publican en la comunidad, no como ticket';
  end if;
  -- Freno básico contra envíos masivos
  select count(*) into v_recientes from public.tickets
   where origen = 'publico' and creado_en > now() - interval '1 minute';
  if v_recientes >= 20 then
    raise exception 'Demasiados reportes en este momento. Intenta de nuevo en un minuto.';
  end if;

  if p_imagen_path is not null and p_imagen_path !~ '^publico/[A-Za-z0-9._-]+$' then
    raise exception 'Ruta de imagen no válida';
  end if;

  insert into public.tickets (tipo, prioridad, asunto, mensaje, solicitante_nombre, solicitante_area,
                              plataforma, pagina_origen, navegador, imagen_path, origen)
  values (p_tipo, coalesce(nullif(p_prioridad, ''), 'media'), trim(p_asunto), trim(p_mensaje), trim(p_nombre),
          left(coalesce(trim(p_area), ''), 100), left(coalesce(nullif(trim(p_plataforma), ''), 'Web'), 80),
          left(coalesce(p_pagina, ''), 500), left(coalesce(p_navegador, ''), 200), p_imagen_path, 'publico')
  returning * into v_t;
  return jsonb_build_object('id', v_t.id, 'folio', v_t.folio, 'token', v_t.token_publico);
end $$;

-- Consulta pública del avance de un folio (sin datos personales)
create or replace function public.consultar_folio(p_folio text)
returns table (folio text, tipo text, estado text, creado_en timestamptz, actualizado_en timestamptz)
language sql stable security definer set search_path = public as $$
  select t.folio, t.tipo, t.estado, t.creado_en, t.actualizado_en
    from public.tickets t where t.folio = upper(trim(p_folio));
$$;

-- Seguimiento del folio para el solicitante. Cualquiera con el folio ve el
-- estado; el historial (respuestas del equipo, evidencias y avance) solo se
-- muestra con la clave del reporte (la guarda el navegador que lo envió) o
-- con el nombre del solicitante tal como lo escribió. Los comentarios
-- internos del equipo nunca se muestran.
create or replace function public.normalizar_nombre(p text)
returns text language sql immutable as $$
  select lower(regexp_replace(translate(trim(coalesce(p, '')), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'), '\s+', ' ', 'g'));
$$;

create or replace function public.seguimiento_ticket(p_folio text, p_token uuid default null, p_nombre text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_t public.tickets;
begin
  select * into v_t from public.tickets where folio = upper(trim(p_folio));
  if v_t.id is null then return null; end if;
  if not ((p_token is not null and p_token = v_t.token_publico)
          or (char_length(trim(coalesce(p_nombre, ''))) >= 2
              and public.normalizar_nombre(p_nombre) = public.normalizar_nombre(v_t.solicitante_nombre))) then
    return jsonb_build_object('verificado', false, 'folio', v_t.folio, 'tipo', v_t.tipo, 'estado', v_t.estado,
                              'creado_en', v_t.creado_en, 'actualizado_en', v_t.actualizado_en);
  end if;
  return jsonb_build_object(
    'verificado', true, 'token', v_t.token_publico,
    'folio', v_t.folio, 'tipo', v_t.tipo, 'estado', v_t.estado, 'prioridad', v_t.prioridad,
    'asunto', v_t.asunto, 'mensaje', v_t.mensaje, 'nombre', v_t.solicitante_nombre, 'area', v_t.solicitante_area,
    'plataforma', v_t.plataforma, 'creado_en', v_t.creado_en, 'actualizado_en', v_t.actualizado_en,
    'asignado_en', v_t.asignado_en, 'resuelto_en', v_t.resuelto_en,
    'responsable', (select split_part(p.nombre, ' ', 1) from public.perfiles p where p.id = v_t.asignado_a),
    'historial', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'tipo', a.tipo, 'texto', a.texto, 'creado_en', a.creado_en, 'equipo', a.autor_id is not null,
               'autor', (select split_part(p.nombre, ' ', 1) from public.perfiles p where p.id = a.autor_id),
               'imagen', case when a.publico then a.imagen_path end)
             order by a.creado_en, a.id)
        from public.ticket_actividad a
       where a.ticket_id = v_t.id and a.tipo <> 'prioridad'
         and (a.tipo <> 'comentario' or a.publico or a.autor_id is null)), '[]'::jsonb));
end $$;

-- El solicitante confirma que su reporte resuelto quedó bien: se cierra
create or replace function public.confirmar_ticket_publico(p_folio text, p_token uuid, p_texto text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_t public.tickets;
begin
  select * into v_t from public.tickets where folio = upper(trim(p_folio)) and token_publico = p_token;
  if v_t.id is null then raise exception 'Folio no válido'; end if;
  if v_t.estado <> 'resuelto' then raise exception 'Solo se puede confirmar un reporte resuelto'; end if;
  insert into public.ticket_actividad (ticket_id, autor_id, tipo, texto, publico)
  values (v_t.id, null, 'comentario', left('El solicitante confirmó que quedó resuelto.' ||
          case when coalesce(trim(p_texto), '') <> '' then E'\n' || trim(p_texto) else '' end, 2000), true);
  update public.tickets set estado = 'cerrado' where id = v_t.id;
end $$;

revoke all on function public.seguimiento_ticket(text, uuid, text) from public;
grant execute on function public.seguimiento_ticket(text, uuid, text) to anon, authenticated;
revoke all on function public.confirmar_ticket_publico(text, uuid, text) from public;
grant execute on function public.confirmar_ticket_publico(text, uuid, text) to anon, authenticated;

revoke all on function public.crear_ticket_publico(text, text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.crear_ticket_publico(text, text, text, text, text, text, text, text, text, text) to anon, authenticated;
revoke all on function public.consultar_folio(text) from public;
grant execute on function public.consultar_folio(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 5b. Alta de integrantes y cambio de contraseña desde la app
--     Solo el coordinador puede usarlas. El perfil se crea solo con el
--     disparador al_crear_usuario; aquí se completan área y rol.
-- ---------------------------------------------------------------------
create or replace function public.crear_usuario(
  p_email text, p_password text, p_nombre text, p_area text default '', p_rol text default 'agente'
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid := gen_random_uuid();
  v_email text := lower(trim(p_email));
begin
  if not public.es_coordinador() then
    raise exception 'Solo el coordinador puede dar de alta integrantes';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'El correo no es válido';
  end if;
  if char_length(coalesce(p_password, '')) < 8 then
    raise exception 'La contraseña debe tener al menos 8 caracteres';
  end if;
  if char_length(trim(coalesce(p_nombre, ''))) < 2 then
    raise exception 'Escribe el nombre del integrante';
  end if;
  if p_rol not in ('agente', 'coordinador') then
    raise exception 'Rol no válido';
  end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'Ya existe un usuario con ese correo';
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('nombre', trim(p_nombre)), now(), now(),
    '', '', '', '', '', '', '', ''
  );

  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id::text, v_id,
          jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
          'email', now(), now(), now());

  update public.perfiles
     set nombre = left(trim(p_nombre), 100), area = left(coalesce(trim(p_area), ''), 100), rol = p_rol
   where id = v_id;
  return v_id;
end $$;

create or replace function public.cambiar_contrasena_usuario(p_id uuid, p_password text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.es_coordinador() then
    raise exception 'Solo el coordinador puede cambiar contraseñas de otros integrantes';
  end if;
  if char_length(coalesce(p_password, '')) < 8 then
    raise exception 'La contraseña debe tener al menos 8 caracteres';
  end if;
  update auth.users
     set encrypted_password = crypt(p_password, gen_salt('bf')),
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         updated_at = now()
   where id = p_id;
  if not found then raise exception 'El usuario no existe'; end if;
end $$;

revoke all on function public.crear_usuario(text, text, text, text, text) from public, anon;
grant execute on function public.crear_usuario(text, text, text, text, text) to authenticated;
revoke all on function public.cambiar_contrasena_usuario(uuid, text) from public, anon;
grant execute on function public.cambiar_contrasena_usuario(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Almacenamiento de capturas (bucket privado, máx. 5 MB, solo imágenes)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('capturas', 'capturas', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists capturas_subir_publico on storage.objects;
create policy capturas_subir_publico on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'capturas' and (storage.foldername(name))[1] in ('publico', 'interno'));

drop policy if exists capturas_ver_miembros on storage.objects;
create policy capturas_ver_miembros on storage.objects for select to authenticated
  using (bucket_id = 'capturas' and public.es_miembro());

drop policy if exists capturas_borrar_coordinador on storage.objects;
create policy capturas_borrar_coordinador on storage.objects for delete to authenticated
  using (bucket_id = 'capturas' and public.es_coordinador());

-- Evidencias que el equipo comparte con el solicitante. El bucket es público
-- para que se vean al consultar el folio sin iniciar sesión: cada archivo
-- tiene un nombre aleatorio y nadie puede listar el contenido del bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidencias', 'evidencias', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists evidencias_subir on storage.objects;
create policy evidencias_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'evidencias' and public.es_miembro());

drop policy if exists evidencias_borrar on storage.objects;
create policy evidencias_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'evidencias' and public.es_coordinador());

-- ---------------------------------------------------------------------
-- 7. Comunidad: ideas de mejora y opiniones
--    Es un foro para los integrantes; estas publicaciones NO son tickets.
-- ---------------------------------------------------------------------
create table if not exists public.comunidad (
  id             bigint generated always as identity primary key,
  tipo           text not null check (tipo in ('sugerencia', 'opinion')),
  asunto         text not null check (char_length(asunto) between 3 and 120),
  mensaje        text not null check (char_length(mensaje) between 5 and 2000),
  autor_nombre   text not null check (char_length(autor_nombre) between 2 and 100),
  autor_area     text not null default '' check (char_length(autor_area) <= 100),
  plataforma     text not null default 'Web' check (char_length(plataforma) <= 80),
  navegador      text not null default '' check (char_length(navegador) <= 200),
  imagen_path    text,
  estado         text not null default 'abierta' check (estado in ('abierta', 'en_analisis', 'aceptada', 'implementada', 'cerrada')),
  fijada         boolean not null default false,
  vistas         integer not null default 0,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index if not exists comunidad_creado_idx on public.comunidad (creado_en desc);

create table if not exists public.comunidad_respuestas (
  id              bigint generated always as identity primary key,
  publicacion_id  bigint not null references public.comunidad(id) on delete cascade,
  autor_id        uuid references public.perfiles(id) on delete set null,
  texto           text not null check (char_length(texto) between 1 and 2000),
  creado_en       timestamptz not null default now()
);
create index if not exists comunidad_resp_idx on public.comunidad_respuestas (publicacion_id, creado_en);

-- Cada respuesta marca actividad en la publicación
create or replace function public.comunidad_tocar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.comunidad set actualizado_en = now() where id = new.publicacion_id;
  return new;
end $$;
drop trigger if exists comunidad_tocar on public.comunidad_respuestas;
create trigger comunidad_tocar after insert on public.comunidad_respuestas
  for each row execute function public.comunidad_tocar();

alter table public.comunidad enable row level security;
alter table public.comunidad_respuestas enable row level security;

drop policy if exists comunidad_ver on public.comunidad;
create policy comunidad_ver on public.comunidad for select to authenticated using (public.es_miembro());
drop policy if exists comunidad_editar on public.comunidad;
create policy comunidad_editar on public.comunidad for update to authenticated
  using (public.es_coordinador()) with check (public.es_coordinador());
drop policy if exists comunidad_borrar on public.comunidad;
create policy comunidad_borrar on public.comunidad for delete to authenticated using (public.es_coordinador());

drop policy if exists comunidad_resp_ver on public.comunidad_respuestas;
create policy comunidad_resp_ver on public.comunidad_respuestas for select to authenticated using (public.es_miembro());
drop policy if exists comunidad_resp_crear on public.comunidad_respuestas;
create policy comunidad_resp_crear on public.comunidad_respuestas for insert to authenticated
  with check (public.es_miembro() and autor_id = auth.uid());
drop policy if exists comunidad_resp_borrar on public.comunidad_respuestas;
create policy comunidad_resp_borrar on public.comunidad_respuestas for delete to authenticated
  using (public.es_coordinador() or autor_id = auth.uid());

grant select, update, delete on public.comunidad to authenticated;
grant select, insert, delete on public.comunidad_respuestas to authenticated;

-- Publicar desde el formulario público (sin inicio de sesión)
create or replace function public.crear_publicacion_publica(
  p_tipo text, p_asunto text, p_mensaje text, p_nombre text, p_area text default '',
  p_plataforma text default 'Web', p_navegador text default '', p_imagen_path text default null
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
  v_recientes int;
begin
  if p_tipo not in ('sugerencia', 'opinion') then raise exception 'Tipo de publicación no válido'; end if;
  select count(*) into v_recientes from public.comunidad where creado_en > now() - interval '1 minute';
  if v_recientes >= 20 then raise exception 'Demasiados envíos en este momento. Intenta de nuevo en un minuto.'; end if;
  if p_imagen_path is not null and p_imagen_path !~ '^publico/[A-Za-z0-9._-]+$' then raise exception 'Ruta de imagen no válida'; end if;
  insert into public.comunidad (tipo, asunto, mensaje, autor_nombre, autor_area, plataforma, navegador, imagen_path)
  values (p_tipo, trim(p_asunto), trim(p_mensaje), trim(p_nombre), left(coalesce(trim(p_area), ''), 100),
          left(coalesce(nullif(trim(p_plataforma), ''), 'Web'), 80), left(coalesce(p_navegador, ''), 200), p_imagen_path)
  returning id into v_id;
  return v_id;
end $$;

-- Contador de vistas (lo llama la app al abrir una publicación)
create or replace function public.ver_publicacion(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_miembro() then raise exception 'Sin acceso'; end if;
  update public.comunidad set vistas = vistas + 1 where id = p_id;
end $$;

revoke all on function public.crear_publicacion_publica(text, text, text, text, text, text, text, text) from public;
grant execute on function public.crear_publicacion_publica(text, text, text, text, text, text, text, text) to anon, authenticated;
revoke all on function public.ver_publicacion(bigint) from public, anon;
grant execute on function public.ver_publicacion(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Chat en vivo con un colaborador (lo abre el asistente del formulario)
--    El público solo entra con el id + token que recibe al iniciar.
-- ---------------------------------------------------------------------
create table if not exists public.conversaciones (
  id             uuid primary key default gen_random_uuid(),
  token          uuid not null default gen_random_uuid(),
  estado         text not null default 'esperando' check (estado in ('esperando', 'activa', 'cerrada')),
  tipo           text not null default 'consulta' check (tipo in ('consulta', 'incidencia')),
  nombre         text not null check (char_length(nombre) between 2 and 100),
  area           text not null default '' check (char_length(area) <= 100),
  plataforma     text not null default 'Web' check (char_length(plataforma) <= 80),
  asunto         text not null default '' check (char_length(asunto) <= 120),
  resumen        text not null default '' check (char_length(resumen) <= 4000),
  ticket_id      bigint references public.tickets(id) on delete set null,
  atendida_por   uuid references public.perfiles(id) on delete set null,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  cerrado_en     timestamptz
);
create index if not exists conversaciones_estado_idx on public.conversaciones (estado, creado_en desc);

create table if not exists public.conversacion_mensajes (
  id               bigint generated always as identity primary key,
  conversacion_id  uuid not null references public.conversaciones(id) on delete cascade,
  autor            text not null check (autor in ('usuario', 'miembro', 'sistema')),
  autor_id         uuid references public.perfiles(id) on delete set null,
  texto            text not null check (char_length(texto) between 1 and 2000),
  creado_en        timestamptz not null default now()
);
create index if not exists conv_mensajes_idx on public.conversacion_mensajes (conversacion_id, id);

-- Cada mensaje actualiza la conversación; el primero de un integrante la toma
create or replace function public.conversacion_tocar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.conversaciones
     set actualizado_en = now(),
         estado = case when new.autor = 'miembro' and estado = 'esperando' then 'activa' else estado end,
         atendida_por = case when new.autor = 'miembro' and atendida_por is null then new.autor_id else atendida_por end
   where id = new.conversacion_id;
  return new;
end $$;
drop trigger if exists conversacion_tocar on public.conversacion_mensajes;
create trigger conversacion_tocar after insert on public.conversacion_mensajes
  for each row execute function public.conversacion_tocar();

create or replace function public.conversacion_antes_actualizar()
returns trigger language plpgsql set search_path = public as $$
begin
  new.actualizado_en := now();
  if new.estado = 'cerrada' and old.estado <> 'cerrada' then new.cerrado_en := now(); end if;
  if new.estado <> 'cerrada' then new.cerrado_en := null; end if;
  if new.estado = 'activa' and new.atendida_por is null then new.atendida_por := auth.uid(); end if;
  return new;
end $$;
drop trigger if exists conversacion_antes_actualizar on public.conversaciones;
create trigger conversacion_antes_actualizar before update on public.conversaciones
  for each row execute function public.conversacion_antes_actualizar();

alter table public.conversaciones enable row level security;
alter table public.conversacion_mensajes enable row level security;

drop policy if exists conv_ver on public.conversaciones;
create policy conv_ver on public.conversaciones for select to authenticated using (public.es_miembro());
drop policy if exists conv_editar on public.conversaciones;
create policy conv_editar on public.conversaciones for update to authenticated
  using (public.es_miembro()) with check (public.es_miembro());
drop policy if exists conv_borrar on public.conversaciones;
create policy conv_borrar on public.conversaciones for delete to authenticated using (public.es_coordinador());

drop policy if exists convm_ver on public.conversacion_mensajes;
create policy convm_ver on public.conversacion_mensajes for select to authenticated using (public.es_miembro());
drop policy if exists convm_crear on public.conversacion_mensajes;
create policy convm_crear on public.conversacion_mensajes for insert to authenticated
  with check (public.es_miembro() and autor in ('miembro', 'sistema') and autor_id = auth.uid());

grant select, update, delete on public.conversaciones to authenticated;
grant select, insert on public.conversacion_mensajes to authenticated;

-- Interruptor general del chat en vivo (botón «Chat en vivo» del gestor).
-- Apagado: el asistente no ofrece hablar con un colaborador, busca en el
-- manual y, si no hay solución, genera el ticket. Solo el coordinador lo cambia.
create table if not exists public.ajustes (
  clave           text primary key,
  valor           jsonb not null,
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid references public.perfiles(id) on delete set null
);
insert into public.ajustes (clave, valor) values ('chat_en_vivo', 'true'::jsonb) on conflict (clave) do nothing;
alter table public.ajustes enable row level security;
drop policy if exists ajustes_ver on public.ajustes;
create policy ajustes_ver on public.ajustes for select to authenticated using (public.es_miembro());
grant select on public.ajustes to authenticated;

create or replace function public.chat_en_vivo_activo()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select a.valor = 'true'::jsonb from public.ajustes a where a.clave = 'chat_en_vivo'), true);
$$;

-- Lo consultan el formulario público y el gestor; quién lo cambió solo lo ve el equipo
create or replace function public.estado_chat_en_vivo()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_a public.ajustes;
begin
  select * into v_a from public.ajustes where clave = 'chat_en_vivo';
  return jsonb_build_object('activo', coalesce(v_a.valor = 'true'::jsonb, true), 'actualizado_en', v_a.actualizado_en,
    'por', case when public.es_miembro() then (select p.nombre from public.perfiles p where p.id = v_a.actualizado_por) end);
end $$;

create or replace function public.cambiar_chat_en_vivo(p_activo boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_coordinador() then
    raise exception 'Solo el coordinador puede activar o desactivar el chat en vivo';
  end if;
  insert into public.ajustes (clave, valor, actualizado_en, actualizado_por)
  values ('chat_en_vivo', to_jsonb(coalesce(p_activo, true)), now(), auth.uid())
  on conflict (clave) do update set valor = excluded.valor, actualizado_en = now(), actualizado_por = auth.uid();
end $$;

create or replace function public.iniciar_conversacion(
  p_tipo text, p_nombre text, p_area text, p_plataforma text, p_asunto text, p_resumen text,
  p_mensaje_inicial text default null, p_folio text default null, p_token_ticket uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_c public.conversaciones;
  v_ticket bigint;
  v_recientes int;
begin
  if not public.chat_en_vivo_activo() then
    raise exception 'El chat en vivo está desactivado en este momento';
  end if;
  select count(*) into v_recientes from public.conversaciones where creado_en > now() - interval '1 minute';
  if v_recientes >= 10 then raise exception 'Hay muchas solicitudes en este momento. Intenta de nuevo en un minuto.'; end if;
  if p_folio is not null then
    select id into v_ticket from public.tickets where folio = upper(trim(p_folio)) and token_publico = p_token_ticket;
  end if;
  insert into public.conversaciones (tipo, nombre, area, plataforma, asunto, resumen, ticket_id)
  values (case when p_tipo = 'incidencia' then 'incidencia' else 'consulta' end, left(trim(p_nombre), 100),
          left(coalesce(trim(p_area), ''), 100), left(coalesce(nullif(trim(p_plataforma), ''), 'Web'), 80),
          left(coalesce(trim(p_asunto), ''), 120), left(coalesce(p_resumen, ''), 4000), v_ticket)
  returning * into v_c;
  if coalesce(trim(p_mensaje_inicial), '') <> '' then
    insert into public.conversacion_mensajes (conversacion_id, autor, texto) values (v_c.id, 'usuario', left(trim(p_mensaje_inicial), 2000));
  end if;
  return jsonb_build_object('id', v_c.id, 'token', v_c.token);
end $$;

create or replace function public.enviar_mensaje_conversacion(p_id uuid, p_token uuid, p_texto text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_estado text;
  v_n int;
  v_id bigint;
begin
  select estado into v_estado from public.conversaciones where id = p_id and token = p_token;
  if v_estado is null then raise exception 'Conversación no encontrada'; end if;
  if v_estado = 'cerrada' then raise exception 'La conversación ya fue cerrada'; end if;
  if char_length(trim(coalesce(p_texto, ''))) = 0 then raise exception 'Escribe un mensaje'; end if;
  select count(*) into v_n from public.conversacion_mensajes
   where conversacion_id = p_id and autor = 'usuario' and creado_en > now() - interval '1 minute';
  if v_n >= 20 then raise exception 'Estás enviando mensajes muy rápido. Espera un momento.'; end if;
  insert into public.conversacion_mensajes (conversacion_id, autor, texto)
  values (p_id, 'usuario', left(trim(p_texto), 2000)) returning id into v_id;
  return v_id;
end $$;

create or replace function public.leer_conversacion(p_id uuid, p_token uuid, p_desde bigint default 0)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_c public.conversaciones;
  v_atiende text;
  v_folio text;
begin
  select * into v_c from public.conversaciones where id = p_id and token = p_token;
  if v_c.id is null then raise exception 'Conversación no encontrada'; end if;
  select split_part(nombre, ' ', 1) into v_atiende from public.perfiles where id = v_c.atendida_por;
  select folio into v_folio from public.tickets where id = v_c.ticket_id;
  return jsonb_build_object(
    'estado', v_c.estado, 'atiende', v_atiende, 'folio', v_folio,
    'mensajes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'autor', m.autor, 'texto', m.texto, 'creado_en', m.creado_en,
               'nombre', case when m.autor = 'miembro' then (select split_part(p.nombre, ' ', 1) from public.perfiles p where p.id = m.autor_id) end)
             order by m.id)
        from public.conversacion_mensajes m
       where m.conversacion_id = p_id and m.id > coalesce(p_desde, 0)), '[]'::jsonb));
end $$;

create or replace function public.cerrar_conversacion_publica(p_id uuid, p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.conversaciones set estado = 'cerrada' where id = p_id and token = p_token and estado <> 'cerrada';
  if found then
    insert into public.conversacion_mensajes (conversacion_id, autor, texto) values (p_id, 'sistema', 'La persona salió del chat.');
  end if;
end $$;

-- Cierre por inactividad: si el colaborador ya respondió y la persona no
-- contesta en 5 minutos, el chat se cierra. Los 5 minutos cuentan desde la
-- primera respuesta del colaborador que la persona no ha contestado: si el
-- colaborador escribe otra vez, la cuenta NO se reinicia. Mientras la
-- persona espera al equipo no hay límite. Lo llaman la página pública y el gestor; solo cierra
-- los chats que de verdad cumplen la regla.
create or replace function public.cerrar_chats_inactivos()
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  with cerradas as (
    update public.conversaciones c set estado = 'cerrada'
     where c.estado = 'activa'
       and (select min(m.creado_en) from public.conversacion_mensajes m
             where m.conversacion_id = c.id and m.autor = 'miembro'
               and m.id > coalesce((select max(u.id) from public.conversacion_mensajes u
                                     where u.conversacion_id = c.id and u.autor = 'usuario'), 0))
           < now() - interval '5 minutes'
    returning c.id
  )
  insert into public.conversacion_mensajes (conversacion_id, autor, texto)
  select id, 'sistema', 'Chat cerrado por inactividad: la persona no respondió en 5 minutos.' from cerradas;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.vincular_ticket_conversacion(p_id uuid, p_token uuid, p_folio text, p_token_ticket uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_ticket bigint;
begin
  select id into v_ticket from public.tickets where folio = upper(trim(p_folio)) and token_publico = p_token_ticket;
  if v_ticket is null then raise exception 'Folio no válido'; end if;
  update public.conversaciones set ticket_id = v_ticket where id = p_id and token = p_token;
  if found then
    insert into public.conversacion_mensajes (conversacion_id, autor, texto)
    values (p_id, 'sistema', 'Se generó el ticket ' || upper(trim(p_folio)) || ' con el resumen del caso.');
  end if;
end $$;

-- Nota del asistente en el folio del solicitante; opcionalmente lo marca resuelto
create or replace function public.nota_ticket_publico(p_folio text, p_token uuid, p_texto text, p_resuelto boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_t public.tickets;
  v_n int;
begin
  select * into v_t from public.tickets where folio = upper(trim(p_folio)) and token_publico = p_token;
  if v_t.id is null then raise exception 'Folio no válido'; end if;
  select count(*) into v_n from public.ticket_actividad
   where ticket_id = v_t.id and autor_id is null and tipo = 'comentario' and creado_en > now() - interval '1 minute';
  if v_n >= 10 then raise exception 'Demasiadas notas en poco tiempo'; end if;
  if coalesce(trim(p_texto), '') <> '' then
    insert into public.ticket_actividad (ticket_id, autor_id, tipo, texto) values (v_t.id, null, 'comentario', left(trim(p_texto), 2000));
  end if;
  if p_resuelto and v_t.estado in ('nuevo', 'asignado') then
    update public.tickets set estado = 'resuelto' where id = v_t.id;
  end if;
end $$;

revoke all on function public.iniciar_conversacion(text, text, text, text, text, text, text, text, uuid) from public;
grant execute on function public.iniciar_conversacion(text, text, text, text, text, text, text, text, uuid) to anon, authenticated;
revoke all on function public.enviar_mensaje_conversacion(uuid, uuid, text) from public;
grant execute on function public.enviar_mensaje_conversacion(uuid, uuid, text) to anon, authenticated;
revoke all on function public.leer_conversacion(uuid, uuid, bigint) from public;
grant execute on function public.leer_conversacion(uuid, uuid, bigint) to anon, authenticated;
revoke all on function public.cerrar_conversacion_publica(uuid, uuid) from public;
grant execute on function public.cerrar_conversacion_publica(uuid, uuid) to anon, authenticated;
revoke all on function public.cerrar_chats_inactivos() from public;
grant execute on function public.cerrar_chats_inactivos() to anon, authenticated;
revoke all on function public.vincular_ticket_conversacion(uuid, uuid, text, uuid) from public;
grant execute on function public.vincular_ticket_conversacion(uuid, uuid, text, uuid) to anon, authenticated;
revoke all on function public.nota_ticket_publico(text, uuid, text, boolean) from public;
grant execute on function public.nota_ticket_publico(text, uuid, text, boolean) to anon, authenticated;
revoke all on function public.chat_en_vivo_activo() from public;
grant execute on function public.chat_en_vivo_activo() to anon, authenticated;
revoke all on function public.estado_chat_en_vivo() from public;
grant execute on function public.estado_chat_en_vivo() to anon, authenticated;
revoke all on function public.cambiar_chat_en_vivo(boolean) from public, anon;
grant execute on function public.cambiar_chat_en_vivo(boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 9. Tiempo real: tablero, chats, comunidad y ajustes se actualizan solos
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['tickets', 'conversaciones', 'conversacion_mensajes', 'comunidad', 'comunidad_respuestas', 'ajustes'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- La API (PostgREST) vuelve a leer tablas, columnas y funciones al instante
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- 10. Primer coordinador
--    Después de crear tu usuario en Authentication › Users, ejecuta
--    (cambiando el correo):
--
--    update public.perfiles set rol = 'coordinador', nombre = 'Tu Nombre'
--     where email = 'tu.correo@dominio.com';
-- ---------------------------------------------------------------------
