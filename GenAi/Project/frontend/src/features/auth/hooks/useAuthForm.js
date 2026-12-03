import { useState } from "react";
import { toApiError } from "../../../shared/api/apiError.js";

/**
 * Generic form-state hook shared by the login and register hooks.
 *
 * @template {Record<string, string>} V
 * @param {Object} options
 * @param {V} options.initialValues
 * @param {(values: V) => Record<string, string>} options.validate  Client-side checks; return field → message.
 * @param {(values: V) => Promise<void>} options.onSubmit             Performs the API call.
 * @param {(error: import("../../../shared/api/apiError.js").NormalizedApiError) => string} [options.describeError]
 *        Turn a server error into the banner message.
 */
export function useAuthForm({ initialValues, validate, onSubmit, describeError }) {
  const [values, setValues] = useState(initialValues);
  const [fieldErrors, setFieldErrors] = useState(/** @type {Record<string, string>} */ ({}));
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  /** @param {import("react").ChangeEvent<HTMLInputElement>} event */
  const handleChange = (event) => {
    const { name, value } = event.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors(({ [name]: _removed, ...rest }) => rest);
    }
    if (formError) setFormError("");
  };

  /** @param {import("react").FormEvent<HTMLFormElement>} event */
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    const clientErrors = validate(values);
    setFieldErrors(clientErrors);
    setFormError("");
    if (Object.keys(clientErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      await onSubmit(values);
    } catch (error) {
      const apiError = toApiError(error);
      setFieldErrors(apiError.fieldErrors);
      setFormError(describeError ? describeError(apiError) : apiError.message);
      setIsSubmitting(false);
    }
  };

  return { values, fieldErrors, formError, isSubmitting, handleChange, handleSubmit };
}
