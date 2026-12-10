import { useEffect, useState } from 'react'
import { Download, RefreshCw, X } from 'lucide-react'
import {
  androidAppUpdatesItself,
  androidBridge,
  isAndroidApp,
  latestApk,
  legacyApkDownloadUrl,
  webUpdateAvailable,
  type ApkVersion,
} from '../lib/updates'

const CHECK_EVERY_MS = 15 * 60 * 1000

/**
 * Aviso «Hay una versión nueva» en todas las pantallas. Siempre pregunta: la persona decide cuándo actualizar.
 * - Pantallas nuevas publicadas → botón «Actualizar» (recarga).
 * - App de Android anterior a la 1.4 → botón para descargar la nueva (desde la 1.4 la app pregunta e instala sola).
 */
export function UpdateNotice({ enabled = import.meta.env.PROD }: { enabled?: boolean }) {
  const [web, setWeb] = useState(false)
  const [apk, setApk] = useState<ApkVersion | null>(null)
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    if (!enabled) return
    let alive = true
    const check = async () => {
      if (document.visibilityState === 'hidden') return
      if (await webUpdateAvailable()) {
        if (alive) setWeb(true)
      }
    }
    if (isAndroidApp() && !androidAppUpdatesItself()) {
      void latestApk().then((v) => alive && v && setApk(v))
    }
    const timer = window.setInterval(check, CHECK_EVERY_MS)
    const onVisible = () => void check()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    return () => {
      alive = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
    }
  }, [enabled])

  if (hidden || (!web && !apk)) return null

  return (
    <div className="update-notice" role="status">
      <span className="icon-chip icon-chip--gold" aria-hidden="true">
        {apk ? <Download size={18} /> : <RefreshCw size={18} />}
      </span>
      <div className="update-notice__text">
        {apk ? (
          <>
            <strong>Hay una versión nueva de la app ({apk.versionName}).</strong>
            <span>Descárgala e instálala una vez; después la app te avisará y se actualizará sola.</span>
          </>
        ) : (
          <>
            <strong>Hay una versión nueva de LB METHOD.</strong>
            <span>Toca «Actualizar» cuando termines lo que estás haciendo.</span>
          </>
        )}
      </div>
      <div className="update-notice__actions">
        {apk ? (
          <a className="btn btn--primary" href={legacyApkDownloadUrl()}>
            Descargar
          </a>
        ) : (
          <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
            Actualizar
          </button>
        )}
        <button type="button" className="btn btn--ghost update-notice__close" aria-label="Más tarde" onClick={() => setHidden(true)}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

/** En «Tu cuenta», dentro de la app de Android 1.4 o más nueva: versión instalada y «Buscar actualizaciones». */
export function AndroidAppVersion() {
  if (!androidAppUpdatesItself()) return null
  const bridge = androidBridge()
  const name = bridge?.appVersionName?.()
  return (
    <button type="button" className="btn btn--secondary btn--block" onClick={() => bridge?.checkForUpdate?.()}>
      <RefreshCw size={16} aria-hidden="true" />
      Buscar actualizaciones{name ? ` (app ${name})` : ''}
    </button>
  )
}
