# Fixtures de API

Respuestas de ejemplo de OctoPrint para tests de contrato. Son **recortes sanitizados** de la estructura documentada, no capturas de una instalación real: úsalos para parseo y estados, y verifica campos marcados con ⚠️ en `docs/04-integracion-octoprint.md` contra la versión de OctoPrint del banco de pruebas.

| Fichero | Endpoint | Uso |
|---|---|---|
| `version-2.0.json` | `GET /api/version` | Detección de versión. |
| `job-printing.json` | `GET /api/job` | Trabajo en curso con progreso y ETA. |
| `printer-operational.json` | `GET /api/printer?exclude=sd,history` | Temperaturas, flags y estado. |
| `settings-bedlevelingwizard.json` | `GET /api/settings` (recorte) | Ajustes del plugin + webcam. |
| `printerprofiles.json` | `GET /api/printerprofiles` | Volumen de cama y `custom_box`. |

Regla: nunca meter claves API reales en un fixture.
