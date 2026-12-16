# ADR 0002 – WebView local con puente nativo

- **Estado:** aceptada
- **Fecha:** 2026-12-16

## Contexto

El dashboard necesita HTML/CSS/JS flexible para widgets y editor, pero:

- Si el JS llama directamente a `http://octopi.local`, hay CORS (OctoPrint exige `allowCrossOrigin`) y mixed content si la página es `https`.
- La API key no debe estar accesible desde JS.
- La WebView de un móvil viejo debe renderizar rápido y sin frameworks pesados.

## Decisión

Cargar el dashboard desde assets locales (`WebViewAssetLoader`, origen `https://appassets.androidplatform.net/assets/`) y exponer un **puente JavaScript–Kotlin** estrecho (`PrintDeckNative.request`). Todo el tráfico a OctoPrint lo hace Kotlin con OkHttp.

## Alternativas

| Alternativa | Por qué no |
|---|---|
| `fetch` directo desde la WebView | CORS, mixed content, clave en JS, más superficie de ataque. |
| Servidor HTTP local embebido (NanoHTTPD) | Más piezas y un puerto abierto; útil solo si se necesita MJPEG directo, se puede añadir en fase 2. |
| UI nativa (XML o Compose) | Widgets y editor mucho más costosos de construir; Compose pesa en móviles viejos. |
| Cargar la UI web de OctoPrint dentro de un iframe | Autenticación, mixed content y falta de control del layout. |

## Consecuencias

- Positivo: sin CORS ni mixed content, clave fuera de JS, UI testeable en navegador de escritorio.
- Negativo: cada dato nuevo requiere tocar puente + cliente + tests; hay que mantener el dashboard y el shell.
- Reglas: whitelist estricta, validación de paths y tipos, sin acceso a ficheros desde la WebView, CSP.
- La WebView de plugins es una excepción: carga la UI remota de OctoPrint sin puente JS (ADR 0003).
