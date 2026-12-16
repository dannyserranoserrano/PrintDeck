# 05 – Widgets y UX

[← Integración](04-integracion-octoprint.md) · [Siguiente: hardware →](06-hardware-montaje-y-energia.md)

## 1. Principios de UX

1. **Legible a 50 cm:** números grandes, poco texto, alto contraste.
2. **Un objetivo por tarjeta:** cada widget responde a una pregunta ("¿está imprimiendo?", "¿cuánto falta?").
3. **Todo a un toque de distancia:** pausa/cancelar visibles durante la impresión.
4. **Peligro con confirmación:** cancelar, mover ejes, enviar G-code y nivelar exigen confirmación explícita.
5. **Nunca atrapar al usuario:** en el modo plugin siempre hay una forma visible de volver.
6. **Estado por texto + icono + color:** no depender solo del color.
7. **Sin densidad de escritorio:** 4–6 tarjetas por pantalla como máximo.

## 2. Mapa de pantallas

```
┌────────────── Barra superior ──────────────┐
│ Nombre impresora   ● Conectado   12:34    │
├───────────────────────────────────────────┤
│                                           │
│   Página 1 de widgets (scroll vertical)    │
│                                           │
├───────────────────────────────────────────┤
│  Panel      OctoPrint      Ajustes        │  ← barra inferior (3 destinos)
└───────────────────────────────────────────┘
```

- **Panel:** páginas de widgets con swipe horizontal + puntos de página.
- **OctoPrint:** abre la UI real (modo plugins).
- **Ajustes:** onboarding, perfiles, layout, kiosco, diagnóstico.

## 3. Rejilla y tamaños

Rejilla de **4 columnas × 6 filas** por página (retrato), con spans de 1–4 columnas y 1–3 filas. En horizontal, la misma rejilla pasa a 6 columnas × 4 filas (reflow automático, posiciones guardadas por orientación en el editor).

| Span | Tamaño típico (360 dp de ancho) | Uso |
|---|---|---|
| 1×1 | 84×84 dp | Indicador o acceso directo |
| 2×1 | 172×84 dp | Temperatura, conexión |
| 2×2 | 172×172 dp | Progreso, cámara pequeña |
| 4×1 | 352×84 dp | Controles, acciones rápidas |
| 4×2 | 352×172 dp | Estado, cámara |
| 4×3 | 352×260 dp | Ficheros, terminal, nivelación |

Margen externo 8 dp, separación 8 dp, radio de esquina 12 dp.

## 4. Catálogo de widgets

| ID | Nombre | Tamaños | Datos | Acciones | Prioridad |
|---|---|---|---|---|---|
| `status` | Estado | 4×2, 2×1 | estado normalizado, nombre, conexión, fichero | abrir conexión | Must |
| `progress` | Progreso y ETA | 2×2, 2×1 | completion, printTimeLeft, hora fin | — | Must |
| `temperatures` | Temperaturas | 2×1, 4×1 | tool0…n, bed, chamber | precalentar (si permiso) | Must |
| `temp-chart` | Gráfica térmica | 4×2 | histórico 120 puntos | tocar para leyenda | Should |
| `webcam` | Cámara | 4×2, 2×2 | snapshot/MJPEG | abrir grande, refrescar | Should |
| `print-controls` | Controles | 4×1, 2×1 | estado del job | pausa/reanudar, cancelar, restart | Must |
| `job-info` | Trabajo | 2×1, 4×1 | fichero, tiempo, filamento, capa (si hay) | — | Should |
| `files` | Ficheros | 4×3 | lista `/api/files` | seleccionar, imprimir | Should |
| `terminal` | Consola G-code | 4×2 | historial local | enviar comando, comandos rápidos | Could |
| `bed-leveling` | Nivelación | 4×3, 2×2 | puntos, estado, paso | iniciar asistente | Must |
| `plugin-frame` | Acceso a plugin | 2×1, 1×1 | nombre+icono configurados | abrir UI del plugin | Should |
| `connection` | Conexión | 2×1 | conectada/no, IP, versión | conectar/desconectar | Should |
| `quick-actions` | Acciones rápidas | 4×1 | estado | preheat PLA/PETG, home, motores off | Could |
| `battery` | Batería | 2×1, 1×1 | nivel, temperatura, salud, carga, estado del enchufe | forzar carga on/off, ajustes | Must |

El catálogo machine-readable está en [`specs/widgets.json`](../specs/widgets.json).

### 4.1 Estados visuales comunes

| Estado | Color base | Icono | Texto |
|---|---|---|---|
| Printing | Azul/verde | ▶ / impresora | "Imprimiendo" |
| Paused | Ámbar | ⏸ | "Pausada" |
| Cancelling | Ámbar oscuro | ✕ | "Cancelando…" |
| Error | Rojo | ⚠ | "Error" |
| Finished | Verde | ✓ | "Terminada" |
| Operational (idle) | Gris azulado | ■ | "Lista" |
| Offline | Gris oscuro | ⚡︎ tachado | "Sin conexión" |
| Not connected | Gris | 🔌 | "Impresora no conectada" |

## 5. Plantillas iniciales

**Monitor (por defecto):**
```
[ 4x2  Estado                          ]
[ 2x1 Temperaturas ][ 2x1 Progreso/ETA  ]
[ 4x2 Cámara                          ]
[ 4x1 Controles                       ]
```

**Nivelación (página 2):**
```
[ 4x3 Nivelación de cama              ]
[ 2x1 Temperaturas ][ 2x1 Conexión     ]
[ 4x1 Acciones rápidas                ]
```

**Cámara (página 3):**
```
[ 4x4 Cámara                         ]
[ 4x1 Estado                         ]
[ 4x1 Controles                      ]
```

**Control (alternativa):**
```
[ 4x2 Estado                         ]
[ 4x1 Controles                      ]
[ 4x1 Acciones rápidas               ]
[ 2x1 Temperaturas ][ 2x1 Trabajo      ]
[ 4x1 Terminal                       ]
```

## 6. Flujo de onboarding

1. **Bienvenida:** qué hace, qué no hace, aviso de que mueve la impresora solo si el usuario lo pide.
2. **Servidor:** URL `http://192.168.x.x` (helper: "la dirección que abres en el navegador"; probar 80 y 5000). Botón **Probar**.
3. **Autenticación:**
   - Opción A (recomendada): **Generar clave de aplicación** → abrir `auth_dialog` en navegador/WebView → polling → clave recibida.
   - Opción B: pegar una API key existente (con enlace a dónde encontrarla).
   - Explicar permisos pedidos y para qué.
4. **Prueba de impresora:** versión de OctoPrint, nombre de la impresora y estado. Si 409: botón **Conectar impresora**.
5. **Cámara:** detectar `webcam.snapshotUrl`/`streamUrl`; si no hay, campo manual + vista previa.
6. **Plantilla:** Monitor / Nivelación / Cámara / Empezar vacío.
7. **Kiosco:** pantalla siempre encendida (sí por defecto), orientación, modo noche.
8. **Listo:** resumen y botón "Abrir panel".

Cada paso se puede omitir salvo el 2 y el 3; todo se puede cambiar luego en Ajustes.

## 7. Ajustes (arquitectura de información)

```
Ajustes
├── Impresora
│   ├── Perfiles (lista, añadir, activar, borrar)
│   ├── Servidor: URL, puerto, HTTPS, certificado
│   ├── Autenticación: clave de aplicación / API key / revocar
│   ├── Cámara: snapshot, stream, espejo, rotación
│   └── Avanzado: timeout, intervalo de polling
├── Panel
│   ├── Páginas (añadir, renombrar, reordenar, borrar)
│   ├── Editor de widgets (arrastrar, redimensionar, opciones)
│   ├── Plantillas
│   └── Tema: oscuro/claro/automático, tamaño de texto
├── Kiosco
│   ├── Mantener pantalla encendida
│   ├── Brillo manual / automático
│   ├── Modo noche (horario, brillo)
│   ├── Orientación
│   └── Iniciar al cargar
├── Batería
│   ├── Activar BatteryGuard
│   ├── Umbrales: parar al 90 %, reanudar al 20 %
│   ├── Backend: enchufe inteligente / root / Shizuku / solo monitor
│   ├── Enchufe: URL encender, URL apagar, token
│   ├── Límite de temperatura
│   └── Fail-safe y avisos
├── Seguridad
│   ├── Cambiar clave
│   ├── Exportar configuración (sin secretos)
│   ├── Importar configuración
│   └── Borrar todos los datos
└── Diagnóstico
    ├── Versiones (app, Android, WebView, OctoPrint)
    ├── Log (últimas 500 líneas, sanitizado)
    ├── Exportar log
    └── Acerca de / licencias
```

## 8. Asistente de nivelación (UX)

### 8.1 Pantalla de preparación

```
┌─────────────────────────────────────┐
│ Nivelación de cama                  │
│                                     │
│ Estado: Lista · Cama 220×220 mm      │
│ Puntos: A(10,10) B(210,210)          │
│         C(210,10) D(10,210)          │
│ 2 rondas · Z seguro 10 mm · Z sonda 0.1│
│                                     │
│ ⚠ La boquilla se moverá. Asegúrate   │
│   de que la cama está libre y que    │
│   puedes cortar la corriente.        │
│                                     │
│ [ Iniciar ]  [ Ajustes ]  [ E-stop ] │
└─────────────────────────────────────┘
```

- Si la impresora no está conectada: mostrar **Conectar** y deshabilitar Iniciar.
- Si está imprimiendo o pausada: deshabilitar Iniciar con explicación.
- "Ajustes" abre la configuración de puntos y velocidades (valores del plugin si hay permiso `SETTINGS`; si no, locales).

### 8.2 Pantalla de paso

```
┌─────────────────────────────────────┐
│ Nivelación · Paso 3 de 8       [✕]  │
│                                     │
│        Cama (vista superior)         │
│        ┌───────────────────┐        │
│        │ D               B │        │
│        │        ● C        │        │
│        │ A               C │        │
│        └───────────────────┘        │
│                                     │
│  Punto C · X 210  Y 10              │
│  Ajusta el tornillo hasta que la     │
│  boquilla roce ligeramente el papel. │
│                                     │
│ [ Siguiente ] [ Detener ] [ E-stop ] │
└─────────────────────────────────────┘
```

- Paso 8: el botón dice **Terminar** y ejecuta `end_gcode`.
- **Detener:** pide confirmación, eleva Z a `offset_z_travel`, ofrece `G28 X0 Y0`.
- **E-stop:** doble confirmación → `M112`; aviso de que habrá que reconectar la impresora.

### 8.3 Pantalla final

Resumen de 8 puntos completados, botón **Home X/Y**, botón **Volver al panel**. Si algo falló: mostrar el comando y el error, y cómo recuperarse.

## 9. Modo OctoPrint / plugins

- Barra superior propia: **← volver**, título "OctoPrint", recargar, abrir en navegador externo (opcional).
- La WebView muestra la UI real; si no hay sesión, el login de OctoPrint.
- El botón atrás del sistema primero navega dentro de la UI y, en la raíz, vuelve al panel.
- En kiosco, la barra se oculta tras 5 s; un toque en el borde superior la muestra. **Siempre** hay gesto/botón de salida.
- Teclado: el teclado del sistema funciona; en modo inmersivo, ajustar `softInputMode=adjustResize`.

## 10. Modo kiosco y noche

- Pantalla siempre encendida mientras la app está visible (`FLAG_KEEP_SCREEN_ON`).
- Inmersivo: ocultar barras de sistema; en Android 11+ `WindowInsetsController`; en versiones antiguas `systemUiVisibility`.
- Orientación bloqueada según ajuste (auto/retrato/horizontal).
- Brillo: valor guardado; 0.05 mínimo para no dejar la pantalla negra.
- Modo noche: atenuación al horario configurado (overlay negro al 80 %) o bajar brillo; un toque sube temporalmente 30 s.
- Sin protector de pantalla ni animaciones pesadas; opción de reloj tenue.
- Anti burn-in (OLED): tema oscuro, atenuación y mover ligeramente el contenido cada hora (fase 2).

## 11. Confirmaciones y acciones destructivas

| Acción | Confirmación |
|---|---|
| Pausa / reanudar | Inmediata, con feedback |
| Cancelar impresión | Diálogo: "Se perderá la impresión actual" → mantener pulsado 2 s o "Sí, cancelar" |
| Reiniciar impresión | Diálogo con nombre del fichero |
| Desconectar impresora | Solo si no está imprimiendo; si lo está, doble confirmación |
| Mover ejes / home | Diálogo si el rango es grande; siempre mostrar distancia |
| Enviar G-code | Advertencia la primera vez; confirmación para `M112`, `M500`, comandos de calibración |
| Nivelar cama | Diálogo con puntos y checkbox de responsabilidad |
| Borrar datos / perfil | Escribir "BORRAR" o doble confirmación |

## 12. Estados vacíos y errores

| Situación | Mensaje | Acción ofrecida |
|---|---|---|
| Sin perfiles | "Aún no hay ninguna impresora configurada" | Configurar |
| URL vacía | "Escribe la dirección de OctoPrint" | Ejemplos 80/5000 |
| Clave rechazada | "OctoPrint rechazó la clave" | Corregir / generar nueva |
| Sin conexión | "Sin conexión con OctoPrint · último dato hace 12 s" | Reintentar ahora |
| Impresora no conectada | "OctoPrint está bien, pero la impresora está desconectada" | Conectar |
| Widget sin datos | "No disponible en esta versión" | Ocultar widget |
| Cámara caída | "No se pudo cargar la cámara" | Reintentar / ajustar URL |
| Plugin no instalado | "Ese plugin no responde" | Abrir OctoPrint |

## 13. Tipografía y accesibilidad

- Base 16 sp; títulos 20 sp; número de progreso 40–56 sp; G-code 12 sp monoespaciada.
- Contraste mínimo 4.5:1; estados también con icono y texto.
- Objetivos táctiles ≥ 48×48 dp, separación ≥ 8 dp.
- Soporte de escala de fuente del sistema hasta 1.3 sin cortar contenido (usar `wrap_content` y scroll).
- `contentDescription` en botones e iconos.
- No parpadeos > 3 Hz; respetar "reducir animaciones" si está disponible.
