export class ApiCallError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    Object.setPrototypeOf(this, ApiCallError.prototype)
  }
}
