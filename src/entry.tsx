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
const Page = lazy(() =>
  params.get('view') === 'scope'
    ? import('./App.tsx')
    : library
      ? import('./discover/Explore.tsx')
      : import('./studio/Studio.tsx'),
)
createRoot(document.getElementById('root')!).render(
  <Recovery>
    <Suspense fallback={<div className="loading">WaveBoard</div>}>
      <Page />
    </Suspense>
  </Recovery>,
)
