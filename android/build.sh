#!/usr/bin/env bash
# Build manual de PrintDeck sin Gradle: javac + d8 + aapt2 + apksigner.
set -euo pipefail
cd "$(dirname "$0")"

SDK="${ANDROID_HOME:-$HOME/android-sdk}"
BT="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-35/android.jar"
OUT="build"
KEYSTORE="$PWD/keystore/printdeck.jks"
mkdir -p "$(dirname "$KEYSTORE")"

[ -x "$BT/aapt2" ] || { echo "Falta $BT/aapt2 (instala platforms;android-35 y build-tools;35.0.0)"; exit 1; }
[ -f "$PLATFORM" ] || { echo "Falta $PLATFORM"; exit 1; }

rm -rf "$OUT"
mkdir -p "$OUT/classes" "$OUT/apk"

echo "[1/6] javac"
LIBS="libs/okhttp-3.14.9.jar:libs/okio-1.17.5.jar"
javac -source 8 -target 8 -bootclasspath "$PLATFORM" -cp "$LIBS" -d "$OUT/classes" $(find src -name '*.java')

echo "[2/6] d8"
"$BT/d8" --lib "$PLATFORM" --output "$OUT" $(find "$OUT/classes" -name '*.class') libs/*.jar
cp "$OUT/classes.dex" "$OUT/apk/"

echo "[3/6] aapt2 link"
"$BT/aapt2" compile --dir res -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/base.apk" -I "$PLATFORM" --manifest AndroidManifest.xml -R "$OUT/res.zip" -A assets

echo "[4/6] empaquetar dex"
(cd "$OUT/apk" && zip -q ../base.apk classes.dex)

echo "[5/6] zipalign"
"$BT/zipalign" -f 4 "$OUT/base.apk" "$OUT/aligned.apk"

echo "[6/6] firmar"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -keystore "$KEYSTORE" -alias printdeck -keyalg RSA -keysize 2048 \
    -validity 10000 -storepass printdeck -keypass printdeck -dname "CN=PrintDeck" >/dev/null 2>&1
fi
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass pass:printdeck --key-pass pass:printdeck \
  --out "$OUT/PrintDeck.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify "$OUT/PrintDeck.apk"
echo "OK: $OUT/PrintDeck.apk"
