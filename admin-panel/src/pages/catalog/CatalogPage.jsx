import { useEffect, useState } from "react";

import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Folder,
  Layers,
  ChevronLeft,
  ChevronRight,
  RefreshCw
} from "lucide-react";

import CatalogForm from "../../components/catalog/CatalogForm";

import {
  listCatalog,
  listRootCategories,
  createCatalogItem,
  updateCatalogItem,
  deleteCatalogItem
} from "../../services/catalogService";

import { getCatalogError } from "../../utils/catalogUtils";

import "../../styles/catalog.css";

const emptyPagination = {
  page: 1,
  limit: 20,
  total: 0,
  totalPages: 0
};

export default function CatalogPage({ type }) {
  const category = type === "categories";
  const title = category ? "Categories" : "Collections";
  const label = category ? "Category" : "Collection";
  const ItemIcon = category ? Folder : Layers;

  const [items, setItems] = useState([]);
  const [parents, setParents] = useState([]);
  const [parentsReady, setParentsReady] = useState(!category);
  const [parentError, setParentError] = useState("");

  const [pagination, setPagination] = useState(emptyPagination);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");

  const [status, setStatus] = useState("all");
  const [parentFilter, setParentFilter] = useState("");
  const [featured, setFeatured] = useState("");

  const [sort, setSort] = useState("createdAt:desc");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);

  const [editor, setEditor] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [counts, setCounts] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const [sortBy, sortOrder] = sort.split(":");

    const params = {
      page,
      limit,
      search: query,
      status,
      sortBy,
      sortOrder
    };

    if (category && parentFilter) {
      params.parentId = parentFilter;
    }

    if (!category && featured) {
      params.featured = featured;
    }

    listCatalog(type, params, controller.signal)
      .then(result => {
        if (!active) return;

        const lastPage = Math.max(
          1,
          result.pagination.totalPages
        );

        if (page > lastPage) {
          setPage(lastPage);
          return;
        }

        setItems(result.items);
        setPagination(result.pagination);
        setLoading(false);
      })
      .catch(requestError => {
        if (!active) return;

        setError(getCatalogError(requestError));
        setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    type,
    category,
    page,
    limit,
    query,
    status,
    parentFilter,
    featured,
    sort,
    revision
  ]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    Promise.all([
      listCatalog(
        type,
        { status: "all", limit: 1 },
        controller.signal
      ),
      listCatalog(
        type,
        { status: "active", limit: 1 },
        controller.signal
      ),
      listCatalog(
        type,
        { status: "inactive", limit: 1 },
        controller.signal
      )
    ])
      .then(results => {
        if (!active) return;

        setCounts({
          total: results[0].pagination.total,
          active: results[1].pagination.total,
          inactive: results[2].pagination.total
        });
      })
      .catch(() => {
        if (active) setCounts(null);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [type, revision]);

  useEffect(() => {
    if (!category) return;

    const controller = new AbortController();
    let active = true;

    listRootCategories(controller.signal)
      .then(result => {
        if (!active) return;

        setParents(result);
        setParentsReady(true);
        setParentError("");
      })
      .catch(requestError => {
        if (!active) return;

        setParentsReady(false);
        setParentError(getCatalogError(requestError));
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [category, revision]);

  function prepareLoad() {
    setLoading(true);
    setError("");
  }

  function reload() {
    prepareLoad();
    setCounts(null);

    if (category) {
      setParentsReady(false);
    }

    setRevision(previous => previous + 1);
  }

  function applyFilter(setter, value) {
    prepareLoad();
    setter(value);
    setPage(1);

    // Also reload when the selected value has not changed.
    setRevision(previous => previous + 1);
  }

  function changePage(nextPage) {
    if (nextPage === page) return;

    prepareLoad();
    setPage(nextPage);
  }

  function openEditor(item = null) {
    setNotice("");
    setDeleteTarget(null);
    setEditor({ item });
  }

  async function save(payload) {
    if (editor.item) {
      await updateCatalogItem(
        type,
        editor.item._id,
        payload
      );
    } else {
      await createCatalogItem(type, payload);
    }

    setNotice(
      `${label} ${editor.item ? "updated" : "created"} successfully.`
    );

    setEditor(null);
    setPage(1);
    reload();
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;

    setDeleting(true);
    setError("");
    setNotice("");

    try {
      await deleteCatalogItem(type, deleteTarget._id);

      setNotice(`${label} deleted successfully.`);
      setDeleteTarget(null);
      reload();
    } catch (requestError) {
      setError(getCatalogError(requestError));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="catalog-page">
      <div className="page-heading catalog-heading">
        <div>
          <h1>{title}</h1>
          <p>
            {category
              ? "Organize your store's product categories."
              : "Manage promotional and featured collections."}
          </p>
        </div>

        {!editor && (
          <button
            className="primary-button catalog-add-button"
            disabled={deleting || !parentsReady}
            onClick={() => openEditor()}
          >
            <Plus size={18} />
            Add {label}
          </button>
        )}
      </div>

      <div className="catalog-stats">
        {[
          ["Total", counts?.total],
          ["Active", counts?.active],
          ["Inactive", counts?.inactive]
        ].map(([name, value]) => (
          <div className="admin-card catalog-stat" key={name}>
            <span>{name} {title}</span>
            <strong>{value ?? "—"}</strong>
          </div>
        ))}
      </div>

      {notice && (
        <div className="catalog-success" role="status">
          {notice}
        </div>
      )}

      {error && (
        <div className="error-alert" role="alert">
          {error}
        </div>
      )}

      {parentError && (
        <div className="error-alert" role="alert">
          Parent categories could not be loaded. {parentError}
        </div>
      )}

      {editor && (
        <CatalogForm
          key={editor.item?._id ?? "new"}
          type={type}
          item={editor.item}
          parents={parents}
          parentsReady={parentsReady}
          onSave={save}
          onCancel={() => setEditor(null)}
        />
      )}

      {deleteTarget && (
        <section
          className="admin-card catalog-delete-confirmation"
          aria-label="Confirm deletion"
        >
          <h3>Delete {label}?</h3>

          <p>
            Permanently delete {deleteTarget.name}?
            This action cannot be undone.
          </p>

          <div className="catalog-form-actions">
            <button
              className="catalog-secondary-button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </button>

            <button
              className="catalog-danger-button"
              disabled={deleting}
              onClick={confirmDelete}
            >
              {deleting ? "Deleting..." : "Confirm Delete"}
            </button>
          </div>
        </section>
      )}

      <section className="admin-card catalog-list">
        <fieldset disabled={Boolean(editor) || deleting}>
          <div className="catalog-toolbar">
            <form
              className="catalog-search"
              onSubmit={event => {
                event.preventDefault();
                applyFilter(setQuery, search.trim());
              }}
            >
              <Search size={18} />

              <input
                aria-label={`Search ${title}`}
                placeholder={`Search ${title.toLowerCase()}...`}
                value={search}
                maxLength={100}
                onChange={e => setSearch(e.target.value)}
              />

              <button className="catalog-secondary-button">
                Search
              </button>

              {(search || query) && (
                <button
                  type="button"
                  className="catalog-secondary-button"
                  onClick={() => {
                    setSearch("");
                    applyFilter(setQuery, "");
                  }}
                >
                  Clear
                </button>
              )}
            </form>

            <select
              aria-label="Filter by status"
              value={status}
              onChange={e =>
                applyFilter(setStatus, e.target.value)
              }
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            {category ? (
              <select
                aria-label="Filter by parent"
                value={parentFilter}
                onChange={e =>
                  applyFilter(setParentFilter, e.target.value)
                }
              >
                <option value="">All Categories</option>
                <option value="root">Root Categories</option>

                {parents.map(parent => (
                  <option key={parent._id} value={parent._id}>
                    Children of {parent.name}
                  </option>
                ))}
              </select>
            ) : (
              <select
                aria-label="Filter featured collections"
                value={featured}
                onChange={e =>
                  applyFilter(setFeatured, e.target.value)
                }
              >
                <option value="">All Collections</option>
                <option value="true">Featured</option>
                <option value="false">Not Featured</option>
              </select>
            )}

            <select
              aria-label="Sort records"
              value={sort}
              onChange={e =>
                applyFilter(setSort, e.target.value)
              }
            >
              <option value="createdAt:desc">Newest First</option>
              <option value="createdAt:asc">Oldest First</option>
              <option value="name:asc">Name A–Z</option>
              <option value="name:desc">Name Z–A</option>
              <option value="displayOrder:asc">Display Order</option>
              <option value="updatedAt:desc">Recently Updated</option>
            </select>

            <button
              className="catalog-secondary-button"
              aria-label="Refresh records"
              title="Refresh records"
              onClick={reload}
            >
              <RefreshCw size={17} />
            </button>
          </div>

          {loading ? (
            <div className="catalog-empty" role="status">
              Loading {title.toLowerCase()}...
            </div>
          ) : error && items.length === 0 ? (
            <div className="catalog-empty">
              Unable to display records.
              <button
                className="catalog-secondary-button"
                onClick={reload}
              >
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="catalog-empty">
              <ItemIcon size={38} />
              <h3>No {title.toLowerCase()} found</h3>
              <p>Create a record or change the filters.</p>
            </div>
          ) : (
            <div className="catalog-table-wrapper">
              <table className="catalog-table">
                <thead>
                  <tr>
                    <th scope="col">{label}</th>
                    <th scope="col">
                      {category ? "Parent" : "Featured"}
                    </th>
                    <th scope="col">Status</th>
                    <th scope="col">Order</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {items.map(item => (
                    <tr key={item._id}>
                      <td>
                        <div className="catalog-item">
                          <div className="catalog-item-icon">
                            <ItemIcon size={20} />
                          </div>

                          <div>
                            <strong>{item.name}</strong>
                            <small>{item.slug}</small>
                          </div>
                        </div>
                      </td>

                      <td>
                        {category
                          ? item.parentId?.name ?? "—"
                          : item.isFeatured ? "Yes" : "No"}
                      </td>

                      <td>
                        <span
                          className={
                            item.isActive
                              ? "catalog-status active"
                              : "catalog-status inactive"
                          }
                        >
                          {item.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>

                      <td>{item.displayOrder}</td>

                      <td>
                        <div className="catalog-row-actions">
                          <button
                            aria-label={`Edit ${item.name}`}
                            title="Edit"
                            disabled={
                              Boolean(deleteTarget) ||
                              !parentsReady
                            }
                            onClick={() => openEditor(item)}
                          >
                            <Pencil size={17} />
                          </button>

                          <button
                            className="catalog-delete-icon"
                            aria-label={`Delete ${item.name}`}
                            title="Delete"
                            disabled={Boolean(deleteTarget)}
                            onClick={() => {
                              setError("");
                              setNotice("");
                              setDeleteTarget(item);
                            }}
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="catalog-pagination">
            <span>
              {pagination.total === 0
                ? "0 records"
                : `Showing ${(pagination.page - 1) * pagination.limit + 1}–${Math.min(
                    pagination.page * pagination.limit,
                    pagination.total
                  )} of ${pagination.total}`}
            </span>

            <div className="catalog-pagination-controls">
              <select
                aria-label="Records per page"
                value={limit}
                onChange={e =>
                  applyFilter(setLimit, Number(e.target.value))
                }
              >
                <option value={10}>10 / page</option>
                <option value={20}>20 / page</option>
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
              </select>

              <button
                className="catalog-secondary-button"
                aria-label="Previous page"
                disabled={loading || page <= 1}
                onClick={() => changePage(page - 1)}
              >
                <ChevronLeft size={18} />
              </button>

              <span>
                {page} / {Math.max(1, pagination.totalPages)}
              </span>

              <button
                className="catalog-secondary-button"
                aria-label="Next page"
                disabled={
                  loading || page >= pagination.totalPages
                }
                onClick={() => changePage(page + 1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        </fieldset>
      </section>
    </div>
  );
}
