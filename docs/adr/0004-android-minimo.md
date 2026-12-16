# ADR 0004 – Android mínimo y compatibilidad

- **Estado:** aceptada
- **Fecha:** 2026-12-16

## Contexto

El objetivo es reutilizar un móvil viejo. Los dispositivos candidatos van de Android 5 a 9, con WebViews muy distintas: desde Chrome 37 (Android 5 sin actualizar) hasta versiones modernas. Mantener compatibilidad total con WebView 37 encarece el dashboard (sin CSS variables, sin grid, transpilación agresiva).

## Decisión

- `minSdk 21` (Android 5.0): la app instala y arranca.
- `targetSdk 35`, `compileSdk 35`.
- **Soporte completo** con **WebView ≥ 60** (Chrome 60, ~2017). Por debajo: modo compatibilidad con aviso, widgets reducidos y sin garantía.
- Recomendado: Android 7+, 2 GB RAM.
- `minSdk 21` se mantiene mientras las dependencias lo permitan; si OkHttp/AndroidX suben el mínimo, se documenta y decide.

## Alternativas

| Alternativa | Por qué no |
|---|---|
| `minSdk 23` o 24 | Excluye muchos móviles viejos sin necesidad real. |
| Exigir WebView moderno en la Play Store | No hay Play Store; sideload. |
| Incluir un WebView propio (GeckoView/Crosswalk) | APK enorme, mantenimiento muerto, rendimiento dudoso. |
| `minSdk 19` | Sin beneficios; Android 4.x no soporta bien las APIs modernas de WebView. |

## Consecuencias

- El dashboard se compila a ES5/ES2015 y se lint-ea contra sintaxis moderna prohibida.
- Sin CSS grid ni variables como dependencia dura en la versión mínima.
- La app comprueba la versión de WebView y muestra un aviso si es < 60.
- Los tests de UI en Chromium no garantizan la WebView vieja: hace falta un dispositivo real en la matriz.
