import * as yup from "yup";
import { todayKey } from "./date";

/** Shared yup rules for the app's forms; messages are shown under the field. */

/** A money amount: required, above zero, within what the server stores. */
export const amountSchema = yup
  .number()
  .nullable()
  .typeError("Summani kiriting")
  .required("Summani kiriting")
  .moreThan(0, "Summa 0 dan katta bo'lishi kerak")
  .max(9_999_999_999.99, "Summa juda katta");

/** A YYYY-MM-DD date that is today or earlier. */
export const pastOrTodaySchema = (futureMessage: string) =>
  yup
    .string()
    .required("Sanani tanlang")
    .test("not-future", futureMessage, (value) => !value || value <= todayKey());

/**
 * An optional YYYY-MM-DD date that, when given, is today or later. `kept` is the
 * saved value of a record being edited: it may stay even once it has passed.
 */
export const todayOrLaterSchema = (pastMessage: string, kept?: string) =>
  yup
    .string()
    .nullable()
    .optional()
    .test("not-past", pastMessage, (value) => !value || value === kept || value >= todayKey());

/** Email in the shape the server accepts. */
export const emailSchema = yup
  .string()
  .trim()
  .required("Emailni kiriting")
  .email("Email noto'g'ri, mas. ism@mail.com");
