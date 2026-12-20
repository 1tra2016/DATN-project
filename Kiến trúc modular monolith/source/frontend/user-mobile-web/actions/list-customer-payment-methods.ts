import { defineAction, defineActionErrors } from "@agent-native/core/action";
import { z } from "zod";

import { customerPaymentMethodSchema } from "../server/lib/customer-api.dto.js";
import {
  CustomerApiError,
  listCustomerPaymentMethods,
} from "../server/lib/customer-api.js";

const errors = defineActionErrors(
  "api_unavailable",
  "api_request_failed",
  "api_invalid_response",
);

export default defineAction({
  description:
    "List payment providers currently enabled for customer online checkout.",
  schema: z.object({}),
  outputSchema: z.array(customerPaymentMethodSchema),
  errors,
  http: { method: "GET" },
  run: async () => {
    try {
      return await listCustomerPaymentMethods();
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
