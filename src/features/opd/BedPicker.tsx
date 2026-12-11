import { Grid, Select, Text } from '@mantine/core'
import { useState } from 'react'
import type { BedOption } from '@/types/opd'

/**
 * Ward → Room → Bed from the Room master (App modifications, 11-Dec). Only free beds can be
 * chosen (the current one stays choosable when moving a patient). Casualty wards come first.
 */
export function BedPicker({
  beds,
  value,
  onChange,
  currentBedId,
  error,
}: {
  beds: BedOption[]
  value: string | null | undefined
  onChange: (bedId: string | null) => void
  currentBedId?: string | null
  error?: string
}) {
  const selected = beds.find((b) => b.id === value)
  const [wardPick, setWardPick] = useState<string | null>(null)
  const [roomPick, setRoomPick] = useState<string | null>(null)
  const wardId = selected?.wardId ?? wardPick
  const roomKey = selected ? `${selected.wardId}|${selected.roomNo}` : roomPick
  const usable = (b: BedOption) => !b.occupiedByEmgNo || b.id === currentBedId

  const wards = [...new Map(beds.map((b) => [b.wardId, { value: b.wardId, label: `${b.wardName}${b.casualtyWard ? ' (casualty)' : ''}` }])).values()]
  const rooms = [...new Map(beds.filter((b) => b.wardId === wardId).map((b) => [`${b.wardId}|${b.roomNo}`, { value: `${b.wardId}|${b.roomNo}`, label: `${b.roomName} ${b.roomNo}` }])).values()]
  const roomBeds = beds.filter((b) => `${b.wardId}|${b.roomNo}` === roomKey)
  const free = beds.filter(usable).length

  if (!beds.length)
    return (
      <Text size="xs" c="dimmed">
        No beds yet. Add wards, rooms and beds in Masters → Room master.
      </Text>
    )

  return (
    <Grid gap="xs">
      <Grid.Col span={4}>
        <Select
          label="Ward"
          placeholder="No bed"
          data={wards}
          value={wardId ?? null}
          clearable
          onChange={(v) => {
            setWardPick(v)
            setRoomPick(null)
            onChange(null)
          }}
          description={`${free} bed${free === 1 ? '' : 's'} free`}
        />
      </Grid.Col>
      <Grid.Col span={4}>
        <Select
          label="Room"
          data={rooms}
          value={roomKey ?? null}
          disabled={!wardId}
          onChange={(v) => {
            setWardPick(wardId ?? null)
            setRoomPick(v)
            onChange(null)
          }}
          mt={22}
        />
      </Grid.Col>
      <Grid.Col span={4}>
        <Select
          label="Bed"
          data={roomBeds.map((b) => ({ value: b.id, label: usable(b) ? `Bed ${b.bedNo}` : `Bed ${b.bedNo} (${b.occupiedByEmgNo})`, disabled: !usable(b) }))}
          value={value ?? null}
          disabled={!roomKey}
          onChange={(v) => {
            if (selected) {
              setWardPick(selected.wardId)
              setRoomPick(`${selected.wardId}|${selected.roomNo}`)
            }
            onChange(v)
          }}
          error={error}
          mt={22}
        />
      </Grid.Col>
    </Grid>
  )
}
