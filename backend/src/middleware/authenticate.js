import { tokenService } from "../modules/auth/token.service.js";
import { User } from "../modules/auth/user.model.js";
import { AppError } from "../utils/AppError.js";

export async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AppError(
        "Authentication required. Missing or malformed Bearer token",
        401,
        "UNAUTHORIZED"
      );
    }

    const token = authHeader.split(" ")[1];
    let payload;

    try {
      payload = tokenService.verifyAccessToken(token);
    } catch (err) {
      if (err.name === "TokenExpiredError") {
        throw new AppError("Access token expired", 401, "TOKEN_EXPIRED");
      }
      throw new AppError("Invalid access token", 401, "INVALID_TOKEN");
    }

    if (payload.jti && (await tokenService.isBlacklisted(payload.jti))) {
      throw new AppError("Access token has been revoked", 401, "TOKEN_REVOKED");
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      throw new AppError("User belonging to this token no longer exists", 401, "USER_NOT_FOUND");
    }

    if (
      user.passwordChangedAt &&
      payload.iat * 1000 < user.passwordChangedAt.getTime()
    ) {
      throw new AppError("Password recently updated. Please log in again", 401, "TOKEN_INVALIDATED");
    }

    req.user = user;
    req.tokenPayload = payload;
    next();
  } catch (err) {
    next(err);
  }
}
