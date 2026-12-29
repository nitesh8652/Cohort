/**
 * Notices when a model stops because its reply reached the maximum length. The
 * reason is given only to callbacks, not with the streamed messages.
 */
export function createCutOffWatcher() {
  const watcher = {
    isCutOff: false,
    /** Pass to the run as a callback. */
    handler: {
      name: "CutOffWatcher",
      awaitHandlers: true, // so it is known before the stream ends
      handleLLMNewToken(_token, _index, _runId, _parentRunId, _tags, fields) {
        const reason = fields?.chunk?.generationInfo?.finish_reason;
        if (reason) watcher.isCutOff = reason === "length";
      },
    },
  };
  return watcher;
}
