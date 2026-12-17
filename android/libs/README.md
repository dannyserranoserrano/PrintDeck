# Dependencias del build manual

| Fichero | Proyecto | Versión | Licencia |
|---|---|---|---|
| `okhttp-3.14.9.jar` | [OkHttp](https://square.github.io/okhttp/) | 3.14.9 | Apache 2.0 |
| `okio-1.17.5.jar` | [Okio](https://square.github.io/okio/) | 1.17.5 | Apache 2.0 |

Se descargan de Maven Central y se incluyen en el APK con `d8`. OkHttp 3.x es Java puro (no requiere Kotlin) y funciona en Android 5+.
