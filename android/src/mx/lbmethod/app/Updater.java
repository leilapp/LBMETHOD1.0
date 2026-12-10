package mx.lbmethod.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.app.ProgressDialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Actualizaciones de la app de Android, siempre con permiso de la persona:
 * 1. Revisa {AppConfig.URL}/descargar/version.json (lo escribe build-apk.sh junto con la APK).
 * 2. Si hay un versionCode mayor que el instalado, pregunta «Hay una actualización… ¿Instalar?».
 * 3. Si acepta: Android pide (una sola vez) permitir que LB METHOD instale apps; luego se descarga la APK y se entrega al
 *    instalador de Android, que muestra su propia confirmación. Android solo la acepta si viene firmada con la misma llave.
 * Solo descarga del dominio de la app (https) y comprueba la huella SHA-256 publicada antes de instalar.
 */
final class Updater {
    static final String ACTION_INSTALL_STATUS = "mx.lbmethod.app.INSTALL_STATUS";
    private static final String PREFS = "actualizaciones";
    private static final long CHECK_EVERY_MS = 3L * 60 * 60 * 1000;   // revisión automática: cada 3 horas como máximo
    private static final long SNOOZE_MS = 24L * 60 * 60 * 1000;       // «Más tarde»: no volver a preguntar en 24 horas
    // PendingIntent.FLAG_MUTABLE (Android 12); se compila contra API 23, por eso el número.
    private static final int FLAG_MUTABLE = 0x02000000;
    // Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES (Android 8).
    private static final String MANAGE_UNKNOWN_SOURCES = "android.settings.MANAGE_UNKNOWN_APP_SOURCES";

    private final Activity activity;
    private final Handler main = new Handler(Looper.getMainLooper());
    private boolean busy;
    private boolean waitingForPermission;
    private Release pending;

    private static final class Release {
        int versionCode;
        String versionName;
        String notes;
        String sha256;
        long size;
    }

    Updater(Activity activity) {
        this.activity = activity;
    }

    static int installedVersionCode(Context context) {
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            return info.versionCode;
        } catch (PackageManager.NameNotFoundException e) {
            return 0;
        }
    }

    static String installedVersionName(Context context) {
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            return info.versionName == null ? "" : info.versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "";
        }
    }

    private SharedPreferences prefs() {
        return activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Al abrir o volver a la app. Si la persona fue a dar el permiso de instalar, continúa donde se quedó. */
    void onResume() {
        if (waitingForPermission) {
            waitingForPermission = false;
            if (pending != null && canInstall()) download(pending);
            else if (pending != null) toast("Sin ese permiso no se puede instalar la actualización. Puedes intentarlo más tarde desde «Tu cuenta».");
            return;
        }
        long last = prefs().getLong("ultimaRevision", 0);
        if (System.currentTimeMillis() - last >= CHECK_EVERY_MS) check(false);
    }

    /** manual = la persona tocó «Buscar actualizaciones»: siempre pregunta y avisa si ya está al día. */
    void check(final boolean manual) {
        if (busy) return;
        busy = true;
        new Thread(new Runnable() {
            @Override
            public void run() {
                final Release release = fetchRelease();
                main.post(new Runnable() {
                    @Override
                    public void run() {
                        busy = false;
                        if (activity.isFinishing()) return;
                        if (release == null) {
                            if (manual) toast("No se pudo revisar si hay actualizaciones. Revisa tu internet.");
                            return;
                        }
                        prefs().edit().putLong("ultimaRevision", System.currentTimeMillis()).apply();
                        if (release.versionCode <= installedVersionCode(activity)) {
                            if (manual) toast("Ya tienes la versión más nueva (" + installedVersionName(activity) + ").");
                            return;
                        }
                        SharedPreferences p = prefs();
                        boolean snoozed = p.getInt("posponerVersion", 0) == release.versionCode
                            && System.currentTimeMillis() - p.getLong("posponerDesde", 0) < SNOOZE_MS;
                        if (manual || !snoozed) ask(release);
                    }
                });
            }
        }).start();
    }

    private Release fetchRelease() {
        HttpURLConnection conn = null;
        try {
            conn = open(AppConfig.URL + "descargar/version.json");
            if (conn.getResponseCode() != 200) return null;
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            try (InputStream in = conn.getInputStream()) {
                byte[] chunk = new byte[2048];
                int n;
                while ((n = in.read(chunk)) > 0) {
                    buf.write(chunk, 0, n);
                    if (buf.size() > 16 * 1024) return null; // no es el archivo esperado
                }
            }
            JSONObject json = new JSONObject(buf.toString("UTF-8"));
            Release r = new Release();
            r.versionCode = json.getInt("versionCode");
            r.versionName = json.optString("versionName", "");
            r.notes = json.optString("notas", "");
            r.sha256 = json.optString("sha256", "").toLowerCase();
            r.size = json.optLong("bytes", -1);
            return r;
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private HttpURLConnection open(String url) throws Exception {
        URL u = new URL(url);
        // Solo del dominio de la app y por https.
        if (!"https".equals(u.getProtocol()) || !u.getHost().equalsIgnoreCase(Uri.parse(AppConfig.URL).getHost())) {
            throw new SecurityException("dominio no permitido");
        }
        HttpURLConnection conn = (HttpURLConnection) u.openConnection();
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(30000);
        conn.setUseCaches(false);
        conn.setInstanceFollowRedirects(false);
        return conn;
    }

    private void ask(final Release release) {
        StringBuilder msg = new StringBuilder("Hay una versión nueva de LB METHOD");
        if (!release.versionName.isEmpty()) msg.append(" (").append(release.versionName).append(")");
        msg.append(".");
        if (!release.notes.isEmpty()) msg.append("\n\n").append(release.notes);
        msg.append("\n\n¿Quieres descargarla e instalarla ahora?");
        new AlertDialog.Builder(activity)
            .setTitle("Actualización disponible")
            .setMessage(msg.toString())
            .setPositiveButton("Actualizar", new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface d, int w) {
                    start(release);
                }
            })
            .setNegativeButton("Más tarde", new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface d, int w) {
                    prefs().edit()
                        .putInt("posponerVersion", release.versionCode)
                        .putLong("posponerDesde", System.currentTimeMillis())
                        .apply();
                }
            })
            .show();
    }

    /** ¿Ya permitió que LB METHOD instale apps? (PackageManager.canRequestPackageInstalls, Android 8). */
    private boolean canInstall() {
        try {
            Object ok = PackageManager.class.getMethod("canRequestPackageInstalls").invoke(activity.getPackageManager());
            return Boolean.TRUE.equals(ok);
        } catch (Exception e) {
            return true; // si no se puede saber, el instalador de Android lo pedirá
        }
    }

    private void start(final Release release) {
        if (canInstall()) {
            download(release);
            return;
        }
        new AlertDialog.Builder(activity)
            .setTitle("Permitir actualizaciones")
            .setMessage("Para instalar la actualización, Android te pedirá permitir que LB METHOD instale apps. "
                + "Activa «Permitir de esta fuente» y regresa con el botón «atrás».")
            .setPositiveButton("Continuar", new DialogInterface.OnClickListener() {
              @Override
              public void onClick(DialogInterface d, int w) {
                pending = release;
                waitingForPermission = true;
                try {
                    activity.startActivity(new Intent(MANAGE_UNKNOWN_SOURCES, Uri.parse("package:" + activity.getPackageName())));
                } catch (ActivityNotFoundException e) {
                    waitingForPermission = false;
                    download(release); // el instalador lo pedirá por su cuenta
                }
              }
            })
            .setNegativeButton("Cancelar", null)
            .show();
    }

    private void download(final Release release) {
        pending = null;
        final ProgressDialog progress = new ProgressDialog(activity);
        progress.setTitle("Descargando actualización");
        progress.setMessage("No cierres la app…");
        progress.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
        progress.setIndeterminate(release.size <= 0);
        progress.setMax(100);
        progress.setCancelable(false);
        progress.show();
        new Thread(new Runnable() {
            @Override
            public void run() {
                final String error = writeToInstaller(release, progress);
                main.post(new Runnable() {
                    @Override
                    public void run() {
                        if (progress.isShowing()) progress.dismiss();
                        if (error != null) toast(error);
                    }
                });
            }
        }).start();
    }

    /** Descarga la APK directo a una sesión del instalador de Android y la confirma. Devuelve un mensaje si falla. */
    private String writeToInstaller(Release release, final ProgressDialog progress) {
        PackageInstaller installer = activity.getPackageManager().getPackageInstaller();
        PackageInstaller.Session session = null;
        int sessionId = -1;
        HttpURLConnection conn = null;
        try {
            PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(activity.getPackageName());
            sessionId = installer.createSession(params);
            session = installer.openSession(sessionId);

            conn = open(AppConfig.URL + "descargar/lbmethod.apk");
            if (conn.getResponseCode() != 200) throw new IllegalStateException("http " + conn.getResponseCode());
            long total = release.size > 0 ? release.size : conn.getContentLength();
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            long done = 0;
            try (InputStream in = conn.getInputStream(); OutputStream out = session.openWrite("lbmethod.apk", 0, total > 0 ? total : -1)) {
                byte[] chunk = new byte[64 * 1024];
                int n;
                int lastPct = -1;
                while ((n = in.read(chunk)) > 0) {
                    out.write(chunk, 0, n);
                    sha.update(chunk, 0, n);
                    done += n;
                    if (total > 0) {
                        final int pct = (int) Math.min(100, done * 100 / total);
                        if (pct != lastPct) {
                            lastPct = pct;
                            main.post(new Runnable() {
                                @Override
                                public void run() {
                                    progress.setProgress(pct);
                                }
                            });
                        }
                    }
                }
                session.fsync(out);
            }
            if (!release.sha256.isEmpty() && !release.sha256.equals(hex(sha.digest()))) {
                throw new SecurityException("La descarga no coincide con la versión publicada.");
            }

            Intent status = new Intent(activity, MainActivity.class).setAction(ACTION_INSTALL_STATUS);
            PendingIntent callback = PendingIntent.getActivity(activity, sessionId, status,
                PendingIntent.FLAG_UPDATE_CURRENT | FLAG_MUTABLE);
            session.commit(callback.getIntentSender());
            session.close();
            return null;
        } catch (SecurityException e) {
            abandon(session);
            return "No se instaló la actualización: la descarga no coincide con la versión publicada. Inténtalo más tarde.";
        } catch (Exception e) {
            abandon(session);
            return "No se pudo descargar la actualización. Revisa tu internet e inténtalo más tarde.";
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static void abandon(PackageInstaller.Session session) {
        if (session == null) return;
        try {
            session.abandon();
        } catch (Exception ignored) {
            // ya cerrada
        }
    }

    /** Respuesta del instalador de Android (llega a MainActivity.onNewIntent). */
    void onInstallStatus(Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = (Intent) intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm == null) return;
            try {
                activity.startActivity(confirm); // confirmación propia de Android: «¿Quieres actualizar esta app?»
            } catch (ActivityNotFoundException e) {
                toast("No se pudo abrir el instalador de Android.");
            }
        } else if (status == PackageInstaller.STATUS_SUCCESS) {
            toast("LB METHOD se actualizó.");
        } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) {
            toast("Actualización cancelada. Puedes instalarla después desde «Tu cuenta» → «Buscar actualizaciones».");
        } else if (status == PackageInstaller.STATUS_FAILURE_CONFLICT || status == PackageInstaller.STATUS_FAILURE_INCOMPATIBLE) {
            toast("Android no aceptó la actualización (firma distinta). Descarga la app de nuevo desde la página de inicio.");
        } else if (status == PackageInstaller.STATUS_FAILURE_STORAGE) {
            toast("No hay espacio suficiente en el teléfono para la actualización.");
        } else {
            toast("No se pudo instalar la actualización. Inténtalo más tarde.");
        }
    }

    private static String hex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    private void toast(String text) {
        Toast.makeText(activity, text, Toast.LENGTH_LONG).show();
    }
}
