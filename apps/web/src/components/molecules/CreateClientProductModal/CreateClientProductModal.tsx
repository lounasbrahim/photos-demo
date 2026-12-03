import { useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMedia } from "react-use";
import { motion, useDragControls } from "framer-motion";
import { X, BookOpen, Image, Upload, Share2, ArrowRight, type LucideIcon } from "lucide-react";
import {
  getProProjectEditPath,
  type ProCreatableProduct,
  type ProProductType,
} from "@photos/shared";
import { Loader, SectionLoader } from "@/components/atoms";
import { ClientSearchSelect } from "@/components/molecules/ClientSearchSelect";
import { ShareAlbumModal } from "@/components/molecules/ShareAlbumModal/ShareAlbumModal";
import { trpc } from "@/locales/lib/trpc";

import styles from "./CreateClientProductModal.module.css";

const PRODUCT_ICONS: Record<ProProductType, LucideIcon> = {
  BOOK: BookOpen,
  PHOTO_PRINT: Image,
};

type Props = {
  onClose: () => void;
  /** Pre-select a client (e.g. when opened from the Clients page). */
  initialClientId?: string;
};

export const CreateClientProductModal = ({ onClose, initialClientId }: Props) => {
  const { t } = useTranslation("pro");
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const isMobile = useMedia("(max-width: 1023px)");
  const [isClosing, setIsClosing] = useState(false);
  const [clientId, setClientId] = useState(initialClientId ?? "");
  const dragControls = useDragControls();

  // Once a project is created, this swaps the modal's own body over to a
  // "what's next" step (same shell/animation, no second modal to open)
  // instead of silently dropping the pro straight into the editor.
  // needsFormat marks a PHOTO_PRINT project created via createClientPrintDraft
  // below — it already has a real (visible-in-the-project-list) order, just
  // no format chosen yet; goToEditor sends that case through the format
  // picker instead of an editor with nothing to show.
  const [createdInfo, setCreatedInfo] = useState<{
    orderId: string;
    productType: ProProductType;
    albumId: string;
    needsFormat?: boolean;
  } | null>(null);
  const [showShareAlbum, setShowShareAlbum] = useState(false);

  const { data: clients, isLoading: clientsLoading } = trpc.pro.clients.list.useQuery();
  const { data: products, isLoading: productsLoading } =
    trpc.pro.projects.creatableProducts.useQuery();

  const createProject = trpc.pro.projects.createForClient.useMutation({
    onSuccess: (result) => {
      utils.pro.projects.list.invalidate();
      setCreatedInfo({
        orderId: result.orderId,
        productType: result.productType,
        albumId: result.albumId,
      });
    },
  });

  // BOOK doesn't pre-bind a product — it creates just the client's album,
  // then sends the pro straight through its own format/cover picker
  // (/print/book), which creates the actual order+book once a product is
  // chosen there.
  const createClientAlbum = trpc.pro.projects.createClientAlbum.useMutation({
    onSuccess: ({ albumId }) => {
      navigate(`/print/book?albumId=${albumId}&clientId=${clientId}`);
      onClose();
    },
  });

  // PHOTO_PRINT creates its album AND a draft order together (no format
  // bound yet) instead — unlike BOOK, its next-step chooser below lets the
  // pro stop at "Upload photos myself"/"Send a link" without ever picking
  // a format, and an album with no order at all wouldn't show up in the
  // pro's project list (see createClientPrintDraft's own doc server-side).
  const createPrintDraft = trpc.pro.projects.createClientPrintDraft.useMutation({
    onSuccess: ({ albumId, orderId }) => {
      utils.pro.projects.list.invalidate();
      setCreatedInfo({ orderId, productType: "PHOTO_PRINT", albumId, needsFormat: true });
    },
  });

  const isLoading = clientsLoading || productsLoading;
  const isCreating = createProject.isPending || createClientAlbum.isPending || createPrintDraft.isPending;
  const selectedClientName = clients?.find((c) => c.id === clientId)?.name;

  const handleSelectProduct = (product: ProCreatableProduct) => {
    if (!clientId || !product.implemented || isCreating) return;
    if (product.type === "BOOK") {
      createClientAlbum.mutate({ clientId });
      return;
    }
    if (product.type === "PHOTO_PRINT") {
      createPrintDraft.mutate({ clientId });
      return;
    }
    createProject.mutate({ clientId, productId: product.productId });
  };

  const goToEditor = () => {
    if (!createdInfo) return;
    // No format chosen yet — send the pro through the same format picker
    // the consumer flow uses instead of an editor with nothing to show,
    // passing this project's existing orderId so picking one there updates
    // this same draft (see PrintUnitProductPicker's own orderId handling)
    // instead of creating a second, orphaned order.
    if (createdInfo.needsFormat) {
      navigate(
        `/print/unit?albumId=${createdInfo.albumId}&clientId=${clientId}&orderId=${createdInfo.orderId}`,
      );
      onClose();
      return;
    }
    navigate(getProProjectEditPath(createdInfo.orderId, createdInfo.productType, createdInfo.albumId));
    onClose();
  };

  const goToAlbum = () => {
    if (!createdInfo) return;
    navigate(`/albums/${createdInfo.albumId}`);
    onClose();
  };

  // Mobile's bottom sheet slides out before actually unmounting — same
  // recipe as ShareBookModal (see its mobile branch) — desktop has no exit
  // animation to wait for, so it closes immediately as before.
  const handleClose = () => {
    if (!isMobile) {
      onClose();
      return;
    }
    if (isClosing) return;
    setIsClosing(true);
    setTimeout(onClose, 240);
  };

  const title = createdInfo
    ? t("project_created_title", "Project created!")
    : t("create_project_title", "New client project");
  const subtitle = createdInfo
    ? selectedClientName
      ? t("project_created_sub_named", "What would you like to do for {{name}}?", {
          name: selectedClientName,
        })
      : t("project_created_sub", "What would you like to do next?")
    : t("create_project_sub", "Choose a product to create for your client.");

  const createdContent = (
    <div className={styles.body}>
      <div className={styles.nextStepActions}>
        <button type="button" className={styles.nextStepAction} onClick={goToAlbum}>
          <div className={styles.nextStepIcon}>
            <Upload size={20} strokeWidth={1.8} />
          </div>
          <div className={styles.nextStepText}>
            <p className={styles.nextStepTitle}>
              {t("next_step.upload_title", "Upload photos myself")}
            </p>
            <p className={styles.nextStepDesc}>
              {t("next_step.upload_desc", "Add the client's photos now from your library.")}
            </p>
          </div>
        </button>

        <button
          type="button"
          className={styles.nextStepAction}
          onClick={() => setShowShareAlbum(true)}
        >
          <div className={styles.nextStepIcon}>
            <Share2 size={20} strokeWidth={1.8} />
          </div>
          <div className={styles.nextStepText}>
            <p className={styles.nextStepTitle}>
              {selectedClientName
                ? t("next_step.share_title_named", "Send {{name}} a link", {
                    name: selectedClientName,
                  })
                : t("next_step.share_title", "Send the client a link")}
            </p>
            <p className={styles.nextStepDesc}>
              {t(
                "next_step.share_desc",
                "They can add their own photos remotely — no account needed.",
              )}
            </p>
          </div>
        </button>

        <button type="button" className={styles.nextStepSkip} onClick={goToEditor}>
          {t("next_step.skip", "Skip, go to the editor")}
          <ArrowRight size={16} strokeWidth={2} />
        </button>
      </div>
    </div>
  );

  const content = isLoading ? (
    <div className={styles.loading}>
      <SectionLoader />
    </div>
  ) : !clients?.length ? (
    <p className={styles.emptyHint}>
      {t("add_client_first", "Add a client first to create a project.")}{" "}
      <button
        type="button"
        className={styles.emptyHintLink}
        onClick={() => {
          // Explicit close, not just relying on the route swap to unmount
          // this modal's parent — this leaves the "New project" flow
          // cleanly closed instead of possibly lingering (or restoring
          // reopened, e.g. via back/forward) once the pro's added a client
          // and returns.
          onClose();
          navigate("/pro/clients");
        }}
      >
        {t("go_to_clients", "Go to Clients")}
      </button>
    </p>
  ) : (
    <div className={styles.body}>
      <section className={styles.clientSection}>
        <ClientSearchSelect
          label={t("select_client", "Client")}
          clients={clients}
          value={clientId}
          onChange={setClientId}
          disabled={!!initialClientId}
        />
      </section>

      <section className={styles.productSection}>
        <h3 className={styles.sectionTitle}>
          {t("select_product_type", "Product type")}
        </h3>
        <p className={styles.sectionHint}>
          {t("select_product_type_hint", "What would you like to create for this client?")}
        </p>

        <div className={styles.productGrid}>
          {(products ?? []).map((product) => {
            const Icon = PRODUCT_ICONS[product.type];
            const disabled = !clientId || !product.implemented || isCreating;
            return (
              <button
                key={product.productId}
                type="button"
                className={styles.productCard}
                disabled={disabled}
                onClick={() => handleSelectProduct(product)}
              >
                <div className={styles.productIcon}>
                  <Icon size={24} strokeWidth={1.8} />
                </div>
                <p className={styles.productTitle}>
                  {t(product.labelKey, product.labelKey)}
                </p>
                <p className={styles.productDesc}>
                  {t(product.descriptionKey, product.descriptionKey)}
                </p>
                {!product.implemented && (
                  <span className={styles.comingSoon}>
                    {t("coming_soon", "Coming soon")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {isCreating && (
        <div className={styles.creating}>
          <Loader />
          <span>{t("creating_project", "Creating project...")}</span>
        </div>
      )}
    </div>
  );

  const shareAlbumOverlay = showShareAlbum && createdInfo && (
    <ShareAlbumModal
      albumId={createdInfo.albumId}
      onClose={() => {
        setShowShareAlbum(false);
        goToEditor();
      }}
    />
  );

  if (isMobile) {
    return (
      <>
        {createPortal(
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: isClosing ? 0 : 1 }}
              transition={{ duration: 0.24, ease: "easeInOut" }}
              className={styles.mobileSheetOverlay}
              onClick={handleClose}
              aria-hidden
            />
            <motion.div
              initial={{ y: "100%", opacity: 0.95 }}
              animate={isClosing ? { y: "100%", opacity: 0.95 } : { y: 0, opacity: 1 }}
              transition={{ type: "spring", damping: 32, stiffness: 340, mass: 0.85 }}
              drag="y"
              dragListener={false}
              dragControls={dragControls}
              dragConstraints={{ top: 0 }}
              dragElastic={{ top: 0, bottom: 0.5 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 60 || info.velocity.y > 200) handleClose();
              }}
              className={styles.mobileSheet}
              role="dialog"
              aria-modal="true"
              aria-labelledby="create-client-product-title"
            >
              {/* dragListener={false} above + starting the drag only from here
                  (not dragListener's default of "anywhere in the sheet") — a
                  text input further down (ClientSearchSelect) can trigger the
                  mobile keyboard/auto-scroll, which framer-motion was
                  misreading as a drag-to-dismiss gesture, closing the whole
                  sheet the instant the client field was tapped. */}
              <div
                className={styles.mobileSheetHandle}
                onPointerDown={(e) => dragControls.start(e)}
              />
              <div className={styles.mobileSheetHeader}>
                <span id="create-client-product-title" className={styles.mobileSheetTitle}>
                  {title}
                </span>
                <button
                  type="button"
                  className={styles.closeBtn}
                  onClick={handleClose}
                  aria-label={t("close", "Close")}
                >
                  <X size={18} strokeWidth={2} />
                </button>
              </div>
              <div className={styles.mobileSheetDivider} />

              <p className={styles.sub}>{subtitle}</p>
              {createdInfo ? createdContent : content}
            </motion.div>
          </>,
          document.body,
        )}
        {shareAlbumOverlay}
      </>
    );
  }

  return (
    <>
      {createPortal(
        <div className={styles.backdrop} onClick={handleClose} role="presentation">
          <div
            className={styles.modal}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-client-product-title"
          >
            <div className={styles.modalHeader}>
              <h2 id="create-client-product-title" className={styles.title}>
                {title}
              </h2>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={handleClose}
                aria-label={t("close", "Close")}
              >
                <X size={18} strokeWidth={2} />
              </button>
            </div>

            <p className={styles.sub}>{subtitle}</p>

            {createdInfo ? createdContent : content}
          </div>
        </div>,
        document.body,
      )}
      {shareAlbumOverlay}
    </>
  );
};
