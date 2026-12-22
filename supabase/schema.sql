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
  with check (public.es_miembro() and autor_id = auth.uid() and tipo = 'comentario');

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
create or replace function public.crear_ticket_publico(
  p_tipo text, p_prioridad text, p_asunto text, p_mensaje text,
  p_nombre text, p_area text default '', p_plataforma text default 'Web',
  p_pagina text default '', p_navegador text default '', p_imagen_path text default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_folio text;
  v_recientes int;
begin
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
  returning folio into v_folio;
  return v_folio;
end $$;

-- Consulta pública del avance de un folio (sin datos personales)
create or replace function public.consultar_folio(p_folio text)
returns table (folio text, tipo text, estado text, creado_en timestamptz, actualizado_en timestamptz)
language sql stable security definer set search_path = public as $$
  select t.folio, t.tipo, t.estado, t.creado_en, t.actualizado_en
    from public.tickets t where t.folio = upper(trim(p_folio));
$$;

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

-- ---------------------------------------------------------------------
-- 7. Tiempo real (el tablero se actualiza solo cuando llega un ticket)
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tickets') then
    alter publication supabase_realtime add table public.tickets;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 8. Primer coordinador
--    Después de crear tu usuario en Authentication › Users, ejecuta
--    (cambiando el correo):
--
--    update public.perfiles set rol = 'coordinador', nombre = 'Tu Nombre'
--     where email = 'tu.correo@dominio.com';
-- ---------------------------------------------------------------------
