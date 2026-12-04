import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { trainerApi } from '../../api/endpoints'
import { routinesApi } from '../../api/routines'
import { Alert, Button, LoadingState, Modal, SelectField, TextField } from '../../components/ui'
import { routineKeys } from './routineQueries'

/**
 * Plantillas (04/12/2026): copia una plantilla o una rutina como base para un cliente. Se crea una rutina nueva en
 * borrador, solo para ese cliente; la entrenadora la ajusta en el constructor y, al publicarla, se le ofrece asignársela.
 * El original no cambia y nada se genera solo.
 */
export function CopyForClientModal({ routineId, routineName, isTemplate, onClose }: { routineId: number; routineName: string; isTemplate: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const clients = useQuery({ queryKey: ['trainer', 'clients'], queryFn: trainerApi.clients })
  const active = (clients.data ?? []).filter((c) => c.status === 'Active').sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, 'es'))
  const [clientId, setClientId] = useState('')
  const [name, setName] = useState('')
  const [touched, setTouched] = useState(false)
  const client = active.find((c) => String(c.id) === clientId)

  const copy = useMutation({
    mutationFn: () => routinesApi.copy(routineId, 1, name.trim()),
    onSuccess: async ({ id }) => {
      await qc.invalidateQueries({ queryKey: routineKeys.all })
      navigate(`/entrenadora/rutinas/${id}/editar?cliente=${clientId}`)
    },
  })

  return (
    <Modal title="Copiar para un cliente" onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          setTouched(true)
          if (client && name.trim()) copy.mutate()
        }}
        noValidate
      >
        <p className="muted">
          Se crea una rutina nueva con el contenido de «{routineName}», solo para tu cliente. La ajustas en el constructor y al publicarla te
          ofrece asignársela. {isTemplate ? 'La plantilla' : 'La rutina original'} no cambia.
        </p>
        {copy.error && <Alert kind="error">{copy.error.message}</Alert>}
        {clients.isPending ? (
          <LoadingState />
        ) : clients.error ? (
          <Alert kind="error">{clients.error.message}</Alert>
        ) : (
          <SelectField
            label="Cliente"
            required
            value={clientId}
            onChange={(e) => {
              const next = active.find((c) => String(c.id) === e.target.value)
              setClientId(e.target.value)
              // El nombre sugerido sigue al cliente mientras no lo hayan cambiado a mano.
              if (next && (!name.trim() || active.some((c) => name === suggested(routineName, c.firstName)))) setName(suggested(routineName, next.firstName))
            }}
            error={touched && !client ? 'Elige un cliente.' : undefined}
          >
            <option value="">Elige un cliente</option>
            {active.map((c) => (
              <option key={c.id} value={c.id}>
                {c.firstName} {c.lastName}
                {c.currentProgram ? ` (ahora: ${c.currentProgram})` : ''}
              </option>
            ))}
          </SelectField>
        )}
        <TextField label="Nombre de la rutina nueva" required maxLength={150} value={name} onChange={(e) => setName(e.target.value)} error={touched && !name.trim() ? 'Escribe el nombre.' : undefined} />
        <div className="form__actions">
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={copy.isPending}>
            Copiar y abrir constructor
          </Button>
        </div>
      </form>
    </Modal>
  )
}

const suggested = (routineName: string, firstName: string) => `${routineName} · ${firstName}`.slice(0, 150)
