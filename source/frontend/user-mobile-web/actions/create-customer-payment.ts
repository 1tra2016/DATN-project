import { defineAction, defineActionErrors } from "@agent-native/core/action";

import {
  createCustomerPaymentSchema,
  customerPaymentDtoSchema,
} from "../server/lib/customer-api.dto.js";
import {
  createCustomerPayment,
  CustomerApiError,
} from "../server/lib/customer-api.js";

const errors = defineActionErrors(
  "api_unavailable",
  "api_request_failed",
  "api_invalid_response",
);

export default defineAction({
  description:
    "Create a customer payment for selected served orders and return the provider redirect URL.",
  schema: createCustomerPaymentSchema,
  outputSchema: customerPaymentDtoSchema,
  errors,
  run: async (input) => {
    try {
      return await createCustomerPayment(input);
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
