import { defineConfig } from 'vite'
import { pilotViteConfig } from '@highered/ui-kernel/vite'

/** Every role module in one shell. Port 5180, no backend. */
export default defineConfig(pilotViteConfig({ port: 5180, metaUrl: import.meta.url, installable: { id: 'suite', name: 'HigherEd' } }))
