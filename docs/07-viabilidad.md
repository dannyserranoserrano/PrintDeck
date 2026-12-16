# 07 – Viabilidad

[← Hardware](06-hardware-montaje-y-energia.md) · [Siguiente: plan de implementación →](08-plan-de-implementacion.md)

## 1. Pregunta de viabilidad

¿Merece la pena construir una app propia para usar un móvil Android viejo como panel de OctoPrint, o basta con una solución existente?

## 2. Alternativas evaluadas

| ID | Alternativa | Qué es |
|---|---|---|
| **A** | PhoneBox tal cual | App Android + agente en PC; widget OctoPrint de solo lectura. |
| **B** | TouchUI + navegador kiosco | Plugin de UI móvil de OctoPrint + Fully Kiosk u otro navegador fijo. |
| **C** | Cliente Android existente | OctoApp, Printoid u otro cliente de OctoPrint. |
| **D** | Fork/adaptación | Partir de PhoneBox o de un cliente open source y añadir lo que falta. |
| **E** | PrintDeck (nuevo) | Shell Android + dashboard local + conexión directa + plugins embebidos + nivelación nativa. |

## 3. Matriz de decisión

Escala 1–5 (5 = mejor). Ponderación pensada para el objetivo "panel fijo con control y plugins".

| Criterio | Peso | A PhoneBox | B TouchUI | C Cliente | D Fork | E PrintDeck |
|---|---:|---:|---:|---:|---:|---:|
| Encaje con requisitos | 35 % | 3 | 4 | 3 | 4 | **5** |
| Rendimiento en móvil viejo | 20 % | 4 | 4 | 2 | 3 | **4** |
| Esfuerzo de desarrollo (5 = poco) | 15 % | **5** | **5** | **5** | 3 | 2 |
| Mantenibilidad / extensibilidad | 15 % | 3 | 3 | 2 | 3 | **5** |
| Coste hardware | 5 % | **5** | **5** | 4 | 4 | 4 |
| Riesgo técnico (5 = bajo) | 10 % | 3 | 3 | 3 | 2 | 3 |
| **Puntuación ponderada** | **100 %** | **3,60** | **3,95** | **3,00** | **3,30** | **4,10** |

**Lectura:**
- **B gana como solución inmediata** (coste casi nulo, todos los plugins, UI táctil probada en navegadores viejos).
- **E gana como solución objetivo** por encaje y mantenibilidad; su debilidad es el esfuerzo.
- **A** no sirve para control ni nivelación y exige un PC encendido.
- **C** depende de apps modernas que pueden no correr bien en un móvil viejo y no dan panel kiosco.
- **D** es un buen atajo si el código base elegido es compatible; hay que evaluarlo en fase 0.

**Sensibilidad:** si se sube el peso del esfuerzo al 30 %, B (4,05) y E (3,80) se acercan; si se sube el encaje al 45 %, E gana claramente. La decisión “B ya, E como objetivo” es robusta en ambos casos.

**Recomendación:** usar **B** esta semana para validar el móvil, el montaje y la experiencia; desarrollar **E** solo si el uso diario demuestra que hace falta el panel/la nivelación. **D** se reevalúa tras la fase 0.

## 4. Viabilidad técnica

| Aspecto | Evidencia | Veredicto |
|---|---|---|
| Móvil viejo como cliente | PhoneBox soporta Android 5+; TouchUI funciona con Chrome 30+ | **Alta** |
| Conexión a OctoPrint | API REST estable y documentada; claves de aplicación | **Alta** |
| Control de impresión | `/api/job`, `/api/printer/*` estándar | **Alta** |
| Nivelación nativa | El plugin usa solo settings + G-code; secuencia documentada | **Alta** (con salvaguardas) |
| UI de plugins embebida | Requiere login de sesión y convivir con la UI real | **Media** |
| Kiosco fiable | Limitaciones de Android moderno para autoarranque; mitigable con device owner/adb | **Media** |
| Rendimiento | WebView local + vanilla JS; presupuesto < 150 MB | **Alta** con pruebas en dispositivo real |

## 5. Viabilidad económica

| Concepto | Coste |
|---|---|
| Móvil | 0 € (ya se tiene) |
| Cargador + cable buenos | 10–20 € |
| Filamento para soporte | 2–5 € |
| Enchufe/temporizador (opcional) | 10–20 € |
| Comparación: pantalla táctil 5" para Pi + caja | 50–90 € |
| Tiempo de desarrollo (estimación) | 90–140 h (o 40–60 h con asistencia de agente y revisión humana) |

El coste monetario es bajo; el coste real es **tiempo y validación**. La alternativa B tiene coste casi cero y cubre el uso básico: la inversión en E debe justificarse por uso diario, no por novedad.

## 6. Viabilidad operativa

- Una sola APK, sin servidor propio: despliegue sencillo (sideload).
- Actualizaciones manuales por APK; sin Play Store.
- Configuración exportable; si el móvil muere, se reinstala en otro en minutos.
- Mantenimiento bajo: dependencias AndroidX + OkHttp.
- Riesgo de que el móvil deje de funcionar: mitigado con configuración exportable y móviles de repuesto baratos.

## 7. Riesgos

| ID | Riesgo | Prob. | Impacto | Mitigación | Señal temprana |
|---|---|---|---|---|---|
| R1 | WebView obsoleta o no actualizable | Alta | Medio | Comprobar versión antes de invertir; modo compatibilidad; exigir Chrome ≥ 60 para soporte completo | UI rota/lenta en el dispositivo real |
| R2 | Batería hinchada o sobrecalentada | Media | **Alto** | Temporizador, sin batería si se puede, revisión mensual, montaje ventilado | Carcasa abombada, calor, autonomía rara |
| R3 | Calor del recinto de la impresora | Media | Medio | Montar fuera del recinto; separación y ventilación | Temperatura > 40 °C, apagones |
| R4 | Cambios de API en OctoPrint 2.x/3.x | Media | Medio | Versión detectada, contract tests, no enviar header de versión por defecto | Fallos de parseo tras actualizar OctoPrint |
| R5 | Login/UI de plugins no embebible | Alta | Medio | Spike en fase 0; fallback a abrir en navegador externo | Pantalla de login en bucle |
| R6 | Wi-Fi inestable en el taller | Media | Medio | Backoff, cache de estado, watchdog, IP fija/DHCP reservation | Desconexiones repetidas |
| R7 | Clave API sobre HTTP en LAN | Media | **Alto** | Clave de aplicación revocable, aviso, opción HTTPS, no reutilizar clave global | Sniffing/vecinos en la red |
| R8 | Pantalla quemada (OLED) | Media | Bajo | Tema oscuro, atenuación, movimiento periódico | Fantasmas visibles |
| R9 | Scope creep (querer clonar OctoPrint) | Alta | Medio | MoSCoW, gate por fase, delegar en UI embebida | Backlog sin control |
| R10 | Rendimiento insuficiente | Media | Medio | Presupuesto, medir en dispositivo real desde el día 1 | Jank, OOM, WebView reloads |
| R11 | Licencias (AGPL de plugins/UI) | Baja | **Alto** | No copiar código AGPL; reimplementar; revisar licencias antes de forks | Código de dudosa procedencia |
| R12 | El móvil deja de cargar/encender | Media | Medio | Backup de config, móvil de repuesto | Cable/parpadeos |

## 8. Criterios Go / No-Go

**Go si:**
- El móvil tiene WebView ≥ 60 (o actualizable) y 2 GB de RAM recomendados.
- OctoPrint responde y el usuario puede crear una clave de aplicación.
- El usuario acepta que la nivelación se hace bajo supervisión.
- Hay disponibilidad para 90–140 h de desarrollo o se opta por la alternativa B.

**No-Go / pivote si:**
- WebView < 60 y no se puede actualizar → usar B (TouchUI) o un móvil mejor.
- Solo se quiere ver estado → PhoneBox o B son suficientes.
- No se dispone de tiempo → B + kiosco cubre el 80 % del uso.
- La batería no es reemplazable y está degradada → resolver hardware antes de programar.

## 9. Conclusión

La idea es **técnicamente viable y económicamente barata**, con dos incertidumbres reales: la WebView del móvil concreto y la integración de la UI de plugins. Ambas se resuelven en una fase 0 de 1–2 días. La recomendación es **validar primero con TouchUI + kiosco** y decidir después si se construye PrintDeck. El riesgo más grave no es el software: es la **batería y el calor** del móvil.
