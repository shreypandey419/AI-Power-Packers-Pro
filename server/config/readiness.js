export function createReadinessHandler({ getMongoReadyState, startupChecksPassed }) {
  return (_req, res) => {
    const ready = startupChecksPassed === true && getMongoReadyState() === 1;
    return res.status(ready ? 200 : 503).json({ ready });
  };
}
