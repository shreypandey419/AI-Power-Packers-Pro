import { useState, useEffect, useRef } from "react";
import { getFeatureFlags, SAFE_FALLBACK } from "../services/featureFlagsService";

export default function useFeatureFlags() {
  const [flags, setFlags] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;

    getFeatureFlags()
      .then((data) => {
        if (!mounted.current) return;
        setFlags(data);
        setError(null);
      })
      .catch((err) => {
        if (!mounted.current) return;
        // API failure: preserve existing functionality with safe fallback values.
        console.warn("[FeatureFlags] API unavailable, using safe fallback.", err.message);
        setFlags(SAFE_FALLBACK);
        setError(err.message);
      })
      .finally(() => {
        if (!mounted.current) return;
        setLoading(false);
      });

    return () => {
      mounted.current = false;
    };
  }, []);

  // Feature-gated functionality stays unavailable while flags are unresolved.
  const isEnabled = (key) => {
    if (!flags || loading || error) return false;
    return flags[key] === true;
  };

  return { flags, loading, error, isEnabled };
}
