class AppError(Exception):
    status_code = 400


class UnauthorizedError(AppError):
    status_code = 401


class ForbiddenError(AppError):
    status_code = 403


class NotFoundError(AppError):
    status_code = 404


class ConflictError(AppError):
    status_code = 409


class LimitExceededError(AppError):
    status_code = 429


class UnavailableError(AppError):
    status_code = 503
