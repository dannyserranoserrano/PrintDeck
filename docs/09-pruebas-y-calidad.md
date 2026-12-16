# 09 – Pruebas y calidad

[← Plan](08-plan-de-implementacion.md) · [Siguiente: operación →](10-operacion-y-mantenimiento.md)

## 1. Pirámide de pruebas

```
        ┌──────────────────────────┐
        │ Manual en impresora real │  pocas, críticas
        ├──────────────────────────┤
        │ UI (Playwright + device) │
        ├──────────────────────────┤
        │ Contrato (MockWebServer) │
        ├──────────────────────────┤
        │ Unitarios (Kotlin + JS)  │  muchas, rápidas
        └──────────────────────────┘
```

Objetivo: **60 % unitarios, 25 % contrato, 10 % UI, 5 % manual**.

## 2. Pruebas unitarias

### 2.1 Kotlin

| Área | Casos |
|---|---|
| `BedLevelingController` | Puntos por defecto (A/B/C/D), `custom_box`, puntos personalizados, secuencia de 8 pasos, speeds mm/min, último paso = Finish, stop no envía más G-code |
| `PollScheduler` | 2 s imprimiendo, 5 s idle, 30 s background, pausa con pantalla apagada, backoff 2→30 s con jitter, reset tras éxito |
| `StateStore` | Reducción de job+printer, stale tras fallo, transición online→degraded→unreachable, no borrar último dato |
| `OctoPrintClient` | Normalización de URL, timeouts, mapeo 401/403/409/500, parseo de errores, user-agent |
| `ConfigRepository` | Guardar/cargar, migraciones v1→v2, import/export sin claves, reset |
| `SecretStore` | Cifrado/descifrado (API 23+), clave no legible en claro, rotación |
| `SanitizedLogger` | Redacta `X-Api-Key`, `apikey=`, cookies, `Authorization` |
| `UrlPolicy` | Rechaza esquemas no http(s), paths con `..`, hosts vacíos, puertos inválidos |
| `BridgePolicy` | Whitelist de operaciones, rechazo de path fuera de `/api/`, tamaño máximo de payload |

### 2.2 JavaScript

| Área | Casos |
|---|---|
| Registro de widgets | `needs`, `create`, `update` con datos completos/parciales/nulos |
| Formateadores | Tiempo restante, ETA, porcentaje, temperatura, filamento, estado normalizado |
| Render seguro | Nombre de fichero con `<script>` se muestra como texto |
| Layout | Span 4×2 encaja, solapamientos rechazados, reflow horizontal |
| i18n | Claves presentes en es/en, placeholders preservados |

Herramientas: JUnit 5 + Truth/MockK; Vitest o Node test runner para JS.

## 3. Pruebas de contrato

MockWebServer con los fixtures de [`specs/fixtures/`](../specs/fixtures/).

| Caso | Respuesta esperada |
|---|---|
| `GET /api/version` 200 | `serverVersion` guardado |
| `GET /api/job` 200 imprimiendo | `state=Printing`, completion, ETA |
| `GET /api/job` 200 idle | sin fichero, sin crash |
| `GET /api/printer` 200 | temperaturas tool0/bed/chamber, flags |
| `GET /api/printer` 409 | `printerConnected=false`, no error de red |
| `GET /api/settings` 200 | settings del plugin Bed Leveling Wizard parseados |
| `GET /api/printerprofiles` 200 | volumen y `custom_box` |
| 401 / 403 | `AuthError`, sin reintento automático |
| 500 | `ServerError`, backoff |
| HTML en lugar de JSON | `WrongServer` |
| Timeout / conexión rechazada | `Unreachable` |
| JSON malformado | `ParseError` + log sanitizado |

Los fixtures se tratan como contratos: si OctoPrint cambia un campo, el test debe fallar y decidir si se adapta o se degrada.

## 4. Pruebas de UI web

Con Playwright en Chromium (no equivale a la WebView vieja, pero detecta regresiones):

- Tamaños: 360×640, 480×800, 720×1280, 800×480 (horizontal).
- Estados: online imprimiendo, pausada, offline, auth error, sin impresora, sin datos.
- Widgets: cada uno con datos completos/parciales/nulos.
- Navegación: páginas, editor, ajustes, confirmaciones.
- Accesibilidad: axe-core (contraste, roles, labels), navegación por teclado.
- Visual regression: snapshots por widget y estado.

**Compatibilidad JS antigua:** el bundle se compila a ES5/ES2015 y se pasa `eslint-plugin-es5` (prohíbe `let`, arrow functions, `async`, etc. según el target) para no romper WebView antiguas. En el dispositivo real se prueba a mano.

## 5. Pruebas Android

- **Robolectric** para lógica de Activities/Fragments y bridge (rápido, API 21 configurable).
- **Espresso** para navegación, ajustes y WebView (limitado: la WebView necesita contenido local).
- **Emuladores:** API 21, 23, 29, 34. Advertencia: la WebView del emulador no refleja la del móvil real.
- **Dispositivo real mínimo:** uno viejo (Android 7–9) y uno moderno (12+). Ideal: 3 dispositivos.

Casos manuales de app:
- Instalación limpia, onboarding completo, rotación, muerte del proceso y recuperación, cambio de perfil, import/export, modo kiosco, pantalla apagada/encendida, caída de Wi-Fi, cambio de red, teclado en login de plugins, botón atrás en plugin.

## 6. OctoPrint de pruebas

### 6.1 Instancia

```bash
docker run -d -p 5000:5000 --name octoprint-test octoprint/octoprint
```

- Crear usuario administrador en el asistente.
- Instalar el plugin Bed Leveling Wizard desde el Plugin Manager.
- Activar la **impresora virtual**: Settings → Connection → Virtual printer (o `VIRTUAL`).
- Crear una cámara de prueba (stream MJPEG) opcional.
- Versiones a probar: 1.9.x, 1.10.x y 2.x (si hay imágenes disponibles).

### 6.2 Estados a reproducir

| Estado | Cómo |
|---|---|
| Operational | Impresora virtual conectada |
| Printing | Enviar un G-code largo o usar el virtual printer |
| Paused | Pausar durante la impresión |
| Error | Desconectar durante impresión / forzar error |
| 409 | No conectar la impresora |
| Auth | Clave incorrecta |
| Offline | Parar el contenedor |

## 7. Pruebas con impresora real

**Solo con supervisión y la mano en el interruptor.**

1. **En seco:** cama vacía, sin filamento, boquilla limpia y a 10 mm. Verificar puntos calculados dentro del volumen; enviar Start y comprobar movimientos uno a uno; Stop en el paso 2.
2. **Nivelación supervisada:** papel bajo la boquilla, confirmar los 8 puntos, terminar con home X/Y.
3. **Control:** pausar/reanudar/cancelar una impresión de prueba; restart tras pausa.
4. **Corte de red:** apagar Wi-Fi del router 30 s; la app debe reconectar y no perder la impresión.
5. **Corte de corriente:** la app no debe enviar comandos a ciegas al volver; reconectar manualmente.
6. **Temperatura:** precalentar y comprobar que la lectura coincide con la del panel de la impresora.
7. **Soak:** impresión de 3–6 h con la app delante, sin fugas de memoria.

## 8. Rendimiento

| Métrica | Método | Presupuesto |
|---|---|---|
| Arranque en frío | `adb shell am start -W` | < 3 s |
| Memoria | `adb shell dumpsys meminfo <pkg>` | < 150 MB RSS |
| CPU idle | `adb shell top -n 1` | < 5 % |
| Tráfico | OkHttp metrics o tcpdump | < 5 KB/s activo |
| Jank | `dumpsys gfxinfo` | < 5 % frames perdidos |
| Estabilidad | 72 h + monkey controlado | 0 crashes |

## 9. Seguridad

- [ ] `grep` de la clave API en `logcat`, ficheros de la app, backups y exportaciones → 0 resultados.
- [ ] `android:allowBackup="false"` y `fullBackupContent` correctos.
- [ ] `aapt dump xmltree`/`apkanalyzer` revisa componentes exportados.
- [ ] Release `debuggable=false`, `minifyEnabled=true` (si no rompe serialización), sin logs verbose.
- [ ] WebView de plugins sin `addJavascriptInterface`.
- [ ] Navegación del dashboard restringida a `appassets`.
- [ ] Path traversal en el puente (`/api/../../etc`) rechazado.
- [ ] CSP presente y sin `unsafe-eval`.
- [ ] Dependencias sin vulnerabilidades conocidas (`./gradlew dependencyCheckAnalyze` o similar).
- [ ] Sin dominios de terceros en el código (`grep http`).
- [ ] Certificado autofirmado: no se acepta por defecto.

## 10. Matriz de dispositivos

| Dispositivo | Android | WebView | Papel |
|---|---|---|---|
| Móvil viejo real (objetivo) | 7–9 | 60–100 | Dispositivo principal |
| Emulador API 21 | 5.0 | antigua | Compatibilidad mínima |
| Emulador API 23 | 6.0 | media | Permisos/cifrado |
| Emulador API 29 | 10 | moderna | Kiosco/SAF |
| Móvil moderno | 12+ | moderna | Referencia |

Sin dispositivo real viejo, el proyecto queda en "probado en emulador": no es suficiente para el release.

## 11. Accesibilidad

- TalkBack: recorrido completo del panel y ajustes.
- Contraste axe-core AA.
- Escala de fuente 1.3 sin cortes.
- Objetivos táctiles ≥ 48 dp.
- Estados no solo por color.

## 12. Severidad de bugs y gates

| Severidad | Ejemplo | Gate |
|---|---|---|
| S0 | Secreto en log, crash al arrancar, comando peligroso sin confirmación | Bloquea release |
| S1 | No reconecta, control no funciona, nivelación con coordenadas incorrectas | Bloquea release |
| S2 | Widget no muestra un dato, cámara lenta, layout raro | Se documenta, puede esperar |
| S3 | Cosmético | Backlog |

**CI obligatorio en cada PR:** `assembleDebug`, `lintDebug`, `testDebugUnitTest`, contract tests. La matriz manual y el soak son gates de release.

## 13. Checklist de aceptación del MVP

- [ ] Onboarding en < 5 min.
- [ ] Estado, progreso, ETA, temperaturas y cámara correctos.
- [ ] Pausa, reanudar y cancelar verificados.
- [ ] Bed Leveling Wizard: 8 puntos correctos + Stop + E-stop.
- [ ] UI de un plugin abierta y cerrada correctamente.
- [ ] Reconexión tras caída de Wi-Fi.
- [ ] 72 h sin crash.
- [ ] Sin secretos en logs.
- [ ] Funciona en 3 dispositivos/versiones.
- [ ] APK < 10 MB y RSS < 150 MB.
