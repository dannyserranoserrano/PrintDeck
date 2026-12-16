# AGENTS.md

Contexto y reglas para agentes de código (OpenCode, Claude Code, Codex u otros) que trabajen en **PrintDeck**.

## 1. Qué es este proyecto

PrintDeck es una app Android ligera que convierte un móvil viejo en un panel táctil para **OctoPrint** montado junto a una impresora 3D. Habla directo con OctoPrint por su API REST, muestra widgets de impresión, permite controlar el trabajo, integra un asistente de nivelación de cama y abre la UI real de OctoPrint para el resto de plugins.

**Estado actual:** MVP funcional en pruebas. Existe `android/` (Java + WebView + puente nativo, build manual con `build.sh`) instalado en el móvil de pruebas. Pendiente: clave API de OctoPrint, verificación con impresora real y endurecimiento.

> **Nota (2026-12-16):** el dispositivo de pruebas no tiene root (bootloader bloqueado, build `user`), así que el control directo de carga no es posible; BatteryGuard funciona en modo monitor o con enchufe inteligente externo.

## 2. Orden de lectura (fuente de verdad)

1. `README.md` – resumen y decisiones.
2. `docs/01-vision-y-alcance.md` – requisitos y criterios de éxito.
3. `docs/03-arquitectura.md` – invariantes y estructura.
4. `docs/04-integracion-octoprint.md` – API, auth, Bed Leveling Wizard.
5. `docs/05-widgets-y-ux.md` – catálogo y flujos.
6. `docs/08-plan-de-implementacion.md` – fases y backlog.
7. `specs/widgets.json`, `specs/config.schema.json`, `specs/backlog.csv`, `specs/fixtures/`.

Si la documentación y el código discrepan, **para y pregunta**; no elijas en silencio.

## 3. Alcance del MVP (no ampliar sin permiso)

**Debe tener:** onboarding URL+clave, estado, progreso/ETA, temperaturas, pausa/reanudar/cancelar, cámara snapshot, nivelación guiada, modo UI de OctoPrint, panel de widgets, kiosco básico, reconexión.

**No hacer en v1:** slicing, subida de ficheros, nube, cuentas propias, iOS, MQTT/Home Assistant, PSU/GPIO, multi-impresora simultánea, notificaciones push remotas.

## 4. Invariantes de arquitectura

1. **La clave API nunca entra en la WebView.** Solo Kotlin la lee y la añade a las peticiones.
2. **El dashboard JS no hace red.** Todo pasa por el puente `PrintDeckNative`.
3. **El puente es una whitelist.** No aceptes URLs arbitrarias: `octo.get` solo `/api/...`, `octo.post` solo endpoints aprobados.
4. **Una sola fuente de verdad:** `StateStore` en Kotlin; la UI es una vista.
5. **La UI de plugins no se reimplementa.** Se abre la UI real en `PluginActivity`, sin puente JS.
6. **Sin secretos en logs, backups ni exportaciones.** Usa el logger sanitizado.
7. **Sin frameworks pesados.** No Compose, no Room, no React/Angular, no Chart.js.
8. **Sin tráfico a terceros.** Nada de analytics, CDNs ni fuentes remotas.
9. **Degradar, no romper:** datos ausentes → "no disponible", no crash.
10. **La impresora es física:** cualquier comando de movimiento exige confirmación y salvaguardas.
11. **BatteryGuard nunca deja el móvil sin corriente:** si el backend falla, la alimentación queda ENCENDIDA; si el nivel es crítico, forzar carga y avisar.
12. **La batería no se controla sin backend:** un Android normal no puede cortar la carga; no simules que funciona con `dumpsys battery` sin verificar el efecto real.

## 5. Stack

| Capa | Tecnología |
|---|---|
| Lenguaje | Java 8 en el MVP actual; Kotlin 2.x es el objetivo a futuro |
| Android | minSdk 21, compile/target 35, JDK 17, build manual con `android/build.sh` |
| UI nativa | WebView + vistas de framework (sin AndroidX en el MVP) |
| Red | `HttpURLConnection` + `org.json` en el MVP; OkHttp/serialization es el objetivo |
| Async | Kotlin Coroutines |
| Web dashboard | HTML + CSS + JS vanilla, empaquetado con esbuild |
| Tests | JUnit5, MockWebServer, Robolectric, Playwright, axe-core |
| Build | Gradle Kotlin DSL |

Versiones exactas: fijarlas en `android/gradle/libs.versions.toml` cuando se cree el proyecto.

## 6. Estructura prevista

```
android/app/src/main/java/com/printdeck/app/
├── ui/         (MainActivity, PluginActivity, SettingsActivity, KioskController)
├── bridge/     (PrintDeckBridge, BridgeProtocol)
├── octo/       (OctoPrintClient, Models, Errors, CameraClient)
├── state/      (StateStore, PollScheduler, PrinterSnapshot)
├── config/     (AppConfig, ConfigRepository, SecretStore, Migrations)
├── features/   (onboarding, bedleveling, files, diagnostics)
└── util/       (SanitizedLogger, Time, Json, Net)
android/app/src/main/assets/www/
├── index.html
├── css/
├── js/         (main.js, widgets/, lib/, i18n/)
└── package.json (build con esbuild)
```

Respetar la dirección de dependencias: `ui → bridge → features/state → octo/config`.

## 7. Comandos (cuando exista el código)

```bash
cd android && ./gradlew assembleDebug          # APK debug
cd android && ./gradlew testDebugUnitTest       # tests Kotlin
cd android && ./gradlew lintDebug               # lint
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
cd android/app/src/main/assets/www && npm ci && npm run build
```

El MVP actual se compila sin Gradle: `cd android && ANDROID_HOME=$HOME/android-sdk ./build.sh` (javac + d8 + aapt2 + apksigner). Instalar con `adb install -r android/build/PrintDeck.apk`. No inventes comandos si los ficheros Gradle/package.json no existen aún: créalos antes o usa el build manual.

## 8. Convenciones de código

- **Idioma:** identificadores, clases, endpoints y claves JSON en inglés; comentarios y documentación en español.
- **Kotlin:** sin `!!` salvo imposibilidad justificada; sealed classes para errores/estados; corrutinas con `SupervisorJob`; un `Dispatcher` de red.
- **Java interop:** nada de APIs de Java 8+ sin desugaring (o activar desugaring explícitamente).
- **JS:** ES5 en el bundle final (sin `let/const`, arrow, async/await si el target es ES5); `textContent`, nunca `innerHTML` con datos de la impresora; sin `eval`.
- **CSS:** clases y hojas de tema; evitar variables CSS si se quiere soportar WebView < 49; flexbox, no grid en la versión mínima.
- **JSON:** `snake_case` solo para campos que vienen de OctoPrint; el resto `camelCase`.
- **Recursos:** cadenas en `strings.xml` (nativo) y en `i18n/es.json`, `en.json` (web); nada hardcodeado visible al usuario.
- **Commits:** `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`; uno por cambio lógico.
- **Formatter:** ktlint para Kotlin, Prettier para JS/CSS/MD.

## 9. Reglas de API y datos

- Base URL normalizada, sin barra final; validar `http/https`.
- Siempre `X-Api-Key` (nunca `?apikey=`).
- Timeouts: 5 s conexión, 10 s lectura.
- Manejar 401/403 (auth), 409 (impresora no conectada), 5xx, timeout, HTML en vez de JSON.
- No enviar `X-OctoPrint-Api-Version` salvo que se implemente y pruebe una diferencia concreta.
- Polling: 2 s activo, 5 s idle, 30 s background, pausa con pantalla apagada; backoff 2→30 s.
- Fixtures de test en `specs/fixtures/`; no uses la impresora real en tests automáticos.

## 10. Seguridad (checklist obligatorio en cada PR)

- [ ] Ningún secreto en logs, tests, fixtures, commits o exportaciones.
- [ ] Clave guardada en `SecretStore` (Keystore/EncryptedSharedPreferences).
- [ ] Puente validado (path, método, tamaño, tipos).
- [ ] WebView de plugins sin `addJavascriptInterface`.
- [ ] Sin `innerHTML` con datos externos.
- [ ] Sin componentes exportados innecesarios.
- [ ] Sin dominios externos nuevos.
- [ ] Confirmación para movimientos, G-code peligroso y cancelación.

## 11. Testing exigido

- Unitarios de lógica nueva (path generator, backoff, reducer, migraciones, sanitizer).
- Contract test con fixture si tocas el cliente de OctoPrint.
- Test de UI web si tocas un widget (estado completo/parcial/nulo).
- Manual en emulador API 21 y un dispositivo real antes de dar por terminada una historia.
- La nivelación **nunca** se prueba automáticamente en una impresora real: solo manual y supervisada.

## 12. Definition of Done

Una tarea termina cuando:

- [ ] El código compila y pasa lint.
- [ ] Los tests nuevos y existentes pasan.
- [ ] Se probó el caso feliz, error y vacío.
- [ ] No hay secretos ni datos personales en el repo.
- [ ] La documentación afectada está actualizada.
- [ ] Los criterios de aceptación de la historia se cumplen.
- [ ] Se ejecutó un soak corto (1 h) si toca red, polling o WebView.

## 13. Playbooks

### Añadir un widget
1. Añadir la entrada a `specs/widgets.json` (id, tamaños, datos, opciones, estados).
2. Implementar `W[id] = { needs, create(box, ctx) → { update(kind) } }` en `js/widgets/`.
3. Estilos en `css/widgets.css` con el tema.
4. Añadir tests JS con datos completo/parcial/nulo.
5. Documentar en `docs/05-widgets-y-ux.md`.
6. Verificar que el editor lo lista y guarda su configuración.

### Añadir un endpoint
1. Documentarlo en `docs/04-integracion-octoprint.md` (método, path, permiso, payload, respuesta).
2. Añadir método tipado en `OctoPrintClient`.
3. Si se expone al JS, añadirlo a la whitelist del puente.
4. Añadir fixture + contract test (200 y error).

### Añadir un campo de configuración
1. Actualizar `specs/config.schema.json`.
2. Actualizar `AppConfig` y la migración si cambia la versión.
3. UI de ajustes + validación + default.
4. Test de migración y de import/export.

### Añadir un acceso directo a plugin
1. Entrada `{name, url, icon}` en la config.
2. Abrir en `PluginActivity` (no en el dashboard).
3. Nunca inyectar credenciales en la URL.

### Añadir un backend de carga (BatteryGuard)
1. Implementar `ChargeController { fun setPower(on: Boolean): Result<Unit>; fun readState(): ChargeState }` en `features/battery/`.
2. Nunca escribir nodos sysfs sin comprobar antes que el estado de carga cambia de verdad.
3. Añadir tests con batería y reloj simulados: 90→parar, 20→reanudar, fallo→fail-safe ON, temperatura alta→parar.
4. Documentar permisos, limitaciones y hardware necesario en `docs/06-hardware-montaje-y-energia.md`.
5. El token del enchufe va a `SecretStore`; nunca a la URL del log.

## 14. Fase actual y próximas tareas

Fase 0 → 1. Próximas:

1. Auditoría del móvil y de OctoPrint (fichas en `docs/` o issue).
2. Quick win TouchUI + kiosco (no requiere código).
3. Spike de login de UI en WebView y Bed Leveling Wizard.
4. Crear esqueleto Gradle + WebView local + puente mínimo.
5. Implementar `OctoPrintClient` con fixtures y contract tests.

Antes de empezar una tarea, comprueba si ya existe trabajo previo en el repo; no borres cambios del usuario.

## 15. No hagas

- No implementes la UI de todos los plugins.
- No copies código AGPL (TouchUI, Bed Leveling Wizard) en un proyecto MIT.
- No pidas contraseña de OctoPrint ni la guardes.
- No uses la clave API global de OctoPrint.
- No añadas telemetría, publicidad, cuentas ni nube.
- No metas la impresora en movimientos automáticos sin confirmación.
- No cambies el stack ni el alcance sin una decisión documentada (ADR).

## 16. Glosario rápido

| Término | Significado |
|---|---|
| OctoPrint | Servidor REST/SockJS de control de impresora. |
| Application Key | Clave API específica por app, concedida por el usuario. |
| Snapshot | Estado inmutable agregado que consume la UI. |
| Puente | API JS → Kotlin (`PrintDeckNative`). |
| Plantilla | Layout predefinido de widgets. |
| Modo plugin | WebView con la UI real de OctoPrint. |
| Bed Leveling Wizard | Asistente de nivelación manual de la cama. |
