export class DemoApiError extends Error {
  constructor(readonly statusCode: number, message: string) {
    super(message)
  }
}
