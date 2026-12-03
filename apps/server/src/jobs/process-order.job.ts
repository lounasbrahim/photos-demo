import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { chromium } from "playwright";
import { Worker } from "bullmq";
import { renderBook } from "@photos/book-renderer";
import type { GenericBookPage } from "@photos/book-renderer/types";
import { LOCAL_FONT_FACES } from "@photos/book-renderer/products";
import type { Services } from "../services/index";
import { ORDER_QUEUE_NAME, getRedis, type OrderJobData } from "./queue";
import { OrdersRepo } from "../repositories/orders.repo";
import { BooksRepo } from "../repositories/books.repo";
import { PhotosRepo } from "../repositories/photos.repo";
import { PrintInfoRepo } from "../repositories/printInfo.repo";
import type { StorageService } from "../storage/storage";
import { storagePaths } from "../storage/paths";
import { renderPrintItemImage } from "../render/printItem.render";

export function createOrderWorker(services: Services, storage: StorageService) {
  const ordersRepo = new OrdersRepo();
  const booksRepo = new BooksRepo();
  const photosRepo = new PhotosRepo();
  const printInfoRepo = new PrintInfoRepo();

  return new Worker<OrderJobData>(
    ORDER_QUEUE_NAME,
    async (job) => {
      const { orderId, userId } = job.data;

      try {
        // Step 1: Mark as processing
        await ordersRepo.updateStatus(orderId, "PROCESSING");
        await job.updateProgress(10);

        // Step 2: Copy original photos to order work directory
        await ordersRepo.updateStatus(orderId, "COPYING_FILES");
        const order = await ordersRepo.findByIdWithRelations(orderId);
        if (!order) throw new Error("Order not found");

        const photoIds = await collectPhotoIds(order, booksRepo, printInfoRepo);
        const photos = await photosRepo.findByIds(photoIds);

        for (const photo of photos) {
          const srcPath = storagePaths.photo.original(userId, photo.id);
          const dstPath = storagePaths.order.fullsize(userId, orderId, photo.id);

          const data = await storage.download(srcPath);
          await storage.upload(dstPath, data, photo.mimeType ?? "image/jpeg");
        }
        await job.updateProgress(30);

        // Step 3: Crop photos — both BOOK and PHOTO_PRINT use percentages (0–100)
        await ordersRepo.updateStatus(orderId, "CROPPING");

        if (order.product?.type === "BOOK") {
          // cropInfo is stored as percentages (0–100), same as PHOTO_PRINT.
          // We need the original photo pixel dimensions to convert to px for sharp.
          const photoMap = new Map(photos.map((p) => [p.id, p]));

          const book = await booksRepo.findByOrderIdWithPages(orderId);
          if (book?.pages) {
            for (const page of book.pages) {
              const pagePhotos = page.photos ?? [];
              console.log(`[pdf-crop] page ${page.pageIndex} (${page.pageType}): ${pagePhotos.filter(Boolean).length} photos`);
              for (const photoSlot of pagePhotos) {
                if (!photoSlot || !photoSlot.photoId) continue;

                const srcPath = storagePaths.order.fullsize(
                  userId,
                  orderId,
                  photoSlot.photoId,
                );
                const croppedPath = storagePaths.order.cropped(
                  userId,
                  orderId,
                  `${photoSlot.photoId}-p${page.pageIndex}`,
                );

                const data = await storage.download(srcPath);
                const cropInfo = photoSlot.cropInfo;
                const photoMeta = photoMap.get(photoSlot.photoId);
                let buffer: Buffer;

                if (cropInfo && photoMeta?.width && photoMeta?.height) {
                  // cropInfo values are percentages (0–100); convert to pixels
                  const pixelCrop = {
                    left:   Math.round((cropInfo.left   / 100) * photoMeta.width),
                    top:    Math.round((cropInfo.top    / 100) * photoMeta.height),
                    width:  Math.round((cropInfo.width  / 100) * photoMeta.width),
                    height: Math.round((cropInfo.height / 100) * photoMeta.height),
                  };
                  console.log(`[pdf-crop]   ${photoSlot.photoId} → ${pixelCrop.width}x${pixelCrop.height}px (from ${photoMeta.width}x${photoMeta.height}, crop%: l=${cropInfo.left.toFixed(1)} t=${cropInfo.top.toFixed(1)} w=${cropInfo.width.toFixed(1)} h=${cropInfo.height.toFixed(1)})`);
                  buffer = await sharp(data)
                    .extract(pixelCrop)
                    .withMetadata()
                    .jpeg({ quality: 95 })
                    .toBuffer();
                } else {
                  console.log(`[pdf-crop]   ${photoSlot.photoId} → no cropInfo or no metadata, using full image`);
                  buffer = await sharp(data)
                    .withMetadata()
                    .jpeg({ quality: 95 })
                    .toBuffer();
                }

                await storage.upload(croppedPath, buffer, "image/jpeg");
                console.log(`[pdf-crop]   saved → ${croppedPath}`);
              }
            }
          }
        }
        // PHOTO_PRINT: full server-side render (border/polaroid/text/
        // filter/rotation baked in, real physical mm size at
        // PRINT_RENDER_DPI) — see apps/server/src/render/printItem.render.ts.
        // Replaces the old naive sharp().extract() crop, which ignored
        // every customization beyond the crop rectangle itself.
        else if (order.product?.type === "PHOTO_PRINT") {
          // Stays under the "CROPPING" status set just above — no
          // dedicated enum value exists for this step (see orderStatusEnum
          // in packages/db/schema/orders.ts) and adding one is out of
          // scope here.
          const printInfo = await printInfoRepo.findByOrderId(orderId);
          if (printInfo?.items.length) {
            const { widthMm, heightMm } = order.product.specs?.catalog ?? {};
            // Fail the job loudly instead of silently skipping the render
            // step — submitToProvider would otherwise still submit the
            // order with signed URLs pointing at print-ready files that
            // were never written.
            if (!widthMm || !heightMm) {
              throw new Error(
                `PHOTO_PRINT product ${order.product.id} is missing specs.catalog.widthMm/heightMm — cannot render order ${orderId}`,
              );
            }
            // Two nested try/finally (not one, with both cleanups inside
            // it) — startPhotoProxyServer's own listener has to close even
            // if chromium.launch() itself throws (missing browser
            // binaries, OOM, fd exhaustion — plausible under this worker's
            // own concurrency:3), which a single finally after launch
            // can't reach. Same nesting generateBookPdf already uses below.
            const { baseUrl, close } = await startPhotoProxyServer(storage, userId, orderId);
            try {
              const browser = await chromium.launch();
              try {
                const page = await browser.newPage();
                for (const item of printInfo.items) {
                  const buffer = await renderPrintItemImage({
                    productId: order.product.id,
                    productWidthMm: widthMm,
                    productHeightMm: heightMm,
                    baseUrl,
                    page,
                    item: {
                      photoId: item.photoId,
                      layoutType: item.layoutType,
                      borderWidthMm: item.borderWidthMm,
                      cropInfo: item.cropInfo ?? null,
                      filter: item.filter,
                      layoutText: item.layoutText,
                      layoutColor: item.layoutColor,
                      layoutBorderColor: item.layoutBorderColor,
                      layoutTextFont: item.layoutTextFont,
                      layoutTextSize: item.layoutTextSize,
                      layoutTextBold: item.layoutTextBold,
                      layoutTextItalic: item.layoutTextItalic,
                      photo: { width: item.photo.width, height: item.photo.height },
                    },
                  });
                  const dstPath = storagePaths.order.printReady(userId, orderId, item.id);
                  await storage.upload(dstPath, buffer, "image/jpeg");
                }
              } finally {
                await browser.close();
              }
            } finally {
              await close();
            }
          }
        }
        await job.updateProgress(50);

        // Step 4: Generate PDF (books only)
        if (order.product?.type === "BOOK") {
          await ordersRepo.updateStatus(orderId, "GENERATING_PDF");
          await job.updateProgress(60);

          const book = await booksRepo.findByOrderIdWithPages(orderId);
          if (book) {
            const pdfBuffer = await generateBookPdf(book, userId, orderId, storage);
            const pdfPath = storagePaths.order.pdf(userId, orderId);
            await storage.upload(pdfPath, pdfBuffer, "application/pdf");
          }
        }

        // Step 5: Submit to provider
        await ordersRepo.updateStatus(orderId, "UPLOADING");
        await job.updateProgress(80);
        await services.orders.submitToProvider(userId, orderId);

        await job.updateProgress(100);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unknown error";
        console.error(`[order-worker] job FAILED for order ${orderId}:`, error);
        await ordersRepo.updateStatus(orderId, "FAILED", message);
        throw error;
      }
    },
    {
      connection: getRedis(),
      concurrency: 3,
      limiter: {
        max: 10,
        duration: 60000,
      },
    },
  );
}

async function collectPhotoIds(
  order: Awaited<ReturnType<OrdersRepo["findByIdWithRelations"]>>,
  booksRepo: BooksRepo,
  printInfoRepo: PrintInfoRepo,
): Promise<string[]> {
  const ids = new Set<string>();

  if (!order) return [];

  if (order.product?.type === "BOOK") {
    const book = await booksRepo.findByOrderIdWithPages(order.id);
    if (book?.pages) {
      for (const page of book.pages) {
        for (const photo of page.photos ?? []) {
          if (photo?.photoId) ids.add(photo.photoId);
        }
      }
    }
  } else if (order.product?.type === "PHOTO_PRINT") {
    const printInfo = await printInfoRepo.findByOrderId(order.id);
    for (const item of printInfo?.items ?? []) {
      ids.add(item.photoId);
    }
  }

  return Array.from(ids);
}

// ─── Photo proxy server ────────────────────────────────────────────────────
// Playwright needs HTTP URLs for images. We start a local server that:
//   /<photoId>.jpg        → MinIO/S3 cropped photo
//   /tex/<textureId>      → local texture file from web app assets
//   /font/<fontId>        → local font file from web app assets

const PHOTO_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const TEXTURE_ID_PATTERN = /^[a-zA-Z0-9_.-]{1,200}$/;
const FONT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,100}$/;
const TEXTURE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../apps/web/src/assets/Textures",
);
const FONT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../apps/web/src/assets/Fonts",
);
const TEXTURE_EXTS: Array<[string, string]> = [
  [".svg", "image/svg+xml"],
  [".jpg", "image/jpeg"],
  [".png", "image/png"],
];

// Some textures use a human-readable ID that doesn't match their filename.
// This map resolves those to the actual filename (without extension).
const TEXTURE_ID_TO_FILENAME: Record<string, string> = {
  "motif-creme":       "anna-magenta-PC3WiDVSdi4-unsplash",
  "terracotta":        "pixeliota-AbqElCfUkq4-unsplash",
  "bandes-memphis":   "pixeliota-IqkCe7QLs-w-unsplash",
  "vagues-rubis":     "pixeliota-iwLGpuLIFXA-unsplash",
  "tribal-soleil":    "pixeliota-l9SMsxmoSa4-unsplash",
  "feuillage-bordeaux": "pkseva-lbSn3sbLoyQ-unsplash",
  "pois-cafe":        "sonika-agarwal-Ondw5LdlQNU-unsplash",
  "carres-lagon":     "sonika-agarwal-dQvWtD81AiI-unsplash",
  "pois-dores":       "sonika-agarwal-gbchhUb7SoE-unsplash",
  "motif-corail":     "sonika-agarwal-lQl7UvFG4_Q-unsplash",
  "fleurs-sepia":     "sonika-agarwal-mBKjt0INjqc-unsplash",
  "coeurs-rouges":    "sonika-agarwal-qZ-0bl6VAZM-unsplash",
  "coeursRose-Q6W":   "akanksha-maurya-w-Rw7cLSMAM-unsplash",
};

async function serveTexture(textureId: string, res: ServerResponse): Promise<void> {
  const filename = TEXTURE_ID_TO_FILENAME[textureId] ?? textureId;
  for (const [ext, contentType] of TEXTURE_EXTS) {
    // Try exact name first, then with the common Unsplash "-unsplash" suffix.
    for (const candidate of [`${filename}${ext}`, `${filename}-unsplash${ext}`]) {
      const filePath = path.join(TEXTURE_DIR, candidate);
      if (existsSync(filePath)) {
        const buf = await readFile(filePath);
        res.statusCode = 200;
        res.setHeader("Content-Type", contentType);
        res.setHeader("Content-Length", buf.length);
        res.end(buf);
        return;
      }
    }
  }
  res.statusCode = 404;
  res.end();
}

async function serveFont(fontId: string, res: ServerResponse): Promise<void> {
  const face = LOCAL_FONT_FACES[fontId];
  if (!face) { res.statusCode = 404; res.end(); return; }
  const filePath = path.join(FONT_DIR, `${face.filename}.ttf`);
  if (!existsSync(filePath)) { res.statusCode = 404; res.end(); return; }
  const buf = await readFile(filePath);
  res.statusCode = 200;
  res.setHeader("Content-Type", "font/ttf");
  res.setHeader("Content-Length", buf.length);
  // @font-face src:url() fetches are CORS-checked by Chromium even for a
  // same-machine loopback proxy (page.setContent()'s document has a null/
  // opaque origin) — unlike <img>/texture loads, which aren't subject to
  // CORS for basic rendering. Without this header the font request is
  // blocked client-side (net::ERR_FAILED) and Chromium silently falls back
  // to the generic serif, which is why Cassandre never actually rendered.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.end(buf);
}

export function startPhotoProxyServer(
  storage: StorageService,
  userId: string,
  orderId: string,
): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const server = createServer((req: IncomingMessage, res: ServerResponse) => {
      const url = req.url ?? "";

      // Texture files: /tex/<textureId>
      const texMatch = /^\/tex\/([^/?#]+)$/.exec(url);
      if (texMatch) {
        const textureId = texMatch[1]!;
        if (!TEXTURE_ID_PATTERN.test(textureId)) { res.statusCode = 400; res.end(); return; }
        serveTexture(textureId, res).catch(() => { res.statusCode = 500; res.end(); });
        return;
      }

      // Font files: /font/<fontId>
      const fontMatch = /^\/font\/([^/?#]+)$/.exec(url);
      if (fontMatch) {
        const fontId = fontMatch[1]!;
        if (!FONT_ID_PATTERN.test(fontId)) { res.statusCode = 400; res.end(); return; }
        serveFont(fontId, res).catch(() => { res.statusCode = 500; res.end(); });
        return;
      }

      // Full-size (uncropped) photos: /full/<photoId>.jpg — used by
      // renderPrintItemImage, which applies crop/rotate/flip/zoom itself
      // via a CSS transform rather than relying on a pre-baked extract.
      const fullMatch = /^\/full\/([^/?#]+)\.jpg$/.exec(url);
      if (fullMatch) {
        const photoId = fullMatch[1]!;
        if (!PHOTO_ID_PATTERN.test(photoId)) { res.statusCode = 400; res.end(`bad id: ${url}`); return; }
        const storagePath = storagePaths.order.fullsize(userId, orderId, photoId);
        storage.download(storagePath).then((buf) => {
          res.statusCode = 200;
          res.setHeader("Content-Type", "image/jpeg");
          res.setHeader("Content-Length", buf.length);
          res.end(buf);
        }).catch(() => { res.statusCode = 404; res.end(); });
        return;
      }

      // Cropped photos: /<photoId>.jpg
      const match = /^\/([^/?#]+)\.jpg$/.exec(url);
      if (!match) { res.statusCode = 404; res.end(); return; }
      const photoId = match[1]!;
      if (!PHOTO_ID_PATTERN.test(photoId)) { res.statusCode = 400; res.end(`bad id: ${url}`); return; }

      const storagePath = storagePaths.order.cropped(userId, orderId, photoId);
      console.log(`[pdf-proxy] GET ${url} → ${storagePath}`);
      storage.download(storagePath).then((buf) => {
        console.log(`[pdf-proxy]   → 200 OK (${buf.length} bytes)`);
        res.statusCode = 200;
        res.setHeader("Content-Type", "image/jpeg");
        res.setHeader("Content-Length", buf.length);
        res.end(buf);
      }).catch((err) => {
        console.log(`[pdf-proxy]   → 404 (${err instanceof Error ? err.message : err})`);
        res.statusCode = 404;
        res.end();
      });
    });

    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${port}`;
      const close = () => new Promise<void>((res, rej) =>
        server.close((err) => (err ? rej(err) : res())),
      );
      resolve({ baseUrl, close });
    });
  });
}

// ─── DB → BookInfo conversion ──────────────────────────────────────────────

function dbPageToGenericPage(
  dbPage: NonNullable<Awaited<ReturnType<BooksRepo["findByOrderIdWithPages"]>>>["pages"][number],
): GenericBookPage {
  return {
    layout: { id: dbPage.layoutId },
    // Use cropped photo IDs matching the storage key pattern:
    // storagePaths.order.cropped(userId, orderId, `${photoId}-p${pageIndex}`)
    photos: (dbPage.photos ?? []).map((p) =>
      p?.photoId
        ? { photoId: `${p.photoId}-p${dbPage.pageIndex}`, filter: p.filter ?? undefined }
        : null,
    ),
    texts: dbPage.texts ?? [],
    colors: dbPage.colors ?? [],
    backgrounds: dbPage.backgrounds ?? [],
    fontFamily: dbPage.fontFamily ?? null,
    fontSize: dbPage.fontSize ?? null,
    textColor: dbPage.textColor ?? null,
    fontWeight: dbPage.fontWeight ?? null,
    fontStyle: dbPage.fontStyle ?? null,
    textShadow: dbPage.textShadow ?? null,
    backgroundTexture: dbPage.backgroundTexture ?? null,
    textOverlayColor: dbPage.textOverlayColor ?? null,
    textOverlayPadding: dbPage.textOverlayPadding ?? null,
    textOverlayOpacity: dbPage.textOverlayOpacity ?? null,
    textOverlayWidth: dbPage.textOverlayWidth ?? null,
  };
}

// ─── PDF generation ────────────────────────────────────────────────────────

async function generateBookPdf(
  book: NonNullable<Awaited<ReturnType<BooksRepo["findByOrderIdWithPages"]>>>,
  userId: string,
  orderId: string,
  storage: StorageService,
): Promise<Buffer> {
  const pages = [...(book.pages ?? [])].sort((a, b) => a.pageIndex - b.pageIndex);

  const frontCoverPage = pages.find((p) => p.pageType === "FRONT_COVER");
  const backCoverPage  = pages.find((p) => p.pageType === "BACK_COVER");
  const contentPages   = pages.filter((p) => p.pageType === "CONTENT");

  if (!frontCoverPage || !backCoverPage) {
    throw new Error(`generateBookPdf: missing cover pages for book ${book.id}`);
  }

  const bookInfo = {
    id: book.id,
    userId,
    orderId,
    productId: book.productId,
    frontCoverPage: dbPageToGenericPage(frontCoverPage),
    pages: contentPages.map(dbPageToGenericPage),
    backCoverPage: dbPageToGenericPage(backCoverPage),
  };

  const { baseUrl, close } = await startPhotoProxyServer(storage, userId, orderId);

  try {
    const { headHtml, bodyHtml } = renderBook({ bookInfo, baseUrl });
    // Chromium's print-to-pdf carries the document <title> into the PDF's
    // Title metadata field — this is how the print provider's downstream
    // tooling (and the self-print PDF viewer) can see the chosen paper
    // finish without a separate side-channel.
    const pdfTitle = `Photo Book — ${book.id} — ${book.paperFinish} finish`;
    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${pdfTitle}</title>${headHtml}</head><body>${bodyHtml}</body></html>`;

    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: "networkidle" });

      const pdfBuffer = await page.pdf({
        printBackground: true,
        preferCSSPageSize: true,
      });
      return Buffer.from(pdfBuffer);
    } finally {
      await browser.close();
    }
  } finally {
    await close();
  }
}
