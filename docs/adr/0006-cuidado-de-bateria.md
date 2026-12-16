# ADR 0006 – Cuidado de batería con backends enchufables y fail-safe

- **Estado:** aceptada
- **Fecha:** 2026-12-16

## Contexto

El móvil va a estar conectado 24/7 junto a la impresora. El usuario quiere que la carga se detenga al 90 % (configurable) y se reanude al 20 %. Un Android normal **no puede iniciar ni detener la carga**: no hay API pública, y los nodos del cargador (`/sys/class/power_supply/...`) requieren root. `dumpsys battery unplug` solo simula el estado en muchos dispositivos y no siempre corta el circuito de carga.

## Decisión

Implementar `BatteryGuard` con:

1. **Monitorización siempre disponible** con `BatteryManager`: nivel, temperatura, salud, estado de conexión, corriente y ciclos estimados.
2. **Histéresis configurable** (por defecto 90 % parar, 20 % reanudar), con debounce, dwell mínimo, límite de temperatura y avisos.
3. **Backends enchufables** de control:
   - `externalPlug`: enchufe/relé HTTP local (Tasmota, Shelly, ESPHome, Home Assistant, URL genérica). Es el único automático sin root.
   - `rootSysfs`: si hay root, detectar un nodo de carga escribible y verificar el efecto antes de usarlo.
   - `shizuku`: experimental, `dumpsys battery` vía Shizuku; no persistente.
   - `monitorOnly`: sin control, solo avisos.
4. **Fail-safe:** ante fallo del backend, dejar la alimentación **ENCENDIDA**. Nunca apagar el enchufe por debajo del umbral de reanudación. El enchufe externo debe configurarse para volver a ON si pierde comunicación.
5. **Servicio en primer plano** con notificación persistente y arranque al reiniciar, más `AlarmManager` para comprobar en segundo plano.
6. **Widget `battery`** y ajustes propios; el token del enchufe se guarda en `SecretStore`.

## Alternativas

| Alternativa | Por qué no (o cuándo sí) |
|---|---|
| Dejar el móvil al 100 % siempre | Es lo que se quiere evitar: envejecimiento por alta tensión y calor. |
| Solo `dumpsys battery` sin root | No corta la carga real de forma fiable; puede mentir a la UI. |
| Exigir root | La mayoría de móviles viejos no lo tienen; excluye el caso principal. |
| Límite de carga por hardware (dongle/módulo) | Muy fiable, pero requiere soldar/comprar hardware; se documenta como opción superior. |
| Quitar la batería y alimentar por USB | Ideal si el móvil arranca sin batería; no depende de software. |
| Enchufe con temporizador mecánico | Barato pero sin histéresis real; no sabe el nivel de batería. |

## Consecuencias

- **Positivo:** el sistema funciona sin root con un enchufe inteligente; con root mejora; siempre hay métricas y avisos.
- **Negativo:** el control automático requiere hardware externo; el ciclo 90→20 añade desgaste por ciclado; el enchufe debe ser fiable.
- **Riesgo:** si el enchufe se apaga y el móvil se descarga, el móvil se apaga. Mitigación: fail-safe, regla del enchufe, alarma y límite de tiempo apagado.
- **Recomendación:** para máxima vida útil, un límite de carga real (root/hardware) mantenido al 60–70 % es mejor que ciclar 90–20. Los umbrales son configurables.
- **No es un dispositivo médico ni de seguridad:** se documenta que es una ayuda y que la inspección física de la batería sigue siendo obligatoria.

## Referencias

- `docs/06-hardware-montaje-y-energia.md`
- `specs/config.schema.json` → `batteryGuard`
- Android `BatteryManager`, `ACTION_BATTERY_CHANGED`
