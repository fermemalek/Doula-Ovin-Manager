/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#2C5E43', // Forest green
          light: '#3D7A58',
          dark: '#1C3D2B',
          bg: '#F4F7F5',
        },
        slateCard: '#1E293B',
      },
    },
  },
  plugins: [],
}
