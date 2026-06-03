/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          900: '#0a0e17',
          800: '#0f1420',
          700: '#161c2c',
          600: '#1e2638',
          500: '#2a3349',
        },
        cat: {
          stock: '#3b82f6',
          crypto: '#f59e0b',
          metal: '#eab308',
          commodity: '#10b981',
        },
      },
      fontFamily: {
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
    },
  },
  plugins: [],
}
