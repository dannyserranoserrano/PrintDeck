# ADR 0003 – Estrategia de plugins: UI real embebida, nivelación nativa

- **Estado:** aceptada
- **Fecha:** 2026-12-16

## Contexto

OctoPrint tiene cientos de plugins con UIs propias. Reimplementarlas es imposible de mantener. Pero el Bed Leveling Wizard es un requisito explícito y su UI de barra lateral es incómoda en un móvil.

## Decisión

1. **Modo OctoPrint:** abrir la UI real de OctoPrint en una WebView dedicada (`PluginActivity`) con sesión del usuario. Cubre Bed Leveling Wizard, Display Layer Progress, ajustes, ficheros, plugins raros, etc.
2. **Nivelación nativa:** implementar en PrintDeck un asistente propio que replica el comportamiento del plugin usando la API estándar de OctoPrint (settings + G-code). Es el único plugin con widget nativo en el MVP.
3. **Widget de acceso directo:** configurables `{name, url, icon}` para abrir la UI en un punto concreto si el plugin lo permite.

## Alternativas

| Alternativa | Por qué no |
|---|---|
| Reimplementar todos los plugins | Coste y mantenimiento inviables; siempre se iría por detrás. |
| Solo UI embebida (sin nivelación nativa) | Cumple "usar plugins", pero la nivelación en sidebar sigue siendo incómoda y es el caso de uso principal. |
| Solo widgets nativos | Nunca cubriría plugins de terceros. |

## Consecuencias

- Positivo: cobertura total de plugins con esfuerzo mínimo; nivelación optimizada.
- Negativo: la UI embebida depende de la sesión y de la compatibilidad de la WebView con OctoPrint; hay que probarlo en fase 0.
- La WebView de plugins no expone el puente JS y no permite `file://`.
- El modo OctoPrint debe tener siempre una salida visible (botón/gesto) para no atrapar al usuario.
- La implementación de nivelación es independiente y no copia código AGPL del plugin.
