// status 0 = the request never reached the server (offline or unreachable)
export class ApiError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
