import { Alert } from "../../../../shared/ui/Alert.jsx";
import { Button } from "../../../../shared/ui/Button.jsx";
import { TextField } from "../../../../shared/ui/TextField.jsx";
import { useAuth } from "../../hooks/useAuth.js";
import { useVerifyEmail } from "../../hooks/useVerifyEmail.js";
import { AuthLayout } from "../components/AuthLayout.jsx";

/** `/verify-email` — enter the code emailed at sign-up. The rest of the app waits for it. */
export default function VerifyEmailPage() {
  const { user, logout, isLoggingOut } = useAuth();
  const { code, error, notice, emailFailed, isVerifying, isResending, cooldown, handleChange, handleSubmit, resend } =
    useVerifyEmail();

  return (
    <AuthLayout
      title="Check your email"
      subtitle={`We sent a 6-digit code to ${user?.email ?? "your email address"}. Enter it to start using talkin.`}
      footer={
        <>
          Wrong account?{" "}
          <button
            type="button"
            onClick={logout}
            disabled={isLoggingOut}
            className="font-medium text-accent hover:text-accent-strong disabled:opacity-60"
          >
            Sign out
          </button>
        </>
      }
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-6">
        <Alert message={error || (emailFailed && !notice ? "We couldn't send the email. Ask for a new code below." : "")} />
        {notice && (
          <p role="status" className="rounded-xl bg-accent-soft px-4 py-3 text-sm text-ink">
            {notice}
          </p>
        )}
        <TextField
          label="Verification code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123456"
          maxLength={6}
          value={code}
          onChange={handleChange}
          className="[&_input]:text-center [&_input]:text-xl [&_input]:tracking-[0.5em]"
          autoFocus
        />
        <Button type="submit" fullWidth isLoading={isVerifying} disabled={code.length !== 6}>
          {isVerifying ? "Verifying" : "Verify email"}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        Didn't get it? Check your spam folder, or{" "}
        <button
          type="button"
          onClick={resend}
          disabled={cooldown > 0 || isResending}
          className="font-medium text-accent hover:text-accent-strong disabled:cursor-not-allowed disabled:text-muted"
        >
          {isResending ? "sending…" : cooldown > 0 ? `send a new code in ${cooldown}s` : "send a new code"}
        </button>
      </p>
    </AuthLayout>
  );
}
