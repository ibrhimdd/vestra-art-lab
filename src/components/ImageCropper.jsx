import { useRef } from 'react'
import { clampCrop, ratioValue } from '../modules/files/fileUtils'

const clamp01 = value => Math.min(1, Math.max(0, value))

// إطار قص تفاعلي: اسحب من داخل الإطار للتحريك، ومن الزوايا لتغيير الحجم.
// القيم محفوظة كنسب (0..1) من الصورة الأصلية حتى تبقى صحيحة مع أي مقاس عرض.
export default function ImageCropper({ src, naturalWidth, naturalHeight, crop, ratio = 'free', onChange }) {
  const boxRef = useRef(null)

  const normRatio = () => {
    const value = ratioValue(ratio)
    if (!value || !naturalWidth || !naturalHeight) return null
    return value * (naturalHeight / naturalWidth)
  }

  const beginDrag = (event, mode, handle) => {
    if (!boxRef.current) return
    event.preventDefault()
    event.stopPropagation()
    const bounds = boxRef.current.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return
    const startX = event.clientX
    const startY = event.clientY
    const start = { ...crop }
    const lockedRatio = normRatio()

    const move = (moveEvent) => {
      const dx = (moveEvent.clientX - startX) / bounds.width
      const dy = (moveEvent.clientY - startY) / bounds.height
      if (mode === 'move') {
        onChange({
          ...start,
          x: Math.min(1 - start.width, clamp01(start.x + dx)),
          y: Math.min(1 - start.height, clamp01(start.y + dy)),
        })
        return
      }
      let next = { ...start }
      if (handle.includes('e')) next.width = start.width + dx
      if (handle.includes('s')) next.height = start.height + dy
      if (handle.includes('w')) { next.width = start.width - dx; next.x = start.x + dx }
      if (handle.includes('n')) { next.height = start.height - dy; next.y = start.y + dy }
      if (lockedRatio) {
        next.height = next.width / lockedRatio
        if (handle.includes('n')) next.y = start.y + start.height - next.height
      }
      next = clampCrop(next, lockedRatio)
      if (next.x + next.width > 1) next.width = 1 - next.x
      if (next.y + next.height > 1) next.height = 1 - next.y
      if (lockedRatio) next.height = Math.min(next.height, next.width / lockedRatio)
      onChange(next)
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  return <div className="ft-cropper">
    <div className="ft-crop-stage" ref={boxRef}>
      <img src={src} alt="معاينة الصورة المختارة" draggable={false} />
      <div
        className="ft-crop-box"
        style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.width * 100}%`, height: `${crop.height * 100}%` }}
        onPointerDown={event => beginDrag(event, 'move')}
        role="presentation"
      >
        <span className="ft-crop-grid" />
        {['nw', 'ne', 'sw', 'se'].map(handle => <span
          key={handle}
          className={`ft-handle ft-handle-${handle}`}
          onPointerDown={event => beginDrag(event, 'resize', handle)}
          role="presentation"
        />)}
      </div>
    </div>
    <p className="ft-crop-hint">اسحب من داخل الإطار لتحريكه، ومن الزوايا لتغيير حجمه.</p>
  </div>
}
