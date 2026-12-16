# ADR 0005 – Seguridad y credenciales

- **Estado:** aceptada
- **Fecha:** 2026-12-16

## Contexto

La app guarda una credencial que puede mover la impresora y vive en una red local doméstica, a menudo con HTTP sin cifrar. El móvil es fácil de perder o de manipular. La WebView de plugins carga contenido remoto de OctoPrint.

## Decisión

1. La **API key nunca entra en la WebView**; solo Kotlin la usa.
2. Se guarda en `EncryptedSharedPreferences` (API 23+) o en Keystore AES-GCM; en API 21–22, prefs privadas con `allowBackup=false` y aviso.
3. Se prefiere **Application Key** revocable antes que la clave global o de usuario.
4. Se prohíben `?apikey=`, logs de cabeceras y exportación de claves.
5. Tráfico HTTP permitido por necesidad de OctoPrint, con **aviso visible**; HTTPS opcional y certificados autofirmados solo con confirmación.
6. La WebView de plugins **no tiene puente JS**, no accede a `file://` y no comparte almacenamiento local con el dashboard.
7. El dashboard tiene CSP estricta y navegación limitada al origen local.
8. Componentes exportados al mínimo; `allowBackup=false`; release no debuggable.

## Alternativas

| Alternativa | Por qué no |
|---|---|
| Guardar la clave en prefs planas | Robo trivial si hay acceso al dispositivo/backup. |
| Pedir usuario y contraseña de OctoPrint | Peor: credencial reutilizable y más poder. |
| Exigir HTTPS | OctoPi por defecto es HTTP; rompería el MVP. Se recomienda proxy TLS. |
| Usar la clave global de OctoPrint | Deprecada y demasiado poderosa. |

## Consecuencias

- En HTTP, la clave viaja sin cifrar en la LAN: se documenta y se recomienda HTTPS/red de confianza.
- El usuario debe poder revocar la clave desde OctoPrint.
- La revisión de seguridad (doc 09) es obligatoria antes del release.
- Si se añade MJPEG por servidor local en fase 2, deberá escuchar solo en loopback y sin datos sensibles.
