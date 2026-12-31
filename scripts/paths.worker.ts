import { parentPort, workerData } from 'node:worker_threads'
import { analyzePaths } from '../src/paths/engine.ts'
const { sources, top } = workerData
parentPort!.postMessage(await analyzePaths(sources, top))
