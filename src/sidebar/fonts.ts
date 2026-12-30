/**
 * Fonts for text that come with macOS or that people often install. IINA gives plugins no list of
 * fonts, so the page looks which of these are there; any other font can be typed.
 */
const KNOWN_FONTS = [
  "American Typewriter", "Andale Mono", "Arial", "Arial Black", "Arial Narrow", "Arial Rounded MT Bold", "Atkinson Hyperlegible",
  "Avenir", "Avenir Next", "Avenir Next Condensed", "Baskerville", "Big Caslon", "Bodoni 72", "Bradley Hand", "Brush Script MT",
  "Cascadia Code", "Chalkboard", "Chalkboard SE", "Chalkduster", "Charter", "Cochin", "Comic Neue", "Comic Sans MS", "Copperplate",
  "Courier", "Courier New", "DejaVu Sans", "DejaVu Sans Mono", "Didot", "DIN Alternate", "DIN Condensed", "Fira Code", "Fira Sans",
  "Futura", "Galvji", "Geneva", "Georgia", "Gill Sans", "Hack", "Helvetica", "Helvetica Neue", "Herculanum", "Hoefler Text",
  "IBM Plex Mono", "IBM Plex Sans", "Impact", "Inter", "Iosevka", "JetBrains Mono", "Lato", "Lucida Grande", "Luminari",
  "Manrope", "Marker Felt", "Menlo", "Merriweather", "Monaco", "Montserrat", "MuseoModerno", "Noteworthy", "Noto Sans", "Noto Serif",
  "Nunito", "Open Sans", "OpenDyslexic", "Optima", "Oswald", "Palatino", "Papyrus", "Phosphate", "Playfair Display", "Poppins",
  "PT Mono", "PT Sans", "PT Sans Caption", "PT Sans Narrow", "PT Serif", "PT Serif Caption", "Raleway", "Roboto", "Roboto Condensed",
  "Roboto Mono", "Rockwell", "Rubik", "SF Compact", "SF Mono", "SF Pro", "SF Pro Display", "SF Pro Rounded", "SF Pro Text",
  "SignPainter", "Skia", "Snell Roundhand", "Source Code Pro", "Source Sans 3", "Source Sans Pro", "STIX Two Text", "Superclarendon",
  "Tahoma", "Times", "Times New Roman", "Trattatello", "Trebuchet MS", "Ubuntu", "Ubuntu Mono", "Verdana", "Work Sans", "Zapfino",
];

const SAMPLE = "mmMWwLli10@Жщ";
const context = document.createElement("canvas").getContext("2d")!;

function width(family: string): number {
  context.font = `72px ${family}`;
  return context.measureText(SAMPLE).width;
}

/**
 * A missing font has the width of the fallback, whichever that is. So does a font that WebKit finds but
 * cannot read, as happened with fonts in ~/Library/Fonts.
 * `name` must come from `parseFont`.
 */
export const isInstalled = (name: string): boolean =>
  ["monospace", "serif"].some((fallback) => width(`"${name}", ${fallback}`) !== width(fallback));

let installed: string[] | null = null;
export const installedFonts = (): string[] => (installed ??= KNOWN_FONTS.filter(isInstalled));
