import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Users, Plus, Trash2, FolderPlus, FolderOpen } from "lucide-react";
import { Skeleton, Illustrations } from "@/components/atoms";
import {
  PageHeader,
  EmptyPage,
  AddClientModal,
  CreateClientProductModal,
  ConfirmDeleteModal,
  ClientSearchSelect,
} from "@/components/molecules";
import { trpc } from "@/locales/lib/trpc";

import styles from "./ProClientsPage.module.css";
import { clients } from "../../../../../../packages/db/schema/clients";

export const ProClientsPage = () => {
  const { t } = useTranslation("pro");
  const utils = trpc.useUtils();
  
  const { data: clients, isLoading } = trpc.pro.clients.list.useQuery();

  const [showAddModal, setShowAddModal] = useState(false);
  const [createForClientId, setCreateForClientId] = useState<string | null>(null);
  const [clientFilter, setClientFilter] = useState("");
  const [clientToDelete, setClientToDelete] = useState<{
    id: string;
    name: string;
    projectCount: number;
  } | null>(null);
  const [deleteError, setDeleteError] = useState("");

  const filteredClients = (clients ?? []).filter(
    (client) => !clientFilter || client.id === clientFilter,
  );

  const deleteClient = trpc.pro.clients.delete.useMutation({
    onSuccess: () => {
      utils.pro.clients.list.invalidate();
      setClientToDelete(null);
      setDeleteError("");
    },
    onError: (error) => {
      setDeleteError(error.message);
    },
  });

  return (
    <>
      <PageHeader
        title={t("clients_title", "Clients")}
        subtitle={t("clients_sub", "Manage your clients")}
      >
        <button
          type="button"
          className={styles.addBtn}
          onClick={() => setShowAddModal(true)}
        >
          <Plus size={18} strokeWidth={2} />
          {t("add_client", "Add client")}
        </button>
      </PageHeader>

      {isLoading ? (
        <div className={styles.content}>
          <div className={styles.filters}>
            <div className={styles.clientFilter}>
              <ClientSearchSelect
                clients={[]}
                value=""
                onChange={() => {}}
                label={t("filter_client", "Client")}
                compact
                disabled
              />
            </div>
          </div>
          <ul className={styles.list}>
            {Array.from({ length: 6 }, (_, i) => (
              <li className={styles.card} key={i}>
                <div className={styles.cardTop}>
                  {/* Icon and buttons below are fixed chrome, not data — only
                      the name/email/project-count actually depend on the
                      client that's still loading. */}
                  <div className={styles.cardIcon}>
                    <Users size={20} strokeWidth={2} />
                  </div>
                  <div className={styles.cardBody}>
                    <Skeleton height={16} width="60%" />
                    <Skeleton height={13} width="45%" style={{ marginTop: 6 }} />
                  </div>
                </div>
                <div className={styles.cardActions}>
                  <button type="button" className={styles.projectBtn} disabled>
                    <FolderPlus size={16} strokeWidth={2} />
                    {t("new_project", "New project")}
                  </button>
                  <button
                    type="button"
                    className={styles.deleteBtn}
                    disabled
                    aria-label={t("delete_client", "Delete client")}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
      <div className={styles.content}>
        {clients && clients.length > 0 && (
          <div className={styles.filters}>
            <div className={styles.clientFilter}>
              <ClientSearchSelect
                clients={clients ?? []}
                value={clientFilter}
                onChange={setClientFilter}
                label={t("filter_client", "Client")}
                compact
              />
            </div>
          </div>
        )}

        {filteredClients.length > 0 ? (
          <ul className={styles.list}>
            {filteredClients.map((client) => (
              <li key={client.id} className={styles.card}>
                {/* Whole card navigates to that client's fiche (matches the
                    design system's client row → ProClientDetail flow) —
                    sits under the action buttons (own stacking context via
                    position+z-index below) so those stay independently
                    clickable instead of being swallowed. */}
                <Link
                  to={`/pro/clients/${client.id}`}
                  className={styles.cardLink}
                  aria-label={client.name}
                />
                <div className={styles.cardTop}>
                  <div className={styles.cardIcon}>
                    <Users size={20} strokeWidth={2} />
                  </div>
                  <div className={styles.cardBody}>
                    <p className={styles.cardTitle}>{client.name}</p>
                    {client.email && (
                      <p className={styles.cardMeta} title={client.email}>
                        {client.email}
                      </p>
                    )}
                  </div>
                </div>

                <div className={styles.cardActions}>
                  {client.projectCount > 0 ? (
                    <Link
                      to={`/pro/projects?client=${client.id}`}
                      className={styles.projectLink}
                    >
                      <FolderOpen size={16} strokeWidth={2} />
                      {t("linked_projects_count", "{{count}} project(s)", {
                        count: client.projectCount,
                      })}
                    </Link>
                  ) : (
                    <span className={styles.projectLinkEmpty}>
                      {t("linked_projects_none", "No projects yet")}
                    </span>
                  )}
                  <button
                    type="button"
                    className={styles.projectBtn}
                    onClick={() => setCreateForClientId(client.id)}
                  >
                    <FolderPlus size={16} strokeWidth={2} />
                    {t("new_project", "New project")}
                  </button>
                  <button
                    type="button"
                    className={styles.deleteBtn}
                    onClick={() =>
                      setClientToDelete({
                        id: client.id,
                        name: client.name,
                        projectCount: client.projectCount,
                      })
                    }
                    disabled={deleteClient.isPending}
                    aria-label={t("delete_client", "Delete client")}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyPage
            title={t("clients_empty", "No clients yet.")}
            illustration={Illustrations.ClientsEmpty}
          >
            <p className={styles.emptyHint}>
              {t("clients_empty_hint", "Add clients to organize books and orders.")}
            </p>
            <button
              type="button"
              className={styles.emptyBtn}
              onClick={() => setShowAddModal(true)}
            >
              <Plus size={16} strokeWidth={2} />
              {t("add_client", "Add client")}
            </button>
          </EmptyPage>
        )}
      </div>
      )}

      {showAddModal && <AddClientModal onClose={() => setShowAddModal(false)} />}

      {createForClientId && (
        <CreateClientProductModal
          initialClientId={createForClientId}
          onClose={() => setCreateForClientId(null)}
        />
      )}

      {clientToDelete && (
        <ConfirmDeleteModal
          title={t("delete_client_title", "Delete client?")}
          description={
            clientToDelete.projectCount > 0
              ? t(
                  "delete_client_has_projects_desc",
                  "{{name}} has {{count}} linked project(s). Delete those projects first before removing this client.",
                  {
                    name: clientToDelete.name,
                    count: clientToDelete.projectCount,
                  },
                )
              : t(
                  "delete_client_desc",
                  "This will permanently remove {{name}} from your client list. This cannot be undone.",
                  { name: clientToDelete.name },
                )
          }
          confirmLabel={t("delete_client", "Delete client")}
          cancelLabel={t("cancel", "Cancel")}
          isPending={deleteClient.isPending}
          confirmDisabled={clientToDelete.projectCount > 0}
          error={deleteError || undefined}
          onConfirm={() => {
            setDeleteError("");
            deleteClient.mutate({ id: clientToDelete.id });
          }}
          onClose={() => {
            setClientToDelete(null);
            setDeleteError("");
          }}
        />
      )}
    </>
  );
};
