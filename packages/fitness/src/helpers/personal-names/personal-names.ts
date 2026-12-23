/**
 * The names that say a value is personal, or whose it is, read by the functions that judge columns
 * and events: each name in snake case, as a column's is.
 */

// The words the owner's domains call a person by
const PERSON = '(?:user|host|guest|owner|customer|member)'

const PERSON_ID = new RegExp(`(?:^|_)${PERSON}_id$`)

const PERSONAL_VALUE = new RegExp(
  `(?:^|_)(?:email|phone|phone_number|first_name|last_name|full_name|display_name|${PERSON}_name|address|street|iban|birth_date|date_of_birth|ip)$`,
)

/** A name of the code in snake case: guestEmail is guest_email. */
export const toSnakeCase = (name: string): string =>
  name.replaceAll(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)

/** Whether a name is a person's id: guest_id, owner_id. */
export const isPersonId = (name: string): boolean => PERSON_ID.test(name)

/** Whether a name is a personal value's: email, guest_name, billing_address. */
export const isPersonalValue = (name: string): boolean => PERSONAL_VALUE.test(name)
