import { useDispatch } from "react-redux";
import { useNavigate } from "react-router";
import { registerUser } from "../api/auth.api.js";
import { sessionStarted } from "../state/auth.slice.js";
import { useAuthForm } from "./useAuthForm.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Mirrors the backend's registerValidator so most mistakes are caught before
 * a request is made.
 * @param {{ name: string, email: string, password: string }} values
 */
function validateRegister({ name, email, password }) {
  const errors = {};
  const trimmedName = name.trim();
  if (!trimmedName) errors.name = "Enter your name";
  else if (trimmedName.length < 2 || trimmedName.length > 50) errors.name = "Name must be between 2 and 50 characters";

  if (!email.trim()) errors.email = "Enter your email address";
  else if (!EMAIL_PATTERN.test(email.trim())) errors.email = "Enter a valid email address";

  if (!password) errors.password = "Create a password";
  else if (password.length < 8) errors.password = "Use at least 8 characters";
  else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) errors.password = "Include at least one letter and one number";

  return errors;
}

/**
 * Registration form: local state, validation, API call and session start.
 */
export function useRegisterForm() {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  return useAuthForm({
    initialValues: { name: "", email: "", password: "" },
    validate: validateRegister,
    onSubmit: async (values) => {
      const session = await registerUser({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
      });
      dispatch(sessionStarted(session));
      navigate("/", { replace: true });
    },
    describeError: (error) => {
      if (error.status === 409) return "An account with this email already exists.";
      if (error.status === 422) return "Please fix the highlighted fields.";
      return error.message;
    },
  });
}
