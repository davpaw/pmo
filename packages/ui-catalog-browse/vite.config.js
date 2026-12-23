import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/ui-kernel/vite'

/** The catalog browse module on its own, over fixture data. Port 5178, no backend; the Studio on 5341 is a different tool. */
export default defineConfig(pilotViteConfig({ port: 5178, metaUrl: import.meta.url }))
