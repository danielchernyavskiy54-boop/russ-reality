export class OfficeError extends Error {
  status = 0
}
export async function officeRequest<T>(action: string, body?: object): Promise<T> {
  const modelRequest =
    action === 'scout/review' || (action === 'scout/map' && body && 'kind' in body && body.kind === 'project')
  const response = await fetch('/api/office' + (action ? '/' + action : ''), {
    cache: 'no-store',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(
      modelRequest
        ? 105000
        : action.startsWith('partners/') || action.startsWith('calendar/')
          ? 69000
          : body instanceof Blob || action === 'scout/map'
            ? 45000
            : 12000,
    ),
    ...(body === undefined
      ? {}
      : {
          method: 'POST',
          headers: {
            'Content-Type': body instanceof Blob ? 'image/jpeg' : 'application/json',
            'X-Russ-Office': '1',
          },
          body: body instanceof Blob ? body : JSON.stringify(body),
        }),
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('Office unavailable. Please try again.')
  const result = await response.json()
  if (!response.ok) {
    const error = new OfficeError(result.error || 'Please try again.')
    error.status = response.status
    throw error
  }
  return result
}
