import { groupBuses, parseVCD } from './vcd.ts'
self.onmessage = async ({ data }: MessageEvent<Blob>) => {
  try {
    const trace = parseVCD(await data.text())
    trace.signals.unshift(...groupBuses(trace.signals))
    self.postMessage({ trace })
  } catch (error) {
    self.postMessage({ error: String(error instanceof Error ? error.message : error) })
  }
}
