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
  // El enlace puede preseleccionar una con ?origen=Nombre. Para volver a
  // ofrecer más, agrégalas aquí, p. ej. ['AIFA Operaciones', 'S.A.G.A.', 'Otra']
  PLATAFORMAS: ['AIFA Operaciones'],

  ZONA_HORARIA: 'America/Mexico_City',

  // Chat en vivo: minutos que tiene la persona para contestar al colaborador
  // antes de que el chat se cierre por inactividad. El equipo de soporte no
  // tiene límite. Debe coincidir con el valor de supabase/schema.sql.
  CHAT_INACTIVIDAD_MIN: 5,

  // Con el chat en vivo desactivado (botón «Chat en vivo» del gestor), el
  // asistente busca en el manual; tras este número de intentos sin solución
  // genera el ticket y ofrece descargar los manuales.
  ASISTENTE_INTENTOS_SIN_CHAT: 5,
  MANUALES: [
    { nombre: 'Guía de usuario · Conciliación de Manifiestos v1.3', archivo: 'assets/manuales/Guia_Usuario_Conciliacion_Manifiestos_v1.3.pdf', tam: '8.3 MB' },
    { nombre: 'Guía rápida · Conciliación de Manifiestos v1.3', archivo: 'assets/manuales/Guia_Rapida_Conciliacion_Manifiestos_v1.3.pdf', tam: '660 KB' }
  ],

  // Respuestas rápidas del chat en vivo (botones bajo la caja de texto del gestor).
  // {saludo} = Buenos días / Buenas tardes / Buenas noches según la hora,
  // {persona} = nombre de quien escribe, {yo} = nombre del integrante que responde.
  RESPUESTAS_RAPIDAS: [
    { titulo: 'Saludo', texto: '{saludo}, {persona}. Le atiende {yo}, del equipo de soporte. Con gusto le ayudo; ¿me cuenta qué sucede?' },
    { titulo: 'Estamos revisando', texto: 'Gracias por la información. Estamos revisando su caso; en un momento le compartimos el resultado.' },
    { titulo: 'Un momento', texto: 'Permítame un momento, por favor. Sigo revisando su caso.' },
    { titulo: 'Más detalle', texto: '¿Podría darnos una explicación más detallada? Por ejemplo: qué intentaba hacer, en qué pantalla estaba y qué mensaje le apareció.' },
    { titulo: 'Hemos concluido', texto: 'Hemos concluido la atención de su caso. ¿Nos confirma si ya quedó resuelto?' },
    { titulo: '¿Algo más?', texto: '¿Hay algo más en lo que podamos ayudarle?' },
    { titulo: 'Despedida', texto: 'Gracias por comunicarse con el equipo de soporte, {persona}. Que tenga un excelente turno.' }
  ],
  MAX_IMAGEN_MB: 5
};
