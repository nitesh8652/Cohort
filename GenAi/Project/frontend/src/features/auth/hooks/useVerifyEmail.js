import { useCallback, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router";
import { toApiError } from "../../../shared/api/apiError.js";
import { resendVerificationCode, verifyEmailCode } from "../api/auth.api.js";
import { selectVerificationEmailSent, userUpdated } from "../state/auth.slice.js";

/** Same as the server: a new code at most once a minute. */
const RESEND_COOLDOWN_S = 60;

/**
 * The verify-email form: the code, checking it, and asking for a new one.
 */
export function useVerifyEmail() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  // Right after sign-up the email was just sent; after a login it may have been long ago.
  const emailSent = useSelector(selectVerificationEmailSent);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(emailSent === false ? "" : null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [cooldown, setCooldown] = useState(emailSent === true ? RESEND_COOLDOWN_S : 0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleChange = (e) => {
    setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
    setError("");
  };

  const handleSubmit = useCallback(
    async (e) => {
      e.preventDefault();
      if (code.length !== 6 || isVerifying) {
        if (code.length !== 6) setError("Enter the 6-digit code from the email.");
        return;
      }
      setIsVerifying(true);
      setError("");
      try {
        const { user } = await verifyEmailCode(code);
        dispatch(userUpdated(user));
        navigate("/", { replace: true });
      } catch (err) {
        setError(toApiError(err).message);
        setCode("");
        setIsVerifying(false);
      }
    },
    [code, dispatch, isVerifying, navigate],
  );

  const resend = useCallback(async () => {
    setIsResending(true);
    setError("");
    setNotice(null);
    try {
      await resendVerificationCode();
      setNotice("We sent you a new code.");
      setCooldown(RESEND_COOLDOWN_S);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setIsResending(false);
    }
  }, []);

  return {
    code,
    error,
    notice,
    emailFailed: emailSent === false,
    isVerifying,
    isResending,
    cooldown,
    handleChange,
    handleSubmit,
    resend,
  };
}
