import { useEffect } from "react";
import { COVER_FONTS } from "@/locales/lib/bookCommons/fonts";

// Every COVER_FONTS family except Poppins/Cormorant Garamond/Playfair
// Display — those three already load app-wide via global.css (Poppins is
// --gb-font-display; the other two are also used by SharedAlbumPage's own
// styling, outside the book editor). See bookCommons/fonts.ts. The rest
// only exist for the book editor's cover/text styling, so loading all ~48
// of them via global.css's single @import meant every page of the app (not
// just the book editor) paid for fetching them on cold boot, and — worse —
// the Font tab's carousel could open while several were still mid-download,
// each one swapping in (and reflowing that preview cell) right as the
// tab-switch slide animation played. Injecting this stylesheet only once
// the editor actually mounts starts the fetch as early as it's actually
// needed, without taxing every other page in the app.
const COVER_FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Lora:wght@400;600;700&family=Caveat:wght@400;600;700&family=Montserrat:wght@400;600;700&family=Merriweather:wght@400;700&family=Quicksand:wght@400;600;700&family=Abril+Fatface&family=Dancing+Script:wght@400;700&family=Great+Vibes&family=Pacifico&family=Open+Sans:wght@400;700&family=Poiret+One&family=Six+Caps&family=Cutive+Mono&family=Fredoka+One&family=Alfa+Slab+One&family=Aclonica&family=Righteous&family=Audiowide&family=Black+Ops+One&family=Berkshire+Swash&family=Chewy&family=Allura&family=Kaushan+Script&family=Niconne&family=Tangerine&family=Shadows+Into+Light&family=Knewave&family=Mystery+Quest&family=Kranky&family=Vast+Shadow&family=Frederickathe+Great&family=Akronim&family=Bangers&family=Sigmar+One&family=Caesar+Dressing&family=Codystar&family=Faster+One&family=Frijole&family=Monoton&family=Ribeye+Marrow&family=Ewert&family=Creepster&family=Special+Elite&family=Unifraktur+Cook:wght@700&family=Rock+Salt&family=Staatliches&family=Damion&family=Modak&display=swap";

let injected = false;

/** Call once from the book editor's top-level route component. */
export const useLoadCoverFonts = () => {
  useEffect(() => {
    if (injected) return;
    injected = true;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = COVER_FONTS_HREF;
    link.onload = () => {
      // Linking the stylesheet only registers these @font-face rules —
      // browsers don't actually fetch a font's file until some rendered
      // text uses it, which for these ~48 decorative families is nowhere
      // until the Font tab's carousel opens. Explicitly requesting each one
      // (default weight only — the carousel preview never renders bold/
      // italic) starts the real download now instead, so PanelText's own
      // `document.fonts.ready` wait usually resolves immediately by the
      // time that tab actually opens.
      COVER_FONTS.forEach((font) => {
        document.fonts.load(`16px ${font.css}`).catch(() => {});
      });
    };
    document.head.appendChild(link);
  }, []);
};
