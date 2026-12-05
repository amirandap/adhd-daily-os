/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    screens: {
      'xs': '475px',
      'sm': '640px',
      'md': '768px',    // tablets portrait
      'lg': '1024px',   // tablets landscape + desktop
      'xl': '1280px',
      '2xl': '1536px',
    },
    extend: {
      /*
       * Paleta prevista (aun no migrada; las vistas usan familias Tailwind directas):
       *   brand   = violet (500/600) -> acciones primarias, theme-color #8B5CF6
       *   accent  = amber/yellow     -> monedas, premios
       *   surface = white / slate-50 / violet-50 -> fondos y tarjetas
       *   danger  = red (500/600)    -> acciones destructivas y errores
       * Escala z-index semantica: z-dropdown/sticky/overlay/modal/toast
       * en lugar de z-[9999] / z-[10000]. modal-top = dialogos anidados (confirmaciones) sobre un modal.
       */
      fontFamily: {
        // Superficies infantiles y titulos
        display: ['Fredoka', 'Nunito', 'ui-rounded', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        // Texto general
        body: ['Nunito', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      zIndex: {
        dropdown: '10',
        sticky: '20',
        overlay: '30',
        modal: '40',
        'modal-top': '45',
        toast: '50',
      },
      animation: {
        'bounce-slow': 'bounce 2s infinite',
        'pulse-slow': 'pulse 3s infinite',
      }
    },
  },
  plugins: [],
}
