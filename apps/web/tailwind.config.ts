import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{vue,ts}'],
  theme: {
    extend: {
      colors: {
        signal: {
          navy: '#07111f',
          orange: '#f97316',
          green: '#16a34a',
          yellow: '#eab308',
          red: '#dc2626'
        }
      }
    }
  },
  plugins: []
} satisfies Config;
