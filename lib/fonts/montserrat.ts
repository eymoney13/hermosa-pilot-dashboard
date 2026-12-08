import localFont from "next/font/local";

/**
 * Montserrat (latin, weights 500–900, one variable file), kept in the repo
 * rather than loaded through next/font/google: fetching it from Google during
 * Vercel builds failed now and then and took the whole deploy down with it.
 * SIL Open Font License.
 */
export const montserrat = localFont({
  src: "./montserrat-latin.woff2",
  weight: "500 900",
  display: "swap",
  variable: "--font-montserrat",
});
