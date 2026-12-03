/**
 * Inline error banner. Renders nothing when there is no message.
 * @param {{ message?: string }} props
 */
export function Alert({ message }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm leading-relaxed text-danger">
      {message}
    </div>
  );
}
