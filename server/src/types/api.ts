export interface ApiSuccess<T> {
  success: true;
  data: T;
  requestId: string;
}

export interface ApiFailure {
  success: false;
  error: { code: string; message: string };
  requestId: string;
}

declare global {
  namespace Express {
    interface Locals {
      requestId: string;
    }
  }
}
