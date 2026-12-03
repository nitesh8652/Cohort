import { Alert } from "../../../../shared/ui/Alert.jsx";
import { Button } from "../../../../shared/ui/Button.jsx";
import { TextField } from "../../../../shared/ui/TextField.jsx";
import { useRegisterForm } from "../../hooks/useRegisterForm.js";

/** Name, email and password sign-up form. All behaviour comes from `useRegisterForm`. */
export function RegisterForm() {
  const { values, fieldErrors, formError, isSubmitting, handleChange, handleSubmit } = useRegisterForm();

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-6">
      <Alert message={formError} />
      <TextField
        label="Name"
        name="name"
        autoComplete="name"
        placeholder="Ada Lovelace"
        value={values.name}
        onChange={handleChange}
        error={fieldErrors.name}
        autoFocus
      />
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        value={values.email}
        onChange={handleChange}
        error={fieldErrors.email}
      />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        placeholder="At least 8 characters"
        hint="Use 8 or more characters with a letter and a number."
        value={values.password}
        onChange={handleChange}
        error={fieldErrors.password}
      />
      <Button type="submit" fullWidth isLoading={isSubmitting} className="mt-4">
        {isSubmitting ? "Creating account" : "Create account"}
      </Button>
    </form>
  );
}
