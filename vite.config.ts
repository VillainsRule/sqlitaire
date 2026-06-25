import { defineConfig } from 'vite'

import path from 'node:path'

import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
    plugins: [react(), tailwindcss()],

    resolve: {
        alias: {
            '@': path.join(import.meta.dirname, 'src')
        }
    },

    server: {
        port: 4412
    },

    build: {
        target: 'esnext',
        rollupOptions: {
            output: {
                chunkFileNames: 'a/[hash].[name].js',
                entryFileNames: 'a/[hash].[name].js',
                assetFileNames: 'a/[hash].[name][extname]'
            }
        }
    }
})