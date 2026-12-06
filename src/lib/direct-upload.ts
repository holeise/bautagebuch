export function uploadDirect(url: string, file: File, mime: string, onProgress: (progress: number) => void, apiKey?: string) {
  return new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.timeout = 120_000
    xhr.setRequestHeader('Content-Type', mime)
    xhr.setRequestHeader('x-upsert', 'false')
    if (apiKey) xhr.setRequestHeader('apikey', apiKey)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round(100 * event.loaded / event.total))
    }
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300)
    xhr.onerror = xhr.onabort = xhr.ontimeout = () => resolve(false)
    xhr.send(file)
  })
}
