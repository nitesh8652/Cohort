import { Link } from "react-router";
import { AuthLayout } from "../components/AuthLayout.jsx";
import { RegisterForm } from "../components/RegisterForm.jsx";

/** `/register` */
export default function RegisterPage() {
  return (
    <AuthLayout
      title="Create your account"
      subtitle="One account for every model you want to talk to."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-accent hover:text-accent-strong">
            Sign in
          </Link>
        </>
      }
    >
      <RegisterForm />
    </AuthLayout>
  );
}
