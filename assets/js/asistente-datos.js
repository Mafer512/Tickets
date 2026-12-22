/* =====================================================================
   Base de conocimiento del asistente de soporte
   Fuente: Guía de usuario y Guía rápida · Conciliación de Manifiestos v1.3
   (diciembre de 2026). Los códigos P-xx coinciden con el capítulo 22.

   Marcado dentro de los textos:
     [[Texto]]  botón, pestaña o campo de la pantalla
     {{Tecla}}  tecla o combinación de teclas
     ``dato``   valor de ejemplo que se escribe
   ===================================================================== */
window.ASISTENTE = {
  fuente: 'Guía de usuario · Conciliación de Manifiestos v1.3',

  temas: [
    { id: 'acceso', titulo: 'Acceso, sesión y permisos', icono: 'llave', items: ['G-CLAVE', 'P-01', 'P-02', 'P-03', 'P-04'] },
    { id: 'vuelo', titulo: 'Encontrar un vuelo o el día', icono: 'vuelo', items: ['P-05', 'P-06', 'P-07', 'P-08'] },
    { id: 'captura', titulo: 'Capturar datos', icono: 'editar', items: ['P-09', 'P-10', 'P-11', 'P-12', 'P-13', 'P-14', 'P-15', 'P-16', 'P-17', 'P-18', 'P-19', 'P-20'] },
    { id: 'alertas', titulo: 'Cálculos, colores y alertas', icono: 'advertencia', items: ['P-21', 'P-22', 'P-23', 'P-24', 'P-25', 'P-26', 'P-27', 'P-28', 'P-29'] },
    { id: 'demora', titulo: 'Código de demora', icono: 'reloj', items: ['P-30', 'P-31', 'P-32', 'P-33', 'P-34'] },
    { id: 'excel', titulo: 'Excel, filtros y mensaje SWEAR', icono: 'descargar', items: ['P-35', 'P-36', 'P-37', 'P-38'] },
    { id: 'cierre', titulo: 'Cierre de Subsecretaría', icono: 'candado', items: ['G-CIERRE', 'P-39', 'P-40', 'P-41', 'P-42', 'P-43', 'P-44', 'P-45', 'P-46', 'P-47'] },
    { id: 'correcciones', titulo: 'Corregir, limpiar o eliminar', icono: 'actualizar', items: ['G-HERRAMIENTA', 'P-48', 'P-49', 'P-50', 'P-51', 'P-52', 'P-53'] },
    { id: 'catalogos', titulo: 'Importación y catálogos', icono: 'bd', items: ['P-54', 'P-55', 'P-56', 'P-57'] },
    { id: 'como', titulo: '¿Cómo se hace…?', icono: 'documento', items: ['G-PAX', 'G-CARGA', 'G-DEMORA', 'G-FORMATOS', 'G-ATAJOS', 'G-EXENTOS', 'G-PUNTUALIDAD', 'G-GUARDAR', 'G-TURNO'] },
    { id: 'otro', titulo: 'Otro problema', icono: 'ayuda', items: [] }
  ],

  items: {
    /* ---------- Acceso, sesión y permisos ---------- */
    'G-CLAVE': {
      t: 'Olvidé mi contraseña',
      p: 'El portal no tiene recuperación automática de contraseña: la restablece la administración del portal.',
      s: [
        'Antes de pedirla, revisa que [[Bloq Mayús]] esté apagado y haz clic en el ojo del campo [[Contraseña]] para ver lo que escribes.',
        'Revisa que la dirección sea ``opn-nlu.com``.',
        'Si aun así no entra, pide a la administración del portal que restablezca tu contraseña.',
        'Con la contraseña nueva, entra en Chrome o Edge y haz clic en [[Iniciar sesión]].'
      ],
      e: 'No compartas tu usuario: todo lo que capturas queda a tu nombre.',
      q: '¿Pudiste iniciar sesión?',
      k: 'contraseña password clave olvide olvidé recuperar restablecer acceso cuenta'
    },
    'P-01': {
      t: 'No puedo iniciar sesión',
      p: 'La dirección, el usuario o la contraseña están mal escritos, está activado Bloq Mayús o la cuenta no tiene acceso.',
      s: [
        'Revisa que la dirección sea ``opn-nlu.com``.',
        'Revisa que [[Bloq Mayús]] esté apagado. Haz clic en el ojo del campo [[Contraseña]] para ver lo que escribiste.',
        'Escribe de nuevo usuario y contraseña y haz clic en [[Iniciar sesión]].',
        'Si sigue fallando, pide a la administración del portal que revise tu cuenta.'
      ],
      e: 'No compartas tu usuario: todo lo que capturas queda a tu nombre.',
      q: '¿Pudiste iniciar sesión?',
      k: 'login entrar sesion usuario contraseña acceso no puedo entrar'
    },
    'P-02': {
      t: 'El sistema me sacó mientras capturaba',
      p: 'Pasaron 10 minutos sin actividad. El portal avisa un minuto antes y luego cierra la sesión.',
      s: [
        'Inicia sesión otra vez; el módulo abre en la última pestaña que usaste.',
        'Busca el último vuelo en que trabajabas y revisa sus celdas: lo que confirmaste está guardado.',
        'Vuelve a capturar el dato que estabas escribiendo cuando se cerró la sesión.'
      ],
      e: 'Cuando veas el aviso, mueve el ratón o haz clic. Confirma cada celda con {{Enter}} antes de alejarte.',
      k: 'saco sacó cerro cerró sesion expiro inactividad 10 minutos'
    },
    'P-03': {
      t: '«No tienes permiso de captura…» o no me deja escribir',
      p: 'Tu rol es Consulta (solo lectura).',
      s: [
        'Solicita el rol Capturista a la administración del portal.',
        'Mientras tanto puedes ver, filtrar, buscar y exportar.'
      ],
      k: 'permiso captura rol consulta solo lectura no deja escribir celda bloqueada'
    },
    'P-04': {
      t: 'No veo un botón que menciona la guía',
      p: 'Catálogos, Importar Excel y Eliminar fila son de Editor y Administrador; Cierre, Editar cierre de hoy y Solicitudes requieren privilegio.',
      s: [
        'Revisa tu rol: Consulta solo ve; Capturista captura y limpia lo suyo; Editor y Administrador además eliminan filas, importan y editan catálogos.',
        'Si el botón no corresponde a tu rol, pide a alguien con ese rol que haga la tarea.',
        'Si sí tienes el rol: presiona {{Ctrl + G}}, espera unos segundos y recarga la página con {{F5}}.'
      ],
      e: 'Si sigue sin aparecer, avisa a la administración del portal.',
      k: 'boton botón no aparece falta rol privilegio no veo'
    },

    /* ---------- Encontrar el vuelo o el día ---------- */
    'P-05': {
      t: 'La tabla aparece vacía o con menos vuelos',
      p: 'Está elegido otro día, [[Fecha fin]] tiene un valor o hay un filtro activo (contador, Capturados/Sin capturar, embudo, casilla Filtrar… o texto en Buscar vuelo).',
      s: [
        'Haz clic en [[Limpiar filtros]].',
        'Revisa [[Fecha inicio]] y deja [[Fecha fin]] vacía.',
        'Lee el pie de la tabla: si dice, por ejemplo, «12 de 248 vuelos», todavía hay un filtro. Busca embudos marcados o casillas Filtrar… con texto y bórralos.'
      ],
      k: 'tabla vacia vacía faltan vuelos no aparecen filtros pocos'
    },
    'P-06': {
      t: 'No encuentro un vuelo con el buscador',
      p: 'El número se escribió distinto, hay un filtro activo, el vuelo es de otro día o el vuelo no está en el itinerario.',
      s: [
        'Escribe el número tal como aparece en la columna # DE VUELO (por ejemplo ``7110``).',
        'Haz clic en [[Limpiar filtros]] y vuelve a buscar.',
        'Cambia al día en que operó el vuelo. Si es un pendiente de ayer, aparece con borde naranja.',
        'Revisa que buscas el sentido correcto: la llegada y la salida son renglones distintos.',
        'Si de verdad no existe, crea el renglón con [[Agregar fila]] y captura los datos del itinerario y del manifiesto.'
      ],
      k: 'buscar vuelo no encuentro numero buscador ctrl b agregar fila'
    },
    'P-07': {
      t: 'Escribí la fecha y la tabla no cambia de día',
      p: 'La fecha se completa con 8 números (DDMMAAAA). Con menos números el sistema sigue esperando; con {{Esc}} regresa a la fecha anterior.',
      s: [
        'Haz clic en [[Fecha inicio]].',
        'Escribe los 8 números, con ceros: ``01122026``, no ``1122026``.'
      ],
      k: 'fecha no cambia dia día tabla calendario ddmmaaaa'
    },
    'P-08': {
      t: 'El mismo vuelo aparece dos veces o con «Revisar»',
      p: 'Hay dos renglones con el mismo vuelo, fecha y sentido: puede ser un duplicado.',
      s: [
        'Compara los dos renglones con el manifiesto: matrícula, hora de operación y tipo de manifiesto.',
        'Si son dos operaciones reales distintas, captura cada una en su renglón.',
        'Si uno sobra, captura solo en el correcto. Si ya capturaste en el que sobra, usa [[Limpiar registro]] en él.',
        'Pide a un Editor que elimine el renglón que sobra ([[Eliminar fila]]).'
      ],
      k: 'duplicado dos veces repetido revisar aviso'
    },

    /* ---------- Captura de datos ---------- */
    'P-09': {
      t: 'Capturé el manifiesto pero sigue «sin capturar»',
      p: 'Falta la HR. DE RECEPCIÓN, solo tiene espacios o no se confirmó con {{Enter}}.',
      s: [
        'Haz clic en HR. DE RECEPCIÓN de ese renglón.',
        'Revisa la fecha, escribe la hora con 4 números y presiona {{Enter}}.',
        'Comprueba que el contador [[Capturados]] subió en 1.'
      ],
      e: 'Captura siempre la HR. DE RECEPCIÓN primero.',
      k: 'sin capturar falta capturar celda ambar ámbar hora recepcion recepción contador'
    },
    'P-10': {
      t: 'La HR. DE RECEPCIÓN quedó con una fecha equivocada',
      p: 'El editor propone siempre la fecha de hoy. Si recibiste el manifiesto otro día (por ejemplo, en el turno de la noche anterior), hay que cambiarla.',
      s: [
        'Haz clic en la celda HR. DE RECEPCIÓN.',
        'Corrige la fecha con 8 números y la hora con 4 números.',
        'Presiona {{Enter}} y revisa que HRS. CUMPLIDAS tenga sentido.'
      ],
      e: 'Lee la fecha propuesta antes de escribir la hora.',
      k: 'fecha recepcion recepción equivocada mal otro dia día'
    },
    'P-11': {
      t: 'La hora quedó mal (7:45 en lugar de 19:45)',
      p: 'La hora va en formato de 24 horas, con 4 números.',
      s: [
        'Abre la celda y escribe la hora completa: ``0745`` es de la mañana y ``1945`` es de la noche.',
        'Para la medianoche usa ``0000`` con la fecha del día que empieza.',
        'Presiona {{Enter}}.'
      ],
      k: 'hora mal 24 horas am pm mañana noche medianoche'
    },
    'P-12': {
      t: '«Campo calculado: no se puede modificar.»',
      p: 'Hiciste clic en una columna que calcula el sistema.',
      s: [
        'Identifica de qué dato depende esa columna: HRS. CUMPLIDAS depende de HR. DE RECEPCIÓN; TOTAL EXENTOS de las columnas de exentos; PAX QUE PAGAN TUA de TOTAL PAX y exentos; KG DE CARGA TOTAL de las dos columnas de kilos; la puntualidad de la hora de operación o el slot; CAPACIDAD MÁXIMA y FACTOR DE OCUPACIÓN de MATRÍCULA, TOTAL PAX o el catálogo; MES de la FECHA.',
        'Corrige ese dato; la columna calculada se actualiza sola.'
      ],
      k: 'campo calculado no se puede modificar columna calculada'
    },
    'P-13': {
      t: 'Las columnas de pasajeros están bloqueadas',
      p: 'La aerolínea está clasificada como de carga en el catálogo de aerolíneas («Vuelo de carga: no aplica la captura de pasajeros.»).',
      s: [
        'Si el vuelo es de carga, es normal: captura los kilos.',
        'Si el manifiesto trae pasajeros, la aerolínea está mal clasificada: avisa a un Editor para que corrija su tipo en el [[Catálogo de aerolíneas]].',
        'Cuando el Editor lo corrija, haz clic en [[Actualizar]] y captura los pasajeros.'
      ],
      k: 'pasajeros bloqueados vuelo de carga no aplica aerolinea aerolínea'
    },
    'P-14': {
      t: 'Los kilos quedaron mal',
      p: 'Se escribieron con comas, puntos o espacios.',
      s: [
        'Abre la celda y escribe solo números: ``98450``.',
        'Compara KG DE CARGA TOTAL con el total del manifiesto.'
      ],
      k: 'kilos kg carga comas puntos mal'
    },
    'P-15': {
      t: 'Capturé en el renglón equivocado',
      p: 'Se escribió en otro vuelo, en el otro sentido (llegada/salida) o en otro día.',
      s: [
        'Si fue tu último cambio, haz clic en [[Deshacer]] (una vez por cambio).',
        'Si no, borra el dato en la celda equivocada; si toda la fila fue un error, usa [[Limpiar registro]].',
        'Captura en el renglón correcto.',
        'Si el renglón equivocado ya tiene candado, corrígelo con [[Corregir cerrado]].'
      ],
      e: 'Compara aerolínea, vuelo, matrícula y sentido antes de escribir.',
      k: 'renglon renglón equivocado otro vuelo error captura deshacer'
    },
    'P-16': {
      t: 'Copié un valor hacia abajo sin querer',
      p: 'Se presionó {{Ctrl + J}}, que copia el valor en el renglón de abajo.',
      s: [
        'Haz clic en [[Deshacer]].',
        'Revisa que el renglón de abajo quedó como estaba.'
      ],
      k: 'copie copié abajo ctrl j sin querer'
    },
    'P-17': {
      t: 'Los datos cambiaron solos o un compañero capturó el mismo manifiesto',
      p: 'La tabla muestra en vivo lo que capturan los demás; dos personas trabajaron el mismo renglón.',
      s: [
        'Abre el [[Historial]] del renglón (columna Acciones) para ver quién cambió qué y cuándo.',
        'Pónganse de acuerdo sobre el valor correcto según el manifiesto y déjenlo en la celda.'
      ],
      e: 'Al iniciar el turno, repartan aerolíneas o vuelos.',
      k: 'cambiaron solos compañero mismo manifiesto historial dos personas'
    },
    'P-18': {
      t: 'Cerré la página y no sé si se guardó',
      p: 'Lo confirmado se guarda en línea; lo que estaba en camino pudo no llegar.',
      s: [
        'Vuelve a entrar y busca el vuelo.',
        'Revisa sus celdas. También puedes abrir [[Historial]] y filtrar por tu usuario.',
        'Captura de nuevo lo que falte.'
      ],
      e: 'Antes de cerrar, presiona {{Ctrl + G}} y espera unos segundos.',
      k: 'cerre cerré pagina página guardo guardó se perdio perdió'
    },
    'P-19': {
      t: '«La tabla no se actualizó porque hay capturas pendientes…»',
      p: 'Hay datos que aún se están enviando. Mientras capturas, la tabla se actualiza sola y el botón [[Actualizar]] se apaga.',
      s: [
        'Termina la celda con {{Enter}}.',
        'Presiona {{Ctrl + G}} y espera unos segundos.',
        'Vuelve a hacer clic en [[Actualizar]].'
      ],
      k: 'capturas pendientes actualizar gris no se actualizo actualizó'
    },
    'P-20': {
      t: 'Cambié la FECHA y se abrió TIPO DE MANIFIESTO',
      p: 'Es normal: después de {{Enter}} el cursor pasa a esa columna. MES también cambia solo.',
      s: ['Si no vas a cambiar el tipo, haz clic fuera de la tabla.'],
      k: 'fecha tipo de manifiesto se abrio abrió mes'
    },

    /* ---------- Cálculos, colores y alertas ---------- */
    'P-21': {
      t: 'Aparece «Sobrecupo»',
      p: 'TOTAL PAX es mayor que los asientos de la matrícula (CAPACIDAD MÁXIMA).',
      s: [
        'Compara TOTAL PAX con el manifiesto; corrige si hay un error de dedo.',
        'Compara la MATRÍCULA con la del manifiesto. Si operó otro avión, corrige la matrícula.',
        'Si los dos datos son correctos, los asientos del catálogo están mal: avisa a un Editor para que corrija el [[Catálogo de matrículas]].'
      ],
      k: 'sobrecupo borde naranja asientos capacidad mas pasajeros más'
    },
    'P-22': {
      t: 'CAPACIDAD MÁXIMA o FACTOR DE OCUPACIÓN vacíos o raros',
      p: 'Los asientos salen del Catálogo de matrículas: la matrícula está escrita distinto o no está registrada.',
      s: [
        'Revisa que la matrícula esté escrita igual que en el manifiesto (por ejemplo ``XAVOY``).',
        'Si es correcta, pide a un Editor que la agregue o corrija en el [[Catálogo de matrículas]], con sus asientos.'
      ],
      k: 'capacidad maxima máxima factor ocupacion ocupación vacio vacío raro matricula matrícula'
    },
    'P-23': {
      t: 'Una celda roja con «!»',
      p: 'Las fechas u horas del renglón están en un orden imposible; por ejemplo, la recepción es anterior a la operación.',
      s: [
        'Revisa la FECHA del renglón.',
        'Revisa la fecha y la hora de HR. DE RECEPCIÓN (causa frecuente: fecha de recepción equivocada).',
        'Corrige el dato equivocado y presiona {{Enter}}.'
      ],
      k: 'celda roja signo exclamacion exclamación orden imposible'
    },
    'P-24': {
      t: 'HRS. CUMPLIDAS aparece en rojo',
      p: 'Pasaron más de 30 horas entre la operación y la recepción del manifiesto.',
      s: [
        'Revisa que la fecha y la hora de recepción sean correctas.',
        'Si son correctas, el rojo refleja una entrega tardía real: déjalo así e informa a tu supervisor según el procedimiento de tu área.'
      ],
      k: 'horas cumplidas rojo 30 horas tarde'
    },
    'P-25': {
      t: 'PAX QUE PAGAN TUA está en 0',
      p: 'En una llegada es correcto: la TUA solo se cobra en las salidas. En una salida, falta TOTAL PAX o los exentos son tantos como el total.',
      s: [
        'Revisa la columna TIPO DE MANIFIESTO.',
        'Si es salida, revisa TOTAL PAX y cada columna de exentos contra el manifiesto.'
      ],
      k: 'tua cero 0 pagan llegada salida'
    },
    'P-26': {
      t: 'TOTAL EXENTOS no coincide con el manifiesto',
      p: 'Un exento se capturó en la columna equivocada o dos veces. Lo más común es confundir tránsitos con conexiones.',
      s: [
        'Compara cada columna de exentos con el manifiesto.',
        'Recuerda: tránsito sigue en el mismo avión; conexión cambia a otro vuelo.',
        'Deja vacías las columnas que el manifiesto no menciona.'
      ],
      k: 'exentos no coincide transitos tránsitos conexiones infantes'
    },
    'P-27': {
      t: 'Hay renglones con borde naranja',
      p: 'Son manifiestos de días anteriores que quedaron sin capturar.',
      s: [
        'Captúralos como cualquier otro: entran al próximo cierre, sea cual sea su fecha de operación.',
        'Si no tienes ese manifiesto, avisa a tu supervisor para que se solicite a la aerolínea.'
      ],
      k: 'borde naranja dia anterior día pendiente'
    },
    'P-28': {
      t: 'La puntualidad no parece correcta',
      p: 'Se calcula comparando la hora de operación con el SLOT COORDINADO o, si no hay, con el SLOT ASIGNADO. EN TIEMPO solo aparece con 0 minutos de diferencia.',
      s: [
        'Revisa la hora de operación y los slots del renglón.',
        'Compara con la tabla: EN TIEMPO = 0 min; ANTES = 1 a 15 min antes; ANTICIPADO = 16 min o más antes; DESPUÉS = 1 a 15 min después; DEMORA = 16 min o más después.',
        'Si la hora de operación o el slot están mal, avisa a tu supervisor.'
      ],
      k: 'puntualidad slot demora en tiempo anticipado despues después'
    },
    'P-29': {
      t: 'CAPTURÓ muestra las iniciales de otra persona',
      p: 'Es normal: CAPTURÓ guarda a quien escribió el primer dato del renglón.',
      s: ['Para ver quién hizo cada cambio, abre el [[Historial]] del renglón.'],
      k: 'capturo capturó iniciales otra persona'
    },

    /* ---------- Código de demora ---------- */
    'P-30': {
      t: '«Código de demora no encontrado»',
      p: 'El código escrito no existe en el catálogo. La celda se queda como estaba.',
      s: [
        'Escribe una parte de la causa (por ejemplo ``MET``) en lugar del código.',
        'Elige la opción de la lista con un clic, o con {{↓}} y {{Enter}}.'
      ],
      k: 'codigo código demora no encontrado catalogo catálogo'
    },
    'P-31': {
      t: '«Faltan minutos por asignar» o «Minutos asignados de más»',
      p: 'La suma de minutos de los códigos no es igual a la demora del vuelo. El código sí se guarda.',
      s: [
        'Revisa la demora en la columna DEMORA +- 15 MIN. (por ejemplo ``+83``).',
        'Abre CÓDIGO DEMORA y ajusta los minutos hasta que sumen esa cantidad (por ejemplo ``50 + 33 = 83``).',
        'Termina con {{Enter}}; el aviso debe decir «Los 83 min repartidos».'
      ],
      k: 'faltan minutos asignados de mas más repartidos suma demora'
    },
    'P-32': {
      t: 'Se borró lo que escribí en el código de demora',
      p: 'Se presionó {{Esc}}, que cancela toda la edición del código.',
      s: [
        'Vuelve a abrir la celda y captura el código.',
        'Termina siempre con {{Enter}} (dos veces al final).'
      ],
      k: 'se borro borró codigo código demora esc'
    },
    'P-33': {
      t: '«Máximo de códigos alcanzado»',
      p: 'Cada vuelo admite hasta 5 códigos de demora.',
      s: ['Agrupa los minutos en las causas principales, sin pasar de 5 códigos.'],
      k: 'maximo máximo codigos códigos 5 cinco'
    },
    'P-34': {
      t: 'Hay vuelos con DEMORA sin código',
      p: 'Se capturó el manifiesto pero no la causa de la demora.',
      s: [
        'Filtra PUNTUALIDAD / CANCELACIÓN con el embudo y elige DEMORA.',
        'Revisa la columna CÓDIGO DEMORA y captura los que falten.'
      ],
      e: 'Haz esta revisión al final de cada turno.',
      k: 'demora sin codigo código falta causa'
    },

    /* ---------- Filtros, Excel y mensaje del día ---------- */
    'P-35': {
      t: 'El Excel trae más vuelos de los que veo',
      p: '[[Exportar Excel]] descarga siempre el día completo; no respeta los filtros.',
      s: [
        'Elige la opción de solo pasajeros o solo carga, si te sirve.',
        'Para el contenido exacto de un cierre, descarga el Excel desde la ventana del cierre.',
        'Para otra selección, filtra en el propio Excel.'
      ],
      k: 'excel exportar mas más vuelos filtros descarga'
    },
    'P-36': {
      t: 'Los contadores no coinciden con lo que veo',
      p: '[[Capturados]] y [[Sin capturar]] cuentan todo el periodo cargado; la tabla puede estar filtrada.',
      s: [
        'Compara con el pie de la tabla («X de Y vuelos»).',
        'Para ver todo, haz clic en [[Limpiar filtros]].'
      ],
      k: 'contadores no coinciden capturados sin capturar'
    },
    'P-37': {
      t: 'Los números del mensaje SWEAR no son los que esperaba',
      p: 'El día de la ventana es otro, no se actualizó después de cambiarlo, está elegido el otro tipo (pasajeros o carga), o se esperaban manifiestos que aún no se cierran: el mensaje cuenta los manifiestos ya cerrados, en la fecha de su cierre.',
      s: [
        'Revisa el día de los datos y haz clic en [[Actualizar]].',
        'Revisa que esté elegido [[Pasajeros]] o [[Carga]], según el caso.',
        'Si faltan manifiestos capturados después del cierre, primero deben entrar a un cierre ([[Editar cierre de hoy]]).'
      ],
      k: 'swear mensaje del dia día numeros números'
    },
    'P-38': {
      t: 'Copié el mensaje pero no se pega',
      p: 'El navegador no dejó usar el portapapeles.',
      s: [
        'Haz clic en [[Copiar mensaje]] otra vez.',
        'Si sigue sin pegarse, haz clic dentro del texto del mensaje, presiona {{Ctrl + A}} y luego {{Ctrl + C}}.',
        'Pega en WhatsApp o Webex con {{Ctrl + V}}.'
      ],
      k: 'copiar pegar mensaje portapapeles whatsapp webex'
    },

    /* ---------- Cierre de Subsecretaría ---------- */
    'G-CIERRE': {
      t: 'Cómo hacer el Cierre de Subsecretaría',
      p: 'Solo con privilegio de cierre. Fija todos los manifiestos capturados y aún no cerrados, sea cual sea su fecha de operación. Un cierre por día de pasajeros y uno de carga.',
      s: [
        'Antes de cerrar: [[Sin capturar]] en 0, ninguna DEMORA sin código, nada de «Sobrecupo», «!» o «Revisar», y el equipo avisado de no editar manifiestos ya capturados.',
        'Haz clic en [[Cierre de Subsecretaría]] y elige [[Pasajeros]], [[Carga]] o [[Ambos]]. La lista se congela y dura 50 minutos.',
        'Revisa la lista y el [[Descargar Excel del cierre]].',
        'Haz clic en [[Confirmar]], escribe tu contraseña del portal y haz clic en [[Confirmar cierre]].'
      ],
      e: 'El cierre es definitivo: después solo hay correcciones autorizadas.',
      k: 'como cómo hacer cierre subsecretaria subsecretaría congelar'
    },
    'P-39': {
      t: '«La lista del cierre congelada venció…»',
      p: 'Pasaron más de 50 minutos desde que se congeló la lista.',
      s: [
        'Haz clic en [[Actualizar la lista]].',
        'Descarga otra vez el Excel del cierre y revísalo.',
        'Haz clic en [[Confirmar]] antes de que venza la nueva lista.'
      ],
      e: 'Ten listo todo lo que vas a revisar antes de elegir el tipo de cierre.',
      k: 'lista congelada vencio venció 50 minutos'
    },
    'P-40': {
      t: '«…cambió lo que entra… No se cerró nada.»',
      p: 'Alguien editó o eliminó un manifiesto de la lista congelada antes de que confirmaras. No se cerró nada.',
      s: [
        'Haz clic en [[Actualizar la lista]].',
        'Descarga y revisa el Excel actualizado.',
        'Confirma de nuevo.'
      ],
      e: 'Avisa al equipo que no edite manifiestos ya capturados mientras cierras. Capturar manifiestos nuevos sí se puede: entran al siguiente cierre.',
      k: 'cambio cambió lo que entra no se cerro cerró nada'
    },
    'P-41': {
      t: '«No hay nada que cerrar en la lista.»',
      p: 'No hay manifiestos de ese tipo capturados y aún no cerrados.',
      s: [
        'Haz clic en [[Regresar]] y elige otro tipo, o en [[Cancelar]].',
        'Si esperabas manifiestos, revisa que tengan HR. DE RECEPCIÓN.'
      ],
      k: 'no hay nada que cerrar lista vacia vacía'
    },
    'P-42': {
      t: '«No se pudo congelar la lista…»',
      p: 'Falló la comunicación con el servidor.',
      s: [
        'Haz clic en [[Volver a intentar]].',
        'Revisa tu conexión a internet.',
        'Si sigue fallando, cierra la ventana, haz clic en [[Actualizar]] e inténtalo en unos minutos.'
      ],
      e: 'Si persiste, avisa a la administración del portal.',
      k: 'no se pudo congelar lista servidor conexion conexión'
    },
    'P-43': {
      t: '«No tienes privilegio para … el Cierre de Subsecretaría.»',
      p: 'El cierre requiere un privilegio que asigna la administración del portal.',
      s: ['Pide a la persona responsable del cierre que lo realice.'],
      k: 'privilegio cierre no tengo boton botón'
    },
    'P-44': {
      t: 'No acepta mi contraseña al confirmar el cierre',
      p: 'Se pide la misma contraseña con la que entras al portal.',
      s: [
        'Revisa que [[Bloq Mayús]] esté apagado.',
        'Escribe tu contraseña del portal y vuelve a hacer clic en [[Confirmar cierre]].'
      ],
      k: 'contraseña cierre confirmar no acepta'
    },
    'P-45': {
      t: 'Llegaron manifiestos después del cierre',
      p: 'La lista se congela al elegir el tipo de cierre; lo capturado después no entra a ese cierre.',
      s: [
        'Captura los manifiestos normalmente.',
        'Si es el mismo día, quien tiene el privilegio los agrega con [[Editar cierre de hoy]] ([[Todo lo pendiente]] o [[Hasta una cantidad]], con motivo).',
        'Si ya es otro día, no hagas nada más: entran solos al siguiente cierre.'
      ],
      k: 'despues después del cierre tarde llegaron editar cierre de hoy'
    },
    'P-46': {
      t: 'En Editar cierre de hoy una opción está apagada',
      p: 'Ese cierre todavía no se ha hecho hoy. [[Ambos]] solo se activa cuando ya se hicieron los dos.',
      s: ['Haz primero el cierre de ese tipo con [[Cierre de Subsecretaría]].'],
      k: 'editar cierre de hoy opcion opción apagada gris'
    },
    'P-47': {
      t: 'Con «Hasta una cantidad» el total no es exacto',
      p: 'Entran manifiestos completos, en orden de captura, así que el total se acerca lo más posible al que pediste.',
      s: [
        'Revisa la tabla Ya cerrado / Nuevo / Total antes de confirmar.',
        'Ajusta la cantidad si hace falta. Lo que no entre queda para el siguiente cierre.',
        'Si quieres agregar todo, deja la caja vacía o usa [[Todo lo pendiente]].'
      ],
      k: 'hasta una cantidad total no exacto'
    },

    /* ---------- Correcciones, limpiar y eliminar ---------- */
    'G-HERRAMIENTA': {
      t: '¿Qué herramienta uso para corregir?',
      p: 'Cada tipo de corrección tiene su herramienta.',
      s: [
        'Corregir un dato antes del cierre: escribe el valor correcto en la celda y {{Enter}}. Es reversible.',
        'Regresar tus últimos cambios: [[Deshacer]], una vez por cambio (solo los tuyos, en esta sesión).',
        'Un vuelo que de verdad no aparece: [[Agregar fila]].',
        'Quitar una captura equivocada: [[Limpiar registro]] (columna Acciones; deja respaldo).',
        'Borrar un renglón duplicado: [[Eliminar fila]] (solo Editor y Administrador). No es reversible.',
        'Corregir algo ya cerrado: [[Corregir cerrado]], con ID, campo, valor, motivo y contraseña.'
      ],
      e: '¿Quién cambió un dato? Abre el [[Historial]] del renglón en la columna Acciones.',
      k: 'corregir deshacer limpiar eliminar herramienta cual cuál'
    },
    'P-48': {
      t: 'Un renglón tiene candado y no me deja editarlo',
      p: 'El manifiesto ya entró a un Cierre de Subsecretaría.',
      s: [
        'Haz clic en [[Corregir cerrado]].',
        'Escribe el ID del manifiesto, el campo, el valor correcto y el motivo, y confirma con tu contraseña.',
        'El ajuste se aplica en el siguiente cierre.'
      ],
      k: 'candado bloqueado cerrado no deja editar'
    },
    'P-49': {
      t: 'Envié una corrección y no se ve aplicada',
      p: 'Sin privilegio de autorización la corrección queda como solicitud pendiente. Además, el ajuste se refleja en el siguiente cierre, no en el informe ya cerrado.',
      s: [
        'Pide a la persona con privilegio que la revise en [[Solicitudes]].',
        'Cuando la autorice, el ajuste entra al siguiente cierre.'
      ],
      k: 'correccion corrección no aplicada solicitud pendiente'
    },
    'P-50': {
      t: '«No puedes limpiar este registro.»',
      p: 'Un Capturista solo puede limpiar los registros que él capturó.',
      s: ['Pide a un Editor o Administrador que lo limpie, indicando el vuelo, la fecha y el sentido.'],
      k: 'no puedes limpiar registro capturista'
    },
    'P-51': {
      t: '«Solo usuarios editor o admin pueden eliminar…»',
      p: 'Eliminar filas es solo para Editor y Administrador.',
      s: [
        'Si querías quitar una captura equivocada, usa [[Limpiar registro]].',
        'Si es un renglón duplicado, pide a un Editor que lo elimine.'
      ],
      k: 'eliminar fila editor admin solo'
    },
    'P-52': {
      t: 'Eliminé una fila por error',
      p: 'Eliminar es definitivo.',
      s: [
        'Avisa de inmediato a un Editor o a la administración del portal, con el vuelo, la fecha y el sentido.',
        'Consulta en [[Historial]] los valores que tenía el renglón.',
        'Crea el renglón con [[Agregar fila]] y captúralo de nuevo con el manifiesto.'
      ],
      e: 'Para quitar una captura, usa [[Limpiar registro]], que deja respaldo.',
      k: 'elimine eliminé fila error borre borré'
    },
    'P-53': {
      t: 'Limpié un registro por error',
      p: '[[Limpiar registro]] quita lo capturado pero deja un respaldo.',
      s: [
        'Vuelve a capturar el renglón con el manifiesto.',
        'Si no tienes el manifiesto, consulta en [[Historial]] los valores anteriores o pide ayuda a un Editor.'
      ],
      k: 'limpie limpié registro error'
    },

    /* ---------- Importación y catálogos ---------- */
    'P-54': {
      t: 'El archivo no se acepta al importar',
      p: 'Solo se aceptan archivos .xlsx, .xls y .csv.',
      s: [
        'Abre el archivo en Excel y guárdalo como .xlsx.',
        'Vuelve a arrastrarlo a la ventana de importación.'
      ],
      k: 'importar archivo no acepta xlsx csv formato'
    },
    'P-55': {
      t: 'Importé un Excel y algunos datos no cambiaron',
      p: 'Es así por diseño: en un manifiesto que ya existe solo se llenan las celdas vacías, los manifiestos cerrados se omiten y las columnas calculadas nunca se tocan.',
      s: [
        'Para cambiar un dato ya capturado, corrígelo directamente en la tabla.',
        'Si el manifiesto ya está cerrado, usa [[Corregir cerrado]].'
      ],
      k: 'importe importé excel datos no cambiaron'
    },
    'P-56': {
      t: 'Importé y los totales están mal',
      p: 'Lo importado se guarda tal como viene en el archivo.',
      s: [
        'Corrige las celdas en la tabla antes del cierre.',
        'Corrige también el archivo de origen para la próxima importación.'
      ],
      e: 'Revisa el archivo antes de importarlo.',
      k: 'importe importé totales mal'
    },
    'P-57': {
      t: 'Una aerolínea o matrícula nueva no aparece o se cuenta mal',
      p: 'No está en el catálogo o tiene el tipo equivocado (nacional/internacional, carga/pasajeros).',
      s: [
        'Pide a un Editor que la agregue o corrija en el catálogo correspondiente.',
        'Después, haz clic en [[Actualizar]] y revisa los renglones afectados.'
      ],
      k: 'aerolinea aerolínea matricula matrícula nueva catalogo catálogo no aparece'
    },

    /* ---------- ¿Cómo se hace…? ---------- */
    'G-PAX': {
      t: 'Capturar un manifiesto de pasajeros',
      p: 'Ten a la mano el manifiesto y la fecha y hora en que lo recibiste.',
      s: [
        'Busca el vuelo ({{Ctrl + B}}) y compara el renglón con el manifiesto: aerolínea, tipo de operación, matrícula, número de vuelo, origen o destino y sentido (llegada o salida).',
        'Haz clic en HR. DE RECEPCIÓN. Revisa la fecha propuesta (siempre es hoy) y escribe la hora con 4 números: ``1035``.',
        'Presiona {{Enter}}: el cursor pasa a TOTAL PAX y el contador [[Capturados]] sube en 1.',
        'Escribe o confirma TOTAL PAX.',
        'Captura solo los exentos que diga el manifiesto (diplomáticos, en comisión, infantes, tránsitos, conexiones, otros).',
        'Si la puntualidad dice DEMORA, registra el código de demora.'
      ],
      e: 'Se calculan solos: TOTAL EXENTOS, PAX QUE PAGAN TUA (0 en llegadas), puntualidad, CAPTURÓ y factor de ocupación.',
      k: 'como cómo capturar pasajeros manifiesto pax pasos'
    },
    'G-CARGA': {
      t: 'Capturar un manifiesto de carga',
      p: 'Es igual que pasajeros, pero con kilos.',
      s: [
        'Busca el vuelo y compara con el manifiesto: tipo de manifiesto, aerolínea, matrícula y número de vuelo.',
        'Captura la HR. DE RECEPCIÓN igual que en pasajeros. Las columnas de pasajeros bloqueadas son normales.',
        'Escribe los kilos en KGS. DE CARGA NACIONAL o INTERNACIONAL, sin comas: ``98450``.',
        'Captura tránsito y correo, si el manifiesto los trae. KG DE CARGA TOTAL suma solo.'
      ],
      e: 'Vuelo de pasajeros con carga en bodega: captura pasajeros y kilos.',
      k: 'como cómo capturar carga kilos kg manifiesto'
    },
    'G-DEMORA': {
      t: 'Registrar el código de demora',
      p: 'DEMORA = el vuelo operó 16 minutos o más después del slot.',
      s: [
        'Haz clic en CÓDIGO DEMORA.',
        'Escribe parte de la causa (``MET``) y elige de la lista.',
        'Presiona {{Enter}}, escribe los minutos (``83``) y presiona {{Enter}} dos veces.',
        'Debe decir «Los 83 min repartidos». Hasta 5 códigos; sus minutos suman la demora.'
      ],
      e: 'Sal siempre con {{Enter}}: {{Esc}} borra toda la edición del código.',
      k: 'como cómo registrar codigo código demora minutos'
    },
    'G-FORMATOS': {
      t: 'Formatos de captura (fecha, hora, kilos)',
      p: 'Escribe solo números; el sistema agrega diagonales, dos puntos y separadores.',
      s: [
        'Fecha: 8 números DDMMAAAA → ``03122026``.',
        'Hora: 4 números en 24 horas (0000–2359) → ``0745`` o ``1505``.',
        'Pasajeros: enteros; vacío si no aplica → ``177``.',
        'Kilos: enteros, sin comas ni puntos → ``98450``.',
        'Demora: [letra-]CÓDIGO-minutos; varios con comas → ``EWA-83``.',
        'Fecha de hoy dentro de una celda de fecha: {{Ctrl + ;}} o {{Ctrl + Ñ}}.'
      ],
      k: 'formato fecha hora kilos como cómo escribir'
    },
    'G-ATAJOS': {
      t: 'Atajos de teclado',
      p: 'Con el teclado capturas más rápido; las columnas calculadas se saltan solas.',
      s: [
        '{{Enter}}: confirma y avanza.',
        '{{Tab}} / {{Shift + Tab}}: celda siguiente / anterior.',
        '{{Esc}}: regresa el valor anterior (no guarda).',
        '{{Ctrl + B}} o {{Ctrl + F}}: buscar vuelo.',
        '{{Ctrl + G}}: guardar lo pendiente ya.',
        '{{Ctrl + J}}: copiar al renglón de abajo.',
        '{{Ctrl + ;}} o {{Ctrl + Ñ}}: fecha de hoy.',
        '{{Ctrl + Inicio}}: primera columna. {{Shift}} + rueda: mover la tabla a los lados.'
      ],
      k: 'atajos teclado shortcuts teclas'
    },
    'G-EXENTOS': {
      t: 'Qué es cada exento',
      p: 'Los exentos son pasajeros que no pagan TUA. Captura solo lo que diga el manifiesto y no cuentes a una persona en dos columnas.',
      s: [
        'DIPLOMATICOS: pasaporte diplomático.',
        'EN COMISION: tripulación o personal en comisión que viaja como pasajero.',
        'INFANTES: bebés en brazos.',
        'TRANSITOS: siguen en el mismo avión.',
        'CONEXIONES: cambian a otro vuelo.',
        'OTROS EXENTOS: otro que indique el manifiesto.'
      ],
      e: 'En las llegadas, PAX QUE PAGAN TUA siempre queda en 0.',
      k: 'exentos diplomaticos comision infantes transitos conexiones tua'
    },
    'G-PUNTUALIDAD': {
      t: 'Cómo se calcula la puntualidad',
      p: 'Compara la hora real de operación con el SLOT COORDINADO; si el vuelo no tiene, usa el SLOT ASIGNADO.',
      s: [
        'EN TIEMPO (verde): 0 minutos.',
        'ANTES (verde): de 1 a 15 minutos antes.',
        'ANTICIPADO (azul): 16 minutos o más antes.',
        'DESPUÉS (naranja): de 1 a 15 minutos después.',
        'DEMORA (rojo): 16 minutos o más después; registra el código de demora.'
      ],
      k: 'puntualidad slot como cómo calcula'
    },
    'G-GUARDAR': {
      t: '¿Tengo que presionar Guardar?',
      p: 'No hay botón Guardar.',
      s: [
        'Cada celda se guarda sola al confirmarla con {{Enter}}, {{Tab}} o un clic en otra celda.',
        '{{Ctrl + G}} envía todo lo pendiente de inmediato.',
        '{{Esc}} no guarda: regresa la celda a su valor anterior.'
      ],
      e: 'Antes de cerrar la página, presiona {{Ctrl + G}} y espera unos segundos.',
      k: 'guardar boton botón guardado automatico automático'
    },
    'G-TURNO': {
      t: 'Lista del turno',
      p: 'La rutina recomendada para iniciar, capturar y terminar el turno.',
      s: [
        'Al iniciar: [[Fecha inicio]] = día de trabajo y [[Fecha fin]] vacía; [[Limpiar filtros]]; revisar renglones con borde naranja; repartir aerolíneas o vuelos si captura más de una persona.',
        'Con cada manifiesto: renglón correcto (aerolínea, vuelo, matrícula, sentido y fecha); HR. DE RECEPCIÓN con fecha y hora correctas; pasajeros y exentos, o kilos; código si dice DEMORA; sin «Sobrecupo», «!» ni «Revisar».',
        'Al terminar: [[Sin capturar]] = 0 o faltantes avisados al supervisor; filtrar DEMORA (todas con código); {{Ctrl + G}} y esperar antes de cerrar; mensaje del día (SWEAR) si te toca; cierre, si tienes el privilegio.'
      ],
      k: 'turno rutina lista inicio fin checklist'
    }
  }
};
