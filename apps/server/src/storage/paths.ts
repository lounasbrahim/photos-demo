export const storagePaths = {
  photo: {
    original: (userId: string, photoId: string) =>
      `${userId}/photos/${photoId}/original.jpg`,
    preview: (userId: string, photoId: string, size: string) =>
      `${userId}/photos/${photoId}/${size}.jpg`,
  },
  order: {
    workDir: (userId: string, orderId: string) =>
      `${userId}/orders/${orderId}`,
    fullsize: (userId: string, orderId: string, photoId: string) =>
      `${userId}/orders/${orderId}/${photoId}.jpg`,
    cropped: (userId: string, orderId: string, photoId: string) =>
      `${userId}/orders/${orderId}/cropped-${photoId}.jpg`,
    /** Final, fully-composited PHOTO_PRINT render (border/polaroid/text/
     * filter/rotation baked in) — keyed by printInfoItems.id, not photoId,
     * since the same photo can appear in multiple items with different
     * crop/border/layout (photoId alone would collide). */
    printReady: (userId: string, orderId: string, itemId: string) =>
      `${userId}/orders/${orderId}/print-${itemId}.jpg`,
    html: (userId: string, orderId: string) =>
      `${userId}/orders/${orderId}/book.html`,
    pdf: (userId: string, orderId: string) =>
      `${userId}/orders/${orderId}/book.pdf`,
  },
};
