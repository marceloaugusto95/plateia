import { simulatedGateway } from "@/lib/payments/simulated";
import type { PaymentGateway } from "@/lib/payments/types";

export function getGateway(): PaymentGateway {
  return simulatedGateway;
}
