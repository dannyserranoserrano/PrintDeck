# PrintDeck

**Monitor y panel de control táctil para OctoPrint en un móvil Android antiguo montado junto a una impresora 3D.**

> **Estado:** MVP funcional en pruebas: APK nativa instalada en el móvil y conectada a OctoPrint (2026-12-16). Pendiente: verificación con impresora real, BatteryGuard con enchufe y endurecimiento.
> **Nombre:** "PrintDeck" es provisional; hay que comprobar marca y dominio antes de publicar.
> **Licencia propuesta:** MIT para el código propio; las dependencias y los fragmentos reutilizados conservan su licencia.

---

## 1. El problema

Un móvil Android viejo puede convertirse en la pantalla dedicada de una impresora 3D, pero:

- La interfaz web de OctoPrint está pensada para escritorio y en una pantalla de 4–6" queda apretada.
- El **Bed Leveling Wizard** y otros plugins viven en una barra lateral que es difícil de usar con dedos y en kiosco.
- Las apps existentes (OctoApp, Printoid, PhoneBox…) no ofrecen a la vez un panel de widgets personalizable, control real de la impresora y acceso a la UI de cualquier plugin.
- Un kiosco con navegador genérico no da un dashboard de impresión ni un modo noche/kiosco fiable.

## 2. La solución propuesta

**PrintDeck**: una app Android ligera (Kotlin + WebView + dashboard local en HTML/CSS/JS) que habla **directamente** con OctoPrint por su API REST, sin PC intermediario, y que ofrece:

- **Panel de widgets** configurable: estado, progreso, ETA, temperaturas, gráfica térmica, cámara, controles, ficheros, consola G-code.
- **Nivelación de cama** integrada, reproduciendo el comportamiento del plugin Bed Leveling Wizard con la API estándar de OctoPrint.
- **Páginas de plugins**: un modo que abre la UI real de OctoPrint (incluidos todos los plugins) con sesión autenticada.
- **Configuración** desde la propia app: servidor, clave de aplicación, perfil de impresora, layout de widgets, cámara, kiosco, tema y modo noche.
- **Modo kiosco** para un móvil enchufado permanentemente: pantalla siempre encendida, inmersivo, arranque al recibir corriente y reconexión automática.

## 3. Arquitectura en una imagen

```mermaid
flowchart LR
  subgraph Phone["Móvil Android viejo (PrintDeck)"]
    UI["Dashboard WebView<br/>HTML/CSS/JS local"] -->|"puente JS (API estrecha)"| Shell["Shell Kotlin"]
    Shell --> Net["OkHttp<br/>cliente OctoPrint"]
    Shell --> Store["Config + estado<br/>SharedPreferences/Keystore"]
    Plugin["WebView de plugins<br/>UI real de OctoPrint"] -->|"cookies de sesión"| OP
  end
  Net -->|"HTTP/HTTPS en LAN + X-Api-Key"| OP["OctoPrint<br/>(OctoPi / Raspberry Pi)"]
  OP --> Printer["Impresora 3D<br/>USB / serie"]
  Cam["Webcam de OctoPrint"] -.->|"snapshot/MJPEG"| UI
```

**Sin nube, sin cuenta propia, sin agente en un PC.** Todo el estado sensible (clave API) se queda en el móvil.

## 4. Decisión recomendada (resumen)

| Opción | Veredicto |
|---|---|
| **TouchUI + navegador kiosco** | Úsalo ya como *quick win* para validar el móvil y el montaje. |
| **PrintDeck (este proyecto)** | Solución definitiva si quieres panel de widgets, nivelación y control desde una sola app. |
| PhoneBox tal cual | Válido para estado de solo lectura, pero depende de un agente en PC y no controla la impresora. |
| OctoApp / Printoid | Buenos clientes, pero no son un panel kiosco personalizable ni integran Bed Leveling Wizard. |

Detalle y puntuaciones en [docs/07-viabilidad.md](docs/07-viabilidad.md).

## 5. Documentación

| Documento | Para qué sirve |
|---|---|
| [01 – Visión y alcance](docs/01-vision-y-alcance.md) | Requisitos, objetivos, no-objetivos y criterios de éxito. |
| [02 – Proyectos similares](docs/02-estudio-de-proyectos-similares.md) | Estudio comparado: PhoneBox, TouchUI, OctoDash, OctoApp, Printoid, Mobileraker… |
| [03 – Arquitectura](docs/03-arquitectura.md) | Vistas C4, componentes, flujos, seguridad y rendimiento. |
| [04 – Integración con OctoPrint](docs/04-integracion-octoprint.md) | Endpoints, modelos de datos, autenticación, push y Bed Leveling Wizard. |
| [05 – Widgets y UX](docs/05-widgets-y-ux.md) | Catálogo de widgets, layouts, navegación, estados y flujos. |
| [06 – Hardware, montaje y energía](docs/06-hardware-montaje-y-energia.md) | Requisitos del móvil, soporte, alimentación, batería y calor. |
| [07 – Viabilidad](docs/07-viabilidad.md) | Alternativas, matriz de decisión, riesgos, go/no-go y esfuerzo. |
| [08 – Plan de implementación](docs/08-plan-de-implementacion.md) | Fases, hitos, backlog, criterios de aceptación y calendario. |
| [09 – Pruebas y calidad](docs/09-pruebas-y-calidad.md) | Estrategia de test, matriz de dispositivos, OctoPrint de pruebas. |
| [10 – Operación y mantenimiento](docs/10-operacion-y-mantenimiento.md) | Instalación, kiosco, backups, batería y resolución de problemas. |
| [AGENTS.md](AGENTS.md) | Contexto, reglas y convenciones para agentes de código. |
| [specs/](specs/) | Catálogo de widgets, esquema de configuración, backlog y fixtures de API. |
| [docs/adr/](docs/adr/) | Decisiones de arquitectura registradas. |

## 6. Alcance del MVP en una frase

Conectar el móvil a OctoPrint, ver el estado completo de la impresión, controlar pausa/reanudar/cancelar, ver cámara y temperaturas, nivelar la cama guiado, y abrir la UI de OctoPrint para el resto de plugins, todo configurable desde el propio móvil y estable durante 72 h seguidas.

## 7. Próximos pasos

1. Comprobar el móvil concreto: versión de Android, versión de WebView, RAM y batería extraíble.
2. Quick win de 1–2 días: TouchUI + navegador kiosco, montaje provisional, medir usabilidad real.
3. Decidir go/no-go con los criterios de [docs/07-viabilidad.md](docs/07-viabilidad.md).
4. Arrancar la fase 1 según [docs/08-plan-de-implementacion.md](docs/08-plan-de-implementacion.md).

## 8. Descargo

Este proyecto no está afiliado a OctoPrint. "OctoPrint" es una marca registrada de sus titulares; se usa aquí solo para describir compatibilidad. La nivelación de cama mueve la impresora: úsala con supervisión y con la impresora en buen estado.
