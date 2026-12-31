import { createRoot } from 'react-dom/client'
import Studio from './studio/Studio.tsx'
import './style.css'
import './studio/studio.css'
import './studio/small.css'
createRoot(document.getElementById('root')!).render(<Studio />)
