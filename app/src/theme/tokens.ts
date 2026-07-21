/**
 * The whole visual system in one file.
 *
 * The motif is the garment swing tag — the printed card clipped to every item in
 * a resale warehouse. Listing cards carry a hairline border, a punched hole, and
 * monospace field labels set like care-label print. That is where all the
 * boldness is spent; everything else stays quiet so the listing content reads.
 *
 * Deliberately NOT: cream paper, serif display, terracotta accent. That palette
 * is the current house style of every AI-designed product and says nothing about
 * second-hand clothing.
 */

export const color = {
  /** Cool near-white, the colour of tag stock — not warm cream. */
  paper: "#F7F7F5",
  /** One step down, for the surface behind a tag so its edge reads. */
  paperSunk: "#EFEFEC",
  ink: "#1A1A1A",
  /** Secondary text: field values, timestamps, helper copy. */
  inkMuted: "#6B6B66",
  /** Tertiary: only for text that may go unread. */
  inkFaint: "#9A9A93",
  /** Hairlines, tag borders, dividers. Never used for text. */
  line: "#D8D6D0",
  /** The single confident action colour. One per screen, ideally. */
  accent: "#2438E0",
  accentSunk: "#1B2BB0",
  /** Success, and only ever the "live" state. */
  live: "#1F8A4C",
  /** Needs-review only. Not a general warning colour. */
  flag: "#C2410C",
  /** Backgrounds for the two status colours, at tag-print density. */
  liveWash: "#E7F2EB",
  flagWash: "#FBEDE6",
  accentWash: "#E9EBFC",
  white: "#FFFFFF",
} as const;

export const font = {
  /** Condensed, utilitarian. Headings and the tag's own title. */
  display: "Archivo_600SemiBold",
  displayBold: "Archivo_700Bold",
  /** Body copy and anything the seller reads at length. */
  body: "Inter_400Regular",
  bodyMedium: "Inter_500Medium",
  bodySemi: "Inter_600SemiBold",
  /** Care-label field labels: BRAND / SIZE / COMPOSITION. */
  mono: "SpaceMono_400Regular",
  monoBold: "SpaceMono_700Bold",
} as const;

/**
 * A short scale. Anything not on it is a mistake rather than a decision.
 * `label` is the care-label register: small, uppercase, widely tracked.
 */
export const type = {
  display: { fontFamily: font.displayBold, fontSize: 30, lineHeight: 34 },
  title: { fontFamily: font.display, fontSize: 22, lineHeight: 27 },
  heading: { fontFamily: font.display, fontSize: 17, lineHeight: 22 },
  body: { fontFamily: font.body, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: font.bodySemi, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: font.body, fontSize: 13, lineHeight: 18 },
  label: {
    fontFamily: font.mono,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1.1,
    textTransform: "uppercase" as const,
  },
  mono: { fontFamily: font.mono, fontSize: 13, lineHeight: 19 },
  /** For the activation metric — the one number worth setting large. */
  metric: { fontFamily: font.displayBold, fontSize: 40, lineHeight: 42 },
} as const;

/** 4pt base. Tag interiors use `md`; screen gutters use `lg`. */
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

/**
 * Printed card stock has a slight round, not a soft app radius. Kept small on
 * purpose — anything above 8 starts reading as a generic SaaS card.
 */
export const radius = {
  tag: 6,
  chip: 3,
  control: 6,
  full: 999,
} as const;

/** Hairline everywhere. The tag's edge is the design; a heavy border is not. */
export const border = {
  hairline: 1,
  emphasis: 2,
} as const;

/** The punched hole at the top of every tag — the signature detail. */
export const tag = {
  holeSize: 13,
  /** Distance from the tag's top edge to the hole's centre. */
  holeInset: 15,
  /** Content clears the hole. */
  headerPadding: 30,
} as const;

/** Minimal by design. One calm transition when a listing lands, and nothing else. */
export const motion = {
  fast: 140,
  base: 220,
  /** The single orchestrated moment: extraction finishing into the review screen. */
  reveal: 420,
} as const;

/** WCAG minimum tap target. Every control clears this. */
export const MIN_TAP = 44;
