import { useEffect, useRef, useState } from 'react'

/**
 * Animated 3D school behind the admin login form; fills its parent. The 3D code
 * is loaded only here, so the monitor and teacher pages never download it. If it
 * cannot run, the sky-coloured background stays.
 */
export default function SchoolBackground() {
  const containerRef = useRef(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let stop = () => {}
    import('./schoolScene')
      .then(({ startSchoolScene }) => {
        if (controller.signal.aborted) return undefined
        return startSchoolScene(containerRef.current, { signal: controller.signal })
      })
      .then((stopScene) => {
        if (!stopScene) return
        if (controller.signal.aborted) {
          stopScene()
          return
        }
        stop = stopScene
        setReady(true)
      })
      .catch((err) => {
        if (!controller.signal.aborted) console.warn('[AdminLogin] 3D background unavailable:', err)
      })
    return () => {
      controller.abort()
      stop()
    }
  }, [])

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 overflow-hidden bg-gradient-to-b from-[#7f9dfb] via-[#cfe3ff] to-[#e8f1ff] pointer-events-none select-none"
    >
      <div
        ref={containerRef}
        className={`absolute inset-0 transition-opacity duration-700 ${ready ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  )
}
