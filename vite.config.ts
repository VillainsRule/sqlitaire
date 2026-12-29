import { defineConfig } from 'vite'

import path from 'node:path'

import preact from '@preact/preset-vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
    plugins: [preact(), tailwindcss()],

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
                chunkFileNames: 'a/[hash].js',
                entryFileNames: 'a/[hash].js',
                assetFileNames: 'a/[hash][extname]'
            }
        }
    }
})