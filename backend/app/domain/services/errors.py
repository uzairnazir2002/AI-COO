class AppError(Exception):
    status_code = 400
    code: str | None = None


class UnauthorizedError(AppError):
    status_code = 401


class ForbiddenError(AppError):
    status_code = 403


class NotFoundError(AppError):
    status_code = 404


class ConflictError(AppError):
    status_code = 409


class AccountNotConfirmedError(ConflictError):
    """The account exists, but its owner has not entered the code from the email yet."""

    code = "account_not_confirmed"


class LimitExceededError(AppError):
    status_code = 429


class UnavailableError(AppError):
    status_code = 503
