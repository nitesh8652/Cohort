import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { useSessionBootstrap } from "../features/auth/hooks/useAuth.js";
import LoginPage from "../features/auth/ui/pages/LoginPage.jsx";
import RegisterPage from "../features/auth/ui/pages/RegisterPage.jsx";
import WelcomePage from "../features/auth/ui/pages/WelcomePage.jsx";
import { GuestRoute, ProtectedRoute } from "../features/auth/ui/components/RouteGuards.jsx";

/** Application routes. */
export default function App() {
  useSessionBootstrap();

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<WelcomePage />} />
        </Route>
        <Route element={<GuestRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
