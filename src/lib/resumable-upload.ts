export const uploadChunkBytes = 6 * 1024 * 1024

export type ResumableUpload = { endpoint: string; signature: string; object: string; bucket: string; apiKey: string }

export async function uploadResumable(
  config: ResumableUpload, file: File, mime: string,
  previousUrl: string | undefined, progress: (value: number) => void,
): Promise<{ completed: boolean; uploadUrl?: string }> {
  const { Upload } = await import('tus-js-client')
  return new Promise((resolve) => {
    const upload = new Upload(file, {
      endpoint: config.endpoint,
      uploadUrl: previousUrl,
      headers: { apikey: config.apiKey, 'x-signature': config.signature },
      metadata: { bucketName: config.bucket, objectName: config.object, contentType: mime, cacheControl: '0' },
      chunkSize: uploadChunkBytes,
      retryDelays: [0, 1000, 3000, 10_000],
      storeFingerprintForResuming: false,
      uploadDataDuringCreation: false,
      onProgress(bytes, total) {
        if (total) progress(Math.round(100 * bytes / total))
      },
      onSuccess() { resolve({ completed: true }) },
      onError() { resolve({ completed: false, ...(upload.url ? { uploadUrl: upload.url } : {}) }) },
    })
    upload.start()
  })
}
