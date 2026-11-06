export interface Faq {
  q: string;
  a: string;
}

/** Fuente única: la sección visible de la landing y el JSON-LD FAQPage. */
export const faqs: readonly Faq[] = [
  {
    q: '¿De verdad es gratis? ¿Cuál es el truco?',
    a: 'Es gratis mientras no seamos demasiados. Si esto crece tanto que el servidor empieza a costar dinero de verdad, pondremos un precio razonable y te avisaremos antes de cobrar nada. El truco es ese: algún día el servidor tendrá que comer.',
  },
  {
    q: '¿Reemplaza la terapia o al especialista de mi hijo?',
    a: 'No. Es un apoyo para el día a día en casa. Lo ideal es que armes las rutinas y los premios junto con su terapeuta o pediatra.',
  },
  {
    q: '¿Mi hijo necesita un diagnóstico para usarla?',
    a: 'No. Sirve para cualquier niño al que le cueste seguir rutinas. Los apoyos (pasos cortos, horario visual, refuerzo inmediato) están pensados para TDAH, TOD y autismo.',
  },
  {
    q: '¿Y si no cumple las tareas?',
    a: 'Empieza con pocas tareas fáciles para que gane desde el primer día, y sube la dificultad poco a poco. La pantalla de constancia te muestra qué tareas se están cayendo para que las ajustes, sin regaños.',
  },
  {
    q: '¿Qué premios puedo poner?',
    a: 'Los que ustedes definan: un rato de pantalla, elegir la cena, una salida. Los premios los ve y los elige el niño, así tiene control sobre lo que gana.',
  },
  {
    q: '¿Cómo entra mi hijo a la app?',
    a: 'Con un PIN de 4 dígitos. Sus datos quedan dentro de tu espacio familiar y tú puedes revocar sus sesiones.',
  },
];

/** Objeto JSON-LD schema.org/FAQPage con las mismas preguntas que se ven en pantalla. */
export function faqJsonLd(items: readonly Faq[] = faqs): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}
