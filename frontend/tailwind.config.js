/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f0fdf4',
          100: '#dcfce7',
          600: '#166534',
          700: '#14532d',
          800: '#0f3f22',
          900: '#0a2b17',
        },
      },
    },
  },
  plugins: [],
};
