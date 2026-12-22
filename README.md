# S.A.G.A. · Gestor de Tickets

Plataforma para recibir y dar seguimiento a **sugerencias, opiniones, consultas e incidencias** de las plataformas web del AIFA. Sigue la *Guía de identidad visual S.A.G.A. v1.0* (paleta verde/plata/grafito, estela tricolor, Montserrat + Inter + IBM Plex Mono, iconografía lineal).

Desarrollado por **Grupo de Soporte Digital**.

## Páginas

| Página | Acceso | Para qué |
|---|---|---|
| `reportar.html` | Público, sin login | Formulario para enviar un reporte. Es la página a la que apunta el botón «Sugerencias» de AIFA Operaciones. |
| `index.html` | Público | Inicio de sesión del equipo. |
| `app.html` | Solo integrantes con sesión | Tablero, lista, detalle, asignación, estadísticas y desempeño. |

### Qué registra cada ticket
Categoría (sugerencia, opinión, consulta, incidencia), prioridad (baja, media, alta, crítica), asunto, mensaje, nombre de quien lo envía, área (opcional), captura de pantalla (opcional), **plataforma web de origen**, **fecha y hora de registro** (hora del servidor), navegador/equipo y página de origen. Cada ticket recibe un folio `TCK-AAAA-00000`.

### Roles
- **Coordinador**: ve todo, asigna y reasigna, cambia prioridad y estado, elimina tickets y administra integrantes.
- **Agente**: ve todo, crea tickets internos, comenta y cambia el estado **solo de los tickets que tiene asignados**.

Las reglas se aplican en la base de datos (RLS y triggers de `supabase/schema.sql`), no solo en la interfaz.

### Análisis
- **Estadísticas**: recibidos, resueltos, tasa de resolución, pendientes, sin asignar, tiempo promedio; gráficas por día, categoría, prioridad, estado, plataforma y por integrante.
- **Mi desempeño / Equipo**: gráficas personales de cada integrante (asignados, resueltos, pendientes, avance y tiempo promedio).

## Modo demostración
Si `assets/js/config.js` no tiene datos de Supabase, todo funciona en **modo demostración** con datos de ejemplo guardados en el navegador. Contraseña `demo123` para `coordinador`, `agarcia`, `lmartinez` y `sramirez`.

## Puesta en marcha (producción)

### 1. Supabase
1. Crea un proyecto en [supabase.com](https://supabase.com) (o usa el que ya tienen).
2. En **SQL Editor** pega y ejecuta completo `supabase/schema.sql`. Crea tablas, reglas de seguridad, el bucket privado `capturas` y activa el tiempo real.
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
DOMINIO_USUARIOS: '@dominio.com',      // opcional: permite entrar escribiendo solo el usuario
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
- `origen=Nombre` registra la plataforma automáticamente.
- `tipo=sugerencia|opinion|consulta|incidencia` preselecciona la categoría.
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
assets/img/           logotipos AIFA, emblema GSD y greca
supabase/schema.sql   base de datos, seguridad y almacenamiento
```
