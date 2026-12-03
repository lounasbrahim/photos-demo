import { AlbumLinkCard, NewAlbumCard } from "@/components/molecules";
import type { AlbumLinkCardAlbum } from "@/components/molecules";

import styles from "./AlbumsList.module.css";

type Props = {
  albums: AlbumLinkCardAlbum[];
  onNewAlbum?: () => void;
};

export const AlbumsList = ({ albums, onNewAlbum }: Props) => {
  return (
    <ul className={styles.albums}>
      <li>
        <NewAlbumCard onClick={onNewAlbum} />
      </li>
      {albums.map((album) => (
        <li key={album.id}>
          <AlbumLinkCard album={album} />
        </li>
      ))}
    </ul>
  );
};
