# 06 – Hardware, montaje y energía

[← Widgets](05-widgets-y-ux.md) · [Siguiente: viabilidad →](07-viabilidad.md)

## 1. Requisitos del móvil

| Característica | Mínimo | Recomendado | Ideal |
|---|---|---|---|
| Android | 5.0 (API 21) | 7.0 (API 24) | 9+ |
| WebView | Chrome 37 (aviso) | Chrome 60+ actualizable | Chrome 100+ |
| RAM | 1 GB | 2 GB | 3 GB |
| Pantalla | 4" LCD 480×800 | 5" 720×1280 | 6" 1080p |
| Wi-Fi | 2.4 GHz b/g/n | 2.4 GHz estable | 5 GHz + 2.4 GHz |
| Almacenamiento libre | 100 MB | 300 MB | 1 GB |
| Batería | Extraíble o reemplazable | Extraíble | Se puede usar sin batería |
| Otros | Sin Google Play Services obligatorio | Sensor de luz (opcional) | Cargador USB de calidad |

**Cómo comprobar el móvil antes de empezar:**

```bash
adb shell getprop ro.build.version.release   # versión Android
adb shell getprop ro.build.version.sdk       # API
adb shell dumpsys webviewupdate | grep Current # versión WebView
adb shell cat /proc/meminfo | head -n 1      # RAM
adb shell dumpsys battery                     # salud/temperatura
```

Si la WebView es < 60, la app debe arrancar en "modo compatibilidad" y avisar; el soporte completo no está garantizado.

## 2. Selección del móvil

No hace falta un gama alta: un móvil de 2015–2018 con 2 GB de RAM y pantalla 720p es suficiente. Criterios, por orden:

1. **WebView actualizable** (lo más importante).
2. **Batería extraíble** (o posibilidad de funcionar sin ella).
3. Pantalla IPS (menos burn-in que OLED) y brillo suficiente.
4. Wi-Fi estable (probar en el lugar de montaje).
5. Carcasa que se pueda abrir sin romperla (para mantenimiento).

Evitar: móviles con batería pegada muy degradada, pantallas OLED con quemados, Android < 5, y modelos sin forma de desactivar optimizaciones de batería.

## 3. Energía

### 3.1 Consumo esperado

- Pantalla encendida al 30–50 %: 1–3 W.
- Wi-Fi + polling 2 s: 0,2–0,5 W.
- Total: ~2–4 W → 5 V / 1 A sobra; usar cargador de 5 V 1,5–2 A de calidad.

### 3.2 Alimentación

```
Toma de pared / regleta de la impresora
        │
   Cargador USB 5V 2A ── cable corto de calidad ── móvil
        │
   (opcional) temporizador / enchufe inteligente
```

- No alimentar el móvil desde la electrónica de la impresora salvo que se sepa lo que se hace (ruido, caída de tensión, riesgo).
- Cable con alivio de tensión; pasar por detrás/delantera del marco, lejos de la cama caliente y de los motores.
- Etiquetar el cable.
- Un enchufe inteligente permite apagar la pantalla por horario y reducir el desgaste de la batería.

### 3.3 Batería: el riesgo principal

Un móvil enchufado 24/7 a 100 % envejece mal; una batería de litio hinchada es un riesgo de incendio.

| Opción | Pros | Contras | Recomendación |
|---|---|---|---|
| Dejar el móvil con batería enchufado siempre | Simple | Degradación, hinchazón, calor | Solo con vigilancia mensual |
| Temporizador: carga 1–2 h/día | Reduce tiempo a 100 % | El móvil debe aguantar el resto | **Buena opción** |
| Enchufe inteligente con horario y apagado | Automatizable | Si se apaga en uso, no hay pantalla | Buena si la batería dura |
| Quitar la batería y alimentar por USB | Elimina el riesgo de la batería | Muchos móviles no arrancan sin ella | **Ideal si el móvil lo permite** |
| Root + carga limitada (ACC, Battery Charge Limit) | Control fino | Root, complejidad | Para usuarios avanzados |
| Sustituir la batería por una buena | Mantiene autonomía | Coste y mano de obra | Si la actual está hinchada |

**Reglas de seguridad:**
- Si la batería está hinchada o caliente al tacto: desconectar ya, no usar, llevar a punto limpio.
- No cargar dentro de un recinto cerrado caliente.
- Evitar cargadores baratos sin marcado CE/UL.
- Mantener la temperatura del móvil por debajo de ~35 °C ambiente.
- Revisión mensual: batería, cable, temperatura, estado de la pantalla.

### 3.4 Sistema de cuidado de batería (BatteryGuard)

El móvil pasa meses enchufado. PrintDeck incluye un guardián configurable que mantiene la carga entre umbrales (por defecto **parar al 90 %**, **reanudar al 20 %**), con histéresis, avisos y fail-safe.

**Lo que Android permite y lo que no:**

| Capacidad | ¿Sin root? | Cómo |
|---|---|---|
| Leer nivel, temperatura, salud, corriente | Sí | `BatteryManager` / `ACTION_BATTERY_CHANGED` |
| Cortar la carga del propio móvil | **No** | No hay API pública; requiere nodos sysfs con root |
| Cortar la alimentación externa | Sí | Enchufe/relé inteligente por HTTP en la LAN |
| Forzar encendido del enchufe | Sí | Petición HTTP al enchufe |
| Control directo de carga | Solo con root | `/sys/class/power_supply/battery/charge_enable`, `input_suspend`… |

**Backends soportados:**

1. `externalPlug` (recomendado sin root): enchufe inteligente local (Tasmota, Shelly, ESPHome, Home Assistant webhook o URL genérica). La app llama a `onUrl`/`offUrl` según los umbrales.
2. `rootSysfs` (si hay root): detecta un nodo de carga escribible, comprueba que el estado cambia y lo usa. Nunca escribe nodos desconocidos.
3. `shizuku` (experimental): `dumpsys battery unplug/reset` vía Shizuku; no siempre corta la carga real y no persiste tras reinicio.
4. `monitorOnly` (por defecto): solo métricas, avisos y registro; útil sin hardware.

**Lógica de histéresis:**

```
cada 60 s:
  level, temp, plugged = leer()
  if temp >= 45 °C: apagar enchufe, avisar
  if level >= stopAt  y enchufado: apagar enchufe
  if level <= resumeAt: encender enchufe
  si el backend falla 3 veces: dejar ENCENDIDO (fail-safe) y avisar
```

- Debounce de 2 lecturas y tiempo mínimo entre cambios (10 min) para evitar oscilaciones.
- Al arrancar: si el nivel está por encima de `stopAt`, apagar; si está por debajo de `resumeAt`, encender; si está en medio, no tocar.
- **Fail-safe:** es peor un móvil apagado que una batería al 90 %. Si no se puede apagar, se deja cargando. El enchufe debe configurarse para volver a ON si pierde comunicación (regla del propio enchufe).
- **Evitar el bloqueo mortal:** si el nivel cae por debajo del 5 % y el enchufe no responde, alarma sonora/notificación; nunca apagar el enchufe por debajo del umbral de reanudación.
- Temperatura: parar carga a 45 °C y reanudar por debajo de 40 °C.

**Presets y compromiso:** 90/20 reduce el tiempo a 100 % pero hace ciclos profundos; 80/30 es un equilibrio; 70/50 reduce el estrés de carga con más ciclos. La mejor opción real es un límite de carga por hardware/root alrededor del 60–70 %. Los umbrales son configurables.

**Aviso:** la app no puede garantizar por sí sola la seguridad de la batería. Es una ayuda, no sustituye la inspección física ni un cargador de calidad.


## 4. Montaje

### 4.1 Opciones

| Opción | Pros | Contras |
|---|---|---|
| Soporte impreso en 3D para perfil 2020/3030 | A medida, barato, estético | Hay que diseñar/imprimir |
| Brazo articulado tipo monitor | Ajustable, resistente | Voluminoso, vibraciones |
| Soporte magnético de coche | Rápido de poner/quitar | Se cae con vibración, imán cerca de la electrónica |
| Caja impresa con tapa | Protege polvo | Más volumen, menos acceso |
| Soporte VESA pequeño | Estándar | Necesita brazo |

**Recomendación:** soporte impreso atornillado al perfil 2020 (lateral o frontal), con inclinación 10–20°, bandeja con labio y paso de cable. Material: PETG o ASA si está cerca de calor; PLA solo lejos de la impresora.

### 4.2 Requisitos de diseño del soporte

- Retención del móvil sin cubrir botones de volumen/encendido ni el puerto USB.
- Ventilación detrás (no pegar la pantalla a una pared caliente).
- Paso de cable con radio ≥ 5 mm y alivio de tensión.
- Tornillos M3 + tuercas insertables; dos puntos de anclaje mínimo.
- Acceso al botón de encendido para reiniciar.
- Libre de vibraciones resonantes (la impresora vibra): usar espuma o goma en las pinzas.
- Que se pueda desmontar el móvil sin herramientas en < 30 s.

### 4.3 Ubicación

- **Fuera del recinto** de la impresora, o en zona ventilada si está dentro.
- Visible desde el frente, al alcance de la mano, sin estorbar el acceso a la cama.
- Evitar encima de la fuente de alimentación o de la Raspberry Pi (calor).
- Comprobar cobertura Wi-Fi en esa posición (no esconder la antena detrás de chapa).
- Evitar luz solar directa sobre la pantalla.

## 5. Calor, polvo y entorno

- Temperatura ambiente recomendada: 0–35 °C (batería). Recintos de impresora pueden pasar de 45 °C: el móvil debe quedar fuera.
- Evitar el aire caliente de la cama y del hotend.
- Funda o carcasa que no atrape calor.
- Limpiar polvo de la pantalla y del puerto USB periódicamente.
- En ambientes con partículas (ABS, ASA), proteger los altavoces/micrófonos si se usan.

## 6. Cámara

- Lo más sencillo: usar la cámara de la Raspberry Pi / webcam USB de OctoPi.
- La cámara del móvil no sirve para ver la impresión si el móvil mira al usuario.
- Si se quiere una segunda vista, un móvil viejo aparte con una app de cámara IP, o una webcam USB en la Pi.
- Ajustar la URL de cámara de PrintDeck a `http://<host>/webcam/?action=stream` o snapshot.

## 7. Checklist de instalación física

- [ ] Móvil cargado y con Wi-Fi conectado a la misma red que OctoPrint.
- [ ] WebView actualizada (comprobar versión).
- [ ] Soporte montado, sin obstruir botones ni ventilación.
- [ ] Cable pasado y con alivio de tensión, lejos de zonas calientes.
- [ ] Cargador de calidad; temporizador configurado (si se usa).
- [ ] Temperatura del móvil comprobada tras 1 h encendido.
- [ ] Pantalla siempre encendida y brillo configurados.
- [ ] Test de 72 h con una impresión larga o simulada.
- [ ] Batería revisada; sin hinchazón.
- [ ] Etiqueta con fecha de revisión.

## 8. Mantenimiento mensual

1. Inspeccionar la batería (hinchazón, calor, autonomía).
2. Comprobar cable y conector USB (sin holgura ni calor).
3. Limpiar pantalla y ventilación.
4. Verificar que la app sigue conectada y actualizada.
5. Revisar logs de fallos de red.
6. Exportar la configuración (backup).
7. Reapretar tornillos del soporte (vibraciones).
