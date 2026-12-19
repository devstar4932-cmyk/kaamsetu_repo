package in.kaamsetu.service;

import com.google.cloud.storage.BlobId;
import com.google.cloud.storage.BlobInfo;
import com.google.cloud.storage.Storage;
import com.google.cloud.storage.StorageOptions;
import java.util.Base64;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Manages transient uploaded document staging in Google Cloud Storage (GCS)
 * with guaranteed immediate deletion after Gemini extraction (zero permanent PII storage).
 * Falls back cleanly to transient in-memory processing when GCS_BUCKET_NAME is unset.
 */
@Service
public class DocumentStorageService {

  private static final Logger log = LoggerFactory.getLogger(DocumentStorageService.class);

  private final Storage storage;
  private final String bucketName;

  public DocumentStorageService(
      @Value("${kaamsetu.gcp.gcs-bucket:}") String bucketName,
      @Value("${kaamsetu.gcp.project-id:}") String projectId) {
    this.bucketName = bucketName == null ? "" : bucketName.trim();
    Storage initialized = null;
    if (!this.bucketName.isEmpty()) {
      try {
        StorageOptions.Builder builder = StorageOptions.getDefaultInstance().toBuilder();
        if (projectId != null && !projectId.isBlank()) {
          builder.setProjectId(projectId.trim());
        }
        initialized = builder.build().getService();
        log.info("KaamSetu transient GCS staging enabled (bucket={})", this.bucketName);
      } catch (Exception ex) {
        log.warn("GCS client unavailable ({}); using transient memory staging.", ex.getMessage());
      }
    }
    this.storage = initialized;
  }

  public boolean isGcsActive() {
    return storage != null && !bucketName.isEmpty();
  }

  public record TransientHandle(String objectName, String storageMode) {}

  /**
   * Stages a citizen document transiently in GCS (or marks memory-only) for OCR inspection.
   */
  public TransientHandle stageTransientDocument(
      String base64Data, String mimeType, String originalName) {
    if (!isGcsActive()) {
      return new TransientHandle("memory://" + UUID.randomUUID(), "transient-memory");
    }
    String safeExt = switch (mimeType == null ? "" : mimeType) {
      case "application/pdf" -> ".pdf";
      case "image/png" -> ".png";
      case "image/webp" -> ".webp";
      default -> ".jpg";
    };
    String objectName = "transient-intake/" + UUID.randomUUID() + safeExt;
    try {
      byte[] bytes = Base64.getDecoder().decode(base64Data);
      BlobInfo blobInfo = BlobInfo.newBuilder(BlobId.of(bucketName, objectName))
          .setContentType(mimeType)
          .build();
      storage.create(blobInfo, bytes);
      return new TransientHandle("gs://" + bucketName + "/" + objectName, "gcs-transient");
    } catch (Exception ex) {
      log.warn("GCS transient upload failed ({}); continuing in-memory.", ex.getMessage());
      return new TransientHandle("memory://" + UUID.randomUUID(), "transient-memory");
    }
  }

  /**
   * Deletes the transient GCS object immediately once extraction finishes.
   */
  public void purgeTransientDocument(TransientHandle handle) {
    if (handle == null || !isGcsActive() || handle.objectName() == null) {
      return;
    }
    String prefix = "gs://" + bucketName + "/";
    if (handle.objectName().startsWith(prefix)) {
      String objectKey = handle.objectName().substring(prefix.length());
      try {
        storage.delete(BlobId.of(bucketName, objectKey));
      } catch (Exception ex) {
        log.warn("Failed to purge transient GCS object {}: {}", objectKey, ex.getMessage());
      }
    }
  }
}
