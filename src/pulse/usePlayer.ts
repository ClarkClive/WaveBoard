import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { phaseAt, stepAtPhase, type Bar } from './engine.ts'
import { sampleRate } from './audio.ts'

type Playback = {
  context: AudioContext
  source?: AudioBufferSourceNode
  frame?: number
}

// The audio clock is authoritative. The display can drop frames without
// shifting a beat. Each fresh play request requires an explicit user gesture.
export function usePlayer(bar?: Bar, pcm?: Float32Array) {
  const current = useRef<Playback | undefined>(undefined)
  const pointer = useRef<HTMLDivElement>(null)
  const offset = useRef(0)
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)

  const release = useCallback(() => {
    const active = current.current
    if (!active) return
    current.current = undefined
    if (active.frame !== undefined) cancelAnimationFrame(active.frame)
    active.context.onstatechange = null
    active.source?.stop()
    active.source?.disconnect()
    void active.context.close().catch(() => {})
  }, [])
  const pause = useCallback(() => {
    release()
    setPlaying(false)
  }, [release])
  const position = useCallback((phase: number) => {
    offset.current = phase
    if (pointer.current) pointer.current.style.left = phase * 100 + '%'
  }, [])
  const select = useCallback(
    (index: number) => {
      pause()
      setStep(index)
      position(bar ? phaseAt(bar, index) : 0)
    },
    [bar, pause, position],
  )

  useEffect(() => {
    const hide = () => {
      if (document.hidden) pause()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', pause)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', pause)
      release()
    }
  }, [pause, release])

  const align = useEffectEvent(() => position(bar ? phaseAt(bar, step) : 0))
  useEffect(() => {
    pause()
    setFailed(false)
    align()
  }, [bar, pcm, pause])

  async function toggle() {
    if (current.current) return pause()
    if (!bar || !pcm || document.hidden) return
    setFailed(false)
    let active: Playback | undefined
    try {
      active = { context: new AudioContext() }
      current.current = active
      setPlaying(true)
      const { context } = active
      await context.resume()
      if (current.current !== active) return
      if (context.state !== 'running') throw Error('Audio suspended')
      const buffer = context.createBuffer(1, pcm.length, sampleRate)
      buffer.getChannelData(0).set(pcm)
      const source = context.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.connect(context.destination)
      const start = context.currentTime
      const phase = offset.current
      source.start(start, phase * buffer.duration)
      active.source = source
      context.onstatechange = () => {
        if (active === current.current && context.state !== 'running') pause()
      }
      let last = step
      function paint() {
        if (!active || active !== current.current || !bar) return
        const now = (phase + (context.currentTime - start) / buffer.duration) % 1
        position(now)
        const index = stepAtPhase(bar, now)
        if (index !== last) setStep((last = index))
        active.frame = requestAnimationFrame(paint)
      }
      paint()
    } catch {
      if (current.current === active) {
        pause()
        setFailed(true)
      }
    }
  }

  return { playing, failed, pointer, step, select, toggle }
}
