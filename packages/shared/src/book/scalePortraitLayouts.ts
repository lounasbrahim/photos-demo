/** Layout slot coordinates in mm (matches book-renderer / web bookCommons). */
export type PhotoDescription = {
  top: number;
  left: number;
  width: number;
  height: number;
  mask?: "circle" | "square" | "heart" | "rounded";
};

export type TextDescription = {
  topCenter: number;
  left: number;
  width: number;
  maxLines: number;
  fontStyle: "lg" | "md";
};

/** A solid-colour mat/card rendered behind a photo (e.g. a Polaroid-style
 * white border) — same slot shape as a photo, minus the mask. */
export type PhotoFrameDescription = {
  top: number;
  left: number;
  width: number;
  height: number;
  color?: string;
};

export type LayoutDescription = {
  photos?: PhotoDescription[];
  texts?: TextDescription[];
  photoFrames?: PhotoFrameDescription[];
};

export type PortraitCanvas = {
  width: number;
  height: number;
  /** Source square-format height layouts were designed for (e.g. 216 or 223). */
  sourceHeight: number;
};

export type PortraitScaleConfig = {
  page: PortraitCanvas;
  cover: PortraitCanvas;
};

const round = (value: number) => Math.round(value * 100) / 100;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const isCoverLayoutId = (layoutId: string) => layoutId.startsWith("cover");

const isFullBleedPhoto = (
  photo: PhotoDescription,
  canvas: PortraitCanvas,
) =>
  photo.top <= 1 &&
  photo.left <= 1 &&
  photo.width >= canvas.width - 2 &&
  photo.height >= canvas.sourceHeight - 2;

const fitInCanvas = (
  photo: PhotoDescription,
  canvas: PortraitCanvas,
): PhotoDescription => {
  const width = Math.min(photo.width, canvas.width);
  const height = Math.min(photo.height, canvas.height);
  const left = clamp(photo.left, 0, canvas.width - width);
  const top = clamp(photo.top, 0, canvas.height - height);
  return { ...photo, top, left, width, height };
};

const scalePhotoSlot = (
  photo: PhotoDescription,
  canvas: PortraitCanvas,
  scaleY: number,
  shiftY: number,
): PhotoDescription => {
  if (isFullBleedPhoto(photo, canvas)) {
    return {
      ...photo,
      top: 0,
      left: 0,
      width: canvas.width,
      height: canvas.height,
    };
  }

  // Circle/heart masks must stay square — their size can't stretch with
  // scaleY like a rectangular slot's height can. Scaling `top` by scaleY
  // anyway would push a fixed-size circle further up the taller canvas on
  // every extra mm of page height, so it ends up sitting far above centre
  // with a lopsided empty margin below. Instead, shift the frozen slot down
  // by half the added canvas height — this centres the extra room evenly
  // above and below the slot's original (already-balanced) position.
  if (photo.mask === "circle" || photo.mask === "heart") {
    const size = round(Math.min(photo.width, photo.height));
    const centerX = photo.left + photo.width / 2;

    return fitInCanvas(
      {
        ...photo,
        top: round(photo.top + shiftY),
        left: round(centerX - size / 2),
        width: size,
        height: size,
      },
      canvas,
    );
  }

  // Grid and rectangular slots: stretch vertically, keep horizontal footprint.
  const scaledTop = round(photo.top * scaleY);
  const scaledHeight = round(photo.height * scaleY);

  return fitInCanvas(
    {
      ...photo,
      top: scaledTop,
      height: scaledHeight,
    },
    canvas,
  );
};

/**
 * Scale 21×21 layout coordinates to a taller portrait canvas.
 *
 * - Page/cover width unchanged (same trim width as square format).
 * - Vertical positions and slot heights scale by canvas height ratio.
 * - Circle/heart slots keep a fixed square size so masks render correctly.
 */
export const scaleLayoutToPortrait = (
  layout: LayoutDescription,
  canvas: PortraitCanvas,
): LayoutDescription => {
  const scaleY = canvas.height / canvas.sourceHeight;
  const shiftY = (canvas.height - canvas.sourceHeight) / 2;

  const photos = layout.photos?.map((photo) =>
    scalePhotoSlot(photo, canvas, scaleY, shiftY),
  );

  const photoFrames = layout.photoFrames?.map((frame) =>
    scalePhotoSlot(frame, canvas, scaleY, shiftY),
  );

  // Text always scales by scaleY, same as the original formula. Combined
  // with a circle/heart photo shifting (not scaling — see scalePhotoSlot),
  // the caption ends up with more breathing room below the photo on the
  // taller canvas, rather than sitting right up against it.
  const texts = layout.texts?.map((text) => ({
    ...text,
    topCenter: round(clamp(text.topCenter * scaleY, 0, canvas.height)),
  }));

  return {
    ...(photos?.length ? { photos } : {}),
    ...(texts?.length ? { texts } : {}),
    ...(photoFrames?.length ? { photoFrames } : {}),
  };
};

export const scaleLayoutsToPortrait = (
  source: Record<string, LayoutDescription | Readonly<LayoutDescription>>,
  config: PortraitScaleConfig,
): Record<string, LayoutDescription> => {
  const scaled: Record<string, LayoutDescription> = {};

  for (const [layoutId, layout] of Object.entries(source)) {
    if (layoutId === "empty" || layoutId === "coverEmpty") {
      scaled[layoutId] = {};
      continue;
    }

    const canvas = isCoverLayoutId(layoutId) ? config.cover : config.page;
    scaled[layoutId] = scaleLayoutToPortrait(
      layout as LayoutDescription,
      canvas,
    );
  }

  return scaled;
};

/** 21×27 portrait canvas derived from hardcover 21×21 specs. */
export const PORTRAIT_21X27_SCALE: PortraitScaleConfig = {
  page: { width: 213, height: 270, sourceHeight: 216 },
  cover: { width: 219, height: 277, sourceHeight: 223 },
};

/** Validate scaled photos: in bounds + square masks. Useful in tests. */
export const validatePortraitLayout = (
  layout: LayoutDescription,
  canvas: PortraitCanvas,
): string[] => {
  const errors: string[] = [];

  layout.photos?.forEach((photo, index) => {
    if (photo.width <= 0 || photo.height <= 0) {
      errors.push(`photo[${index}]: non-positive size`);
    }
    if (photo.left < 0 || photo.top < 0) {
      errors.push(`photo[${index}]: negative position`);
    }
    if (photo.left + photo.width > canvas.width + 0.01) {
      errors.push(`photo[${index}]: overflows canvas width`);
    }
    if (photo.top + photo.height > canvas.height + 0.01) {
      errors.push(`photo[${index}]: overflows canvas height`);
    }
    if (
      (photo.mask === "circle" || photo.mask === "heart") &&
      Math.abs(photo.width - photo.height) > 0.01
    ) {
      errors.push(`photo[${index}]: ${photo.mask} mask slot is not square`);
    }
  });

  return errors;
};
