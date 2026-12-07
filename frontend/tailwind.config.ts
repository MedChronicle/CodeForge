import type { Config } from 'tailwindcss';
import colors from 'tailwindcss/colors';
import defaultTheme from 'tailwindcss/defaultTheme';
import plugin from 'tailwindcss/plugin';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      colors: {
        ink: '#080a13',
        panel: '#111426',
        panelSoft: '#171b31',
        // DEFAULT keeps your brand colour; shades like violet-300 still work
        violet: { ...colors.violet, DEFAULT: '#8b5cf6' },
        cyan: { ...colors.cyan, DEFAULT: '#22d3ee' },
        mint: { ...colors.emerald, DEFAULT: '#34d399' },
        coral: { ...colors.rose, DEFAULT: '#fb7185' },
        amber: { ...colors.amber, DEFAULT: '#fbbf24' },
      },
      fontFamily: {
        display: ['"Space Grotesk"', ...defaultTheme.fontFamily.sans],
        sans: ['Inter', ...defaultTheme.fontFamily.sans],
        mono: ['"JetBrains Mono"', ...defaultTheme.fontFamily.mono],
      },
      boxShadow: {
        neon: '0 0 36px rgba(139, 92, 246, 0.25)',
        cyan: '0 0 32px rgba(34, 211, 238, 0.2)',
      },
      backgroundImage: {
        mesh: 'radial-gradient(circle at 15% 20%, rgba(139,92,246,.22), transparent 32%), radial-gradient(circle at 85% 15%, rgba(34,211,238,.16), transparent 28%), radial-gradient(circle at 58% 85%, rgba(52,211,153,.1), transparent 30%)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
      keyframes: {
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-8px)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.5s ease-out both',
        float: 'float 6s ease-in-out infinite',
      },
    },
  },
  plugins: [
    plugin(({ addComponents, addUtilities, theme }) => {
      addComponents({
        '.glass-panel': {
          backgroundColor: 'rgba(17, 20, 38, 0.7)',
          backdropFilter: 'blur(16px)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: theme('borderRadius.4xl'),
        },
      });
      addUtilities({
        '.text-gradient': {
          backgroundImage: 'linear-gradient(90deg, #8b5cf6, #22d3ee)',
          backgroundClip: 'text',
          color: 'transparent',
        },
      });
    }),
  ],
} satisfies Config;
