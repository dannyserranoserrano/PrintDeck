# ADR 0001 – Conexión directa a OctoPrint, sin agente en PC

- **Estado:** aceptada
- **Fecha:** 2026-12-16

## Contexto

PhoneBox, el proyecto de referencia, usa una app Android más un agente .NET en un PC. Para un panel montado en la impresora, ese PC es un componente extra: otro equipo encendido, otra red, otro punto de fallo y otra fuente de latencia. OctoPrint ya es un servidor HTTP con API REST en la propia Raspberry Pi.

## Decisión

PrintDeck habla **directamente** con OctoPrint desde el móvil por la LAN. No hay backend ni agente propio.

## Alternativas

| Alternativa | Por qué no |
|---|---|
| Agente .NET en la Pi o en un PC (modelo PhoneBox) | Complejidad extra, consumo, despliegue y mantenimiento; no aporta para este caso. |
| Backend en la nube | Privacidad, latencia, dependencia de Internet y cuenta. |
| Plugin de OctoPrint como único backend | Obliga a instalar y mantener un plugin en el servidor; se deja como extra futuro. |

## Consecuencias

- Positivo: despliegue de una APK, sin servicios extra, bajo consumo, funciona sin Internet.
- Negativo: el móvil debe estar en la misma LAN; la UI de plugins depende de la sesión web de OctoPrint.
- Se debe cuidar la seguridad: clave API en el móvil, HTTP en LAN, permisos mínimos.
- El plugin opcional `octoprint_printdeck` (fase 4) puede enriquecer datos sin romper esta decisión.
