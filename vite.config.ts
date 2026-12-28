import { createHash } from 'node:crypto'
import { copyFileSync, readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { APP_NAME, COUNTER } from './src/config.ts'

// `vite build` makes the website. `vite build --mode one` makes a single file that opens with a double click, and puts it
// right into this folder.

/** What the page may do. It can't send anything to another place, and can't load anything from one either, except for
 * the small picture that counts a visit (see `src/app/visit.ts`). The last two rules stop it from ever running a text as a program, such as a product name. */
const rules = (script: string, style: string, font: string, images = 'data:') => [
  "default-src 'none'", `script-src ${script}`, `style-src ${style}`, `font-src ${font}`, `img-src ${images}`,
  "connect-src 'none'", "worker-src 'none'", "base-uri 'none'", "form-action 'none'", "require-trusted-types-for 'script'", "trusted-types 'none'",
].join('; ')

const name: Plugin = { name: 'app-name', transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', APP_NAME) }

/** Vite collects the licenses of the libraries. These have to come along, too: the letters, and a library that hides inside
 * another one. */
const OTHERS = ['@fontsource-variable/dm-sans', '@fontsource/dm-mono', 'saxen'].map((name) => `## ${name}\n\n${readFileSync(`node_modules/${name}/LICENSE`, 'utf8').trim()}\n`).join('\n')
const licenses: Plugin = {
  name: 'licenses', apply: 'build', enforce: 'post',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const list = bundle['licenses.txt']
      if (list?.type !== 'asset') throw new Error('The list of licenses is missing.')
      list.source = `${String(list.source).trim()}\n\n${OTHERS}`
    },
  },
}

/** Adds the rules, and loads the letters right away instead of when they're first needed. */
const website: Plugin = {
  name: 'website', apply: 'build', enforce: 'post',
  transformIndexHtml: {
    order: 'post',
    handler: (_, { bundle = {} }) => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: rules("'self'", "'self'", "'self'", COUNTER ? `data: https://${COUNTER}.goatcounter.com/count` : undefined) }, injectTo: 'head-prepend' },
      ...Object.keys(bundle).filter((file) => file.endsWith('.woff2')).map((file) => ({ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: true, href: `./${file}` }, injectTo: 'head' as const })),
    ],
  },
}

/** Puts everything into the page itself. */
const oneFile: Plugin = {
  name: 'one-file', apply: 'build', enforce: 'post',
  // It has to be the last one. Vite still changes the script before that.
  generateBundle: { order: 'post', handler(_, bundle) {
    const hash = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`
    const page = Object.values(bundle).find((file) => file.fileName === 'index.html')
    if (page?.type !== 'asset') return
    let html = String(page.source), script = '', style = '', list = ''
    for (const [key, file] of Object.entries(bundle)) {
      if (file.fileName === 'licenses.txt' && file.type === 'asset') list = String(file.source)
      else if (file.type === 'chunk') script += file.code.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--')
      else if (file.fileName.endsWith('.css')) style += String(file.source)
      else continue
      delete bundle[key]
    }
    html = html.replace(/<script type="module"[^>]*><\/script>/, '').replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${style}</style>`)
    html = html.replace('</body>', () => `<script type="module">${script}</script></body>`)
    html = html.replace('</html>', () => `</html>\n<!--\n${list.replaceAll('--', '- -')}\n-->\n`)
    page.source = html.replace('<head>', () => `<head><meta http-equiv="Content-Security-Policy" content="${rules(hash(script), hash(style), 'data:')}">`)
  } },
  closeBundle() { copyFileSync('dist-one/index.html', `${APP_NAME}.html`) },
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), name, licenses, mode === 'one' ? oneFile : website],
  build: {
    target: ['safari16', 'ios16', 'chrome107', 'edge107', 'firefox104'],
    outDir: mode === 'one' ? 'dist-one' : 'dist',
    assetsInlineLimit: mode === 'one' ? 1e9 : 0,
    modulePreload: { polyfill: false },
    license: { fileName: 'licenses.txt' },
    // One script, so nothing has to be loaded later.
    rolldownOptions: { output: { codeSplitting: false } },
    chunkSizeWarningLimit: 1600,
  },
}))
