# Gestor de Tickets · AIFA

Plataforma para atender lo que llega desde las plataformas web del AIFA: **problemas y dudas** (tickets, con un asistente que intenta resolverlos primero) e **ideas y opiniones** (foro de la Comunidad). Sigue la *Guía de identidad visual S.A.G.A. v1.0* (paleta verde/plata/grafito, Montserrat + Inter + IBM Plex Mono, iconografía lineal).

## Qué pasa con cada opción del formulario

| Opción | ¿Genera ticket? | Qué pasa |
|---|---|---|
| **Reportar problema** | Sí, al enviar | Se crea el folio y se abre el **asistente**, que propone soluciones de la guía de usuario. Si se resuelve, el folio se marca resuelto; si no, puede hablar con un colaborador o dejar el resumen en el folio. |
| **Necesito ayuda** | Solo si hace falta | Se abre el **asistente** en la misma página. Si no se resuelve, la persona habla con un colaborador en vivo o crea un ticket con el resumen del caso. |
| **Idea de mejora** / **Opinión** | No | Se publica en **Comunidad**, el foro del equipo. |

### Asistente (sin IA)
Funciona por botones, una pregunta a la vez (menú → tema → problema → solución → ¿se resolvió?). Las respuestas salen de la *Guía de usuario de Conciliación de Manifiestos v1.3* (capítulo 22 y guías paso a paso) y viven en `assets/js/asistente-datos.js`. Antes del menú busca palabras clave del asunto y el mensaje para sugerir los casos más parecidos.

Cuando nada funciona, arma un **resumen del caso** y revisa si hay un integrante con el gestor abierto:
- **Hay colaborador** → la persona puede pedir chat: en el gestor suena una **alarma** y aparece un aviso con el botón **Atender**; mientras tanto la persona ve «se resolverá a la brevedad».
- **No hay** → crea el ticket (o, si ya tenía folio, le agrega el resumen) y muestra el folio.

**Chat en vivo desactivado** (botón *Chat en vivo* de la barra superior del gestor, solo lo cambia el coordinador y aplica para todos): el asistente avisa que el chat no está disponible y **no ofrece hablar con un colaborador**. Sigue buscando en el manual (por temas o con la descripción que escriba la persona) y, tras **5 intentos sin solución** (`ASISTENTE_INTENTOS_SIN_CHAT`), genera el ticket con el resumen (o lo agrega al folio), avisa que *el equipo de soporte lo contactará a la brevedad* y ofrece **descargar los manuales** en PDF (`assets/manuales/`, lista en `MANUALES` de `config.js`). Los chats que ya estaban abiertos continúan.

**Inactividad**: cuando el colaborador responde y la persona no contesta en 5 minutos, el chat se cierra. La cuenta empieza con la **primera** respuesta sin contestar: si el colaborador vuelve a escribir, **no se reinicia**. El equipo no tiene límite de tiempo.

### Consultar avance del folio
El botón **Consultar folio** del formulario muestra el seguimiento:
- **Cualquiera con el folio** ve solo el estado y la fecha de actualización.
- **Quien envió el reporte** ve además el avance por pasos (recibido → asignado → en proceso → resuelto), quién lo atiende, las **respuestas del equipo con su evidencia** y el historial. El navegador que envió el reporte entra directo (guarda la clave del folio); desde otro equipo se pide el nombre tal como se escribió en el reporte. Los comentarios internos del equipo nunca se muestran.
- **En proceso** → botón *Comentar o sugerir*: abre el chat con un colaborador, ligado al folio. Si no hay nadie en línea, el comentario se guarda en el folio.
- **Resuelto** → la persona ve el resumen de la solución y puede **confirmar** (el folio pasa a *Cerrado*) o decir que **no quedó**, lo que abre el chat.
- Enlace directo: `reportar.html?folio=TCK-2026-00001`.

En el gestor, al comentar un ticket se marca **Visible para el solicitante** para que aparezca en su seguimiento, y se puede adjuntar evidencia (clic, arrastrar o Ctrl+V). Al marcar un ticket como **Resuelto** o **Cerrado** se pide un resumen de la solución y evidencia opcional; se puede omitir con *Resolver sin resumen*.

## Páginas

| Página | Acceso | Para qué |
|---|---|---|
| `reportar.html` | Público, sin login | Formulario y asistente. Es la página a la que apunta el botón «Sugerencias» de AIFA Operaciones. |
| `index.html` | Público | Inicio de sesión del equipo, con correo la primera vez y después con su **usuario**. |
| `app.html` | Solo integrantes con sesión | Tablero, lista, detalle, asignación, **chats en vivo**, **comunidad**, estadísticas y desempeño. |

### Qué registra cada ticket
Categoría (incidencia o consulta), prioridad (baja, media, alta, crítica), asunto, mensaje, nombre de quien lo envía, área (opcional), captura de pantalla (opcional), **plataforma web de origen**, **fecha y hora de registro** (hora del servidor), navegador/equipo y página de origen. Cada ticket recibe un folio `TCK-AAAA-00000`.

### Roles
- **Coordinador**: ve todo, asigna y reasigna, cambia prioridad y estado, elimina tickets y administra integrantes.
- **Agente**: ve todo, crea tickets internos, comenta y cambia el estado **solo de los tickets que tiene asignados**.

Las reglas se aplican en la base de datos (RLS y triggers de `supabase/schema.sql`), no solo en la interfaz.

### Inicio de sesión
La **primera vez** cada integrante entra con su **correo** y contraseña. A partir de ahí puede entrar con su **usuario** (el correo y el nombre completo, si no está repetido, siguen funcionando).

El usuario se genera solo: inicial del primer nombre, punto y primer apellido, sin acentos. No puede haber dos iguales; si está ocupado se usa la siguiente opción:

| Orden | Regla | Juan André Ramírez Ortiz |
|---|---|---|
| 1 | Inicial del primer nombre | `j.ramirez` |
| 2 | Iniciales de todos los nombres | `ja.ramirez` |
| 3 | Más letras del primer nombre | `ju.ramirez`, `jua.ramirez`… |
| 4 | Número | `j.ramirez2` |

Con tres palabras o más, las dos últimas se toman como apellidos. Si alguien tiene dos nombres y un solo apellido, el coordinador corrige el usuario en **Equipo › ajustes del integrante**. Cambiar el nombre no cambia el usuario. Si la base ya existía, basta con ejecutar `supabase/usuarios.sql`.

### Atención
- **Chats en vivo**: conversaciones en espera (con alarma sonora, aviso y número rojo en el menú), en curso y cerradas. Muestra el resumen que preparó el asistente; desde ahí se toma el chat, se crea un ticket con la conversación o se cierra. El botón *Avisarme aunque esté en otra pestaña* activa las notificaciones del navegador.
  - **Respuestas rápidas** bajo la caja de texto (Saludo, Estamos revisando, Un momento, Más detalle, Hemos concluido, ¿Algo más?, Despedida). Al hacer clic se escribe el mensaje para revisarlo y enviarlo con Enter. El saludo usa la hora (buenos días/tardes/noches), el nombre de la persona y el del integrante que responde. Se editan en `RESPUESTAS_RAPIDAS` de `config.js`.
  - **Interruptor *Chat en vivo*** (barra superior, junto al buscador): el coordinador lo activa o desactiva para todos; los agentes ven el estado.
- **Comunidad**: foro de ideas y opiniones con estado (abierta, en análisis, aceptada, implementada, cerrada), respuestas del equipo, vistas y participantes. El coordinador cambia el estado, fija o elimina publicaciones.

### Análisis
- **Estadísticas**: recibidos, resueltos, tasa de resolución, pendientes, sin asignar, tiempo promedio; gráficas por día, categoría, prioridad, estado, plataforma y por integrante.
- **Mi desempeño / Equipo**: gráficas personales de cada integrante (asignados, resueltos, pendientes, avance y tiempo promedio).

## Modo demostración
Si `assets/js/config.js` no tiene datos de Supabase, todo funciona en **modo demostración** con datos de ejemplo guardados en el navegador. Contraseña `demo123` para `m.fernandez` (coordinadora), `a.garcia`, `l.martinez` y `s.ramirez`.

## Puesta en marcha (producción)

### 1. Supabase
1. Crea un proyecto en [supabase.com](https://supabase.com) (o usa el que ya tienen).
2. En **SQL Editor** pega y ejecuta completo `supabase/schema.sql`. Crea tablas, reglas de seguridad, el bucket privado `capturas`, el bucket `evidencias` (público: solo las imágenes que el equipo comparte con el solicitante, con nombres aleatorios y sin listado) y activa el tiempo real. Se puede volver a ejecutar sin perder datos: hazlo cada vez que se actualice el archivo.
3. Crea **solo al primer coordinador** en **Authentication › Users › Add user** (correo + contraseña, marca *Auto confirm user*).
4. Hazlo coordinador (SQL Editor):
   ```sql
   update public.perfiles set rol = 'coordinador', nombre = 'Nombre Apellido'
    where email = 'correo@dominio.com';
   ```
   A partir de ahí, el coordinador da de alta al resto desde **Equipo › Nuevo integrante** (nombre, correo, área, rol y contraseña inicial). En el botón de ajustes de cada integrante puede cambiar nombre, rol, desactivarlo o asignarle una nueva contraseña.
5. En **Authentication › Sign In / Providers** desactiva *Allow new users to sign up* para que nadie se registre por su cuenta.

### 2. Configuración
Edita `assets/js/config.js` con los datos de **Project Settings › API**:
```js
SUPABASE_URL: 'https://xxxx.supabase.co',
SUPABASE_ANON_KEY: 'eyJ...',          // la "anon / public", nunca la service_role
DOMINIO_USUARIOS: '@dominio.com',      // opcional: completa el correo al dar de alta integrantes
```

### 3. GitHub Pages
En el repositorio: **Settings › Pages › Deploy from a branch › `main` / root**. Quedará en:
`https://mafer512.github.io/Tickets/`

### 4. Enlace desde AIFA OPERACIONES
En el botón «Sugerencias» de AIFA Operaciones basta un hipervínculo:
```html
<a href="https://mafer512.github.io/Tickets/reportar.html?origen=AIFA%20Operaciones"
   target="_blank" rel="noopener">Sugerencias</a>
```
Parámetros opcionales de `reportar.html`:
- `origen=Nombre` registra la plataforma automáticamente. Por ahora la lista solo ofrece *AIFA Operaciones* (`PLATAFORMAS` en `config.js`).
- `tipo=incidencia|consulta|sugerencia|opinion` preselecciona la opción (problema, ayuda, idea, opinión).
- `tema=oscuro` usa el modo oscuro.
- `embed=1` versión sin encabezado para mostrarla dentro de un `<iframe>`; avisa a la página padre con `postMessage` (`saga-tickets:enviado`, `saga-tickets:cerrar`).

Desde la app, el menú **Formulario público** genera el enlace y el código listos para copiar.

## Estructura
```
index.html            acceso
app.html              aplicación interna
reportar.html         formulario público
assets/css/saga.css   tokens y componentes de la guía de identidad
assets/js/config.js   configuración (Supabase, plataformas)
assets/js/api.js      capa de datos (Supabase o demostración)
assets/js/app.js      vistas de la aplicación
assets/js/graficas.js gráficas SVG sin dependencias
assets/js/reportar.js formulario público
assets/js/asistente.js        asistente por botones y chat en vivo (lado público)
assets/js/asistente-datos.js  base de conocimiento tomada de la guía de usuario
assets/img/           logotipos AIFA, emblema GSD y greca
assets/manuales/      guías en PDF que ofrece el asistente para descargar
supabase/schema.sql   base de datos, seguridad y almacenamiento
supabase/usuarios.sql usuarios y acceso, para bases ya creadas
```
