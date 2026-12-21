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
  SUPABASE_URL: 'https://fbpihnnkoynehimfitlj.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_Gh9W17qepygmBLJPQsPj6w_UF5Hu0-4',

  // Si alguien escribe solo su usuario (sin @), se le agrega este dominio.
  // Ej.: con '@aifa.gob.mx', el usuario "mgarcia" entra como mgarcia@aifa.gob.mx
  DOMINIO_USUARIOS: '',

  // Bucket privado de Supabase Storage para las capturas.
  BUCKET: 'capturas',

  // Plataformas web desde las que se puede enviar un reporte.
  // El enlace puede preseleccionar una con ?origen=Nombre
  PLATAFORMAS: ['AIFA Operaciones', 'S.A.G.A.', 'Gestor de Tickets', 'Otra'],

  ZONA_HORARIA: 'America/Mexico_City',
  MAX_IMAGEN_MB: 5
};
