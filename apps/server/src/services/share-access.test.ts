import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashPassword } from "better-auth/crypto";
import { AlbumsService } from "./albums.service";
import { BooksService } from "./books.service";
import { OrdersService } from "./orders.service";
import { assertSharePassword, resetSharePasswordGuardForTests } from "./share-password";

beforeEach(() => resetSharePasswordGuardForTests());

const allowedUsersRepo = () => ({ assertSharesAllowed: vi.fn().mockResolvedValue(undefined) });

function accessServices(passwordHash: string | null) {
  const albumUsers = allowedUsersRepo();
  const bookUsers = allowedUsersRepo();
  const orderUsers = allowedUsersRepo();

  const album = new AlbumsService(
    { findShareByToken: vi.fn().mockResolvedValue({ passwordHash, permission: "preview", expiresAt: null, album: { userId: "owner" } }) } as never,
    {} as never,
    {} as never,
    albumUsers as never,
  );
  const book = new BooksService(
    { findShareByToken: vi.fn().mockResolvedValue({ passwordHash, permission: "preview", expiresAt: null, book: { id: "book", userId: "owner" } }) } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    bookUsers as never,
  );
  const order = new OrdersService(
    { findShareByToken: vi.fn().mockResolvedValue({ passwordHash, permission: "preview", expiresAt: null, order: { userId: "owner" } }) } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    orderUsers as never,
  );

  return [album, book, order];
}

describe("password-protected share access", () => {
  it("rejects token-only and incorrect-password requests for every share type", async () => {
    const passwordHash = await hashPassword("correct horse");
    for (const service of accessServices(passwordHash)) {
      await expect(service.assertShareAccess("token")).rejects.toMatchObject({ code: "UNAUTHORIZED" });
      await expect(service.assertShareAccess("token", "wrong")).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }
  });

  it("throttles repeated incorrect guesses for one share token", async () => {
    const passwordHash = await hashPassword("correct horse");
    for (let i = 0; i < 5; i += 1) {
      await expect(assertSharePassword("rate-limited-token", passwordHash, `wrong-${i}`))
        .rejects.toMatchObject({ code: "UNAUTHORIZED" });
    }
    await expect(assertSharePassword("rate-limited-token", passwordHash, "another-wrong"))
      .rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("deduplicates a normal fan-out of the same valid password", async () => {
    const passwordHash = await hashPassword("correct horse");
    await expect(Promise.all(
      Array.from({ length: 20 }, () => assertSharePassword("fanout-token", passwordHash, "correct horse")),
    )).resolves.toHaveLength(20);
  });

  it("allows the correct password and keeps unprotected links compatible", async () => {
    const passwordHash = await hashPassword("correct horse");
    for (const service of accessServices(passwordHash)) {
      await expect(service.assertShareAccess("token", "correct horse")).resolves.toBeUndefined();
    }
    for (const service of accessServices(null)) {
      await expect(service.assertShareAccess("token")).resolves.toBeUndefined();
    }
  });

  it("blocks both primary and sibling order endpoints when owner sharing is disabled", async () => {
    const blocked = new Error("Sharing disabled");
    const ordersRepo = {
      findShareByToken: vi.fn().mockResolvedValue({
        passwordHash: null,
        permission: "preview",
        expiresAt: null,
        order: { userId: "blocked-owner" },
      }),
    };
    const usersRepo = { assertSharesAllowed: vi.fn().mockRejectedValue(blocked) };
    const orders = new OrdersService(
      ordersRepo as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      usersRepo as never,
    );

    await expect(orders.assertShareAccess("token")).rejects.toBe(blocked);
    await expect(orders.getSharedPrint("token")).rejects.toBe(blocked);
  });
});

describe("share recreation password lifecycle", () => {
  it("preserves an existing hash when omitted and clears it only with null", async () => {
    const existingHash = "existing-password-hash";

    const albumsRepo = {
      findShareByAlbumId: vi.fn().mockResolvedValue({ passwordHash: existingHash }),
      deleteSharesByAlbumId: vi.fn().mockResolvedValue(undefined),
      createShare: vi.fn().mockResolvedValue({ token: "new-album-token" }),
    };
    const albums = new AlbumsService(albumsRepo as never, {} as never, {} as never, {} as never);
    vi.spyOn(albums, "getById").mockResolvedValue({} as never);
    await albums.createShare("owner", "album", "add_photos", false, undefined, false, true, undefined);
    expect(albumsRepo.deleteSharesByAlbumId).not.toHaveBeenCalled();
    expect(albumsRepo.createShare).toHaveBeenLastCalledWith("album", "add_photos", false, undefined, false, true, existingHash);
    await albums.createShare("owner", "album", "add_photos", false, undefined, false, true, null);
    expect(albumsRepo.createShare).toHaveBeenLastCalledWith("album", "add_photos", false, undefined, false, true, null);

    const booksRepo = {
      findShareByBookId: vi.fn().mockResolvedValue({ passwordHash: existingHash }),
      deleteSharesByBookId: vi.fn().mockResolvedValue(undefined),
      createShare: vi.fn().mockResolvedValue({ token: "new-book-token" }),
    };
    const books = new BooksService(booksRepo as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    vi.spyOn(books, "getById").mockResolvedValue({} as never);
    await books.createShare("owner", "book", undefined, "edit", true, undefined);
    expect(booksRepo.deleteSharesByBookId).not.toHaveBeenCalled();
    expect(booksRepo.createShare).toHaveBeenLastCalledWith("book", undefined, "edit", true, existingHash);
    await books.createShare("owner", "book", undefined, "edit", true, null);
    expect(booksRepo.createShare).toHaveBeenLastCalledWith("book", undefined, "edit", true, null);

    const ordersRepo = {
      findShareByOrderId: vi.fn().mockResolvedValue({ passwordHash: existingHash }),
      deleteSharesByOrderId: vi.fn().mockResolvedValue(undefined),
      createShare: vi.fn().mockResolvedValue({ token: "new-order-token" }),
    };
    const orders = new OrdersService(ordersRepo as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    vi.spyOn(orders, "getById").mockResolvedValue({} as never);
    await orders.createShare("owner", "order", undefined, "preview", true, undefined);
    expect(ordersRepo.deleteSharesByOrderId).not.toHaveBeenCalled();
    expect(ordersRepo.createShare).toHaveBeenLastCalledWith("order", undefined, "preview", true, existingHash);
    await orders.createShare("owner", "order", undefined, "preview", true, null);
    expect(ordersRepo.createShare).toHaveBeenLastCalledWith("order", undefined, "preview", true, null);
  });

  it("does not preserve the password of an expired link", async () => {
    const expiredShare = { passwordHash: "expired-password-hash", expiresAt: new Date(0) };

    const albumsRepo = {
      findShareByAlbumId: vi.fn().mockResolvedValue(expiredShare),
      deleteSharesByAlbumId: vi.fn(),
      createShare: vi.fn(),
    };
    const albums = new AlbumsService(albumsRepo as never, {} as never, {} as never, {} as never);
    vi.spyOn(albums, "getById").mockResolvedValue({} as never);
    await albums.createShare("owner", "album");
    expect(albumsRepo.createShare).toHaveBeenLastCalledWith(
      "album", "add_photos", false, undefined, false, true, null,
    );

    const booksRepo = {
      findShareByBookId: vi.fn().mockResolvedValue(expiredShare),
      deleteSharesByBookId: vi.fn(),
      createShare: vi.fn(),
    };
    const books = new BooksService(booksRepo as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    vi.spyOn(books, "getById").mockResolvedValue({} as never);
    await books.createShare("owner", "book");
    expect(booksRepo.createShare).toHaveBeenLastCalledWith("book", undefined, "edit", true, null);

    const ordersRepo = {
      findShareByOrderId: vi.fn().mockResolvedValue(expiredShare),
      deleteSharesByOrderId: vi.fn(),
      createShare: vi.fn(),
    };
    const orders = new OrdersService(ordersRepo as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    vi.spyOn(orders, "getById").mockResolvedValue({} as never);
    await orders.createShare("owner", "order");
    expect(ordersRepo.createShare).toHaveBeenLastCalledWith("order", undefined, "preview", true, null);
  });
});

describe("share object boundaries", () => {
  it("only signs book photos already reachable through that share", async () => {
    const booksRepo = {
      findShareByToken: vi.fn().mockResolvedValue({
        id: "share",
        passwordHash: null,
        permission: "add_photos",
        expiresAt: null,
        uploadedPhotoIds: ["uploaded"],
        book: {
          id: "book",
          userId: "owner",
          curatedPhotoIds: ["curated"],
          pages: [{ photos: [{ photoId: "placed" }] }],
        },
      }),
      setCuratedPhotoIds: vi.fn(),
    };
    const photosService = { getSignedUrl: vi.fn().mockResolvedValue("signed") };
    const books = new BooksService(
      booksRepo as never,
      {} as never,
      {} as never,
      {} as never,
      photosService as never,
      allowedUsersRepo() as never,
    );

    await expect(books.getSharedSignedUrl("token", "unrelated")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(books.getSharedSignedUrl("token", "uploaded")).resolves.toEqual({ url: "signed" });
    await expect(books.setCuratedPhotoIdsByShare("token", "wrong-book", ["uploaded"]))
      .rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(booksRepo.setCuratedPhotoIds).not.toHaveBeenCalled();
  });

  it("only signs order photos in persisted items or uploaded through the share", async () => {
    const ordersRepo = {
      findShareByToken: vi.fn().mockResolvedValue({
        id: "share",
        orderId: "order",
        passwordHash: null,
        permission: "preview",
        canComment: true,
        expiresAt: null,
        uploadedPhotoIds: ["uploaded"],
        order: { id: "order", userId: "owner" },
      }),
    };
    const printInfoRepo = { findByOrderId: vi.fn().mockResolvedValue({ items: [{ photoId: "placed" }] }) };
    const photosService = { getSignedUrl: vi.fn().mockResolvedValue("signed") };
    const orders = new OrdersService(
      ordersRepo as never,
      {} as never,
      {} as never,
      {} as never,
      printInfoRepo as never,
      {} as never,
      {} as never,
      photosService as never,
      allowedUsersRepo() as never,
    );

    await expect(orders.getSharedSignedUrl("token", "unrelated")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(orders.getSharedSignedUrl("token", "uploaded")).resolves.toEqual({ url: "signed" });
  });

  it("enforces canComment on both order-wide comment endpoint pairs", async () => {
    const ordersRepo = {
      findShareByToken: vi.fn().mockResolvedValue({
        orderId: "order",
        passwordHash: null,
        permission: "preview",
        canComment: false,
        expiresAt: null,
        order: { id: "order", userId: "owner" },
      }),
      findCommentsByOrderId: vi.fn(),
      createComment: vi.fn(),
    };
    const orders = new OrdersService(
      ordersRepo as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      allowedUsersRepo() as never,
    );

    await expect(orders.getSharedOrderComments("token")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(orders.createSharedOrderComment("token", "Guest", "Nope"))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(ordersRepo.findCommentsByOrderId).not.toHaveBeenCalled();
    expect(ordersRepo.createComment).not.toHaveBeenCalled();
  });
});
