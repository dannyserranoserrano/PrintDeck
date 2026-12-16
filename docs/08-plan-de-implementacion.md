# 08 – Plan de implementación

[← Viabilidad](07-viabilidad.md) · [Siguiente: pruebas y calidad →](09-pruebas-y-calidad.md)

## 1. Estrategia

Desarrollo por fases con **gates**: no se pasa a la siguiente sin cumplir los criterios de aceptación. La fase 0 valida el hardware y las dos incógnitas técnicas (WebView y plugins) antes de invertir en código. Cada fase produce algo usable.

```mermaid
flowchart LR
  F0["Fase 0<br/>Descubrimiento<br/>1–2 días"] --> G0{Go?}
  G0 -->|Sí| F1["Fase 1<br/>MVP panel<br/>~50 h"]
  G0 -->|No| B["Quick win<br/>TouchUI + kiosco"]
  F1 --> G1{MVP aceptado?}
  G1 -->|Sí| F2["Fase 2<br/>Widgets avanzados<br/>~40 h"]
  F2 --> F3["Fase 3<br/>Hardening<br/>~20 h"]
  F3 --> R["Release v1.0"]
  R --> F4["Fase 4<br/>Extras"]
```

Estimación total: **90–140 h** (≈ 6–9 semanas a 15 h/semana, o 3–4 semanas a tiempo completo). Con un agente de código, el calendario se acorta, pero la validación humana en dispositivo real no.

## 2. Fase 0 – Descubrimiento (1–2 días)

**Objetivo:** eliminar las incógnitas antes de escribir la app.

| Tarea | Salida |
|---|---|
| Auditoría del móvil (Android, WebView, RAM, batería, pantalla) | Ficha del dispositivo + go/no-go |
| Auditoría de OctoPrint (versión, plugins, permisos, webcam, red) | Ficha del servidor |
| Quick win: instalar TouchUI, abrir en kiosco, montaje provisional | Experiencia real de uso 1 h |
| Spike: abrir la UI de OctoPrint con sesión en WebView y navegar al Bed Leveling Wizard | ¿Es embebible? Capturas |
| Spike: calcular puntos y enviar una secuencia en seco a la impresora (sin movimiento, solo validar API) | Log de comandos y respuestas |
| Medir: brillo, ángulo, alcance, Wi-Fi en el sitio | Fotos y notas |

**Gate G0:** WebView utilizable, OctoPrint accesible, login de UI factible (o fallback claro), móvil estable 1 h.

## 3. Fase 1 – MVP del panel (~50 h)

**Objetivo:** una app que se pueda usar a diario para monitorizar y controlar.

| Entregable | Detalle |
|---|---|
| Esqueleto Android | Gradle, minSdk 21, target 35, WebViewAssetLoader, tema, navegación |
| Puente nativo | `request`, `getBootstrap`, `log`; whitelist de operaciones |
| Cliente OctoPrint | OkHttp, modelos, errores tipados, timeouts, `X-Api-Key` |
| Configuración | Perfiles, clave cifrada, onboarding URL + test + guardar |
| Estado | `StateStore`, polling 2/5 s, backoff, pausa con pantalla apagada |
| Dashboard base | Rejilla 4×6, render de widgets Must: estado, progreso/ETA, temperaturas, controles |
| Control | Pausa/reanudar/cancelar con confirmación y feedback |
| Cámara | Snapshot 1 fps vía puente (data URL) |
| Modo plugins | WebView autenticada con login manual, botón volver |
| Kiosco básico | Keep screen on, inmersivo, orientación, brillo |
| Calidad | Tests unitarios del cliente/parseo/backoff; contract tests con fixtures; README de build |

**Gate G1:** criterios 1–3 y 6–8 de [01 – Visión §7](01-vision-y-alcance.md#7-criterios-de-éxito), en al menos un dispositivo real.

## 4. Fase 2 – Widgets avanzados (~40 h)

| Entregable | Detalle |
|---|---|
| Bed Leveling Wizard nativo | Cálculo de puntos, settings del plugin, secuencia G-code, salvaguardas, E-stop |
| Editor de layout | Añadir/quitar/mover/redimensionar widgets, páginas, persistencia |
| Widgets Should/Could | Ficheros (listar/seleccionar/iniciar), gráfica térmica, trabajo, consola G-code, acciones rápidas, conexión |
| Application Keys | Flujo completo probe → request → auth dialog → polling → clave |
| Perfiles múltiples | Cambio de impresora y de cámara |
| Export/import | JSON sin secretos + migraciones |
| BatteryGuard | Monitorización, histéresis 90/20 configurable, backend enchufe inteligente, avisos y fail-safe |
| Modo noche | Horario, atenuación, brillo |
| i18n | Español e inglés |

**Gate G2:** nivelación verificada en seco y con impresora real; editor usable; flujo de app keys probado.

## 5. Fase 3 – Hardening y release (~20 h)

| Entregable | Detalle |
|---|---|
| Soak test | 72 h con impresión larga o simulada, Wi-Fi inestable |
| Matriz de dispositivos | Mínimo 3 combinaciones Android/WebView |
| Seguridad | Revisión de logs, backups, componentes exportados, CSP, puente |
| Rendimiento | Medir arranque, RSS, CPU, tráfico; ajustar |
| Accesibilidad | Contraste, tamaños, escala de fuente |
| Documentación | README de usuario, troubleshooting, changelog |
| Release | APK firmada, tag, notas, hash |

**Gate G3:** todos los criterios de éxito del doc 01 + 72 h sin crash + revisión de seguridad.

## 6. Fase 4 – Extras (backlog)

- SockJS/WebSocket en lugar de polling.
- Plugin `octoprint_printdeck` con manifiesto de capacidades y datos enriquecidos.
- Widgets de PSU Control / Enclosure / SpoolManager / Display Layer Progress.
- Notificaciones locales al terminar/fallar.
- MQTT / Home Assistant.
- Multi-impresora simultánea.
- Actualización in-app por LAN.
- Soporte tablet/horizontal pulido.
- Diseño de soporte imprimible (STL/OpenSCAD) en `hardware/`.

## 7. Hitos y criterios de aceptación

| Hito | Fecha relativa | Criterio |
|---|---|---|
| M0 – Ficha del móvil y decisión | Día 2 | Go/no-go documentado |
| M1 – Panel monitor | Semana 2 | Estado, temps, cámara y control en dispositivo real |
| M2 – MVP | Semana 4 | Onboarding + kiosco + plugins + reconexión |
| M3 – Nivelación | Semana 6 | 8 puntos correctos + E-stop + confirmaciones |
| M4 – Editor | Semana 7 | Layout configurable y persistente |
| M5 – Release 1.0 | Semana 9 | 72 h soak + seguridad + APK firmada |

## 8. Backlog priorizado (MoSCoW)

**Must:** RF-01, 02, 03, 04, 06, 09, 10, 11, 13, 16.
**Should:** RF-05, 07, 12, 14, 17, 18.
**Could:** RF-08, 15, 19, 20.
**Won't (v1):** slicing, subida de ficheros, nube, iOS, PSU/GPIO, MQTT/HA.

Historias detalladas en [`specs/backlog.csv`](../specs/backlog.csv).

## 9. Estructura de repositorio prevista

```
PrintDeck/
├── android/                    # proyecto Gradle
│   ├── app/
│   │   ├── src/main/java/com/printdeck/app/...
│   │   ├── src/main/assets/www/  # dashboard HTML/CSS/JS
│   │   └── src/main/res/
│   └── build.gradle.kts
├── docs/
├── specs/
│   ├── widgets.json
│   ├── config.schema.json
│   ├── backlog.csv
│   └── fixtures/
├── hardware/                   # (fase 4) soporte imprimible
├── tools/                      # scripts de demo/test
├── AGENTS.md
└── README.md
```

## 10. Comandos de build/test previstos

```bash
# Build debug
cd android && ./gradlew assembleDebug

# Tests unitarios
./gradlew testDebugUnitTest

# Lint
./gradlew lintDebug

# Instalar en dispositivo conectado
adb install -r app/build/outputs/apk/debug/app-debug.apk

# Web dashboard (una vez exista)
cd android/app/src/main/assets/www && npm ci && npm run build
```

## 11. Definition of Done (por historia)

- [ ] Código implementado y revisado.
- [ ] Tests unitarios/contract existentes y en verde.
- [ ] Probado en emulador API 21 y en un dispositivo real (al menos manual).
- [ ] Sin secretos en logs ni en `git status`.
- [ ] Estados de error y vacío implementados.
- [ ] Documentación de usuario/agente actualizada.
- [ ] Criterios de aceptación de la historia verificados.
- [ ] Sin regresiones en el soak corto (1 h).

## 12. Equipo y roles

| Rol | Quién | Responsabilidad |
|---|---|---|
| Product owner | Usuario | Prioriza, valida en la impresora real |
| Desarrollo | 1 dev + agente de código | Implementación, tests |
| QA / seguridad | Revisión del dev | Matriz de dispositivos, revisión de logs |
| Administrador OctoPrint | Usuario | Clave de aplicación, permisos, plugins |

## 13. Próximas 5 tareas

1. Auditar el móvil real y rellenar la ficha del dispositivo (fase 0).
2. Instalar TouchUI y usarlo 1 h en el montaje provisional.
3. Spike de WebView con login de OctoPrint + Bed Leveling Wizard.
4. Crear el esqueleto Gradle con WebView local y puente mínimo.
5. Implementar `OctoPrintClient` + fixtures + tests de contrato.
