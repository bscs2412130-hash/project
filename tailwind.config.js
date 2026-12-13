/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#eef4fa',
          100: '#d9e6f2',
          200: '#b3cde5',
          300: '#84aac9',
          400: '#5487a8',
          500: '#2f6a8c',
          600: '#1F4E79',
          700: '#1a4166',
          800: '#163553',
          900: '#102740',
        },
        teal: {
          50: '#e6f7f7',
          100: '#c2ecec',
          200: '#8ddada',
          300: '#4fc2c2',
          400: '#1aa8a8',
          500: '#0E8A8A',
          600: '#0c7474',
          700: '#0a5e5e',
          800: '#084848',
          900: '#063030',
        },
        accent: {
          50: '#fff4ed',
          100: '#ffe6d5',
          200: '#feccaa',
          300: '#fda674',
          400: '#fb7a3c',
          500: '#f95a16',
          600: '#ea430c',
          700: '#c2320c',
          800: '#9a2910',
          900: '#7c2610',
        },
        surface: {
          50: '#f8fafc',
          100: '#f1f5f8',
          200: '#e4ebf1',
          300: '#cdd8e2',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Sora"', '"Plus Jakarta Sans"', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(16,39,64,0.06), 0 4px 16px rgba(16,39,64,0.08)',
        pop: '0 8px 30px rgba(16,39,64,0.16)',
        lift: '0 12px 40px rgba(16,39,64,0.14)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
        'scan-line': {
          '0%': { transform: 'translateY(-110px)' },
          '100%': { transform: 'translateY(110px)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.45s cubic-bezier(0.22,1,0.36,1) both',
        'pulse-soft': 'pulse-soft 1.6s ease-in-out infinite',
        'scan-line': 'scan-line 1.8s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
