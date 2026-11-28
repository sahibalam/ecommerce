import {
  useCallback,
  useEffect,
  useRef,
  useState
} from "react";

import {
  UploadCloud,
  RefreshCw,
  Image as ImageIcon,
  ArrowLeft,
  ArrowRight,
  Star,
  Trash2,
  Save
} from "lucide-react";

import {
  ProductSection,
  ProductField
} from "./ProductFields";

import productService from "../../services/productService";

import {
  createImageUploader
} from "../../services/productImageUpload";

import {
  MAX_PRODUCT_IMAGES,
  validateImageSelection,
  sortProductImages,
  moveImage,
  validateAltText,
  previewRefreshDelay,
  getImageError
} from "../../utils/productImages";

import "../../styles/product-images.css";

import {
  createVersionedImageService
} from "../../services/versionedImageService";

const stageLabels = {
  requesting: "Requesting upload permission",
  uploading: "Uploading to AWS S3",
  verifying: "Verifying and optimizing image",
  completed: "Image verified"
};

function ImageCard({
  image,
  index,
  count,
  disabled,
  onMove,
  onPrimary,
  onSaveAlt,
  onDelete,
  onDirtyChange
}) {
  const savedAltText = image.altText ?? "";

  const [altDraft, setAltDraft] = useState(null);

  const altText =
    altDraft?.original === savedAltText
      ? altDraft.value
      : savedAltText;

  function setAltText(value) {
    setAltDraft({
      original: savedAltText,
      value
    });
  }

  const [failedPreviewUrl, setFailedPreviewUrl] =
    useState(null);

  const previewFailed =
    failedPreviewUrl === image.previewUrl;

  const altError = validateAltText(altText);

  useEffect(() => {
    onDirtyChange?.(
      image._id,
      altText !== savedAltText
    );

    return () => {
      onDirtyChange?.(image._id, false);
    };
  }, [
    image._id,
    altText,
    savedAltText,
    onDirtyChange
  ]);

  return (
    <article className="product-image-card">
      <div className="product-image-preview">
        {image.previewUrl && !previewFailed ? (
          <img
            src={image.previewUrl}
            alt={image.altText || `Product image ${index + 1}`}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() =>
              setFailedPreviewUrl(image.previewUrl)
            }
          />
        ) : (
          <div className="product-image-placeholder">
            <ImageIcon size={28} />
            <small>Preview unavailable</small>
          </div>
        )}
      </div>

      <div className="product-image-card-body">
        <div className="product-image-card-heading">
          <strong>Image {index + 1}</strong>

          {image.isPrimary && (
            <span className="product-image-primary">
              Primary
            </span>
          )}
        </div>

        <div className="product-image-tools">
          <button
            type="button"
            title="Move image left"
            aria-label="Move image left"
            disabled={disabled || index === 0}
            onClick={() => onMove(image._id, -1)}
          >
            <ArrowLeft size={17} />
          </button>

          <button
            type="button"
            title="Move image right"
            aria-label="Move image right"
            disabled={disabled || index === count - 1}
            onClick={() => onMove(image._id, 1)}
          >
            <ArrowRight size={17} />
          </button>

          <button
            type="button"
            title="Set as primary image"
            aria-label="Set as primary image"
            disabled={disabled || image.isPrimary}
            onClick={() => onPrimary(image._id)}
          >
            <Star
              size={17}
              fill={image.isPrimary ? "currentColor" : "none"}
            />
          </button>

          <button
            type="button"
            title="Delete image"
            aria-label="Delete image"
            className="product-image-delete"
            disabled={disabled}
            onClick={() => onDelete(image._id)}
          >
            <Trash2 size={17} />
          </button>
        </div>

        <ProductField
          label="Image alt text"
          value={altText}
          maxLength={200}
          disabled={disabled}
          error={altError}
          placeholder="Describe this image"
          onChange={event =>
            setAltText(event.target.value)
          }
        />

        <button
          type="button"
          className="product-button product-button-secondary"
          disabled={
            disabled ||
            Boolean(altError) ||
            altText.trim() === (image.altText ?? "")
          }
          onClick={() =>
            onSaveAlt(image._id, altText.trim())
          }
        >
          <Save size={15} />
          Save alt text
        </button>
      </div>
    </article>
  );
}

export default function ProductImageManager({
  versionController,
  productId,
  disabled = false,
  onBusyChange,
  onDirtyChange,
  onUncertainChange
}) {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(Boolean(productId));
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [progress, setProgress] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [deleteId, setDeleteId] = useState(null);

  const [uncertainUpload, setUncertainUpload] =
    useState(null);

  useEffect(() => {
    onUncertainChange?.(Boolean(uncertainUpload));
  }, [uncertainUpload, onUncertainChange]);

  const fileInput = useRef(null);
  const operationLock = useRef(false);
  const loadSequence = useRef(0);
  const loadController = useRef(null);
  const refreshTimer = useRef(null);
  const mounted = useRef(false);

  const refreshImages = useCallback(async function refresh() {
    if (!productId) return false;

    clearTimeout(refreshTimer.current);

    loadController.current?.abort();

    const controller = new AbortController();

    loadController.current = controller;

    const sequence = ++loadSequence.current;

    setLoading(true);

    const requestedVersion =
      versionController?.getState().version;

    try {
      const result =
        await productService.listProductImages(
          productId,
          controller.signal
        );

      if (
        !mounted.current ||
        controller.signal.aborted ||
        sequence !== loadSequence.current
      ) return false;

      if (
        !Array.isArray(result.images) ||
        result.images.length > MAX_PRODUCT_IMAGES
      ) {
        throw new Error("Invalid image list.");
      }

      if (
        versionController &&
        requestedVersion !==
          versionController.getState().version
      ) {
        return false;
      }

      if (
        versionController &&
        !versionController.observeVersion(
          result.productVersion
        )
      ) {
        return false;
      }

      setImages(sortProductImages(result.images));
      setLoaded(true);

      refreshTimer.current = setTimeout(
        () => {
          if (!operationLock.current) {
            refresh();
          }
        },
        previewRefreshDelay(result.previewExpiresIn)
      );

      return true;

    } catch (error) {
      if (
        mounted.current &&
        !controller.signal.aborted &&
        sequence === loadSequence.current
      ) {
        setLoaded(false);
        setError(getImageError(error));
      }

      return false;

    } finally {
      if (
        mounted.current &&
        sequence === loadSequence.current
      ) {
        setLoading(false);
      }
    }
  }, [productId, versionController]);

  const stopImageLoading = useCallback(() => {
    mounted.current = false;

    loadSequence.current++;

    loadController.current?.abort();

    clearTimeout(refreshTimer.current);
  }, []);

  useEffect(() => {
    mounted.current = true;

    const initialLoadTimer = setTimeout(() => {
      refreshImages();
    }, 0);

    return () => {
      clearTimeout(initialLoadTimer);
      stopImageLoading();
    };
  }, [refreshImages, stopImageLoading]);

  const blocked =
    disabled ||
    busy ||
    loading ||
    !loaded;

  const versionedService =
    createVersionedImageService(
      productService,
      versionController
    );

  const uploadProductImage =
    createImageUploader(versionedService);

  async function runOperation(operation, successMessage) {
    if (
      !productId ||
      blocked ||
      operationLock.current
    ) return;

    operationLock.current = true;

    onBusyChange?.(true);

    setBusy(true);
    setError("");
    setMessage("");

    clearTimeout(refreshTimer.current);

    loadSequence.current++;
    loadController.current?.abort();

    try {
      if (!versionController.canMutate()) {
        throw new Error("Reload the product first.");
      }

      await operation();

      if (mounted.current) {
        const refreshed = await refreshImages();

        if (refreshed) {
          setMessage(successMessage);
        }
      }

    } catch (error) {
      if (mounted.current) {
        setError(getImageError(error));

        if (error?.uploadId) {
          setUncertainUpload({
            uploadId: error.uploadId,
            altText: error.altText ?? ""
          });
        }

        await refreshImages();
      }

    } finally {
      operationLock.current = false;

      if (mounted.current) {
        setBusy(false);
        setProgress(null);
        onBusyChange?.(false);
      }
    }
  }

  async function uploadFiles(fileList) {
    if (blocked || uncertainUpload) return;

    const files = Array.from(fileList ?? []);

    const validation =
      validateImageSelection(files, images.length);

    if (validation) {
      setError(validation);
      return;
    }

    await runOperation(async () => {
      for (let index = 0; index < files.length; index++) {
        if (!mounted.current) break;

        const file = files[index];

        await uploadProductImage({
          productId,
          file,
          altText: "",
          onStage: stage => {
            if (mounted.current) {
              setProgress({
                filename: file.name,
                current: index + 1,
                total: files.length,
                stage
              });
            }
          }
        });
      }
    }, "Selected images uploaded successfully.");
  }

  function selectFiles(event) {
    const files = Array.from(
      event.target.files ?? []
    );

    event.target.value = "";

    if (files.length) {
      uploadFiles(files);
    }
  }

  function handleDrop(event) {
    event.preventDefault();

    setDragging(false);

    if (!blocked && !uncertainUpload) {
      uploadFiles(event.dataTransfer.files);
    }
  }

  function changeOrder(imageId, direction) {
    return runOperation(
      () => versionedService.reorderProductImages(
        productId,
        moveImage(images, imageId, direction)
      ),
      "Image order updated."
    );
  }

  function changePrimary(imageId) {
    return runOperation(
      () => versionedService.updateProductImage(
        productId,
        imageId,
        { isPrimary: true }
      ),
      "Primary image updated."
    );
  }

  function saveAltText(imageId, altText) {
    if (validateAltText(altText)) return;

    return runOperation(
      () => versionedService.updateProductImage(
        productId,
        imageId,
        { altText }
      ),
      "Image alt text saved."
    );
  }

  function confirmDelete() {
    const imageId = deleteId;

    if (!imageId) return;

    setDeleteId(null);

    return runOperation(
      () => versionedService.deleteProductImage(
        productId,
        imageId
      ),
      "Image removed. Storage cleanup will run separately."
    );
  }

  function retryConfirmation() {
    if (!uncertainUpload) return;

    return runOperation(async () => {
      await versionedService.confirmImageUpload(
        productId,
        uncertainUpload
      );

      setUncertainUpload(null);
    }, "Image confirmation completed.");
  }

  if (!productId) {
    return (
      <ProductSection
        title="Product Images"
        description="Add images to your product gallery."
      >
        <div className="product-image-empty">
          <ImageIcon size={30} />

          <p>
            Save the product draft before uploading images.
          </p>
        </div>
      </ProductSection>
    );
  }

  return (
    <ProductSection
      title="Product Images"
      description="Upload and manage your product gallery."
    >
      <div className="product-image-toolbar">
        <strong>
          {images.length}/{MAX_PRODUCT_IMAGES} images
        </strong>

        <button
          type="button"
          className="product-button product-button-secondary"
          disabled={busy || loading || disabled}
          onClick={() => {
            setError("");
            setMessage("");
            refreshImages();
          }}
        >
          <RefreshCw size={16} />
          {loading ? "Refreshing..." : "Refresh previews"}
        </button>
      </div>

      <div
        className={
          "product-image-dropzone" +
          (dragging ? " is-dragging" : "") +
          (blocked || uncertainUpload ? " is-disabled" : "")
        }
        onDragOver={event => {
          event.preventDefault();

          if (!blocked && !uncertainUpload) {
            setDragging(true);
          }
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <UploadCloud size={36} />

        <strong>Drag and drop product images</strong>

        <small>JPG, PNG, WebP. Maximum 5 MB each.</small>

        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          hidden
          disabled={blocked || Boolean(uncertainUpload)}
          onChange={selectFiles}
        />

        <button
          type="button"
          className="product-button product-button-primary"
          disabled={
            blocked ||
            Boolean(uncertainUpload) ||
            images.length >= MAX_PRODUCT_IMAGES
          }
          onClick={() => fileInput.current?.click()}
        >
          Browse Images
        </button>

        <small>
          Images are securely verified and converted to WebP.
        </small>
      </div>

      {progress && (
        <div
          role="status"
          className="product-image-progress"
        >
          <strong>
            Image {progress.current} of {progress.total}
          </strong>

          <span>{progress.filename}</span>

          <progress
            max={4}
            value={
              ["requesting", "uploading", "verifying", "completed"]
                .indexOf(progress.stage) + 1
            }
          />

          <small>{stageLabels[progress.stage]}</small>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="product-alert product-alert-error"
        >
          {error}
        </div>
      )}

      {uncertainUpload && (
        <div className="product-image-confirmation">
          <strong>Upload confirmation needs attention</strong>

          <p>
            Retry confirmation using the existing upload
            session. Do not create a duplicate upload.
          </p>

          <small>
            Upload ID: {uncertainUpload.uploadId}
          </small>

          <button
            type="button"
            className="product-button product-button-secondary"
            disabled={blocked}
            onClick={retryConfirmation}
          >
            Retry Confirmation
          </button>
        </div>
      )}

      {message && (
        <div
          role="status"
          className="product-alert product-alert-success"
        >
          {message}
        </div>
      )}

      {loading && !loaded && (
        <p className="product-help">Loading images...</p>
      )}

      {loaded && images.length === 0 && (
        <p className="product-help">
          No images uploaded. The first verified image
          becomes the primary image automatically.
        </p>
      )}

      <div className="product-image-grid">
        {images.map((image, index) => (
          <ImageCard
            key={image._id}
            image={image}
            index={index}
            count={images.length}
            disabled={blocked || Boolean(uncertainUpload)}
            onMove={changeOrder}
            onPrimary={changePrimary}
            onSaveAlt={saveAltText}
            onDirtyChange={onDirtyChange}
            onDelete={setDeleteId}
          />
        ))}
      </div>

      {deleteId && (
        <div className="product-image-confirmation">
          <strong>Remove this product image?</strong>

          <p>
            The image will be removed from the gallery.
            Permanent storage cleanup is handled separately.
          </p>

          <div className="product-image-confirmation-actions">
            <button
              type="button"
              className="product-button product-button-secondary"
              disabled={busy}
              onClick={() => setDeleteId(null)}
            >
              Cancel
            </button>

            <button
              type="button"
              className="product-button product-image-danger-button"
              disabled={blocked}
              onClick={confirmDelete}
            >
              Remove Image
            </button>
          </div>
        </div>
      )}
    </ProductSection>
  );
}
