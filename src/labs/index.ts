import { core } from './core.ts'
import { advanced } from './advanced.ts'
import { serial } from './serial.ts'
import { video } from './video.ts'

import { pulseLab } from '../pulse/index.ts'
import { formalLab } from '../formal/index.ts'
import { streamLab } from '../stream/index.ts'
export const labs = [...core, ...advanced, ...serial, ...video, pulseLab, formalLab, streamLab]
