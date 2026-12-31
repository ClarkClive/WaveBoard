export type Failure = {
  signal: string
  kind: string
  time: number
  sample: number
  timescale: string
  expected: string
  actual: string
}
export type Measurement = {
  outcome: 'fail' | 'pass' | 'unknown'
  reason:
    | 'same'
    | 'clean'
    | 'different'
    | 'compile'
    | 'run'
    | 'timeout'
    | 'trace'
    | 'invalid'
    | 'stopped'
    | 'tool'
  failure?: Failure
  detail?: string
}
export type Phase = 'baseline' | 'empty' | 'subset' | 'complement' | 'single'
export type Trial = Measurement & { number: number; phase: Phase; kept: number[]; durationMs: number }
export type Options = {
  budget?: number
  timeoutMs?: number
  signal?: AbortSignal
  onTrial?: (trial: Trial) => void
}
export type Reduction = {
  before: number
  after: number
  kept: number[]
  minimal: boolean
  status: 'minimal' | 'budget' | 'timeout' | 'stopped' | 'unknown' | 'no-failure'
  trials: Trial[]
  budget: number
  timeoutMs: number
  durationMs: number
  proof: { removed: number; trial: number; outcome: Measurement['outcome'] }[]
}
type Oracle = (candidate: readonly number[], phase: Phase, signal: AbortSignal) => Promise<Measurement>

// A failure means the *specified* observation was reproduced. A different error
// is not grounds for accepting a deletion. Unknown never proves necessity.
export async function ddmin(
  items: readonly number[],
  test: Oracle,
  options: Options = {},
): Promise<Reduction> {
  const { budget = 64, timeoutMs = 60000, signal, onTrial } = options
  if (!Number.isSafeInteger(budget) || budget < 1 || budget > 256) throw Error('Budget: 1–256')
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 300000)
    throw Error('Timeout: 1–300000 ms')
  if (
    items.length > 2048 ||
    new Set(items).size !== items.length ||
    items.some((n) => !Number.isSafeInteger(n))
  )
    throw Error('Use at most 2048 unique integer IDs.')
  const start = performance.now()
  const job = new AbortController()
  const interrupt = (reason: 'stopped' | 'timeout') => {
    if (!job.signal.aborted) job.abort(reason)
  }
  const cancel = () => interrupt('stopped')
  const expired = () => interrupt('timeout')
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(expired, timeoutMs)
  const halted = new Promise<Measurement>((resolve) => {
    job.signal.addEventListener(
      'abort',
      () => resolve({ outcome: 'unknown', reason: job.signal.reason }),
      { once: true },
    )
  })
  const trials: Trial[] = []
  const cache = new Map<string, Trial>()
  let best = [...items]
  let limit = false
  const ended = () => {
    if (performance.now() - start >= timeoutMs) expired()
    return job.signal.aborted || limit
  }
  async function probe(candidate: number[], phase: Phase) {
    if (ended()) return
    const key = candidate.join(',')
    const prior = cache.get(key)
    if (prior) return prior
    if (trials.length >= budget) {
      limit = true
      return
    }
    const before = performance.now()
    let observation: Measurement
    try {
      observation = await Promise.race([test(candidate, phase, job.signal), halted])
    } catch (error) {
      observation = { outcome: 'unknown', reason: 'tool', detail: String(error).slice(0, 256) }
    }
    if (ended()) observation = { outcome: 'unknown', reason: job.signal.reason }
    const trial: Trial = {
      ...observation,
      phase,
      number: trials.length + 1,
      kept: candidate,
      durationMs: Math.round(performance.now() - before),
    }
    cache.set(key, trial)
    trials.push(trial)
    if (trial.outcome === 'fail') best = candidate
    onTrial?.(trial)
    return trial
  }
  const finish = (): Reduction => {
    const base = trials[0]?.outcome
    const proof: Reduction['proof'] = []
    if (base === 'fail') {
      for (let i = 0; i < best.length; i++) {
        const trial = cache.get(best.filter((_, j) => j !== i).join(','))
        if (trial) proof.push({ removed: best[i], trial: trial.number, outcome: trial.outcome })
      }
    }
    const minimal =
      base === 'fail' && proof.length === best.length && proof.every((item) => item.outcome === 'pass')
    const status: Reduction['status'] = job.signal.aborted
      ? job.signal.reason
      : base === 'pass'
        ? 'no-failure'
        : minimal
          ? 'minimal'
          : limit
            ? 'budget'
            : 'unknown'
    return {
      before: items.length,
      after: best.length,
      kept: best,
      minimal: status === 'minimal',
      status,
      trials,
      budget,
      timeoutMs,
      durationMs: Math.round(performance.now() - start),
      proof,
    }
  }
  try {
    if ((await probe([...items], 'baseline'))?.outcome !== 'fail' || !best.length) return finish()
    await probe([], 'empty')
    // Try whole partitions before complements. At full granularity all
    // single deletions are tested, including for non-monotonic predicates.
    let n = 2
    search: while (best.length > 1 && !ended()) {
      const current = best
      n = Math.min(n, current.length)
      for (const subset of [true, false]) {
        if (subset && n === current.length && n > 2) continue
        for (let i = 0; i < n; i++) {
          const lo = Math.floor((i * current.length) / n),
            hi = Math.floor(((i + 1) * current.length) / n)
          const candidate = subset
            ? current.slice(lo, hi)
            : current.slice(0, lo).concat(current.slice(hi))
          const trial = await probe(
            candidate,
            subset ? 'subset' : n === current.length ? 'single' : 'complement',
          )
          if (!trial) break search
          if (trial.outcome === 'fail') {
            n = subset ? 2 : Math.max(2, n - 1)
            continue search
          }
        }
      }
      if (n === current.length) break
      n = Math.min(current.length, n * 2)
    }
    return finish()
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}
