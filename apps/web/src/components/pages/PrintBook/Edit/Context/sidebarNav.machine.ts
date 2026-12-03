import { assign, createMachine, raise } from "xstate";
import type { InterpreterFrom, StateFrom } from "xstate";

import type { PageIndex } from "../types";

// ─── Direction helper ──────────────────────────────────────────────────────
// Shared by every "switch tab" transition below, replacing what used to be
// four separately hand-rolled "compare order-array index" implementations
// (BookSidebar.tsx's designPanel/textSubTab/activeTab, PanelText.tsx's
// styleTab, PanelBackground.tsx's backgroundTab). Safe to call from inside
// an assign() with a sibling key replacing `from` in the same call — xstate
// v4 gives every per-key assigner function the pre-transition context, so
// `from` here is guaranteed to still be the *old* value.
export function computeDirection<T extends string>(
  order: readonly T[],
  from: T,
  to: T,
): 1 | -1 {
  return order.indexOf(to) > order.indexOf(from) ? 1 : -1;
}

// ─── Types ─────────────────────────────────────────────────────────────────

export type EditTab = "layout" | "background" | "text";
export const EDIT_TAB_ORDER: EditTab[] = ["layout", "background", "text"];

// "photos" — mobile only (BookSidebar.tsx's own designCarouselRow gates it
// on combinedCoverView, which doubles as "is this mobile") — lets a page
// being edited pull more photos in directly from the library, same
// multi-add-by-clicking flow as desktop's always-visible PanelMyAlbums
// sidebar, without leaving this screen. Lives here (a DesignPanel value,
// alongside layout/background/text) rather than as its own top-level
// EditTab — it's shown as a 4th icon in the very same
// Layout/Background/Text carousel row (mobile's combinedCoverView), not a
// separate tab that would hide that row while active.
export type DesignPanel = "photos" | "layout" | "background" | "text";
export const DESIGN_PANEL_ORDER: DesignPanel[] = ["photos", "layout", "background", "text"];

// Mobile cover's Text mode has its own 4 sub-tabs — same ones the old,
// separate TextEditorScreen showed (deleted this session), now living
// in-place instead so the live preview above never has to hide.
export type TextSubTab = "text" | "font" | "colour" | "overlay";
export const TEXT_SUB_TAB_ORDER: TextSubTab[] = ["text", "font", "colour", "overlay"];

// PanelText's own desktop/non-cover Font/Colour/Background sub-tabs — a
// different 3-tab system from TextSubTab above (that one's mobile cover's
// combined-carousel Text mode; this one's the plain Text tab's own internal
// split for regular pages).
export type StyleTab = "font" | "color" | "background";
export const STYLE_TAB_ORDER: StyleTab[] = ["font", "color", "background"];

// PanelBackground's Couleur/Motif tabs.
export type BackgroundTab = "cover" | "motif";
export const BACKGROUND_TAB_ORDER: BackgroundTab[] = ["cover", "motif"];

export type SidebarNavContext = {
  activeTab: EditTab;
  activeTabDirection: 1 | -1;
  // Replaces BookSidebar's prevPageIndexRef — lets the page-change reset
  // logic live in the machine instead of a component-local ref.
  lastSyncedPageIndex: PageIndex | null;

  designPanel: DesignPanel;
  designPanelDirection: 1 | -1;
  textSubTab: TextSubTab;
  textSubTabDirection: 1 | -1;
  // Whichever of Layout/Background was open before Text was entered, so its
  // own back arrow returns there instead of always defaulting to Layout.
  preTextDesignPanel: DesignPanel;

  // Mirrors EditSidebar's own combinedCoverView (isCover && isMobile) —
  // persisted here so OPEN_TEXT_PANEL (Phase 3) can branch on it from
  // PrintBookText, a component that has no reason to compute it itself.
  combinedCoverView: boolean;

  // Set by PrintBookText right before sending EDIT_LAYOUT for a page that
  // wasn't already being edited; consumed (and cleared) the next time
  // SYNC_TAB_AVAILABILITY fires for that same page, so the sidebar opens
  // straight on Text instead of flashing Layout first. Replaces
  // pendingOpenTextRef.
  pendingOpenText: boolean;

  // Bumped on every "open the Text panel/tab and focus its textarea"
  // event. PanelText compares this against the last value it saw (a plain
  // useRef, no dependency array) rather than subscribing to a one-shot
  // action — a level-triggered read is immune to PanelText mounting late
  // (its ancestor AnimatePresence uses mode="popLayout", so it doesn't
  // mount synchronously with the tab switch). Same pattern as bookEditor.machine's
  // photoPromptPulse. Replaces pendingFocusTextareaRef.
  focusTextareaRequestId: number;

  // Replaces BookEditorContext's textFocused/setTextFocused — moved here so
  // toggling it only re-renders the (few) components that actually read it,
  // rather than every consumer of the whole BookEditorContext.
  textFocused: boolean;

  styleTab: StyleTab;
  styleTabDirection: 1 | -1;

  backgroundTab: BackgroundTab;
  backgroundTabDirection: 1 | -1;
};

export type SidebarNavEvent =
  | { type: "SWITCH_ACTIVE_TAB"; tab: EditTab }
  | {
      type: "SYNC_TAB_AVAILABILITY";
      pageIndex: PageIndex;
      hasTextSlot: boolean;
      isCover: boolean;
      combinedCoverView: boolean;
      canEditStructure: boolean;
      // combinedCoverView doubles as "is this mobile" (BookSidebar.tsx sets
      // it to isMobile directly) — reused below to default a freshly opened
      // mobile page's designPanel straight to Photos (the carousel's first
      // icon) instead of Layout. canManagePhotos is separate: a
      // "preview"-tier share guest gets no Photos icon at all
      // (designCarouselRow's own gate), so defaulting there for them would
      // land on a panel that doesn't exist.
      canManagePhotos: boolean;
    }
  | { type: "SWITCH_DESIGN_PANEL"; panel: DesignPanel }
  | { type: "SWITCH_TEXT_SUB_TAB"; tab: TextSubTab }
  | { type: "OPEN_TEXT_SUB_TABS" }
  | { type: "CLOSE_TEXT_SUB_TABS" }
  | { type: "RESET_DESIGN_PANEL" }
  | { type: "OPEN_TEXT_PANEL" }
  | { type: "SET_PENDING_OPEN_TEXT" }
  | { type: "SET_TEXT_FOCUSED"; value: boolean }
  | { type: "SWITCH_STYLE_TAB"; tab: StyleTab }
  // Separate from SWITCH_STYLE_TAB on purpose — preserves an existing quirk:
  // the old focusTextareaNow() called setStyleTab("font") directly, bypassing
  // switchStyleTab and silently skipping the direction update. Porting it as
  // its own event (rather than folding into SWITCH_STYLE_TAB) keeps that
  // quirk intact instead of quietly fixing it as a drive-by during migration.
  | { type: "RESET_STYLE_TAB_FOR_FOCUS" }
  | { type: "SWITCH_BACKGROUND_TAB"; tab: BackgroundTab }
  | { type: "SYNC_BACKGROUND_TAB"; hasTexture: boolean }
  // Mobile full-screen edit flow's own open/close animation lifecycle
  // (BookSidebar's isFullScreenFlow gate) — see the coverFlow region below.
  // Named after its original use (CoverEditorScreen, front/back cover) but
  // shared as-is by PageEditorScreen (regular content pages) too: the two
  // are mutually exclusive by construction (editLayoutPageIndex is either a
  // cover or a number, never both), so one region correctly tracks
  // whichever full-screen mobile scene is actually open.
  | { type: "COVER_FLOW_OPENED" }
  | { type: "COVER_FLOW_CLOSE_REQUESTED" }
  | { type: "COVER_FLOW_EXIT_COMPLETE" };

const ID = "sidebarNav";
// Matches the setTimeout fallback this replaces: if the WebView gets
// backgrounded mid slide-out (task switch, home button, notification, phone
// lock) the animation's own frame loop can pause and its onExitComplete
// callback may never fire — this independent timer sends the same
// transition regardless, so the editor can't get stuck showing the cover
// flow forever. Doesn't make the fallback any more robust than it already
// was (an xstate `after` delay is the same underlying timer primitive as
// setTimeout) — purely a structural relocation into the machine.
const COVER_FLOW_CLOSE_FALLBACK_MS = 600;

export const createSidebarNavMachine = (initialActiveTab: EditTab) =>
  createMachine<SidebarNavContext, SidebarNavEvent>({
    id: ID,
    predictableActionArguments: true,
    context: {
      activeTab: initialActiveTab,
      activeTabDirection: 1,
      lastSyncedPageIndex: null,
      designPanel: "layout",
      designPanelDirection: 1,
      textSubTab: "text",
      textSubTabDirection: 1,
      preTextDesignPanel: "layout",
      combinedCoverView: false,
      pendingOpenText: false,
      focusTextareaRequestId: 0,
      textFocused: false,
      styleTab: "font",
      styleTabDirection: 1,
      backgroundTab: "cover",
      backgroundTabDirection: 1,
    },
    on: {
      SWITCH_ACTIVE_TAB: {
        cond: (ctx, e) => e.tab !== ctx.activeTab,
        actions: assign({
          activeTab: (_, e) => e.tab,
          activeTabDirection: (ctx, e) => computeDirection(EDIT_TAB_ORDER, ctx.activeTab, e.tab),
        }),
      },

      // Replaces EditSidebar's page-change reset effect (L707-735 as of this
      // writing) — same branching: a genuinely new page resets the tab
      // (jumping straight to Text if a title-click is pending, matching
      // pendingOpenTextRef's old read-then-clear semantics), the same page
      // just clamps away from a tab that became unavailable.
      SYNC_TAB_AVAILABILITY: {
        actions: assign({
          combinedCoverView: (_, e) => e.combinedCoverView,
          lastSyncedPageIndex: (_, e) => e.pageIndex,
          activeTab: (ctx, e) => {
            if (ctx.lastSyncedPageIndex !== e.pageIndex) {
              if (ctx.pendingOpenText) return "text";
              return e.canEditStructure ? "layout" : "text";
            }
            if (ctx.activeTab === "text" && (!e.hasTextSlot || e.combinedCoverView)) {
              return e.canEditStructure ? "layout" : "text";
            }
            if (ctx.activeTab === "background" && (!e.isCover || e.combinedCoverView)) {
              return e.canEditStructure ? "layout" : "text";
            }
            return ctx.activeTab;
          },
          // A genuinely new mobile page opens the carousel straight on
          // Photos (its first icon) instead of Layout, so adding photos to
          // it doesn't need an extra tap first. RESET_DESIGN_PANEL (fired
          // by the very same page-change effect, see BookSidebar.tsx) would
          // otherwise immediately overwrite this back to "layout" — folded
          // in here instead so this is the one place that wins. A pending
          // title-click (pendingOpenText) takes priority over that Photos
          // default: mobile's combined carousel only ever renders PanelText
          // when designPanel === "text" (gated on activeTab === "layout",
          // not "text"), so without this, activeTab flipping to "text" above
          // would land on a tab value the mobile render tree never checks —
          // the panel just wouldn't appear at all.
          designPanel: (ctx, e) => {
            if (ctx.lastSyncedPageIndex === e.pageIndex) return ctx.designPanel;
            if (e.combinedCoverView && ctx.pendingOpenText) return "text";
            if (e.combinedCoverView && e.canManagePhotos) return "photos";
            return ctx.designPanel;
          },
          textSubTab: (ctx, e) =>
            ctx.lastSyncedPageIndex !== e.pageIndex && e.combinedCoverView && ctx.pendingOpenText
              ? "text"
              : ctx.textSubTab,
          focusTextareaRequestId: (ctx, e) =>
            ctx.lastSyncedPageIndex !== e.pageIndex && e.combinedCoverView && ctx.pendingOpenText
              ? ctx.focusTextareaRequestId + 1
              : ctx.focusTextareaRequestId,
          pendingOpenText: (ctx, e) => (ctx.lastSyncedPageIndex !== e.pageIndex ? false : ctx.pendingOpenText),
        }),
      },
      SET_PENDING_OPEN_TEXT: {
        actions: assign({ pendingOpenText: () => true }),
      },

      SWITCH_DESIGN_PANEL: {
        cond: (ctx, e) => e.panel !== ctx.designPanel,
        actions: assign({
          designPanel: (_, e) => e.panel,
          designPanelDirection: (ctx, e) => computeDirection(DESIGN_PANEL_ORDER, ctx.designPanel, e.panel),
        }),
      },
      SWITCH_TEXT_SUB_TAB: {
        cond: (ctx, e) => e.tab !== ctx.textSubTab,
        actions: [
          assign({
            textSubTab: (_, e) => e.tab,
            textSubTabDirection: (ctx, e) => computeDirection(TEXT_SUB_TAB_ORDER, ctx.textSubTab, e.tab),
          }),
          assign({
            // Landing back on the plain Text sub-tab always refocuses the
            // textarea (matching the old switchTextSubTab's own
            // pendingFocusTextareaRef.current = true side effect).
            focusTextareaRequestId: (ctx, e) =>
              e.tab === "text" ? ctx.focusTextareaRequestId + 1 : ctx.focusTextareaRequestId,
          }),
        ],
      },
      // Replaces openTextSubTabs — deliberately does NOT touch
      // textSubTabDirection (the original set the sub-tab directly via
      // setTextSubTab("text"), not through switchTextSubTab).
      OPEN_TEXT_SUB_TABS: {
        actions: assign({
          preTextDesignPanel: (ctx) => (ctx.designPanel !== "text" ? ctx.designPanel : ctx.preTextDesignPanel),
          designPanel: () => "text",
          designPanelDirection: (ctx) => computeDirection(DESIGN_PANEL_ORDER, ctx.designPanel, "text"),
          textSubTab: () => "text",
          focusTextareaRequestId: (ctx) => ctx.focusTextareaRequestId + 1,
        }),
      },
      CLOSE_TEXT_SUB_TABS: {
        actions: assign({
          designPanel: (ctx) => ctx.preTextDesignPanel,
          designPanelDirection: (ctx) => computeDirection(DESIGN_PANEL_ORDER, ctx.designPanel, ctx.preTextDesignPanel),
        }),
      },
      // Page-change reset (distinct from SYNC_TAB_AVAILABILITY's own
      // activeTab logic above) — a hard cut, not a user-driven slide, so no
      // direction change, and — matching today's reset effect exactly —
      // does not touch textSubTab/preTextDesignPanel either.
      RESET_DESIGN_PANEL: {
        actions: assign({ designPanel: () => "layout" }),
      },

      // Replaces the openTextPanelRef imperative-callback registration.
      // Branches exactly like its old body did: combinedCoverView routes
      // into the Text sub-tabs (raised as OPEN_TEXT_SUB_TABS so the two
      // definitions can't drift apart), otherwise switches straight to the
      // desktop/mobile-non-cover Text tab.
      OPEN_TEXT_PANEL: [
        {
          cond: (ctx) => ctx.combinedCoverView,
          actions: raise("OPEN_TEXT_SUB_TABS"),
        },
        {
          actions: assign({
            activeTab: () => "text",
            activeTabDirection: (ctx) => computeDirection(EDIT_TAB_ORDER, ctx.activeTab, "text"),
            focusTextareaRequestId: (ctx) => ctx.focusTextareaRequestId + 1,
          }),
        },
      ],

      SET_TEXT_FOCUSED: {
        actions: assign({ textFocused: (_, e) => e.value }),
      },

      SWITCH_STYLE_TAB: {
        cond: (ctx, e) => e.tab !== ctx.styleTab,
        actions: assign({
          styleTab: (_, e) => e.tab,
          styleTabDirection: (ctx, e) => computeDirection(STYLE_TAB_ORDER, ctx.styleTab, e.tab),
        }),
      },
      // Hard-sets styleTab without touching styleTabDirection — see this
      // event's own type-level comment for why that's deliberate.
      RESET_STYLE_TAB_FOR_FOCUS: {
        actions: assign({ styleTab: () => "font" }),
      },

      SWITCH_BACKGROUND_TAB: {
        cond: (ctx, e) => e.tab !== ctx.backgroundTab,
        actions: assign({
          backgroundTab: (_, e) => e.tab,
          backgroundTabDirection: (ctx, e) => computeDirection(BACKGROUND_TAB_ORDER, ctx.backgroundTab, e.tab),
        }),
      },
      // Replaces PanelBackground's own useEffect(() => setBackgroundTab(...),
      // [activeTexture]) — keeps the tab in sync with whichever page is
      // currently shown, since backgroundTab isn't purely user-navigation
      // state, it's partly page-data-driven.
      SYNC_BACKGROUND_TAB: {
        actions: assign({
          backgroundTab: (_, e) => (e.hasTexture ? "motif" : "cover"),
        }),
      },
    },

    // Mobile cover-flow's open/close animation lifecycle (BookSidebar's
    // isCoverFlow gate). Root-level `on` handlers above keep working from any
    // child state here via event bubbling (xstate v4).
    initial: "coverFlow",
    states: {
      coverFlow: {
        initial: "open",
        on: {
          COVER_FLOW_OPENED: ".open",
        },
        states: {
          open: {
            on: {
              COVER_FLOW_CLOSE_REQUESTED: "transitionFrom",
            },
          },
          transitionFrom: {
            after: {
              [COVER_FLOW_CLOSE_FALLBACK_MS]: "closed",
            },
            on: {
              COVER_FLOW_EXIT_COMPLETE: "closed",
            },
          },
          closed: {
            entry: [
              "notifyBookEditorCoverFlowClosed",
              // This machine is a long-lived singleton for the whole
              // PrintBookView session (see SidebarNavContext.tsx's own
              // useMemo(() => createSidebarNavMachine(...), [])) — it
              // outlives any single cover-flow open/close cycle, so
              // lastSyncedPageIndex is still whatever page was last synced
              // the moment this closes. SYNC_TAB_AVAILABILITY's own
              // designPanel/textSubTab logic only defaults to Photos (and
              // resets textSubTab) when it sees a *different* pageIndex
              // than last time — reopening the very same cover right after
              // closing it (e.g. the front cover, the one people reopen
              // most) reads as "unchanged", so whatever designPanel/
              // textSubTab were left on carries straight over instead. If
              // that happened to be Text (e.g. the user had just been
              // editing the title before closing), reopening lands right
              // back on it — PanelText's mode="text" auto-focuses its
              // textarea on mount, popping the keyboard immediately even
              // though the carousel visually still defaults to Photos.
              // Clearing lastSyncedPageIndex here makes every fresh open
              // read as "new" again, so SYNC_TAB_AVAILABILITY's existing
              // Photos-default logic actually gets to run instead of being
              // skipped.
              assign({
                lastSyncedPageIndex: () => null,
                pendingOpenText: () => false,
              }),
            ],
          },
        },
      },
    },
  });

export type SidebarNavService = InterpreterFrom<ReturnType<typeof createSidebarNavMachine>>;
export type SidebarNavState = StateFrom<ReturnType<typeof createSidebarNavMachine>>;
