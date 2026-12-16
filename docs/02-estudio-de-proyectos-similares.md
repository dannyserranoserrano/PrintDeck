# 02 – Estudio de proyectos similares

[← Visión](01-vision-y-alcance.md) · [Siguiente: arquitectura →](03-arquitectura.md)

> **Método y límites:** consulta directa de repositorios y documentación oficial el 2026-12-16. La búsqueda web no estaba disponible en el entorno, así que se leyeron README/docs de los repositorios accesibles. Algunos proyectos (OctoScreen, OctoApp) no se pudieron abrir en esta sesión: se describen por su propósito público y se marcan como *pendiente de verificación*. Las licencias deben confirmarse en cada repositorio antes de reutilizar código.

## 1. Referentes directos

### 1.1 PhoneBox (ersinkoc) — MIT

**Qué es:** app Android (Kotlin + WebView) que convierte un móvil viejo en panel de escritorio, más un agente .NET 10 para Windows/Linux/macOS. 164 widgets, 34 plantillas, Android 5+, USB o Wi-Fi emparejado, sin nube. Tiene un **widget de impresora OctoPrint de solo lectura** y un widget *Custom HTML*.

**Arquitectura observada:** el panel son módulos ES en `assets/www`; el agente samples solo lo que está en pantalla; la WebView nunca habla directo con el PC: intercepta `/agent/*` y el puente nativo lo reenvía. Catálogo de widgets en `widgets.json` y plantillas en `templates.json`.

**A favor:**
- Demuestra que WebView + assets locales + puente nativo funciona en Android 5+.
- Sistema de widgets y editor visual ya resuelto, con licencia permisiva.
- Enfoque local/privacy-first, sin cuenta.

**En contra / lecciones:**
- Necesita un PC siempre encendido: para una impresora es un componente extra y un punto de fallo.
- El widget OctoPrint **solo lee**: no puede pausar, cancelar ni nivelar.
- No hay integración nativa con la UI de plugins de OctoPrint.

**Lección para PrintDeck:** reutilizar el patrón (WebView local + puente estrecho + catálogo JSON de widgets) con atribución MIT, pero eliminar el agente intermedio y hablar directo con OctoPrint.

### 1.2 OctoPrint-TouchUI (BillyBlaze)

**Qué es:** plugin de OctoPrint que transforma la UI en una versión táctil/TFT con botones grandes y layout responsive hasta resoluciones pequeñas. Soporta Chrome 30+, Firefox 40+ y navegadores móviles; la configuración es del lado cliente (localStorage/cookie).

**A favor:**
- Funciona con **todos los plugins** porque es la propia UI de OctoPrint.
- Compatible con navegadores muy antiguos: prueba de que se puede hacer UI usable sin frameworks modernos.
- Instalación inmediata.

**En contra / lecciones:**
- No es un dashboard de impresión: sigue siendo la UI de OctoPrint, con navegación y barras laterales.
- Proyecto con mantenimiento irregular y estética envejecida.
- No hay widgets ni modo kiosco propio.

**Lección:** es el *quick win* para validar el móvil y el montaje; también marca el listón de compatibilidad de CSS/JS.

### 1.3 OctoDash (UnchartedBull) — Apache 2.0

**Qué es:** dashboard Electron/Node para pantalla táctil de Raspberry Pi conectada a OctoPrint 1.9+. Orientación horizontal 16:9/16:10/4:3, control de impresión, ficheros, filamento, acciones configurables, iframes para cámara y CSS personalizable.

**A favor:**
- Referencia de UX de dashboard: estados grandes, anillo de progreso, acciones contextuales.
- Personalización de las seis acciones laterales (G-code, reiniciar OctoPrint/Pi, abrir iframe).
- Apache 2.0, fácil de estudiar.

**En contra / lecciones:**
- Corre en Linux/Raspberry Pi, no en Android.
- Pensado para pantalla fija de la Pi: no resuelve el móvil viejo.

**Lección:** copiar el enfoque de "pantalla principal + acciones contextuales + iframe de cámara", adaptado a vertical y a recursos limitados.

### 1.4 OctoScreen

Interfaz táctil en Go para pantallas conectadas a Raspberry Pi que hablan con OctoPrint. *Pendiente de verificación en esta sesión.*

**Lección esperada:** UI ligera y de bajo consumo, con objetivos táctiles grandes y pocos elementos por pantalla. Es el modelo "panel dedicado" que PrintDeck quiere llevar a Android.

### 1.5 OctoApp (crysxd)

Cliente Android para OctoPrint, código abierto. *No se pudo consultar el README en esta sesión; verificar versión, licencia y soporte de plugins.*

**Lección esperada:** referencia del flujo de Application Keys, múltiples instancias, webcam y notificaciones en Android. No está pensado como panel kiosco fijo.

### 1.6 Printoid (propietario)

Cliente Android freemium muy completo para OctoPrint: control, ficheros, cámara, plugins y acceso remoto en la versión de pago.

**Lección:** existe demanda de "todo en uno" y la gente paga por integración con plugins y acceso remoto. PrintDeck no debe intentar sustituirlo, sino especializarse en el caso kiosco/panel.

### 1.7 Mobileraker (Clon1998) — licencia propia no comercial

App Flutter para Klipper/Moonraker: pausa/reanudar/parar, progreso, ejes, heaters, ventiladores, pines, macros G-code, parada de emergencia, webcam, consola, ficheros, múltiples máquinas, notificaciones push con companion. Licencia no comercial.

**Lección:** el listón funcional percibido es alto (webcam + consola + ficheros + macros + multi-máquina). Para PrintDeck, priorizar el panel y la nivelación, y delegar lo demás en la UI embebida de OctoPrint.

### 1.8 KlipperScreen

UI táctil local para Klipper orientada a pantallas de impresora: macros, movimiento de ejes, malla de cama, temperatura, consola. *Verificar estado actual.*

**Lección:** en pantallas de impresora funcionan las tarjetas grandes con acciones frecuentes (precalentar, mover, nivelar) más que un dashboard denso.

### 1.9 Kiosco genérico: Fully Kiosk Browser / Home Assistant

**Qué aportan:** modo kiosco, pantalla siempre encendida, detección de movimiento, MQTT/API, arranque automático, navegación restringida.

**Lección:** el "modo kiosco" es un producto en sí: hay que cuidar wake-lock, brillo, inmersivo, arranque al cargar, reconexión y watchdog. PrintDeck debe integrarlo, no dejarlo al navegador.

## 2. Ecosistema de plugins de OctoPrint

| Plugin | Relevancia | Lección |
|---|---|---|
| **Bed Leveling Wizard** (jneilliii, AGPLv3) | Requisito explícito del usuario. | No expone API propia: es lógica Knockout que lee `/api/settings` + perfil de impresora y envía G-code por `/api/printer/command`. Se puede reimplementar de forma independiente sin copiar código AGPL. |
| **Display Layer Progress** | Añade capa actual/total, altura y tiempo restante. | El panel puede consumir sus datos si expone estado adicional o una API; si no, plugin embebido. |
| **UI Customizer / Themeify** | Personalización de la UI de OctoPrint. | Los usuarios quieren control del layout; PrintDeck lo da por widgets. |
| **Webcam & Timelapse** (integrado) | Stream/snapshot de la cámara. | Usar los ajustes `webcam` de `/api/settings` con fallback manual. |
| **PSU Control / Enclosure** | Encendido y sensores. | Fuera del MVP; candidatos a widgets futuros. |

## 3. Matriz comparativa

| Proyecto | Plataforma | Widgets / panel | UI de plugins | Control impresora | Android viejo | Nivelación guiada | Esfuerzo de adopción |
|---|---|---|---|---|---|---|---|
| PhoneBox | Android + PC | Sí (164) | Custom HTML | Solo lectura | Sí (5+) | No | Bajo si hay PC |
| TouchUI | Web/OctoPrint | No | Sí (toda la UI) | Sí | Probado con Chrome 30+ | Vía plugin | Muy bajo |
| OctoDash | RPi/Linux | Dashboard | Iframe | Sí | N/A | Vía plugin | Medio (hardware) |
| OctoApp | Android | Parcial | Parcial | Sí | Por verificar | No | Bajo |
| Printoid | Android | Parcial | Sí (pago) | Sí | Por verificar | No | Bajo (pago) |
| Mobileraker | Android/iOS | Tarjetas | N/A (Klipper) | Sí | Moderno | Malla Klipper | Bajo |
| **PrintDeck** | Android | **Sí, configurable** | **Sí (UI real)** | **Sí** | **Objetivo 7+** | **Sí, nativa** | **Medio (desarrollo)** |

## 4. Conclusiones (qué copiar y qué evitar)

1. **WebView local + puente nativo es válido** en móviles viejos (evidencia PhoneBox). Mantener el puente estrecho y sin secretos en JS.
2. **La UI de plugins es un campo minado**: no reimplementar todos los plugins. Un modo que abra la UI real autenticada cubre el 90 % de los casos.
3. **El Bed Leveling Wizard es reimplementable** porque usa la API estándar; hacerlo nativo aporta valor real (botones grandes, sin sidebar).
4. **El kiosco no es trivial**: wake-lock, brillo, arranque, reconexión y watchdog son requisitos, no extras.
5. **Los usuarios esperan webcam, ficheros y consola**: al menos webcam y ficheros en el MVP; consola en fase 2.
6. **Menos es más en una pantalla de 5"**: 4–6 tarjetas visibles, no 12.
7. **Sin nube ni cuentas**: es un diferenciador y simplifica seguridad y mantenimiento.
8. **Evitar código AGPL** (TouchUI/Bed Leveling Wizard) salvo que el proyecto asuma AGPLv3; reimplementar comportamiento estándar es limpio.

## 5. Fuentes consultadas

- https://github.com/ersinkoc/phonebox (README, docs/OCTOPRINT.md, docs/DEVELOPMENT.md)
- https://github.com/BillyBlaze/OctoPrint-TouchUI (README)
- https://github.com/UnchartedBull/OctoDash (README)
- https://github.com/Clon1998/mobileraker (README)
- https://plugins.octoprint.org/plugins/bedlevelingwizard/
- https://github.com/jneilliii/OctoPrint-BedLevelingWizard (código: `__init__.py`, `BedLevelingWizard.js`)
- https://github.com/OctoScreen/OctoScreen, https://github.com/crysxd/OctoApp-Android (referenciados; no accesibles en esta sesión)
