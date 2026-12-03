import { useCallback, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchCurrentUser, logoutUser, refreshSession } from "../api/auth.api.js";
import {
  selectAuthStatus,
  selectAuthUser,
  selectIsAuthenticated,
  sessionCheckStarted,
  sessionEnded,
  sessionStarted,
  userUpdated,
} from "../state/auth.slice.js";

/**
 * Read the current session and sign out.
 */
export function useAuth() {
  const dispatch = useDispatch();
  const user = useSelector(selectAuthUser);
  const status = useSelector(selectAuthStatus);
  const isAuthenticated = useSelector(selectIsAuthenticated);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const logout = useCallback(async () => {
    setIsLoggingOut(true);
    try {
      await logoutUser();
    } catch {
      // Even if the server is unreachable, drop the local session.
    } finally {
      dispatch(sessionEnded());
      setIsLoggingOut(false);
    }
  }, [dispatch]);

  return { user, status, isAuthenticated, isLoggingOut, logout };
}

/**
 * Re-read the signed-in user from `GET /auth/me` (Bearer token) so the profile
 * is fresh. A 401 here is handled by the HTTP client's refresh-and-retry.
 */
export function useCurrentUser() {
  const dispatch = useDispatch();
  const user = useSelector(selectAuthUser);
  const isAuthenticated = useSelector(selectIsAuthenticated);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    fetchCurrentUser()
      .then(({ user: fresh }) => {
        if (!cancelled) dispatch(userUpdated(fresh));
      })
      .catch(() => {
        // Session expiry is handled globally; keep the cached user otherwise.
      });
    return () => {
      cancelled = true;
    };
  }, [dispatch, isAuthenticated]);

  return user;
}

/**
 * Restore a session on first load by exchanging the refresh cookie for an
 * access token. Runs once per app load.
 */
export function useSessionBootstrap() {
  const dispatch = useDispatch();
  const status = useSelector(selectAuthStatus);

  useEffect(() => {
    if (status !== "idle") return;
    dispatch(sessionCheckStarted());
    refreshSession()
      .then((session) => dispatch(sessionStarted(session)))
      .catch(() => dispatch(sessionEnded()));
  }, [dispatch, status]);

  return status;
}
