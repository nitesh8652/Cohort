import { useDispatch } from "react-redux";
import { useLocation, useNavigate } from "react-router";
import { loginUser } from "../api/auth.api.js";
import { sessionStarted } from "../state/auth.slice.js";
import { useAuthForm } from "./useAuthForm.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** @param {{ email: string, password: string }} values */
function validateLogin({ email, password }) {
  const errors = {};
  if (!email.trim()) errors.email = "Enter your email address";
  else if (!EMAIL_PATTERN.test(email.trim())) errors.email = "Enter a valid email address";
  if (!password) errors.password = "Enter your password";
  return errors;
}

/**
 * Login form: local state, validation, API call and session start.
 * After success it returns the user to the page they originally wanted.
 */
export function useLoginForm() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname ?? "/";

  return useAuthForm({
    initialValues: { email: "", password: "" },
    validate: validateLogin,
    onSubmit: async (values) => {
      const session = await loginUser({ email: values.email.trim(), password: values.password });
      dispatch(sessionStarted(session));
      navigate(redirectTo, { replace: true });
    },
    describeError: (error) => {
      if (error.status === 401) return "That email and password don't match. Try again.";
      if (error.status === 422) return "Enter a valid email and password.";
      return error.message;
    },
  });
}
