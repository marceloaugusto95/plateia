import type { Lang } from "@/lib/lang";
import type {
  CheckoutInput,
  CheckoutState,
  PaymentGateway,
} from "@/lib/payments/types";

type Page = CheckoutState & { input: CheckoutInput };

/** Asking for the same attempt in another language creates another page. */
export const pageOf = (orderId: string, attempt = 1, lang: Lang = "en") =>
  `page-${orderId}-${attempt}-${lang}`;

/** Behaves like the payment provider and lets a test make it fail or be slow. */
export class FakeGateway implements PaymentGateway {
  readonly mode = "stripe";
  readonly pages = new Map<string, Page>();
  /** Payments whose money went back, one entry each time it moved. */
  readonly moneyReturned: string[] = [];
  failures = { createCheckout: 0, refund: 0, readCheckout: 0 };
  /** The refund goes through, but the answer never arrives. */
  loseRefundAnswer = false;
  beforeCreate: () => Promise<void> = async () => {};
  beforeClose: () => Promise<void> = async () => {};

  async createCheckout(input: CheckoutInput) {
    await this.beforeCreate();
    this.maybeFail("createCheckout");
    const sessionId = pageOf(input.orderId, input.attempt, input.lang);
    if (!this.pages.has(sessionId)) {
      this.pages.set(sessionId, { input, status: "open", paymentId: null });
    }
    return { sessionId, url: `https://pay.test/${sessionId}` };
  }

  async readCheckout(sessionId: string): Promise<CheckoutState> {
    this.maybeFail("readCheckout");
    const { status, paymentId } = this.page(sessionId);
    return { status, paymentId };
  }

  async closeCheckout(sessionId: string) {
    await this.beforeClose();
    const page = this.page(sessionId);
    if (page.status === "open") page.status = "expired";
  }

  async refund(paymentId: string) {
    this.maybeFail("refund");
    if (!this.moneyReturned.includes(paymentId)) {
      this.moneyReturned.push(paymentId);
    }
    if (this.loseRefundAnswer) {
      this.loseRefundAnswer = false;
      throw new Error("connection reset");
    }
  }

  /** The buyer pays on the provider's page. */
  pay(sessionId: string): string {
    const page = this.page(sessionId);
    if (page.status !== "open") throw new Error("The page is closed");
    page.status = "paid";
    page.paymentId = `payment-${sessionId}`;
    return page.paymentId;
  }

  onlyPage(): [string, Page] {
    const [first, ...others] = this.pages;
    if (!first || others.length > 0) throw new Error("Expected one page");
    return first;
  }

  private page(sessionId: string): Page {
    const page = this.pages.get(sessionId);
    if (!page) throw new Error(`Unknown page: ${sessionId}`);
    return page;
  }

  private maybeFail(call: keyof FakeGateway["failures"]) {
    if (this.failures[call] > 0) {
      this.failures[call] -= 1;
      throw new Error(`${call} failed`);
    }
  }
}
