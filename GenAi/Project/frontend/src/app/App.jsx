import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { useSessionBootstrap } from "../features/auth/hooks/useAuth.js";
import LoginPage from "../features/auth/ui/pages/LoginPage.jsx";
import RegisterPage from "../features/auth/ui/pages/RegisterPage.jsx";
import VerifyEmailPage from "../features/auth/ui/pages/VerifyEmailPage.jsx";
import { GuestRoute, ProtectedRoute, UnverifiedRoute } from "../features/auth/ui/components/RouteGuards.jsx";
import ChatPage from "../features/chat/ui/pages/ChatPage.jsx";
import MemoryPage from "../features/memory/ui/pages/MemoryPage.jsx";

/** Application routes. */
export default function App() {
  useSessionBootstrap();

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<ProtectedRoute />}>
          {/* A layout route, so ChatPage stays mounted (and a new chat keeps
              streaming) when the URL changes from / to /chat/:id. */}
          <Route element={<ChatPage />}>
            <Route index element={null} />
            <Route path="chat/:conversationId" element={null} />
          </Route>
          <Route path="settings/memory" element={<MemoryPage />} />
        </Route>
        <Route element={<UnverifiedRoute />}>
          <Route path="/verify-email" element={<VerifyEmailPage />} />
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
