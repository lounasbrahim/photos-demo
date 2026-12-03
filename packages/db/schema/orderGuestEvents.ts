import { pgTable, pgEnum, text, timestamp, index } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { orders } from "./orders";
import { sharePermissionEnum } from "./shares";

export const orderGuestEventTypeEnum = pgEnum("order_guest_event_type", [
  "opened_link",
  "add_photo",
  "remove_photo",
  "reorder",
  "edit_crop",
  "edit_filter",
  "edit_layout",
  // BOOK-only, from here down — PHOTO_PRINT never writes these. Books have
  // no per-photo crop/filter distinction worth tracking separately (a
  // page's own photos/text/layout/colors are one JSON blob each, diffed as
  // a whole — see BooksService.logSaveActivity's own doc comment), so
  // "edit_page" covers any of those changing on one page, rather than
  // print's own three-way crop/filter/layout split.
  "add_page",
  "delete_page",
  "change_paper_finish",
  "change_product",
  "edit_page",
  // The "Clear" toolbar button (emptyBook) wipes every page's photos/text
  // at once — logSaveActivity detects this as a distinct whole-book action
  // (see its own doc comment) rather than a flood of individual
  // remove_photo rows, one per page.
  "clear_all_pages",
]);

export type OrderGuestEventType = (typeof orderGuestEventTypeEnum.enumValues)[number];

/**
 * Guest activity log for a shared PHOTO_PRINT order — everything the pro's
 * own ProjectActivityModal shows beyond comment/favorite (which already have
 * their own tables, orderComments/orderPhotoFavorites, and are merged in
 * alongside these by OrdersService.getActivity). "opened_link" fires once
 * per guest per order (OrdersService.getSharedPrint only inserts it the
 * first time it sees a guestId it hasn't seen before for this order, so
 * getShared's own 15s poll doesn't spam a new row every tick) and is the
 * only type that ever sets `permission` (the share tier the guest opened
 * with — full edit/view only/add photos only — so the pro's own feed can
 * say which). "add_photo"/"remove_photo" fire once per photoId actually
 * added/removed by one Save (setPrintItemsByShare diffs the incoming items
 * against what was persisted beforehand); "reorder" fires at most once per
 * Save, only when the *relative order* of the photos both the old and new
 * item lists have in common actually changed. "edit_crop"/"edit_filter"/
 * "edit_layout" fire once per photoId whose own cropInfo/filter/layout-&-
 * border fields actually differ from what was persisted — "edit" tier only
 * in practice, since "add_photos" tier has applyAddPhotosLock rejecting any
 * style change on an existing item outright (never reaches the diff).
 * photoId is null for "opened_link"/"reorder" (no single photo to point
 * at); guestName mirrors the same "unverified, good enough for UX-level
 * attribution" trust model as every other guest-facing table here.
 *
 * BOOK orders reuse this exact same table (guest activity is keyed by
 * orderId either way, and every downstream reader — OrdersService.
 * getActivity/getActivityCount/getRecentActivity, ProDashboardHome's own
 * cross-project feed — is already orderId-generic with no PHOTO_PRINT-
 * specific filtering, so this needed no schema fork to extend). "add_page"
 * fires once per BooksService.addPagesByShare call, pageIndex set to the
 * (0-based, content-index) page it was inserted after. "delete_page" fires
 * once per deletePagesByShare call, not once per page — pages delete in
 * pairs (DeletePagesOverlay's own UI never lets a guest pick just one), so
 * pageIndex holds every removed page's own (pre-deletion) content index,
 * comma-joined and sorted ascending (e.g. "5,6") rather than one row per
 * page — both pages the guest actually deleted are gone by the time the row
 * renders, so ProjectActivityModal never turns this into a "Page N" link
 * the way it does for every other page-scoped type (see its own doc
 * comment). "change_paper_finish"/"change_product" fire once
 * per their own *ByShare call, pageIndex always null (book-wide settings,
 * not page-scoped). "clear_all_pages" fires once when a Save's diff shows
 * the whole book going from having photos somewhere to having none at all
 * across at least two positions (BooksService.logSaveActivity's own
 * isClearAll check) — the "Clear" toolbar button's own signature, kept
 * distinct from a flood of per-page remove_photo rows a literal diff would
 * otherwise produce. Reordering pages (Move/Sort mode) is detected the same
 * way: when the incoming content-page array is a permutation of what was
 * persisted (same pages, different order), logSaveActivity logs a single
 * "reorder" row (pageIndex null, no single page to point at — mirrors
 * print's own "reorder", which has no photoId either) instead of diffing
 * each shuffled position as if its content had changed. Short of those two
 * whole-book cases, logSaveActivity reuses PHOTO_PRINT's own per-item event
 * vocabulary per page position (front cover/back cover/content index):
 * "add_photo"/"remove_photo" when a slot gains/loses a photo (or swaps to a
 * different one — logs both), "edit_crop"/"edit_filter" when an unchanged
 * slot's own cropInfo/filter differs, "edit_layout" when a page's layoutId
 * or (front/back cover only) coverTemplateId changes, and "edit_page" as the
 * fallback for anything else (text wording, colours, backgrounds, font/text-
 * overlay styling) — same "diff the whole page, since books have no stable
 * per-slot id on the wire" limitation as before (BooksService.
 * assertPhotosOnlyDiff's own doc comment), just split by *what* differs on
 * a page instead of collapsing every difference into one generic type.
 * pageIndex mirrors orderComments.pageIndex's own convention (the book
 * editor's client-side PageIndex type — a page number or "frontCover"/
 * "backCover" — stringified) rather than reusing the photoId column, which
 * for a book has no meaning; ProjectActivityModal resolves it into a
 * "Page N"/"the front cover"/"the back cover" label (renderPageRef) the
 * same way it resolves a PHOTO_PRINT photoId into "Print N" (renderPrintRef)
 * — no click-to-jump for books though, just the label (see its own doc
 * comment on why that's scoped out).
 */
export const orderGuestEvents = pgTable(
  "order_guest_events",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    type: orderGuestEventTypeEnum("type").notNull(),
    guestId: text("guest_id").notNull(),
    guestName: text("guest_name"),
    photoId: text("photo_id"),
    // BOOK-only — see this table's own doc comment above for the
    // convention. Always null for every PHOTO_PRINT event type.
    pageIndex: text("page_index"),
    // Only ever set on an "opened_link" row — the share tier the guest
    // opened the link with, at that moment (a link's own permission can
    // change later; this is a point-in-time record, not a live lookup).
    permission: sharePermissionEnum("permission"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => ({
    orderIdIdx: index("order_guest_events_order_id_idx").on(table.orderId),
    openedLinkIdx: index("order_guest_events_opened_link_idx").on(table.orderId, table.guestId, table.type),
  }),
);

export const orderGuestEventsRelations = relations(orderGuestEvents, ({ one }) => ({
  order: one(orders, {
    fields: [orderGuestEvents.orderId],
    references: [orders.id],
  }),
}));
