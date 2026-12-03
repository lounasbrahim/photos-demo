import { assign, actions, State, createMachine } from "xstate";
import type { InterpreterFrom, Action, MachineConfig, StateFrom } from "xstate";

import { BookEditorMode, type PageIndex, type SlotInfo } from "../types";
import type { CropInfo } from "@/locales/lib/bookCommons";

// Mirrors v1's ANIMATION_PRESETS durations (in ms)
const NORMAL_MS = 400;
const FAST_MS = 250;

type WithAction = {
  action?: Action<BookEditorMachineContext, BookEditorMachineEvent>;
};

type EditSlotInfo = SlotInfo & WithAction;
type DropInfo = SlotInfo & { photoId: string };

export type BookEditorMachineContext = {
  activePhotoId: string | null;
  awaitingPage: SlotInfo | null;
  // Bumped every time WAIT_FOR_PHOTO fires off the bare canvas (desktop
  // clicking an empty slot) — BookSidebar keys its "look here" pulse
  // animation off this counter (via a remount, see PanelMyAlbums) instead of
  // a component-local timer, so every click gets a fresh, deterministic
  // replay regardless of timing.
  photoPromptPulse: number;
  editPage: { pageIndex: PageIndex } | null;
  editLayout: {
    pageIndex: PageIndex;
    layoutId: string;
    action?: "updateLayout" | "resolveLayout";
    // Which page.texts[] entry the sidebar's Text tab should read/write —
    // only meaningful for layouts with more than one text slot (currently
    // just coverPolaroid4's title+subtitle). Undefined/omitted means 0,
    // same as every other layout's single implicit text slot today.
    textIndex?: number;
  } | null;
  editSlot: EditSlotInfo | null;
  cropPhoto: (SlotInfo & { photoId: string; cropInfo?: CropInfo }) | null;
  dropInfo: DropInfo | null;
  newIndices: Array<string> | null;
  currentSpread: number | null;
  previewViewMode: "scroll" | "book";
  photoFilterInfo: (SlotInfo & { photoId: string }) | null;
};

export type ResolveWaitingForPhotoEvent = {
  type: "RESOLVE_WAITING_PHOTO";
  photoId: string;
};

type COMMON_EVENTS = { type: "CROP_PHOTO"; slotInfo: SlotInfo; photoId: string };

type EDIT_EVENTS =
  | { type: "SORT" }
  | { type: "SORT_NO_TRANSITION" }
  | { type: "EDIT_PAGE"; pageIndex: PageIndex }
  | { type: "EDIT_LAYOUT"; pageIndex: PageIndex; layoutId: string; textIndex?: number }
  | ({ type: "EDIT_SLOT" } & SlotInfo)
  | ({ type: "WAIT_FOR_PHOTO" } & SlotInfo)
  | ResolveWaitingForPhotoEvent
  | { type: "CANCEL_WAITING_PHOTO" }
  | { type: "DRAG_PHOTO"; photoId: string }
  | { type: "DRAG_DONE"; dropInfo: DropInfo }
  | { type: "DROP_DONE" }
  | { type: "PREVIEW"; initialSpread: number }
  | { type: "ADD_FILTER"; photoId: string; slotInfo: SlotInfo };

type SORT_EVENTS =
  | { type: "RESOLVE_SORT_MODE"; newIndices: Array<string> }
  | { type: "CANCEL_SORT_MODE" };

type EDIT_LAYOUT_EVENTS =
  | { type: "UPDATE_LAYOUT"; newLayoutId: string }
  | { type: "RESOLVE_EDIT_LAYOUT_MODE" }
  | { type: "RESOLVE_EDIT_LAYOUT_MODE_WITH_TRANSITION" }
  | { type: "CANCEL_EDIT_LAYOUT_MODE" }
  | { type: "CANCEL_EDIT_LAYOUT_MODE_WITH_TRANSITION" };

type EDIT_PAGE_EVENTS =
  | { type: "EDIT_LAYOUT"; pageIndex: PageIndex; layoutId: string; textIndex?: number }
  | ({ type: "EDIT_SLOT" } & SlotInfo)
  | { type: "CANCEL_EDIT_PAGE_MODE" };

type EDIT_SLOT_EVENTS =
  | { type: "REPLACE_PHOTO" }
  | { type: "REMOVE_PHOTO" }
  | { type: "CANCEL_EDIT_SLOT_MODE" };

type CROP_PHOTO_EVENTS =
  | { type: "RESOLVE_CROP_PHOTO_MODE"; cropInfo: CropInfo }
  | { type: "CANCEL_CROP_PHOTO_MODE" }
  /** Switches which photo the dialog is showing without leaving
   * CROP_PHOTO mode (no transitionFrom/transitionTo timing, no onDone) —
   * BookEditorCropDialog's own prev/next navigation, same idea as
   * PrintUnitCropDialog's own onPrev/onNext but as a same-state context
   * reassignment here since this dialog isn't remounted per-photo by its
   * parent the way PrintUnit's is. Drops any in-progress (unsaved)
   * cropInfo for the photo being left, same as CANCEL_CROP_PHOTO_MODE
   * would. */
  | { type: "NAVIGATE_CROP_PHOTO"; slotInfo: SlotInfo; photoId: string };

type PREVIEW_EVENTS =
  | { type: "CANCEL_PREVIEW_MODE" }
  | { type: "GO_TO_NEXT_SPREAD" }
  | { type: "GO_TO_PREV_SPREAD" }
  | { type: "GO_TO_SPREAD"; spreadIndex: number }
  | { type: "SET_PREVIEW_VIEW_MODE"; mode: "scroll" | "book" };

type FILTER_EVENTS =
  | { type: "RESOLVE_FILTER_PHOTO_MODE"; photoId: string }
  | { type: "CANCEL_FILTER_PHOTO_MODE" }
  /** Switches which photo the dialog is showing without leaving ADD_FILTER
   * mode — same self-transition idea as CROP_PHOTO's own
   * NAVIGATE_CROP_PHOTO (see its own doc comment), for
   * BookEditorFilterDialog's prev/next navigation. */
  | { type: "NAVIGATE_FILTER_PHOTO"; slotInfo: SlotInfo; photoId: string };

export type BookEditorMachineEvent =
  | COMMON_EVENTS
  | EDIT_EVENTS
  | SORT_EVENTS
  | EDIT_PAGE_EVENTS
  | EDIT_LAYOUT_EVENTS
  | EDIT_SLOT_EVENTS
  | CROP_PHOTO_EVENTS
  | PREVIEW_EVENTS
  | FILTER_EVENTS;

export type BookEditorState = State<
  BookEditorMachineContext,
  BookEditorMachineEvent,
  any,
  { value: any; context: BookEditorMachineContext }
>;

const ID = "bookEditor";

export const bookEditorMachineConfig: MachineConfig<
  BookEditorMachineContext,
  any,
  BookEditorMachineEvent
> = {
  id: ID,
  predictableActionArguments: true,
  context: {
    activePhotoId: null,
    awaitingPage: null,
    photoPromptPulse: 0,
    editPage: null,
    editLayout: null,
    editSlot: null,
    cropPhoto: null,
    dropInfo: null,
    newIndices: null,
    currentSpread: null,
    previewViewMode: "scroll",
    photoFilterInfo: null,
  },
  initial: BookEditorMode.EDIT,
  states: {
    [BookEditorMode.EDIT]: {
      id: BookEditorMode.EDIT,
      initial: "idle",
      on: {
        SORT: `${BookEditorMode.SORT}.transitionTo`,
        SORT_NO_TRANSITION: `${BookEditorMode.SORT}.idle`,
        EDIT_LAYOUT: {
          target: `${BookEditorMode.EDIT_LAYOUT}.idle`,
          actions: assign({
            editLayout: (_, event) => ({
              pageIndex: event.pageIndex,
              layoutId: event.layoutId,
              textIndex: event.textIndex,
            }),
          }),
        },
        DRAG_PHOTO: {
          target: `.draggingPhoto`,
          actions: assign({ activePhotoId: (_, event) => event.photoId }),
        },
        CROP_PHOTO: {
          target: `${BookEditorMode.CROP_PHOTO}.transitionTo`,
          actions: assign({
            cropPhoto: (_, { slotInfo, photoId }) => ({ ...slotInfo, photoId }),
          }),
        },
        PREVIEW: {
          target: `${BookEditorMode.PREVIEW}.transitionTo`,
          actions: assign({
            currentSpread: (_, event) => event.initialSpread,
            previewViewMode: () => "scroll",
          }),
        },
        ADD_FILTER: {
          target: `${BookEditorMode.ADD_FILTER}.transitionTo`,
          actions: assign({
            photoFilterInfo: (_, { slotInfo, photoId }) => ({
              ...slotInfo,
              photoId,
            }),
          }),
        },
      },
      states: {
        idle: {
          on: {
            EDIT_PAGE: {
              target: `#${BookEditorMode.EDIT_PAGE}.transitionTo`,
              actions: assign({
                editPage: (_, event) => ({ pageIndex: event.pageIndex }),
              }),
            },
            // Desktop's bare canvas (no per-page dialog, unlike mobile's
            // EDIT_PAGE/EDIT_LAYOUT) — clicking an empty slot there needs its
            // own handler straight off idle so BookSidebar can react (open
            // the upload modal, or draw attention to the photo pool). Bare
            // `actions` with no `target` — an *internal* transition — is
            // deliberate: actually moving to the sibling `waitingForPhoto`
            // state falls out of `matchLayoutMode(state, EDIT)` (idle/
            // transitionTo only), which BookPage's hover layout button and
            // PrintBookText's click-to-edit gate on — leaving idle would go
            // dark the instant this fires.
            WAIT_FOR_PHOTO: {
              actions: assign({
                awaitingPage: (_, { type: _t, ...slotInfo }) => slotInfo,
                photoPromptPulse: (context) => context.photoPromptPulse + 1,
              }),
            },
          },
        },
        waitingForPhoto: {
          on: {
            // Clicking a second empty slot while already awaiting one (e.g.
            // the sidebar pulse from the first click hadn't been acted on
            // yet) retargets `awaitingPage` in place instead of being
            // silently dropped — an internal transition (no `target`) so it
            // doesn't re-enter the state and replay entry actions.
            WAIT_FOR_PHOTO: {
              actions: assign({
                awaitingPage: (_, { type: _t, ...slotInfo }) => slotInfo,
              }),
            },
            // Picking a photo while the "Choose a cover" combined panel was
            // open (see EDIT_LAYOUT.idle's own WAIT_FOR_PHOTO below, which
            // deliberately leaves `editLayout` set instead of clearing it)
            // returns there instead of dropping back to the bare canvas —
            // `editLayout` being non-null is exactly the signal that this
            // photo pick was requested from inside that screen.
            RESOLVE_WAITING_PHOTO: [
              {
                target: `#${BookEditorMode.EDIT_LAYOUT}.idle`,
                cond: (context) => !!context.editLayout,
                actions: [
                  "resolveWaitingForPhoto",
                  assign({ awaitingPage: _ => null }),
                ],
              },
              {
                target: "idle",
                actions: [
                  "resolveWaitingForPhoto",
                  assign({ awaitingPage: _ => null }),
                ],
              },
            ],
            CANCEL_WAITING_PHOTO: [
              {
                target: `#${BookEditorMode.EDIT_LAYOUT}.idle`,
                cond: (context) => !!context.editLayout,
                actions: assign({ awaitingPage: _ => null }),
              },
              {
                target: "idle",
                actions: assign({ awaitingPage: _ => null }),
              },
            ],
          },
        },
        draggingPhoto: {
          on: {
            DRAG_DONE: {
              target: "droppingPhoto",
              actions: assign({ dropInfo: (_, event) => event.dropInfo }),
            },
          },
        },
        droppingPhoto: {
          on: {
            DROP_DONE: {
              target: "idle",
              actions: assign({ activePhotoId: _ => null }),
            },
          },
          exit: "exitDropping",
        },
      },
    },

    [BookEditorMode.SORT]: {
      states: {
        transitionTo: { after: { [NORMAL_MS]: "idle" } },
        transitionFrom: { after: { [NORMAL_MS]: "done" } },
        idle: {
          on: {
            RESOLVE_SORT_MODE: {
              target: "transitionFrom",
              actions: assign({ newIndices: (_, event) => event.newIndices }),
            },
            CANCEL_SORT_MODE: "transitionFrom",
          },
        },
        done: {
          type: "final",
          entry: ["updateOrder", assign({ newIndices: _ => null })],
        },
      },
      onDone: BookEditorMode.EDIT,
    },

    [BookEditorMode.EDIT_PAGE]: {
      id: BookEditorMode.EDIT_PAGE,
      states: {
        transitionTo: { after: { [FAST_MS]: "idle" } },
        transitionFrom: { after: { [FAST_MS]: "done" } },
        idle: {
          on: {
            CANCEL_EDIT_PAGE_MODE: "transitionFrom",
            EDIT_LAYOUT: {
              target: `#${BookEditorMode.EDIT_LAYOUT}.idle`,
              actions: assign({
                editLayout: (_, event) => ({
                  pageIndex: event.pageIndex,
                  layoutId: event.layoutId,
                  textIndex: event.textIndex,
                }),
                editPage: _ => null,
              }),
            },
            EDIT_SLOT: {
              target: `#${BookEditorMode.EDIT_SLOT}.transitionTo`,
              actions: assign({
                editSlot: (_, { type: _t, ...slotInfo }) => slotInfo,
                editPage: _ => null,
              }),
            },
            WAIT_FOR_PHOTO: {
              target: `#${BookEditorMode.EDIT}.waitingForPhoto`,
              actions: assign({
                awaitingPage: (_, { type: _t, ...slotInfo }) => slotInfo,
                editPage: _ => null,
              }),
            },
          },
        },
        done: { type: "final" },
      },
      onDone: {
        target: BookEditorMode.EDIT,
        actions: [assign({ editPage: _ => null })],
      },
    },

    [BookEditorMode.EDIT_LAYOUT]: {
      id: BookEditorMode.EDIT_LAYOUT,
      states: {
        transitionTo: { after: { [FAST_MS]: "idle" } },
        transitionFrom: { after: { [FAST_MS]: "done" } },
        idle: {
          on: {
            EDIT_LAYOUT: {
              actions: assign({
                editLayout: (_, event) => ({
                  pageIndex: event.pageIndex,
                  layoutId: event.layoutId,
                  textIndex: event.textIndex,
                }),
              }),
            },
            CANCEL_EDIT_LAYOUT_MODE: "done",
            CANCEL_EDIT_LAYOUT_MODE_WITH_TRANSITION: "transitionFrom",
            UPDATE_LAYOUT: {
              actions: assign({
                editLayout: (context, { newLayoutId }) => ({
                  ...context.editLayout!,
                  layoutId: newLayoutId,
                  action: "updateLayout" as const,
                }),
              }),
            },
            RESOLVE_EDIT_LAYOUT_MODE: {
              target: "done",
              actions: assign({
                editLayout: context => ({
                  ...context.editLayout!,
                  action: "resolveLayout" as const,
                }),
              }),
            },
            // Cover editing's "change photo" entry point — deliberately
            // does NOT clear `editLayout` (unlike EDIT_PAGE.idle's own
            // WAIT_FOR_PHOTO above), so RESOLVE_WAITING_PHOTO/
            // CANCEL_WAITING_PHOTO know to come back to this same cover
            // instead of dropping to the bare canvas.
            WAIT_FOR_PHOTO: {
              target: `#${BookEditorMode.EDIT}.waitingForPhoto`,
              actions: assign({
                awaitingPage: (_, { type: _t, ...slotInfo }) => slotInfo,
              }),
            },
            // Cover editing's Replace/Filter/Remove/Crop entry point
            // (PhotoControlsDialog) — same deal as WAIT_FOR_PHOTO above:
            // `editLayout` is deliberately left set so EDIT_SLOT's own
            // onDone (and CROP_PHOTO/ADD_FILTER's, which it can chain
            // into) knows to return to this same cover instead of the
            // bare canvas.
            EDIT_SLOT: {
              target: `#${BookEditorMode.EDIT_SLOT}.transitionTo`,
              actions: assign({
                editSlot: (_, { type: _t, ...slotInfo }) => slotInfo,
              }),
            },
            RESOLVE_EDIT_LAYOUT_MODE_WITH_TRANSITION: {
              target: "transitionFrom",
              actions: "resolveLayout",
            },
          },
        },
        done: { type: "final" },
      },
      onDone: {
        target: BookEditorMode.EDIT,
        actions: [
          actions.pure(context => context.editLayout?.action as any),
          assign({ editLayout: _ => null }),
        ],
      },
    },

    [BookEditorMode.EDIT_SLOT]: {
      id: BookEditorMode.EDIT_SLOT,
      // Defined on EDIT_SLOT itself (not nested inside `idle`) so these are
      // live in every substate, including `transitionTo` — the
      // photo-options panel and its Remove/Replace/Filter/Crop/Delete-slot
      // buttons are already rendered and tappable the instant EDIT_SLOT is
      // entered (React doesn't wait on `transitionTo`'s own NORMAL_MS,
      // which only mirrors v1's panel-open animation length). Nesting these
      // under `idle` alone meant a tap landing inside that first NORMAL_MS
      // window — an ordinary fast, confident tap, not an edge case — was
      // simply unhandled by XState and silently dropped: the button's own
      // direct action (e.g. removeSlotWithAutoLayout) had already run, but
      // CANCEL_EDIT_SLOT_MODE never got through, so the panel never closed
      // and looked exactly like the tap had done nothing until a second,
      // separate tap on the same button (now safely inside `idle`) finally
      // got through.
      on: {
        // Cover editing's tap-the-other-side / tap-the-title-to-edit-it
        // affordances (CoverEditorScreen) reach for this directly while
        // the photo-options panel is up — same escape hatch EDIT_PAGE.idle
        // already has for jumping straight into a different page's
        // EDIT_LAYOUT without a separate "cancel first" round-trip.
        EDIT_LAYOUT: {
          target: `#${BookEditorMode.EDIT_LAYOUT}.idle`,
          actions: assign({
            editLayout: (_, event) => ({
              pageIndex: event.pageIndex,
              layoutId: event.layoutId,
              textIndex: event.textIndex,
            }),
            editSlot: _ => null,
          }),
        },
        CANCEL_EDIT_SLOT_MODE: {
          target: ".transitionFrom",
          actions: [assign({ editSlot: ({ editSlot }) => editSlot })],
        },
        REPLACE_PHOTO: {
          target: ".transitionToWaitForPhoto",
          actions: assign({ awaitingPage: ({ editSlot }) => editSlot }),
        },
        REMOVE_PHOTO: {
          target: ".transitionFrom",
          actions: assign({
            editSlot: ({ editSlot }) =>
              editSlot
                ? { ...editSlot, action: "removePhotoFromSlot" as const }
                : null,
          }),
        },
        CROP_PHOTO: {
          target: `#${BookEditorMode.CROP_PHOTO}.transitionTo`,
          actions: assign({
            cropPhoto: (_, { slotInfo, photoId }) => ({
              ...slotInfo,
              photoId,
            }),
          }),
        },
        ADD_FILTER: {
          target: `#${BookEditorMode.ADD_FILTER}.transitionTo`,
          actions: assign({
            photoFilterInfo: (_, { slotInfo, photoId }) => ({
              ...slotInfo,
              photoId,
            }),
          }),
        },
      },
      states: {
        transitionTo: { after: { [NORMAL_MS]: "idle" } },
        transitionFrom: { after: { [NORMAL_MS]: "done" } },
        transitionToWaitForPhoto: {
          exit: assign({ editSlot: _ => null }),
          after: {
            [NORMAL_MS]: `#${BookEditorMode.EDIT}.waitingForPhoto`,
          },
        },
        idle: {},
        done: { type: "final" },
      },
      // Reached from EDIT_LAYOUT.idle's own EDIT_SLOT (cover editing's
      // Replace/Filter/Remove/Crop) as well as EDIT_PAGE's — `editLayout`
      // being left set is what tells the two apart (see EDIT_LAYOUT.idle).
      onDone: [
        {
          target: `#${BookEditorMode.EDIT_LAYOUT}.idle`,
          cond: (context) => !!context.editLayout,
          actions: [
            actions.pure(context => context.editSlot?.action as any),
            assign({ editSlot: _ => null }),
          ],
        },
        {
          target: BookEditorMode.EDIT,
          actions: [
            actions.pure(context => context.editSlot?.action as any),
            assign({ editSlot: _ => null }),
          ],
        },
      ],
    },

    [BookEditorMode.CROP_PHOTO]: {
      id: BookEditorMode.CROP_PHOTO,
      states: {
        transitionTo: { after: { [NORMAL_MS]: "idle" } },
        transitionFrom: { after: { [NORMAL_MS]: "done" } },
        idle: {
          on: {
            CANCEL_CROP_PHOTO_MODE: "transitionFrom",
            // Self-transition (no `target`) — stays in `idle`, just swaps
            // which photo `cropPhoto` points at, so the dialog itself
            // never unmounts/replays its transitionFrom→done→onDone→
            // transitionTo cycle for a prev/next click.
            NAVIGATE_CROP_PHOTO: {
              actions: assign({
                cropPhoto: (_, { slotInfo, photoId }) => ({ ...slotInfo, photoId }),
              }),
            },
            RESOLVE_CROP_PHOTO_MODE: {
              target: "transitionFrom",
              actions: [
                assign({
                  cropPhoto: (context, { cropInfo }) => ({
                    ...context.cropPhoto!,
                    cropInfo,
                  }),
                }),
                "resolveCropPhoto",
              ],
            },
          },
        },
        done: { type: "final" },
      },
      // Reachable from a cover's EDIT_SLOT too (PhotoControlsDialog's Crop
      // item) — same `editLayout`-preserved-means-come-back-here rule.
      onDone: [
        {
          target: `#${BookEditorMode.EDIT_LAYOUT}.idle`,
          cond: (context) => !!context.editLayout,
          actions: assign({ cropPhoto: _ => null }),
        },
        {
          target: BookEditorMode.EDIT,
          actions: assign({ cropPhoto: _ => null }),
        },
      ],
    },

    [BookEditorMode.ADD_FILTER]: {
      id: BookEditorMode.ADD_FILTER,
      states: {
        transitionTo: { after: { [NORMAL_MS]: "idle" } },
        transitionFrom: {
          after: { [NORMAL_MS]: "done" },
          entry: [assign({ photoFilterInfo: null })],
        },
        idle: {
          on: {
            NAVIGATE_FILTER_PHOTO: {
              actions: assign({
                photoFilterInfo: (_, { slotInfo, photoId }) => ({ ...slotInfo, photoId }),
              }),
            },
            CANCEL_FILTER_PHOTO_MODE: "transitionFrom",
            RESOLVE_FILTER_PHOTO_MODE: {
              target: "transitionFrom",
              actions: assign({ photoFilterInfo: _ => null }),
            },
          },
        },
        done: { type: "final" },
      },
      // Reachable from a cover's EDIT_SLOT too (PhotoControlsDialog's
      // Filter item) — same `editLayout`-preserved-means-come-back-here rule.
      onDone: [
        { target: `#${BookEditorMode.EDIT_LAYOUT}.idle`, cond: (context) => !!context.editLayout },
        { target: BookEditorMode.EDIT },
      ],
    },

    [BookEditorMode.PREVIEW]: {
      initial: "idle",
      states: {
        transitionTo: { after: { [NORMAL_MS]: "idle" } },
        transitionFrom: { after: { [NORMAL_MS]: "done" } },
        idle: {
          on: {
            CANCEL_PREVIEW_MODE: "transitionFrom",
            GO_TO_NEXT_SPREAD: {
              actions: assign({
                currentSpread: ({ currentSpread }) =>
                  currentSpread === null ? null : currentSpread + 1,
              }),
            },
            GO_TO_PREV_SPREAD: {
              actions: assign({
                currentSpread: ({ currentSpread }) =>
                  currentSpread === null ? null : currentSpread - 1,
              }),
            },
            // Direct jump (the "Aller à la page" control) — unlike NEXT/PREV,
            // which BookFlipView only applies once its own flap animation
            // finishes, this lands on the target spread immediately, no
            // flip. Bounds-clamped at the call site (see
            // useCurrentSpreadControls' goToSpread), which alone knows
            // totalSpreads.
            GO_TO_SPREAD: {
              actions: assign({
                currentSpread: (_, event) => event.spreadIndex,
              }),
            },
            SET_PREVIEW_VIEW_MODE: {
              actions: assign({
                previewViewMode: (_, event) => event.mode,
              }),
            },
          },
        },
        done: { type: "final" },
      },
      onDone: { target: BookEditorMode.EDIT },
    },
  },
  preserveActionOrder: true,
};

export const bookEditorMachine = createMachine(bookEditorMachineConfig);

export type BookEditorService = InterpreterFrom<typeof bookEditorMachine>;
export type BookEditorMachineState = StateFrom<typeof bookEditorMachine>;
