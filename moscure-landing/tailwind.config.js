/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        background:    'var(--color-background)',
        surface:       'var(--color-surface)',
        surfaceHover:  'var(--color-surface-hover)',
        gradientpink:  'var(--color-pink)',
        gradientyellow:'var(--color-yellow)',
        gradientcyan:  'var(--color-cyan)',
        textPrimary:   'var(--color-text-primary)',
        textMuted:     'var(--color-text-muted)',
        borderDefault: 'var(--color-border)',
      },
      fontFamily: {
        display: ['"Bebas Neue"', 'cursive'],
        body:    ['"DM Sans"', 'sans-serif'],
        mono:    ['"Space Mono"', 'monospace'],
      },
      animation: {
        marquee:        'marquee 28s linear infinite',
        'border-glow':  'borderGlow 3s ease-in-out infinite',
        'float-badge':  'floatBadge 3s ease-in-out infinite',
      },
      keyframes: {
        marquee: {
          '0%':   { transform: 'translateX(0%)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        borderGlow: {
          '0%, 100%': { opacity: '0.6' },
          '50%':      { opacity: '1'   },
        },
        floatBadge: {
          '0%, 100%': { transform: 'translateY(0px)'  },
          '50%':      { transform: 'translateY(-8px)' },
        },
      },
    },
  },
  plugins: [],
}
