import { useMemo, useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion } from "framer-motion";
import { ChevronLeft, Check, ArrowRight } from "lucide-react";
import { classNames } from "@hubside/ui";
import { SectionLoader } from "@/components/atoms";
import { trpc } from "@/locales/lib/trpc";
import { usePrintFlowBackUrl } from "@/locales/lib/printFlowBack";
import {
  getBookCatalogEntry,
  catalogFromBookProduct,
  isImplementedBookProduct,
  bindingOf,
  shapeOf,
  type Binding,
  type Shape,
} from "@/locales/lib/bookCommons/bookProductCatalog";
import { captureBookIntentFromSearch } from "@/locales/lib/bookCommons/bookIntent";
import coverSoupleImage from "@/assets/cover souple.png";
import coverRigideImage from "@/assets/cover rigide.png";

import styles from "./PrintBookProductPicker.module.css";
// Reuse the same header look as the rest of the print-book flow (Photo Book
// edit, Delivery) — back button + step dots + title, no separate styling.
import headerStyles from "../Edit/PrintBook.module.css";

const albumIdFromQuery = () =>
  new URLSearchParams(window.location.search).get("albumId") ?? undefined;

/** Set when this book is being created for a pro's client (see
 * CreateClientProductModal, which creates the client's album then sends
 * the pro here to pick format/cover before the order+book exist). */
const clientIdFromQuery = () =>
  new URLSearchParams(window.location.search).get("clientId") ?? undefined;

const productIdFromQuery = () =>
  new URLSearchParams(window.location.search).get("productId");

/** Page count picked on the shop page's stepper before ever choosing a
 * product here — e.g. "/print/book?pages=48". Only ever needs to *add*
 * pages on top of the product's base count, never remove: the shop
 * stepper's minimum already matches every product's minPages. */
const desiredPageCountFromQuery = (): number | null => {
  const raw = new URLSearchParams(window.location.search).get("pages");
  const n = raw ? parseInt(raw, 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

type Props = {
  albumId?: string;
  clientId?: string;
};

export const PrintBookProductPicker = ({ albumId, clientId }: Props) => {
  const { t } = useTranslation(["common", "print"]);
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const backUrl = usePrintFlowBackUrl({
    albumId,
    fallback: "/home",
  });

  // Deep links with an explicit productId skip straight to the cover step,
  // scoped to that product's shape — but no card is pre-selected there
  // either; the user still has to tap one to proceed.
  const deepLinkProductId = productIdFromQuery();
  const [chosenShape, setChosenShape] = useState<Shape | null>(() =>
    deepLinkProductId ? shapeOf(deepLinkProductId) : null,
  );
  const [step, setStep] = useState<"shape" | "binding">(() =>
    deepLinkProductId ? "binding" : "shape",
  );
  const [submitting, setSubmitting] = useState(false);
  // Mobile only — same "single shared preview + radiogroup + Validate"
  // pattern as PaperFinishDialog's own mobile sheet (see below), instead of
  // desktop's tap-a-card-and-immediately-advance grid: a phone-sized card
  // can't show format/binding meta at a readable size AND the preview
  // together, so picking first (still previewable) then confirming reads
  // better than committing on the very first tap.
  const isMobile = useMedia("(max-width: 1023px)");
  const [mobileShape, setMobileShape] = useState<Shape | null>(null);
  const [mobileBinding, setMobileBinding] = useState<Binding | null>(null);

  const { data: products, isLoading: productsLoading } =
    trpc.products.list.useQuery();
  // No album given (creating a book from anywhere in the library) — there's
  // no single-draft-per-album invariant to look up, so skip the banner.
  const { data: draft, isLoading: draftLoading } =
    trpc.books.getDraftByAlbum.useQuery(
      { albumId: albumId ?? "" },
      { enabled: !!albumId },
    );

  const getOrCreate = trpc.books.getOrCreate.useMutation({
    onSuccess: () => {
      utils.orders.list.invalidate();
    },
  });
  const discardDraft = trpc.books.discardDraft.useMutation();
  const addPages = trpc.books.addPages.useMutation();

  const bookProducts = useMemo(() => {
    return (products ?? [])
      .filter((p) => p.type === "BOOK" && isImplementedBookProduct(p.id))
      .map((p) => {
        const catalog = catalogFromBookProduct(p);
        if (!catalog) return null;
        return {
          id: p.id,
          name: p.name,
          description: p.description,
          catalog,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry != null);
  }, [products]);

  const shapeGroups = useMemo(() => {
    const groups: Record<Shape, typeof bookProducts> = { carre: [], portrait: [] };
    for (const p of bookProducts) {
      groups[shapeOf(p.id)].push(p);
    }
    return groups;
  }, [bookProducts]);

  const bindingMeta: Record<Binding, { name: string; description: string; previewImage: string }> = {
    rigide: {
      name: t("print:book_product_picker.binding_rigide_name", "Hardcover"),
      description: t(
        "print:book_product_picker.binding_rigide_desc",
        "Thick, rigid spine — like a traditional bound book.",
      ),
      previewImage: coverRigideImage,
    },
    souple: {
      name: t("print:book_product_picker.binding_souple_name", "Softcover"),
      description: t(
        "print:book_product_picker.binding_souple_desc",
        "Flexible, lightweight cover with no rigid spine.",
      ),
      previewImage: coverSoupleImage,
    },
  };

  // Which shape's binding options to list in the "binding" step — falls back
  // to "carre" only for render safety; step is never "binding" without a
  // chosen shape in practice (set by handleChooseShape or the deep-link init).
  const activeShape = chosenShape ?? "carre";
  const draftCatalog = draft ? getBookCatalogEntry(draft.productId) : null;

  // Mobile step content's own preview+radiogroup selections — always fall
  // back to the first available option so the preview/Validate button are
  // never left pointing at nothing, same as PaperFinishDialog defaulting to
  // currentFinish. Re-derived from mobileShape/mobileBinding rather than
  // trusted as-is: mobileBinding in particular can go stale (picked while a
  // *different* shape was active) if the user goes back and switches shape,
  // so it's discarded rather than carried over to a shape that might not
  // even offer it.
  const availableShapes = (["carre", "portrait"] as Shape[]).filter(
    (s) => shapeGroups[s].length > 0,
  );
  const effectiveMobileShape =
    (mobileShape && availableShapes.includes(mobileShape) ? mobileShape : null) ??
    availableShapes[0] ??
    null;
  const availableBindings = (["rigide", "souple"] as Binding[]).filter((b) =>
    shapeGroups[activeShape].some((p) => bindingOf(p.id) === b),
  );
  const effectiveMobileBinding =
    (mobileBinding && availableBindings.includes(mobileBinding) ? mobileBinding : null) ??
    availableBindings[0] ??
    null;

  const isLoading = productsLoading || draftLoading;

  const handleContinueDraft = () => {
    if (!draft) return;
    navigate(`/print/${draft.orderId}/book/edit?albumId=${albumId}`);
  };

  const handleChooseShape = (shape: Shape) => {
    if (shapeGroups[shape].length === 0) return;
    setChosenShape(shape);
    setStep("binding");
  };

  const handleCreate = async (productId: string) => {
    if (!productId || submitting) return;
    setSubmitting(true);
    try {
      if (draft && draft.productId !== productId) {
        // `draft` only ever resolves when the getDraftByAlbum query ran,
        // which requires albumId to be set — see the `enabled: !!albumId` above.
        await discardDraft.mutateAsync({ albumId: albumId! });
      }
      const { orderId, bookId } = await getOrCreate.mutateAsync({ albumId, productId, clientId });

      // A page count picked on the shop page's stepper (before this product
      // was even chosen) — top the freshly-created book up to that count.
      // Only ever adds pages: the shop stepper's minimum already matches
      // every product's base page count, so desired is never lower.
      const desiredPageCount = desiredPageCountFromQuery();
      const basePageCount = bookProducts.find((p) => p.id === productId)?.catalog.pages ?? 24;
      const extraPages = desiredPageCount ? desiredPageCount - basePageCount : 0;
      if (extraPages > 0) {
        await addPages.mutateAsync({
          bookId,
          count: extraPages,
          insertAfterIndex: basePageCount,
        });
      }

      // Push, not replace: keeps this picker in history so the editor's
      // back button (which lands here) is also what the browser/OS back
      // gesture reaches, instead of skipping straight to the album.
      navigate(`/print/${orderId}/book/edit${albumId ? `?albumId=${albumId}` : ""}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleChooseBinding = (binding: Binding) => {
    const product = shapeGroups[activeShape].find((p) => bindingOf(p.id) === binding);
    if (!product) return;
    void handleCreate(product.id);
  };

  if (isLoading || submitting) return <SectionLoader expanded />;

  if (bookProducts.length === 0) {
    return (
      <div className={styles.page}>
        <p>{t("print:book_product_picker.no_formats", "No book formats available.")}</p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={headerStyles.pageHeader}>
        {step === "binding" ? (
          <button
            type="button"
            className={headerStyles.headerBack}
            aria-label={t("common:back", "Back")}
            onClick={() => setStep("shape")}
          >
            <ChevronLeft size={20} />
          </button>
        ) : (
          <Link to={backUrl} className={headerStyles.headerBack} aria-label={t("common:back", "Back")}>
            <ChevronLeft size={20} />
          </Link>
        )}
        <div className={headerStyles.headerContent}>
          <div className={headerStyles.steps}>
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={classNames(
                  headerStyles.stepDot,
                  i === 0 && headerStyles.stepDot_active,
                )}
              />
            ))}
          </div>
          <h1 className={headerStyles.headerTitle}>
            {step === "shape"
              ? t("print:book_product_picker.title", "Choose a format")
              : t("print:book_product_picker.step_binding_title", "Choose a cover")}
          </h1>
        </div>
      </header>

      <div className={styles.content}>
        {draft && draftCatalog && (
          <div className={styles.draftBanner}>
            <p className={styles.draftText}>
              {t(
                "print:book_product_picker.draft_message",
                "You have a draft in {{format}} format.",
                { format: draftCatalog.sizeLabel },
              )}
            </p>
            <div className={styles.draftActions}>
              <button type="button" className={styles.primaryBtn} style={{ maxWidth: "none", flex: "none" }} onClick={handleContinueDraft}>
                {t("print:book_product_picker.continue_draft", "Continue draft")}
              </button>
            </div>
          </div>
        )}

        <div key={step} className={styles.stepPane}>
          {step === "shape" ? (
            isMobile ? (
              <>
                <div className={styles.mobilePreview}>
                  {/* Every option's image is mounted up front (just two —
                      carre/portrait) rather than swapped in/out — switching
                      just translates each one to its slot relative to
                      whichever is current, same scroll-the-strip effect as
                      the tab/sidebar transitions elsewhere in this app,
                      instead of a fade between two independently
                      mounting/unmounting nodes. */}
                  {availableShapes.map((shape, i) => (
                    <motion.img
                      key={shape}
                      src={shapeGroups[shape][0].catalog.previewImage}
                      alt=""
                      className={styles.mobilePreviewImg}
                      // Lands directly on its correct slot at mount instead
                      // of animating in from y:0 — without this every image
                      // past index 0 visibly slid up/away the instant the
                      // page loaded, before anything was even clicked.
                      initial={false}
                      animate={{
                        y: `${(i - availableShapes.indexOf(effectiveMobileShape ?? shape)) * 100}%`,
                      }}
                      transition={{ duration: 0.3, ease: "easeInOut" }}
                      aria-hidden
                    />
                  ))}
                </div>
                <div
                  className={classNames(styles.mobileOptionList, styles.mobileOptionListWithFixedBtn)}
                  role="radiogroup"
                  aria-label={t("print:book_product_picker.formats", "Format")}
                >
                  {availableShapes.map((shape) => {
                    const group = shapeGroups[shape];
                    const first = group[0].catalog;
                    const fromPrice = Math.min(...group.map((p) => p.catalog.priceDA));
                    const isActive = shape === effectiveMobileShape;
                    return (
                      <button
                        key={shape}
                        type="button"
                        role="radio"
                        aria-checked={isActive}
                        className={classNames(styles.mobileOptionCard, isActive && styles.mobileOptionCard_active)}
                        onClick={() => setMobileShape(shape)}
                      >
                        <span className={styles.mobileOptionText}>
                          <span className={styles.mobileOptionLabel}>{first.shortName}</span>
                          <span className={styles.mobileOptionHint}>
                            {first.sizeLabel} · {first.pages}{" "}
                            {t("print:book_product_picker.pages", "pages")}
                          </span>
                          <span className={styles.mobileOptionPrice}>
                            {t("print:book_product_picker.from_price_prefix", "From")}{" "}
                            {fromPrice.toLocaleString("fr-DZ")} DA
                          </span>
                        </span>
                        <span
                          className={classNames(styles.mobileOptionCheck, isActive && styles.mobileOptionCheck_on)}
                          aria-hidden
                        >
                          {isActive && <Check size={12} strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className={styles.mobileValidateBar}>
                  <button
                    type="button"
                    className={styles.mobileValidateBtn}
                    disabled={!effectiveMobileShape}
                    onClick={() => effectiveMobileShape && handleChooseShape(effectiveMobileShape)}
                  >
                    {t("common:continue", "Continue")}
                    <ArrowRight size={16} strokeWidth={2.5} />
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 className={styles.sectionLabel}>
                  {t("print:book_product_picker.formats", "Format")}
                </h2>
                <div className={styles.formatGrid}>
                  {(["carre", "portrait"] as Shape[]).map((shape) => {
                    const group = shapeGroups[shape];
                    if (group.length === 0) return null;
                    const first = group[0].catalog;
                    const fromPrice = Math.min(...group.map((p) => p.catalog.priceDA));
                    return (
                      <button
                        key={shape}
                        type="button"
                        className={styles.formatCard}
                        onClick={() => handleChooseShape(shape)}
                      >
                        <div className={styles.formatPreviewFrame}>
                          {first.badge && (
                            <span className={styles.badge}>{first.badge}</span>
                          )}
                          <img
                            src={first.previewImage}
                            alt=""
                            className={styles.formatPreview}
                            aria-hidden
                          />
                        </div>
                        <div className={styles.formatBody}>
                          <div className={styles.formatName}>{first.shortName}</div>
                          <div className={styles.formatMeta}>
                            {first.sizeLabel} · {first.pages}{" "}
                            {t("print:book_product_picker.pages", "pages")}
                          </div>
                          <div className={styles.formatPrice}>
                            {t("print:book_product_picker.from_price_prefix", "From")}{" "}
                            {fromPrice.toLocaleString("fr-DZ")} DA
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )
          ) : isMobile ? (
            <>
              <div className={styles.mobilePreview}>
                {/* Same persistent-mount, translate-to-slot scroll effect as
                    the format step's own preview above — see its comment. */}
                {availableBindings.map((binding, i) => (
                  <motion.img
                    key={binding}
                    src={bindingMeta[binding].previewImage}
                    alt=""
                    className={styles.mobilePreviewImg}
                    initial={false}
                    animate={{
                      y: `${(i - availableBindings.indexOf(effectiveMobileBinding ?? binding)) * 100}%`,
                    }}
                    transition={{ duration: 0.3, ease: "easeInOut" }}
                    aria-hidden
                  />
                ))}
              </div>
              <div
                className={classNames(styles.mobileOptionList, styles.mobileOptionListWithFixedBtn)}
                role="radiogroup"
                aria-label={t("print:book_product_picker.step_binding_label", "Cover type")}
              >
                {availableBindings.map((binding) => {
                  const product = shapeGroups[activeShape].find((p) => bindingOf(p.id) === binding);
                  if (!product) return null;
                  const isActive = binding === effectiveMobileBinding;
                  return (
                    <button
                      key={binding}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      className={classNames(styles.mobileOptionCard, isActive && styles.mobileOptionCard_active)}
                      onClick={() => setMobileBinding(binding)}
                    >
                      <span className={styles.mobileOptionText}>
                        <span className={styles.mobileOptionLabel}>{bindingMeta[binding].name}</span>
                        <span className={styles.mobileOptionHint}>{bindingMeta[binding].description}</span>
                        <span className={styles.mobileOptionPrice}>
                          {product.catalog.priceDA.toLocaleString("fr-DZ")} DA
                        </span>
                      </span>
                      <span
                        className={classNames(styles.mobileOptionCheck, isActive && styles.mobileOptionCheck_on)}
                        aria-hidden
                      >
                        {isActive && <Check size={12} strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className={styles.mobileValidateBar}>
                <button
                  type="button"
                  className={styles.mobileValidateBtn}
                  disabled={!effectiveMobileBinding}
                  onClick={() => effectiveMobileBinding && handleChooseBinding(effectiveMobileBinding)}
                >
                  {t("print:book_product_picker.validate", "Validate")}
                </button>
              </div>
            </>
          ) : (
            <>
              <h2 className={styles.sectionLabel}>
                {t("print:book_product_picker.step_binding_label", "Cover type")}
              </h2>
              <div className={styles.formatGrid}>
                {(["rigide", "souple"] as Binding[]).map((binding) => {
                  const product = shapeGroups[activeShape].find(
                    (p) => bindingOf(p.id) === binding,
                  );
                  if (!product) return null;
                  return (
                    <button
                      key={binding}
                      type="button"
                      className={styles.formatCard}
                      onClick={() => handleChooseBinding(binding)}
                    >
                      <div className={styles.formatPreviewFrame}>
                        <img
                          src={bindingMeta[binding].previewImage}
                          alt=""
                          className={styles.formatPreview}
                          aria-hidden
                        />
                      </div>
                      <div className={styles.formatBody}>
                        <div className={styles.formatName}>{bindingMeta[binding].name}</div>
                        <div className={styles.formatMeta}>{bindingMeta[binding].description}</div>
                        <div className={styles.formatPrice}>
                          {product.catalog.priceDA.toLocaleString("fr-DZ")} DA
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export const PrintBookProductPickerRoute = () => {
  const albumId = albumIdFromQuery();
  const clientId = clientIdFromQuery();

  useEffect(() => {
    captureBookIntentFromSearch(new URLSearchParams(window.location.search));
  }, []);

  return <PrintBookProductPicker albumId={albumId} clientId={clientId} />;
};
