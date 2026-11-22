import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/fredoka'
import '@fontsource-variable/nunito'
import './index.css'
import App from './App.tsx'
import { StateProvider } from './state/index.ts'
import { DemoTimeControl } from './ui/DemoTimeControl.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StateProvider>
      <App />
      <DemoTimeControl />
    </StateProvider>
  </StrictMode>,
)
