import akankshaMauryaQ6WRcsom1W from "@/assets/Textures/akanksha-maurya-Q6W-rCSoM1w-unsplash.svg";
import akankshaMauryaLgx8Py4Tbyi from "@/assets/Textures/akanksha-maurya-lgx8Py4TbYI-unsplash.svg";
import anoopSinghNagiYycdxBcots from "@/assets/Textures/anoop-singh-nagi-yycdX_Bcots-unsplash.svg";
import ayushKumarBswpyk9Zdm4 from "@/assets/Textures/ayush-kumar-BSWpYk9zdM4-unsplash.png";
import mUmarFarooqH8Wq7Qkwi1K from "@/assets/Textures/m-umar-farooq-H8Wq7QKWi1k-unsplash.svg";
import mUmarFarooqOnzdhfblqc0 from "@/assets/Textures/m-umar-farooq-ONZdHFbLqC0-unsplash.svg";
import mUmarFarooqWyuhg7AWwe from "@/assets/Textures/m-umar-farooq-WYuHG7A_WWE-unsplash.svg";
import mUmarFarooqZ77Hslelgn8 from "@/assets/Textures/m-umar-farooq-Z77HSLELgn8-unsplash.svg";
import mUmarFarooq7C1T6Tqdrw from "@/assets/Textures/m-umar-farooq-_7c1t6tQDRw-unsplash.svg";
import mUmarFarooqQtipmlqn3Ka from "@/assets/Textures/m-umar-farooq-qtIpmLQN3KA-unsplash.svg";
import mUmarFarooqS9Qigtgnqqk from "@/assets/Textures/m-umar-farooq-s9qiGTgnqQk-unsplash.svg";
import mUmarFarooqWb3Fhhluv18 from "@/assets/Textures/m-umar-farooq-wb3fHHlUV18-unsplash.svg";
import nightCityArtsRh4Ruc0Wljq from "@/assets/Textures/night-city-arts-RH4RuC0WljQ-unsplash.svg";
import nightCityArtsZgnupqcjy40 from "@/assets/Textures/night-city-arts-ZGNupQcjy40-unsplash.svg";
import pixeliotaQ7Kiocdr5Nc from "@/assets/Textures/pixeliota-Q7KiOcDr5Nc-unsplash.svg";
import publicDomainVectorsSaku2Wykhqe from "@/assets/Textures/public-domain-vectors-SaKU2WyKhQE-unsplash.svg";
import publicDomainVectorsEin6Qjhhyos from "@/assets/Textures/public-domain-vectors-eiN6QjHHyOs-unsplash.svg";
import sonikaAgarwal0Klhltyarca from "@/assets/Textures/sonika-agarwal-0KLhLTyARCA-unsplash.svg";
import sonikaAgarwalTgflaffapbu from "@/assets/Textures/sonika-agarwal-TgFLaFFapBU-unsplash.svg";
import sonikaAgarwalXvkwpunu0U from "@/assets/Textures/sonika-agarwal-XvkWpUnu-0U-unsplash.svg";
import motifCorail from "@/assets/Textures/sonika-agarwal-lQl7UvFG4_Q-unsplash.svg";
import fleursSepia from "@/assets/Textures/sonika-agarwal-mBKjt0INjqc-unsplash.svg";
import coeursRouges from "@/assets/Textures/sonika-agarwal-qZ-0bl6VAZM-unsplash.svg";
import taufikRamadhanNggilysjmqe from "@/assets/Textures/taufik-ramadhan-nggilySjMQE-unsplash.svg";
import twntysix2HbwnFkmd0 from "@/assets/Textures/twntysix-2HBWN_FkmD0-unsplash.svg";
import twntysixLjwpc8A0Dq from "@/assets/Textures/twntysix-LjWPc8a_0DQ-unsplash.svg";
import coeursRose from "@/assets/Textures/akanksha-maurya-w-Rw7cLSMAM-unsplash.svg"
import flower1 from "@/assets/Textures/flower1.png";
import flower2 from "@/assets/Textures/flower2.png";
import floralFront from "@/assets/Textures/floral-front.png";
import floralBack from "@/assets/Textures/floral-back.png";
import floral1Front from "@/assets/Textures/floral1-front.png";
import floral1Back from "@/assets/Textures/floral1-back.png";

export type BackgroundTexture = {
  id: string;
  label: string;
  category: string;
  /** Asset URL of the full-bleed texture image. */
  src: string;
  /** Excluded from the "Background > Motif" picker (see
   * PICKER_BACKGROUND_TEXTURES) — still resolvable by id via
   * getBackgroundTexture, for textures only ever applied indirectly (e.g. a
   * cover template's own backgroundTexture/backgroundTextureBack), never
   * meant to be picked directly off the general texture grid. */
  hidden?: boolean;
};

/** Decorative full-bleed textures selectable from "Background > Motif" for any page.
 *  All textures have been verified to use only CMYK-safe (Fogra39) colours. */
export const BACKGROUND_TEXTURES: BackgroundTexture[] = [
  { id: "akanksha-maurya-Q6W-rCSoM1w", label: "Motif Oriental 3", category: "Oriental", src: akankshaMauryaQ6WRcsom1W },
  { id: "akanksha-maurya-lgx8Py4TbYI", label: "Motif Oriental 4", category: "Oriental", src: akankshaMauryaLgx8Py4Tbyi },
  { id: "coeursRose-Q6W", label: "coeurs", category: "Oriental", src: coeursRose },
  { id: "anoop-singh-nagi-yycdX_Bcots", label: "Géométrique 4", category: "Géométrique", src: anoopSinghNagiYycdxBcots },
  { id: "ayush-kumar-BSWpYk9zdM4", label: "Effet Texture 1", category: "Texture", src: ayushKumarBswpyk9Zdm4 },
  { id: "m-umar-farooq-H8Wq7QKWi1k", label: "Fleurs 5", category: "Floral", src: mUmarFarooqH8Wq7Qkwi1K },
  { id: "m-umar-farooq-ONZdHFbLqC0", label: "Fleurs 6", category: "Floral", src: mUmarFarooqOnzdhfblqc0 },
  { id: "m-umar-farooq-WYuHG7A_WWE", label: "Fleurs 7", category: "Floral", src: mUmarFarooqWyuhg7AWwe },
  { id: "m-umar-farooq-Z77HSLELgn8", label: "Fleurs 8", category: "Floral", src: mUmarFarooqZ77Hslelgn8 },
  { id: "m-umar-farooq-_7c1t6tQDRw", label: "Fleurs 9", category: "Floral", src: mUmarFarooq7C1T6Tqdrw },
  { id: "m-umar-farooq-qtIpmLQN3KA", label: "Fleurs 13", category: "Floral", src: mUmarFarooqQtipmlqn3Ka },
  { id: "m-umar-farooq-s9qiGTgnqQk", label: "Fleurs 14", category: "Floral", src: mUmarFarooqS9Qigtgnqqk },
  { id: "m-umar-farooq-wb3fHHlUV18", label: "Fleurs 16", category: "Floral", src: mUmarFarooqWb3Fhhluv18 },
  { id: "night-city-arts-RH4RuC0WljQ", label: "Art Moderne 1", category: "Moderne", src: nightCityArtsRh4Ruc0Wljq },
  { id: "night-city-arts-ZGNupQcjy40", label: "Art Moderne 2", category: "Moderne", src: nightCityArtsZgnupqcjy40 },
  { id: "pixeliota-Q7KiOcDr5Nc", label: "Design Graphique 1", category: "Graphique", src: pixeliotaQ7Kiocdr5Nc },
  { id: "public-domain-vectors-SaKU2WyKhQE", label: "Divers 8", category: "Divers", src: publicDomainVectorsSaku2Wykhqe },
  { id: "public-domain-vectors-eiN6QjHHyOs", label: "Divers 10", category: "Divers", src: publicDomainVectorsEin6Qjhhyos },
  { id: "sonika-agarwal-0KLhLTyARCA", label: "Pois & Formes 1", category: "Pois & Formes", src: sonikaAgarwal0Klhltyarca },
  { id: "sonika-agarwal-TgFLaFFapBU", label: "Pois & Formes 4", category: "Pois & Formes", src: sonikaAgarwalTgflaffapbu },
  { id: "sonika-agarwal-XvkWpUnu-0U", label: "Pois & Formes 5", category: "Pois & Formes", src: sonikaAgarwalXvkwpunu0U },
  { id: "motif-corail", label: "Motif corail", category: "Divers", src: motifCorail },
  { id: "fleurs-sepia", label: "Fleurs sépia", category: "Floral", src: fleursSepia },
  { id: "coeurs-rouges", label: "Géométrique 6", category: "Géométrique", src: coeursRouges },
  { id: "taufik-ramadhan-nggilySjMQE", label: "Divers 11", category: "Divers", src: taufikRamadhanNggilysjmqe },
  { id: "twntysix-2HBWN_FkmD0", label: "Divers 12", category: "Divers", src: twntysix2HbwnFkmd0 },
  { id: "twntysix-LjWPc8a_0DQ", label: "Divers 13", category: "Divers", src: twntysixLjwpc8A0Dq },
  { id: "flower1", label: "Fleurs Bleu Royal 2", category: "Floral", src: flower1 },
  { id: "flower2", label: "Fleurs Bleu Royal", category: "Floral", src: flower2 },
  // Pre-composed cover backgrounds (coverPolaroid4/coverPolaroid4Back) — the
  // front variant already has its photo cutout baked in bottom-right, and
  // both already include a cream margin on their spine-adjacent edge.
  { id: "floral-front", label: "Fleurs Bleu Royal (Recto)", category: "Floral", src: floralFront, hidden: true },
  { id: "floral-back", label: "Fleurs Bleu Royal (Verso)", category: "Floral", src: floralBack, hidden: true },
  { id: "floral1-front", label: "Fleurs Bleu Royal 2 (Recto)", category: "Floral", src: floral1Front, hidden: true },
  { id: "floral1-back", label: "Fleurs Bleu Royal 2 (Verso)", category: "Floral", src: floral1Back, hidden: true },
];

export const getBackgroundTexture = (id: string | null | undefined): BackgroundTexture | null =>
  BACKGROUND_TEXTURES.find((t) => t.id === id) ?? null;

/** The subset of BACKGROUND_TEXTURES actually offered in "Background > Motif"
 * — excludes entries reserved for indirect use only (see
 * BackgroundTexture['hidden']). */
export const PICKER_BACKGROUND_TEXTURES: BackgroundTexture[] =
  BACKGROUND_TEXTURES.filter((t) => !t.hidden);

/**
 * Per-layout default background texture — a render-time fallback only,
 * never persisted (same rule as DEFAULT_COVER_LAYOUT_COLORS). An explicit
 * Background > Motif pick always wins. Front-cover only: "coverEmpty" has no
 * photo and no text, so instead of a flat colour the front cover defaults to
 * a decorative pattern. The back cover never uses this map — it follows the
 * cover colour resolution instead (front colour, then this layout's own
 * default, then white).
 */
export const DEFAULT_COVER_LAYOUT_TEXTURES: Record<string, string> = {
  coverEmpty: "m-umar-farooq-H8Wq7QKWi1k",
  // Plain repeating pattern (no baked-in cream margin/photo cutout) — the
  // cream margin is now its own explicit div (Spreads.tsx's
  // coverCreamTextRotator/coverCreamBand) layered on top instead of relying
  // on floral-front/floral-back's pre-composed cream edge, so front and
  // back can now share the exact same plain texture.
  coverPolaroid4: "flower2",
  coverPolaroid4Back: "flower2",
};
