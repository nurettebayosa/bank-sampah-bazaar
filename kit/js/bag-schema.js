// The bag argument shared by the page's actions and the bridge. No page code, so the
// bridge frame can import it.
import { CONDITIONS } from "./catalog.js";

/**
 * The bag argument every action that prices or books takes.
 *
 * :param ids: The catalog ids the schema allows.
 * :return: The JSON schema of the bag.
 */
export function bagSchema(ids) {
  return {
    type: "array",
    minItems: 1,
    maxItems: 10,
    description: "The bag: one entry per kind, with its weight in kg and whether it is clean and sorted or mixed/dirty.",
    items: {
      type: "object",
      additionalProperties: false,
      required: ["id", "kg", "condition"],
      properties: {
        id: { type: "string", enum: ids, description: "Kind id from the prices in website_get_bank_state." },
        kg: { type: "number", minimum: 0.1, maximum: 500, description: "Weight in kilograms, from the visitor." },
        condition: { type: "string", enum: [...CONDITIONS], description: "clean = empty, rinsed, dry and sorted; mixed = dirty, wet or mixed. Use clean unless the visitor says otherwise." },
      },
    },
  };
}
