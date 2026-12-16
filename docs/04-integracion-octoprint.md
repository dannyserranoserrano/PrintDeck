# 04 – Integración con OctoPrint

[← Arquitectura](03-arquitectura.md) · [Siguiente: widgets y UX →](05-widgets-y-ux.md)

> Fuente principal: documentación oficial de OctoPrint (REST API, Push updates, Application Keys) consultada el 2026-12-16, más el código del plugin Bed Leveling Wizard. Los nombres de campos marcados con ⚠️ deben verificarse contra la versión concreta antes de implementarlos.

## 1. Versiones soportadas

| Versión de OctoPrint | Soporte | Notas |
|---|---|---|
| 2.x | Oficial | API versionable con `X-OctoPrint-Api-Version`. No enviar el header por defecto para mantener comportamiento pre-2.0. |
| 1.10.x | Oficial | Última rama 1.x ampliamente instalada en OctoPi. |
| 1.9.x | Oficial | Base del widget OctoPrint de PhoneBox. |
| 1.8.x | Best effort | Puede faltar algún campo; degradar. |
| < 1.8 | No soportado | Sin garantías. |

Detección: `GET /api/version` → `{api, server, text}`. Guardar `server` y mostrar aviso si es < 1.9.

## 2. URL base y red

- Formato: `http://<host>:<puerto>` o `https://<host>:<puerto>`.
- OctoPi por defecto: puerto **80**. Instalación manual: **5000**.
- Normalizar: quitar `/` final, no permitir path base en el MVP, aceptar IP o nombre (`octopi.local` puede no resolver en Android: exigir IP si falla).
- Timeouts: conexión 5 s, lectura 10 s. Reintentos solo con backoff, nunca para 401/403.
- Validar que la respuesta es OctoPrint: `/api/version` con campo `api` y `server`.

## 3. Permisos de OctoPrint

La clave de aplicación hereda los permisos del usuario que la concede. Para el MVP:

| Permiso | Para qué | Si falta |
|---|---|---|
| `STATUS` | Leer estado, trabajo, temperaturas | Sin panel: solo ajustes. |
| `PRINT` | Iniciar, pausar, cancelar | Controles deshabilitados. |
| `CONTROL` | Mover ejes, precalentar, enviar G-code | Widgets de control deshabilitados. |
| `CONNECTION` | Conectar/desconectar impresora | Ocultar botón de conexión. |
| `SETTINGS` | Leer ajustes del plugin Bed Leveling Wizard y webcam | Usar valores locales por defecto. |
| `FILES_SELECT` | Seleccionar un fichero | Lista en solo lectura. |

Recomendación de producto: pedir una clave con todos esos permisos al usuario administrador, y documentar por qué cada uno.

## 4. Autenticación

### 4.1 API key (MVP)

```http
GET /api/printer HTTP/1.1
Host: octopi.local
X-Api-Key: <clave>
```

También se admite `Authorization: Bearer <clave>`. **No** usar `?apikey=` (queda en logs/historial).

Tipos de clave:
- **Global** (`Settings → API`): deprecada; no usarla.
- **De usuario** (`User settings → API key`): válida, pero amplia.
- **De aplicación** (Application Keys Plugin): recomendada; revocable por app.

### 4.2 Application Keys (flujo recomendado)

1. `GET /plugin/appkeys/probe` → `204` si está soportado; otro código → fallback a clave manual.
2. `POST /plugin/appkeys/request` con `{"app":"PrintDeck","user":"<usuario opcional>"}` → `201`, cabecera `Location` y cuerpo `{app_token, auth_dialog}`.
3. Mostrar al usuario el `auth_dialog` en el navegador o pedirle que confirme en la UI de OctoPrint.
4. Polling cada 1 s a `GET <Location>`: `202` = pendiente; `200` = `{api_key}`; `404` = denegado o expirado.
5. Guardar la clave cifrada.

El endpoint de polling se considera obsoleto si no se consulta en 5 s: no suspender el polling hasta recibir decisión.

### 4.3 Sesión para la UI de plugins

La UI web de OctoPrint usa cookie de sesión, no `X-Api-Key`. Opciones:
- **MVP:** el usuario inicia sesión una vez dentro de la WebView de plugins; la cookie persiste.
- **Fase 2 (spike):** `POST /api/login?passive=true` con `X-Api-Key` para obtener sesión y cookie; verificar si la cookie sirve para la UI y para el `auth` de SockJS. Si no funciona, mantener el login manual.
- Nunca guardar la contraseña de OctoPrint en el MVP.

## 5. Catálogo de endpoints

### 5.1 Estado y trabajo

| Método | Endpoint | Uso | Cuerpo / notas |
|---|---|---|---|
| GET | `/api/version` | Detectar versión | Respuesta `{api, server, text}` |
| GET | `/api/server` | Info del servidor | Versión, plataforma ⚠️ |
| GET | `/api/connection` | Estado de conexión impresora | `{current:{state,port,baudrate,printerProfile}, options:{...}}` (pre-2.0) |
| POST | `/api/connection` | Conectar / desconectar | `{"command":"connect"}` o `{"command":"disconnect"}`; 2.x admite `connector` y `parameters` |
| GET | `/api/job` | Trabajo actual | Ver §6.1 |
| POST | `/api/job` | start / cancel / restart / pause | `{"command":"pause","action":"pause"\|"resume"\|"toggle"}` |
| GET | `/api/printer?exclude=sd,history` | Temperaturas y estado | Ver §6.2; `409` si la impresora no está conectada |
| POST | `/api/printer/command` | G-code arbitrario | `{"commands":["G28"]}` o `{"command":"G28"}` |
| POST | `/api/printer/printhead` | Home / jog | `{"command":"home","axes":["x","y"],"speed":6000}` · `{"command":"jog","x":10,"z":0,"absolute":true}` |
| POST | `/api/printer/tool` | Temperatura / extrusión | `{"command":"target","targets":{"tool0":200}}` · `{"command":"extrude","amount":10,"speed":300}` |
| POST | `/api/printer/bed` | Cama | `{"command":"target","target":60}` |
| GET | `/api/printerprofiles` | Perfiles y volumen | Ver §6.3 |

### 5.2 Ficheros

| Método | Endpoint | Uso |
|---|---|---|
| GET | `/api/files?recursive=true` | Lista `{files:[...], free, total}` |
| POST | `/api/files/{origin}/{path}` | `{"command":"select","print":true}` para imprimir; `{"command":"select"}` solo seleccionar |
| DELETE | `/api/files/{origin}/{path}` | Borrar (fuera del MVP) |
| POST | `/api/files/local` | Subida multipart (fuera del MVP) |

Entrada de fichero: `{name, path, origin, size, date, display, type: "machinecode"|"model"|"folder", prints:{...}, refs:{resource, download}}`.

### 5.3 Ajustes y plugins

| Método | Endpoint | Uso |
|---|---|---|
| GET | `/api/settings` | Ajustes globales + `plugins.<id>` + `webcam` (requiere `SETTINGS`) |
| GET | `/api/plugin/appkeys` | Estado de la clave de esta app |
| POST | `/api/plugin/appkeys` | Revocar / generar clave |
| GET | `/plugin/appkeys/probe` | Soporte del flujo de app keys |
| GET | `/api/currentuser` | Usuario y permisos efectivos |

**No** se escriben ajustes de OctoPrint desde PrintDeck en el MVP: se leen y, si hace falta cambiar algo, se abre la UI embebida.

## 6. Modelos de datos

### 6.1 `/api/job`

```json
{
  "job": {
    "file": {
      "name": "benchy.gcode",
      "path": "benchy.gcode",
      "display": "benchy.gcode",
      "origin": "local",
      "size": 1468987,
      "date": 1378847754
    },
    "estimatedPrintTime": 8811,
    "averagePrintTime": {"_default": 8300},
    "lastPrintTime": {"_default": 8100},
    "filament": {"tool0": {"length": 810.5, "volume": 5.36}},
    "user": "maker"
  },
  "progress": {
    "completion": 22.98,
    "filepos": 337942,
    "printTime": 276,
    "printTimeLeft": 912,
    "printTimeLeftOrigin": "linear"
  },
  "state": "Printing",
  "error": null
}
```

- `progress.completion`: la documentación actual lo define como porcentaje (0–100), pero un ejemplo histórico de la propia documentación muestra una fracción (0–1) ⚠️. Asumir 0–100, contrastar con el valor real de la instancia y **no reescalar a ciegas**; testear con el fixture.
- `printTimeLeftOrigin`: `linear`, `analysis`, `estimate`, `average`, `mixed-analysis`, `mixed-average`, `printer`.
- `state` puede ser `Operational`, `Printing`, `Paused`, `Cancelling`, `Starting`, `Finishing`, `Error`, `Closed`, `Offline`… ⚠️ Validar con la versión real; normalizar a un enum propio.

### 6.2 `/api/printer`

```json
{
  "temperature": {
    "tool0": {"actual": 210.3, "target": 210.0, "offset": 0},
    "bed": {"actual": 59.8, "target": 60.0, "offset": 0},
    "chamber": {"actual": 31.2, "target": 0.0}
  },
  "sd": {"ready": false},
  "state": {
    "text": "Printing",
    "flags": {
      "operational": true,
      "printing": true,
      "paused": false,
      "cancelling": false,
      "pausing": false,
      "resuming": false,
      "finishing": false,
      "closedOrError": false,
      "error": false,
      "ready": true,
      "sdReady": false
    }
  },
  "currentZ": 12.4,
  "offsets": {}
}
```

`409 Conflict` = OctoPrint responde pero no está conectado a la impresora → mostrar "Impresora no conectada", no "sin conexión".

### 6.3 `/api/printerprofiles`

```json
{
  "profiles": {
    "_default": {
      "id": "_default",
      "name": "Default",
      "volume": {
        "width": 220.0, "depth": 220.0, "height": 250.0,
        "origin": "lowerleft",
        "formFactor": "rectangular",
        "custom_box": {"x_min": 0, "x_max": 220, "y_min": 0, "y_max": 220, "z_min": 0, "z_max": 250}
      },
      "axes": {"x": {"speed": 6000}, "y": {"speed": 6000}, "z": {"speed": 200}, "e": {"speed": 300}},
      "extruder": {"count": 1, "offsets": [[0, 0]]},
      "heatedBed": true,
      "heatedChamber": false
    }
  }
}
```

`custom_box` puede no existir → usar `0..width` y `0..depth`.

### 6.4 Snapshot de la app (state store)

```ts
interface PrinterSnapshot {
  connection: "idle" | "connecting" | "online" | "degraded" | "unreachable" | "authError" | "wrongServer";
  printerConnected: boolean | null;   // null = desconocido
  job: JobState | null;
  printer: PrinterState | null;
  tempsHistory: TempPoint[];          // máx. 120
  lastUpdate: number;                 // epoch ms
  stale: boolean;
  serverVersion: string | null;
  error: { kind: string; message: string; httpStatus?: number } | null;
}
```

## 7. Actualizaciones en tiempo real (SockJS)

- Endpoint: `/sockjs` (handshake HTTP + WebSocket). Tipos de mensaje: `connected`, `current`, `history`, `event`, `slicingProgress`, `plugin`, `reauthRequired`.
- Para recibir estado hace falta autenticar el socket: mensaje `{"auth":"<usuario>:<session>"}` con la sesión de `POST /api/login?passive=true` (API key) o login activo.
- Se puede limitar el caudal con `{"throttle": 2}` y suscribirse con `{"subscribe": {...}}`.
- `current` llega como máximo cada 500 ms e incluye `state`, `job`, `progress`, `currentZ`, `temps`, `logs`, `plugins`.

**Decisión MVP:** polling REST cada 2 s. **Fase 2:** implementar SockJS/WebSocket nativo (handshake `o` / `a[...]` / `h` / `c[...]`, autenticación y reconexión) y mantener polling como fallback. Motivo: el polling es robusto, fácil de testear y suficiente para un panel; SockJS añade complejidad y depende de la sesión.

## 8. Webcam

- Ajustes en `GET /api/settings` → `webcam`: `streamUrl`, `snapshotUrl`, `flipH`, `flipV`, `rotate90`, `streamRatio` ⚠️ (nombres a verificar por versión).
- Valores típicos: `http://<host>/webcam/?action=stream` y `http://<host>/webcam/?action=snapshot`.
- MVP: snapshot cada 1 s descargado por Kotlin y entregado como `data:` URL (evita mixed content y problemas de CORS). Stream MJPEG: opción avanzada; en WebView antigua consume mucha CPU.
- La cámara puede requerir autenticación propia (típicamente no en OctoPi).

## 9. Bed Leveling Wizard nativo

### 9.1 Qué hace el plugin (comportamiento observado)

El plugin **no tiene API propia**. La lógica está en `BedLevelingWizard.js` (Knockout) y usa:
- `GET /api/settings` → `plugins.bedlevelingwizard.*`
- `GET /api/printerprofiles` → volumen de la cama
- `POST /api/printer/command` → `{"commands":[...]}`

### 9.2 Ajustes leídos

| Clave | Defecto | Significado |
|---|---|---|
| `speed_xy` | 80 | mm/s de desplazamiento XY |
| `speed_z_probe` | 20 | mm/s de movimiento Z |
| `offset_xy` | 10 | margen desde los bordes de la cama |
| `offset_z` | 0.1 | altura Z de sonda sobre la cama |
| `offset_z_travel` | 10 | altura de seguridad entre puntos |
| `use_custom_points` | false | usar lista propia |
| `custom_points` | [] | `[{point_x, point_y}, …]` |
| `start_gcode` | `G28` | G-code al iniciar |
| `end_gcode` | `G28 X0 Y0` | G-code al terminar |

Si no hay permiso `SETTINGS` o el plugin no está instalado, usar estos defectos locales (configurables en Ajustes de PrintDeck).

### 9.3 Cálculo de puntos

Con `use_custom_points = false`:

```
min_x, max_x = 0, volume.width          (o custom_box.x_min/x_max)
min_y, max_y = 0, volume.depth          (o custom_box.y_min/y_max)
A = (min_x + offset_xy, min_y + offset_xy)
B = (max_x - offset_xy, max_y - offset_xy)
C = (max_x - offset_xy, min_y + offset_xy)
D = (min_x + offset_xy, max_y - offset_xy)
secuencia = [A, B, C, D, A, B, C, D]    // 8 pasos, 2 rondas
```

Con puntos personalizados: `secuencia = custom_points` (una ronda).

Velocidades en mm/min: `F_xy = speed_xy * 60`, `F_z = speed_z_probe * 60`.

### 9.4 Secuencia G-code exacta (equivalente funcional)

Al pulsar **Start**:
```
<start_gcode, una línea por comando>
G90
G1 Z<offset_z_travel> F<F_z>
```

En cada **Next** (paso i):
```
G90
G1 Z<offset_z_travel> F<F_z>
G1 X<px> Y<py> F<F_xy>
G1 Z<offset_z> F<F_z>
```

En el último paso, el botón pasa a **Finish**; al pulsarlo:
```
G90
G1 Z<offset_z_travel> F<F_z>
<end_gcode, una línea por comando>
```

**Stop** (en cualquier momento): detener la secuencia, no enviar más comandos, ofrecer elevar Z y hacer home X/Y de forma segura.

### 9.5 Salvaguardas obligatorias de PrintDeck

1. Exigir `printer.state.flags.operational === true` y `printing === false`, `paused === false`.
2. Mostrar la cama, los puntos calculados y el G-code exacto antes de confirmar.
3. Validar que todos los puntos están dentro del volumen (0 ≤ x ≤ width, 0 ≤ y ≤ depth), que `offset_z_travel` es razonable (5–50 mm) y que `offset_z` ∈ [0, 5].
4. Botón **E-stop** siempre visible durante el asistente: `M112` + recomendación de cortar corriente físicamente.
5. No precalentar automáticamente; si el usuario quiere, ofrecer preheat con confirmación.
6. No ejecutar Start si hay un trabajo activo o si OctoPrint no está conectado.
7. Espaciar comandos: esperar OK del servidor (204) antes del siguiente.
8. Registrar localmente los comandos enviados (sin secretos) para poder auditar.

> **Licencia:** el plugin es AGPLv3. Esta especificación describe comportamiento y secuencia estándar de G-code; la implementación de PrintDeck debe ser independiente, sin copiar su código.

## 10. Páginas de plugins

- URL base de la UI: `http://<host>:<port>/`.
- Deep links: la UI de OctoPrint es una SPA; los plugins registran pestañas con ids tipo `tab_plugin_<id>` o `sidebar_plugin_<id>`. La URL con hash puede funcionar (`#tab_plugin_<id>`) ⚠️ verificar por versión.
- Bed Leveling Wizard soporta un modo a pantalla completa si la URL contiene `blwfullscreen` (comprobado en su JS). Se puede ofrecer un acceso directo: abrir la UI y activar ese parámetro ⚠️ verificar la URL exacta.
- Los accesos directos a plugins se configuran como `{name, url, icon?}`; por defecto se ofrece "Abrir OctoPrint".
- Nunca inyectar JS en la UI de OctoPrint en el MVP; si se hace en el futuro, debe ser con el usuario informado y sin tocar credenciales.

## 11. Errores y manejo

| Situación | Detección | UI |
|---|---|---|
| Clave inválida | 401/403 | "Clave rechazada" + Ajustes; sin reintento automático |
| Impresora no conectada | 409 en `/api/printer` | "Impresora no conectada" + botón Conectar |
| Servidor caído | timeout / `ConnectException` | "Sin conexión", backoff, último estado |
| Otro servicio en el puerto | 200 sin campos OctoPrint o HTML | "No parece OctoPrint; prueba el puerto 80 o 5000" |
| TLS inválido | `SSLHandshakeException` | Explicar certificado; opción confiar (fase 2) |
| Permiso insuficiente | 403 con cuerpo de error | Ocultar acción + explicar permiso |
| Respuesta no JSON | `SerializationException` | Error de protocolo + log sanitizado |
| 5xx | código | Reintentar con backoff |

## 12. Fixtures y contract tests

En `specs/fixtures/`:

- `job-printing.json`
- `printer-operational.json`
- `settings-bedlevelingwizard.json`
- `printerprofiles.json`
- `version-2.0.json`

Los tests con MockWebServer cargan estos fixtures y verifican el parseo, los estados normalizados y los errores (401, 409, timeout, HTML).

## 13. Referencias oficiales

- REST API: https://docs.octoprint.org/en/master/api/
- Push updates: https://docs.octoprint.org/en/master/api/push.html
- Application Keys: https://docs.octoprint.org/en/master/bundledplugins/appkeys.html
- Bed Leveling Wizard: https://github.com/jneilliii/OctoPrint-BedLevelingWizard
