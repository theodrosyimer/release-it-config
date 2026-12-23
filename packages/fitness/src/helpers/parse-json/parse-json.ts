/**
 * A text's JSON value, or none when the text is no JSON: a reader's schema then refuses it, so a
 * file that is not JSON is reported like one that breaks its schema.
 *
 * @param text - The text read.
 */
export const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
