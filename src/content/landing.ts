/**
 * Source de vérité des contenus de la landing publique (Mission 9).
 * Un seul endroit vit les textes : les composants lisent ici, l'admin peut
 * surcharger le hero et le footer via la table `landing_content`
 * (clés : hero_title, hero_subtitle, hero_cta_primary, hero_cta_secondary,
 * footer_text) — voir src/app/page.tsx.
 *
 * Règles éditoriales : aucune statistique inventée, aucun témoignage,
 * aucune certification officielle promise, aucun contact fabriqué.
 */

export const club = {
  fullName: "Catholic University of the Congo English Specific Club",
  shortName: "CUC-ESPC",
  university: "Université Catholique du Congo",
  location: "Kinshasa, République démocratique du Congo",
} as const

export const navLinks = [
  { href: "#accueil", label: "Accueil" },
  { href: "#a-propos", label: "À propos" },
  { href: "#programme", label: "Programme" },
  { href: "#fonctionnement", label: "Fonctionnement" },
  { href: "#contact", label: "Contact" },
] as const

export const hero = {
  label: "CUC-ESPC · ENGLISH LANGUAGE CLUB",
  title: "Speak English. Build Confidence. Unlock Opportunities.",
  subtitle:
    "Développez vos compétences en anglais grâce à un encadrement progressif, une pratique régulière et une communauté universitaire engagée.",
  ctaPrimary: "Rejoindre le club",
  ctaSecondary: "Découvrir le programme",
} as const

export const about = {
  title: "Pourquoi rejoindre CUC-ESPC ?",
  intro: `Le ${club.fullName} rassemble les étudiants de l'${club.university} qui veulent faire de l'anglais un atout concret. À ${club.location.replace(", République démocratique du Congo", "")}, le club accompagne chaque membre de ses premiers mots jusqu'à une expression assurée.`,
  benefits: [
    {
      icon: "Mic" as const,
      title: "Expression orale",
      description: "Prenez la parole régulièrement pour gagner en aisance et en fluidité.",
    },
    {
      icon: "BookOpen" as const,
      title: "Vocabulaire",
      description: "Enrichissez votre lexique quotidien, académique et professionnel.",
    },
    {
      icon: "Sparkles" as const,
      title: "Confiance en soi",
      description: "Exprimez-vous en anglais sans craindre l'erreur ni le jugement.",
    },
    {
      icon: "Ear" as const,
      title: "Compréhension",
      description: "Entraînez votre oreille à suivre conversations et documents sonores.",
    },
    {
      icon: "Users" as const,
      title: "Pratique collective",
      description: "Évoluez avec d'autres étudiants dans une communauté bienveillante.",
    },
    {
      icon: "Briefcase" as const,
      title: "Opportunités",
      description: "Préparez les environnements académiques et professionnels anglophones.",
    },
  ],
} as const

export const programme = {
  title: "Un programme adapté à votre niveau",
  subtitle:
    "Deux parcours complémentaires, selon votre point de départ et vos objectifs.",
  levels: [
    {
      tag: "Beginners",
      title: "Commencer ou renforcer ses bases",
      description:
        "Pour les étudiants qui débutent ou souhaitent consolider les fondamentaux : structures essentielles, vocabulaire de base et confiance à l'oral.",
      points: ["Bases grammaticales", "Vocabulaire fondateur", "Premiers échanges oraux"],
    },
    {
      tag: "Advanced Learners",
      title: "Approfondir et communiquer",
      description:
        "Pour les étudiants qui maîtrisent déjà les bases et veulent affiner leur aisance, leur précision et leur capacité à communiquer dans des contextes exigeants.",
      points: ["Nuances et registres", "Communication professionnelle", "Expression argumentée"],
    },
  ],
  animators: {
    title: "Le collège des animateurs",
    description:
      "Le collège des animateurs accompagne les membres, anime les activités et soutient la progression du club. Ses modalités de participation sont définies par le club.",
  },
} as const

export const approach = {
  title: "Notre approche pédagogique",
  subtitle: "Un parcours simple, répété, qui fait progresser à chaque étape.",
  steps: [
    { title: "Encadrement", description: "Un accompagnement structuré par les animateurs du club." },
    { title: "Pratique", description: "Parler, lire, écouter : l'anglais s'apprend en le pratiquant." },
    { title: "Exercices", description: "Des exercices interactifs pour ancrer chaque notion." },
    { title: "Progression", description: "Avancer à votre rythme, du niveau débutant à l'approfondissement." },
    { title: "Interaction", description: "Échanger avec les autres membres et confronter ses acquis." },
    { title: "Évaluation", description: "Mesurer ses progrès et identifier les points à consolider." },
  ],
} as const

export const practice = {
  title: "Apprendre en pratiquant",
  subtitle: "Des activités variées pour travailler toutes les dimensions de la langue.",
  activities: [
    { icon: "Mic" as const, title: "Speaking practice", description: "S'exprimer à l'oral sur des sujets simples puis complexes." },
    { icon: "Type" as const, title: "Vocabulary building", description: "Construire et réutiliser du vocabulaire nouveau." },
    { icon: "Headphones" as const, title: "Listening", description: "Comprendre des audio et des échanges courants." },
    { icon: "SpellCheck" as const, title: "Grammar", description: "Maîtriser les structures qui donnent de la précision." },
    { icon: "BookOpen" as const, title: "Reading", description: "Lire des textes adaptés et en retirer l'essentiel." },
    { icon: "MousePointerClick" as const, title: "Exercices interactifs", description: "S'entraîner avec correction immédiate sur la plateforme." },
  ],
} as const

export const certification = {
  title: "Certification et opportunités",
  description:
    "Les compétences acquises au sein du club peuvent être valorisées dans vos parcours académiques et professionnels. Le club prévoit une reconnaissance de participation selon les modalités du programme ; aucune certification externe n'est promise.",
  points: [
    "Un niveau d'anglais plus solide pour vos études",
    "Une meilleure préparation aux environnements anglophones",
    "Une trace concrète de votre implication au sein du club",
  ],
} as const

export const joinSteps = {
  title: "Comment rejoindre le club ?",
  subtitle: "Trois étapes, quelques minutes.",
  steps: [
    {
      step: "1",
      title: "Découvrir le club",
      description: "Parcourez le programme et l'approche pédagogique de CUC-ESPC.",
      action: { href: "#programme", label: "Voir le programme" },
    },
    {
      step: "2",
      title: "S'inscrire",
      description: "Créez votre compte en quelques secondes et recevez votre identifiant personnel.",
      action: { href: "/register", label: "Créer un compte" },
    },
    {
      step: "3",
      title: "Accéder à son espace",
      description: "Connectez-vous pour suivre vos cours, leçons et exercices.",
      action: { href: "/login", label: "Ouvrir mon espace" },
    },
  ],
} as const

export const faq = {
  title: "Questions fréquentes",
  items: [
    {
      q: "Qui peut rejoindre le club ?",
      a: "Tout étudiant de l'Université Catholique du Congo souhaitant progresser en anglais, quel que soit son niveau actuel.",
    },
    {
      q: "Faut-il déjà parler anglais ?",
      a: "Non. Le parcours Beginners est conçu pour démarrer ou consolider les bases ; les apprenants plus avancés rejoignent le parcours Advanced Learners.",
    },
    {
      q: "Comment se déroulent les activités ?",
      a: "Les activités suivent une progression encadrée : pratique orale, vocabulaire, compréhension, grammaire et exercices interactifs. Le détail des séances est communiqué par le collège des animateurs.",
    },
    {
      q: "Comment accéder aux cours ?",
      a: "Après inscription et connexion, votre espace d'apprentissage donne accès aux cours, leçons et exercices qui vous sont ouverts.",
    },
    {
      q: "Existe-t-il un certificat ?",
      a: "Une reconnaissance de participation peut être prévue selon les modalités du programme. Aucune certification externe n'est promise par le club.",
    },
    {
      q: "Comment rejoindre le collège des animateurs ?",
      a: "Les modalités de participation au collège des animateurs sont définies par le club ; adressez-vous aux animateurs en place pour en connaître les conditions.",
    },
  ],
} as const

export const contact = {
  title: "Une question sur le club ?",
  description:
    "La meilleure porte d'entrée reste la plateforme : créez votre compte pour être recontacté par le club, ou connectez-vous si vous êtes déjà membre. Pour une question directe, adressez-vous au collège des animateurs sur le campus.",
  primary: { href: "/register", label: "Rejoindre le club" },
  secondary: { href: "/login", label: "Espace membre" },
} as const

export const finalCta = {
  title: "Your English Journey Starts Here.",
  description:
    "Rejoignez une communauté universitaire qui fait de l'anglais un véritable outil d'apprentissage, de communication et d'ouverture professionnelle.",
  button: "Rejoindre CUC-ESPC",
} as const
