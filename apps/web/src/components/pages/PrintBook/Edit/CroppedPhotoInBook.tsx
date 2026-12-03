import type { CropInfo } from "@/locales/lib/bookCommons";
import { computeRotatedCropTransform } from "@/locales/lib/bookCommons";
import { usePhotoSignedUrl } from "../hooks/useBookEditorApi";
import filterStyles from "./Editor/photoFilters.module.css";
import styles from "./CroppedPhotoInBook.module.css";

type Props = {
  photoId: string;
  cropInfo?: CropInfo | null;
  /** CSS filter class from photoFilters.module.css (e.g. "filterAden") */
  filter?: string;
  size?: "thumb" | "medium" | "large";
  className?: string;
  /** For computeRotatedCropTransform below — undefined (photo dimensions
   * not loaded yet) or 0 (this slot) falls back to the old plain
   * background-image render, same as when there's no cropInfo at all. */
  naturalWidth?: number | null;
  naturalHeight?: number | null;
  /** The slot's own width/height ratio (e.g. photoDesc.width /
   * photoDesc.height, mm either side, ratio only) — same aspect ratio the
   * crop dialog's own <Cropper aspect={...}> was constrained to. */
  cardRatio?: number;
};

export const CroppedPhotoInBook = ({
  photoId,
  cropInfo,
  filter,
  size = "medium",
  className,
  naturalWidth,
  naturalHeight,
  cardRatio,
}: Props) => {
  const { url: imageUrl } = usePhotoSignedUrl(photoId, size);

  // If filter starts with "filter" → CSS module class; otherwise treat as inline CSS filter string
  const filterClass = filter && filter.startsWith("filter")
    ? (filterStyles as Record<string, string>)[filter]
    : undefined;
  const filterStyle: React.CSSProperties = filter && !filter.startsWith("filter")
    ? { filter }
    : {};

  if (!imageUrl) {
    return <div className={styles.placeholder} />;
  }

  const hasCrop = !!cropInfo && cropInfo.width > 0 && cropInfo.height > 0;

  // Replays react-easy-crop's own transform formula (translate/rotate/
  // scale/flip on the full natural-size photo) rather than a plain
  // background-image sized/positioned from the saved rectangle alone —
  // that used to ignore `rotation`/`flipped` entirely (only handled by
  // the crop dialog's own live Cropper), so a rotated or flipped crop
  // rendered here showed the wrong, squashed-looking (rotation) or
  // un-mirrored (flip) result. See computeRotatedCropTransform's own doc
  // comment for why. Falls back to the plain background-image render
  // below when the photo's natural dimensions or the slot's own aspect
  // ratio aren't available yet — same "can't compute it, don't break the
  // common case" fallback PrintUnit's own renderers use.
  if (hasCrop && naturalWidth && naturalHeight && cardRatio) {
    const t = computeRotatedCropTransform(cropInfo!, naturalWidth, naturalHeight, cardRatio);
    return (
      <div
        role="img"
        aria-label=""
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "hidden" }}
      >
        <img
          src={imageUrl}
          alt=""
          draggable={false}
          loading="lazy"
          decoding="async"
          className={[className, filterClass].filter(Boolean).join(" ") || undefined}
          style={{
            position: "absolute",
            top: "50%",
            left: "50%",
            width: `${t.widthPercent}%`,
            height: `${t.heightPercent}%`,
            maxWidth: "none",
            transform: [
              "translate(-50%, -50%)",
              `translate(${t.shiftXPercent}%, ${t.shiftYPercent}%)`,
              `rotate(${t.rotation}deg)`,
              `scale(${t.zoom})`,
              cropInfo!.flipped ? "scaleX(-1)" : "",
            ]
              .filter(Boolean)
              .join(" "),
            ...filterStyle,
          }}
        />
      </div>
    );
  }

  // Convert cropInfo percentages to background-size/-position values.
  // The PDF server physically crops the image with sharp before rendering, so
  // a plain centered render works there. The web editor receives the full
  // uncropped image, so we must derive the equivalent CSS scale + position —
  // `object-fit: cover` alone only auto-fits by aspect ratio, it never scales
  // to the crop's zoom level, so a zoomed-in crop (width/height < 100) would
  // render as if zoom were never applied (still showing ~the full image).
  //
  // Size: to make a `width%`-wide slice of the source fill 100% of the
  // container, the full image must render at (100/width)*100% of the
  // container's width — i.e. the crop's zoom factor.
  //
  // Position (unchanged from the previous object-position formula):
  //   backgroundPosition% = cropOffset / (100 - cropSize) * 100
  // Proof: with the image scaled to backgroundSize%, it overflows the
  // container by `overflow = scaledImageDim - containerDim`. The CSS %
  // shifts the image by (p/100)*overflow. Setting that equal to the desired
  // crop offset (scaled the same way) simplifies to the formula above.
  // Defaults to 50%/cover when no crop is set. Doesn't handle rotation —
  // only reached when we can't compute the transform-based render above.
  const { left = 0, top = 0, width = 100, height = 100 } = cropInfo ?? {};
  const posX = width  < 100 ? (left / (100 - width))  * 100 : 50;
  const posY = height < 100 ? (top  / (100 - height)) * 100 : 50;
  const backgroundPosition = cropInfo ? `${posX}% ${posY}%` : "center";
  const backgroundSize = cropInfo && (width < 100 || height < 100)
    ? `${(100 / width) * 100}% ${(100 / height) * 100}%`
    : "cover";

  return (
    <div
      role="img"
      aria-label=""
      className={[className, filterClass].filter(Boolean).join(" ") || undefined}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        backgroundImage: `url(${imageUrl})`,
        backgroundSize,
        backgroundPosition,
        backgroundRepeat: "no-repeat",
        ...filterStyle,
      }}
    />
  );
};
