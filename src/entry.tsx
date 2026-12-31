import { createRoot } from 'react-dom/client'
import { lazy, Suspense } from 'react'
import { Recovery } from './Recovery.tsx'
import './style.css'

const params = new URL(location.href).searchParams
const library =
  !params.has('lab') &&
  !params.has('challenge') &&
  (params.has('scene') ||
    ['library', 'explore', 'projects', 'challenges'].includes(params.get('view') ?? ''))
const direct = ['lab', 'new', 'resume', 'challenge', 'tool', 'panel'].some((key) => params.has(key))
let start = params.get('view')
if (!start && !library && !direct) {
  try {
    const last = localStorage.getItem('wb:start')
    if (last === 'studio' || last === 'learn') start = last
  } catch {
    /* Show the picker without storage. */
  }
}
const Page = lazy(() =>
  params.get('view') === 'scope'
    ? import('./App.tsx')
    : library
      ? import('./discover/Explore.tsx')
      : direct || start === 'studio'
        ? import('./studio/Studio.tsx')
        : start === 'learn'
          ? import('./learn/Learn.tsx')
          : import('./portal/Portal.tsx'),
)
createRoot(document.getElementById('root')!).render(
  <Recovery>
    <Suspense fallback={<div className="loading">WaveBoard</div>}>
      <Page />
    </Suspense>
  </Recovery>,
)
