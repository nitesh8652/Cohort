import { Navigate, Outlet, useLocation } from "react-router";
import { FullPageLoader } from "../../../../shared/ui/Spinner.jsx";
import { useAuth } from "../../hooks/useAuth.js";

/** Only signed-in users pass; others go to /login and come back afterwards. */
export function ProtectedRoute() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === "idle" || status === "checking") return <FullPageLoader />;
  if (status !== "authenticated") return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}

/** Only signed-out users pass (login/register); signed-in users go home. */
export function GuestRoute() {
  const { status } = useAuth();

  if (status === "idle" || status === "checking") return <FullPageLoader />;
  if (status === "authenticated") return <Navigate to="/" replace />;
  return <Outlet />;
}
