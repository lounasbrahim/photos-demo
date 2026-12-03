import "dotenv/config";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index";

const client = postgres(process.env.DATABASE_URL!);
const db = drizzle(client, { schema });

async function seed() {
  console.log("🌱 Seeding database...\n");

  // ─── Self-print provider (always available) ─────────────────────────────
  await db
    .insert(schema.printProviders)
    .values({
      id: "self",
      name: "Self Print (PDF Download)",
      type: "self",
      active: true,
      config: {},
    })
    .onConflictDoNothing();

  console.log("✓ Print providers seeded");

  // ─── Hardcover 21x21 Product ────────────────────────────────────────────
  await db
    .insert(schema.products)
    .values({
      id: "hardcover-21x21",
      type: "BOOK",
      name: "Hardcover 21×21",
      description: "21×21cm hardcover photo book, 24 pages",
      specs: {
        catalog: {
          shortName: "Carré",
          sizeLabel: "21×21 cm",
          priceDA: 2900,
          binding: "Couverture rigide",
          aspectRatio: "1 / 1",
          badge: "Populaire",
        },
        spine: { width: 7, height: 223 },
        front: {
          width: 219,
          height: 223,
          possibleLayouts: [
            "cover1photo1text1",
            "cover1photo1text2",
            "cover1photo2",
            "coverEmpty",
          ],
          defaultLayout: "cover1photo1text1",
        },
        back: {
          width: 219,
          height: 223,
          possibleLayouts: [
            "cover1photo1text1",
            "cover1photo1text2",
            "cover1photo2",
            "emptyCover",
            "coverEmpty",
          ],
          defaultLayout: "emptyCover",
        },
        pages: {
          width: 213,
          height: 216,
          possibleLayouts: [
            "1photo1",
            "1photo1text1",
            "1photo2",
            "1photo2text1",
            "1photo3",
            "2photos1",
            "2photos1text1",
            "2photos2",
            "2photos2text1",
            "3photos1",
            "3photos1text1",
            "4photos1",
            "4photos1text1",
            "text1",
            "empty",
          ],
          defaultLayout: "1photo3",
        },
        minPages: 24,
        maxPages: 128,
        margins: { top: 10, right: 10, bottom: 10, left: 10 },
        offsets: { before: 3.5, after: 0 },
      },
      layouts: {
        // Cover layouts
        cover1photo1text1: {
          photos: [{ top: 10, left: 10, width: 199, height: 163 }],
          texts: [
            {
              topCenter: 193,
              left: 10,
              width: 199,
              maxLines: 2,
              fontStyle: "lg",
            },
          ],
        },
        cover1photo1text2: {
          photos: [{ top: 40, left: 10, width: 199, height: 163 }],
          texts: [
            {
              topCenter: 20,
              left: 10,
              width: 199,
              maxLines: 2,
              fontStyle: "lg",
            },
          ],
        },
        cover1photo2: {
          photos: [{ top: 10, left: 10, width: 199, height: 203 }],
        },
        coverEmpty: {},
        emptyCover: {},
        // Page layouts
        "1photo1": {
          photos: [{ top: 10, left: 10, width: 193, height: 156 }],
          texts: [
            {
              topCenter: 186,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        "1photo1text1": {
          photos: [{ top: 10, left: 10, width: 193, height: 126 }],
          texts: [
            {
              topCenter: 156,
              left: 10,
              width: 193,
              maxLines: 4,
              fontStyle: "md",
            },
          ],
        },
        "1photo2": {
          photos: [{ top: 10, left: 10, width: 193, height: 196 }],
        },
        "1photo2text1": {
          photos: [{ top: 10, left: 10, width: 193, height: 156 }],
          texts: [
            {
              topCenter: 186,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        "1photo3": {
          photos: [{ top: 0, left: 0, width: 213, height: 216 }],
        },
        "2photos1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 126 },
            { top: 10, left: 108.5, width: 94.5, height: 126 },
          ],
          texts: [
            {
              topCenter: 156,
              left: 10,
              width: 193,
              maxLines: 4,
              fontStyle: "md",
            },
          ],
        },
        "2photos1text1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 126 },
            { top: 10, left: 108.5, width: 94.5, height: 126 },
          ],
          texts: [
            {
              topCenter: 156,
              left: 10,
              width: 193,
              maxLines: 4,
              fontStyle: "md",
            },
          ],
        },
        "2photos2": {
          photos: [
            { top: 10, left: 10, width: 193, height: 96 },
            { top: 110, left: 10, width: 193, height: 96 },
          ],
        },
        "2photos2text1": {
          photos: [
            { top: 10, left: 10, width: 193, height: 76 },
            { top: 90, left: 10, width: 193, height: 76 },
          ],
          texts: [
            {
              topCenter: 186,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        "3photos1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 96 },
            { top: 10, left: 108.5, width: 94.5, height: 96 },
            { top: 110, left: 10, width: 193, height: 96 },
          ],
        },
        "3photos1text1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 76 },
            { top: 10, left: 108.5, width: 94.5, height: 76 },
            { top: 90, left: 10, width: 193, height: 76 },
          ],
          texts: [
            {
              topCenter: 186,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        "4photos1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 96 },
            { top: 10, left: 108.5, width: 94.5, height: 96 },
            { top: 110, left: 10, width: 94.5, height: 96 },
            { top: 110, left: 108.5, width: 94.5, height: 96 },
          ],
        },
        "4photos1text1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 76 },
            { top: 10, left: 108.5, width: 94.5, height: 76 },
            { top: 90, left: 10, width: 94.5, height: 76 },
            { top: 90, left: 108.5, width: 94.5, height: 76 },
          ],
          texts: [
            {
              topCenter: 186,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        text1: {
          texts: [
            {
              topCenter: 108,
              left: 10,
              width: 193,
              maxLines: 10,
              fontStyle: "md",
            },
          ],
        },
        empty: {},
      },
      fontStyles: {
        lg: { cqw: 3.87, mm: 8.48, lineHeight: 1.2, weight: 700 },
        md: { cqw: 2.26, mm: 4.94, lineHeight: 1.4, weight: 500 },
        spine: { cqw: 2.26, mm: 4.94, lineHeight: 1.4, weight: 500 },
      },
      template: {
        frontCover: "cover1photo1text1",
        backCover: "emptyCover",
        pages: Array.from({ length: 24 }, () => "1photo3"),
      },
      baseCost: 1,
      active: true,
    })
    .onConflictDoNothing();

  console.log("✓ Products seeded");

  // ─── Hardcover 21x27 Product ─────────────────────────────────────────────
  await db
    .insert(schema.products)
    .values({
      id: "hardcover-21x27",
      type: "BOOK",
      name: "Hardcover 21×27",
      description: "21×27cm portrait hardcover photo book, 24 pages",
      specs: {
        catalog: {
          shortName: "Portrait",
          sizeLabel: "21×27 cm",
          priceDA: 3200,
          binding: "Couverture rigide",
          aspectRatio: "213 / 270",
        },
        spine: { width: 7, height: 277 },
        front: {
          width: 219,
          height: 277,
          possibleLayouts: [
            "cover1photo1text1", "cover1photo1text2", "cover1photo1textHeart",
            "cover1photo1", "coverTitle",
            "coverFramedPhoto", "coverTitleTop", "coverPhotoCaption", "coverPhotoFrame",
            "coverPhotoBandRight", "coverPhotoBandLeft",
            "coverPhotoCentered", "coverEmpty",
          ],
          defaultLayout: "cover1photo1text1",
        },
        back: {
          width: 219,
          height: 277,
          possibleLayouts: [
            "emptyCover", "coverEmpty", "cover1text1", "coverTitle", "cover1photo1",
            "coverFramedPhoto", "coverTitleTop", "coverPhotoCaption", "coverPhotoFrame",
            "coverPhotoBandRight", "coverPhotoBandLeft",
            "coverPhotoCentered",
          ],
          defaultLayout: "emptyCover",
        },
        pages: {
          width: 213,
          height: 270,
          possibleLayouts: [
            "1text1", "empty",
            "1photo1text1", "1photo1", "1photo1text2", "1photo2", "1photo3",
            "1photo4", "1photo4text1", "1photo5", "1photo5text1",
            "2photos1text1", "2photos1", "2photos1text2", "2photos2",
            "2photos3text1", "2photos3",
            "2photos4text1", "2photos4",
            "3photos1text1", "3photos1text2", "3photos1", "3photos2",
            "3photos3text1", "3photos5", "3photos3text2", "3photos3",
            "3photos4text1", "3photos4",
            "4photos1text1", "4photos1", "4photos1text2", "4photos2",
            "4photos3text1", "4photos3",
            "4photos4text1", "4photos4",
            "5photos1text1", "5photos1",
            "5photos2", "5photos3",
            "5photos4text1", "5photos4",
            "5photos5", "5photos6",
            "6photos1text1", "6photos8", "6photos1",
            "6photos2text1", "6photos2",
            "6photos3", "6photos4", "6photos5",
            "6photos6text1", "6photos7", "6photos10text1",
            "7photos1", "7photos1text1", "7photos2", "7photos3", "7photos4",
            "7photos5text1", "7photos6text1", "7photos6",
            "8photos1", "8photos2", "8photos3", "8photos4",
            "8photos5text1", "8photos6text1",
            "9photos1", "9photos1text1",
          ],
          defaultLayout: "1photo3",
        },
        minPages: 24,
        maxPages: 128,
        margins: { top: 10, right: 10, bottom: 10, left: 10 },
        offsets: { before: 3.5, after: 0 },
      },
      layouts: {
        "1photo3": {
          photos: [{ top: 0, left: 0, width: 213, height: 270 }],
        },
        "1text1": {
          texts: [
            {
              topCenter: 135,
              left: 31.5,
              width: 150,
              maxLines: 25,
              fontStyle: "md",
            },
          ],
        },
        empty: {},
        cover1photo1: {
          photos: [{ top: 0, left: 0, width: 219, height: 277 }],
        },
        cover1photo1text1: {
          photos: [{ top: 10, left: 10, width: 199, height: 220 }],
          texts: [
            {
              topCenter: 257,
              left: 10,
              width: 199,
              maxLines: 2,
              fontStyle: "lg",
            },
          ],
        },
        cover1text1: {
          texts: [
            {
              topCenter: 138.5,
              left: 20,
              width: 179,
              maxLines: 4,
              fontStyle: "lg",
            },
          ],
        },
        coverEmpty: {},
        emptyCover: {},
      },
      fontStyles: {
        lg: { cqw: 3.87, mm: 8.48, lineHeight: 1.2, weight: 700 },
        md: { cqw: 2.26, mm: 4.94, lineHeight: 1.4, weight: 500 },
        spine: { cqw: 2.26, mm: 4.94, lineHeight: 1.4, weight: 500 },
      },
      template: {
        frontCover: "cover1photo1text1",
        backCover: "emptyCover",
        pages: Array.from({ length: 24 }, () => "1photo3"),
      },
      baseCost: 1,
      active: true,
    })
    .onConflictDoNothing();

  console.log("✓ Hardcover 21×27 product seeded");

  // ─── Softcover 21x21 Product ─────────────────────────────────────────────
  // Same geometry/layouts as hardcover-21x21 — the only real difference is
  // no `spine` (flexible cover, no rigid spine block) and its own catalog
  // metadata (lower price, "Couverture souple" binding label).
  await db
    .insert(schema.products)
    .values({
      id: "softcover-21x21",
      type: "BOOK",
      name: "Softcover 21×21",
      description: "21×21cm softcover photo book, 24 pages",
      specs: {
        catalog: {
          shortName: "Carré",
          sizeLabel: "21×21 cm",
          priceDA: 2200,
          binding: "Couverture souple",
          aspectRatio: "1 / 1",
        },
        // No `spine` — this is the signal that disables the spine strip in
        // both the live editor and the PDF renderer (see BookContext.tsx /
        // EditorPageLayout.tsx, both already do `product.spine?.width ?? 0`).
        // Fuji perfect-bound (dos carré collé) spec: 5mm bleed around the
        // 213x216 page block, not hardcover's casewrap-overhang convention.
        front: {
          width: 218,
          height: 226,
          possibleLayouts: [
            "cover1photo1text1",
            "cover1photo1text2",
            "cover1photo2",
            "coverEmpty",
          ],
          defaultLayout: "cover1photo1text1",
        },
        back: {
          width: 218,
          height: 226,
          possibleLayouts: [
            "cover1photo1text1",
            "cover1photo1text2",
            "cover1photo2",
            "emptyCover",
            "coverEmpty",
          ],
          defaultLayout: "emptyCover",
        },
        pages: {
          width: 213,
          height: 216,
          possibleLayouts: [
            "1photo1",
            "1photo1text1",
            "1photo2",
            "1photo2text1",
            "1photo3",
            "2photos1",
            "2photos1text1",
            "2photos2",
            "2photos2text1",
            "3photos1",
            "3photos1text1",
            "4photos1",
            "4photos1text1",
            "text1",
            "empty",
          ],
          defaultLayout: "1photo3",
        },
        minPages: 24,
        maxPages: 128,
        margins: { top: 10, right: 10, bottom: 10, left: 10 },
        offsets: { before: 3.5, after: 0 },
      },
      layouts: {
        // Cover layouts
        cover1photo1text1: {
          photos: [{ top: 10, left: 10, width: 199, height: 163 }],
          texts: [
            {
              topCenter: 193,
              left: 10,
              width: 199,
              maxLines: 2,
              fontStyle: "lg",
            },
          ],
        },
        cover1photo1text2: {
          photos: [{ top: 40, left: 10, width: 199, height: 163 }],
          texts: [
            {
              topCenter: 20,
              left: 10,
              width: 199,
              maxLines: 2,
              fontStyle: "lg",
            },
          ],
        },
        cover1photo2: {
          photos: [{ top: 10, left: 10, width: 199, height: 203 }],
        },
        coverEmpty: {},
        // Page layouts
        "1photo1": {
          photos: [{ top: 10, left: 10, width: 193, height: 156 }],
          texts: [
            {
              topCenter: 186,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        "1photo1text1": {
          photos: [{ top: 10, left: 10, width: 193, height: 126 }],
          texts: [
            {
              topCenter: 156,
              left: 10,
              width: 193,
              maxLines: 4,
              fontStyle: "md",
            },
          ],
        },
        "1photo2": {
          photos: [{ top: 10, left: 10, width: 193, height: 196 }],
        },
        "1photo2text1": {
          photos: [{ top: 10, left: 10, width: 193, height: 156 }],
          texts: [
            {
              topCenter: 186,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        "1photo3": {
          photos: [{ top: 0, left: 0, width: 213, height: 216 }],
        },
        "2photos1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 126 },
            { top: 10, left: 108.5, width: 94.5, height: 126 },
          ],
          texts: [
            {
              topCenter: 156,
              left: 10,
              width: 193,
              maxLines: 4,
              fontStyle: "md",
            },
          ],
        },
        "2photos1text1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 126 },
            { top: 10, left: 108.5, width: 94.5, height: 126 },
          ],
          texts: [
            {
              topCenter: 156,
              left: 10,
              width: 193,
              maxLines: 4,
              fontStyle: "md",
            },
          ],
        },
        "2photos2": {
          photos: [
            { top: 10, left: 10, width: 193, height: 96 },
            { top: 110, left: 10, width: 193, height: 96 },
          ],
        },
        "2photos2text1": {
          photos: [
            { top: 10, left: 10, width: 193, height: 76 },
            { top: 90, left: 10, width: 193, height: 76 },
          ],
          texts: [
            {
              topCenter: 186,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        "3photos1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 96 },
            { top: 10, left: 108.5, width: 94.5, height: 96 },
            { top: 110, left: 10, width: 193, height: 96 },
          ],
        },
        "3photos1text1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 76 },
            { top: 10, left: 108.5, width: 94.5, height: 76 },
            { top: 90, left: 10, width: 193, height: 76 },
          ],
          texts: [
            {
              topCenter: 186,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        "4photos1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 96 },
            { top: 10, left: 108.5, width: 94.5, height: 96 },
            { top: 110, left: 10, width: 94.5, height: 96 },
            { top: 110, left: 108.5, width: 94.5, height: 96 },
          ],
        },
        "4photos1text1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 76 },
            { top: 10, left: 108.5, width: 94.5, height: 76 },
            { top: 90, left: 10, width: 94.5, height: 76 },
            { top: 90, left: 108.5, width: 94.5, height: 76 },
          ],
          texts: [
            {
              topCenter: 186,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        text1: {
          texts: [
            {
              topCenter: 108,
              left: 10,
              width: 193,
              maxLines: 10,
              fontStyle: "md",
            },
          ],
        },
        empty: {},
      },
      fontStyles: {
        lg: { cqw: 3.87, mm: 8.48, lineHeight: 1.2, weight: 700 },
        md: { cqw: 2.26, mm: 4.94, lineHeight: 1.4, weight: 500 },
        spine: { cqw: 2.26, mm: 4.94, lineHeight: 1.4, weight: 500 },
      },
      template: {
        frontCover: "cover1photo1text1",
        backCover: "emptyCover",
        pages: Array.from({ length: 24 }, () => "1photo3"),
      },
      baseCost: 1,
      active: true,
    })
    .onConflictDoNothing();

  console.log("✓ Softcover 21×21 product seeded");

  // ─── Softcover 21x27 Product ─────────────────────────────────────────────
  // Same geometry/layouts as hardcover-21x27 (portrait) — no `spine`, own
  // catalog metadata (lower price, "Couverture souple" binding label).
  await db
    .insert(schema.products)
    .values({
      id: "softcover-21x27",
      type: "BOOK",
      name: "Softcover 21×27",
      description: "21×27cm portrait softcover photo book, 24 pages",
      specs: {
        catalog: {
          shortName: "Portrait",
          sizeLabel: "21×27 cm",
          priceDA: 2500,
          binding: "Couverture souple",
          aspectRatio: "213 / 270",
        },
        // No `spine` — flexible cover, no rigid spine block.
        // Fuji perfect-bound (dos carré collé) spec: 5mm bleed around the
        // 213x270 page block, not hardcover's casewrap-overhang convention.
        front: {
          width: 218,
          height: 280,
          possibleLayouts: [
            "cover1photo1text1",
            "cover1photo1text2",
            "cover1photo2",
            "coverEmpty",
          ],
          defaultLayout: "cover1photo1text1",
        },
        back: {
          width: 218,
          height: 280,
          possibleLayouts: [
            "cover1photo1text1",
            "cover1photo1text2",
            "cover1photo2",
            "emptyCover",
            "coverEmpty",
          ],
          defaultLayout: "emptyCover",
        },
        pages: {
          width: 213,
          height: 270,
          possibleLayouts: [
            "1photo1",
            "1photo1text1",
            "1photo2",
            "1photo2text1",
            "1photo3",
            "2photos1",
            "2photos1text1",
            "2photos2",
            "2photos2text1",
            "3photos1",
            "3photos1text1",
            "4photos1",
            "4photos1text1",
            "text1",
            "empty",
          ],
          defaultLayout: "1photo3",
        },
        minPages: 24,
        maxPages: 128,
        margins: { top: 10, right: 10, bottom: 10, left: 10 },
        offsets: { before: 3.5, after: 0 },
      },
      layouts: {
        // Cover layouts
        cover1photo1text1: {
          photos: [{ top: 10, left: 10, width: 199, height: 217 }],
          texts: [
            {
              topCenter: 247,
              left: 10,
              width: 199,
              maxLines: 2,
              fontStyle: "lg",
            },
          ],
        },
        cover1photo1text2: {
          photos: [{ top: 40, left: 10, width: 199, height: 217 }],
          texts: [
            {
              topCenter: 20,
              left: 10,
              width: 199,
              maxLines: 2,
              fontStyle: "lg",
            },
          ],
        },
        cover1photo2: {
          photos: [{ top: 10, left: 10, width: 199, height: 257 }],
        },
        coverEmpty: {},
        // Page layouts
        "1photo1": {
          photos: [{ top: 10, left: 10, width: 193, height: 210 }],
          texts: [
            {
              topCenter: 240,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        "1photo1text1": {
          photos: [{ top: 10, left: 10, width: 193, height: 180 }],
          texts: [
            {
              topCenter: 210,
              left: 10,
              width: 193,
              maxLines: 4,
              fontStyle: "md",
            },
          ],
        },
        "1photo2": {
          photos: [{ top: 10, left: 10, width: 193, height: 250 }],
        },
        "1photo2text1": {
          photos: [{ top: 10, left: 10, width: 193, height: 210 }],
          texts: [
            {
              topCenter: 240,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        "1photo3": {
          photos: [{ top: 0, left: 0, width: 213, height: 270 }],
        },
        "2photos1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 180 },
            { top: 10, left: 108.5, width: 94.5, height: 180 },
          ],
          texts: [
            {
              topCenter: 210,
              left: 10,
              width: 193,
              maxLines: 4,
              fontStyle: "md",
            },
          ],
        },
        "2photos1text1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 180 },
            { top: 10, left: 108.5, width: 94.5, height: 180 },
          ],
          texts: [
            {
              topCenter: 210,
              left: 10,
              width: 193,
              maxLines: 4,
              fontStyle: "md",
            },
          ],
        },
        "2photos2": {
          photos: [
            { top: 10, left: 10, width: 193, height: 123 },
            { top: 137, left: 10, width: 193, height: 123 },
          ],
        },
        "2photos2text1": {
          photos: [
            { top: 10, left: 10, width: 193, height: 103 },
            { top: 117, left: 10, width: 193, height: 103 },
          ],
          texts: [
            {
              topCenter: 240,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        "3photos1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 123 },
            { top: 10, left: 108.5, width: 94.5, height: 123 },
            { top: 137, left: 10, width: 193, height: 123 },
          ],
        },
        "3photos1text1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 103 },
            { top: 10, left: 108.5, width: 94.5, height: 103 },
            { top: 117, left: 10, width: 193, height: 103 },
          ],
          texts: [
            {
              topCenter: 240,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        "4photos1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 123 },
            { top: 10, left: 108.5, width: 94.5, height: 123 },
            { top: 137, left: 10, width: 94.5, height: 123 },
            { top: 137, left: 108.5, width: 94.5, height: 123 },
          ],
        },
        "4photos1text1": {
          photos: [
            { top: 10, left: 10, width: 94.5, height: 103 },
            { top: 10, left: 108.5, width: 94.5, height: 103 },
            { top: 117, left: 10, width: 94.5, height: 103 },
            { top: 117, left: 108.5, width: 94.5, height: 103 },
          ],
          texts: [
            {
              topCenter: 240,
              left: 10,
              width: 193,
              maxLines: 2,
              fontStyle: "md",
            },
          ],
        },
        text1: {
          texts: [
            {
              topCenter: 135,
              left: 10,
              width: 193,
              maxLines: 10,
              fontStyle: "md",
            },
          ],
        },
        empty: {},
      },
      fontStyles: {
        lg: { cqw: 3.87, mm: 8.48, lineHeight: 1.2, weight: 700 },
        md: { cqw: 2.26, mm: 4.94, lineHeight: 1.4, weight: 500 },
        spine: { cqw: 2.26, mm: 4.94, lineHeight: 1.4, weight: 500 },
      },
      template: {
        frontCover: "cover1photo1text1",
        backCover: "emptyCover",
        pages: Array.from({ length: 24 }, () => "1photo3"),
      },
      baseCost: 1,
      active: true,
    })
    .onConflictDoNothing();

  console.log("✓ Softcover 21×27 product seeded");

  // ─── Photo prints (unit prints) ───────────────────────────────────────────
  // Prices are a first-pass estimate proportional to print surface area
  // relative to the 10×15 baseline (150cm² → 15 DA, i.e. ~0.1 DA/cm²), not
  // a real pricing decision — adjust once actual per-format costs are known.
  // widthMm/heightMm drive the crop aspect ratio and the minimum photo
  // resolution required for a sharp print (see PrintUnit.utils.ts).
  const photoPrintProducts = [
    {
      id: "photo-print-10x10",
      name: "Tirage photo 10×10",
      description: "Tirage carré 10×10 cm sur papier premium",
      catalog: {
        shortName: "10×10",
        sizeLabel: "10×10 cm",
        priceDA: 10,
        binding: "—",
        aspectRatio: "10 / 10",
        widthMm: 100,
        heightMm: 100,
      },
    },
    {
      id: "photo-print-10x15",
      name: "Tirage photo 10×15",
      description: "Tirage classique 10×15 cm sur papier premium",
      catalog: {
        shortName: "10×15",
        sizeLabel: "10×15 cm",
        priceDA: 15,
        binding: "—",
        aspectRatio: "10 / 15",
        widthMm: 100,
        heightMm: 150,
      },
    },
    {
      id: "photo-print-11x15",
      name: "Tirage photo 11×15",
      description: "Tirage 11×15 cm sur papier premium",
      catalog: {
        shortName: "11×15",
        sizeLabel: "11×15 cm",
        priceDA: 17,
        binding: "—",
        aspectRatio: "11 / 15",
        badge: "NOUVEAU",
        widthMm: 110,
        heightMm: 150,
      },
    },
    {
      id: "photo-print-15x20",
      name: "Agrandissement 15×20",
      description: "Agrandissement 15×20 cm sur papier premium",
      catalog: {
        shortName: "15×20",
        sizeLabel: "15×20 cm",
        priceDA: 30,
        binding: "—",
        aspectRatio: "15 / 20",
        widthMm: 150,
        heightMm: 200,
      },
    },
    {
      id: "photo-print-20x20",
      name: "Agrandissement 20×20",
      description: "Agrandissement carré 20×20 cm sur papier premium",
      catalog: {
        shortName: "20×20",
        sizeLabel: "20×20 cm",
        priceDA: 40,
        binding: "—",
        aspectRatio: "20 / 20",
        widthMm: 200,
        heightMm: 200,
      },
    },
    {
      id: "photo-print-20x30",
      name: "Agrandissement 20×30",
      description: "Agrandissement 20×30 cm sur papier premium",
      catalog: {
        shortName: "20×30",
        sizeLabel: "20×30 cm",
        priceDA: 60,
        binding: "—",
        aspectRatio: "20 / 30",
        widthMm: 200,
        heightMm: 300,
      },
    },
    {
      id: "photo-print-11x15-rectoverso",
      name: "Tirage recto-verso 11×15",
      description: "Tirage 11×15 cm imprimé recto-verso (photo + légende au dos)",
      catalog: {
        shortName: "11×15 Recto-Verso",
        sizeLabel: "11×15 cm",
        priceDA: 27,
        binding: "Recto-Verso",
        aspectRatio: "11 / 15",
        widthMm: 110,
        heightMm: 150,
      },
    },
  ] as const;

  for (const p of photoPrintProducts) {
    await db
      .insert(schema.products)
      .values({
        id: p.id,
        type: "PHOTO_PRINT",
        name: p.name,
        description: p.description,
        specs: { catalog: p.catalog, minPages: 0 },
        layouts: {},
        fontStyles: {},
        template: { frontCover: "", backCover: "", pages: [] },
        baseCost: 1,
        active: true,
      })
      .onConflictDoNothing();
  }

  console.log("✓ Photo print products seeded");

  // ─── Provider Products ──────────────────────────────────────────────────
  await db
    .insert(schema.providerProducts)
    .values({
      id: "self-hardcover-21x21",
      providerId: "self",
      productId: "hardcover-21x21",
      providerSku: "self-hardcover-21x21",
      active: true,
    })
    .onConflictDoNothing();

  await db
    .insert(schema.providerProducts)
    .values({
      id: "self-hardcover-21x27",
      providerId: "self",
      productId: "hardcover-21x27",
      providerSku: "self-hardcover-21x27",
      active: true,
    })
    .onConflictDoNothing();

  await db
    .insert(schema.providerProducts)
    .values({
      id: "self-softcover-21x21",
      providerId: "self",
      productId: "softcover-21x21",
      providerSku: "self-softcover-21x21",
      active: true,
    })
    .onConflictDoNothing();

  await db
    .insert(schema.providerProducts)
    .values({
      id: "self-softcover-21x27",
      providerId: "self",
      productId: "softcover-21x27",
      providerSku: "self-softcover-21x27",
      active: true,
    })
    .onConflictDoNothing();

  for (const p of photoPrintProducts) {
    await db
      .insert(schema.providerProducts)
      .values({
        id: `self-${p.id}`,
        providerId: "self",
        productId: p.id,
        providerSku: `self-${p.id}`,
        active: true,
      })
      .onConflictDoNothing();
  }

  console.log("✓ Provider products seeded");

  const catalogByProductId = {
    "hardcover-21x21": {
      shortName: "Carré",
      sizeLabel: "21×21 cm",
      priceDA: 2900,
      binding: "Couverture rigide",
      aspectRatio: "1 / 1",
      badge: "Populaire",
    },
    "hardcover-21x27": {
      shortName: "Portrait",
      sizeLabel: "21×27 cm",
      priceDA: 3200,
      binding: "Couverture rigide",
      aspectRatio: "213 / 270",
    },
    "softcover-21x21": {
      shortName: "Carré",
      sizeLabel: "21×21 cm",
      priceDA: 2200,
      binding: "Couverture souple",
      aspectRatio: "1 / 1",
    },
    "softcover-21x27": {
      shortName: "Portrait",
      sizeLabel: "21×27 cm",
      priceDA: 2500,
      binding: "Couverture souple",
      aspectRatio: "213 / 270",
    },
    ...Object.fromEntries(photoPrintProducts.map((p) => [p.id, p.catalog])),
  } as const;

  for (const [productId, catalog] of Object.entries(catalogByProductId)) {
    const existing = await db.query.products.findFirst({
      where: eq(schema.products.id, productId),
    });
    if (!existing) continue;

    await db
      .update(schema.products)
      .set({
        specs: { ...existing.specs, catalog },
        updatedAt: new Date(),
      })
      .where(eq(schema.products.id, productId));
  }

  console.log("✓ Product catalog metadata updated");

  console.log("\n✅ Seed complete!");
  await client.end();
}

seed().catch((e) => {
  console.error("Seed failed:", e);
  process.exit(1);
});
