import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { classNames } from "@hubside/ui";
import { useSelector } from "@xstate/react";
import { useMedia } from "react-use";

import styles from "./PrintBookText.module.css";
import type { TextSlotInfo } from "../types";
import { BookEditorMode } from "../types";
import { useBookEditorContext, useBookData, useBookActions, useSidebarNavContext } from "../Context";
import { useIsLayoutMode, matchLayoutMode } from "../Context/bookEditorMachine.hooks";

type Props = {
  className?: string;
  text: string;
  slotInfo: TextSlotInfo;
  maxLength: number;
  fontSize: "lg" | "md";
  maxLines: number;
  // Skips the sidebar Text-tab routing entirely — click opens this
  // component's own in-place textarea (openEditor/isEditing below) directly
  // on the canvas, exactly where the text is (e.g. the spine, or the cream
  // band's subtitle line) instead of the sidebar. Used for slots that
  // aren't the page's single "main" text (that one still routes to the
  // sidebar's Text tab) — coverPolaroid4's secondary/spine lines, and any
  // future layout's secondary text.
  inlineEdit?: boolean;
  // Applied as an inline style directly on the same element that renders
  // text (.value / .textarea) — the only way to override font-size,
  // line-height, or text-align for a specific slot, since PrintBookText.
  // module.css declares all three directly on .value/.textarea itself
  // (not inherited from the className passed in here), so a caller-side
  // CSS class targeting that className can never win: a declaration made
  // directly on an element always beats one an ancestor/class tries to
  // pass down via inheritance or the cascade.
  styleOverride?: React.CSSProperties;
};

// "Mon titre" itself is checked here too, not just real emptiness — books
// saved before BookManagerContext.tsx's withDefaultTexts stopped filling
// new text slots with that generic default may still have it stored as a
// real value. Treated the same as never-typed, so it shows the actual
// "Add text here…" placeholder instead of quietly displaying the old
// sample copy as if it were real content.
const isEmpty = (t: string) =>
  !t ||
  t === "<p></p>" ||
  t === "<p>&#8203;</p>" ||
  t.trim() === "Mon titre" ||
  /<p><span style="color:[^"]+">​<\/span><\/p>/.test(t);

export const PrintBookText = ({
  className,
  text,
  slotInfo,
  maxLength,
  fontSize,
  maxLines,
  inlineEdit,
  styleOverride,
}: Props) => {
  const { service } = useBookEditorContext();
  const { service: sidebarNavService } = useSidebarNavContext();
  const textFocused = useSelector(sidebarNavService, (s) => s.context.textFocused);
  // Not every render site nests this inside a BookPageContextProvider for
  // slotInfo.pageIndex's own page (e.g. CoverEditorScreen.tsx's spine text,
  // CoverPolaroid4CreamBand.tsx — both siblings of the provider, not
  // children of it) — allPages (keyed explicitly by slotInfo.pageIndex) is
  // the only lookup that's correct everywhere this is used, so it stays
  // even though it costs a whole-book subscription here.
  const { allPages } = useBookData();
  const { setPageText } = useBookActions();
  const { t } = useTranslation(["common", "print"]);
  const isMobile = useMedia("(max-width: 1023px)");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [localText, setLocalText] = useState(text);

  const [isLayoutEditMode, isLayoutEditPageMode, isLayoutPreviewMode] =
    useIsLayoutMode(service, [
      BookEditorMode.EDIT,
      BookEditorMode.EDIT_PAGE,
      BookEditorMode.PREVIEW,
    ]);

  const isCoverSlot = slotInfo.pageIndex === "frontCover" || slotInfo.pageIndex === "backCover";

  const { isEditModeActive, isInEditLayoutIdle, isEditingSlotForThisCover } = useSelector(
    service,
    (state) => ({
      isEditModeActive:
        !isMobile && state.matches({ [BookEditorMode.EDIT_LAYOUT]: "idle" }),
      isInEditLayoutIdle: state.matches({ [BookEditorMode.EDIT_LAYOUT]: "idle" }),
      // CoverEditorScreen's photo-options panel (Remove/Replace/Filter/Crop)
      // leaves EDIT_LAYOUT for EDIT_SLOT — tapping the title there should
      // still open it for editing (closing that panel in the process, via
      // the same EDIT_LAYOUT jump the "sidebar was closed" branch below
      // already sends), not be dead until the user backs out of it first.
      isEditingSlotForThisCover:
        isMobile &&
        isCoverSlot &&
        matchLayoutMode(state, BookEditorMode.EDIT_SLOT) &&
        state.context.editLayout?.pageIndex === slotInfo.pageIndex,
    }),
  );

  // Rewording text is allowed even for "add_photos"-tier share links — only
  // the font/colour/layout controls next to it (PanelText's style tabs) are
  // gated, since those are locked server-side (see PAGE_STRUCTURE_KEYS in
  // BooksService).
  //
  // isInEditLayoutIdle matters here too, not just for the non-inlineEdit
  // branch below — EDIT_LAYOUT is its own top-level machine state, a
  // sibling of EDIT/EDIT_PAGE, not a substate of either, so
  // isLayoutEditMode/isLayoutEditPageMode both stay false the entire time
  // mobile is inside CoverEditorScreen (which *is* EDIT_LAYOUT.idle).
  // Without this, an inlineEdit field's own openEditor() (gated on
  // isEditable) silently no-ops even after a first tap has correctly
  // entered CoverEditorScreen — the screen opens, but a second tap on the
  // text still does nothing.
  const isEditable = isLayoutEditMode || isLayoutEditPageMode || isEditingSlotForThisCover || isInEditLayoutIdle;

  const textIsEmpty = isEmpty(text);

  function openEditor() {
    if (!isEditable) return;
    // If the sidebar is currently open on some *other* slot's Text tab
    // (EDIT_LAYOUT mode — e.g. the page's main title), close it first:
    // this slot edits inline, right here on the canvas, not via the
    // sidebar, so leaving that panel open behind the textarea would be
    // stale/confusing UI rather than a clean switch to inline editing.
    if (isInEditLayoutIdle) {
      service.send("CANCEL_EDIT_LAYOUT_MODE");
    }
    // Strip HTML tags to get plain text for the textarea
    const plain = text
      .replace(/<p>/g, "")
      .replace(/<\/p>/g, "\n")
      .replace(/<br\s*\/?>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&nbsp;/g, " ")
      .replace(/&#8203;/g, "")
      .trim();
    setLocalText(plain);
    setIsEditing(true);
    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      textareaRef.current.focus();
      textareaRef.current.select();
    });
  }

  function saveText() {
    const trimmed = localText.trim();
    // Convert plain-text newlines → HTML <br> so dangerouslySetInnerHTML
    // renders multi-line text correctly in display mode.
    const html = trimmed.split("\n").slice(0, 2).map((l) => l.slice(0, 125)).join("<br>");
    if (html !== text) {
      setPageText(slotInfo.pageIndex, slotInfo.textIndex, html);
    }
    setIsEditing(false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const lines = localText.split("\n");
    if (e.key === "Enter" && lines.length >= Math.min(maxLines, 2)) e.preventDefault();
    // Block printable characters when the current line is at 125 chars.
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
      const ta = e.currentTarget;
      const val = ta.value;
      const cur = ta.selectionStart ?? 0;
      const lineStart = val.lastIndexOf("\n", cur - 1) + 1;
      const lineEnd = val.indexOf("\n", cur);
      const lineLen = (lineEnd === -1 ? val.length : lineEnd) - lineStart;
      if (lineLen >= 125) e.preventDefault();
    }
    if (e.key === "Escape") {
      setLocalText(text);
      setIsEditing(false);
    }
  }

  // When the sidebar textarea is focused on desktop, show green placeholder
  // text. Otherwise, plain grey "Add text here…" — same wording and colour
  // treatment regardless of whether the sidebar happens to be open for this
  // page right now (isEditModeActive used to switch to emptyBarsHtml here
  // instead; the real editor canvas now always shows the actual placeholder
  // copy + its own dashed border — see .placeholder in PrintBookText.module.css
  // — same "tap to fill" affordance an empty photo slot already has).
  // Covers keep their own long-standing "Mon titre" sample copy instead —
  // no dashed border either (see styles.placeholder's own isCoverSlot
  // exclusion below), matching how a cover title has always read here.
  const showActivePlaceholder = isEditModeActive && textFocused;
  const placeholderHtml = isLayoutPreviewMode
    ? ""
    : isCoverSlot
    ? `<span style="color:${showActivePlaceholder ? "var(--gb-green-500)" : "#adb5bd"}">${t(
        "print:book_editor.default_title",
        "Mon titre",
      )}</span>`
    : showActivePlaceholder
    ? `<span style="color:var(--gb-green-500)">${t(
        "print:book_step_selection.text_slot.placeholder",
        "Add text here…",
      )}</span>`
    : `<span style="color:#7082a0">${t(
        "print:book_step_selection.text_slot.placeholder",
        "Add text here…",
      )}</span>`;

  const containerClass = classNames(
    styles.text,
    className,
    isEditable && styles.text_edit,
    styles[`size_${fontSize}`],
  );

  return (
    <>
      {/* Display mode — exact same structure as v1 */}
      {!isEditing && (
        <div className={containerClass}>
          <div
            className={classNames(
              styles.value,
              isLayoutEditMode && styles.value_hover,
              slotInfo.pageIndex !== "backCover" && styles.notCoverValue,
              !isLayoutPreviewMode && textIsEmpty && !isCoverSlot && styles.placeholder,
              showActivePlaceholder && styles.value_active,
            )}
            style={styleOverride}
            dangerouslySetInnerHTML={{
              __html: !textIsEmpty ? text : placeholderHtml,
            }}
            onClick={() => {
              const layoutId = allPages[slotInfo.pageIndex]?.layout?.id ?? "default";
              // inlineEdit fields (coverPolaroid4's secondary/spine lines)
              // normally open their own floating textarea directly on the
              // canvas rather than routing through the sidebar/bottom panel
              // — but INSIDE mobile's CoverEditorScreen (isInEditLayoutIdle
              // — the only way that's reached on mobile) they instead use
              // the exact same bottom-panel Text tab every other field
              // there already uses, matching the screen's own established
              // "tap → bottom panel" pattern, and sidestepping a real bug:
              // openEditor() sends CANCEL_EDIT_LAYOUT_MODE to close any
              // *other* slot's open Text tab first — harmless on desktop
              // (just closes a side panel, the main canvas stays put) but
              // on mobile CANCEL_EDIT_LAYOUT_MODE clears ctxEditLayout,
              // which is what keeps CoverEditorScreen mounted at all, so it
              // closed the whole screen instead of switching tabs.
              if (inlineEdit && !(isMobile && isInEditLayoutIdle) && isEditable) {
                openEditor();
                return;
              }
              if (isInEditLayoutIdle) {
                // Sidebar/bottom panel already open — still re-send
                // EDIT_LAYOUT (its own `on` handler in this state just
                // reassigns context, no state change) so a second text slot
                // on the same page (e.g. coverPolaroid4's title vs
                // subtitle) updates which textIndex the Text tab is
                // actually pointed at; a plain OPEN_TEXT_PANEL tab-switch
                // alone wouldn't touch that.
                sidebarNavService.send("OPEN_TEXT_PANEL");
                service.send("EDIT_LAYOUT", { pageIndex: slotInfo.pageIndex, layoutId, textIndex: slotInfo.textIndex });
              } else if (isEditable || inlineEdit) {
                // Sidebar/bottom panel not open yet — open it, then switch
                // to Text tab once its own SYNC_TAB_AVAILABILITY (fired by
                // EditSidebar's reset effect once ctxEditLayout picks up
                // this EDIT_LAYOUT) sees pendingOpenText and jumps straight
                // there. The `inlineEdit` half of this condition covers
                // mobile's normal scrollable canvas — not yet isEditable,
                // since CoverEditorScreen (which is what makes it editable)
                // isn't open yet either — so this is also what enters it,
                // landing straight on the Text tab instead of one more tap
                // away.
                sidebarNavService.send("SET_PENDING_OPEN_TEXT");
                service.send("EDIT_LAYOUT", { pageIndex: slotInfo.pageIndex, layoutId, textIndex: slotInfo.textIndex });
              }
            }}
          />
        </div>
      )}

      {/* Edit mode — textarea replaces the RichTextEditor that v2 doesn't have */}
      {isEditing && (
        <div className={containerClass}>
          <textarea
            ref={textareaRef}
            className={styles.textarea}
            style={styleOverride}
            value={localText}
            maxLength={maxLength}
            rows={Math.min(maxLines, 8)}
            onChange={(e) => setLocalText(e.target.value)}
            onBlur={saveText}
            onKeyDown={handleKeyDown}
          />
        </div>
      )}
    </>
  );
};
