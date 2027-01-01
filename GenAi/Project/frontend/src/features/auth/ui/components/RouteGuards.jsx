import { Navigate, Outlet, useLocation } from "react-router";
import { FullPageLoader } from "../../../../shared/ui/Spinner.jsx";
import { useAuth } from "../../hooks/useAuth.js";

/** Only signed-in users with a verified email pass; others go to /login (and come back afterwards) or /verify-email. */
export function ProtectedRoute() {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === "idle" || status === "checking") return <FullPageLoader />;
  if (status !== "authenticated") return <Navigate to="/login" replace state={{ from: location }} />;
  if (user?.emailVerified === false) return <Navigate to="/verify-email" replace />;
  return <Outlet />;
}

/** Only signed-in users whose email isn't verified yet pass. */
export function UnverifiedRoute() {
  const { status, user } = useAuth();

  if (status === "idle" || status === "checking") return <FullPageLoader />;
  if (status !== "authenticated") return <Navigate to="/login" replace />;
  if (user?.emailVerified !== false) return <Navigate to="/" replace />;
  return <Outlet />;
}

/** Only signed-out users pass (login/register); signed-in users go home. */
export function GuestRoute() {
  const { status } = useAuth();

  if (status === "idle" || status === "checking") return <FullPageLoader />;
  if (status === "authenticated") return <Navigate to="/" replace />;
  return <Outlet />;
}
