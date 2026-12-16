# 03 – Arquitectura

[← Proyectos similares](02-estudio-de-proyectos-similares.md) · [Siguiente: integración con OctoPrint →](04-integracion-octoprint.md)

## 1. Principios

| ID | Principio | Consecuencia |
|---|---|---|
| P1 | **El móvil es el cliente, no el servidor** | No hay backend propio ni agente en PC; solo OctoPrint y la webcam en la LAN. |
| P2 | **La clave API nunca entra en la WebView** | El JS llama a un puente estrecho; Kotlin añade `X-Api-Key` y habla con OctoPrint. |
| P3 | **Una sola fuente de verdad** | Kotlin mantiene el estado; el dashboard es una vista tonta que se suscribe a instantáneas. |
| P4 | **La UI de plugins no se reimplementa** | Se abre la UI real de OctoPrint en una WebView separada y autenticada. |
| P5 | **Degradar, no romper** | Si falta un dato o un permiso, el widget muestra "no disponible" y sigue. |
| P6 | **Ligero por defecto** | Sin Compose, sin Room, sin framework JS; APK < 10 MB, RSS < 150 MB. |
| P7 | **Seguro por defecto** | Sin logs de secretos, sin tráfico a terceros, sin componentes exportados innecesarios. |
| P8 | **Todo configurable desde el móvil** | El onboarding y el editor viven en la app; no hace falta tocar ficheros. |

## 2. Vista de contexto (C4 nivel 1)

```mermaid
flowchart LR
  User["Usuario / maker"] --> App["PrintDeck<br/>(app Android)"]
  App -->|"REST + SockJS (LAN)"| OP["OctoPrint"]
  App -->|"snapshot / MJPEG"| Cam["Webcam de OctoPrint"]
  OP --> Printer["Impresora 3D"]
  App -.->|"UI embebida"| OP
  Admin["Administrador"] -->|"navegador"| OP
```

Actores externos: usuario del móvil y administrador de OctoPrint (puede ser la misma persona). No hay servicios en la nube.

## 3. Vista de contenedores (C4 nivel 2)

```mermaid
flowchart TB
  subgraph Android["Móvil Android: PrintDeck (una sola APK)"]
    Shell["Shell Kotlin<br/>MainActivity + Kiosk + Settings"]
    Web["Dashboard WebView<br/>assets/www (HTML/CSS/JS)"]
    Bridge["Puente JS<br/>PrintDeckNative"]
    Net["OctoPrintClient<br/>OkHttp + serialización"]
    Store["ConfigRepository<br/>prefs + Keystore"]
    State["StateStore<br/>snapshot + Flow"]
    Poll["PollScheduler<br/>corrutinas + backoff"]
    Plugin["PluginActivity<br/>WebView UI OctoPrint"]
  end
  OP["OctoPrint<br/>REST / SockJS"]
  Cam["Webcam"]
  Web <--> Bridge
  Bridge <--> Shell
  Shell --> State
  Poll --> Net
  Net --> OP
  Net --> Cam
  Poll --> State
  Store --> Net
  Plugin -->|"cookies de sesión"| OP
  State -->|"evaluateJavascript"| Bridge
```

| Contenedor | Responsabilidad | Tecnología |
|---|---|---|
| `Dashboard WebView` | Render de widgets, editor, ajustes visuales | HTML/CSS/JS ES5 empaquetado con esbuild |
| `Shell Kotlin` | Ciclo de vida, kiosco, brillo, permisos, navegación | Kotlin + AndroidX AppCompat |
| `Puente JS` | API mínima y validada entre JS y Kotlin | `@JavascriptInterface` (API 21) |
| `OctoPrintClient` | HTTP, autenticación, timeout, parseo, errores tipados | OkHttp + kotlinx.serialization |
| `PollScheduler` | Frecuencia adaptativa, backoff, pausa en pantalla apagada | Coroutines |
| `StateStore` | Snapshot inmutable y difusión a la UI | `StateFlow` + JSON |
| `ConfigRepository` | Perfiles, layout, preferencias, migraciones | SharedPreferences + Keystore |
| `BatteryGuard` | Histéresis de carga, backends (enchufe/root/Shizuku), fail-safe y avisos | Foreground service + AlarmManager |
| `PluginActivity` | UI real de OctoPrint para plugins | WebView aislada, sin puente |

## 4. Componentes y estructura de paquetes

```
com.printdeck.app
├── PrintDeckApp.kt
├── ui/
│   ├── MainActivity.kt          // dashboard + kiosco
│   ├── PluginActivity.kt       // UI OctoPrint embebida
│   ├── SettingsActivity.kt     // onboarding y ajustes (WebView o XML)
│   └── KioskController.kt      // inmersivo, brillo, orientación, wake
├── bridge/
│   ├── PrintDeckBridge.kt      // @JavascriptInterface, whitelist
│   └── BridgeProtocol.kt       // DTOs request/response
├── octo/
│   ├── OctoPrintClient.kt      // GET/POST tipados
│   ├── OctoPrintModels.kt      // job, printer, files, connection, settings…
│   ├── OctoPrintErrors.kt      // Auth, Offline, Conflict, Server, Parse
│   └── CameraClient.kt         // snapshot bytes → data URL
├── state/
│   ├── StateStore.kt
│   ├── PollScheduler.kt
│   └── PrinterSnapshot.kt
├── config/
│   ├── AppConfig.kt
│   ├── ConfigRepository.kt
│   ├── SecretStore.kt
│   └── ConfigMigrations.kt
├── features/
│   ├── onboarding/OnboardingController.kt
│   ├── bedleveling/BedLevelingController.kt
│   ├── battery/BatteryGuard.kt
│   ├── battery/ChargeController.kt    // backends: plug, root, shizuku, monitor
│   ├── files/FileListController.kt
│   └── diagnostics/DiagnosticsController.kt
└── util/ (logging sanitizado, time, json, network)
```

**Regla de dependencia:** `ui → bridge → features/state → octo/config`. `octo` no conoce la UI. `config` no conoce `octo`.

## 5. Flujos principales

### 5.1 Onboarding y prueba de conexión

```mermaid
sequenceDiagram
  participant U as Usuario
  participant W as Dashboard WebView
  participant S as Shell Kotlin
  participant O as OctoPrint
  U->>W: introduce URL + API key
  W->>S: request("connection.test", {url, key})
  S->>O: GET /api/version (X-Api-Key)
  O-->>S: 200 {server: "2.0.0", ...}
  S->>O: GET /api/printer?exclude=sd,history
  O-->>S: 200 / 409 (sin impresora conectada)
  S-->>W: onResponse({ok:true, version, printerState})
  W-->>U: "Conectado a OctoPrint 2.0.0"
  U->>W: Guardar
  W->>S: request("config.save", {...})
  S-->>W: onResponse({ok:true})
```

La prueba distingue: red inalcanzable, TLS inválido, 401/403 (clave), 200 pero no es OctoPrint, y 409 (OctoPrint vive pero la impresora no está conectada).

### 5.2 Polling y actualización de estado

```mermaid
sequenceDiagram
  participant P as PollScheduler
  participant C as OctoPrintClient
  participant O as OctoPrint
  participant St as StateStore
  participant W as WebView
  loop cada 2 s (pantalla encendida)
    P->>C: GET /api/job
    P->>C: GET /api/printer?exclude=sd,history
    C->>O: peticiones en paralelo
    O-->>C: JSON
    C-->>P: JobState / PrinterState
    P->>St: reduce(job, printer)
    St-->>W: onState(snapshot delta)
  end
```

- Frecuencia: 2 s si hay impresión activa; 5 s en idle; 30 s si la app está en segundo plano; **pausa total con pantalla apagada**.
- Backoff ante error: 2 → 5 → 10 → 20 → 30 s (máximo), con jitter.
- Un fallo puntual no borra el último estado: se marca `stale=true` con la hora del último dato.
- `ETag`/`If-None-Match` no se usa en el MVP (el coste en LAN es bajo).

### 5.3 Acción de control (pausa / cancelar)

```mermaid
sequenceDiagram
  participant U as Usuario
  participant W as WebView
  participant B as Bridge
  participant O as OctoPrint
  U->>W: toca Pausa (confirmación)
  W->>B: request("octo.post", {path:"/api/job", body:{command:"pause", action:"pause"}})
  B->>B: valida path/método contra whitelist
  B->>O: POST /api/job (X-Api-Key)
  O-->>B: 204 / 409
  B-->>W: onResponse({ok:true}) o error tipado
  W-->>U: feedback + estado refrescado
```

La acción no se considera hecha hasta que el siguiente snapshot confirma el estado; si no, se muestra "no confirmado".

### 5.4 Nivelación de cama

```mermaid
sequenceDiagram
  participant U as Usuario
  participant W as Widget nivelación
  participant S as BedLevelingController
  participant O as OctoPrint
  U->>W: Start
  W->>S: comprobar estado + cargar puntos
  S->>O: GET /api/settings, /api/printerprofiles
  O-->>S: configuración del plugin / volumen
  S-->>W: puntos A,B,C,D + aviso de seguridad
  U->>W: Confirmo
  S->>O: POST /api/printer/command {commands:[start_gcode, G90, ...]}
  loop 8 pasos
    U->>W: Next
    S->>O: POST /api/printer/command {commands:[G90, Z travel, XY, Z probe]}
  end
  U->>W: Finish
  S->>O: POST /api/printer/command {commands:[G90, Z travel, end_gcode]}
```

Ver la secuencia exacta y las salvaguardas en [04 – Integración con OctoPrint §9](04-integracion-octoprint.md#9-bed-leveling-wizard-nativo).

### 5.5 Modo plugins

1. El usuario pulsa **OctoPrint** (o un acceso directo a un plugin).
2. `PluginActivity` abre `http://<host>:<port>/` en una WebView **sin puente JS**, con `domStorageEnabled`, cookies de sesión persistentes y zoom.
3. Si no hay sesión, OctoPrint muestra su login; el usuario entra una vez (el teclado del sistema funciona).
4. Al volver con el botón atrás, el dashboard sigue en el mismo estado.
5. El modo kiosco del plugin es opcional; por defecto muestra barra de navegación para poder salir.

**Aislamiento:** la WebView de plugins no expone `PrintDeckNative`, no permite `file://` y no comparte almacenamiento local con el dashboard (sí comparte el CookieManager del proceso, necesario para la sesión).

### 5.6 BatteryGuard

Servicio en primer plano que lee la batería cada 60 s y decide si la alimentación externa debe estar encendida:

```mermaid
stateDiagram-v2
  [*] --> Charging
  Charging --> Paused: nivel >= stopAt (90 %) y enchufado
  Paused --> Charging: nivel <= resumeAt (20 %)
  Paused --> Error: fallo del backend 3 veces
  Error --> Charging: fail-safe enciende
```

- Nivel, temperatura, salud y estado de conexión vienen de `BatteryManager` (sin permisos).
- El control de carga depende del backend: enchufe HTTP, root sysfs, Shizuku o solo monitorización.
- **Un Android normal no puede cortar la carga.** Sin root, el backend automático es un enchufe inteligente local; con root se pueden escribir nodos de carga tras verificarlos. Ver [ADR 0006](adr/0006-cuidado-de-bateria.md).
- Fail-safe: si no se puede apagar, se deja encendido; si no se puede encender y el nivel es bajo, alarma y notificación.

## 6. Puente JS ↔ Kotlin

Contrato mínimo (ampliable con cuidado), documentado en `specs/config.schema.json` para la parte de configuración:

```ts
interface PrintDeckNative {
  // Devuelve un requestId; la respuesta llega por window.PrintDeck.onResponse(id, json)
  request(op: string, payloadJson: string): string;
  // Sincrónico, solo datos no sensibles
  getBootstrap(): string; // {config, state, capabilities, appVersion}
  log(level: "debug"|"info"|"warn"|"error", message: string): void;
}
```

Operaciones permitidas en `request`:

| Operación | Payload | Respuesta | Límite |
|---|---|---|---|
| `connection.test` | `{url, apiKey?}` | `{ok, serverVersion, printerState, error}` | solo GET /api/version y /api/printer |
| `config.get` | `{}` | `{config}` | sin claves |
| `config.save` | `{config, apiKey?}` | `{ok, errors[]}` | validación de esquema |
| `octo.get` | `{path}` | `{status, body}` | path empieza por `/api/` |
| `octo.post` | `{path, body}` | `{status, body}` | whitelist de endpoints |
| `camera.snapshot` | `{profileId}` | `{ok, dataUrl, ts}` | solo URL de cámara configurada |
| `plugin.open` | `{url?}` | `{}` | abre PluginActivity |
| `ui.setKeepAwake` | `{enabled}` | `{ok}` | — |
| `ui.setBrightness` | `{value: 0..1}` | `{ok}` | — |
| `ui.vibrate` | `{ms}` | `{ok}` | máx. 200 ms |
| `diagnostics.export` | `{}` | `{ok, path?}` | log sanitizado |

**Reglas:** sin URLs arbitrarias en `octo.*`; sin claves en respuestas; sin ejecución de comandos de shell; validación de tipos y tamaños; un solo request en vuelo por tipo de recurso.

## 7. Seguridad

### 7.1 Modelo de amenazas

| Amenaza | Superficie | Mitigación |
|---|---|---|
| Robo del móvil | Almacenamiento | Clave cifrada con Keystore (API 23+), pantalla de bloqueo recomendada, sin exportar claves. |
| Atacante en la LAN | HTTP sin TLS | Aviso visible si HTTP; opción HTTPS; clave de aplicación revocable; nunca reutilizar la clave global. |
| Página de plugin maliciosa | WebView de plugins | Sin puente JS, sin acceso a ficheros, `shouldInterceptRequest` solo para la app local. |
| Inyección en el dashboard | Datos de OctoPrint (nombre de fichero, G-code) | Render con `textContent`, nunca `innerHTML` con datos; escaping centralizado. |
| Fuga por logs | Diagnóstico | Logger que redacta `X-Api-Key`, `apikey`, cookies y contraseñas. |
| Backups del sistema | `allowBackup` | `android:allowBackup="false"`; exportación manual sin secretos. |
| Componentes exportados | Manifest | Solo launcher; `PluginActivity` no exportada; receivers con permisos. |
| Tráfico a terceros | Dependencias | Sin analytics; sin fuentes remotas; CSP estricta en el dashboard. |

### 7.2 Reglas de implementación

- `usesCleartextTraffic="true"` porque OctoPrint suele ser HTTP en LAN; mostrar advertencia y permitir exigir HTTPS.
- Certificados autofirmados: no confiar por defecto; opción explícita "confiar en este certificado" con fingerprint mostrado (fase 2).
- La API key se guarda en `EncryptedSharedPreferences` (API 23+) o Keystore AES-GCM; en API 21–22, prefs privadas con aviso documentado.
- `WebSettings`: `javaScriptEnabled=true`, `allowFileAccess=false`, `allowContentAccess=false`, `domStorageEnabled=true`, `mixedContentMode=NEVER_ALLOW`.
- Navegación del dashboard restringida al origen `appassets.androidplatform.net`; cualquier otra URL se bloquea o se abre en `PluginActivity` tras confirmación.
- CSP: `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'none'` (el JS no hace red; todo va por el puente).
- Sin `addJavascriptInterface` en la WebView de plugins.

## 8. Rendimiento

| Decisión | Motivo |
|---|---|
| Sin Compose; XML + WebView | Compose añade tamaño y consumo en móviles de 1 GB. |
| Sin framework JS; vanilla + esbuild | Menos parseo y memoria en WebView antiguas. |
| Polling en Kotlin, no en JS | Sobrevive a recargas de WebView y permite pausar con pantalla apagada. |
| Snapshot delta y render por widget | Evita repintar todo el dashboard cada 2 s. |
| Cámara por snapshot (1 fps) por defecto | MJPEG decodificado en WebView consume CPU y batería. |
| Gráfica en `<canvas>` propio | Chart.js pesa y es lento en WebView viejas. |
| Historial de temperaturas en RAM (120 puntos) | Suficiente para 10 min a 5 s; sin base de datos. |
| Un solo hilo de red + corrutinas | Sin bloqueos de UI; timeouts cortos. |
| CSS con clases y sin variables | Compatibilidad con WebView antiguas; tema por hoja de estilos. |

**Presupuesto:** APK < 10 MB, arranque < 3 s, RSS < 150 MB, CPU idle < 5 %, tráfico < 5 KB/s en polling activo.

## 9. Persistencia y configuración

- `SharedPreferences("printdeck")` guarda un JSON validado (esquema en `specs/config.schema.json`) con `version` para migraciones.
- Las claves API se guardan aparte, referenciadas por `profileId`; nunca dentro del JSON exportable.
- Migraciones secuenciales `v1→v2→…` con tests de cada salto.
- Exportación/importación por Storage Access Framework (`ACTION_CREATE_DOCUMENT` / `ACTION_OPEN_DOCUMENT`), sin permisos de almacenamiento.
- Reset de fábrica: borra prefs y claves con confirmación.

## 10. Reconexión y modo degradado

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Connecting: primera petición
  Connecting --> Online: 200
  Connecting --> Unreachable: timeout/DNS
  Connecting --> AuthError: 401/403
  Connecting --> WrongServer: 200 no-OctoPrint
  Online --> Degraded: fallo puntual
  Degraded --> Online: siguiente 200
  Degraded --> Unreachable: 3 fallos seguidos
  Unreachable --> Connecting: backoff cumplido
  AuthError --> Connecting: usuario corrige clave
  WrongServer --> Connecting: usuario corrige URL
```

- `Unreachable`: banner "Sin conexión", widgets en gris con último dato y hora.
- `AuthError`: banner "Clave rechazada" + botón Ajustes; no reintentar en bucle.
- `WrongServer`: "Responde algo, pero no parece OctoPrint"; sugerir puerto 80 (OctoPi) o 5000 (manual).
- Watchdog de UI: heartbeat JS cada 10 s; 3 sin respuesta → recarga de la WebView.

## 11. Extensibilidad

- **Widgets:** registro en JS (`W[id] = {needs, create(box, ctx) → {update(kind)}}`) + entrada en `specs/widgets.json`. Añadir un widget no debe tocar el núcleo.
- **Endpoints:** el cliente expone métodos tipados; el puente solo acepta una whitelist.
- **Plugins de OctoPrint:** por defecto se delegan en la UI embebida. Un widget nativo solo si el plugin tiene API estable y aporta valor (p. ej. Bed Leveling Wizard).
- **Futuro `octoprint_printdeck`:** plugin opcional en OctoPrint que publique un manifiesto de capacidades (plugins con pestaña, capa actual, thumbnail). No es requisito del MVP.

## 12. Decisiones registradas

| ADR | Decisión |
|---|---|
| [0001](adr/0001-conexion-directa-sin-agente.md) | Conexión directa a OctoPrint, sin agente en PC. |
| [0002](adr/0002-webview-local-con-puente-nativo.md) | WebView local + puente nativo en lugar de fetch directo. |
| [0003](adr/0003-estrategia-de-plugins.md) | UI real embebida para plugins; solo Bed Leveling Wizard nativo. |
| [0004](adr/0004-android-minimo.md) | minSdk 21, soporte completo con WebView ≥ 60. |
| [0005](adr/0005-seguridad-y-credenciales.md) | Clave en Keystore, puente estrecho, sin secretos en JS/logs. |
| [0006](adr/0006-cuidado-de-bateria.md) | Cuidado de batería con backends enchufables y fail-safe. |
