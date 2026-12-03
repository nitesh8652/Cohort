import { Link } from "react-router";
import { AuthLayout } from "../components/AuthLayout.jsx";
import { LoginForm } from "../components/LoginForm.jsx";

/** `/login` */
export default function LoginPage() {
  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to pick up your conversations where you left off."
      footer={
        <>
          New to downbot?{" "}
          <Link to="/register" className="font-medium text-accent hover:text-accent-strong">
            Create an account
          </Link>
        </>
      }
    >
      <LoginForm />
    </AuthLayout>
  );
}
