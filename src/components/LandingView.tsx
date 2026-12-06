import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ButtonLink } from './ui';
import { ev, loadUmami, track } from '../utils/analytics';
import { useVariant, type Variant } from '../utils/abTest';
import { faqs, faqJsonLd } from './landing/faqs';

// Design system from UI UX Pro Max skill:
// Style: Claymorphism — Soft 3D, chunky, bubbly, rounded (16-24px), thick borders (3-4px), double shadows
// Typography: Fredoka (headings) + Nunito (body) — "Playful Creative" pair for children's apps
// Colors: Educational App palette — Primary #4F46E5, CTA #F97316, BG #EEF2FF, Text #1E1B4B
// Pattern: Hero → Problema → Pilares con screenshots → Por perfil → Familia → Cómo empezar → CTA

const clay = {
  card: 'bg-white rounded-3xl border-[3px] border-black/10 shadow-[4px_4px_0px_rgba(0,0,0,0.12),inset_-2px_-2px_6px_rgba(0,0,0,0.06)]',
  btn: {
    primary: 'bg-[#C2410C] text-white rounded-2xl border-[3px] border-orange-700/30 shadow-[3px_3px_0px_rgba(0,0,0,0.2)] hover:shadow-[1px_1px_0px_rgba(0,0,0,0.2)] hover:translate-y-[2px] transition-all duration-150 font-bold motion-reduce:transition-none motion-reduce:hover:translate-y-0',
    secondary: 'bg-white text-[#4F46E5] rounded-2xl border-[3px] border-indigo-200 shadow-[3px_3px_0px_rgba(79,70,229,0.2)] hover:shadow-[1px_1px_0px_rgba(79,70,229,0.2)] hover:translate-y-[2px] transition-all duration-150 font-bold motion-reduce:transition-none motion-reduce:hover:translate-y-0',
  },
  badge: 'bg-white rounded-2xl border-[2px] border-indigo-100 shadow-[2px_2px_0px_rgba(79,70,229,0.15)] px-4 py-1.5',
};

interface Pillar {
  tag: string;
  title: string;
  why: string;
  how: string;
  img: string;
  alt: string;
  w: number;
  h: number;
  accent: string;
}

const pillars: Pillar[] = [
  {
    tag: 'Un paso a la vez',
    title: 'Un solo paso en pantalla, no una lista de 15',
    why: 'La función ejecutiva —planear, empezar, sostener la atención— es justo lo que más le cuesta a un cerebro con TDAH. Una lista larga se siente como una montaña y se bloquea antes de empezar.',
    how: 'Chichirutinas muestra únicamente "mi próximo paso", con su horario y una frase corta. Cuando lo termina, aparece el siguiente.',
    img: '/landing/app-siguiente-paso.jpg',
    alt: 'Pantalla del niño con un solo paso visible: Manualidad, de 7:30 a 8:00 PM, y el siguiente paso debajo',
    w: 780,
    h: 1540,
    accent: 'bg-indigo-100 text-indigo-700',
  },
  {
    tag: 'Previsibilidad visual',
    title: 'El día se ve, no se explica',
    why: 'Muchos niños en el espectro autista se regulan mejor cuando saben qué viene y cuándo. La incertidumbre y los cambios sorpresa disparan la ansiedad; un horario visual la baja.',
    how: 'Una línea de tiempo con iconos, horas y casillas por día. Sin sermones: el niño mira y sabe.',
    img: '/landing/app-timeline.jpg',
    alt: 'Línea de tiempo del día con iconos de tareas, horarios y marcas de cumplimiento por día',
    w: 780,
    h: 1040,
    accent: 'bg-emerald-100 text-emerald-700',
  },
  {
    tag: 'Recompensa inmediata',
    title: 'El cerebro con TDAH necesita ver el premio ya',
    why: 'Las recompensas lejanas ("si te portas bien esta semana…") casi no motivan a un cerebro que descuenta mucho el futuro. El refuerzo inmediato y frecuente sí funciona.',
    how: 'Cada tarea completada suma monedas al instante. Las monedas se cambian por premios reales que ustedes definen en familia.',
    img: '/landing/app-tienda.jpg',
    alt: 'Tienda de premios con monedas acumuladas y recompensas como ser el jefe por una hora o ver una película',
    w: 780,
    h: 1200,
    accent: 'bg-orange-100 text-orange-700',
  },
];

const conditions = [
  {
    emoji: '⚡',
    name: 'TDAH',
    helps: 'Pasos cortos, refuerzo inmediato y un recordatorio externo que no depende de la memoria ni de tu voz.',
    bg: 'bg-indigo-50',
    border: 'border-indigo-200',
    shadow: 'shadow-[4px_4px_0px_rgba(79,70,229,0.2)]',
  },
  {
    emoji: '🛡️',
    name: 'TOD (oposicionista desafiante)',
    helps: 'Reglas claras acordadas de antemano, elección entre opciones y un "árbitro" neutral: la discusión deja de ser contigo.',
    bg: 'bg-orange-50',
    border: 'border-orange-200',
    shadow: 'shadow-[4px_4px_0px_rgba(249,115,22,0.2)]',
  },
  {
    emoji: '🧩',
    name: 'Autismo (TEA)',
    helps: 'Rutina predecible, apoyo visual y transiciones anunciadas. Menos sorpresas, menos sobrecarga.',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    shadow: 'shadow-[4px_4px_0px_rgba(16,185,129,0.2)]',
  },
];

const familyBenefits = [
  { emoji: '🗣️', title: 'Menos "¡ya te lo dije!"', desc: 'La app recuerda por ti. El recordatorio deja de ser una pelea y pasa a ser parte del día.' },
  { emoji: '⚖️', title: 'Un árbitro que no se cansa', desc: 'Las reglas y los premios están escritos. Papá y mamá dejan de ser "los malos" y vuelven a ser el equipo.' },
  { emoji: '🔍', title: 'Ves qué funciona', desc: 'Historial y constancia por tarea para detectar qué se cumple, qué no, y ajustar con calma.' },
  { emoji: '🏡', title: 'Todos con el mismo plan', desc: 'Papá, mamá y cuidadores usan las mismas rutinas y los mismos premios. La consistencia es lo que sostiene el hábito.' },
];

const steps = [
  { n: '1', title: 'Crea tu familia', desc: 'Regístrate y elige tu enlace único en segundos.', emoji: '🏠' },
  { n: '2', title: 'Arma su rutina', desc: 'Pocas tareas, horarios claros y premios que a tu hijo le importen.', emoji: '✏️' },
  { n: '3', title: 'Un paso a la vez', desc: 'Tu hijo toca, gana monedas y tú te tomas el café caliente por una vez.', emoji: '🚀' },
];

/**
 * BORRADOR: testimonios inventados como guía de tono. Reemplazar por citas reales
 * (con permiso) antes de publicar. Mientras DRAFT_PROOF sea true, la UI los marca como ejemplo.
 */
const DRAFT_PROOF = true;

const testimonials = [
  {
    quote: 'Dejé de ser el despertador humano. Ahora el despertador es el teléfono y yo vuelvo a ser el papá simpático.',
    who: 'Papá de un niño de 8 años con TDAH',
  },
  {
    quote: 'Con el TOD, cada orden mía era una declaración de guerra. Si la regla la dice la app, mi hijo le discute a la pantalla, y la pantalla no se ofende.',
    who: 'Mamá de un niño de 10 años con TOD',
  },
  {
    quote: 'El horario con iconos nos ahorró medio berrinche de transición. Medio. No hacemos milagros, pero medio ya es medio.',
    who: 'Mamá de un niño de 6 años con autismo',
  },
];

interface HeroHeadline {
  pre: string;
  highlight: string;
  post: string;
}

/** Prueba A/B "headline": A = beneficio emocional, B = quién hace el trabajo. */
const HEADLINES: Record<Variant, HeroHeadline> = {
  A: { pre: 'Mañanas con', highlight: 'menos pelea', post: ', rutinas que tu hijo sí puede seguir' },
  B: { pre: 'Que la rutina se la diga', highlight: 'la app', post: ', no tú por décima vez' },
};

/** Prueba A/B "cta": A = acción directa, B = acción acotada y sin riesgo. */
const CTA_LABELS: Record<Variant, string> = {
  A: 'Crear la rutina de mi hijo',
  B: 'Probar la mañana gratis',
};

function PhoneShot({ img, alt, w, h }: Pick<Pillar, 'img' | 'alt' | 'w' | 'h'>) {
  return (
    <div className="mx-auto w-[230px] sm:w-[260px] rounded-[2.2rem] border-[6px] border-slate-800 bg-slate-800 shadow-[8px_8px_0px_rgba(79,70,229,0.18)] overflow-hidden">
      <img src={img} alt={alt} width={w} height={h} loading="lazy" decoding="async" className="block w-full h-auto" />
    </div>
  );
}

export function LandingView() {
  const headlineVariant = useVariant('headline');
  const ctaVariant = useVariant('cta');
  const headline = HEADLINES[headlineVariant];
  const ctaLabel = CTA_LABELS[ctaVariant];
  const abProps = { headline: headlineVariant, cta: ctaVariant };

  useEffect(() => {
    loadUmami();
    track('ab-exposure', abProps);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una exposición por carga; las variantes no cambian
  }, []);

  useEffect(() => {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(faqJsonLd());
    document.head.appendChild(script);
    return () => script.remove();
  }, []);

  return (
    <div
      className="min-h-dvh overflow-x-hidden"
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
      <nav className="sticky top-0 z-sticky backdrop-blur-md bg-white/70 border-b-[2px] border-indigo-100">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="text-3xl">🦁</span>
            <span style={{ fontFamily: "'Fredoka', sans-serif" }} className="text-xl font-semibold text-[#4F46E5]">
              Chichirutinas
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/login" {...ev('login-click')} className="hidden min-[380px]:flex min-h-11 items-center px-4 text-sm font-semibold text-[#4F46E5] hover:text-indigo-800 transition-colors">
              Entrar
            </Link>
            <ButtonLink unstyled to="/signup" {...ev('cta-signup', { location: 'nav', ...abProps })} className={`${clay.btn.primary} inline-flex min-h-11 items-center px-4 sm:px-5 text-sm whitespace-nowrap`}>
              Empezar<span className="hidden sm:inline"> gratis</span>
            </ButtonLink>
          </div>
        </div>
      </nav>

      <main>
      {/* ── Hero ── */}
      <section className="relative pt-16 pb-12 px-5">
        <div className="max-w-6xl mx-auto grid md:grid-cols-2 gap-12 items-center">
          <div className="text-center md:text-left">
            <div className={`${clay.badge} inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 mb-7`}>
              <span aria-hidden="true">🧠</span> Para familias con niños con TDAH, TOD y autismo
            </div>

            <h1
              className="text-3xl min-[400px]:text-4xl md:text-6xl font-bold mb-6 leading-tight"
              style={{ fontFamily: "'Fredoka', sans-serif", color: '#1E1B4B' }}
            >
              {headline.pre}{' '}
              <span
                className="inline-block"
                style={{
                  background: 'linear-gradient(135deg, #C2410C, #B45309)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                }}
              >
                {headline.highlight}
              </span>
              {headline.post}
            </h1>

            <p className="text-lg md:text-xl text-indigo-800 max-w-xl mx-auto md:mx-0 mb-8 leading-relaxed font-medium">
              Un paso a la vez, horario visual y premios al instante. Porque la quinta vez que dices "ponte los zapatos" no funcionó mejor que la primera.
            </p>

            <div className="flex flex-col sm:flex-row gap-4 justify-center md:justify-start">
              <ButtonLink unstyled to="/signup" {...ev('cta-signup', { location: 'hero', ...abProps })} className={`${clay.btn.primary} px-8 py-4 text-base text-center`}>
                {ctaLabel}
              </ButtonLink>
              <ButtonLink unstyled to="/login" {...ev('login-click')} className={`${clay.btn.secondary} px-8 py-4 text-base text-center`}>
                Ya tengo cuenta →
              </ButtonLink>
            </div>

            <div className="flex flex-wrap justify-center md:justify-start gap-3 mt-8">
              {['Sin publicidad', 'Sin tarjeta', 'Gratis (mientras no seamos demasiados)', 'Hecha por un papá'].map(t => (
                <span key={t} className={`${clay.badge} text-xs font-semibold text-indigo-700`}>{t}</span>
              ))}
            </div>
          </div>

          <PhoneShot
            img={pillars[0].img}
            alt={pillars[0].alt}
            w={pillars[0].w}
            h={pillars[0].h}
          />
        </div>
      </section>

      {/* ── Problem ── */}
      <section className="py-14 px-5">
        <div className="max-w-3xl mx-auto text-center">
          <h2
            className="text-3xl md:text-4xl font-bold mb-5"
            style={{ fontFamily: "'Fredoka', sans-serif", color: '#1E1B4B' }}
          >
            No es falta de ganas. Es cómo trabaja su cerebro.
          </h2>
          <p className="text-lg text-slate-600 font-medium leading-relaxed mb-4">
            Cuando a un niño le cuesta empezar, mantener la atención o cambiar de actividad, repetirle la orden
            diez veces no la hace más clara: solo sube la tensión para los dos.
          </p>
          <p className="text-lg text-slate-600 font-medium leading-relaxed">
            Chichirutinas saca esa carga de la conversación y la pone en un apoyo externo que el niño puede ver,
            tocar y entender. Así tú dejas de ser el despertador con patas y vuelves a ser su papá o su mamá.
          </p>
        </div>
      </section>

      {/* ── Pillars with screenshots ── */}
      <section className="py-12 px-5">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-14">
            <h2
              className="text-3xl sm:text-4xl md:text-5xl font-bold mb-3"
              style={{ fontFamily: "'Fredoka', sans-serif", color: '#1E1B4B' }}
            >
              Qué hace la app y por qué ayuda
            </h2>
            <p className="text-indigo-800 font-medium max-w-lg mx-auto">
              Cada pantalla responde a una dificultad concreta, con el razonamiento psicológico detrás.
            </p>
          </div>

          <div className="space-y-20">
            {pillars.map((p, i) => (
              <div
                key={p.tag}
                className={`grid md:grid-cols-2 gap-10 items-center ${i % 2 === 1 ? 'md:[&>*:first-child]:order-2' : ''}`}
              >
                <PhoneShot img={p.img} alt={p.alt} w={p.w} h={p.h} />
                <div>
                  <span className={`inline-block rounded-xl px-3 py-1 text-xs font-bold mb-4 ${p.accent}`}>{p.tag}</span>
                  <h3 className="text-2xl md:text-3xl font-bold mb-4" style={{ fontFamily: "'Fredoka', sans-serif" }}>
                    {p.title}
                  </h3>
                  <p className="text-slate-600 font-medium leading-relaxed mb-3">
                    <strong className="text-slate-800">Por qué: </strong>
                    {p.why}
                  </p>
                  <p className="text-slate-600 font-medium leading-relaxed">
                    <strong className="text-slate-800">En la app: </strong>
                    {p.how}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Mid-page CTA ── */}
      <section className="px-5 pb-4">
        <div className="max-w-2xl mx-auto text-center">
          <p className="text-lg font-semibold text-slate-700 mb-4">¿Te suena familiar? Prueba solo con la mañana: es la guerra más corta del día.</p>
          <ButtonLink unstyled to="/signup" {...ev('cta-signup', { location: 'mid', ...abProps })} className={`${clay.btn.primary} px-8 py-4 text-base text-center`}>
            {ctaLabel}
          </ButtonLink>
        </div>
      </section>

      {/* ── By condition ── */}
      <section className="py-16 px-5">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-12">
            <h2
              className="text-3xl sm:text-4xl md:text-5xl font-bold mb-3"
              style={{ fontFamily: "'Fredoka', sans-serif", color: '#1E1B4B' }}
            >
              Cada niño es distinto
            </h2>
            <p className="text-indigo-800 font-medium max-w-lg mx-auto">
              Lo que más ayuda según el perfil. Tú eliges cuánto usar de cada cosa.
            </p>
          </div>
          <div className="grid md:grid-cols-3 gap-5">
            {conditions.map(c => (
              <div key={c.name} className={`rounded-3xl border-[3px] ${c.border} ${c.bg} ${c.shadow} p-6`}>
                <div aria-hidden="true" className="text-3xl mb-3">{c.emoji}</div>
                <h3 className="font-bold text-lg mb-2" style={{ fontFamily: "'Fredoka', sans-serif" }}>{c.name}</h3>
                <p className="text-sm text-slate-600 leading-relaxed font-medium">{c.helps}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Family benefits ── */}
      <section className="py-16 px-5">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12">
            <h2
              className="text-3xl sm:text-4xl md:text-5xl font-bold mb-3"
              style={{ fontFamily: "'Fredoka', sans-serif", color: '#1E1B4B' }}
            >
              Y para ti, el respiro
            </h2>
            <p className="text-indigo-800 font-medium max-w-lg mx-auto">
              Criar a un niño con TDAH, TOD o autismo cansa. La app reparte la carga.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-5">
            {familyBenefits.map(b => (
              <div key={b.title} className={`${clay.card} p-6 flex gap-4`}>
                <div aria-hidden="true" className="text-3xl shrink-0">{b.emoji}</div>
                <div>
                  <h3 className="font-bold text-lg mb-1" style={{ fontFamily: "'Fredoka', sans-serif" }}>{b.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed font-medium">{b.desc}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="text-center text-sm text-slate-600 font-medium max-w-2xl mx-auto mt-10">
            Chichirutinas es una herramienta de apoyo para el día a día. No reemplaza el diagnóstico ni la terapia:
            conversa con el especialista de tu hijo sobre cómo usarla.
          </p>
        </div>
      </section>

      {/* ── Founder + proof ── */}
      <section className="py-16 px-5">
        <div className="max-w-5xl mx-auto">
          <h2
            className="text-3xl sm:text-4xl md:text-5xl font-bold mb-3 text-center"
            style={{ fontFamily: "'Fredoka', sans-serif", color: '#1E1B4B' }}
          >
            Hecha en casa, con un niño de verdad
          </h2>
          <p className="text-slate-600 font-medium leading-relaxed max-w-2xl mx-auto text-center mb-12">
            La armé para mi hijo porque ninguna app de rutinas aguantaba un martes cualquiera en nuestra casa.
            La sigo usando con él y la arreglo cada vez que falla. No es perfecta ni la respalda un estudio clínico;
            es honesta y funciona en nuestra mesa del desayuno.
          </p>
          <div className="grid md:grid-cols-3 gap-5">
            {testimonials.map(t => (
              <figure key={t.who} className={`${clay.card} p-6 flex flex-col`}>
                {DRAFT_PROOF && (
                  <span className="self-start mb-3 rounded-lg bg-amber-100 text-amber-800 text-xs font-bold px-2 py-0.5 uppercase tracking-wide">
                    Ejemplo (borrador)
                  </span>
                )}
                <blockquote className="text-slate-700 font-medium leading-relaxed mb-4">“{t.quote}”</blockquote>
                <figcaption className="mt-auto text-sm font-bold text-indigo-600">— {t.who}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* ── FAQ ── */}
      <section className="py-16 px-5">
        <div className="max-w-3xl mx-auto">
          <h2
            className="text-3xl sm:text-4xl md:text-5xl font-bold mb-10 text-center"
            style={{ fontFamily: "'Fredoka', sans-serif", color: '#1E1B4B' }}
          >
            Preguntas frecuentes
          </h2>
          <div className="space-y-3">
            {faqs.map(f => (
              <details key={f.q} className={`${clay.card} group px-6 py-4`}>
                <summary className="cursor-pointer list-none font-bold text-slate-800 flex justify-between items-center gap-4">
                  {f.q}
                  <span aria-hidden className="text-indigo-500 transition-transform motion-reduce:transition-none group-open:rotate-45 text-2xl leading-none">+</span>
                </summary>
                <p className="mt-3 text-slate-600 font-medium leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── How it works ── */}
      <section className="py-16 px-5">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-12">
            <h2
              className="text-3xl sm:text-4xl md:text-5xl font-bold mb-3"
              style={{ fontFamily: "'Fredoka', sans-serif", color: '#1E1B4B' }}
            >
              ¿Cómo empezar?
            </h2>
            <p className="text-indigo-800 font-medium">En 3 pasos, listos para mañana</p>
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
                  <span aria-hidden="true" className="text-3xl">{s.emoji}</span>
                  <span className="text-xs font-bold text-white mt-0.5">Paso {s.n}</span>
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
          <div className="bg-[#4F46E5] rounded-3xl border-[3px] border-indigo-700/40 shadow-[6px_6px_0px_rgba(79,70,229,0.4)] px-8 py-14">
            <div aria-hidden="true" className="text-6xl mb-5">🦁</div>
            <h2
              className="text-3xl sm:text-4xl md:text-5xl font-bold text-white mb-4"
              style={{ fontFamily: "'Fredoka', sans-serif" }}
            >
              Empieza con una sola rutina
            </h2>
            <p className="text-white font-medium mb-10 text-lg">
              Menos de 2 minutos y sin tarjeta. Si no te sirve, te vas y no pasó nada.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <ButtonLink
                unstyled
                to="/signup"
                {...ev('cta-signup', { location: 'final', ...abProps })}
                className="bg-[#C2410C] text-white px-8 py-4 rounded-2xl border-[3px] border-orange-700/40 shadow-[3px_3px_0px_rgba(0,0,0,0.25)] hover:shadow-[1px_1px_0px_rgba(0,0,0,0.25)] hover:translate-y-[2px] transition-all motion-reduce:transition-none motion-reduce:hover:translate-y-0 font-bold text-base text-center"
              >
                Crear mi familia gratis
              </ButtonLink>
              <ButtonLink
                unstyled
                to="/login"
                className="bg-white/15 text-white px-8 py-4 rounded-2xl border-[3px] border-white/30 shadow-[3px_3px_0px_rgba(0,0,0,0.15)] hover:shadow-[1px_1px_0px_rgba(0,0,0,0.15)] hover:translate-y-[2px] transition-all motion-reduce:transition-none motion-reduce:hover:translate-y-0 font-bold text-base text-center"
              >
                Ya tengo cuenta →
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>

      </main>

      {/* Footer */}
      <footer className="py-8 px-5 text-center border-t-[2px] border-indigo-100">
        <div aria-hidden="true" className="text-2xl mb-2">🦁</div>
        <p className="text-indigo-800 font-semibold text-sm">
          Chichirutinas — Hecha por un papá que ya no quería ser el despertador. Gratis hasta que el servidor se queje.
        </p>
      </footer>
    </div>
  );
}
