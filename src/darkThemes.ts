// Tints belong to surfaces only. Interactive colours always come from the user's accent.
export const DARK_THEMES = [
  {
    id: "blackout", name: "Blackout", description: "True black with crisp graphite edges.",
    tint: "#808080", baseTone: 0, cardRadius: 4, backdrop: "none",
  },
  {
    id: "blueprint", name: "Blueprint", description: "Squared navy panels on a drafting grid.",
    tint: "#477cad", baseTone: 10, cardRadius: 2,
    backdrop: "repeating-linear-gradient(0deg, #9dcfff12 0 1px, transparent 1px 24px), repeating-linear-gradient(90deg, #9dcfff12 0 1px, transparent 1px 24px)",
  },
  {
    id: "velvet", name: "Velvet", description: "Soft plum panels against folds of violet.",
    tint: "#a25896", baseTone: 9, cardRadius: 28,
    backdrop: "repeating-linear-gradient(105deg, transparent 0, #e59bdb0f 32px, transparent 76px, #00000020 100px)",
  },
  {
    id: "canopy", name: "Canopy", description: "Forest greens with pools of filtered light.",
    tint: "#478561", baseTone: 8, cardRadius: 20,
    backdrop: "radial-gradient(ellipse at 5% 0%, #96d47826, transparent 46%), radial-gradient(ellipse at 95% 100%, #416c382b, transparent 50%)",
  },
  {
    id: "ember", name: "Ember", description: "Smoked copper with a glow rising from below.",
    tint: "#ac6543", baseTone: 8, cardRadius: 12,
    backdrop: "radial-gradient(ellipse at 50% 115%, #ff8b372e, transparent 65%)",
  },
  {
    id: "deep-current", name: "Deep Current", description: "Petrol blue with tidal rings.",
    tint: "#25838c", baseTone: 6, cardRadius: 24,
    backdrop: "repeating-radial-gradient(ellipse at 100% 0%, transparent 0 44px, #89dcda16 45px, transparent 47px 72px)",
  },
  {
    id: "phosphor", name: "Phosphor", description: "Olive glass, square corners and fine CRT scan lines.",
    tint: "#909049", baseTone: 7, cardRadius: 0,
    backdrop: "repeating-linear-gradient(0deg, transparent 0 3px, #c0cb6a0d 3px 4px)",
  },
  {
    id: "moonstone", name: "Moonstone", description: "Silver slate cut into angular facets.",
    tint: "#7e8098", baseTone: 15, cardRadius: 8,
    backdrop: "linear-gradient(145deg, #c5cbff12 0 24%, transparent 24%), linear-gradient(35deg, transparent 0 68%, #b8bdd90e 68% 84%, transparent 84%)",
  },
] as const;

export type DarkThemeId = "material" | (typeof DARK_THEMES)[number]["id"];
