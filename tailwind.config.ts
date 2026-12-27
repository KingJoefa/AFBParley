import type { Config } from 'tailwindcss'

export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        field: '#E7EBEE',
        ink: '#12181F',
        soft: '#4C5865',
        rule: '#C9D1D8',
        edge: '#76828E', // borders of controls: at least 3:1 on white and on the page
        marker: '#FFE84D',
        warn: '#A3340B',
        focus: '#1F5FD0',
      },
      fontFamily: { display: ['var(--font-display)', 'sans-serif'] },
    },
  },
} satisfies Config
