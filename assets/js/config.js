/* =====================================================================
   Configuración del Gestor de Tickets S.A.G.A.
   ---------------------------------------------------------------------
   Si SUPABASE_URL o SUPABASE_ANON_KEY están vacíos, la plataforma corre
   en MODO DEMOSTRACIÓN: los datos se guardan solo en este navegador
   (localStorage) y se cargan usuarios y tickets de ejemplo.

   La "anon key" de Supabase es pública por diseño (la seguridad la dan
   las políticas RLS de supabase/schema.sql). NUNCA pongas aquí la
   service_role key.
   ===================================================================== */
window.SAGA_CONFIG = {
  SUPABASE_URL: 'https://yldljhbtupiqawqkfzcj.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_F4O1qdLwGSJ-qzbLqzWBJg_7AhKOtjF',

  // Al dar de alta un integrante: si se escribe el correo sin @, se le agrega
  // este dominio. Para iniciar sesión el correo se escribe completo.
  // Ej.: con '@aifa.gob.mx', "mgarcia" se guarda como mgarcia@aifa.gob.mx
  DOMINIO_USUARIOS: '',

  // Bucket privado de Supabase Storage para las capturas.
  BUCKET: 'capturas',

  // Plataformas web desde las que se puede enviar un reporte.
  // El enlace puede preseleccionar una con ?origen=Nombre
  PLATAFORMAS: ['AIFA Operaciones', 'S.A.G.A.', 'Gestor de Tickets', 'Otra'],

  ZONA_HORARIA: 'America/Mexico_City',

  // Chat en vivo: minutos que tiene la persona para contestar al colaborador
  // antes de que el chat se cierre por inactividad. El equipo de soporte no
  // tiene límite. Debe coincidir con el valor de supabase/schema.sql.
  CHAT_INACTIVIDAD_MIN: 5,
  MAX_IMAGEN_MB: 5
};
