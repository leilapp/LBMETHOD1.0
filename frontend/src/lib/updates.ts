/**
 * Versiones nuevas de LB METHOD.
 * - Pantallas (navegador, app instalada desde el navegador y app de Android): cada publicación genera /version.json con
 *   su huella. Si ya no coincide con la de esta pantalla, se ofrece «Actualizar» (recargar). Nunca se recarga sola, para no
 *   interrumpir a nadie a mitad de un registro.
 * - App de Android (APK): desde la versión 1.4 la propia app revisa /descargar/version.json, pregunta y se actualiza.
 *   Las versiones anteriores no saben hacerlo; a esas se les ofrece descargar la nueva una vez.
 */

export interface AndroidUpdateBridge {
  appVersionCode?: () => number
  appVersionName?: () => string
  checkForUpdate?: () => void
}

export interface ApkVersion {
  versionCode: number
  versionName: string
}

export const androidBridge = () => (window as unknown as { LBAndroid?: AndroidUpdateBridge }).LBAndroid

/** Dentro de la app de Android (cualquier versión). */
export const isAndroidApp = () => /LBMETHODAndroid/.test(navigator.userAgent)

/** La app de Android ya sabe actualizarse sola (versión 1.4 o más nueva). */
export const androidAppUpdatesItself = () => typeof androidBridge()?.checkForUpdate === 'function'

/** ¿Hay pantallas más nuevas publicadas que las que se están mostrando? */
export async function webUpdateAvailable(current: string = __LB_BUILD__): Promise<boolean> {
  try {
    const res = await fetch('/version.json', { cache: 'no-store', credentials: 'omit' })
    if (!res.ok) return false
    const data = (await res.json()) as { build?: unknown }
    return typeof data.build === 'string' && data.build !== '' && data.build !== current
  } catch {
    return false // sin señal o en desarrollo: no se avisa nada
  }
}

/** Última APK publicada (la escribe android/build-apk.sh junto con la APK). */
export async function latestApk(): Promise<ApkVersion | null> {
  try {
    const res = await fetch('/descargar/version.json', { cache: 'no-store', credentials: 'omit' })
    if (!res.ok) return null
    const data = (await res.json()) as Partial<ApkVersion>
    if (typeof data.versionCode !== 'number' || typeof data.versionName !== 'string') return null
    return { versionCode: data.versionCode, versionName: data.versionName }
  } catch {
    return null
  }
}

/**
 * Enlace para que una app de Android vieja descargue la nueva. Esas versiones solo abren fuera (en Chrome) los enlaces que
 * no son https de la app; Chrome sube «http» a «https» por sí solo en los dominios .dev, y descarga el archivo.
 */
export function legacyApkDownloadUrl(origin: string = window.location.origin) {
  return origin.replace(/^https:/, 'http:') + '/descargar/lbmethod.apk'
}
