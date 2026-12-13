import type { RouteObject } from 'react-router-dom'
import { Shell } from '@/components/shell/Shell'
import Doc from '@/pages/Doc'
import Ask from '@/pages/Ask'
import AiUsage from '@/pages/AiUsage'
import Docs from '@/pages/Docs'
import Home from '@/pages/Home'
import Native from '@/pages/Native'
import NativeGroup from '@/pages/NativeGroup'
import Natives from '@/pages/Natives'
import NotFound from '@/pages/NotFound'
import Roadmap from '@/pages/Roadmap'
import SharedChat from '@/pages/SharedChat'
import Tools from '@/pages/Tools'
import Vehicles from '@/pages/Vehicles'

/** Árbol de rutas. Cada `to` de `config/nav.ts` debe resolver acá (lo prueba routes.test.ts). */
export const routes: RouteObject[] = [
  {
    element: <Shell />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/docs', element: <Docs /> },
      { path: '/docs/:slug', element: <Doc /> },
      { path: '/natives', element: <Natives /> },
      { path: '/natives/ns/:group', element: <NativeGroup /> },
      { path: '/natives/:slug', element: <Native /> },
      { path: '/vehiculos', element: <Vehicles /> },
      { path: '/tools', element: <Tools /> },
      { path: '/roadmap', element: <Roadmap /> },
      { path: '/ask', element: <Ask /> },
      { path: '/ask/s/:token', element: <SharedChat /> },
      { path: '/dashboard', element: <AiUsage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]
