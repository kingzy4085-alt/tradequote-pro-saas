const defaultTheme = require('tailwindcss/defaultTheme')

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-inter)', ...defaultTheme.fontFamily.sans],
      },
      colors: {
        iron: {
          bg: 'var(--si-bg)', surface: 'var(--si-surface)', 'surface-2': 'var(--si-surface-2)',
          border: 'var(--si-border)', text: 'var(--si-text)', muted: 'var(--si-muted)',
          accent: 'var(--si-accent)', 'accent-hover': 'var(--si-accent-strong)',
          success: 'var(--si-success)', danger: 'var(--si-danger)',
        },
      },
      borderRadius: { iron: 'var(--si-radius)' },
      boxShadow: { iron: '0 24px 60px rgb(0 0 0 / 0.45)' },
    },
  },
  plugins: [],
}