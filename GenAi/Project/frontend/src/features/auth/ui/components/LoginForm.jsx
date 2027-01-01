import { Alert } from "../../../../shared/ui/Alert.jsx";
import { Button } from "../../../../shared/ui/Button.jsx";
import { TextField } from "../../../../shared/ui/TextField.jsx";
import { useLoginForm } from "../../hooks/useLoginForm.js";

/** Email + password sign-in form. All behaviour comes from `useLoginForm`. */
export function LoginForm() {
  const { values, fieldErrors, formError, isSubmitting, handleChange, handleSubmit } = useLoginForm();

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-6">
      <Alert message={formError} />
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        value={values.email}
        onChange={handleChange}
        error={fieldErrors.email}
        autoFocus
      />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        placeholder="Enter your password"
        value={values.password}
        onChange={handleChange}
        error={fieldErrors.password}
      />
      <Button type="submit" fullWidth isLoading={isSubmitting} className="mt-4">
        {isSubmitting ? "Signing in" : "Sign in"}
      </Button>
    </form>
  );
}
