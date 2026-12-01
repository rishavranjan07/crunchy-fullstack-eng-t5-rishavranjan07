import { AppError } from "../utils/AppError.js";

export function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError("Authentication required", 401, "UNAUTHORIZED"));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          `Forbidden: requires [${allowedRoles.join(", ")}], current role is [${req.user.role}]`,
          403,
          "FORBIDDEN"
        )
      );
    }
    next();
  };
}
