import { createRoot } from 'react-dom/client'
import { lazy, Suspense } from 'react'
import { Recovery } from './Recovery.tsx'
import './style.css'

const params = new URL(location.href).searchParams
const product =
  params.has('lab') || params.has('challenge') || params.has('new') || params.get('view') === 'studio'
const Page = lazy(() =>
  params.get('view') === 'scope'
    ? import('./App.tsx')
    : product
      ? import('./studio/Studio.tsx')
      : import('./discover/Explore.tsx'),
)
createRoot(document.getElementById('root')!).render(
  <Recovery>
    <Suspense fallback={<div className="loading">WaveBoard</div>}>
      <Page />
    </Suspense>
  </Recovery>,
)
