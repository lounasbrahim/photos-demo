import styles from "./PrintStackThumb.module.css";

type Props = {
  photoUrls: string[];
};

// Front-to-back order: photoUrls[0] sits on top, centered; the rest fan out
// behind it like a scattered pile of prints.
const POSITIONS = [
  { transform: "rotate(0deg)", zIndex: 3 },
  { transform: "rotate(9deg) translate(11%, 7%)", zIndex: 2 },
  { transform: "rotate(-10deg) translate(-12%, 5%)", zIndex: 1 },
];

/**
 * Shows a small fanned stack of the order's photos — used as the checkout
 * item thumbnail for photo-print orders, which contain several prints.
 */
export const PrintStackThumb = ({ photoUrls }: Props) => {
  const photos = photoUrls.slice(0, 3);

  return (
    <div className={styles.stack}>
      {photos.map((url, i) => (
        <div
          key={i}
          className={styles.photo}
          style={{
            backgroundImage: `url(${url})`,
            transform: POSITIONS[i]?.transform,
            zIndex: POSITIONS[i]?.zIndex,
          }}
        />
      ))}
    </div>
  );
};
