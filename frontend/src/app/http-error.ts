import { HttpErrorResponse } from '@angular/common/http';

export function describeError(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    return 'Unexpected request failure';
  }

  const body: unknown = error.error;
  if (body !== null && typeof body === 'object' && 'message' in body) {
    const message: unknown = body.message;
    if (typeof message === 'string') {
      return message;
    }
    if (Array.isArray(message)) {
      return message.filter((item): item is string => typeof item === 'string').join(', ');
    }
  }

  return `Request failed (${error.status})`;
}
