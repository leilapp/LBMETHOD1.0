import { lazy, Suspense, useState, type ComponentType } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell, type NavItem } from '../layouts/AppShell'
import { ChangePasswordPage, LoginPage } from '../features/auth/AuthPages'
import { RedirectHome, RequireRole } from './guards'
import { createQueryClient } from './queryClient'
import { LoadingState } from '../components/ui'
import {
  Activity,
  CalendarDays,
  ClipboardList,
  Dumbbell,
  History,
  House,
  Settings,
  TrendingUp,
  UserRound,
  Users,
} from 'lucide-react'

/**
 * Cada sección se descarga solo cuando se abre: quien entra como clienta no descarga las pantallas de la entrenadora,
 * y al revés. Iniciar sesión y cambiar contraseña se cargan de inmediato.
 * ComponentType<any>: cualquier pantalla, con sus propias propiedades.
 */
function page<M extends Record<K, ComponentType<any>>, K extends keyof M>(load: () => Promise<M>, name: K) {
  return lazy(async () => ({ default: (await load())[name] }))
}
const ClientDetailPage = page(() => import('../features/clients/ClientPages'), 'ClientDetailPage')
const ClientProfileFormPage = page(() => import('../features/clients/ClientPages'), 'ClientProfileFormPage')
const ClientsPage = page(() => import('../features/trainer/TrainerPages'), 'ClientsPage')
const TrainerDashboardPage = page(() => import('../features/trainer/TrainerPages'), 'TrainerDashboardPage')
const TrainerSettingsPage = page(() => import('../features/trainer/TrainerPages'), 'TrainerSettingsPage')
const PortalHomePage = page(() => import('../features/portal/PortalPages'), 'PortalHomePage')
const PortalProfilePage = page(() => import('../features/portal/PortalPages'), 'PortalProfilePage')
const PortalRoutinePage = page(() => import('../features/portal/TrainingPages'), 'PortalRoutinePage')
const PortalSessionsPage = page(() => import('../features/portal/TrainingPages'), 'PortalSessionsPage')
const SessionPage = page(() => import('../features/portal/TrainingPages'), 'SessionPage')
const LibraryPage = page(() => import('../features/library/LibraryPage'), 'LibraryPage')
const EditExercisePage = page(() => import('../features/library/ExerciseFormPage'), 'EditExercisePage')
const NewExercisePage = page(() => import('../features/library/ExerciseFormPage'), 'NewExercisePage')
const ExerciseDetailPage = page(() => import('../features/library/ExerciseDetailPage'), 'ExerciseDetailPage')
const ImportExportPage = page(() => import('../features/library/ImportExportPage'), 'ImportExportPage')
const RoutineListPage = page(() => import('../features/routines/RoutinesPages'), 'RoutineListPage')
const RoutinePage = page(() => import('../features/routines/RoutinesPages'), 'RoutinePage')
const RoutineBuilderPage = page(() => import('../features/routines/RoutineBuilderPage'), 'RoutineBuilderPage')
const ClientTrackingPage = page(() => import('../features/tracking/TrackingPages'), 'ClientTrackingPage')
const PortalProgressPage = page(() => import('../features/tracking/TrackingPages'), 'PortalProgressPage')
const TrackingOverviewPage = page(() => import('../features/tracking/TrackingPages'), 'TrackingOverviewPage')
const TrainerSessionPage = page(() => import('../features/tracking/TrackingPages'), 'TrainerSessionPage')
const PortalCalendarPage = page(() => import('../features/tracking/CalendarPages'), 'PortalCalendarPage')
const TrainerCalendarPage = page(() => import('../features/tracking/CalendarPages'), 'TrainerCalendarPage')

// «primary»: va en la barra inferior del teléfono (máximo 4); el resto queda en «Más».
const trainerNav: NavItem[] = [
  { to: '/entrenadora', label: 'Inicio', icon: House, primary: true, end: true },
  { to: '/entrenadora/clientes', label: 'Clientes', icon: Users, primary: true },
  { to: '/entrenadora/biblioteca', label: 'Ejercicios', icon: Dumbbell, primary: true },
  // Rutinas y plantillas son una sola sección con pestañas.
  { to: '/entrenadora/rutinas', label: 'Rutinas', icon: ClipboardList, primary: true, also: ['/entrenadora/plantillas'] },
  { to: '/entrenadora/calendario', label: 'Calendario', icon: CalendarDays },
  { to: '/entrenadora/seguimiento', label: 'Seguimiento', icon: Activity },
  { to: '/entrenadora/configuracion', label: 'Configuración', icon: Settings },
]

const clientNav: NavItem[] = [
  { to: '/portal', label: 'Inicio', icon: House, primary: true, end: true },
  { to: '/portal/rutina', label: 'Mi rutina', short: 'Rutina', icon: Dumbbell, primary: true },
  // Historial = lista de entrenamientos + calendario (dos pestañas de la misma sección).
  { to: '/portal/entrenamientos', label: 'Historial', icon: History, primary: true, also: ['/portal/calendario', '/portal/entrenamiento'] },
  { to: '/portal/progreso', label: 'Mi progreso', short: 'Progreso', icon: TrendingUp, primary: true },
]

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<RedirectHome />} />
      <Route path="/iniciar-sesion" element={<LoginPage />} />
      <Route path="/cambiar-contrasena" element={<ChangePasswordPage />} />

      <Route element={<RequireRole role="TRAINER" />}>
        <Route path="/entrenadora" element={<AppShell nav={trainerNav} areaLabel="Entrenadora" />}>
          <Route index element={<TrainerDashboardPage />} />
          <Route path="clientes" element={<ClientsPage />} />
          <Route path="clientes/:id" element={<ClientDetailPage />} />
          <Route path="clientes/:id/editar" element={<ClientProfileFormPage />} />
          <Route path="biblioteca" element={<LibraryPage />} />
          <Route path="biblioteca/nuevo" element={<NewExercisePage />} />
          <Route path="biblioteca/importar" element={<ImportExportPage />} />
          <Route path="biblioteca/ejercicios/:id" element={<ExerciseDetailPage />} />
          <Route path="biblioteca/ejercicios/:id/editar" element={<EditExercisePage />} />
          <Route path="rutinas" element={<RoutineListPage section="rutinas" />} />
          <Route path="rutinas/:id" element={<RoutinePage section="rutinas" />} />
          <Route path="rutinas/:id/editar" element={<RoutineBuilderPage section="rutinas" />} />
          <Route path="plantillas" element={<RoutineListPage section="plantillas" />} />
          <Route path="plantillas/:id" element={<RoutinePage section="plantillas" />} />
          <Route path="plantillas/:id/editar" element={<RoutineBuilderPage section="plantillas" />} />
          <Route path="clientes/:id/seguimiento" element={<ClientTrackingPage />} />
          <Route path="clientes/:id/entrenamientos/:sid" element={<TrainerSessionPage />} />
          <Route path="calendario" element={<TrainerCalendarPage />} />
          <Route path="seguimiento" element={<TrackingOverviewPage />} />
          <Route path="configuracion" element={<TrainerSettingsPage />} />
        </Route>
      </Route>

      <Route element={<RequireRole role="CLIENT" />}>
        <Route path="/portal" element={<AppShell nav={clientNav} areaLabel="Mi espacio" accountLink={{ to: '/portal/perfil', label: 'Mi perfil', icon: UserRound }} />}>
          <Route index element={<PortalHomePage />} />
          <Route path="rutina" element={<PortalRoutinePage />} />
          <Route path="entrenamientos" element={<PortalSessionsPage />} />
          <Route path="entrenamiento/:id" element={<SessionPage />} />
          <Route path="progreso" element={<PortalProgressPage />} />
          <Route path="calendario" element={<PortalCalendarPage />} />
          <Route path="perfil" element={<PortalProfilePage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  const [queryClient] = useState(createQueryClient)
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<LoadingState />}>
          <AppRoutes />
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
