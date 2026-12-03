export class AdminRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function adminRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/${path}`, options);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const message = typeof result?.error === 'string' && result.error.trim() ? result.error : 'Chưa kết nối được. Vui lòng thử lại.';
    throw new AdminRequestError(message, response.status);
  }
  return result as T;
}

export const postAdmin = <T,>(path: string, payload: unknown) => adminRequest<T>(path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
});

export const describeError = (error: unknown) => error instanceof Error ? error.message : 'Đã xảy ra lỗi. Vui lòng thử lại.';
