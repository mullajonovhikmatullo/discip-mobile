import { useCallback, useEffect, useRef, useState } from "react";
import { ValidationError, type AnyObjectSchema } from "yup";

export type FieldErrors<T> = Partial<Record<keyof T & string, string>>;

/**
 * Validates a form's current values against a yup schema. Errors stay hidden until
 * the first submit; after that they follow every change, so a fixed field clears
 * its message at once. Call `reset()` when the form is reopened.
 */
export function useFormValidation<T extends object>(schema: AnyObjectSchema, values: T) {
  const [errors, setErrors] = useState<FieldErrors<T>>({});
  const [submitted, setSubmitted] = useState(false);
  const schemaRef = useRef(schema);
  schemaRef.current = schema;

  const check = useCallback((input: T): FieldErrors<T> => {
    try {
      schemaRef.current.validateSync(input, { abortEarly: false });
      return {};
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error;
      const found: FieldErrors<T> = {};
      error.inner.forEach((issue) => {
        const path = issue.path as keyof T & string | undefined;
        if (path && !found[path]) found[path] = issue.message;
      });
      return found;
    }
  }, []);

  // After the first submit, keep the messages in step with what is typed.
  const valuesKey = JSON.stringify(values);
  useEffect(() => {
    if (submitted) setErrors(check(values));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitted, valuesKey, check]);

  /** Shows every message and returns true when the form may be sent. */
  const validate = useCallback(() => {
    const found = check(values);
    setSubmitted(true);
    setErrors(found);
    return Object.keys(found).length === 0;
  }, [check, values]);

  const reset = useCallback(() => {
    setSubmitted(false);
    setErrors({});
  }, []);

  return { errors, validate, reset };
}
