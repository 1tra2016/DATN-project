import { defineAction, defineActionErrors } from "@agent-native/core/action";
import { z } from "zod";

import { menuItemSchema } from "../server/lib/customer-api.dto.js";
import {
  listCustomerMenu,
  CustomerApiError,
} from "../server/lib/customer-api.js";

const errors = defineActionErrors(
  "api_unavailable",
  "api_request_failed",
  "api_invalid_response",
);

export default defineAction({
  description:
    "List available restaurant menu items from the public customer API.",
  schema: z.object({}),
  outputSchema: z.array(menuItemSchema),
  errors,
  http: { method: "GET" },
  run: async () => {
    try {
      return await listCustomerMenu();
    } catch (error) {
      if (error instanceof CustomerApiError) {
        errors.noWrite(error.message, error.errorCode, {
          statusCode: error.statusCode,
        });
      }
      throw error;
    }
  },
});
