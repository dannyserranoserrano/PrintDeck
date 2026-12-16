# 01 – Visión y alcance

[← README](../README.md) · [Siguiente: proyectos similares →](02-estudio-de-proyectos-similares.md)

## 1. Contexto

Impresora 3D controlada por **OctoPrint** (habitualmente en una Raspberry Pi con OctoPi) y un **móvil Android antiguo** que se quiere dedicar como pantalla táctil fija junto a la impresora. El usuario no quiere solo mirar: quiere **configurar**, **controlar** y usar **plugins** como el **Bed Leveling Wizard**.

## 2. Objetivos

| ID | Objetivo |
|---|---|
| G1 | Convertir un móvil Android viejo en un monitor fiable y siempre encendido de OctoPrint. |
| G2 | Ver de un vistazo estado, progreso, tiempo restante, temperaturas, fichero y cámara. |
| G3 | Controlar la impresión (pausa, reanudar, cancelar) y la conexión de la impresora con seguridad. |
| G4 | Guiar la nivelación de cama usando los mismos datos y movimientos que el plugin Bed Leveling Wizard. |
| G5 | Dar acceso a la UI real de OctoPrint y de sus plugins instalados cuando haga falta algo fuera del panel. |
| G6 | Configurarlo todo desde el propio móvil, sin PC, sin root y sin nube. |
| G7 | Cuidar la batería del móvil conectado 24/7: evitar estancias prolongadas al 100 %, avisar de temperatura o salud, y mantener la carga entre umbrales configurables. |

## 3. No-objetivos (MVP)

- Slicing, previsualización G-code 3D o subida de archivos a OctoPrint.
- Notificaciones push remotas fuera de la red local.
- Control de más de una impresora a la vez (el modelo de datos admite varios perfiles, la UI del MVP muestra uno activo).
- Cámara propia del móvil como cámara de impresión.
- iOS, Wear OS o Android TV.
- Control de PSU/GPIO, MQTT, Home Assistant o integración con enchufes inteligentes.
- Sustituir la configuración completa de OctoPrint: para eso se abre la UI embebida.

## 4. Usuarios y escenarios

**Persona principal:** Maker con una impresora y un móvil viejo, cómodo con OctoPrint, que quiere una pantalla fija sin comprar un panel táctil para la Pi.

| Escenario | Flujo |
|---|---|
| U1 – Consultar impresión | Enciendo la impresora → el móvil muestra estado, % , ETA, temps y cámara sin tocar nada. |
| U2 – Pausar / cancelar | Tocas Pausa → confirmación breve → estado cambia en < 2 s. Cancelar exige confirmación larga. |
| U3 – Nivelar cama | Página Nivelación → revisar puntos → Start → ajustar tornillo → Next × 8 → Finish (home X/Y). |
| U4 – Usar un plugin | Modo OctoPrint → login una vez → pestaña del plugin (p. ej. Bed Leveling Wizard) a pantalla completa. |
| U5 – Cambiar de impresora | Ajustes → perfil → Test → Activar. |
| U6 – Cambiar el layout | Ajustes → Panel → arrastrar widget → Guardar. |
| U7 – Caída de red | La pantalla muestra "Sin conexión", último estado conocido y reintenta solo. |
| U8 – Noche | Baja el brillo automáticamente; un toque lo sube temporalmente. |

## 5. Requisitos funcionales

| ID | Requisito | Prioridad |
|---|---|---|
| RF-01 | Onboarding: URL del servidor, clave API o Application Key, prueba de conexión y guardado. | Must |
| RF-02 | Estado de impresión: conectada/offline, idle, imprimiendo, pausada, cancelando, error, terminada. | Must |
| RF-03 | Progreso, tiempo transcurrido, tiempo restante y hora estimada de fin, con cuenta atrás local. | Must |
| RF-04 | Temperaturas de boquilla(s), cama y cámara (si existe) con actual/objetivo. | Must |
| RF-05 | Cámara: snapshot periódico o stream MJPEG, configurable y con espejo/rotación. | Should |
| RF-06 | Controles: pausa/reanudar, cancelar con confirmación, restart cuando esté pausada. | Must |
| RF-07 | Ficheros: listar, seleccionar e iniciar impresión; borrar fuera del MVP. | Should |
| RF-08 | Consola G-code con historial y comandos rápidos predefinidos. | Could |
| RF-09 | Nivelación de cama guiada (8 puntos por defecto o puntos personalizados), con Start/Next/Finish/Stop y E-stop. | Must |
| RF-10 | Panel de widgets: añadir, quitar, mover, redimensionar y configurar; varias páginas. | Must |
| RF-11 | Modo OctoPrint: abrir la UI real autenticada y volver al panel. | Must |
| RF-12 | Perfiles de conexión (nombre, host, puerto, esquema, clave, cámara). | Should |
| RF-13 | Kiosco: pantalla siempre encendida, inmersivo, orientación fija, arranque al cargar. | Must |
| RF-14 | Brillo, modo noche por horario y tema oscuro/claro. | Should |
| RF-15 | Exportar/importar configuración (sin claves) en JSON. | Could |
| RF-16 | Reconexión automática con backoff y último estado conocido. | Must |
| RF-17 | Diagnóstico: log en pantalla, versión de OctoPrint/WebView y exportar log sin secretos. | Should |
| RF-18 | Conectar/desconectar la impresora desde el panel. | Should |
| RF-19 | Precalentar y mover ejes con controles seguros. | Could |
| RF-20 | Alerta local (sonido/vibración) al terminar o fallar una impresión. | Could |
| RF-21 | Cuidado de batería: leer nivel, temperatura y salud; mantener la carga entre umbrales configurables (por defecto 90 % stop / 20 % reanudar) mediante enchufe inteligente, root o solo monitorización; fail-safe y avisos. | Must |

## 6. Requisitos no funcionales

| ID | Requisito | Criterio medible |
|---|---|---|
| RNF-01 | Rendimiento en móvil viejo | Arranque en frío < 3 s; RSS < 150 MB; CPU en reposo < 5 %; UI a 30 fps mínimos. |
| RNF-02 | Compatibilidad | minSdk 21; soporte completo con WebView ≥ 60; probado en Android 7, 9 y 12+. |
| RNF-03 | Seguridad | La clave API nunca llega al JS, a logs ni a backups; sin tráfico saliente salvo OctoPrint/cámara. |
| RNF-04 | Fiabilidad | 72 h sin crash; reconexión < 30 s tras caída de Wi-Fi; sin pérdida de configuración. |
| RNF-05 | Usabilidad | Configuración inicial < 5 min; objetivos táctiles ≥ 48 dp; legible a 50 cm. |
| RNF-06 | Mantenibilidad | Módulos separados, tests unitarios, documentación en el repo, sin frameworks pesados. |
| RNF-07 | Privacidad | Sin telemetría, sin cuentas, sin nube; todo local. |
| RNF-08 | Tamaño | APK < 10 MB. |
| RNF-09 | Accesibilidad | Contraste AA, textos escalables, no depender solo del color. |
| RNF-10 | i18n | Español e inglés desde el inicio; cadenas en recursos. |

## 7. Criterios de éxito

El MVP se considera válido si:

1. Se configura desde cero en menos de 5 minutos con una URL y una API key.
2. Muestra estado y temperaturas con ≤ 2 s de retraso en LAN.
3. Pausa, reanuda y cancela correctamente (verificado con impresora virtual y real).
4. El Bed Leveling Wizard nativo recorre los 8 puntos con las mismas coordenadas y G-code que el plugin (verificado en seco y con impresora real).
5. La UI de un plugin cualquiera se abre autenticada y se puede volver al panel.
6. Aguanta 72 h encendido con Wi-Fi inestable simulada.
7. No aparece la clave API en `logcat` ni en ficheros exportados.
8. Funciona en al menos 3 combinaciones Android/WebView distintas, incluida una de gama baja.

## 8. Supuestos y restricciones

- OctoPrint 1.9.0 o superior (incluido 2.x), en la misma red local que el móvil. 1.8 es *best effort*.
- El usuario tiene permisos de administrador en OctoPrint para generar una clave de aplicación.
- El móvil tiene Wi-Fi 2.4 GHz estable; no se exige Bluetooth, GPS ni Google Play Services.
- La impresora y el móvil están en la misma LAN; no se soporta acceso remoto en el MVP.
- No se requiere root, ni modificaciones de firmware del móvil.
- El móvil se alimenta permanentemente: hay que tratar el riesgo de batería (doc 06).

## 9. Glosario

| Término | Significado |
|---|---|
| OctoPrint | Servidor de control de impresoras 3D; expone API REST y SockJS. |
| OctoPi | Imagen de Raspberry Pi con OctoPrint preinstalado. |
| API key / Application key | Credencial de OctoPrint; la de aplicación se genera con consentimiento del usuario. |
| Bed Leveling Wizard | Plugin de jneilliii que guía la nivelación manual de la cama. |
| Widget | Tarjeta del panel con datos y/o acciones. |
| Puente (bridge) | API JavaScript ↔ Kotlin expuesta por la WebView local. |
| Kiosco | Modo de pantalla completa fija, sin salir a la home, pensado para uso continuo. |
| SockJS | Transporte de actualizaciones en tiempo real de OctoPrint. |
