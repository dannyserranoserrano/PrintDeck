# 10 – Operación y mantenimiento

[← Pruebas](09-pruebas-y-calidad.md) · [README](../README.md)

## 1. Antes de instalar

- Móvil Android 5+ con Wi-Fi en la misma red que OctoPrint.
- OctoPrint funcionando y accesible desde el navegador del móvil.
- Usuario administrador de OctoPrint (para crear la clave de aplicación).
- Cargador de calidad y cable.
- Soporte montado (doc 06).

## 2. Instalación de la APK

```bash
# Con el móvil conectado por USB y depuración activada
adb install -r PrintDeck-1.0.0.apk
```

O copiar la APK al móvil y abrirla permitiendo "instalar apps de origen desconocido" para el explorador de archivos. No requiere root ni Play Store.

## 3. Configuración inicial

1. Abrir **PrintDeck** → onboarding.
2. Escribir la URL de OctoPrint: `http://192.168.1.40` (puerto 80 en OctoPi; 5000 si es manual).
3. Pulsar **Probar**.
4. Autenticación:
   - **Generar clave de aplicación** (recomendado): seguir el diálogo de OctoPrint.
   - O pegar una API key de usuario.
5. Comprobar el estado de la impresora; si dice "no conectada", pulsar **Conectar**.
6. Configurar la cámara (si existe).
7. Elegir plantilla y modo kiosco.
8. **Guardar** y abrir el panel.

### Configuración recomendada de OctoPrint

- Crear un usuario dedicado `printdeck` (opcional) con permisos STATUS, PRINT, CONTROL, CONNECTION, SETTINGS.
- Generar la clave de aplicación desde ese usuario.
- Activar **Auto-connect to printer on server start** si la impresora debe estar disponible.
- Configurar la webcam en Settings → Webcam & Timelapse.

## 4. Modo kiosco

| Nivel | Cómo | Efecto |
|---|---|---|
| Básico | Ajustes de PrintDeck: mantener pantalla encendida + inmersivo + orientación | Suficiente para uso doméstico |
| Fijación de pantalla | Ajustes Android → Seguridad → Fijación de pantalla; botón "reciente" → pin | Evita salir sin confirmación |
| Device owner (avanzado) | `adb shell dpm set-device-owner com.printdeck.app/.AdminReceiver` | Kiosco real, autoarranque, sin confirmaciones |

Recomendaciones adicionales del sistema:
- Desactivar optimización de batería para PrintDeck (o al menos con el cargador conectado).
- En Android 10+, el autoarranque en segundo plano está limitado: la app intenta arrancar al cargar; si el sistema lo bloquea, usar device owner o mantener la pantalla encendida.
- Modo desarrollador → "Permanecer despierto" mientras carga (complementa el keep-screen-on).
- Bloqueo de rotación si el soporte es fijo.

## 5. Uso diario

- La pantalla muestra el panel por defecto.
- Tocar la barra inferior para cambiar entre Panel, OctoPrint y Ajustes.
- En OctoPrint, iniciar sesión una vez si es necesario.
- Para volver del modo plugin: botón atrás del sistema o flecha de la barra.
- En modo noche: un toque sube el brillo 30 s.

## 6. Backup y restauración

- Ajustes → Seguridad → **Exportar configuración**: genera un JSON con perfiles (sin URL privada si se decide), widgets, preferencias y **sin claves API**.
- **Importar** en otro móvil y volver a introducir la clave.
- Las claves no se exportan nunca.
- Backup adicional: captura de los ajustes de OctoPrint (no cambian desde la app).

## 7. Actualizaciones

```bash
adb install -r PrintDeck-1.1.0.apk
```

- Las prefs y claves se conservan entre versiones (misma firma de APK).
- Leer el changelog antes; las migraciones de configuración son automáticas.
- Si se cambia la firma (release de otro autor), hay que desinstalar: perderás la configuración; exporta antes.

## 8. Diagnóstico

- Ajustes → Diagnóstico: versiones (app, Android, WebView, OctoPrint), últimas 500 líneas de log sanitizado, estado de conexión.
- `adb logcat -s PrintDeck` para logs de desarrollo.
- Exportar log a un fichero y revisarlo antes de compartirlo.

## 9. Resolución de problemas

| Síntoma | Comprobación | Solución |
|---|---|---|
| "Sin conexión" | ¿OctoPrint abre en el navegador del móvil? ¿Misma Wi-Fi? | Corregir IP/puerto; reiniciar router; fijar IP por DHCP |
| "Clave rechazada" (401/403) | Clave copiada mal o revocada | Regenerar en OctoPrint → Application Keys |
| "Impresora no conectada" (409) | Estado en OctoPrint | Pulsar Conectar en el panel o en OctoPrint |
| "No parece OctoPrint" | ¿Puerto correcto? | 80 en OctoPi, 5000 en instalación manual |
| La cámara no carga | URL en Settings → Webcam | Corregir snapshot URL; probar en navegador |
| El login de plugins no aparece | Sesión caducada | Recargar la UI; volver a iniciar sesión |
| La pantalla se apaga | Ahorro de energía del sistema | Keep-screen-on + "permanecer despierto" + kiosco |
| La app se cierra sola | Memoria del móvil | Cerrar apps de fondo; revisar WebView; log |
| Va lenta | WebView antigua, muchos widgets, MJPEG | Reducir widgets, cámara en snapshot, actualizar WebView |
| No arranca al cargar | Restricciones de Android | Device owner o abrir manualmente |
| Batería hinchada | Inspección física | **Desconectar y sustituir/retirar ya** |
| Se calienta | ¿Dentro de recinto? ¿Brillo alto? | Mover fuera, bajar brillo, quitar funda |
| Wi-Fi se cae | Señal, canal, distancia | Acercar AP, 2.4 GHz, DHCP reservation |

## 10. Mantenimiento preventivo

**Mensual:**
- [ ] Inspección visual de batería y cable.
- [ ] Limpieza de pantalla y rejillas.
- [ ] Comprobar que reconecta y que el reloj/ETA son correctos.
- [ ] Exportar configuración.
- [ ] Revisar temperatura del móvil tras 1 h de impresión.

**Trimestral:**
- [ ] Actualizar PrintDeck y WebView.
- [ ] Rotar la clave de aplicación.
- [ ] Revisar logs de errores.
- [ ] Reapretar soporte.

**Anual:**
- [ ] Sustituir cable/cargador si hay desgaste.
- [ ] Evaluar sustitución del móvil.
- [ ] Revisar la política de seguridad de la red local.

## 11. Seguridad operativa

- No exponer OctoPrint a Internet sin protección (VPN/Tailscale o proxy con TLS y auth).
- Usar una clave de aplicación por dispositivo; revocarla si se pierde el móvil.
- Preferir HTTPS si OctoPrint está detrás de un proxy reverso.
- Mantener OctoPrint y plugins actualizados.
- No instalar plugins de origen dudoso: la UI embebida corre con la sesión del usuario.
- Separar la red de invitados de la de la impresora si es posible.

## 12. Desinstalación

1. Revocar la clave de aplicación en OctoPrint.
2. Ajustes → Borrar datos (o desinstalar desde Android).
3. `adb uninstall com.printdeck.app`.
4. Desmontar el soporte y reciclar la batería en un punto limpio si se retira.

## 13. Preguntas frecuentes

**¿Funciona sin Internet?** Sí: todo va por la LAN, salvo un posible acceso remoto que no está en el MVP.

**¿Necesita root?** No.

**¿Puedo usarlo con Klipper?** No en el MVP: está diseñado para OctoPrint. Klipper tiene Mobileraker/KlipperScreen.

**¿Sirve cualquier móvil?** Con Android 5+ arranca; para la experiencia completa, WebView actualizada y 2 GB de RAM.

**¿Se puede usar en horizontal?** Sí, el editor guarda posiciones por orientación (fase 2).

**¿Se puede ver desde fuera de casa?** No en el MVP; usar VPN/Tailscale en el router o esperar la fase 4.
