import { useState, useEffect, useRef } from "react";
import { API_URL } from "../config/api";

const ACCEPTED_VARIANTS = new Set(["control", "experiment"]);
const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default function useABTest(experimentName = "booking_experience") {
  const [variant, setVariant] = useState("control");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    setLoading(true);
    setError(null);

    const abortController = new AbortController();
    let isActive = true;

    async function fetchAssignment() {
      let identityKey;
      try {
        const storedIdentity = localStorage.getItem("ab_test_identity");
        if (storedIdentity && UUID_V4_PATTERN.test(storedIdentity)) {
          identityKey = storedIdentity;
        } else {
          identityKey = crypto.randomUUID();
          if (!UUID_V4_PATTERN.test(identityKey)) throw new Error("UUID generation failed");
          try {
            localStorage.setItem("ab_test_identity", identityKey);
          } catch {
            // The generated identity remains usable for this request.
          }
        }
      } catch (identityError) {
        if (!isActive || !mountedRef.current) return;
        setVariant("control");
        setError(identityError);
        setLoading(false);
        return;
      }

      const cacheKey = `ab_test_${experimentName}_${identityKey}`;
      let customerToken;
      try {
        customerToken = localStorage.getItem("customerToken");
      } catch {
        // Continue anonymously if local storage cannot provide an optional token.
      }

      try {
        if (!customerToken) {
          const cachedVariant = localStorage.getItem(cacheKey);
          if (ACCEPTED_VARIANTS.has(cachedVariant)) {
            if (isActive && mountedRef.current) {
              setVariant(cachedVariant);
              setLoading(false);
            }
            return;
          }
        }
      } catch {
        // Continue to the assignment endpoint if local storage is unavailable.
      }

      try {
        const headers = {};
        if (customerToken) headers.Authorization = `Bearer ${customerToken}`;

        const response = await fetch(
          `${API_URL}/api/features/experiment?anonymousId=${encodeURIComponent(identityKey)}`,
          { headers, signal: abortController.signal }
        );

        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (!data || !ACCEPTED_VARIANTS.has(data.variant)) {
          throw new Error("Invalid experiment assignment response");
        }

        if (!isActive || !mountedRef.current) return;
        setVariant(data.variant);
        if (!customerToken) {
          try {
            localStorage.setItem(cacheKey, data.variant);
          } catch {
            // A valid assignment remains usable when the cache cannot be written.
          }
        }
      } catch (requestError) {
        if (!isActive || !mountedRef.current || abortController.signal.aborted) return;
        setVariant("control");
        setError(requestError);
      } finally {
        if (isActive && mountedRef.current) setLoading(false);
      }
    }

    fetchAssignment();

    return () => {
      isActive = false;
      mountedRef.current = false;
      abortController.abort();
    };
  }, [experimentName]);

  const isExperiment = () => variant === "experiment";

  return { variant, loading, error, isExperiment };
}
