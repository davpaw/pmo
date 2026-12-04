import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/ui-kernel/vite'

/** The workflow designer on its own, with the registrar who reviews it. Port 5176, no backend unless VITE_PLATFORM_API_URL is set. */
export default defineConfig(pilotViteConfig({ port: 5176, metaUrl: import.meta.url }))
