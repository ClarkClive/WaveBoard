import { parentPort, workerData } from 'node:worker_threads'
import { prove } from '../src/formal/engine.ts'
const { sources, reference, candidate } = workerData
parentPort!.postMessage(await prove(sources, reference, candidate))
