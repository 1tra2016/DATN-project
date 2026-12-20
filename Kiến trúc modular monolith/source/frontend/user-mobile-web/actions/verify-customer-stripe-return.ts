import { defineAction, defineActionErrors } from "@agent-native/core/action";
import { z } from "zod";

import { customerPaymentReturnDtoSchema } from "../server/lib/customer-api.dto.js";
import {
  CustomerApiError,
  verifyCustomerStripeReturn,
} from "../server/lib/customer-api.js";

const errors = defineActionErrors(
  "api_unavailable",
  "api_request_failed",
  "api_invalid_response",
);

export default defineAction({
  description:
    "Verify a Stripe Checkout browser return with the backend and return its payment result.",
  schema: z.object({ sessionId: z.string().min(1).max(255) }),
  outputSchema: customerPaymentReturnDtoSchema,
  errors,
  run: async ({ sessionId }) => {
    try {
      return await verifyCustomerStripeReturn(sessionId);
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
