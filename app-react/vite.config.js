import { defineConfig } from 'vite'
import { configDefaults } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath } from 'node:url'
import { rmSync } from 'node:fs'

// `vite build --mode native`: pacote do app Android (Capacitor). Serve da raiz,
// sem service worker (o conteúdo já vai dentro do APK) e sai em dist-native/.
export default defineConfig(({ mode }) => {
const native = mode === 'native'
return {
  base: native ? '/' : '/app/',
  test: {
    // e2e/ e dist-e2e/ são do Playwright (npm run e2e), não do Vitest.
    exclude: [...configDefaults.exclude, 'e2e/**', 'dist-e2e/**'],
    setupFiles: ['./src/test/setupTests.js'],
    // Runner do CI lento com ~200 arquivos em paralelo: 5s (padrão) estoura em testes com cadeias de await.
    testTimeout: 20000,
    // Os testes nunca falam com o Supabase de verdade (tudo é simulado), mas
    // vários arquivos importam o cliente real, e createClient exige URL e chave
    // no momento do import. Valores fixos de teste: a suíte roda igual sem .env
    // e no CI, e uma chamada que escapasse da simulação iria para o localhost em
    // vez de bater no banco de produção com os segredos do deploy.
    env: {
      VITE_SUPABASE_URL: 'http://localhost:54321',
      VITE_SUPABASE_ANON_KEY: 'test-anon-key',
    },
  },
  resolve: native ? { alias: { 'virtual:pwa-register/react': fileURLToPath(new URL('./src/native/pwaRegisterStub.js', import.meta.url)) } } : undefined,
  build: {
    outDir: native ? 'dist-native' : 'dist',
    // Os maiores pacotes (cliente do Supabase e o núcleo do app, ≈600 KB antes do gzip)
    // são carregados uma vez e vão para o precache; os pesados (PDF, OCR, jsPDF)
    // já são separados e baixados só sob demanda. O aviso padrão de 500 KB só fazia ruído.
    chunkSizeWarningLimit: 700,
    // vivo.html: página pública de quem acompanha uma corrida ao vivo (src/vivo/).
    rolldownOptions: { input: { main: 'index.html', vivo: 'vivo.html' } },
  },
  plugins: [
    react(),
    // O APK não precisa do site de divulgação (landing/, ≈120 MB) nem da imagem de prévia de link.
    native && {
      name: 'native-prune',
      closeBundle() {
        for (const f of ['landing', 'og-image.png']) rmSync(`dist-native/${f}`, { recursive: true, force: true })
      },
    },
    !native && VitePWA({
      registerType: 'prompt',
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      injectManifest: {
        // iife: o formato padrão (es) faz o plugin passar inlineDynamicImports ao Rolldown, opção obsoleta que gera aviso a cada build
        rollupFormat: 'iife',
        // jpg: só a anatomia.jpg (≈70KB), usada no avatar corporal do resumo do
        // treino e da Evolução — sem ela no precache a figura falha offline.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,jpg,woff2}', 'icon-192.webp'],
        // og-image.png só é lida por crawlers de prévia de link (WhatsApp,
        // redes sociais), nunca pelo app — não precisa ir pro precache.
        // ocr/ (Tesseract, ≈5 MB) e o PDF.js (≈480 KB) só são baixados por
        // quem importa treino por foto ou PDF — também ficam de fora. O mesmo vale
        // para o jsPDF e suas dependências (≈700 KB), que só o personal baixa, ao
        // gerar o relatório de um aluno.
        globIgnores: ['landing/**', 'og-image.png', 'ocr/**', 'assets/pdf.min-*.js',
          'assets/jspdf*.js', 'assets/html2canvas*.js', 'assets/purify.es-*.js', 'assets/index.es-*.js'],
      },
      includeAssets: ['icon.svg', 'favicon.svg', 'favicon.ico', 'apple-touch-icon.png'],
      manifest: {
        id: '/app/',
        name: 'EAFIT — Treino',
        short_name: 'EAFIT',
        description: 'Plano de treino personalizado, registro de cargas e recordes, hidratação e evolução — funciona offline.',
        lang: 'pt-BR',
        dir: 'ltr',
        categories: ['health', 'fitness', 'lifestyle'],
        start_url: '/app/',
        scope: '/app/',
        display: 'standalone',
        background_color: '#0e0e12',
        theme_color: '#0e0e12',
        orientation: 'portrait',
        // `any` e `maskable` em arquivos separados: o mesmo PNG servindo os
        // dois faz o Android recortar o quadrado arredondado do ícone `any`.
        // Os maskable têm fundo contínuo e a figura dentro da zona segura
        // (círculo central de 80%).
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Atalhos do ícone instalado (toque longo) — abrem direto na aba,
        // via hash (ver hooks/useHashTab.js).
        shortcuts: [
          { name: 'Treino de hoje', short_name: 'Treino', url: '/app/#treino', icons: [{ src: 'icon-96.png', sizes: '96x96', type: 'image/png' }] },
          { name: 'Histórico de treinos', short_name: 'Histórico', url: '/app/#historico', icons: [{ src: 'icon-96.png', sizes: '96x96', type: 'image/png' }] },
          { name: 'Registrar água', short_name: 'Água', url: '/app/#hidratacao', icons: [{ src: 'icon-96.png', sizes: '96x96', type: 'image/png' }] },
          { name: 'Minha evolução', short_name: 'Evolução', url: '/app/#dash', icons: [{ src: 'icon-96.png', sizes: '96x96', type: 'image/png' }] },
        ],
      },
    }),
  ],
}
})
