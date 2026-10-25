/**
 * Design AeroFolder repris de la version web : marine et orange issus du logo, fond clair froid,
 * cartes blanches. Vert, bleu, orange et rouge restent réservés aux états ; chaque rubrique a une
 * teinte d'identité qui ne sert qu'aux pastilles d'icône.
 */
export const colors = {
  navy950: "#011c43",
  navy900: "#0a2a5c",
  navy800: "#123a78",
  navy500: "#4f74ad",
  /** Bleu pâle : fond des boutons principaux. */
  navy100: "#c6d8f5",

  mist50: "#f8fafd",
  mist100: "#eef2f8",
  mist200: "#dfe6f1",
  mist300: "#c3cfe0",
  ink: "#0d2145",
  inkMuted: "#4a5f7c",
  white: "#ffffff",

  orange500: "#ff7a12",
  action: "#e0733a",
  orange50: "#fff2e6",

  ok700: "#0f6d38",
  ok100: "#ddf3e5",
  watch700: "#1d4f9c",
  watch100: "#dde9fb",
  danger700: "#b4231a",
  danger100: "#fde4e1",
  idle700: "#4d5b6d",
  idle100: "#e3e8ef",
} as const;

/** Teintes d'identité des rubriques (jamais utilisées pour un état). */
export const rubricTints = {
  licence: { fg: "#4f46e5", bg: "#eef0ff" },
  aprs: { fg: "#b45309", bg: "#fdf1e2" },
  qualification: { fg: "#1d4f9c", bg: "#dde9fb" },
  formation: { fg: "#7c3aed", bg: "#f3edff" },
  experience: { fg: "#0e7490", bg: "#e3f6fa" },
  autre: { fg: "#be185d", bg: "#fdecf4" },
} as const;

export type Rubric = keyof typeof rubricTints;

export const fonts = {
  regular: "Figtree_400Regular",
  medium: "Figtree_500Medium",
  semibold: "Figtree_600SemiBold",
  bold: "Figtree_700Bold",
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { card: 18, control: 10, pill: 999 } as const;

/** Fond « ciel » des zones marine du site web : dégradé marine (le halo orange est ajouté par-dessus). */
export const sky = {
  colors: ["#011c43", "#0a2a5c", "#123a78"] as const,
  start: { x: 0, y: 0 },
  end: { x: 1, y: 1 },
};

export const cardShadow = {
  boxShadow: "0 1px 2px rgba(1, 28, 67, 0.07), 0 4px 10px -4px rgba(1, 28, 67, 0.08), 0 14px 32px -14px rgba(1, 28, 67, 0.24)",
} as const;
