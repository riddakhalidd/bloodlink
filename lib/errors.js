// throw new AppError(409, 'message') anywhere; server.js turns it into the right answer.
class AppError extends Error {
  constructor(status, message, fields) { super(message); this.status = status; this.fields = fields; }
}
module.exports = AppError;
