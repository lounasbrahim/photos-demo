import type { CreditsRepo } from "../repositories/credits.repo";

type Plan = "free" | "standard" | "premium";

const PLAN_CREDITS: Record<Plan, { prints: number; books: number }> = {
  free: { prints: 10, books: 0 },
  standard: { prints: 50, books: 2 },
  premium: { prints: 200, books: 10 },
};

export class CreditsService {
  constructor(private creditsRepo: CreditsRepo) {}

  async getByUserId(userId: string) {
    return this.creditsRepo.findByUserId(userId);
  }

  async initialize(userId: string, plan: Plan = "free") {
    const credits = PLAN_CREDITS[plan];
    return this.creditsRepo.create({
      userId,
      printCredits: credits.prints,
      bookCredits: credits.books,
    });
  }

  async renew(userId: string) {
    return this.creditsRepo.renewCredits(userId);
  }
}
