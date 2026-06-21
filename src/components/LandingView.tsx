import { Link } from 'react-router-dom';

// Design system from UI UX Pro Max skill:
// Style: Claymorphism — Soft 3D, chunky, bubbly, rounded (16-24px), thick borders (3-4px), double shadows
// Typography: Fredoka (headings) + Nunito (body) — "Playful Creative" pair for children's apps
// Colors: Educational App palette — Primary #4F46E5, CTA #F97316, BG #EEF2FF, Text #1E1B4B
// Pattern: Funnel (3-step conversion) — Hero → Features → How it works → CTA

const clay = {
  card: 'bg-white rounded-3xl border-[3px] border-black/10 shadow-[4px_4px_0px_rgba(0,0,0,0.12),inset_-2px_-2px_6px_rgba(0,0,0,0.06)]',
  btn: {
    primary: 'bg-[#F97316] text-white rounded-2xl border-[3px] border-orange-700/30 shadow-[3px_3px_0px_rgba(0,0,0,0.2)] hover:shadow-[1px_1px_0px_rgba(0,0,0,0.2)] hover:translate-y-[2px] transition-all duration-150 font-bold',
    secondary: 'bg-white text-[#4F46E5] rounded-2xl border-[3px] border-indigo-200 shadow-[3px_3px_0px_rgba(79,70,229,0.2)] hover:shadow-[1px_1px_0px_rgba(79,70,229,0.2)] hover:translate-y-[2px] transition-all duration-150 font-bold',
  },
  badge: 'bg-white rounded-2xl border-[2px] border-indigo-100 shadow-[2px_2px_0px_rgba(79,70,229,0.15)] px-4 py-1.5',
};

const features = [
  {
    emoji: '✅',
    title: 'Tareas del día',
    desc: 'Mañana, tarde y noche. Cada ✓ suma monedas y estrellas automáticamente.',
    bg: 'bg-indigo-50',
    border: 'border-indigo-200',
    shadow: 'shadow-[4px_4px_0px_rgba(79,70,229,0.2)]',
    emoji_bg: 'bg-indigo-100',
  },
  {
    emoji: '🛒',
    title: 'Tienda de premios',
    desc: 'Los niños canjean monedas por premios reales que tú defines.',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    shadow: 'shadow-[4px_4px_0px_rgba(249,115,22,0.2)]',
    emoji_bg: 'bg-orange-100',
  },
  {
    emoji: '⚡',
    title: 'Sistema de castigos',
    desc: 'Descuenta puntos por malas palabras, portazos o mentiras — con un toque.',
    bg: 'bg-red-50',
    border: 'border-red-200',
    shadow: 'shadow-[4px_4px_0px_rgba(239,68,68,0.2)]',
    emoji_bg: 'bg-red-100',
  },
  {
    emoji: '📊',
    title: 'Panel de papá/mamá',
    desc: 'Historial completo, tendencias semanales y control total desde el admin.',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    shadow: 'shadow-[4px_4px_0px_rgba(16,185,129,0.2)]',
    emoji_bg: 'bg-emerald-100',
  },
  {
    emoji: '🎰',
    title: 'Ruleta sorpresa',
    desc: '¡Un premio misterioso cada día! Mantiene la motivación en las nubes.',
    bg: 'bg-purple-50',
    border: 'border-purple-200',
    shadow: 'shadow-[4px_4px_0px_rgba(168,85,247,0.2)]',
    emoji_bg: 'bg-purple-100',
  },
  {
    emoji: '👨‍👩‍👧',
    title: 'Multifamilia',
    desc: 'Tu URL propia: app.example.com/tufamilia. Ideal con varios niños.',
    bg: 'bg-pink-50',
    border: 'border-pink-200',
    shadow: 'shadow-[4px_4px_0px_rgba(236,72,153,0.2)]',
    emoji_bg: 'bg-pink-100',
  },
];

const steps = [
  { n: '1', title: 'Crea tu familia', desc: 'Regístrate y elige tu slug único en segundos.', emoji: '🏠' },
  { n: '2', title: 'Configura las rutinas', desc: 'Agrega tareas y premios a tu gusto.', emoji: '✏️' },
  { n: '3', title: '¡A rutinar!', desc: 'Los niños tocan y coleccionan monedas.', emoji: '🚀' },
];

export function LandingView() {
  return (
    <div
      className="min-h-screen overflow-x-hidden"
      style={{
        background: 'linear-gradient(160deg, #EEF2FF 0%, #FDF2F8 40%, #FFF7ED 100%)',
        fontFamily: "'Nunito', sans-serif",
        color: '#1E1B4B',
      }}
    >
      {/* Decorative blobs */}
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-indigo-300/20 blur-3xl" />
        <div className="absolute top-1/3 -right-24 w-80 h-80 rounded-full bg-pink-300/20 blur-3xl" />
        <div className="absolute bottom-0 left-1/4 w-72 h-72 rounded-full bg-orange-200/20 blur-3xl" />
      </div>

      {/* ── Nav ── */}
      <nav className="sticky top-0 z-50 backdrop-blur-md bg-white/70 border-b-[2px] border-indigo-100">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-3xl">🦁</span>
            <span style={{ fontFamily: "'Fredoka', sans-serif" }} className="text-xl font-semibold text-[#4F46E5]">
              Chichirutinas
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/login" className="px-4 py-2 text-sm font-semibold text-[#4F46E5] hover:text-indigo-800 transition-colors">
              Entrar
            </Link>
            <Link to="/signup" className={`${clay.btn.primary} px-5 py-2 text-sm`}>
              Empezar gratis ✨
            </Link>
          </div>
        </div>
      </nav>

      {/* ── Hero ── */}
      <section className="relative pt-20 pb-16 px-5 text-center">
        <div className="max-w-3xl mx-auto">
          {/* Badge */}
          <div className={`${clay.badge} inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 mb-7`}>
            <span>🌟</span> La app de rutinas más divertida para niños
          </div>

          <h1
            className="text-5xl md:text-7xl font-bold mb-6 leading-tight"
            style={{ fontFamily: "'Fredoka', sans-serif", color: '#1E1B4B' }}
          >
            Rutinas que los{' '}
            <span
              className="relative inline-block px-3"
              style={{
                background: 'linear-gradient(135deg, #F97316, #FBBF24)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
              }}
            >
              niños adoran
            </span>{' '}
            🦁
          </h1>

          <p className="text-lg md:text-xl text-indigo-700/80 max-w-xl mx-auto mb-10 leading-relaxed font-medium">
            Convierte las tareas del día en misiones épicas. Completan retos, ganan monedas y canjean premios reales.
          </p>

          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link to="/signup" className={`${clay.btn.primary} px-8 py-4 text-base`}>
              🚀 Crear mi familia gratis
            </Link>
            <Link to="/login" className={`${clay.btn.secondary} px-8 py-4 text-base`}>
              Ya tengo cuenta →
            </Link>
          </div>

          {/* Trust pills */}
          <div className="flex flex-wrap justify-center gap-3 mt-8 text-sm font-semibold text-indigo-500">
            {['Sin publicidad 🙅', 'Control parental 🔒', 'Gratis para empezar 🎁', 'Funciona offline 📱'].map(t => (
              <span key={t} className={`${clay.badge} text-xs`}>{t}</span>
            ))}
          </div>

          {/* Hero card preview */}
          <div className="mt-14 flex justify-center gap-3 flex-wrap">
            {[
              { emoji: '🦷', label: 'Cepillar dientes', pts: '+5 🪙', color: 'bg-indigo-50 border-indigo-200' },
              { emoji: '📚', label: 'Leer 15 min', pts: '+10 🪙', color: 'bg-orange-50 border-orange-200' },
              { emoji: '🛏️', label: 'Hacer cama', pts: '+8 🪙', color: 'bg-emerald-50 border-emerald-200' },
            ].map(task => (
              <div
                key={task.label}
                className={`${clay.card} ${task.color} px-5 py-4 flex items-center gap-3 text-left`}
              >
                <span className="text-2xl">{task.emoji}</span>
                <div>
                  <div className="font-bold text-sm text-slate-700">{task.label}</div>
                  <div className="text-xs font-semibold text-emerald-600">{task.pts}</div>
                </div>
                <div className="w-6 h-6 rounded-full bg-emerald-400 border-2 border-emerald-600 flex items-center justify-center ml-2">
                  <span className="text-white text-xs font-bold">✓</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Stats bar ── */}
      <section className="py-10 px-5">
        <div className="max-w-3xl mx-auto">
          <div className={`${clay.card} bg-white/80 px-8 py-6`}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
              {[
                { n: '🏆', label: 'Sistema de premios', sub: 'Canjea con monedas' },
                { n: '⭐', label: 'Niveles de estrella', sub: 'Por dificultad' },
                { n: '📈', label: 'Estadísticas', sub: 'Progreso semanal' },
                { n: '🔑', label: 'Login con PIN', sub: 'Para los niños' },
              ].map(s => (
                <div key={s.label}>
                  <div className="text-4xl mb-1">{s.n}</div>
                  <div className="font-bold text-sm text-slate-700" style={{ fontFamily: "'Fredoka', sans-serif" }}>{s.label}</div>
                  <div className="text-xs text-slate-400 font-medium mt-0.5">{s.sub}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Features ── */}
      <section className="py-16 px-5">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-12">
            <h2
              className="text-4xl md:text-5xl font-bold mb-3"
              style={{ fontFamily: "'Fredoka', sans-serif", color: '#1E1B4B' }}
            >
              Todo lo que tu familia necesita 🎒
            </h2>
            <p className="text-indigo-600/70 font-medium max-w-lg mx-auto">
              Diseñado para que los niños quieran cumplir sus rutinas y los papás tengan visibilidad total.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {features.map(f => (
              <div
                key={f.title}
                className={`rounded-3xl border-[3px] ${f.border} ${f.bg} ${f.shadow} p-6 hover:translate-y-[-2px] transition-transform duration-200`}
              >
                <div className={`w-14 h-14 rounded-2xl ${f.emoji_bg} border-[2px] ${f.border} flex items-center justify-center text-2xl mb-4`}>
                  {f.emoji}
                </div>
                <h3 className="font-bold text-lg mb-1.5" style={{ fontFamily: "'Fredoka', sans-serif" }}>{f.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed font-medium">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── How it works ── */}
      <section className="py-16 px-5">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-12">
            <h2
              className="text-4xl md:text-5xl font-bold mb-3"
              style={{ fontFamily: "'Fredoka', sans-serif", color: '#1E1B4B' }}
            >
              ¿Cómo funciona? 🤔
            </h2>
            <p className="text-indigo-600/70 font-medium">En 3 pasos, tu familia está lista</p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {steps.map((s, i) => (
              <div key={s.n} className="relative flex flex-col items-center text-center">
                {i < steps.length - 1 && (
                  <div className="hidden md:block absolute top-10 left-[60%] w-[80%] border-t-[3px] border-dashed border-indigo-200 z-0" />
                )}
                <div
                  className="relative z-10 w-20 h-20 rounded-3xl bg-[#4F46E5] border-[3px] border-indigo-700/30 shadow-[4px_4px_0px_rgba(79,70,229,0.3)] flex flex-col items-center justify-center mb-5"
                >
                  <span className="text-3xl">{s.emoji}</span>
                  <span className="text-[10px] font-bold text-indigo-200 mt-0.5">Paso {s.n}</span>
                </div>
                <h3 className="font-bold text-lg mb-1" style={{ fontFamily: "'Fredoka', sans-serif" }}>{s.title}</h3>
                <p className="text-sm text-slate-600 font-medium leading-relaxed max-w-[200px]">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ── */}
      <section className="py-20 px-5">
        <div className="max-w-2xl mx-auto text-center">
          <div className={`${clay.card} bg-[#4F46E5] border-indigo-700/40 shadow-[6px_6px_0px_rgba(79,70,229,0.4)] px-8 py-14`}>
            <div className="text-6xl mb-5">🦁✨</div>
            <h2
              className="text-4xl md:text-5xl font-bold text-white mb-4"
              style={{ fontFamily: "'Fredoka', sans-serif" }}
            >
              ¿Listo para empezar?
            </h2>
            <p className="text-indigo-200 font-medium mb-10 text-lg">
              Crea tu espacio familiar en menos de 2 minutos. Sin tarjeta, sin complicaciones.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link
                to="/signup"
                className="bg-[#F97316] text-white px-8 py-4 rounded-2xl border-[3px] border-orange-700/40 shadow-[3px_3px_0px_rgba(0,0,0,0.25)] hover:shadow-[1px_1px_0px_rgba(0,0,0,0.25)] hover:translate-y-[2px] transition-all font-bold text-base"
              >
                🚀 Crear mi familia gratis
              </Link>
              <Link
                to="/login"
                className="bg-white/15 text-white px-8 py-4 rounded-2xl border-[3px] border-white/30 shadow-[3px_3px_0px_rgba(0,0,0,0.15)] hover:shadow-[1px_1px_0px_rgba(0,0,0,0.15)] hover:translate-y-[2px] transition-all font-bold text-base"
              >
                Ya tengo cuenta →
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-8 px-5 text-center border-t-[2px] border-indigo-100">
        <div className="text-2xl mb-2">🦁</div>
        <p className="text-indigo-400 font-semibold text-sm">
          Chichirutinas — Hecho con ❤️ para familias
        </p>
      </footer>
    </div>
  );
}
