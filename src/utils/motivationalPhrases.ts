// Frases motivacionales para niños de 6 años con TDAH/ODD
// Diseñadas para ser cortas, positivas y fáciles de entender

export interface MotivationalPhrase {
  text: string;
  emoji: string;
  soundEffect: string; // Onomatopeya visual
}

export const motivationalPhrases: MotivationalPhrase[] = [
  // Frases ultra simples para niños de 6 años (1-2 palabras máximo)
  { text: "¡GENIAL!", emoji: "🌟", soundEffect: "¡WOW!" },
  { text: "¡SÚPER!", emoji: "⭐", soundEffect: "¡ZAS!" },
  { text: "¡BRAVO!", emoji: "🎉", soundEffect: "¡PAM!" },
  { text: "¡SÍ!", emoji: "✨", soundEffect: "¡YEI!" },
  { text: "¡TOP!", emoji: "🚀", soundEffect: "¡BOOM!" },
  { text: "¡CRACK!", emoji: "�", soundEffect: "¡POW!" },
  { text: "¡COOL!", emoji: "😎", soundEffect: "¡WAO!" },
  { text: "¡WOW!", emoji: "🤩", soundEffect: "¡UOH!" },
  { text: "¡PRO!", emoji: "🏆", soundEffect: "¡TAN!" },
  { text: "¡ACE!", emoji: "🎯", soundEffect: "¡PIM!" },
  { text: "¡BRUTAL!", emoji: "�", soundEffect: "¡BAM!" },
  { text: "¡INCREÍBLE!", emoji: "�", soundEffect: "¡WUAU!" },
  { text: "¡PERFECTO!", emoji: "�", soundEffect: "¡TING!" },
  { text: "¡CAMPEÓN!", emoji: "👑", soundEffect: "¡TA-DA!" },
  { text: "¡FANTÁSTICO!", emoji: "🎪", soundEffect: "¡TADA!" },
  { text: "¡MAESTRO!", emoji: "�", soundEffect: "¡PLAS!" },
  { text: "¡HÉROE!", emoji: "🦸", soundEffect: "¡SWOOSH!" },
  { text: "¡MÁGICO!", emoji: "✨", soundEffect: "¡BLING!" },
  { text: "¡ESTRELLA!", emoji: "⭐", soundEffect: "¡SHINE!" },
  { text: "¡WINNER!", emoji: "🥇", soundEffect: "¡YEAH!" }
];

// Función para obtener una frase aleatoria
export const getRandomMotivationalPhrase = (): MotivationalPhrase => {
  const randomIndex = Math.floor(Math.random() * motivationalPhrases.length);
  return motivationalPhrases[randomIndex];
};

// Frases específicas para diferentes tipos de logros
export const getTaskCompletionPhrase = (): MotivationalPhrase => {
  const taskPhrases = motivationalPhrases.filter(phrase => 
    phrase.text.includes('GENIAL') || 
    phrase.text.includes('BRAVO') || 
    phrase.text.includes('CRACK') ||
    phrase.text.includes('CAMPEÓN') ||
    phrase.text.includes('HÉROE')
  );
  const randomIndex = Math.floor(Math.random() * taskPhrases.length);
  return taskPhrases[randomIndex];
};

export const getExtraCoinsPhrase = (): MotivationalPhrase => {
  const extraPhrases = motivationalPhrases.filter(phrase => 
    phrase.text.includes('SÚPER') || 
    phrase.text.includes('WOW') || 
    phrase.text.includes('TOP') ||
    phrase.text.includes('PRO') ||
    phrase.text.includes('WINNER')
  );
  const randomIndex = Math.floor(Math.random() * extraPhrases.length);
  return extraPhrases[randomIndex];
};