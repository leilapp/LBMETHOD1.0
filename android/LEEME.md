# LB METHOD · App de Android (APK)

App pequeña (unos 90 KB) que abre LB METHOD, publicado en Cloudflare, en su propia ventana, con el ícono de LB METHOD.
Se descarga desde el inicio de sesión de la app, en un teléfono Android: botón «Descargar app para Android (APK)».

## Qué hace

- Abre el link de la app (`AppConfig.URL`, que pone `build-apk.sh`) a pantalla completa, sin barra del navegador.
- Solo navega dentro de ese dominio. Otros enlaces, como un video de YouTube, se abren en su propia app.
- Permite elegir fotos y archivos para subirlos (fotos de progreso, imágenes de ejercicios, Excel).
- Guarda los PDF y Excel en **Descargas** y los abre. Usa el puente `window.LBAndroid.saveFile`, en `frontend/src/lib/saveFile.ts`.
- Pone los videos a pantalla completa, y el botón «atrás» regresa a la pantalla anterior.
- Usa la misma sesión segura que el navegador (cookie HttpOnly). No guarda contraseñas ni datos propios.
- Sigue el tema del teléfono (claro u oscuro). Si eliges un tema dentro de la app, las barras del sistema cambian con él.
- Vibra al terminar el descanso entre series (permiso de vibración, desde la versión 1.3).
- Se actualiza sola, con permiso (desde la versión 1.4): al abrirla revisa `/descargar/version.json` (como máximo cada 3 horas). Si hay una versión nueva pregunta «Actualización disponible… ¿Actualizar?». Si la persona acepta, Android pide una sola vez permitir que LB METHOD instale apps, se descarga la APK, se comprueba su huella SHA-256 y el instalador de Android muestra su confirmación. «Más tarde» no vuelve a preguntar en 24 horas. En «Tu cuenta» está «Buscar actualizaciones».
- Las apps 1.3 o anteriores no saben actualizarse solas: la página les muestra «Hay una versión nueva de la app» con un botón «Descargar», que abre Chrome para bajar la 1.4. Después de instalarla una vez, las siguientes llegan solas.
- Requiere Android 10 o más nuevo. Versión actual: 1.4 (versionCode 5).

## Instalarla en el teléfono

1. En Chrome del teléfono, abre el link de la app y toca «Descargar app para Android (APK)».
2. Abre el archivo descargado (`LB-METHOD.apk`).
3. Android pedirá permitir instalar apps de Chrome: actívalo. Es normal, porque la app no viene de la Play Store.
4. Si aparece Play Protect con «App desconocida», toca «Más detalles → Instalar de todas formas».

## Volver a armarla (por ejemplo, si cambia el link)

En Linux o WSL (Ubuntu), una sola vez, instala las herramientas:

```bash
sudo apt-get install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23 openjdk-21-jdk-headless
```

Después arma la APK:

```bash
LB_KEYSTORE=/ruta/lbmethod.keystore LB_KEYSTORE_PASS='…' android/build-apk.sh https://lbmethod1-0.<subdominio>.workers.dev
```

- El resultado queda en `frontend/public/descargar/lbmethod.apk`, junto con `version.json` (versión, huella y el texto de `android/novedades.txt`). Se publica con el siguiente push.
- Para una versión nueva, sube `android:versionCode` y `android:versionName` en `AndroidManifest.xml` y escribe en `android/novedades.txt` qué cambió. Android solo actualiza encima si el número es mayor y la firma es la misma. Al publicarla, las apps instaladas (1.4 o más nueva) avisarán solas.

## Llave de firma

- Android solo acepta actualizaciones firmadas con **la misma llave**.
- La llave está en los archivos del proyecto, fuera de Git: `android/lbmethod.keystore`. Su contraseña está en `android/llave-firma.txt`.
- Guarda copia de ambos en un lugar seguro. Si se pierden, habrá que desinstalar la app y volver a instalarla con una llave nueva.
