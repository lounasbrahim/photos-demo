import { BookImage, CalendarDays, Image, Mail, Sticker, Frame } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import photoBooksImage from "@/assets/Gemini_Generated_Image_3ut8fv3ut8fv3ut8.png";
import calendarsImage from "@/assets/Gemini_Generated_Image_46ubkh46ubkh46ub.png";
import photoPrintsImage from "@/assets/Gemini_Generated_Image_78ej5478ej5478ej.png";
import coverRigideImage from "@/assets/cover rigide.png";
import coverSoupleImage from "@/assets/cover souple.png";
import bookPaperGlossyImage from "@/assets/book-paper-glossy.jpg";
import bookPaperMatteImage from "@/assets/book-paper-matte.jpg";

export type ShopSpecGroup = {
  title: string;
  /** Each item already includes its leading emoji, e.g. "📏 21×21 cm". */
  items: string[];
};

export type ShopStepper = {
  label: string;
  unit: string;
  initial: number;
  step: number;
  min: number;
  max: number;
};

export type ShopCategory = {
  id: string;
  title: string;
  /** Starting price shown on the shop grid card. */
  fromPrice: string;
  Icon: LucideIcon;
  bg: string;
  image?: string;
  /** Extra gallery photos shown as thumbnails on the desktop product page. */
  images?: string[];
  tag?: "popular";
  /** Whether this product has a real ordering flow behind it yet. */
  implemented: boolean;
  rating: string;
  price: string;
  originalPrice?: string;
  promo?: string;
  specGroups: ShopSpecGroup[];
  /** Short highlighted note shown under the specs, e.g. "💡 Little extra: ...". */
  tip?: string;
  /** Optional quantity control shown on the desktop product page (e.g. page count). */
  stepper?: ShopStepper;
  cta: string;
};

export const SHOP_CATEGORIES: ShopCategory[] = [
  {
    id: "photo-books",
    title: "Photo Books",
    fromPrice: "2 900 DA",
    Icon: BookImage,
    bg: "var(--gb-pastel-coral)",
    image: photoBooksImage,
    images: [photoBooksImage, coverRigideImage, coverSoupleImage, bookPaperGlossyImage, bookPaperMatteImage],
    tag: "popular",
    implemented: true,
    rating: "4.8 · 1,240 reviews",
    price: "2 320 DA",
    originalPrice: "2 900 DA",
    promo: "-20% on your first book",
    specGroups: [
      {
        title: "Format & size",
        items: [
          "📏 21×21 cm or 21×27 cm",
          "📖 24 to 128 pages",
          "🖼️ Up to 9 photos per page",
        ],
      },
      {
        title: "Choose your cover",
        items: [
          "📄 Softcover — light & flexible",
          "📘 Hardcover — premium book feel",
        ],
      },
      {
        title: "Personalise it your way",
        items: [
          "🎨 Multiple cover styles and colours",
          "✨ Flexible photo layouts",
          "📝 Add your own titles and captions",
        ],
      },
      {
        title: "Made with care",
        items: [
          "🚚 Delivered to all 58 wilayas in 3-6 days",
        ],
      },
    ],
    stepper: { label: "Number of pages", unit: "pages", initial: 24, step: 2, min: 24, max: 128 },
    cta: "Create my book",
  },
  {
    id: "calendars",
    title: "Calendars",
    fromPrice: "1 800 DA",
    Icon: CalendarDays,
    bg: "var(--gb-pastel-blue)",
    image: calendarsImage,
    implemented: false,
    rating: "4.6 · 320 reviews",
    price: "1 800 DA",
    specGroups: [
      {
        title: "Format & size",
        items: ["📏 A5 desk or A3 wall", "📅 12 months"],
      },
      {
        title: "Print quality",
        items: ["🖨️ Thick 250g cardstock pages"],
      },
      {
        title: "Made with care",
        items: ["🚚 Delivered to all 58 wilayas", "🛡️ Locally printed"],
      },
    ],
    cta: "Coming soon",
  },
  {
    id: "photo-prints",
    title: "Photo Prints",
    fromPrice: "15 DA / photo",
    Icon: Image,
    bg: "var(--gb-pastel-mint)",
    image: photoPrintsImage,
    implemented: true,
    rating: "4.9 · 2,010 reviews",
    price: "15 DA / photo",
    specGroups: [
      {
        title: "Format & size",
        items: ["📏 10×15, 13×18, or 15×21 cm"],
      },
      {
        title: "Print quality",
        items: ["🖨️ Glossy or matte finish, premium photo paper"],
      },
      {
        title: "Made with care",
        items: [
          "🚚 Delivered to all 58 wilayas in 3-6 days",
          "🛡️ Locally printed, guaranteed",
        ],
      },
    ],
    cta: "Order prints",
  },
  {
    id: "cards",
    title: "Cards & Invitations",
    fromPrice: "900 DA",
    Icon: Mail,
    bg: "var(--gb-pastel-yellow)",
    implemented: false,
    rating: "4.7 · 145 reviews",
    price: "900 DA",
    specGroups: [
      {
        title: "Format & size",
        items: ["📏 A6 cards, packs of 10 or 25"],
      },
      {
        title: "Print quality",
        items: ["🖨️ Premium cardstock, matte finish"],
      },
      {
        title: "Made with care",
        items: ["🚚 Delivered to all 58 wilayas"],
      },
    ],
    cta: "Coming soon",
  },
  {
    id: "magnets",
    title: "Magnets",
    fromPrice: "120 DA",
    Icon: Sticker,
    bg: "var(--gb-pastel-pink)",
    implemented: false,
    rating: "4.5 · 88 reviews",
    price: "120 DA",
    specGroups: [
      {
        title: "Format & size",
        items: ["📏 6×6 cm, single or set of 5"],
      },
      {
        title: "Print quality",
        items: ["🖨️ Durable photo-quality print"],
      },
      {
        title: "Made with care",
        items: ["🚚 Delivered to all 58 wilayas"],
      },
    ],
    cta: "Coming soon",
  },
  {
    id: "posters",
    title: "Posters",
    fromPrice: "1 200 DA",
    Icon: Frame,
    bg: "var(--gb-pastel-coral)",
    implemented: false,
    rating: "4.6 · 96 reviews",
    price: "1 200 DA",
    specGroups: [
      {
        title: "Format & size",
        items: ["📏 A3 or A2"],
      },
      {
        title: "Print quality",
        items: ["🖨️ Matte or glossy finish"],
      },
      {
        title: "Made with care",
        items: ["🚚 Delivered to all 58 wilayas"],
      },
    ],
    cta: "Coming soon",
  },
];

export const getShopCategory = (id: string | undefined): ShopCategory | undefined =>
  SHOP_CATEGORIES.find((c) => c.id === id);

/**
 * Where clicking this category should go. Implemented categories jump
 * straight into their creation flow (skipping the product detail page);
 * anything not implemented yet still lands on the detail page, which shows
 * the "Coming soon" state instead of a broken shortcut.
 */
export const getShopCategoryHref = (category: ShopCategory): string => {
  if (!category.implemented) return `/shop/${category.id}`;
  if (category.id === "photo-books") return "/print/book";
  if (category.id === "photo-prints") return "/print/unit";
  return `/shop/${category.id}`;
};
