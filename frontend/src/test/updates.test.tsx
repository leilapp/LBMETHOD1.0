import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { legacyApkDownloadUrl, webUpdateAvailable } from '../lib/updates'
import { AndroidAppVersion, UpdateNotice } from '../components/UpdateNotice'

const realUA = navigator.userAgent
function setUA(ua: string) {
  Object.defineProperty(window.navigator, 'userAgent', { value: ua, configurable: true })
}
function mockFetch(routes: Record<string, unknown>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    const body = routes[url]
    return body === undefined ? new Response('no', { status: 404 }) : new Response(JSON.stringify(body), { status: 200 })
  })
}

afterEach(() => {
  cleanup()
  delete (window as unknown as { LBAndroid?: unknown }).LBAndroid
  setUA(realUA)
  vi.restoreAllMocks()
})

describe('versión nueva de las pantallas', () => {
  it('compara la huella publicada con la de esta pantalla', async () => {
    mockFetch({ '/version.json': { build: 'nueva' } })
    expect(await webUpdateAvailable('vieja')).toBe(true)
    expect(await webUpdateAvailable('nueva')).toBe(false)
  })

  it('sin señal no avisa nada', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('sin red'))
    expect(await webUpdateAvailable('vieja')).toBe(false)
  })

  it('al volver a la app con una versión nueva publicada ofrece «Actualizar» (no recarga sola)', async () => {
    mockFetch({ '/version.json': { build: 'otra-publicacion' } })
    render(<UpdateNotice enabled />)
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent(document, new Event('visibilitychange'))
    expect(await screen.findByText('Hay una versión nueva de LB METHOD.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Actualizar' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Más tarde' }))
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('app de Android', () => {
  it('una app vieja (sin actualizador) recibe el enlace para descargar la nueva fuera de la app', async () => {
    setUA('Mozilla/5.0 (Linux; Android 14) LBMETHODAndroid/1.0')
    ;(window as unknown as { LBAndroid: unknown }).LBAndroid = { saveFile: vi.fn() }
    mockFetch({ '/descargar/version.json': { versionCode: 5, versionName: '1.4' } })
    render(<UpdateNotice enabled />)
    expect(await screen.findByText('Hay una versión nueva de la app (1.4).')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Descargar' })).toHaveAttribute('href', `http://${window.location.host}/descargar/lbmethod.apk`)
  })

  it('la app 1.4 o más nueva se encarga sola: no hay aviso en la página y «Tu cuenta» ofrece buscar actualizaciones', async () => {
    setUA('Mozilla/5.0 (Linux; Android 14) LBMETHODAndroid/1.4')
    const checkForUpdate = vi.fn()
    ;(window as unknown as { LBAndroid: unknown }).LBAndroid = { checkForUpdate, appVersionName: () => '1.4' }
    const fetch = mockFetch({ '/descargar/version.json': { versionCode: 5, versionName: '1.4' } })
    render(
      <>
        <UpdateNotice enabled />
        <AndroidAppVersion />
      </>,
    )
    expect(fetch).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Buscar actualizaciones (app 1.4)' }))
    expect(checkForUpdate).toHaveBeenCalledOnce()
  })

  it('en el navegador no aparece «Buscar actualizaciones»', () => {
    render(<AndroidAppVersion />)
    expect(screen.queryByRole('button', { name: /Buscar actualizaciones/ })).toBeNull()
  })

  it('el enlace para apps viejas usa http (Chrome lo sube a https en dominios .dev)', () => {
    expect(legacyApkDownloadUrl('https://lbmethod1-0.le1.workers.dev')).toBe('http://lbmethod1-0.le1.workers.dev/descargar/lbmethod.apk')
  })
})
