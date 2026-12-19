export const taka = (v) => (v == null ? '—' : `৳${Math.round(Number(v)).toLocaleString('en-IN')}`)

export function timeAgo(iso) {
  if (!iso) return ''
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'just now'
  const m = s / 60, h = m / 60, d = h / 24
  if (m < 60) return `${Math.floor(m)} min ago`
  if (h < 24) return `${Math.floor(h)} h ago`
  if (d < 30) return `${Math.floor(d)} day${Math.floor(d) === 1 ? '' : 's'} ago`
  if (d < 365) return `${Math.floor(d / 30)} mo ago`
  return `${Math.floor(d / 365)} y ago`
}

export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

/** Shrinks a photo in the browser before uploading (saves mobile data). */
export function resizeImage(file, max = 1200, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * scale)
      c.height = Math.round(img.height * scale)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      c.toBlob((b) => (b ? resolve(new File([b], 'photo.jpg', { type: 'image/jpeg' })) : reject(new Error('Could not read image'))), 'image/jpeg', quality)
    }
    img.onerror = () => reject(new Error('Could not read image'))
    img.src = url
  })
}
