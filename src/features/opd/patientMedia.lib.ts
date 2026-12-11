import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import { patientDocumentBlob } from '@/api/patients'

/** Shrinks a photo to at most `maxSide` px as JPEG, well under the 2 MB limit. */
export async function compressImage(source: Blob | HTMLCanvasElement, maxSide = 640, quality = 0.85): Promise<Blob> {
  let canvas: HTMLCanvasElement
  if (source instanceof HTMLCanvasElement) canvas = source
  else {
    const url = URL.createObjectURL(source)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new window.Image()
        i.onload = () => resolve(i)
        i.onerror = () => reject(new Error('Not an image'))
        i.src = url
      })
      canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      canvas.getContext('2d')?.drawImage(img, 0, 0)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  const scale = Math.min(1, maxSide / Math.max(canvas.width, canvas.height))
  const out = document.createElement('canvas')
  out.width = Math.max(1, Math.round(canvas.width * scale))
  out.height = Math.max(1, Math.round(canvas.height * scale))
  out.getContext('2d')?.drawImage(canvas, 0, 0, out.width, out.height)
  return new Promise((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read the photo'))), 'image/jpeg', quality))
}

/** Object URL for a blob, revoked when it changes or the component goes. */
export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob])
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )
  return url
}

/** A saved document's bytes, fetched with the signed-in user's token. */
export function useDocumentBlob(patientId: string | null | undefined, docId: string | null | undefined): Blob | null {
  const { data } = useQuery({
    queryKey: ['patientDocument', patientId, docId],
    queryFn: () => patientDocumentBlob(patientId!, docId!),
    enabled: !!patientId && !!docId,
    staleTime: Infinity,
    retry: false,
  })
  return data ?? null
}
