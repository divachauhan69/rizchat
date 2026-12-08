/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        void: "#070914",
        indigoDeep: "#0D1126",
        glassCard: "rgba(20, 25, 56, 0.72)",
        violetAccent: "#7C5CFF",
        blueAccent: "#4E8EFF",
      },
      fontFamily: {
        sans: ['"Inter"', '"Plus Jakarta Sans"', "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
