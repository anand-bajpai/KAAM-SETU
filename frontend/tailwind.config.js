/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    container: {
      center: true,
      padding: "1rem",
    },
    extend: {
      colors: {
        navy: {
          50: "#EEF2F8",
          100: "#D3DEEC",
          200: "#A7BDD9",
          300: "#7B9CC6",
          400: "#4F7BB3",
          500: "#2A5A96",
          600: "#1B3F72",
          700: "#122C51",
          800: "#0B1F3A", // primary navy
          900: "#071426",
          950: "#040D19",
        },
        orange: {
          50: "#FFF3EA",
          100: "#FFE2CC",
          200: "#FFC499",
          300: "#FFA666",
          400: "#FF8C3D",
          500: "#FF7A1A", // primary accent
          600: "#F0620A",
          700: "#C64E08",
          800: "#9C3D07",
          900: "#732C05",
        },
      },
      fontFamily: {
        display: ["'Sora'", "sans-serif"],
        body: ["'Inter'", "sans-serif"],
      },
      boxShadow: {
        soft: "0 4px 24px -4px rgba(11, 31, 58, 0.08)",
        card: "0 8px 30px -8px rgba(11, 31, 58, 0.12)",
        glow: "0 8px 30px -6px rgba(255, 122, 26, 0.35)",
      },
      backgroundImage: {
        "grid-pattern":
          "linear-gradient(rgba(11,31,58,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(11,31,58,0.04) 1px, transparent 1px)",
      },
      backdropBlur: {
        xs: "2px",
      },
      animation: {
        float: "float 6s ease-in-out infinite",
        "float-delayed": "float 6s ease-in-out 2s infinite",
        "spin-slow": "spin 12s linear infinite",
        marquee: "marquee 30s linear infinite",
        "sheet-up": "sheet-up 0.25s ease-out",
      },
      keyframes: {
        float: {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-14px)" },
        },
        marquee: {
          "0%": { transform: "translateX(0)" },
          "100%": { transform: "translateX(-50%)" },
        },
        "sheet-up": {
          from: { transform: "translateY(100%)" },
          to: { transform: "translateY(0)" },
        },
      },
    },
  },
  plugins: [],
};
